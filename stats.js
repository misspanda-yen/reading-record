// ============================================================
// 统计工具（H5 版）：月度/季度/年度视角、环比/同比、多维度分析
// 输入记录：{ read_date, read_count, book_id, book:{title,category,chars,author}, read_type, member_ids }
// 输出：当前周期与上周期统计
// 与小程序 utils/stats.js 逻辑一致。
// ============================================================

const CATEGORIES = ['绘本图画书', '科普百科', '童话故事', '儿童文学', '数学思维', '国学经典', '英语启蒙', '习惯与品格'];
const READ_TYPES = ['亲子阅读', '自主阅读'];

function pad2(n) { return n < 10 ? '0' + n : '' + n; }

// 周期键
function periodKey(dateStr, mode) {
    const parts = (dateStr || '').split('-');
    const y = parts[0] || '1970';
    const m = parseInt(parts[1] || '01', 10);
    if (mode === 'month') return y + '-' + pad2(m);
    if (mode === 'quarter') {
        const q = Math.floor((m - 1) / 3) + 1;
        return y + '-Q' + q;
    }
    return y;
}

function prevPeriodKey(key, mode) {
    if (mode === 'month') {
        const parts = key.split('-');
        let y = parseInt(parts[0], 10);
        let m = parseInt(parts[1], 10) - 1;
        if (m === 0) { m = 12; y -= 1; }
        return y + '-' + pad2(m);
    }
    if (mode === 'quarter') {
        const parts = key.split('-');
        let y = parseInt(parts[0], 10);
        let q = parseInt(parts[1].replace('Q', ''), 10) - 1;
        if (q === 0) { q = 4; y -= 1; }
        return y + '-Q' + q;
    }
    return (parseInt(key, 10) - 1) + '';
}

function periodLabel(key, mode) {
    if (mode === 'month') {
        const parts = key.split('-');
        return parts[0] + '年' + parseInt(parts[1], 10) + '月';
    }
    if (mode === 'quarter') {
        const parts = key.split('-');
        return parts[0] + '年第' + parts[1].replace('Q', '') + '季度';
    }
    return key + '年';
}

// 汇总某周期的统计
function build(records, mode, key) {
    const scoped = records.filter((r) => periodKey(r.read_date, mode) === key);

    let bookCount = 0;       // 读过的书目数（去重 book_id）
    let recordCount = 0;     // 记录条数
    let readCount = 0;       // 累计阅读次数
    let charCount = 0;       // 累计阅读字数（按 read_count 计）
    const bookIds = {};

    const categoryBookMap = {};  // 类型 -> {cnt书数, bookIds}
    const categoryReadMap = {};  // 类型 -> 次数
    const readTypeMap = {};      // 阅读类型 -> 次数
    const byBook = {};           // book_id -> 明细
    const byMember = {};         // member_id -> 明细

    scoped.forEach((r) => {
        recordCount += 1;
        const cnt = r.read_count || 1;
        readCount += cnt;

        const bid = r.book_id;
        if (!bookIds[bid]) {
            bookIds[bid] = true;
            bookCount += 1;
        }

        const book = r.book || {};
        const cat = book.category || '未分类';
        if (!categoryBookMap[cat]) categoryBookMap[cat] = { cnt: 0, bookIds: {} };
        if (!categoryBookMap[cat].bookIds[bid]) {
            categoryBookMap[cat].bookIds[bid] = true;
            categoryBookMap[cat].cnt += 1;
        }
        categoryReadMap[cat] = (categoryReadMap[cat] || 0) + cnt;

        const rt = r.read_type || '亲子阅读';
        readTypeMap[rt] = (readTypeMap[rt] || 0) + cnt;

        if (typeof book.chars === 'number' && book.chars > 0) {
            charCount += book.chars * cnt;
        }

        if (!byBook[bid]) {
            byBook[bid] = { book_id: bid, title: book.title || '', author: book.author || '', category: cat, chars: book.chars || '', count: 0, readType: rt };
        }
        byBook[bid].count += cnt;

        (r.member_ids || []).forEach((mid) => {
            if (!byMember[mid]) {
                byMember[mid] = { member_id: mid, bookIds: {}, bookCount: 0, readCount: 0, charCount: 0, readTypes: {}, recent: '' };
            }
            const m = byMember[mid];
            m.readCount += cnt;
            if (!m.bookIds[bid]) {
                m.bookIds[bid] = true;
                m.bookCount += 1;
            }
            if (typeof book.chars === 'number' && book.chars > 0) {
                m.charCount += book.chars * cnt;
            }
            m.readTypes[rt] = (m.readTypes[rt] || 0) + cnt;
            if (!m.recent || r.read_date > m.recent) m.recent = r.read_date;
        });
    });

    return {
        bookCount, recordCount, readCount, charCount,
        categoryBookMap,
        categoryReadMap,
        readTypeMap,
        byBook: Object.values(byBook).sort((a, b) => b.count - a.count),
        byMember,
    };
}

function compute(records, mode, currentKey) {
    const current = build(records, mode, currentKey);
    const prevKey = prevPeriodKey(currentKey, mode);
    const prev = build(records, mode, prevKey);
    return { current, prev, currentKey, prevKey, label: periodLabel(currentKey, mode) };
}

function rate(current, prev) {
    if (!prev || prev === 0) return current > 0 ? 100 : 0;
    return Math.round(((current - prev) / prev) * 100);
}

// 浏览器版：暴露为全局 + CommonJS 兼容
if (typeof module !== 'undefined' && module.exports) {
    module.exports = { CATEGORIES, READ_TYPES, periodKey, periodLabel, compute, rate };
} else {
    window.ReadingStats = { CATEGORIES, READ_TYPES, periodKey, periodLabel, compute, rate };
}
