// ============================================================
// 内置童书知识库（离线）
// 用途：拍照识别出书名后，自动补全作者 / 类型 / 字数等信息。
// 结构：BOOK_DB = { 书名: { author, category, chars, series? } }
// 说明：
//  - category 为 8 类：绘本图画书/科普百科/童话故事/儿童文学/数学思维/国学经典/英语启蒙/习惯与品格
//  - chars 为公开纸质版字数（约数），无可靠数据为 0
//  - 仅收录常见童书；识别到库外的书名时，作者等字段留空，由用户手动补充
//  - 该表可随使用不断扩充
// ============================================================

window.BookDB = (function () {
    'use strict';

    // 书名同义词/别名归一化 → 标准书名
    // 用于 OCR 可能识别出带标点、残缺、简体/繁体差异的书名
    const ALIAS = {
        '好饿的毛毛虫': '好饿的毛毛虫',
        '小王子': '小王子',
        '神奇校车': '神奇校车',
        '唐诗三百首': '唐诗三百首',
        '数学帮帮忙': '数学帮帮忙',
        '猜猜我有多爱你': '猜猜我有多爱你',
        '汉字是画出来的': '汉字是画出来的',
        '这就是二十四节气': '这就是二十四节气',
    };

    // 主库：标准书名 → 信息
    const DB = {
        '好饿的毛毛虫': { author: '艾瑞·卡尔', category: '绘本图画书', chars: 0, series: '毛毛虫系列' },
        '小王子': { author: '圣埃克苏佩里', category: '儿童文学', chars: 30000, series: '' },
        '神奇校车': { author: '乔安娜·柯尔', category: '科普百科', chars: 120000, series: '神奇校车系列' },
        '唐诗三百首': { author: '蘅塘退士', category: '国学经典', chars: 60000, series: '' },
        '数学帮帮忙': { author: '玛莎·史图尔', category: '数学思维', chars: 0, series: '数学帮帮忙系列' },
        '猜猜我有多爱你': { author: '山姆·麦克布雷尼', category: '绘本图画书', chars: 0, series: '' },
        '汉字是画出来的': { author: '小象汉字', category: '国学经典', chars: 0, series: '' },
        '这就是二十四节气': { author: '高春香', category: '科普百科', chars: 0, series: '这就是二十四节气系列' },

        // —— 常见经典绘本 ——
        '我爸爸': { author: '安东尼·布朗', category: '绘本图画书', chars: 0, series: '' },
        '我妈妈': { author: '安东尼·布朗', category: '绘本图画书', chars: 0, series: '' },
        '大卫不可以': { author: '大卫·香农', category: '习惯与品格', chars: 0, series: '' },
        '大卫上学去': { author: '大卫·香农', category: '习惯与品格', chars: 0, series: '' },
        '大卫惹麻烦': { author: '大卫·香农', category: '习惯与品格', chars: 0, series: '' },
        '爷爷一定有办法': { author: '菲比·吉尔曼', category: '绘本图画书', chars: 0, series: '' },
        '爱心树': { author: '谢尔·希尔弗斯坦', category: '绘本图画书', chars: 0, series: '' },
        '活了100万次的猫': { author: '佐野洋子', category: '绘本图画书', chars: 0, series: '' },
        '月亮忘记了': { author: '几米', category: '绘本图画书', chars: 0, series: '' },
        '逃家小兔': { author: '玛格丽特·怀兹·布朗', category: '绘本图画书', chars: 0, series: '' },
        '晚安月亮': { author: '玛格丽特·怀兹·布朗', category: '绘本图画书', chars: 0, series: '' },
        '月亮的味道': { author: '麦克·格雷涅茨', category: '绘本图画书', chars: 0, series: '' },
        '母鸡萝丝去散步': { author: '佩特·哈群斯', category: '绘本图画书', chars: 0, series: '' },
        '蚯蚓的日记': { author: '朵琳·克罗宁', category: '科普百科', chars: 0, series: '日记系列' },
        '蜘蛛的日记': { author: '朵琳·克罗宁', category: '科普百科', chars: 0, series: '日记系列' },
        '苍蝇的日记': { author: '朵琳·克罗宁', category: '科普百科', chars: 0, series: '日记系列' },
        '鸭子骑车记': { author: '大卫·香农', category: '绘本图画书', chars: 0, series: '' },
        '石头汤': { author: '琼·穆特', category: '绘本图画书', chars: 0, series: '' },
        '花婆婆': { author: '芭芭拉·库尼', category: '绘本图画书', chars: 0, series: '' },
        '小蓝和小黄': { author: '李欧·李奥尼', category: '绘本图画书', chars: 0, series: '' },
        '小黑鱼': { author: '李欧·李奥尼', category: '绘本图画书', chars: 0, series: '' },
        '田鼠阿佛': { author: '李欧·李奥尼', category: '绘本图画书', chars: 0, series: '' },
        '自己的颜色': { author: '李欧·李奥尼', category: '绘本图画书', chars: 0, series: '' },
        '鳄鱼怕怕牙医怕怕': { author: '五味太郎', category: '习惯与品格', chars: 0, series: '' },
        '巴士到站了': { author: '五味太郎', category: '绘本图画书', chars: 0, series: '' },
        '彩虹色的花': { author: '麦克·格雷涅茨', category: '绘本图画书', chars: 0, series: '' },
        '棕色的熊你在看什么': { author: '比尔·马丁', category: '英语启蒙', chars: 0, series: '' },
        '从头动到脚': { author: '艾瑞·卡尔', category: '英语启蒙', chars: 0, series: '' },
        '海马先生': { author: '艾瑞·卡尔', category: '绘本图画书', chars: 0, series: '' },
        '云朵面包': { author: '白希那', category: '绘本图画书', chars: 0, series: '' },
        '阿利的红斗篷': { author: '汤米·狄波拉', category: '绘本图画书', chars: 0, series: '' },
        '要是你给老鼠吃饼干': { author: '劳拉·努梅罗夫', category: '绘本图画书', chars: 0, series: '要是你给…系列' },
        '要是你给驼鹿吃松饼': { author: '劳拉·努梅罗夫', category: '绘本图画书', chars: 0, series: '要是你给…系列' },
        '子儿吐吐': { author: '李瑾伦', category: '绘本图画书', chars: 0, series: '' },
        '我抱抱你': { author: '珍·布雷特', category: '绘本图画书', chars: 0, series: '' },

        // —— 科普百科 / 自然科学 ——
        '法布尔昆虫记': { author: '法布尔', category: '科普百科', chars: 150000, series: '' },
        '昆虫记': { author: '法布尔', category: '科普百科', chars: 150000, series: '' },
        '儿童百科全书': { author: '不列颠百科全书公司', category: '科普百科', chars: 0, series: '' },
        '十万个为什么': { author: '韩启德', category: '科普百科', chars: 0, series: '' },
        '宇宙的秘密': { author: '罗杰·布里奇曼', category: '科普百科', chars: 0, series: '' },
        '我们的身体': { author: '帕斯卡尔·艾德兰', category: '科普百科', chars: 0, series: '' },
        '揭秘系列': { author: '英国尤斯伯恩出版公司', category: '科普百科', chars: 0, series: '揭秘系列' },
        '揭秘海洋': { author: '英国尤斯伯恩出版公司', category: '科普百科', chars: 0, series: '揭秘系列' },
        '揭秘太空': { author: '英国尤斯伯恩出版公司', category: '科普百科', chars: 0, series: '揭秘系列' },
        '揭秘人体': { author: '英国尤斯伯恩出版公司', category: '科普百科', chars: 0, series: '揭秘系列' },
        '揭秘恐龙': { author: '英国尤斯伯恩出版公司', category: '科普百科', chars: 0, series: '揭秘系列' },
        '恐龙百科全书': { author: '英国DK公司', category: '科普百科', chars: 0, series: '' },
        '动物百科全书': { author: '英国DK公司', category: '科普百科', chars: 0, series: '' },
        '地球百科全书': { author: '英国DK公司', category: '科普百科', chars: 0, series: '' },
        'DK儿童动物大百科': { author: '英国DK公司', category: '科普百科', chars: 0, series: 'DK大百科' },
        'DK儿童恐龙大百科': { author: '英国DK公司', category: '科普百科', chars: 0, series: 'DK大百科' },
        'DK儿童科学大百科': { author: '英国DK公司', category: '科普百科', chars: 0, series: 'DK大百科' },
        'DK儿童太空大百科': { author: '英国DK公司', category: '科普百科', chars: 0, series: 'DK大百科' },

        // —— 童话故事 / 儿童文学 ——
        '安徒生童话': { author: '安徒生', category: '童话故事', chars: 100000, series: '' },
        '格林童话': { author: '格林兄弟', category: '童话故事', chars: 100000, series: '' },
        '伊索寓言': { author: '伊索', category: '童话故事', chars: 80000, series: '' },
        '一千零一夜': { author: '阿拉伯民间故事', category: '童话故事', chars: 150000, series: '' },
        '木偶奇遇记': { author: '卡洛·科洛迪', category: '童话故事', chars: 60000, series: '' },
        '爱丽丝漫游奇境': { author: '刘易斯·卡罗尔', category: '童话故事', chars: 60000, series: '' },
        '绿野仙踪': { author: '弗兰克·鲍姆', category: '童话故事', chars: 90000, series: '' },
        '彼得·潘': { author: '詹姆斯·巴里', category: '童话故事', chars: 80000, series: '' },
        '夏洛的网': { author: 'E.B.怀特', category: '儿童文学', chars: 100000, series: '' },
        '精灵鼠小弟': { author: 'E.B.怀特', category: '儿童文学', chars: 70000, series: '' },
        '吹小号的天鹅': { author: 'E.B.怀特', category: '儿童文学', chars: 90000, series: '' },
        '查理和巧克力工厂': { author: '罗尔德·达尔', category: '儿童文学', chars: 100000, series: '' },
        '女巫': { author: '罗尔德·达尔', category: '儿童文学', chars: 90000, series: '' },
        '了不起的狐狸爸爸': { author: '罗尔德·达尔', category: '儿童文学', chars: 50000, series: '' },
        '好心眼儿巨人': { author: '罗尔德·达尔', category: '儿童文学', chars: 110000, series: '' },
        '玛蒂尔达': { author: '罗尔德·达尔', category: '儿童文学', chars: 110000, series: '' },
        '窗边的小豆豆': { author: '黑柳彻子', category: '儿童文学', chars: 100000, series: '' },
        '草房子': { author: '曹文轩', category: '儿童文学', chars: 120000, series: '' },
        '青铜葵花': { author: '曹文轩', category: '儿童文学', chars: 130000, series: '' },
        '根鸟': { author: '曹文轩', category: '儿童文学', chars: 120000, series: '' },
        '长袜子皮皮': { author: '阿斯特丽德·林格伦', category: '儿童文学', chars: 120000, series: '' },
        '小飞人卡尔松': { author: '阿斯特丽德·林格伦', category: '儿童文学', chars: 100000, series: '' },
        '绿山墙的安妮': { author: '露西·蒙哥马利', category: '儿童文学', chars: 150000, series: '' },
        '秘密花园': { author: '弗朗西丝·伯内特', category: '儿童文学', chars: 130000, series: '' },
        '柳林风声': { author: '肯尼思·格雷厄姆', category: '儿童文学', chars: 100000, series: '' },
        '小鹿斑比': { author: '费利克斯·萨尔滕', category: '儿童文学', chars: 90000, series: '' },
        '尼尔斯骑鹅旅行记': { author: '塞尔玛·拉格洛夫', category: '儿童文学', chars: 160000, series: '' },
        '汤姆·索亚历险记': { author: '马克·吐温', category: '儿童文学', chars: 150000, series: '' },
        '哈利·波特与魔法石': { author: 'J.K.罗琳', category: '儿童文学', chars: 200000, series: '哈利·波特系列' },
        '哈利·波特与密室': { author: 'J.K.罗琳', category: '儿童文学', chars: 220000, series: '哈利·波特系列' },
        '哈利·波特与阿兹卡班的囚徒': { author: 'J.K.罗琳', category: '儿童文学', chars: 250000, series: '哈利·波特系列' },
        '哈利·波特与火焰杯': { author: 'J.K.罗琳', category: '儿童文学', chars: 300000, series: '哈利·波特系列' },

        // —— 数学思维 ——
        '数学绘本': { author: '韩国数学教育研究所', category: '数学思维', chars: 0, series: '' },
        '汉声数学图画书': { author: '汉声杂志社', category: '数学思维', chars: 0, series: '' },
        '有趣的数学': { author: '马库斯·维特', category: '数学思维', chars: 0, series: '' },
        '李毓佩数学童话': { author: '李毓佩', category: '数学思维', chars: 100000, series: '' },
        '李毓佩数学故事': { author: '李毓佩', category: '数学思维', chars: 100000, series: '' },
        '数学爷爷': { author: '李毓佩', category: '数学思维', chars: 0, series: '' },
        '阶梯数学': { author: '韩国大教出版社', category: '数学思维', chars: 0, series: '' },
        '逻辑狗': { author: '德国逻辑狗', category: '数学思维', chars: 0, series: '' },

        // —— 国学经典 ——
        '三字经': { author: '王应麟', category: '国学经典', chars: 15000, series: '' },
        '弟子规': { author: '李毓秀', category: '国学经典', chars: 10000, series: '' },
        '百家姓': { author: '佚名', category: '国学经典', chars: 10000, series: '' },
        '千字文': { author: '周兴嗣', category: '国学经典', chars: 10000, series: '' },
        '论语': { author: '孔子弟子', category: '国学经典', chars: 15000, series: '' },
        '声律启蒙': { author: '车万育', category: '国学经典', chars: 6000, series: '' },
        '笠翁对韵': { author: '李渔', category: '国学经典', chars: 6000, series: '' },
        '幼学琼林': { author: '程登吉', category: '国学经典', chars: 30000, series: '' },
        '增广贤文': { author: '佚名', category: '国学经典', chars: 15000, series: '' },
        '西游记': { author: '吴承恩', category: '儿童文学', chars: 600000, series: '' },
        '水浒传': { author: '施耐庵', category: '儿童文学', chars: 600000, series: '' },
        '三国演义': { author: '罗贯中', category: '儿童文学', chars: 600000, series: '' },
        '红楼梦': { author: '曹雪芹', category: '儿童文学', chars: 700000, series: '' },
        '山海经': { author: '佚名', category: '国学经典', chars: 30000, series: '' },
        '中国神话故事': { author: '袁珂', category: '童话故事', chars: 100000, series: '' },

        // —— 英语启蒙 ——
        '牛津阅读树': { author: 'Roderick Hunt', category: '英语启蒙', chars: 0, series: '牛津阅读树系列' },
        '牛津自然拼读': { author: 'Oxford', category: '英语启蒙', chars: 0, series: '' },
        '培生幼儿英语': { author: '培生集团', category: '英语启蒙', chars: 0, series: '' },
        '培生儿童英语': { author: '培生集团', category: '英语启蒙', chars: 0, series: '' },
        '海尼曼': { author: 'Heinemann', category: '英语启蒙', chars: 0, series: '' },
        'RAZ分级阅读': { author: 'Learning A-Z', category: '英语启蒙', chars: 0, series: '' },
        '红火箭': { author: 'Pam Holden', category: '英语启蒙', chars: 0, series: '' },
        '饼干狗': { author: 'Alyssa Satin Capucilli', category: '英语启蒙', chars: 0, series: '' },
        '小猪佩奇': { author: 'Ladybird', category: '英语启蒙', chars: 0, series: '' },
        '鹅妈妈童谣': { author: 'Mother Goose', category: '英语启蒙', chars: 0, series: '' },
        '苏斯博士': { author: 'Dr. Seuss', category: '英语启蒙', chars: 0, series: '' },
        '毛毛虫点读笔': { author: '毛毛虫', category: '英语启蒙', chars: 0, series: '' },

        // —— 习惯与品格 ——
        '肚子里有个火车站': { author: '安娜·鲁斯曼', category: '习惯与品格', chars: 0, series: '' },
        '牙齿大街的新鲜事': { author: '安娜·鲁斯曼', category: '习惯与品格', chars: 0, series: '' },
        '皮肤国的大麻烦': { author: '安娜·鲁斯曼', category: '习惯与品格', chars: 0, series: '' },
        '石头再也不乱扔': { author: '茱莉亚·库克', category: '习惯与品格', chars: 0, series: '' },
        '我的情绪小怪兽': { author: '安娜·耶纳斯', category: '习惯与品格', chars: 0, series: '' },
        '菲菲生气了': { author: '莫莉·卞', category: '习惯与品格', chars: 0, series: '' },
        '生气汤': { author: '贝蒂·贺斯特', category: '习惯与品格', chars: 0, series: '' },
        '不是所有动物都是蓝色的': { author: '阿拉斯泰尔', category: '习惯与品格', chars: 0, series: '' },
        '鳄鱼怕怕牙医怕怕': { author: '五味太郎', category: '习惯与品格', chars: 0, series: '' },
        '你看起来好像很好吃': { author: '宫西达也', category: '习惯与品格', chars: 0, series: '霸王龙系列' },
        '我是霸王龙': { author: '宫西达也', category: '习惯与品格', chars: 0, series: '霸王龙系列' },
        '你真好': { author: '宫西达也', category: '习惯与品格', chars: 0, series: '霸王龙系列' },
        '永远永远爱你': { author: '宫西达也', category: '童话故事', chars: 0, series: '霸王龙系列' },
    };

    // 将书名规整为可比较的规范形式：去标点、去空格、统一全半角
    function normalize(title) {
        return String(title || '')
            .replace(/[《》「」『』""''()（）\[\]【】·.,，。!！?？:：;；、\-—]/g, '')
            .replace(/\s+/g, '')
            .toLowerCase();
    }

    // 预构建：norm → {书名, 信息}
    const INDEX = {};
    Object.keys(DB).forEach((t) => {
        INDEX[normalize(t)] = { title: t, info: DB[t] };
    });
    // 别名也加入索引
    Object.keys(ALIAS).forEach((a) => {
        const std = ALIAS[a];
        if (DB[std]) {
            INDEX[normalize(a)] = { title: std, info: DB[std] };
        }
    });

    // 精确匹配（规范化后相等）
    function matchExact(title) {
        const key = normalize(title);
        return INDEX[key] || null;
    }

    // 编辑距离（Levenshtein），用于容错 OCR 错字
    function editDistance(a, b) {
        const m = a.length, n = b.length;
        if (!m) return n;
        if (!n) return m;
        const dp = new Array(n + 1);
        for (let j = 0; j <= n; j++) dp[j] = j;
        for (let i = 1; i <= m; i++) {
            let prev = dp[0];
            dp[0] = i;
            for (let j = 1; j <= n; j++) {
                const tmp = dp[j];
                dp[j] = Math.min(
                    dp[j] + 1,        // 删除
                    dp[j - 1] + 1,    // 插入
                    prev + (a[i - 1] === b[j - 1] ? 0 : 1) // 替换
                );
                prev = tmp;
            }
        }
        return dp[n];
    }

    // 相似度：1 - 编辑距离 / 较长串长度
    function similarity(a, b) {
        const maxLen = Math.max(a.length, b.length);
        if (!maxLen) return 0;
        return 1 - editDistance(a, b) / maxLen;
    }

    // 模糊匹配：包含关键词 / 包含关系 / 编辑距离相似，返回最相似的一条
    function matchFuzzy(title) {
        const norm = normalize(title);
        if (!norm) return null;
        let best = null, bestScore = 0;
        Object.keys(INDEX).forEach((key) => {
            const entry = INDEX[key];
            let score = 0;
            if (key === norm) { score = 1000; }
            else if (key.indexOf(norm) >= 0) { score = 500 + norm.length; }
            else if (norm.indexOf(key) >= 0) { score = 300 + key.length; }
            else if (norm.length >= 3 && key.indexOf(norm.slice(0, 3)) >= 0) { score = 100; }
            else {
                // 容错：编辑距离相似度，容忍 OCR 错 1-2 个字
                const sim = similarity(norm, key);
                if (sim >= 0.75 && Math.abs(norm.length - key.length) <= 2) {
                    // 相似度越高、书名越长（信息量越大）分越高
                    score = 60 + Math.round(sim * 100) + Math.min(key.length, 20);
                }
            }
            if (score > bestScore) { bestScore = score; best = entry; }
        });
        // 阈值：精确/包含 要求 >50；编辑距离相似 要求更高防止误匹配
        return best && bestScore > 50 ? best : null;
    }

    // 对外：查询书名，返回 { title, author, category, chars, series, source } 或 null
    function lookup(title) {
        const hit = matchExact(title) || matchFuzzy(title);
        if (!hit) return null;
        const info = hit.info;
        return {
            title: hit.title,
            author: info.author || '',
            category: info.category || '未分类',
            chars: info.chars || 0,
            series: info.series || '',
            source: 'db', // 标记知识库命中
        };
    }

    // 返回全部知识库条目数量（供界面显示）
    function size() { return Object.keys(DB).length; }

    return { lookup, matchExact, matchFuzzy, size };
})();
