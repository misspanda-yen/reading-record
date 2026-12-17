// ============================================================
// 封面识别模块（离线 OCR + 内置童书知识库补全）
// 依赖：
//   - web/tesseract/tesseract.min.js   （全局 Tesseract）
//   - web/books.js                     （window.BookDB）
// 用途：拍照/上传封面 → OCR 识别书名 → 匹配 BookDB 补全作者/类型/字数
// 暴露：window.Recognition  { recognize(file, onProgress), OCR_BASE }
// ============================================================

window.Recognition = (function () {
    'use strict';

    // tesseract 资源本地路径（相对当前页面 URL，GitHub Pages 子目录兼容）
    const OCR_BASE = 'tesseract/';

    // 复用单个 worker，避免每次识别都重复初始化（懒加载）
    let workerPromise = null;

    function getWorker(onProgress) {
        if (workerPromise) return workerPromise;
        workerPromise = Tesseract.createWorker('chi_sim', 1, {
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
        });
        return workerPromise;
    }

    // 从 OCR 文本中提取书名候选
    // 策略：按行拆分，去除明显非书名行（作者行/版权行/出版社/英文/数字），
    //       优先取最长且含汉字的行作为书名。
    function extractCandidates(text) {
        if (!text) return [];
        const lines = text.split(/\r?\n/)
            .map((l) => l.trim())
            .filter((l) => l.length >= 2);

        // 过滤掉明显不是书名的行
        const isNoise = (line) => {
            const t = line.toLowerCase();
            // 出版社 / 作者 / 系列 / 版权 等
            if (/出版社|出版|集团|图书|有限公司|公司$/.test(line)) return true;
            if (/^[a-z0-9\s@.]+$/i.test(line)) return true; // 纯英文/数字
            if (/^\d{4}[-\/年]?\d{0,2}/.test(line)) return true; // 日期/年份
            if (/ISBN|书号|定价|¥|￥|\d+\.\d+元/.test(t)) return true;
            if (/作者|编著|绘|译|文|图/.test(line) && line.length < 12) return true;
            if (/^[·.、\-—]+$/.test(line)) return true;
            return false;
        };

        const candidates = lines.filter((l) => !isNoise(l));
        return candidates;
    }

    // 识别主流程：file(图片) → { text, candidates, best, book }
    //  best  = 最可能是书名的字符串
    //  book  = 知识库匹配结果（匹配到则含作者/类型/字数，否则 title=best 其余为空）
    async function recognize(file, onProgress) {
        const worker = await getWorker(onProgress);
        const { data } = await worker.recognize(file);
        const text = data && data.text ? data.text : '';

        const candidates = extractCandidates(text);
        // 候选里挑最长含汉字的作为主书名
        let best = '';
        candidates.forEach((c) => {
            const hasCn = /[\u4e00-\u9fa5]/.test(c);
            if (hasCn && c.length > best.length) best = c;
        });
        if (!best) best = candidates[0] || '';

        // 知识库补全
        let book = null;
        if (best) {
            book = window.BookDB ? window.BookDB.lookup(best) : null;
        }
        return { text, candidates, best, book };
    }

    // 重置 worker（如需重新初始化）
    async function terminate() {
        if (workerPromise) {
            try { (await workerPromise).terminate(); } catch (e) { /* ignore */ }
            workerPromise = null;
        }
    }

    return { recognize, terminate, OCR_BASE };
})();
