// ============================================================
// 本地存储数据层（H5 版）：members / books / read_records 三张"表"
// 说明：当前版本基于浏览器 localStorage 实现，供完整功能演示与开发。
// 后续接入云服务时，仅需将本文件替换为云数据访问层（封装 cloud.database），
// 导出的接口与小程序 utils/store.js 保持一致，页面无需改动。
// 数据结构与小程序端完全一致：{ members, books, read_records }
// ============================================================

const STORAGE_KEY = 'reading_app_data_v1';

const DEFAULT_DATA = {
    members: [],       // { id, name, birth_month, created_at }
    books: [],         // { id, title, author, category, chars, cover_path, read_status, created_at }
    read_records: [],  // { id, book_id, read_type, member_ids, read_date, read_count, note, created_at }
};

function nowIso() {
    return new Date().toISOString();
}

function newId(prefix) {
    return prefix + '_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
}

function load() {
    try {
        const raw = window.localStorage.getItem(STORAGE_KEY);
        if (!raw || typeof raw !== 'object') {
            const parsed = raw ? JSON.parse(raw) : null;
            if (parsed && typeof parsed === 'object') {
                return {
                    members: Array.isArray(parsed.members) ? parsed.members : [],
                    books: Array.isArray(parsed.books) ? parsed.books : [],
                    read_records: Array.isArray(parsed.read_records) ? parsed.read_records : [],
                };
            }
        }
        return JSON.parse(JSON.stringify(DEFAULT_DATA));
    } catch (e) {
        return JSON.parse(JSON.stringify(DEFAULT_DATA));
    }
}

function save(data) {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
}

// ---------- members ----------
function listMembers() {
    return load().members;
}

function createMember({ name, birth_month }) {
    const data = load();
    const member = {
        id: newId('m'),
        name: name || '',
        birth_month: birth_month || '',
        created_at: nowIso(),
    };
    data.members.push(member);
    save(data);
    return member;
}

function updateMember(id, patch) {
    const data = load();
    const idx = data.members.findIndex((m) => m.id === id);
    if (idx >= 0) {
        data.members[idx] = Object.assign({}, data.members[idx], patch);
        save(data);
        return data.members[idx];
    }
    return null;
}

function removeMember(id) {
    const data = load();
    data.members = data.members.filter((m) => m.id !== id);
    // 同步清理阅读记录中的该人员引用
    data.read_records = data.read_records.map((r) => {
        if (Array.isArray(r.member_ids) && r.member_ids.indexOf(id) >= 0) {
            r.member_ids = r.member_ids.filter((mid) => mid !== id);
        }
        return r;
    });
    save(data);
}

// ---------- books ----------
function listBooks() {
    return load().books;
}

function findBookByTitle(title) {
    const data = load();
    const t = (title || '').trim();
    return data.books.find((b) => b.title.trim() === t) || null;
}

// 按「书名 + 作者」严格匹配，用于藏书库录入去重
function findBookByTitleAuthor(title, author) {
    const data = load();
    const t = (title || '').trim();
    const a = (author || '').trim();
    return data.books.find((b) => b.title.trim() === t && (b.author || '').trim() === a) || null;
}

function getBook(id) {
    return load().books.find((b) => b.id === id) || null;
}

function createBook({ title, author, category, chars, cover_path, read_status }) {
    const data = load();
    const book = {
        id: newId('b'),
        title: (title || '').trim(),
        author: author || '',
        category: category || '未分类',
        chars: typeof chars === 'number' ? chars : (chars || ''), // 字数，无数据为 ''
        cover_path: cover_path || '',
        read_status: read_status || '未读', // 未读/已读，记过阅读后自动置「已读」
        created_at: nowIso(),
    };
    data.books.push(book);
    save(data);
    return book;
}

function updateBook(id, patch) {
    const data = load();
    const idx = data.books.findIndex((b) => b.id === id);
    if (idx >= 0) {
        data.books[idx] = Object.assign({}, data.books[idx], patch);
        save(data);
        return data.books[idx];
    }
    return null;
}

function removeBook(id) {
    const data = load();
    data.books = data.books.filter((b) => b.id !== id);
    // 同步删除关联阅读记录
    data.read_records = data.read_records.filter((r) => r.book_id !== id);
    save(data);
}

// ---------- read_records ----------
function listRecords() {
    const data = load();
    // 按阅读日期倒序
    return data.read_records.slice().sort((a, b) => (a.read_date < b.read_date ? 1 : -1));
}

function createRecord({ book_id, read_type, member_ids, read_date, read_count, note }) {
    const data = load();
    const record = {
        id: newId('r'),
        book_id,
        read_type: read_type || '亲子阅读',
        member_ids: Array.isArray(member_ids) ? member_ids : [],
        read_date: read_date || nowIso().slice(0, 10),
        read_count: read_count || 1,
        note: note || '',
        created_at: nowIso(),
    };
    data.read_records.push(record);
    // 记过阅读后，自动把该书置为「已读」
    const bookIdx = data.books.findIndex((b) => b.id === book_id);
    if (bookIdx >= 0) {
        data.books[bookIdx].read_status = '已读';
    }
    save(data);
    return record;
}

