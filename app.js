// ============================================================
// 亲子阅读记录 · H5 主应用逻辑
// 依赖：window.ReadingStore（store.js）、window.ReadingStats（stats.js）
// ============================================================

(function () {
    const Store = window.ReadingStore;
    const Stats = window.ReadingStats;

    const CAT_COLORS = {
        '绘本图画书': '#d96b3f',
        '科普百科': '#6b8ba8',
        '童话故事': '#a2506b',
        '儿童文学': '#5b7d5a',
        '数学思维': '#e0a83f',
        '国学经典': '#8a6d3b',
        '英语启蒙': '#4f7fa8',
        '习惯与品格': '#c07a52',
        '未分类': '#a89c88',
    };
    const AV_COLORS = ['#d96b3f', '#5b7d5a', '#6b8ba8', '#a2506b', '#e0a83f', '#8a6d3b'];
    const READ_TYPES = ['亲子阅读', '自主阅读'];

    const $ = (sel) => document.querySelector(sel);
    const $$ = (sel) => Array.from(document.querySelectorAll(sel));

    function colorOf(cat) { return CAT_COLORS[cat] || '#a89c88'; }
    function esc(s) {
        return String(s == null ? '' : s).replace(/[&<>"']/g, (m) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]));
    }
    function fmtWan(n) { return (n >= 10000 ? (n / 10000).toFixed(1) + '万' : String(n)); }
    function fmtChars(n) { if (!n || n <= 0) return '0'; return (n / 10000).toFixed(1); }
    function today() { const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }

    // ============================================================
    // 全局状态
    // ============================================================
    const state = {
        tab: 'record',
        // 统计页筛选
        stMode: 'quarter',       // month/quarter/year
        stModeIndex: 1,
        stPeriodKeys: [],
        stPeriodIndex: 0,
        stMemberFilter: '',      // '' = 全部
        // 书单库
        bsSearch: '',
        // 藏书库
        colCats: {},             // 缓存分类分布
        // 封面图 dataURL（file input 不能直接赋值，用此变量暂存）
        coverDataUrl: '',
    };

    const MODES = ['月', '季', '年'];
    const MODE_VALUES = ['month', 'quarter', 'year'];

    // ============================================================
    // 数据访问封装（带 book 信息，供统计）
    // ============================================================
    function getScopedRecords() {
        let records = Store.listRecords().map((r) => {
            const book = Store.getBook(r.book_id) || {};
            return Object.assign({}, r, {
                book: {
                    title: book.title,
                    category: book.category,
                    chars: book.chars,
                    author: book.author,
                },
            });
        });
        const mf = state.stMemberFilter;
        if (mf) records = records.filter((r) => (r.member_ids || []).indexOf(mf) >= 0);
        return records;
    }

    // ============================================================
    // Tab 切换
    // ============================================================
    function switchTab(tab) {
        state.tab = tab;
        $$('.tabbar-item').forEach((el) => el.classList.toggle('active', el.dataset.tab === tab));
        $$('.page-panel').forEach((el) => el.classList.toggle('active', el.id === 'page-' + tab));
        // 渲染当前页
        if (tab === 'record') renderRecord();
        else if (tab === 'stats') renderStats();
        else if (tab === 'booklist') renderBooklist();
        else if (tab === 'collection') renderCollection();
        else if (tab === 'mine') renderMine();
        window.scrollTo(0, 0);
    }

    // ============================================================
    // 记录页
    // ============================================================
    function renderRecord() {
        const records = Store.listRecords().slice(0, 30);
        const container = $('#record-list');
        const bookById = {};
        Store.listBooks().forEach((b) => { bookById[b.id] = b; });
        const memberById = {};
        Store.listMembers().forEach((m) => { memberById[m.id] = m; });

        if (!records.length) {
            container.innerHTML = '<div class="empty">还没有阅读记录，点击下方「记录一本书」开始吧 🌱</div>';
        } else {
            container.innerHTML = records.map((r) => {
                const b = bookById[r.book_id] || {};
                const names = (r.member_ids || []).map((mid) => (memberById[mid] ? memberById[mid].name : '未知')).join('、');
                return '<div class="record-card">' +
                    '<div class="rc-cover" style="background:' + colorOf(b.category || '未分类') + '">' + esc((b.title || '?')[0]) + '</div>' +
                    '<div class="rc-main">' +
                        '<div class="rc-title">' + esc(b.title || '未知书目') + '</div>' +
                        '<div class="rc-meta">' + esc(b.author || '') + (b.author ? ' · ' : '') + esc(b.category || '未分类') + '</div>' +
                        '<div class="rc-meta">' + esc(r.read_date || '') + ' · ' + esc(r.read_type || '亲子阅读') + ' · ' + esc(names || '—') + '</div>' +
                        (r.note ? '<div class="rc-note">📝 ' + esc(r.note) + '</div>' : '') +
                    '</div>' +
                    '<div class="rc-count">' + (r.read_count || 1) + '次</div>' +
                '</div>';
            }).join('');
        }
        $('#record-count').textContent = Store.listRecords().length;
    }

    // ============================================================
    // 记录一本书 Modal
    // ============================================================
    function openRecordModal() {
        const members = Store.listMembers();
        const books = Store.listBooks();
        $('#modal-title').textContent = '记录一本书';

        // 书目选择（从藏书库/手动新建）
        let bookOpts = '<option value="">--- 从藏书库选择 / 或手动新建 ---</option>';
        books.forEach((b) => { bookOpts += '<option value="' + b.id + '">' + esc(b.title) + '</option>'; });
        $('#modal-book').innerHTML = bookOpts;

        // 也可手动输入书名新建（自动识别为后续云服务能力，见底部说明）
        $('#modal-title-input').value = '';
        $('#modal-author').value = '';
        $('#modal-category').value = '绘本图画书';
        $('#modal-chars').value = '';
        $('#modal-readtype').innerHTML = READ_TYPES.map((t) => '<button type="button" class="seg sel" data-t="' + t + '">' + t + '</button>').join('');
        $('#modal-note').value = '';
        $('#modal-date').value = today();

        // 参与人多选
        const memberWrap = $('#modal-members');
        memberWrap.innerHTML = members.length
            ? members.map((m) => '<label class="chk"><input type="checkbox" value="' + m.id + '"> ' + esc(m.name) + '</label>').join('')
            : '<div class="empty-sm">暂无参与人员，请先到「我的」添加。</div>';

        // 封面图
        state.coverDataUrl = '';
        $('#modal-cover').value = '';
        $('#modal-cover-preview').style.display = 'none';

        showModal();
    }

    // 简化：当前版本手动录入 + 可选封面。自动识别书名/类型/字数在云服务接入后启用（见代码末尾）。
    function submitRecord() {
        const bookSel = $('#modal-book').value;
        let bookId = bookSel;
        if (!bookId) {
            const title = $('#modal-title-input').value.trim();
            if (!title) { alert('请选择藏书中书目，或输入书名新建。'); return; }
            const author = $('#modal-author').value.trim();
            const category = $('#modal-category').value;
            const chars = $('#modal-chars').value ? Number($('#modal-chars').value) : '';
            const cover = state.coverDataUrl || '';
            const book = Store.createBook({ title, author, category, chars, cover_path: cover, read_status: '未读' });
            bookId = book.id;
        }

        const readType = $('#modal-readtype').querySelector('.seg.sel').dataset.t || '亲子阅读';
        const member_ids = $$('#modal-members input:checked').map((i) => i.value);
        const read_date = $('#modal-date').value || today();
        const note = $('#modal-note').value.trim();
        const readCount = Number($('#modal-count').value) || 1;

        Store.createRecord({ book_id: bookId, read_type: readType, member_ids, read_date, read_count: readCount, note });
        hideModal();
        renderRecord();
    }

    // ============================================================
    // 统计页
    // ============================================================
    function refreshStatKeys() {
        const records = getScopedRecords();
        const mode = MODE_VALUES[state.stModeIndex];
        const keys = {};
        records.forEach((r) => { keys[Stats.periodKey(r.read_date, mode)] = true; });
        let list = Object.keys(keys).sort();
        if (list.length === 0) {
            const now = new Date();
            const mm = String(now.getMonth() + 1).padStart(2, '0');
            list = [Stats.periodKey(now.getFullYear() + '-' + mm + '-01', mode)];
        }
        state.stPeriodKeys = list;
        state.stPeriodIndex = list.length - 1;
    }

    function renderStats() {
        const mode = MODE_VALUES[state.stModeIndex];
        const result = Stats.compute(getScopedRecords(), mode, state.stPeriodKeys[state.stPeriodIndex] || '');
        if (!result) { $('#stats-content').innerHTML = '<div class="empty">没有数据</div>'; return; }
        const cur = result.current;
        const prev = result.prev;

        // 环比计算
        function delta(curV, prevV) { return curV - prevV; }
        const fmtWanD = (d) => (d >= 10000 ? (d / 10000).toFixed(1) + '万' : String(d));
        const signed = (d) => (d >= 0 ? '+' : '') + d;
        const deltaCls = (d) => (d >= 0 ? 'up' : 'down');

        const bookD = delta(cur.bookCount, prev.bookCount);
        const countD = delta(cur.readCount, prev.readCount);
        const charD = delta(cur.charCount, prev.charCount);
        const charText = (charD >= 0 ? '+' : '') + Math.abs(charD).toFixed(0) + '字';

        let html = '';
        // 周期选择
        html += '<div class="seg-wrap"><div class="seg-group">' +
            MODES.map((m, i) => '<button class="seg ' + (state.stModeIndex === i ? 'sel' : '') + '" data-mode="' + i + '">' + m + '</button>').join('') +
            '</div></div>';
        html += '<div class="chiprow"><label class="chip-label">周期</label><div class="select-wrap"><select id="st-period">' +
            state.stPeriodKeys.map((k, i) => '<option value="' + i + '"' + (state.stPeriodIndex === i ? ' selected' : '') + '>' + Stats.periodLabel(k, mode) + '</option>').join('') +
            '</select></div></div>';
        html += '<div class="chiprow"><label class="chip-label">参与人</label><div class="select-wrap"><select id="st-member"><option value="">全部</option>' +
            Store.listMembers().map((m) => '<option value="' + m.id + '"' + (state.stMemberFilter === m.id ? ' selected' : '') + '>' + esc(m.name) + '</option>').join('') +
            '</select></div></div>';

        // 概览卡片
        html += '<div class="stat-grid">' +
            '<div class="stat"><div class="stat-label">读过的书</div><div class="stat-value">' + cur.bookCount + '</div><div class="stat-foot">本</div></div>' +
            '<div class="stat"><div class="stat-label">阅读次数</div><div class="stat-value">' + cur.readCount + '</div><div class="stat-foot">次</div></div>' +
            '<div class="stat"><div class="stat-label">阅读字数</div><div class="stat-value">' + fmtWan(cur.charCount) + '</div><div class="stat-foot">公开纸质版字数</div></div>' +
            '</div>';

        // 环比卡片
        html += '<div class="section"><div class="section-head"><div class="section-title">与上一周期对比</div><div class="section-hint">' + Stats.periodLabel(result.prevKey, mode) + '</div></div>' +
            '<div class="rate-row">' +
            '<div class="rate-item"><div class="rate-label">书目</div><div class="rate-num ' + deltaCls(bookD) + '">' + signed(bookD) + '</div></div>' +
            '<div class="rate-item"><div class="rate-label">次数</div><div class="rate-num ' + deltaCls(countD) + '">' + signed(countD) + '</div></div>' +
            '<div class="rate-item"><div class="rate-label">字数(万)</div><div class="rate-num ' + deltaCls(charD) + '">' + (charD >= 0 ? '+' : '') + (charD / 10000).toFixed(1) + '</div></div>' +
            '</div></div>';

        // 类型分布
        const catEntries = Object.entries(cur.categoryBookMap);
        if (catEntries.length) {
            const maxCat = Math.max.apply(null, catEntries.map((e) => e[1].cnt));
            html += '<div class="section"><div class="section-head"><div class="section-title">书目类型分布</div><div class="section-hint">按读过的书目归入的类型</div></div><div class="cat-grid">' +
                catEntries.sort((a, b) => b[1].cnt - a[1].cnt).map(([name, info]) => {
                    const readTimes = cur.categoryReadMap[name] || 0;
                    return '<div class="cat-card"><div class="cat-top"><span class="cat-name">' + esc(name) + '</span><span class="cat-count">' + info.cnt + ' 本 · ' + readTimes + ' 次</span></div>' +
                        '<div class="cat-bar"><div class="cat-fill" style="width:' + (info.cnt / maxCat * 100).toFixed(0) + '%;background:' + colorOf(name) + '"></div></div></div>';
                }).join('') + '</div></div>';
        }

        // 阅读方式
        const rtTotal = (cur.readTypeMap['亲子阅读'] || 0) + (cur.readTypeMap['自主阅读'] || 0);
        html += '<div class="section"><div class="section-head"><div class="section-title">阅读方式</div><div class="section-hint">亲子共读 / 自主阅读</div></div><div class="readtype-row">' +
            READ_TYPES.map((name) => {
                const v = cur.readTypeMap[name] || 0;
                const pct = rtTotal ? Math.round(v / rtTotal * 100) : 0;
                const c = name === '亲子阅读' ? CAT_COLORS['绘本图画书'] : CAT_COLORS['儿童文学'];
                return '<div class="rt-chip"><div class="rt-name">' + name + '</div><div class="rt-value" style="color:' + c + '">' + v + '<span style="font-size:13px;color:var(--ink-soft);font-weight:500"> 次 · ' + pct + '%</span></div></div>';
            }).join('') + '</div></div>';

        // 书目排行
        if (cur.byBook.length) {
            html += '<div class="section"><div class="section-head"><div class="section-title">书目阅读排行</div><div class="section-hint">按累计阅读次数</div></div><div class="book-list">' +
                cur.byBook.map((b, i) => {
                    const c = colorOf(b.category);
                    return '<div class="book-row"><div class="book-rank ' + (i < 3 ? 'top' : '') + '">' + (i + 1) + '</div>' +
                        '<div class="book-cover" style="background:' + c + '">' + esc((b.title || '?')[0]) + '</div>' +
                        '<div class="book-info"><div class="book-name">' + esc(b.title) + '</div><div class="book-meta">' + esc(b.author || '') + (b.author ? ' · ' : '') + esc(b.category) + '</div></div>' +
                        '<div class="book-count">' + b.count + ' 次</div></div>';
                }).join('') + '</div></div>';
        }

        // 参与人统计
        const memberStats = Store.listMembers().map((m) => {
            const info = cur.byMember[m.id];
            if (!info) return null;
            const typeLabels = Object.keys(info.readTypes).filter((t) => info.readTypes[t] > 0);
            return Object.assign({}, m, {
                bookCount: info.bookCount,
                readCount: info.readCount,
                charCount: info.charCount,
                typeLabels: typeLabels.length ? typeLabels : ['亲子阅读'],
            });
        }).filter(Boolean).sort((a, b) => b.readCount - a.readCount);
        if (memberStats.length) {
            html += '<div class="section"><div class="section-head"><div class="section-title">按参与人统计</div><div class="section-hint">读过的书 · 阅读次数 · 阅读字数</div></div><div class="member-grid">' +
                memberStats.map((m, i) => {
                    const tags = m.typeLabels.map((t) => '<span class="type-tag" style="background:' + (t === '亲子阅读' ? CAT_COLORS['绘本图画书'] : CAT_COLORS['儿童文学']) + '">' + t + '</span>').join('');
                    return '<div class="member-card"><div class="member-av" style="background:' + AV_COLORS[i % AV_COLORS.length] + '">' + esc(m.name[0]) + '</div>' +
                        '<div class="member-name">' + esc(m.name) + '</div><div class="member-sub">' + (m.birth_month ? '出生 ' + m.birth_month : '') + '</div>' +
                        '<div class="member-stat-row"><div class="member-stat-item"><div class="v">' + m.bookCount + '</div><div class="l">读过书</div></div>' +
                        '<div class="member-stat-item"><div class="v">' + m.readCount + '</div><div class="l">阅读次数</div></div>' +
                        '<div class="member-stat-item"><div class="v">' + fmtChars(m.charCount) + '</div><div class="l">阅读字数(万)</div></div></div>' +
                        '<div class="member-types">' + tags + '</div></div>';
                }).join('') + '</div></div>';
        }

        $('#stats-content').innerHTML = html;

        // 绑定事件
        $$('#stats-content .seg[data-mode]').forEach((b) => b.addEventListener('click', () => { state.stModeIndex = Number(b.dataset.mode); refreshStatKeys(); renderStats(); }));
        $('#st-period').addEventListener('change', (e) => { state.stPeriodIndex = Number(e.target.value); renderStats(); });
        $('#st-member').addEventListener('change', (e) => { state.stMemberFilter = e.target.value; refreshStatKeys(); renderStats(); });
    }

    // ============================================================
    // 书单库（已读过的书）
    // ============================================================
    function renderBooklist() {
        const q = state.bsSearch.trim().toLowerCase();
        const records = Store.listRecords();
        const bookById = {};
        Store.listBooks().forEach((b) => { bookById[b.id] = b; });
        // 聚合每本书资料
        const agg = {}; // book_id -> {count, readers:[], types:Set, dates:[]}
        records.forEach((r) => {
            if (!agg[r.book_id]) agg[r.book_id] = { count: 0, readers: [], types: new Set(), dates: [], last: '' };
            agg[r.book_id].count += (r.read_count || 1);
            (r.member_ids || []).forEach((mid) => { if (agg[r.book_id].readers.indexOf(mid) < 0) agg[r.book_id].readers.push(mid); });
            agg[r.book_id].types.add(r.read_type || '亲子阅读');
            agg[r.book_id].dates.push(r.read_date);
            if (r.read_date > agg[r.book_id].last) agg[r.book_id].last = r.read_date;
        });

        const memberById = {};
        Store.listMembers().forEach((m) => { memberById[m.id] = m; });

        let list = Object.keys(agg).map((bid) => ({ book: bookById[bid] || {}, g: agg[bid] }));
        if (q) {
            list = list.filter((x) => (x.book.title || '').toLowerCase().indexOf(q) >= 0 || (x.book.author || '').toLowerCase().indexOf(q) >= 0);
        }
        list.sort((a, b) => b.g.count - a.g.count);

        const container = $('#booklist-list');
        if (!list.length) {
            container.innerHTML = '<div class="empty">' + (q ? '没有匹配的书目' : '还没有已读书目') + '</div>';
        } else {
            container.innerHTML = list.map((x) => {
                const b = x.book, g = x.g;
                const c = colorOf(b.category || '未分类');
                const readers = g.readers.map((mid) => (memberById[mid] ? memberById[mid].name : '未知')).join('、');
                const types = Array.from(g.types).join('/');
                return '<div class="record-card">' +
                    '<div class="rc-cover" style="background:' + c + '">' + esc((b.title || '?')[0]) + '</div>' +
                    '<div class="rc-main">' +
                        '<div class="rc-title">' + esc(b.title || '未知书目') + '</div>' +
                        '<div class="rc-meta">' + esc(b.author || '') + (b.author ? ' · ' : '') + esc(b.category || '未分类') + '</div>' +
                        '<div class="rc-meta">类型 ' + esc(types) + ' · 参与 ' + esc(readers || '—') + '</div>' +
                        '<div class="rc-meta">最近 ' + (g.last || '—') + ' · 共 ' + g.dates.length + ' 次记录</div>' +
                    '</div>' +
                    '<div class="rc-count">' + g.count + '次</div>' +
                '</div>';
            }).join('');
        }
    }

    // ============================================================
    // 藏书库
    // ============================================================
    function renderCollection() {
        const books = Store.listBooks();
        const readBooks = books.filter((b) => b.read_status === '已读').length;
        const unreadBooks = books.length - readBooks;

        // 分类分布
        const catCount = {};
        books.forEach((b) => { catCount[b.category || '未分类'] = (catCount[b.category || '未分类'] || 0) + 1; });
        const catEntries = Object.entries(catCount).sort((a, b) => b[1] - a[1]);

        let html = '';
        html += '<div class="stat-grid">' +
            '<div class="stat"><div class="stat-label">藏书总数</div><div class="stat-value">' + books.length + '</div><div class="stat-foot">本</div></div>' +
            '<div class="stat"><div class="stat-label">已读</div><div class="stat-value" style="color:var(--leaf)">' + readBooks + '</div><div class="stat-foot">本</div></div>' +
            '<div class="stat"><div class="stat-label">未读</div><div class="stat-value" style="color:var(--ink-faint)">' + unreadBooks + '</div><div class="stat-foot">本</div></div>' +
            '</div>';

        if (catEntries.length) {
            const maxCat = Math.max.apply(null, catEntries.map((e) => e[1]));
            html += '<div class="section"><div class="section-head"><div class="section-title">藏书类型分布</div><div class="section-hint">判断购书倾向</div></div><div class="cat-grid">' +
                catEntries.map(([name, cnt]) => '<div class="cat-card"><div class="cat-top"><span class="cat-name">' + esc(name) + '</span><span class="cat-count">' + cnt + ' 本</span></div>' +
                    '<div class="cat-bar"><div class="cat-fill" style="width:' + (cnt / maxCat * 100).toFixed(0) + '%;background:' + colorOf(name) + '"></div></div></div>').join('') +
                '</div></div>';
        }

        html += '<div class="section"><div class="section-head"><div class="section-title">全部藏书</div><div class="section-hint">' + books.length + ' 本</div></div><div class="book-list">' +
            (books.length ? books.map((b) => {
                const c = colorOf(b.category || '未分类');
                const statusTag = b.read_status === '已读'
                    ? '<span style="color:var(--leaf);font-size:11px">已读</span>'
                    : '<span style="color:var(--ink-faint);font-size:11px">未读</span>';
                return '<div class="book-row"><div class="book-cover" style="background:' + c + '">' + esc((b.title || '?')[0]) + '</div>' +
                    '<div class="book-info"><div class="book-name">' + esc(b.title) + '</div><div class="book-meta">' + esc(b.author || '') + (b.author ? ' · ' : '') + esc(b.category || '未分类') + (b.chars ? ' · ' + fmtChars(b.chars) + '万字' : '') + '</div></div>' +
                    '<div class="book-count">' + statusTag + '</div></div>';
            }).join('') : '<div class="empty">藏书库暂无藏书</div>') +
            '</div></div>';

        $('#collection-content').innerHTML = html;
    }

    function openCollectionModal() {
        $('#col-title').value = '';
        $('#col-author').value = '';
        $('#col-category').value = '绘本图画书';
        $('#col-chars').value = '';
        showColModal();
    }

    function submitCollection() {
        const title = $('#col-title').value.trim();
        if (!title) { alert('请输入书名。'); return; }
        const author = $('#col-author').value.trim();
        const category = $('#col-category').value;
        const chars = $('#col-chars').value ? Number($('#col-chars').value) : '';
        Store.createBook({ title, author, category, chars, cover_path: '', read_status: '未读' });
        hideColModal();
        renderCollection();
    }

    // ============================================================
    // 我的（参与人员管理）
    // ============================================================
    function renderMine() {
        const members = Store.listMembers();
        const container = $('#mine-members');
        container.innerHTML = members.length
            ? members.map((m, i) => '<div class="member-card"><div class="member-av" style="background:' + AV_COLORS[i % AV_COLORS.length] + '">' + esc(m.name[0]) + '</div>' +
                '<div class="member-name">' + esc(m.name) + '</div><div class="member-sub">' + (m.birth_month ? '出生 ' + m.birth_month : '未设置出生月份') + '</div>' +
                '<div class="member-actions"><button class="btn-mini" data-del="' + m.id + '">删除</button></div></div>').join('')
            : '<div class="empty">暂无参与人员</div>';
        $$('#mine-members [data-del]').forEach((b) => b.addEventListener('click', () => {
            if (confirm('确定删除该参与人员？')) { Store.removeMember(b.dataset.del); renderMine(); }
        }));
        $('#mine-data-note').textContent = nowDataNote();
    }

    function nowDataNote() {
        return '已记录 ' + Store.listRecords().length + ' 条阅读，藏书 ' + Store.listBooks().length + ' 本，参与人员 ' + Store.listMembers().length + ' 人。';
    }

    // ============================================================
    // Modal 控制
    // ============================================================
    function showModal() {
        $('#modal-overlay').classList.remove('col');
        $('#modal-overlay').classList.add('open');
    }
    function hideModal() {
        $('#modal-overlay').classList.remove('open');
    }
    function showColModal() {
        $('#col-modal').classList.add('open');
    }
    function hideColModal() {
        $('#col-modal').classList.remove('open');
    }

    // 参与人 / 照片处理等事件绑定
    function bindEvents() {
        // Tab 栏
        $$('.tabbar-item').forEach((el) => el.addEventListener('click', () => switchTab(el.dataset.tab)));

        // 记录 modal
        $('#open-record').addEventListener('click', openRecordModal);
        $('#modal-cancel').addEventListener('click', hideModal);
        $('#modal-cancel2').addEventListener('click', hideModal);
        $('#modal-save').addEventListener('click', submitRecord);
        $('#modal-overlay').addEventListener('click', (e) => { if (e.target === e.currentTarget) hideModal(); });

        // 阅读类型分段选择
        $('#modal-readtype').addEventListener('click', (e) => {
            const b = e.target.closest('.seg'); if (!b) return;
            $$('#modal-readtype .seg').forEach((s) => s.classList.remove('sel'));
            b.classList.add('sel');
        });

        // 封面文件选择（压缩存 dataURL，暂存到 state.coverDataUrl）
        $('#modal-cover').addEventListener('change', (e) => {
            const file = e.target.files[0];
            if (!file) return;
            const reader = new FileReader();
            reader.onload = (ev) => {
                const img = document.createElement('img');
                img.onload = () => {
                    const canvas = document.createElement('canvas');
                    const maxW = 480;
                    const scale = img.width > maxW ? maxW / img.width : 1;
                    canvas.width = img.width * scale;
                    canvas.height = img.height * scale;
                    canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
                    const dataUrl = canvas.toDataURL('image/jpeg', 0.7);
                    state.coverDataUrl = dataUrl;
                    const pv = $('#modal-cover-preview');
                    pv.src = dataUrl; pv.style.display = 'block';
                };
                img.src = ev.target.result;
            };
            reader.readAsDataURL(file);
        });

        // 藏书 modal
        $('#open-collection').addEventListener('click', openCollectionModal);
        $('#col-cancel').addEventListener('click', hideColModal);
        $('#col-cancel2').addEventListener('click', hideColModal);
        $('#col-save').addEventListener('click', submitCollection);
        $('#col-modal').addEventListener('click', (e) => { if (e.target === e.currentTarget) hideColModal(); });

        // 书单库搜索
        $('#bs-search').addEventListener('input', (e) => { state.bsSearch = e.target.value; renderBooklist(); });

        // 我的-新增人员
        $('#mine-add').addEventListener('click', () => {
            const name = prompt('输入参与人员姓名（如 爸爸 / 小明）：');
            if (!name) return;
            const birth = prompt('输入出生年月（如 2018-03，可留空）：') || '';
            Store.createMember({ name, birth_month: birth });
            renderMine();
        });
    }

    // ============================================================
    // 初始化
    // ============================================================
    function init() {
        Store.seedDemoData();
        bindEvents();
        refreshStatKeys();
        switchTab('record');
    }

    document.addEventListener('DOMContentLoaded', init);
})();
