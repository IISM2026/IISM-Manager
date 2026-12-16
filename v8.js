/* Edu Studio v8 - sports and COCU sheet, feedback, banner announcements, in-app notifications,
   the walkthrough (demo tour) and the name badge in the side menu.
   Installed from app.js with installV8(api). Plain JavaScript, no build step. */

const pad2 = (n) => String(n).padStart(2, '0');
const isoOf = (d) => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const fmtWhen = (iso) => {
  const d = new Date(iso);
  if (isNaN(d)) return '';
  return `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}, ${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
};
const ago = (iso) => {
  const s = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000);
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  if (s < 86400 * 7) return `${Math.floor(s / 86400)} d ago`;
  return fmtWhen(iso).split(',')[0];
};
const lsGet = (k, d) => { try { const v = localStorage.getItem(k); return v === null ? d : v; } catch (e) { return d; } };
const lsSet = (k, v) => { try { localStorage.setItem(k, v); } catch (e) { /* storage blocked */ } };
const lsJson = (k, d) => { try { return JSON.parse(localStorage.getItem(k) || 'null') || d; } catch (e) { return d; } };

/** Message templates for notifications. Words in [square brackets] are for the admin to fill in. */
export const NOTIF_TEMPLATES = [
  { key: 'attendance', name: 'Attendance reminder', title: 'Please mark attendance', body: 'Please mark attendance for all your lessons today. Homeroom teachers, please also mark the homeroom day status.', tab: 'attendance' },
  { key: 'timetable', name: 'Timetable updated', title: 'Your timetable has changed', body: 'Please open My timetable and check your lessons.', tab: 'timetable' },
  { key: 'subjects', name: 'Check your subjects', title: 'Please check your subjects', body: 'Please open My subjects and make sure every class and subject block you teach is listed, with the right students enrolled.', tab: 'mysubjects' },
  { key: 'marks', name: 'Marks due', title: 'Marks due', body: 'Please submit your marks for [assessment] by [date].', tab: '' },
  { key: 'meeting', name: 'Meeting', title: 'Meeting on [date]', body: 'There is a meeting on [date] at [time] in [place]. Please attend.', tab: '' },
  { key: 'duty', name: 'Duty or invigilation', title: 'Duty on [date]', body: 'You have a duty on [date] at [time], [place]. Please check the Exams tab for the details.', tab: 'exams' },
  { key: 'relief', name: 'Relief reminder', title: 'Relief duty today', body: 'You have relief duty today. Please open Attendance to see the lesson you cover.', tab: 'attendance' },
  { key: 'custom', name: 'Blank message', title: '', body: '', tab: '' }
];
const NOTIF_TABS = [['', 'Nothing (just a message)'], ['attendance', 'Attendance'], ['timetable', 'My timetable'], ['mysubjects', 'My subjects'], ['homeroom', 'My Homeroom'], ['exams', 'Exams'], ['calendar', 'Calendar'], ['home', 'Home']];

export function installV8(api) {
  const {
    S, UI, VIEWS, $, $$, esc, options, openModal, toast, fullName, natCompare, uniq, isAdmin, store,
    saveDoc, confirmDialog, showTab, tabAllowed, teachingStaff, departments, departmentOf, roleLevel, logActivity,
    gradeList, docId, setSidebar, sidebarOpen, openThemePicker, openTeacherLogin
  } = api;

  const cred = () => (isAdmin() ? ['', ''] : UI.teacher ? [UI.teacher.code, UI.teacher.pass] : null);
  const signedTeacher = () => !isAdmin() && !!UI.teacher;
  const errText = (e) => String((e && e.message) || e || 'Something went wrong').replace(/^.*?exception:\s*/i, '');
  const notSetUp = (e) => /schema cache|does not exist|could not find the function|relation .* does not exist/i.test(String(e && e.message));
  const SETUP_MSG = 'This part is not set up yet. Run update-v8.sql once in Supabase (SQL Editor).';
  const staffCodes = () => teachingStaff().map((s) => s.TeacherCode).sort(natCompare);

  /* =====================================================================
     1. Sports and COCU sheet
     ===================================================================== */
  const CO = {
    grade: '', cls: '', q: '', dirty: new Map(), saving: false
  };
  const COLS = [
    { k: 'sports', label: 'Sports / games', get: (s) => (s.Props || {})['Sports / games'] || '' },
    { k: 'club', label: 'Club / society', get: (s) => s.Club || '' },
    { k: 'uniform', label: 'Uniform body', get: (s) => (s.Props || {})['Uniform body'] || '' },
    { k: 'house', label: 'House', get: (s) => s.SportHouse || '' }
  ];
  const coOriginal = (s) => { const o = {}; COLS.forEach((c) => { o[c.k] = c.get(s); }); return o; };
  const coRow = (s) => ({ ...coOriginal(s), ...(CO.dirty.get(s.StudentID) || {}) });
  const CO_LIMIT = 320;

  function coList() {
    const g = CO.grade ? Number(CO.grade) : 0;
    const q = CO.q.trim().toLowerCase();
    return S.students
      .filter((s) => (!g || Number(s.Grade) === g) && (!CO.cls || s.Class === CO.cls)
        && (!q || `${s.Name} ${s.StudentID} ${s.Class}`.toLowerCase().includes(q)))
      .sort((a, b) => natCompare(a.Class, b.Class) || String(a.Name).localeCompare(String(b.Name)));
  }

  function coShell() {
    const root = $('#view-cocu');
    root.innerHTML = `<div class="panel">
      <div class="gal-head"><h2>Sports &amp; COCU</h2><span class="spacer"></span>
        <span class="muted small" id="co-count"></span>
        <button type="button" class="btn btn-sm" id="co-discard" disabled>Discard changes</button>
        <button type="button" class="btn btn-sm btn-primary" id="co-save" disabled>Save changes</button></div>
      <p class="muted small">Change a cell and press Save. Enter moves down to the next student. You can type a new name or pick one already used.</p>
      <div class="toolbar co-filters">
        <div class="co-pills" id="co-grades" role="group" aria-label="Grade"></div>
        <select id="co-cls" class="cell-input" aria-label="Class"></select>
        <input id="co-q" class="cell-input" type="search" placeholder="Search a name" aria-label="Search a student">
      </div>
      <div id="co-lists"></div>
      <div class="table-wrap tbl-scroll" id="co-table"></div>
      <p class="muted small" id="co-note"></p></div>`;
    const grades = gradeList();
    if (!CO.grade && grades.length) CO.grade = String(grades[0]);
    root.addEventListener('input', (e) => {
      const t = e.target;
      if (t.id === 'co-q') { CO.q = t.value; coTable(); return; }
      if (t.dataset && t.dataset.f) coEdit(t);
    });
    root.addEventListener('change', (e) => {
      if (e.target.id === 'co-cls') { CO.cls = e.target.value; coTable(); }
    });
    root.addEventListener('keydown', (e) => {
      const t = e.target;
      if (!t.dataset || !t.dataset.f) return;
      if (e.key === 'Enter' || e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        if (e.key !== 'Enter' && t.getAttribute('list') && !e.altKey) return; /* keep the arrows for the suggestion list */
        e.preventDefault();
        const col = $$(`input[data-f="${t.dataset.f}"]`, root);
        const i = col.indexOf(t) + (e.key === 'ArrowUp' ? -1 : 1);
        if (col[i]) { col[i].focus(); col[i].select(); }
      }
    });
    root.addEventListener('click', async (e) => {
      const pill = e.target.closest('[data-g]');
      if (pill) { CO.grade = pill.dataset.g; CO.cls = ''; coFilters(); coTable(); return; }
      if (e.target.id === 'co-discard') {
        if (CO.dirty.size && !(await confirmDialog(`Throw away ${CO.dirty.size} unsaved change(s)?`, { danger: true, okLabel: 'Discard' }))) return;
        CO.dirty.clear(); coTable(); return;
      }
      if (e.target.id === 'co-save') await coSave();
    });
  }

  function coFilters() {
    const grades = gradeList();
    $('#co-grades').innerHTML = [['', 'All'], ...grades.map((g) => [String(g), `Grade ${g}`])]
      .map(([v, l]) => `<button type="button" class="btn btn-sm ${CO.grade === v ? 'btn-primary' : ''}" data-g="${esc(v)}">${esc(l)}</button>`).join('');
    const classes = S.classes.filter((c) => !CO.grade || Number(c.Grade) === Number(CO.grade)).map((c) => c.ClassID).sort(natCompare);
    if (CO.cls && !classes.includes(CO.cls)) CO.cls = '';
    $('#co-cls').innerHTML = options(classes.map((c) => ({ value: c, label: c })), CO.cls, { blank: 'All classes' });
    $('#co-q').value = CO.q;
  }

  function coSuggest() {
    const sets = { sports: new Set(), club: new Set(), uniform: new Set(), house: new Set() };
    S.students.forEach((s) => { COLS.forEach((c) => { const v = c.get(s); if (v) sets[c.k].add(v); }); });
    $('#co-lists').innerHTML = COLS.map((c) => `<datalist id="dl-co-${c.k}">${[...sets[c.k]].sort(natCompare).map((v) => `<option value="${esc(v)}">`).join('')}</datalist>`).join('');
  }

  function coTable() {
    const all = coList();
    const list = all.slice(0, CO_LIMIT);
    const rows = list.map((s, i) => {
      const r = coRow(s), o = coOriginal(s);
      return `<tr data-id="${esc(s.StudentID)}"><td class="num">${i + 1}</td>
        <td class="sticky-col"><b>${esc(s.Name)}</b></td><td>${esc(s.Class)}</td>
        ${COLS.map((c) => `<td class="co-cell ${r[c.k] !== o[c.k] ? 'co-dirty' : ''}"><input class="cell-input" data-f="${c.k}" list="dl-co-${c.k}" value="${esc(r[c.k])}" maxlength="80" aria-label="${esc(c.label)} for ${esc(s.Name)}"></td>`).join('')}</tr>`;
    }).join('');
    $('#co-table').innerHTML = `<table class="data co-table"><thead><tr><th class="num">#</th><th class="sticky-col">Name</th><th>Class</th>${COLS.map((c) => `<th>${esc(c.label)}</th>`).join('')}</tr></thead>
      <tbody>${rows || `<tr><td colspan="${3 + COLS.length}" class="empty">No students match.</td></tr>`}</tbody></table>`;
    $('#co-count').textContent = `${all.length} student${all.length === 1 ? '' : 's'}`;
    $('#co-note').textContent = all.length > CO_LIMIT ? `Showing the first ${CO_LIMIT}. Choose a grade or class to see the rest.` : '';
    coBar();
  }

  function coBar() {
    const n = CO.dirty.size;
    const save = $('#co-save'), disc = $('#co-discard');
    if (!save) return;
    save.disabled = !n || CO.saving; disc.disabled = !n || CO.saving;
    save.textContent = n ? `Save ${n} change${n === 1 ? '' : 's'}` : 'Save changes';
  }

  function coEdit(input) {
    const tr = input.closest('tr');
    const id = tr.dataset.id;
    const s = S.students.find((x) => x.StudentID === id);
    if (!s) return;
    const rec = { ...coRow(s), [input.dataset.f]: input.value.trim() };
    const o = coOriginal(s);
    if (COLS.every((c) => rec[c.k] === o[c.k])) CO.dirty.delete(id); else CO.dirty.set(id, rec);
    input.closest('td').classList.toggle('co-dirty', rec[input.dataset.f] !== o[input.dataset.f]);
    coBar();
  }

  async function coSave() {
    if (!CO.dirty.size || CO.saving) return;
    const c = cred();
    if (!c) return;
    const rows = [...CO.dirty.entries()].map(([id, r]) => { const s = S.students.find((x) => x.StudentID === id); return { id: docId(id), name: s ? s.Name : id, house: r.house, club: r.club, sports: r.sports, uniform: r.uniform }; });
    CO.saving = true; coBar();
    try {
      for (let i = 0; i < rows.length; i += 200) {
        await store.cocuSave(rows.slice(i, i + 200).map(({ name, ...r }) => r), c[0], c[1]);
      }
      logActivity('cocu.save', `Sports and COCU updated for ${rows.length} student(s)`);
      toast(`Saved ${rows.length} student${rows.length === 1 ? '' : 's'}.`, 'success');
      CO.dirty.clear();
    } catch (e) {
      toast(notSetUp(e) ? SETUP_MSG : errText(e), 'error', 8000);
    }
    CO.saving = false;
    coSuggest(); coTable();
  }

  VIEWS.cocu = {
    build: () => { coShell(); },
    refresh: () => {
      coFilters(); coSuggest();
      if (CO.dirty.size && $('#co-table input')) { coBar(); return; } /* keep what is being typed */
      coTable();
    }
  };

  /* =====================================================================
     2. Name badge in the side menu
     ===================================================================== */
  function hueOf(str) { let h = 0; for (let i = 0; i < str.length; i++) h = (h * 31 + str.charCodeAt(i)) % 360; return h; }
  function renderSideUser() {
    const b = $('#side-user');
    if (!b) return;
    let label = '', name = '', role = '', hue = 0;
    if (isAdmin()) { label = 'Admin'; name = 'Admin'; role = 'Administrator'; hue = 28; }
    else if (UI.teacher) {
      label = UI.teacher.code; name = fullName(UI.teacher.code); hue = hueOf(UI.teacher.code);
      const lv = roleLevel();
      role = [lv === 'coordinator' ? 'Coordinator' : 'Teacher', departmentOf(UI.teacher.code)].filter(Boolean).join(' - ');
    } else { label = '?'; name = 'Not signed in'; role = 'Tap to sign in'; hue = 210; }
    const size = label.length <= 2 ? '1.25rem' : label.length <= 4 ? '.95rem' : label.length <= 6 ? '.74rem' : '.62rem';
    b.hidden = false;
    b.innerHTML = `<span class="su-badge" style="--su-h:${hue};font-size:${size}" aria-hidden="true">${esc(label)}</span>
      <span class="su-text"><b>${esc(name || label)}</b><small>${esc(role)}</small></span>`;
    b.title = UI.teacher || isAdmin() ? 'Customise how Edu Studio looks for you' : 'Teacher sign in';
  }

  /* =====================================================================
     3. Feedback
     ===================================================================== */
  function openFeedback() {
    const c = cred();
    if (!c || isAdmin()) { toast('Sign in as a teacher to send feedback.', 'info'); return null; }
    return openModal({
      title: 'Send feedback',
      body: `<p class="muted small">Tell the admin what is not working or what would help. The admin sees your name with it. You can send up to 3 messages an hour.</p>
        <label class="lbl" for="fb-text">Your message</label>
        <textarea id="fb-text" class="cell-input" rows="6" maxlength="1000" placeholder="For example: the attendance page is slow on my phone."></textarea>
        <p class="muted small"><span id="fb-n">0</span> / 1000</p>
        <p class="text-bad small" id="fb-err" hidden></p>`,
      footer: [
        { label: 'Cancel' },
        {
          label: 'Send', kind: 'primary',
          onClick: async (m) => {
            const msg = $('#fb-text', m.el).value.trim();
            const err = $('#fb-err', m.el);
            err.hidden = true;
            if (msg.length < 3) { err.hidden = false; err.textContent = 'Please write a little more.'; return false; }
            try { await store.fbSubmit(msg, UI.tab, c[0], c[1]); } catch (e) { err.hidden = false; err.textContent = notSetUp(e) ? SETUP_MSG : errText(e); return false; }
            toast('Thank you. Your feedback was sent to the admin.', 'success', 4000);
            return true;
          }
        }
      ],
      onOpen: (m) => {
        const t = $('#fb-text', m.el);
        t.addEventListener('input', () => { $('#fb-n', m.el).textContent = t.value.length; });
        setTimeout(() => t.focus(), 50);
      }
    });
  }

  /* =====================================================================
     4. Banner announcements (stored in the settings table, shown to everyone)
     ===================================================================== */
  const bannerDoc = () => S.settings.find((d) => d._id === 'banner') || {};
  const bannerItems = () => (Array.isArray(bannerDoc().Items) ? bannerDoc().Items : []).filter((b) => b && b.id);
  const todayIso = () => isoOf(new Date());
  function bannerState(b) {
    if (!b.on) return 'off';
    const t = todayIso();
    if (b.from && t < b.from) return 'soon';
    if (b.to && t > b.to) return 'ended';
    return 'live';
  }
  const bannerVisibleToMe = (b) => bannerState(b) === 'live' && (b.who !== 'teachers' || isAdmin() || !!UI.teacher);
  let barSig = '';
  function renderNoticeBar() {
    const bar = $('#notice-bar');
    if (!bar) return;
    const gone = lsJson('iism.banner.closed', {});
    const list = bannerItems().filter(bannerVisibleToMe).filter((b) => gone[b.id] !== String(b.v || 0));
    const sig = JSON.stringify(list.map((b) => [b.id, b.v, b.text, b.level]));
    if (sig === barSig) return;
    barSig = sig;
    bar.innerHTML = list.map((b) => `<div class="notice notice-${b.level === 'warn' ? 'warn' : 'info'}" role="status" data-bid="${esc(b.id)}">
      <span class="notice-ico" aria-hidden="true">${b.level === 'warn' ? '!' : 'i'}</span><span class="notice-text">${esc(b.text)}</span>
      <button type="button" class="notice-x" data-close="${esc(b.id)}" aria-label="Close this announcement">&times;</button></div>`).join('');
  }

  /* =====================================================================
     5. Notifications (teachers read them, the admin sends them)
     ===================================================================== */
  const NT = { list: [], loaded: false, timer: null, busy: false, failed: false, lastCount: -1 };
  const unread = () => NT.list.filter((n) => !n.read).length;

  function paintBell() {
    const btn = $('#btn-bell'), dot = $('#bell-dot');
    if (!btn) return;
    btn.hidden = !signedTeacher();
    const n = unread();
    dot.hidden = !n;
    dot.textContent = n > 9 ? '9+' : String(n);
    btn.setAttribute('aria-label', n ? `Notifications, ${n} unread` : 'Notifications');
  }

  async function pollNotes(quiet) {
    if (!signedTeacher() || NT.busy) return;
    NT.busy = true;
    try {
      const c = cred();
      const list = await store.notifList(c[0], c[1]);
      NT.list = Array.isArray(list) ? list : [];
      const n = unread();
      if (!NT.loaded && n && !quiet) toast(`You have ${n} new notification${n === 1 ? '' : 's'}.`, 'info', 4500);
      else if (NT.loaded && n > NT.lastCount && !quiet) toast('You have a new notification.', 'info', 4000);
      NT.loaded = true; NT.lastCount = n; NT.failed = false;
    } catch (e) { NT.failed = notSetUp(e) ? 'setup' : 'net'; }
    NT.busy = false;
    paintBell();
    if (NT.panel) drawNotePanel();
  }
  function startPolling() {
    clearInterval(NT.timer);
    NT.timer = null;
    if (!signedTeacher()) { NT.list = []; NT.loaded = false; NT.lastCount = -1; paintBell(); return; }
    pollNotes(false);
    NT.timer = setInterval(() => { if (!document.hidden) pollNotes(false); }, 60000);
  }

  function noteCard(n) {
    const canOpen = n.tab && tabAllowed(n.tab);
    return `<div class="nt-card ${n.read ? '' : 'nt-new'} nt-${esc(n.kind === 'relief' ? 'relief' : 'note')}" data-nid="${esc(n.id)}">
      <div class="nt-top"><b>${esc(n.title)}</b><small class="muted">${esc(ago(n.at))}</small></div>
      ${n.body ? `<p>${esc(n.body)}</p>` : ''}
      ${canOpen ? `<button type="button" class="btn btn-sm" data-open="${esc(n.tab)}">Open</button>` : ''}</div>`;
  }
  function drawNotePanel() {
    const el = NT.panel && $('#nt-list', NT.panel.el);
    if (!el) return;
    if (NT.failed === 'setup') { el.innerHTML = `<p class="empty">${esc(SETUP_MSG)}</p>`; return; }
    if (NT.failed === 'net' && !NT.list.length) { el.innerHTML = '<p class="empty">Could not load notifications. Check your connection.</p>'; return; }
    el.innerHTML = NT.list.map(noteCard).join('') || '<p class="empty">Nothing yet. Messages from the admin will show here.</p>';
  }
  async function markAllRead() {
    const ids = NT.list.filter((n) => !n.read).map((n) => n.id);
    if (!ids.length) return;
    const c = cred();
    try { await store.notifRead(ids, c[0], c[1]); NT.list.forEach((n) => { n.read = true; }); NT.lastCount = 0; } catch (e) { /* try again later */ }
    paintBell(); drawNotePanel();
  }
  function openNotes() {
    if (!signedTeacher()) return null;
    const m = openModal({
      title: 'Notifications',
      body: '<div id="nt-list" class="nt-list"></div>',
      footer: [{ label: 'Mark all as read', onClick: async () => { await markAllRead(); return false; } }, { label: 'Close', kind: 'primary' }],
      onClose: () => { NT.panel = null; },
      onOpen: (api2) => {
        NT.panel = api2;
        api2.el.addEventListener('click', (e) => {
          const b = e.target.closest('[data-open]');
          if (!b) return;
          const card = b.closest('[data-nid]');
          const n = NT.list.find((x) => x.id === card.dataset.nid);
          if (n && !n.read) { const c = cred(); n.read = true; paintBell(); store.notifRead([n.id], c[0], c[1]).catch(() => {}); }
          api2.close();
          showTab(b.dataset.open);
        });
        drawNotePanel();
        pollNotes(true).then(() => setTimeout(() => { if (NT.panel === api2) markAllRead(); }, 2500));
      }
    });
    return m;
  }

  /* =====================================================================
     6. Messages (admin): banners, send a notification, sent, feedback
     ===================================================================== */
  const MS = { sec: 'banner', sent: null, sentErr: '', fb: null, fbErr: '', fbFilter: 'new', form: null };

  const SECTIONS = [['banner', 'Banners'], ['send', 'Send a notification'], ['sent', 'Sent'], ['feedback', 'Feedback']];

  function msBuild() {
    const root = $('#view-notices');
    root.addEventListener('click', msClick);
    root.addEventListener('input', msInput);
    root.addEventListener('change', msInput);
  }
  function msRefresh() {
    const root = $('#view-notices');
    if (MS.sec === 'sent' && MS.sent === null) loadSent();
    if (MS.sec === 'feedback' && MS.fb === null) loadFeedback();
    const newFb = MS.fb ? MS.fb.filter((f) => f.status !== 'done').length : 0;
    const keepFocus = document.activeElement && root.contains(document.activeElement) && /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement.tagName);
    if (keepFocus && MS.sec === 'send') return; /* never wipe the message being typed */
    root.innerHTML = `<div class="panel"><div class="gal-head"><h2>Messages</h2></div>
      <div class="seg ms-seg" role="tablist">${SECTIONS.map(([k, l]) => `<button type="button" class="btn btn-sm ${MS.sec === k ? 'btn-primary' : ''}" data-sec="${k}" role="tab" aria-selected="${MS.sec === k}">${esc(l)}${k === 'feedback' && newFb ? ` <span class="ms-n">${newFb}</span>` : ''}</button>`).join('')}</div>
      <div id="ms-body">${MS.sec === 'banner' ? bannerHtml() : MS.sec === 'send' ? sendHtml() : MS.sec === 'sent' ? sentHtml() : feedbackHtml()}</div></div>`;
    if (MS.sec === 'send') sendPreview();
  }

  /* ----- banners ----- */
  const STATE_LABEL = { live: ['Showing now', 'ok'], soon: ['Starts later', 'warn'], ended: ['Ended', ''], off: ['Switched off', ''] };
  function bannerHtml() {
    const items = bannerItems();
    return `<p class="muted small">A banner shows at the top of every page until the dates end. People can close it on their own device. Editing the text shows it again.</p>
      <div class="btn-row"><button type="button" class="btn btn-sm btn-primary" data-act="b-new">New banner</button></div>
      <div class="ms-list">${items.map((b) => {
    const [lab, kind] = STATE_LABEL[bannerState(b)];
    return `<div class="ms-card"><div class="nt-top"><span class="badge ${kind ? 'badge-' + kind : ''}">${esc(lab)}</span><small class="muted">${b.who === 'teachers' ? 'Signed-in teachers' : 'Everyone'}${b.from || b.to ? ` &middot; ${esc(b.from || 'now')} to ${esc(b.to || 'no end')}` : ''}</small></div>
          <p>${esc(b.text)}</p>
          <div class="btn-row"><button type="button" class="btn btn-sm" data-act="b-edit" data-id="${esc(b.id)}">Edit</button>
            <button type="button" class="btn btn-sm" data-act="b-toggle" data-id="${esc(b.id)}">${b.on ? 'Switch off' : 'Switch on'}</button>
            <button type="button" class="btn btn-sm btn-danger-ghost" data-act="b-del" data-id="${esc(b.id)}">Delete</button></div></div>`;
  }).join('') || '<p class="empty">No banners yet.</p>'}</div>`;
  }
  async function saveBanners(items) {
    await saveDoc('settings', 'banner', { Items: items });
  }
  function bannerForm(b) {
    const cur = b || { id: 'b' + Date.now().toString(36), text: '', level: 'info', who: 'all', from: '', to: '', on: true, v: 0 };
    const m = openModal({
      title: b ? 'Edit banner' : 'New banner',
      body: `<div class="form-grid">
        <div class="full"><label class="lbl" for="bn-text">Text</label><textarea id="bn-text" class="cell-input" rows="3" maxlength="300" placeholder="For example: School closes at 12:00 on Friday.">${esc(cur.text)}</textarea></div>
        <div><label class="lbl" for="bn-level">Style</label><select id="bn-level" class="cell-input"><option value="info" ${cur.level !== 'warn' ? 'selected' : ''}>Information</option><option value="warn" ${cur.level === 'warn' ? 'selected' : ''}>Important</option></select></div>
        <div><label class="lbl" for="bn-who">Who sees it</label><select id="bn-who" class="cell-input"><option value="all" ${cur.who !== 'teachers' ? 'selected' : ''}>Everyone</option><option value="teachers" ${cur.who === 'teachers' ? 'selected' : ''}>Signed-in teachers only</option></select></div>
        <div><label class="lbl" for="bn-from">Show from (optional)</label><input id="bn-from" type="date" class="cell-input" value="${esc(cur.from)}"></div>
        <div><label class="lbl" for="bn-to">Show until (optional)</label><input id="bn-to" type="date" class="cell-input" value="${esc(cur.to)}"></div>
        <label class="check full"><input type="checkbox" id="bn-on" ${cur.on ? 'checked' : ''}> Switched on</label></div>`,
      footer: [
        { label: 'Cancel' },
        {
          label: 'Save', kind: 'primary',
          onClick: async (mm) => {
            const text = $('#bn-text', mm.el).value.trim();
            if (!text) { toast('Write the announcement.', 'error'); return false; }
            const from = $('#bn-from', mm.el).value, to = $('#bn-to', mm.el).value;
            if (from && to && to < from) { toast('The end date is before the start date.', 'error'); return false; }
            const next = { id: cur.id, text, level: $('#bn-level', mm.el).value, who: $('#bn-who', mm.el).value, from, to, on: $('#bn-on', mm.el).checked, v: text !== cur.text ? Date.now() : (cur.v || 0) };
            const items = bannerItems().filter((x) => x.id !== cur.id);
            const old = bannerItems().findIndex((x) => x.id === cur.id);
            if (old >= 0) items.splice(old, 0, next); else items.unshift(next);
            try { await saveBanners(items); toast('Banner saved.', 'success'); msRefresh(); return true; } catch (e) { return false; }
          }
        }
      ]
    });
    return m;
  }

  /* ----- send a notification ----- */
  function resetForm() { MS.form = { tpl: 'attendance', title: NOTIF_TEMPLATES[0].title, body: NOTIF_TEMPLATES[0].body, tab: NOTIF_TEMPLATES[0].tab, aud: 'all', picked: new Set(), dept: '', q: '' }; }
  function sendHtml() {
    if (!MS.form) resetForm();
    const f = MS.form;
    const codes = staffCodes();
    const shown = codes.filter((c) => !f.q || `${c} ${fullName(c)}`.toLowerCase().includes(f.q.toLowerCase()));
    const depts = departments();
    return `<p class="muted small">Pick a ready-made message or write your own. Words in [square brackets] are for you to fill in before sending.</p>
      <span class="lbl">Message to start from</span>
      <div class="ms-tpls">${NOTIF_TEMPLATES.map((t) => `<button type="button" class="btn btn-sm ${f.tpl === t.key ? 'btn-primary' : ''}" data-tpl="${t.key}">${esc(t.name)}</button>`).join('')}</div>
      <div class="form-grid">
        <div class="full"><label class="lbl" for="nf-title">Title</label><input id="nf-title" class="cell-input" maxlength="120" value="${esc(f.title)}"></div>
        <div class="full"><label class="lbl" for="nf-body">Message</label><textarea id="nf-body" class="cell-input" rows="4" maxlength="1500">${esc(f.body)}</textarea></div>
        <div class="full"><label class="lbl" for="nf-tab">When opened, take them to</label><select id="nf-tab" class="cell-input">${NOTIF_TABS.map(([v, l]) => `<option value="${v}" ${f.tab === v ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select></div>
        <div class="full"><span class="lbl">Send to</span>
          <div class="seg"><label class="check"><input type="radio" name="nf-aud" value="all" ${f.aud === 'all' ? 'checked' : ''}> All teachers</label>
            <label class="check"><input type="radio" name="nf-aud" value="some" ${f.aud === 'some' ? 'checked' : ''}> Specific teachers</label></div></div>
        <div class="full" id="nf-pick" ${f.aud === 'some' ? '' : 'hidden'}>
          <div class="toolbar"><input id="nf-q" class="cell-input" type="search" placeholder="Search a teacher" value="${esc(f.q)}">
            ${depts.length ? `<select id="nf-dept" class="cell-input" aria-label="Add a department"><option value="">Add a department...</option>${depts.map((d) => `<option value="${esc(d.id)}">${esc(d.name)}</option>`).join('')}</select>` : ''}
            <button type="button" class="btn btn-sm" data-act="nf-all">Select all</button><button type="button" class="btn btn-sm" data-act="nf-none">Clear</button></div>
          <div class="check-grid check-wrap nf-codes">${shown.map((c) => `<label class="check"><input type="checkbox" data-code="${esc(c)}" ${f.picked.has(c) ? 'checked' : ''}> <b>${esc(c)}</b> <small class="muted">${esc(fullName(c))}</small></label>`).join('') || '<span class="muted">No teacher matches.</span>'}</div>
          <p class="muted small" id="nf-count">${f.picked.size} selected</p></div>
      </div>
      <h3>Preview</h3><div id="nf-prev"></div>
      <div class="btn-row"><button type="button" class="btn btn-primary" data-act="nf-send">Send notification</button></div>`;
  }
  function sendPreview() {
    const el = $('#nf-prev');
    if (!el || !MS.form) return;
    const f = MS.form;
    el.innerHTML = noteCard({ id: 'preview', title: f.title || '(no title)', body: f.body, tab: '', read: false, at: new Date().toISOString(), kind: 'note' });
    const c = $('#nf-count'); if (c) c.textContent = `${f.picked.size} selected`;
  }
  async function doSend() {
    const f = MS.form;
    const title = f.title.trim(), body = f.body.trim();
    if (!title) { toast('Write a title.', 'error'); return; }
    if (f.aud === 'some' && !f.picked.size) { toast('Choose at least one teacher.', 'error'); return; }
    if (/\[[^\]]+\]/.test(title + ' ' + body) && !(await confirmDialog('The message still has words in [square brackets]. Send it anyway?', { okLabel: 'Send anyway' }))) return;
    const to = f.aud === 'some' ? [...f.picked] : [];
    const who = f.aud === 'some' ? `${to.length} teacher${to.length === 1 ? '' : 's'}` : 'all teachers';
    if (!(await confirmDialog(`Send "${esc(title)}" to ${who}?`, { okLabel: 'Send' }))) return;
    try {
      await store.notifSend({ title, body, tab: f.tab, to, kind: f.tpl === 'custom' ? 'note' : f.tpl });
      logActivity('notify.send', `Notification "${title}" to ${who}`);
      toast('Notification sent.', 'success');
      MS.sent = null; resetForm(); MS.sec = 'sent'; msRefresh();
    } catch (e) { toast(notSetUp(e) ? SETUP_MSG : errText(e), 'error', 8000); }
  }

  /* ----- sent list ----- */
  async function loadSent() {
    MS.sent = []; MS.sentErr = '';
    try { MS.sent = await store.notifSent(); } catch (e) { MS.sentErr = notSetUp(e) ? SETUP_MSG : errText(e); }
    if (UI.tab === 'notices' && MS.sec === 'sent') msRefresh();
  }
  function sentHtml() {
    if (MS.sentErr) return `<p class="empty">${esc(MS.sentErr)}</p>`;
    const total = staffCodes().length;
    return `<div class="btn-row"><button type="button" class="btn btn-sm" data-act="sent-reload">Refresh</button></div>
      <div class="table-wrap tbl-scroll"><table class="data"><thead><tr><th>Sent</th><th>Title</th><th>To</th><th class="num">Read</th><th></th></tr></thead><tbody>
      ${(MS.sent || []).map((n) => {
    const who = n.all ? 'All teachers' : n.to.length <= 3 ? n.to.join(', ') : `${n.to.length} teachers`;
    const of = n.all ? total : n.to.length;
    return `<tr><td>${esc(fmtWhen(n.at))}</td><td class="wrap"><b>${esc(n.title)}</b>${n.kind === 'relief' ? ' <span class="badge">relief</span>' : ''}<small class="muted block">${esc(n.body)}</small></td><td title="${esc(n.all ? '' : n.to.join(', '))}">${esc(who)}</td><td class="num">${n.reads} / ${of}</td>
          <td class="actions"><button type="button" class="btn btn-sm btn-danger-ghost" data-act="sent-del" data-id="${esc(n.id)}">Delete</button></td></tr>`;
  }).join('') || '<tr><td colspan="5" class="empty">Nothing sent yet.</td></tr>'}</tbody></table></div>`;
  }

  /* ----- feedback inbox ----- */
  async function loadFeedback() {
    MS.fb = []; MS.fbErr = '';
    try { MS.fb = await store.fbList(); } catch (e) { MS.fbErr = notSetUp(e) ? SETUP_MSG : errText(e); }
    if (UI.tab === 'notices') msRefresh();
  }
  function feedbackHtml() {
    if (MS.fbErr) return `<p class="empty">${esc(MS.fbErr)}</p>`;
    const list = (MS.fb || []).filter((f) => MS.fbFilter === 'all' || (MS.fbFilter === 'done') === (f.status === 'done'));
    return `<div class="toolbar"><div class="seg">${[['new', 'To read'], ['done', 'Done'], ['all', 'All']].map(([k, l]) => `<button type="button" class="btn btn-sm ${MS.fbFilter === k ? 'btn-primary' : ''}" data-ff="${k}">${l}</button>`).join('')}</div><span class="spacer"></span><button type="button" class="btn btn-sm" data-act="fb-reload">Refresh</button></div>
      <div class="ms-list">${list.map((f) => `<div class="ms-card ${f.status === 'done' ? 'ms-done' : ''}"><div class="nt-top"><b>${esc(f.by)} <small class="muted">${esc(f.by !== 'Admin' ? fullName(f.by) : '')}</small></b><small class="muted">${esc(fmtWhen(f.at))}${f.page ? ` &middot; on ${esc(f.page)}` : ''}</small></div>
        <p class="ms-text">${esc(f.message)}</p>
        <div class="btn-row"><button type="button" class="btn btn-sm" data-act="fb-done" data-id="${esc(f.id)}" data-to="${f.status === 'done' ? 'new' : 'done'}">${f.status === 'done' ? 'Reopen' : 'Mark as done'}</button>
          <button type="button" class="btn btn-sm btn-danger-ghost" data-act="fb-del" data-id="${esc(f.id)}">Delete</button></div></div>`).join('') || '<p class="empty">No feedback here.</p>'}</div>`;
  }

  /* ----- clicks and typing ----- */
  function msInput(e) {
    const t = e.target;
    if (MS.sec !== 'send' || !MS.form) return;
    const f = MS.form;
    if (t.id === 'nf-title') f.title = t.value;
    else if (t.id === 'nf-body') f.body = t.value;
    else if (t.id === 'nf-tab') f.tab = t.value;
    else if (t.name === 'nf-aud') { f.aud = t.value; $('#nf-pick').hidden = f.aud !== 'some'; }
    else if (t.id === 'nf-q' && e.type === 'input') { f.q = t.value; refreshCodes(); return; }
    else if (t.id === 'nf-dept' && e.type === 'change') {
      const d = departments().find((x) => x.id === t.value);
      if (d) (d.members || []).forEach((c) => f.picked.add(c));
      t.value = ''; refreshCodes(); return;
    } else if (t.dataset && t.dataset.code) { if (t.checked) f.picked.add(t.dataset.code); else f.picked.delete(t.dataset.code); }
    sendPreview();
  }
  function refreshCodes() {
    const f = MS.form;
    const shown = staffCodes().filter((c) => !f.q || `${c} ${fullName(c)}`.toLowerCase().includes(f.q.toLowerCase()));
    $('.nf-codes').innerHTML = shown.map((c) => `<label class="check"><input type="checkbox" data-code="${esc(c)}" ${f.picked.has(c) ? 'checked' : ''}> <b>${esc(c)}</b> <small class="muted">${esc(fullName(c))}</small></label>`).join('') || '<span class="muted">No teacher matches.</span>';
    sendPreview();
  }
  async function msClick(e) {
    const sec = e.target.closest('[data-sec]');
    if (sec) { MS.sec = sec.dataset.sec; if (MS.sec === 'sent') MS.sent = null; if (MS.sec === 'feedback') MS.fb = null; msRefresh(); return; }
    const ff = e.target.closest('[data-ff]');
    if (ff) { MS.fbFilter = ff.dataset.ff; msRefresh(); return; }
    const tpl = e.target.closest('[data-tpl]');
    if (tpl) {
      const t = NOTIF_TEMPLATES.find((x) => x.key === tpl.dataset.tpl);
      Object.assign(MS.form, { tpl: t.key, title: t.title, body: t.body, tab: t.tab });
      msRefresh(); return;
    }
    const b = e.target.closest('[data-act]');
    if (!b) return;
    const id = b.dataset.id;
    switch (b.dataset.act) {
      case 'b-new': bannerForm(null); break;
      case 'b-edit': bannerForm(bannerItems().find((x) => x.id === id)); break;
      case 'b-toggle': { try { await saveBanners(bannerItems().map((x) => (x.id === id ? { ...x, on: !x.on } : x))); msRefresh(); } catch (err) { /* reported */ } break; }
      case 'b-del': if (await confirmDialog('Delete this banner?', { danger: true, okLabel: 'Delete' })) { try { await saveBanners(bannerItems().filter((x) => x.id !== id)); msRefresh(); } catch (err) { /* reported */ } } break;
      case 'nf-all': staffCodes().forEach((c) => MS.form.picked.add(c)); refreshCodes(); break;
      case 'nf-none': MS.form.picked.clear(); refreshCodes(); break;
      case 'nf-send': await doSend(); break;
      case 'sent-reload': MS.sent = null; msRefresh(); break;
      case 'sent-del': if (await confirmDialog('Delete this notification for everyone?', { danger: true, okLabel: 'Delete' })) { try { await store.notifDelete(id); MS.sent = null; msRefresh(); } catch (err) { toast(errText(err), 'error'); } } break;
      case 'fb-reload': MS.fb = null; msRefresh(); break;
      case 'fb-done': { try { await store.fbSet(id, b.dataset.to); const f = MS.fb.find((x) => x.id === id); if (f) f.status = b.dataset.to; msRefresh(); } catch (err) { toast(errText(err), 'error'); } break; }
      case 'fb-del': if (await confirmDialog('Delete this feedback?', { danger: true, okLabel: 'Delete' })) { try { await store.fbDelete(id); MS.fb = MS.fb.filter((x) => x.id !== id); msRefresh(); } catch (err) { toast(errText(err), 'error'); } } break;
      default:
    }
  }
  VIEWS.notices = { build: msBuild, refresh: msRefresh };

  /* =====================================================================
     7. Walkthrough (demo tour)
     ===================================================================== */
  const tab = (id) => `#tabs .tab[data-tab="${id}"]`;
  function tourSteps() {
    const lvl = roleLevel();
    const has = (id) => !!$(tab(id));
    const st = [{ title: 'Welcome to Edu Studio', text: lvl === 'visitor' ? 'A short tour of what you can see here. You can leave it at any time and start it again from the menu.' : 'This short tour shows you the main places. It takes about a minute, and you can start it again from the menu.', sel: null }];
    st.push({ title: 'The menu', text: 'Everything is in this menu. On a phone, open it with the three lines at the top left.', sel: '#sidebar', menu: true });
    if (lvl === 'visitor') {
      if (has('students')) st.push({ title: 'Students', text: 'Search any student, filter by class, and open a student to see their subjects.', sel: tab('students'), menu: true });
      if (has('teachers')) st.push({ title: 'Teachers', text: 'Every teacher with their subjects, classes and homeroom.', sel: tab('teachers'), menu: true });
      if (has('calendar')) st.push({ title: 'Calendar', text: 'School days, holidays and events.', sel: tab('calendar'), menu: true });
      st.push({ title: 'Teachers sign in here', text: 'Teachers sign in with their short name and passcode to see their timetable, take attendance and manage their subjects.', sel: '#btn-top-signin' });
    } else if (lvl === 'admin') {
      if (has('dashboard')) st.push({ title: 'Dashboard', text: 'Problems to fix, workloads and a quick picture of the school.', sel: tab('dashboard'), menu: true });
      if (has('subjects')) st.push({ title: 'Subjects and assignments', text: 'Assign a subject to a whole class, or to a subject block with a teacher and a venue for each teacher.', sel: tab('subjects'), menu: true });
      if (has('cocu')) st.push({ title: 'Sports & COCU', text: 'A sheet by grade and class to change sports, club or society, uniform body and house.', sel: tab('cocu'), menu: true });
      if (has('notices')) st.push({ title: 'Messages', text: 'Write banner announcements, send notifications to all teachers or to specific ones, and read feedback.', sel: tab('notices'), menu: true });
      if (has('access')) st.push({ title: 'Access', text: 'Choose coordinators, departments and what each coordinator may do.', sel: tab('access'), menu: true });
    } else {
      st.push({ title: 'Your badge', text: 'This shows your short name. Tap it to change how the app looks for you.', sel: '#side-user', menu: true });
      if (has('mysubjects')) st.push({ title: 'My subjects', text: 'Add the classes you teach. Choose Whole class, or Subject block when your students come from different classes (a venue is needed for a block).', sel: tab('mysubjects'), menu: true });
      if (has('timetable')) st.push({ title: 'My timetable', text: 'Fill in your lessons. On a computer you can drag a lesson to another slot.', sel: tab('timetable'), menu: true });
      if (has('attendance')) st.push({ title: 'Attendance', text: 'Open a lesson and tick Present or Absent for each student. Students already marked in an earlier lesson today appear faintly, so you only change what is different.', sel: tab('attendance'), menu: true });
      if (has('homeroom')) st.push({ title: 'My Homeroom', text: 'Your class as a table. Slide it sideways to see every subject and who teaches it.', sel: tab('homeroom'), menu: true });
      if (has('relief')) st.push({ title: 'Relief', text: 'Choose a teacher who is away and give each lesson a cover teacher who is free.', sel: tab('relief'), menu: true });
      if (has('cocu')) st.push({ title: 'Sports & COCU', text: 'Change sports, club or society, uniform body and house for students, class by class.', sel: tab('cocu'), menu: true });
    }
    st.push({ title: 'Customise', text: 'Choose your own colour, font, text size and light or dark mode. It is only for you.', sel: '#btn-theme', menu: true });
    st.push({ title: 'Light and dark', text: 'Switch between light and dark here at any time.', sel: '#btn-mode' });
    if (signedTeacher()) {
      st.push({ title: 'Feedback', text: 'Something not working, or an idea? Send it to the admin from here.', sel: '#btn-feedback' });
      st.push({ title: 'Notifications', text: 'Messages from the admin arrive here. A number shows how many you have not read.', sel: '#btn-bell' });
    }
    st.push({ title: 'That is all', text: 'You can run this tour again at any time with Demo walkthrough in the menu.', sel: '#btn-tour', menu: true, last: true });
    return st;
  }
  const TOUR = { steps: [], i: 0, el: null, openedMenu: false };
  const wide = () => window.matchMedia('(min-width: 1000px)').matches;
  const tourKey = () => `iism.tour.${isAdmin() ? 'admin' : UI.teacher ? UI.teacher.code : 'guest'}`;

  function endTour(mark) {
    if (!TOUR.el) return;
    TOUR.el.remove(); TOUR.el = null;
    window.removeEventListener('resize', placeTour);
    document.removeEventListener('keydown', tourKeys, true);
    if (TOUR.openedMenu && !wide()) setSidebar(false);
    TOUR.openedMenu = false;
    if (mark) lsSet(tourKey(), '1');
  }
  function tourKeys(e) {
    if (!TOUR.el) return;
    if (e.key === 'Escape') { e.stopPropagation(); endTour(true); }
    else if (e.key === 'ArrowRight') { e.preventDefault(); stepTour(1); }
    else if (e.key === 'ArrowLeft') { e.preventDefault(); stepTour(-1); }
  }
  function startTour() {
    endTour(false);
    TOUR.steps = tourSteps(); TOUR.i = 0;
    const el = document.createElement('div');
    el.className = 'tour';
    el.innerHTML = '<div class="tour-block"></div><div class="tour-hole" hidden></div><div class="tour-card" role="dialog" aria-live="polite" aria-label="Walkthrough"></div>';
    document.body.appendChild(el);
    TOUR.el = el;
    el.addEventListener('click', (e) => {
      const b = e.target.closest('[data-tour]');
      if (!b) return;
      if (b.dataset.tour === 'next') stepTour(1);
      else if (b.dataset.tour === 'back') stepTour(-1);
      else endTour(true);
    });
    window.addEventListener('resize', placeTour);
    document.addEventListener('keydown', tourKeys, true);
    drawTour();
  }
  function stepTour(d) {
    const n = TOUR.i + d;
    if (n >= TOUR.steps.length) { endTour(true); return; }
    TOUR.i = Math.max(0, n);
    drawTour();
  }
  function drawTour() {
    if (!TOUR.el) return;
    const s = TOUR.steps[TOUR.i];
    if (!wide()) {
      if (s.menu && !sidebarOpen()) { setSidebar(true); TOUR.openedMenu = true; }
      else if (!s.menu && sidebarOpen() && TOUR.openedMenu) { setSidebar(false); }
    }
    const card = $('.tour-card', TOUR.el);
    const last = TOUR.i === TOUR.steps.length - 1;
    card.innerHTML = `<div class="tour-step">${TOUR.i + 1} of ${TOUR.steps.length}</div><h3>${esc(s.title)}</h3><p>${esc(s.text)}</p>
      <div class="tour-btns"><button type="button" class="btn btn-sm" data-tour="skip">${last ? 'Close' : 'Skip tour'}</button><span class="spacer"></span>
        ${TOUR.i ? '<button type="button" class="btn btn-sm" data-tour="back">Back</button>' : ''}<button type="button" class="btn btn-sm btn-primary" data-tour="next">${last ? 'Finish' : 'Next'}</button></div>`;
    setTimeout(placeTour, wide() ? 20 : 320); /* wait for the menu to slide in on a phone */
    const nx = $('[data-tour="next"]', card); if (nx) nx.focus({ preventScroll: true });
  }
  function placeTour() {
    if (!TOUR.el) return;
    const s = TOUR.steps[TOUR.i];
    const hole = $('.tour-hole', TOUR.el), card = $('.tour-card', TOUR.el);
    const target = s.sel ? $(s.sel) : null;
    const vw = window.innerWidth, vh = window.innerHeight;
    if (target && target.offsetParent !== null) {
      try { target.scrollIntoView({ block: 'nearest', inline: 'nearest' }); } catch (e) { /* ignored */ }
      const r = target.getBoundingClientRect();
      const pad = 6;
      hole.hidden = false;
      Object.assign(hole.style, { left: `${r.left - pad}px`, top: `${r.top - pad}px`, width: `${r.width + pad * 2}px`, height: `${r.height + pad * 2}px` });
      const cw = Math.min(340, vw - 24);
      card.style.width = `${cw}px`;
      const ch = card.offsetHeight;
      let left = r.right + 14, top = r.top;
      if (left + cw > vw - 12) { left = Math.min(Math.max(12, r.left), vw - cw - 12); top = r.bottom + 14; }
      if (top + ch > vh - 12) top = r.top - ch - 14;
      if (top < 12) top = Math.min(vh - ch - 12, Math.max(12, r.bottom + 14));
      Object.assign(card.style, { left: `${Math.max(12, left)}px`, top: `${Math.max(12, top)}px`, transform: 'none' });
    } else {
      hole.hidden = true;
      card.style.width = `${Math.min(360, vw - 24)}px`;
      Object.assign(card.style, { left: '50%', top: '50%', transform: 'translate(-50%, -50%)' });
    }
  }

  /* =====================================================================
     8. Wiring
     ===================================================================== */
  let lastWho = null;
  function onAuth() {
    renderSideUser();
    const fb = $('#btn-feedback');
    if (fb) fb.hidden = !signedTeacher();
    paintBell();
    const who = isAdmin() ? 'admin' : UI.teacher ? UI.teacher.code : '';
    if (who !== lastWho) {
      lastWho = who;
      startPolling();
      renderNoticeBar();
      if (signedTeacher() && lsGet(tourKey(), '') !== '1') {
        setTimeout(() => { if (signedTeacher() && !TOUR.el && !$('#modal-root .modal-backdrop')) startTour(); }, 1400);
      }
    }
  }
  function init() {
    document.addEventListener('iism-auth', onAuth);
    document.addEventListener('iism-data', renderNoticeBar);
    document.addEventListener('visibilitychange', () => { if (!document.hidden) pollNotes(false); });
    window.addEventListener('focus', () => pollNotes(false));
    const on = (id, fn) => { const b = $(id); if (b) b.addEventListener('click', fn); };
    on('#btn-feedback', () => openFeedback());
    on('#btn-bell', () => openNotes());
    on('#btn-tour', () => { if (!wide()) setSidebar(false); startTour(); });
    on('#side-user', () => { if (UI.teacher || isAdmin()) openThemePicker(); else openTeacherLogin(); });
    const bar = $('#notice-bar');
    if (bar) bar.addEventListener('click', (e) => {
      const x = e.target.closest('[data-close]');
      if (!x) return;
      const b = bannerItems().find((i) => i.id === x.dataset.close);
      const gone = lsJson('iism.banner.closed', {});
      gone[x.dataset.close] = String(b ? b.v || 0 : 0);
      lsSet('iism.banner.closed', JSON.stringify(gone));
      barSig = ''; renderNoticeBar();
    });
    renderSideUser();
    renderNoticeBar();
    setInterval(renderNoticeBar, 60000); /* banners with dates start and end by themselves */
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
}
