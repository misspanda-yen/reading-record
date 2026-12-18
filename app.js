// ============================================================
// 亲子阅读记录 · H5 主应用逻辑
// 依赖：window.ReadingStore（store.js）、window.ReadingStats（stats.js）
// ============================================================

(function () {
    const Store = window.ReadingStore;
    const Stats = window.ReadingStats;

    const CAT_COLORS = {
        '绘本图画书': '#3b82c4',
        '科普百科': '#6b8ba8',
        '童话故事': '#a2506b',
        '儿童文学': '#5b7d5a',
        '数学思维': '#e0a83f',
        '国学经典': '#8a6d3b',
        '英语启蒙': '#4f7fa8',
        '习惯与品格': '#c07a52',
        '未分类': '#a89c88',
    };
    const AV_COLORS = ['#3b82c4', '#5b7d5a', '#6b8ba8', '#a2506b', '#e0a83f', '#8a6d3b'];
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
        // 识别后的书目信息（供保存时复用/去重）
        recognizedBookId: '',    // 识别命中藏书库已有书的 id
        recognizedBookFilled: false, // 识别是否已自动填入书名/作者/类型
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
        $('#modal-title').textContent = '记录一本书';

        // 书名/作者/类型/字数：拍照识别自动填入，手动可改
        $('#modal-title-input').value = '';
        $('#modal-author').value = '';
        $('#modal-category').value = '绘本图画书';
        $('#modal-chars').value = '';
        $('#modal-note').value = '';
        $('#modal-date').value = today();

        // 阅读类型：默认亲子阅读
        $('#modal-readtype').innerHTML = READ_TYPES.map((t, i) => '<button type="button" class="seg' + (i === 0 ? ' sel' : '') + '" data-t="' + t + '">' + t + '</button>').join('');

        // 参与人员：依赖阅读类型
        renderMembersByReadType('亲子阅读');

        // 识别区状态重置
        state.coverDataUrl = '';
        state.recognizedBookId = '';
        state.recognizedBookFilled = false;
        $('#modal-cover').value = '';
        $('#modal-cover-preview').style.display = 'none';
        $('#modal-progress').style.display = 'none';
        $('#modal-result').style.display = 'none';

        showModal();
    }

    // 根据阅读类型渲染「参与人员」区块
    //  亲子阅读：默认名单内所有成员参与，隐藏勾选框，显示自动提示
    //  自主阅读：显示成员勾选框，需手动选择
    function renderMembersByReadType(readType) {
        const members = Store.listMembers();
        const autoBlock = $('#modal-members-auto');
        const chkWrap = $('#modal-members');
        if (readType === '亲子阅读') {
            autoBlock.style.display = 'block';
            chkWrap.style.display = 'none';
            chkWrap.innerHTML = '';
        } else {
            autoBlock.style.display = 'none';
            chkWrap.style.display = 'block';
            chkWrap.innerHTML = members.length
                ? members.map((m) => '<label class="chk"><input type="checkbox" value="' + m.id + '"> ' + esc(m.name) + '</label>').join('')
                : '<div class="empty-sm">暂无参与人员，请先到「我的」添加。</div>';
        }
    }

    // 保存记录
    function submitRecord() {
        // 1) 书名（拍照识别或手动输入）
        const title = $('#modal-title-input').value.trim();
        if (!title) { alert('请先拍照识别或输入书名。'); return; }

        // 2) 书目：优先复用「识别命中」的藏书库书目；否则按书名+作者查藏书库去重；没有再新建
        const author = $('#modal-author').value.trim();
        let bookId = state.recognizedBookId;
        if (!bookId) {
            const existing = Store.findBookByTitleAuthor(title, author);
            if (existing) {
                bookId = existing.id;
            } else {
                const category = $('#modal-category').value;
                const chars = $('#modal-chars').value ? Number($('#modal-chars').value) : '';
                const cover = state.coverDataUrl || '';
                // 记录一本书后，该书在藏书库中标记为「已读」（藏书库与书单库共用 books 底表）
                const book = Store.createBook({ title, author, category, chars, cover_path: cover, read_status: '未读' });
                bookId = book.id;
            }
        }

        // 3) 阅读类型：亲子阅读默认全名单；自主阅读取勾选成员
        const readType = $('#modal-readtype').querySelector('.seg.sel').dataset.t || '亲子阅读';
        let member_ids;
        if (readType === '亲子阅读') {
            member_ids = Store.listMembers().map((m) => m.id); // 默认名单内所有成员
        } else {
            member_ids = $$('#modal-members input:checked').map((i) => i.value);
            if (!member_ids.length) { alert('自主阅读请至少选择一名参与成员。'); return; }
        }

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
        // 识别状态重置
        state.recognizedBookId = '';
        $('#col-cover').value = '';
        $('#col-cover-preview').style.display = 'none';
        $('#col-progress').style.display = 'none';
        $('#col-result').style.display = 'none';
        showColModal();
    }

    function submitCollection() {
        const title = $('#col-title').value.trim();
        if (!title) { alert('请先拍照识别或输入书名。'); return; }
        const author = $('#col-author').value.trim();

        // 按「书名 + 作者」去重：藏书库已有此书，则不新建，提示复用
        let bookId = state.recognizedBookId;
        let existing = null;
        if (!bookId) {
            existing = Store.findBookByTitleAuthor(title, author);
            if (existing) { bookId = existing.id; }
        }
        if (bookId) {
            hideColModal();
            alert('藏书库中已有此书目「' + title + '」，已复用原书目，未重复新增。');
            renderCollection();
            return;
        }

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

    // ============================================================
    // 拍照封面识别（记录 / 藏书共用的统一流程）
    // ============================================================
    // 压缩图片为 dataURL，控制体积便于预览与保存
    function compressImage(file, maxW, quality) {
        maxW = maxW || 1200;
        quality = quality || 0.8;
        return new Promise((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = (e) => {
                const img = new Image();
                img.onload = () => {
                    let w = img.width, h = img.height;
                    if (w > maxW) { h = Math.round(h * maxW / w); w = maxW; }
                    const canvas = document.createElement('canvas');
                    canvas.width = w; canvas.height = h;
                    const ctx = canvas.getContext('2d');
                    ctx.drawImage(img, 0, 0, w, h);
                    resolve(canvas.toDataURL('image/jpeg', quality));
                };
                img.onerror = () => reject(new Error('图片加载失败'));
                img.src = e.target.result;
            };
            reader.onerror = () => reject(new Error('读取图片失败'));
            reader.readAsDataURL(file);
        });
    }

    // ============================================================
    // 识别入口一：封面 OCR（纯文字识别，无需联网）
    // mode = 'record'（记录一本书）| 'collection'（录入藏书）
    // ============================================================
    async function handleOcrScan(mode, e) {
        const file = e.target.files && e.target.files[0];
        if (!file) return;
        const pfx = mode === 'record' ? 'modal-' : 'col-';
        const progress = $('#' + pfx + 'progress');
        const bar = $('#' + pfx + 'progress-bar');
        const progText = $('#' + pfx + 'progress-text');
        const result = $('#' + pfx + 'result');
        const resultIcon = $('#' + pfx + 'result-icon');
        const resultText = $('#' + pfx + 'result-text');
        const preview = $('#' + pfx + 'cover-preview');
        const isRecord = mode === 'record';
        const titleInput = $(isRecord ? '#modal-title-input' : '#col-title');
        const authorInput = $(isRecord ? '#modal-author' : '#col-author');
        const catSelect = $(isRecord ? '#modal-category' : '#col-category');
        const charsInput = $(isRecord ? '#modal-chars' : '#col-chars');

        // 重置识别态
        state.recognizedBookId = '';
        state.recognizedBookFilled = false;
        result.style.display = 'none';

        // 1) 压缩图片 → 预览
        try {
            state.coverDataUrl = await compressImage(file);
            preview.src = state.coverDataUrl;
            preview.style.display = 'block';
        } catch (err) {
            // 压缩失败不阻断识别，仍用原图路径识别
            try { state.coverDataUrl = ''; } catch (e2) {}
        }

        // 2) 显示进度，开始离线 OCR
        progress.style.display = 'block';
        bar.style.width = '0%';
        progText.textContent = '正在加载识别引擎…';

        const finalizeShow = (icon, text, cls) => {
            resultIcon.textContent = icon;
            resultText.textContent = text;
            result.className = 'scan-result ' + (cls || '');
            result.style.display = 'block';
            progress.style.display = 'none';
        };

        try {
            // ============ 封面 OCR 识别书名/作者 ============
            const res = await window.Recognition.recognize(file, (ppct) => {
                bar.style.width = ppct + '%';
                progText.textContent = (ppct < 5 ? '正在加载识别引擎…' : '正在识别封面 ' + ppct + '%');
            });

            const best = (res.best || '').trim();
            const book = res.book || null;
            const ocrAuthor = (res.author || '').trim();

            if (best) {
                titleInput.value = book ? book.title : best;
                if (book) {
                    authorInput.value = book.author || '';
                    if (book.category) catSelect.value = book.category;
                    if (book.chars) charsInput.value = book.chars;
                    state.recognizedBookFilled = true;
                } else {
                    authorInput.value = ocrAuthor || '';
                }

                // 不在本地知识库 → 联网按书名补全作者/分类（无论封面还是ISBN都联网）
                let netBook = null;
                if (!book) {
                    progText.textContent = '正在联网查询「' + best + '」…';
                    try {
                        netBook = await window.ISBN.searchTitle(best);
                    } catch (e) { netBook = null; }
                    if (netBook) {
                        titleInput.value = netBook.title;
                        if (!authorInput.value) authorInput.value = netBook.author || '';
                        if (netBook.category) catSelect.value = netBook.category;
                        if (netBook.chars) charsInput.value = netBook.chars;
                        state.recognizedBookFilled = true;
                    }
                }

                // 去重复用藏书库
                const existing = Store.findBookByTitleAuthor(titleInput.value.trim(), authorInput.value.trim());
                if (existing) {
                    state.recognizedBookId = existing.id;
                    finalizeShow('📖', '识别到并命中藏书库《' + existing.title + '》，保存时复用原书目', 'ok');
                } else if (book) {
                    finalizeShow('✅', '识别成功《' + book.title + '》，已自动补全作者/类型/字数', 'ok');
                } else if (netBook) {
                    finalizeShow('✅', '识别《' + netBook.title + '》并联网补全作者/分类', 'ok');
                } else {
                    finalizeShow('🔍', '识别到《' + best + '》，本地知识库暂无此书，请核对书名与作者', 'warn');
                }
            } else {
                finalizeShow('⚠️', '未能识别到书名，请换一张更清晰的封面或手动输入', 'warn');
            }
        } catch (err) {
            console.error('封面识别 error:', err);
            finalizeShow('⚠️', '识别失败：' + ((err && err.message) || '未知错误') + '，可手动输入', 'err');
        }
    }

    // ============================================================
    // 识别入口二：条形码（摄像头实时扫 ISBN → 联网查询，快+准）
    // mode = 'record'（记录一本书）| 'collection'（录入藏书）
    // 点击「扫条形码」→ 打开摄像头扫描窗 → 识别到 ISBN → 联网查
    // ============================================================
    let scanner = null; // { mode, reader, stream }

    function openScanner(mode) {
        // 关闭上一步可能残留的扫码
        stopCamera();
        scanner = { mode: mode, reader: null, stream: null, scanning: true };
        const overlay = $('#scanner-overlay');
        const title = $('#scanner-title');
        const tip = $('#scanner-tip');
        const video = $('#scanner-video');
        overlay.classList.add('open');
        title.textContent = (mode === 'record' ? '记录一本书' : '录入藏书') + ' · 扫条形码';
        tip.textContent = '正在启动摄像头…';
        video.srcObject = null;
        startCamera();
    }

    function isSecure() {
        try { return window.isSecureContext === true; } catch (e) { return false; }
    }

    async function startCamera() {
        const tip = $('#scanner-tip');
        const video = $('#scanner-video');
        if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
            tip.textContent = '当前浏览器不支持摄像头，请升级或改用「手动输入 ISBN」';
            return;
        }
        if (!isSecure()) {
            tip.textContent = '需要 HTTPS 安全环境才能调用摄像头。请通过 https:// 地址访问（已满足则重启后重试），或「手动输入 ISBN」';
            return;
        }
        tip.textContent = '正在请求摄像头权限，请点击「允许」…';

        let stream = null;
        try {
            // 显式请求摄像头：优先后置（facingMode: environment），失败则任意摄像头
            // 同时请求合理分辨率（1280×720 优先），避免真机默认输出超高分辨率导致解码卡顿
            const constraints = {
                audio: false,
                video: {
                    facingMode: { ideal: 'environment' },
                    width: { ideal: 1280 },
                    height: { ideal: 720 },
                },
            };
            try {
                stream = await navigator.mediaDevices.getUserMedia(constraints);
            } catch (envErr) {
                // 某些设备不识别 environment → 退回任意摄像头
                stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: true });
            }

            video.srcObject = stream;
            try { await video.play(); } catch (e) { /* 已加载则忽略 */ }
            scanner.stream = stream;

            tip.textContent = '将条形码对准取景框，自动识别';
            // 自建连续解码帧循环（替代 zxing 高层 decodeFromStream，
            // 其内部 HTMLCanvasElementLuminanceSource 因静态 FRAME_INDEX 翻转灰度导致连续解码不稳定）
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

            const cap = document.createElement('canvas');
            const capCtx = cap.getContext('2d', { willReadFrequently: true });
            // 解码帧尺寸：限长边 MAX_SCAN，避免真机摄像头原始超大分辨率导致每帧 getImageData + 解码卡顿
            const MAX_SCAN = 960;
            let lastResult = null;
            let silentFrames = 0;

            const loop = () => {
                if (!scanner || !scanner.scanning) return;
                if (!video.videoWidth || video.readyState < 2) {
                    scanner.scanTimer = setTimeout(loop, 120);
                    return;
                }
                // 缩放到适合条码解码的尺寸（保持宽高比）
                const vw = video.videoWidth, vh = video.videoHeight;
                let w = vw, h = vh;
                if (Math.max(w, h) > MAX_SCAN) {
                    const s = MAX_SCAN / Math.max(w, h);
                    w = Math.round(w * s); h = Math.round(h * s);
                }
                if (cap.width !== w) { cap.width = w; cap.height = h; }
                capCtx.drawImage(video, 0, 0, w, h);
                let imd, lum;
                try {
                    imd = capCtx.getImageData(0, 0, cap.width, cap.height);
                    const d = imd.data, W = cap.width, H = cap.height;
                    lum = new Uint8ClampedArray(W * H);
                    for (let i = 0, j = 0; i < d.length; i += 4, j++) {
                        if (d[i + 3] === 0) { lum[j] = 255; }
                        else { lum[j] = (306 * d[i] + 601 * d[i + 1] + 117 * d[i + 2]) >> 10; }
                    }
                    const source = new ZXing.RGBLuminanceSource(lum, W, H);
                    const bitmap = new ZXing.BinaryBitmap(new ZXing.HybridBinarizer(source));
                    const res = reader.decode(bitmap);
                    if (res) {
                        const txt = res.getText();
                        const isbn = window.Recognition.normalizeIsbn(txt);
                        if (isbn && isbn !== lastResult) {
                            lastResult = isbn;
                            silentFrames = 0;
                            stopCamera();
                            handleIsbn(scanner.mode, isbn);
                            return;
                        }
                    }
                } catch (e) { /* 本帧未识别，忽略 */ }
                silentFrames++;
                if (silentFrames < 6) {
                    tip.textContent = '将条形码对准取景框，自动识别';
                } else {
                    tip.textContent = '未识别到，请将条形码完整、清晰地对准取景框';
                }
                scanner.scanTimer = setTimeout(loop, 120);
            };
            scanner.reader = reader; // 兼容 stopCamera 的 reader.reset()
            scanner.scanTimer = setTimeout(loop, 150);
        } catch (e) {
            console.error('摄像头启动失败:', e);
            let msg = (e && e.message) || '未知错误';
            // 常见错误人性化提示
            if (/NotAllowedError|Permission|denied|refused/i.test(msg)) {
                tip.textContent = '摄像头权限被拒绝。请在浏览器地址栏的「摄像头/权限」允许本网站，然后重新点击「扫条形码」，或「手动输入 ISBN」';
            } else if (/NotFound|no camera|Overconstrained/i.test(msg)) {
                tip.textContent = '未找到可用摄像头，或手机浏览器不允许调用。请用系统浏览器打开，或「手动输入 ISBN」';
            } else {
                tip.textContent = '摄像头启动失败：' + msg + '。可「手动输入 ISBN」';
            }
        }
    }

    function stopCamera() {
        // 停止自建解码帧循环
        if (scanner) {
            scanner.scanning = false;
            if (scanner.scanTimer) { clearTimeout(scanner.scanTimer); scanner.scanTimer = null; }
        }
        try {
            if (scanner && scanner.reader) scanner.reader.reset();
        } catch (e) {}
        try {
            if (scanner && scanner.stream && scanner.stream.getTracks) {
                scanner.stream.getTracks().forEach((t) => t.stop());
            }
        } catch (e) {}
        const video = $('#scanner-video');
        if (video) video.srcObject = null;
    }

    function closeScanner() {
        stopCamera();
        scanner = null;
        $('#scanner-overlay').classList.remove('open');
    }

    // ISBN 识别成功后：联网查询 → 填表
    async function handleIsbn(mode, isbn) {
        // 关闭扫描窗,回到对应表单弹窗
        closeScanner();
        const pfx = mode === 'record' ? 'modal-' : 'col-';
        const progress = $('#' + pfx + 'progress');
        const bar = $('#' + pfx + 'progress-bar');
        const progText = $('#' + pfx + 'progress-text');
        const result = $('#' + pfx + 'result');
        const resultIcon = $('#' + pfx + 'result-icon');
        const resultText = $('#' + pfx + 'result-text');
        const isRecord = mode === 'record';
        const titleInput = $(isRecord ? '#modal-title-input' : '#col-title');
        const authorInput = $(isRecord ? '#modal-author' : '#col-author');
        const catSelect = $(isRecord ? '#modal-category' : '#col-category');
        const charsInput = $(isRecord ? '#modal-chars' : '#col-chars');

        state.recognizedBookId = '';
        state.recognizedBookFilled = false;
        result.style.display = 'none';
        progress.style.display = 'block';
        bar.style.width = '10%';
        progText.textContent = '已识别 ISBN ' + isbn + '，正在联网查询…';

        const finalizeShow = (icon, text, cls) => {
            resultIcon.textContent = icon;
            resultText.textContent = text;
            result.className = 'scan-result ' + (cls || '');
            result.style.display = 'block';
            progress.style.display = 'none';
        };

        try {
            bar.style.width = '70%';
            let info = null;
            try { info = await window.ISBN.lookup(isbn); } catch (e) { info = null; }
            bar.style.width = '100%';

            if (info && info.title) {
                titleInput.value = info.title;
                authorInput.value = info.author || '';
                if (info.category) catSelect.value = info.category;
                if (info.chars) charsInput.value = info.chars;
                state.recognizedBookFilled = true;
                const existing = Store.findBookByTitleAuthor(titleInput.value.trim(), authorInput.value.trim());
                if (existing) {
                    state.recognizedBookId = existing.id;
                    finalizeShow('📖', '✓ 条码命中《' + existing.title + '》，保存时复用原书目', 'ok');
                } else {
                    finalizeShow('✅', '✓ 条码 ISBN ' + isbn + ' →《' + info.title + '》(' + info.source + ')，已补全作者/分类', 'ok');
                }
            } else {
                state.recognizedBookId = '';
                finalizeShow('🔍', '✓ 已验证 ISBN ' + isbn + '，但联网未查到图书信息，可手动输入书名', 'warn');
            }
        } catch (err) {
            console.error('条形码查询 error:', err);
            finalizeShow('⚠️', '查询失败：' + ((err && err.message) || '未知错误') + '，可手动输入', 'err');
        }
    }

    // 「手动输入 ISBN」：直接用输入的 ISBN 联网查询
    async function handleManualIsbn(mode) {
        const raw = prompt('输入图书 ISBN（13 位数字，封底条形码下方）：');
        if (!raw) return;
        const isbn = window.Recognition.normalizeIsbn(raw);
        if (!isbn) { alert('ISBN 格式不正确，请输入 10 或 13 位数字。'); return; }
        await handleIsbn(mode, isbn);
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

        // 阅读类型分段选择：联动「参与人员」的显示与选择
        $('#modal-readtype').addEventListener('click', (e) => {
            const b = e.target.closest('.seg'); if (!b) return;
            $$('#modal-readtype .seg').forEach((s) => s.classList.remove('sel'));
            b.classList.add('sel');
            renderMembersByReadType(b.dataset.t);
        });

        // 封面识别（记录）：两个独立入口
        //  拍封面 → OCR 文字识别 + 联网补全
        //  扫条形码 → 摄像头实时扫描 + 联网查询
        $('#modal-cover').addEventListener('change', (e) => handleOcrScan('record', e));
        $('#modal-scan-barcode').addEventListener('click', () => openScanner('record'));

        // 藏书 modal：打开 + 封面识别 + 保存
        $('#open-collection').addEventListener('click', openCollectionModal);
        $('#col-cover').addEventListener('change', (e) => handleOcrScan('collection', e));
        $('#col-scan-barcode').addEventListener('click', () => openScanner('collection'));
        $('#col-cancel').addEventListener('click', hideColModal);
        $('#col-cancel2').addEventListener('click', hideColModal);
        $('#col-save').addEventListener('click', submitCollection);
        $('#col-modal').addEventListener('click', (e) => { if (e.target === e.currentTarget) hideColModal(); });

        // 条形码扫描窗：关闭 / 手动输入
        $('#scanner-close').addEventListener('click', closeScanner);
        $('#scanner-manual').addEventListener('click', () => {
            if (scanner) handleManualIsbn(scanner.mode);
        });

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

        // 我的-清空全部数据
        $('#mine-reset').addEventListener('click', () => {
            if (confirm('确定清空全部数据？此操作不可恢复，将删除所有阅读记录、藏书与参与人员。')) {
                Store.resetDemoData();
                refreshStatKeys();
                renderMine();
                renderRecord();
                renderStats();
                renderBooklist();
                renderCollection();
                alert('已清空全部数据。');
            }
        });
    }

    // ============================================================
    // 初始化
    // ============================================================
    function init() {
        // 正式环境不再自动填充演示数据，首屏即为空白，从零开始记录
        bindEvents();
        refreshStatKeys();
        switchTab('record');
    }

    document.addEventListener('DOMContentLoaded', init);
})();
