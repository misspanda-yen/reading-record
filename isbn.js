// ============================================================
// ISBN → 图书信息 联网查询模块
// 依赖：无（纯 fetch）
// 用途：通过 ISBN 在线查询书名 / 作者 / 分类 / 出版社等信息。
// 数据源：Google Books 优先，Open Library 兜底。
// 暴露：window.ISBN  { lookup(isbn), normalizeIsbn }
// 注意：需要联网。离线时返回 null，由上层回退到 OCR 方案。
// ============================================================

window.ISBN = (function () {
    'use strict';

    // 清洗 ISBN：去横杠/空格，仅保留 10 或 13 位数字
    function normalizeIsbn(raw) {
        const s = String(raw || '').replace(/[^0-9Xx]/g, '').toUpperCase();
        if (s.length === 10 || s.length === 13) return s;
        return '';
    }

    // 分类关键词映射（粗略，供界面选择）
    function guessCategory(title) {
        const t = title || '';
        if (/数学|数理|算术|思维/.test(t)) return '数学思维';
        if (/英语|abc|phonics|自然拼读|字母/i.test(t) && /english|phonics|abc/i.test(t)) return '英语启蒙';
        if (/恐龙|宇宙|太空|海洋|动物|昆虫|百科|科学|自然|身体|天气|地球/.test(t)) return '科普百科';
        if (/古诗|唐诗|论语|三字经|国学|成语|诗经|历史|传统/.test(t)) return '国学经典';
        if (/英文|英语|alphabet|english/i.test(t)) return '英语启蒙';
        if (/习惯|情绪|品格|勇气|分享|礼仪|安全/.test(t)) return '习惯与品格';
        if (/童话|寓言|故事|传说/.test(t)) return '童话故事';
        if (/绘本|图画|亲子/.test(t)) return '绘本图画书';
        return '未分类';
    }

    // 作者列表 → 字符串（取前两位，去除籍贯等冗余）
    function joinAuthors(authors) {
        if (!authors || !authors.length) return '';
        return authors.slice(0, 2).join(' · ');
    }

    // 主数据源：Google Books
    async function fromGoogle(isbn) {
        const url = 'https://www.googleapis.com/books/v1/volumes?q=isbn:' + isbn;
        const r = await fetch(url);
        if (!r.ok) return null;
        const j = await r.json();
        const item = j && j.items && j.items[0];
        if (!item || !item.volumeInfo) return null;
        const vi = item.volumeInfo;
        const title = vi.title || '';
        if (!title) return null;
        return {
            title: title,
            author: joinAuthors(vi.authors),
            publisher: vi.publisher || '',
            publishedDate: vi.publishedDate || '',
            category: guessCategory(title),
            chars: 0,
            source: 'google',
        };
    }

    // 兜底数据源：Open Library
    async function fromOpenLibrary(isbn) {
        const url = 'https://openlibrary.org/api/books?bibkeys=ISBN:' + isbn + '&format=json&jscmd=data';
        const r = await fetch(url);
        if (!r.ok) return null;
        const j = await r.json();
        const key = 'ISBN:' + isbn;
        const item = j && j[key];
        if (!item) return null;
        const title = item.title || '';
        if (!title) return null;
        const authors = (item.authors || []).map((a) => a.name);
        return {
            title: title,
            author: authors.slice(0, 2).join(' · '),
            publisher: (item.publishers && item.publishers[0] && item.publishers[0].name) || '',
            publishedDate: (item.publish_date || ''),
            category: guessCategory(title),
            chars: 0,
            source: 'openlibrary',
        };
    }

    // 按书名联网搜索（封面 OCR 识别到书名后，用于补全作者/分类）
    async function searchTitle(title) {
        if (!title || !String(title).trim()) return null;
        const q = encodeURIComponent(String(title).trim());
        const url = 'https://www.googleapis.com/books/v1/volumes?q=' + q + '&maxResults=1';
        try {
            const r = await Promise.race([
                fetch(url),
                // 超时兜底：防止移动网络不佳时无限等待造成「一直转圈」
                new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), 6000)),
            ]);
            if (!r.ok) return null;
            const j = await r.json();
            const item = j && j.items && j.items[0];
            if (!item || !item.volumeInfo) return null;
            const vi = item.volumeInfo;
            if (!vi.title) return null;
            return {
                title: vi.title,
                author: joinAuthors(vi.authors),
                category: guessCategory(vi.title),
                chars: 0,
                source: 'google-title',
            };
        } catch (e) { return null; }
    }

    // 主流程：Google 优先，超时/失败回退 Open Library
    async function lookup(isbn) {
        const norm = normalizeIsbn(isbn);
        if (!norm) return null;
        try {
            const g = await Promise.race([
                fromGoogle(norm),
                new Promise((res) => setTimeout(() => res(null), 6000)), // 6s 超时
            ]);
            if (g) return g;
        } catch (e) { /* 忽略 */ }
        try {
            const o = await Promise.race([
                fromOpenLibrary(norm),
                new Promise((res) => setTimeout(() => res(null), 6000)),
            ]);
            if (o) return o;
        } catch (e) { /* 忽略 */ }
        return null;
    }

    return { lookup, searchTitle, normalizeIsbn };
})();