function updateRecord(id, patch) {
    const data = load();
    const idx = data.read_records.findIndex((r) => r.id === id);
    if (idx >= 0) {
        data.read_records[idx] = Object.assign({}, data.read_records[idx], patch);
        save(data);
        return data.read_records[idx];
    }
    return null;
}

function removeRecord(id) {
    const data = load();
    data.read_records = data.read_records.filter((r) => r.id !== id);
    save(data);
}

// ---------- 演示数据 ----------
function seedDemoData() {
    if (load().members.length > 0) {
        return;
    }
    const data = load();
    const father = { id: newId('m'), name: '爸爸', birth_month: '1990-05', created_at: nowIso() };
    const mom = { id: newId('m'), name: '妈妈', birth_month: '1992-09', created_at: nowIso() };
    const ming = { id: newId('m'), name: '小明', birth_month: '2018-03', created_at: nowIso() };
    const hong = { id: newId('m'), name: '小红', birth_month: '2020-07', created_at: nowIso() };
    data.members = [father, mom, ming, hong];

    const b1 = { id: newId('b'), title: '好饿的毛毛虫', author: '艾瑞·卡尔', category: '绘本图画书', chars: '', cover_path: '', read_status: '已读', created_at: nowIso() };
    const b2 = { id: newId('b'), title: '小王子', author: '圣埃克苏佩里', category: '儿童文学', chars: 80000, cover_path: '', read_status: '已读', created_at: nowIso() };
    const b3 = { id: newId('b'), title: '神奇校车', author: '乔安娜·柯尔', category: '科普百科', chars: 120000, cover_path: '', read_status: '已读', created_at: nowIso() };
    const b4 = { id: newId('b'), title: '唐诗三百首', author: '蘅塘退士', category: '国学经典', chars: 50000, cover_path: '', read_status: '已读', created_at: nowIso() };
    const b5 = { id: newId('b'), title: '数学帮帮忙', author: '玛莎·史图尔', category: '数学思维', chars: '', cover_path: '', read_status: '已读', created_at: nowIso() };
    // 未读藏书：仅在藏书库登记，尚未记录阅读
    const b6 = { id: newId('b'), title: '猜猜我有多爱你', author: '山姆·麦克布雷尼', category: '绘本图画书', chars: '', cover_path: '', read_status: '未读', created_at: nowIso() };
    const b7 = { id: newId('b'), title: '汉字是画出来的', author: '小象汉字', category: '国学经典', chars: '', cover_path: '', read_status: '未读', created_at: nowIso() };
    const b8 = { id: newId('b'), title: '这就是二十四节气', author: '高春香', category: '科普百科', chars: '', cover_path: '', read_status: '未读', created_at: nowIso() };
    data.books = [b1, b2, b3, b4, b5, b6, b7, b8];

    data.read_records = [
        {
            id: newId('r'), book_id: b1.id, read_type: '亲子阅读',
            member_ids: [father.id, ming.id], read_date: '2026-12-10', read_count: 3, note: '毛毛虫变蝴蝶，小明很喜欢', created_at: nowIso(),
        },
        {
            id: newId('r'), book_id: b2.id, read_type: '自主阅读',
            member_ids: [ming.id, hong.id], read_date: '2026-12-08', read_count: 2, note: '', created_at: nowIso(),
        },
        {
            id: newId('r'), book_id: b3.id, read_type: '亲子阅读',
            member_ids: [father.id, ming.id], read_date: '2026-11-28', read_count: 5, note: '了解人体内部', created_at: nowIso(),
        },
        {
            id: newId('r'), book_id: b4.id, read_type: '亲子阅读',
            member_ids: [mom.id, hong.id], read_date: '2026-11-15', read_count: 4, note: '背诵静夜思', created_at: nowIso(),
        },
        {
            id: newId('r'), book_id: b5.id, read_type: '自主阅读',
            member_ids: [ming.id], read_date: '2026-10-20', read_count: 1, note: '', created_at: nowIso(),
        },
    ];
    save(data);
}

function resetDemoData() {
    save(JSON.parse(JSON.stringify(DEFAULT_DATA)));
}

// 浏览器版：暴露为全局 + CommonJS 兼容
if (typeof module !== 'undefined' && module.exports) {
    module.exports = {
        listMembers, createMember, updateMember, removeMember,
        listBooks, findBookByTitle, findBookByTitleAuthor, getBook, createBook, updateBook, removeBook,
        listRecords, createRecord, updateRecord, removeRecord,
        seedDemoData, resetDemoData,
    };
} else {
    window.ReadingStore = {
        listMembers, createMember, updateMember, removeMember,
        listBooks, findBookByTitle, findBookByTitleAuthor, getBook, createBook, updateBook, removeBook,
        listRecords, createRecord, updateRecord, removeRecord,
        seedDemoData, resetDemoData,
    };
}
