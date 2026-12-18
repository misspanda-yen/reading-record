// ============================================================
// 封面识别模块（离线 OCR + 内置童书知识库补全）
// 依赖：
//   - web/tesseract/tesseract.min.js   （全局 Tesseract）
//   - web/books.js                     （window.BookDB）
// 用途：拍照/上传封面 → 预处理增强 → OCR 识别书名/作者 → 匹配 BookDB 补全类型/字数
// 暴露：window.Recognition  { recognize(file, onProgress), OCR_BASE }
// ============================================================

window.Recognition = (function () {
    'use strict';

    // tesseract 资源本地路径（相对当前页面 URL，GitHub Pages 子目录兼容）
    const OCR_BASE = 'tesseract/';

    // 复用单个 worker，避免每次识别都重复初始化（懒加载）
    let workerPromise = null;
    const WORKER_TIMEOUT = 45000; // 手机慢网络/慢设备下，45 秒未就绪则报错并重置，避免永远转圈

    function getWorker(onProgress) {
        if (workerPromise) return workerPromise;
        // 包装超时：createWorker 内部可能因 wams/语言包加载慢而久不 resolve，
        // 超时后把 workerPromise 置空并抛错，让上层提示可重试，而不是无响应转圈。
        workerPromise = Promise.race([
            Tesseract.createWorker('chi_sim', 1, {
                workerPath: OCR_BASE + 'worker.min.js',
                corePath: OCR_BASE,
                langPath: OCR_BASE,
                workerBlobURL: false, // 关键：让 worker 从真实 URL 加载，保证 core/lang 相对路径正确
                logger: (m) => {
                    if (m.status === 'recognizing text' && onProgress) {
                        onProgress(Math.round((m.progress || 0) * 100));
                    } else if (onProgress) {
                        onProgress(0);
                    }
                },
            }),
            new Promise((_, rej) => setTimeout(() => rej(new Error('识别引擎加载超时，请检查网络后重试')), WORKER_TIMEOUT)),
        ]).catch((err) => {
            // 初始化失败后重置，允许下次重试
            workerPromise = null;
            throw err;
        });
        return workerPromise;
    }

    // ------------------------------------------------------------
    // 图像预处理：灰度化 + 直方图对比度增强 + 放大
    // 目的：改善小字、低对比、彩色渐变封面的 OCR 原始识别率。
    // 返回 canvas（可直接交给 Tesseract）。
    // ------------------------------------------------------------
    function loadImage(file) {
        return new Promise((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = (e) => {
                const img = new Image();
                img.onload = () => resolve(img);
                img.onerror = () => reject(new Error('图片加载失败'));
                img.src = e.target.result;
            };
            reader.onerror = () => reject(new Error('读取图片失败'));
            reader.readAsDataURL(file);
        });
    }

    function preprocess(file) {
        return loadImage(file).then((img) => {
            // 放大/缩小至长边 1200。原 1600 在手机上处理高清照片易内存超限卡死，1200 对书名识别足够。
            const MAX = 1200;
            let scale = MAX / Math.max(img.width, img.height);
            if (scale > 1) scale = 1; // 小图不放大，避免失真与拖慢
            const w = Math.round(img.width * scale);
            const h = Math.round(img.height * scale);

            const canvas = document.createElement('canvas');
            canvas.width = w; canvas.height = h;
            const ctx = canvas.getContext('2d');
            ctx.drawImage(img, 0, 0, w, h);

            // 灰度化 + 直方图线性对比度增强
            const imageData = ctx.getImageData(0, 0, w, h);
            const d = imageData.data;
            const n = d.length;
            const gray = new Uint8ClampedArray(w * h);
            let min = 255, max = 0;
            for (let i = 0, p = 0; i < n; i += 4, p++) {
                // 加权灰度（感知亮度）
                const g = (0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]) | 0;
                gray[p] = g;
                if (g < min) min = g;
                if (g > max) max = g;
            }
            // 线性拉伸到 [0,255]（保留少量边界防噪）
            const lo = min, hi = max;
            const range = (hi - lo) || 1;
            // 写回 rgb 同值灰度，并做对比度拉伸
            for (let p = 0, i = 0; p < gray.length; p++, i += 4) {
                let v = ((gray[p] - lo) * 255 / range);
                v = v < 0 ? 0 : (v > 255 ? 255 : v);
                d[i] = d[i + 1] = d[i + 2] = v;
                // alpha 保留
            }
            ctx.putImageData(imageData, 0, 0);

            return canvas;
        });
    }

    // ------------------------------------------------------------
    // 条形码识别：从图片中解码 EAN-13 / ISBN 条形码
    // 返回 ISBN 字符串（已清洗），未检测到返回 ''
    // 依赖：window.ZXing（web/zxing.min.js，UMD 全局）
    // ------------------------------------------------------------
    async function detectBarcode(file) {
        if (!file) return '';
        try {
            // 用底层解码器 + 手动灰度源（规避 BrowserMultiFormatReader 高层封装的
            // HTMLCanvasElementLuminanceSource 静态 FRAME_INDEX 灰度翻转缺陷）
            const img = await loadImage(file);
            // 限制到一维码（含 EAN-13 / EAN-8 / UPC），更快更准
            const hints = new Map();
            const formats = [
                ZXing.BarcodeFormat.EAN_13,
                ZXing.BarcodeFormat.EAN_8,
                ZXing.BarcodeFormat.UPC_A,
                ZXing.BarcodeFormat.UPC_E,
            ];
            hints.set(ZXing.DecodeHintType.POSSIBLE_FORMATS, formats);
            hints.set(ZXing.DecodeHintType.TRY_HARDER, true);
            const reader = new ZXing.MultiFormatReader();
            reader.setHints(hints);

            // 用 canvas 归一化（铺白底）再取灰度，避免透明/暗背景干扰
            const cv = document.createElement('canvas');
            cv.width = img.naturalWidth || img.width;
            cv.height = img.naturalHeight || img.height;
            const ctx = cv.getContext('2d', { willReadFrequently: true });
            ctx.fillStyle = '#fff';
            ctx.fillRect(0, 0, cv.width, cv.height);
            ctx.drawImage(img, 0, 0);
            const imd = ctx.getImageData(0, 0, cv.width, cv.height);
            const d = imd.data, W = cv.width, H = cv.height;
            const lum = new Uint8ClampedArray(W * H);
            for (let i = 0, j = 0; i < d.length; i += 4, j++) {
                lum[j] = (306 * d[i] + 601 * d[i + 1] + 117 * d[i + 2]) >> 10;
            }
            const source = new ZXing.RGBLuminanceSource(lum, W, H);
            const bitmap = new ZXing.BinaryBitmap(new ZXing.HybridBinarizer(source));
            const result = reader.decode(bitmap);
            return result && result.getText ? normalizeIsbn(result.getText()) : '';
        } catch (e) {
            // 未检测到条码 / 解码失败 → 返回空
            return '';
        }
    }

    // ISBN 清洗：仅保留数字，兼容 10/13 位
    function normalizeIsbn(raw) {
        const s = String(raw || '').replace(/[^0-9Xx]/g, '').toUpperCase();
        return (s.length === 10 || s.length === 13) ? s : '';
    }

    // ------------------------------------------------------------
    // 作者行识别：从文本行中找出"作者/著/编/译/绘/文/图"等信息行
    // 返回最可能的作者字符串（清洗后）。
    // ------------------------------------------------------------
    function extractAuthorName(text) {
        if (!text) return '';
        const lines = text.split(/\r?\n/)
            .map((l) => l.trim())
            .filter((l) => l.length >= 1 && l.length <= 60);

        let best = '';
        for (const line of lines) {
            // 含作者标志词
            if (/作者|原著|改写|编著|原著|译|著|编|绘|文|图/.test(line)) {
                const t = line
                    // 去掉标志词本身及前后冗余
                    .replace(/^(作者|原著|编著|译者|绘图|插图|文字|编绘|主编|著|译|绘|编|文|图)\s*[:：]?\s*/g, '')
                    .replace(/\s*(作者|著|编著|译|绘|插画|文|图)\s*$/g, '')
                    .replace(/^[\s·,，。、:：\-—【】\[\]()（）]+|[\s·,，。、:：\-—【】\[\]()（）]+$/g, '')
                    .trim();
                // 纯中文/含分隔符的作者名，且不为纯数字/英文长串
                if (t && t.length >= 2 && t.length <= 30 && !/^\d+$/.test(t) &&
                    !/^(第|卷一|册|系列|全|注音|拼音|双语|精装|彩图|立体|洞洞).*$/s.test(t)) {
                    // 不能是明显书名（含"的/记/经/传/故事"等且超过淡记号时尤其像书名）
                    if (!/(出版社|公司|集团|出版|ISBN|书号|定价|¥|￥)/.test(t)) {
                        best = t;
                    }
                }
            }
        }
        return best;
    }

    // ------------------------------------------------------------
    // 文本空格归一化：去掉中文字符之间的空格（OCR 常在字间加空格，
    // 例如「小 王 子」→「小王子」）。保留英文单词间的空格。
    // ------------------------------------------------------------
    function cleanCjkSpaces(s) {
        if (!s) return s;
        // 反复替换直到稳定，处理连续多空格
        let out = String(s);
        for (let i = 0; i < 5; i++) {
            const next = out.replace(/([\u4e00-\u9fa5\u3040-\u30ff])\s+([\u4e00-\u9fa5\u3040-\u30ff])/g, '$1$2');
            if (next === out) break;
            out = next;
        }
        return out;
    }

    // ------------------------------------------------------------
    // 从 OCR 文本中提取书名候选
    // 策略：按行拆分，去除明显非书名行（作者行/版权行/出版社/英文/数字），
    //       优先取最长且含汉字的行作为书名。
    // ------------------------------------------------------------
    function extractCandidates(text) {
        if (!text) return [];
        const lines = text.split(/\r?\n/)
            .map((l) => l.trim())
            .map((l) => cleanCjkSpaces(l))
            .filter((l) => l.length >= 2);

        // 过滤掉明显不是书名的行
        const isNoise = (line) => {
            const t = line.toLowerCase();
            // 出版社 / 作者 / 系列 / 版权 等
            if (/出版社|出版|集团|图书|有限公司|公司$/.test(line)) return true;
            if (/^[a-z0-9\s@.]+$/i.test(line)) return true; // 纯英文/数字
            if (/^\d{4}[-\/年]?\d{0,2}/.test(line)) return true; // 日期/年份
            if (/ISBN|书号|定价|¥|￥|\d+\.\d+元/.test(t)) return true;
            // 作者行标志：用去掉空格后的长度判断，避免被 OCR 空格虚增而漏判
            // 注意覆盖行尾单字「著/编/译/绘/文/图」等作者标志词
            if (/作者|编著|著$|编$|译$|绘$|文$|图$|改写|原著/.test(line) &&
                line.replace(/\s+/g, '').length < 12) return true;
            if (/^[·.、\-—]+$/.test(line)) return true;
            return false;
        };

        const candidates = lines.filter((l) => !isNoise(l));
        return candidates;
    }

    // 评分书名候选：有效汉字长度 + 汉字占比 + 位置（靠近顶部更可能是主标题）
    // 关键：用去空格后的长度评分，避免 OCR 字间空格虚增长度把作者行误判为书名；
    //       对过长行（作者全名/描述/副标题）施加惩罚。
    function scoreCandidate(c, index) {
        const hasCn = /[\u4e00-\u9fa5]/.test(c);
        if (!hasCn) return -1;
        const clean = c.replace(/\s+/g, '');
        const cnCount = (clean.match(/[\u4e00-\u9fa5]/g) || []).length;
        const len = clean.length;
        // 位置越靠前权重越高（主标题通常位于封面偏上）
        let score = cnCount * 20 + (10 - Math.min(index, 10));
        // 书名一般 2~14 字；过长多为作者名串/描述/副标题，逐字惩罚
        if (len > 16) score -= (len - 16) * 4;
        // 空格过多（OCR 断字）轻微惩罚
        score -= (c.match(/\s+/g) || []).length;
        return score;
    }

    // 选择最可能是书名的候选
    function pickBest(candidates) {
        let best = '', bestScore = -1;
        candidates.forEach((c, i) => {
            const s = scoreCandidate(c, i);
            if (s > bestScore) { bestScore = s; best = c; }
        });
        if (!best && candidates[0]) best = candidates[0];
        return best;
    }

    // ------------------------------------------------------------
    // 识别主流程：file(图片) → { text, candidates, best, author, book }
    //  - 图像预处理 → 主识别 PSM3(AUTO) → 若无汉字补 PSM6(SINGLE_BLOCK) 汇总
    //  - best   = 最可能是书名的字符串
    //  - author = 从文本中提取的作者名
    //  - book   = 知识库匹配结果（匹配到则含作者/类型/字数，否则 title=best 其余为空）
    // ------------------------------------------------------------
    async function _recognizeOnce(worker, image, psm) {
        // 设置页分割模式；tesseract.js v4 用字符串 '3'/'6'
        try { await worker.setParameters({ tessedit_pageseg_mode: String(psm) }); } catch (e) { /* ignore */ }
        const { data } = await worker.recognize(image);
        return (data && data.text) ? data.text : '';
    }

    async function recognize(file, onProgress) {
        const worker = await getWorker(onProgress);

        // 1) 图像预处理增强
        let image;
        try { image = await preprocess(file); } catch (e) { image = file; }

        // 2) 主识别 PSM3(AUTO)
        let text = '';
        try { text = await _recognizeOnce(worker, image, 3); } catch (e) { /* ignore */ }

        // 3) 若主识别几乎无汉字，补一次 PSM6(SINGLE_BLOCK) 提高召回，二者合并
        const hasCn = /[\u4e00-\u9fa5]/.test(text);
        if (!hasCn) {
            try {
                const t2 = await _recognizeOnce(worker, image, 6);
                if (t2 && (/[\u4e00-\u9fa5]/.test(t2))) text = text + '\n' + t2;
            } catch (e) { /* ignore */ }
        }

        const candidates = extractCandidates(text);
        // 书名做空格归一化，去除 OCR 字间空格（如「小 王 子」→「小王子」）
        let best = pickBest(candidates);
        if (best) best = cleanCjkSpaces(best).replace(/\s+/g, '');
        const author = extractAuthorName(text);

        // 知识库补全
        let book = null;
        if (best) {
            book = window.BookDB ? window.BookDB.lookup(best) : null;
        }
        return { text, candidates, best, author, book };
    }

    // 重置 worker（如需重新初始化）
    async function terminate() {
        if (workerPromise) {
            try { (await workerPromise).terminate(); } catch (e) { /* ignore */ }
            workerPromise = null;
        }
    }

    return { recognize, detectBarcode, normalizeIsbn, terminate, OCR_BASE };
})();
