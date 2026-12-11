// IISM Academic Manager - Main Application

import { createDataLayer, REALTIME_TABLES } from './data-layer.js';
import {
  TEACHING_ROLES,
  SUBJECTS_NO_EXAM_PAPERS,
  TIMETABLE_DAYS,
  TIMETABLE_PERIODS,
  IE_REMOVED_SUBJECTS,
  isTeachingRole,
  normalizeClassId,
  normalizeStream,
  gradeFromClass,
  isSubjectOfferedTo,
  applyIntensiveEnglishRule,
  autoAssignStreamCore,
  evaluateStudentCurriculum,
  resolveStudentSubjectTeacher,
  computeTeacherWorkload,
  matchStudentsForExam,
  detectExamConflicts,
  findCommonFreePeriods,
  findVenueConflicts,
  toCsv
} from './rules-engine.js';
import { importWorkbookOrCsvFile } from './importer.js';
import { installFeatures } from './features.js';

const TEACHER_SESSION_KEY = 'iism_teacher_session_v1';

const state = {
  demoMode: false,
  isAdmin: false,
  adminEmail: '',
  teacher: null, // { TeacherCode, Passcode, Name, Role }
  activeTab: 'Home',
  loadedTables: new Set(),
  staff: [],
  classes: [],
  subjects: [],
  students: [],
  teaching_assignments: [],
  venues: [],
  timetable: [],
  exam_timetable: [],
  calendar_events: [],
  settings: {
    branding: {
      schoolName: 'INTERNATIONAL ISLAMIC SCHOOL MALAYSIA (SECONDARY)',
      subLine: 'IIUM SCHOOLS SDN BHD, KL, WILAYAH PERSEKUTUAN',
      addressLine: 'Batu 8 Jalan Sg. Pusu, Gombak, 53100 Kuala Lumpur',
      logoDataUrl: ''
    },
    visibility: {
      Students: true,
      Teachers: true,
      MySubjects: true,
      Timetable: true,
      Attendance: true,
      Calendar: true,
      Exams: true
    }
  },
  ui: {
    stuSearch: '',
    stuGrade: '',
    stuClass: '',
    stuShowAll: false,
    stuView: 'cards',
    stuSort: 'class',
    stuSortDir: 1,
    teaSearch: '',
    teaShowAll: false,
    teaView: 'cards',
    subjGrade: 10,
    ttTeacher: '',
    ttCompare: [],
    examGrade: 10,
    examSubjectId: '',
    examPaper: '',
    auditFilter: 'missing',
    auditA: '',
    auditB: '',
    auditHealthSort: 'id',
    auditHealthDir: 1,
    auditCmpSort: 'name',
    auditCmpDir: 1
  }
};

function esc(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function toast(message, type = 'info') {
  const root = document.getElementById('toast-root');
  if (!root) return;
  const el = document.createElement('div');
  el.className = `toast ${type}`;
  el.textContent = message;
  root.appendChild(el);
  setTimeout(() => el.remove(), 4200);
}

const data = createDataLayer({ onToast: toast });

function getBranding() {
  return state.settings.branding || {};
}

function getVisibility() {
  return state.settings.visibility || {};
}

function getTeacherFullName(code) {
  const found = state.staff.find((s) => s.TeacherCode === code);
  return found ? found.Name : code || '';
}

function getSortedTeachingStaff() {
  return state.staff
    .filter((s) => isTeachingRole(s.Role))
    .sort((a, b) => a.TeacherCode.localeCompare(b.TeacherCode));
}

function getAllStaffSorted() {
  return [...state.staff].sort((a, b) => a.TeacherCode.localeCompare(b.TeacherCode));
}

function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function downloadText(text, filename, mime = 'text/plain;charset=utf-8') {
  downloadBlob(new Blob([text], { type: mime }), filename);
}

function printHtml(html, landscape = false) {
  const stage = document.getElementById('print-stage');
  stage.innerHTML = html;
  if (landscape) document.body.classList.add('print-landscape');
  else document.body.classList.remove('print-landscape');

  const cleanup = () => {
    stage.innerHTML = '';
    document.body.classList.remove('print-landscape');
    window.removeEventListener('afterprint', cleanup);
  };
  window.addEventListener('afterprint', cleanup);
  setTimeout(() => {
    window.print();
    setTimeout(cleanup, 1200);
  }, 60);
}

function openModal({ title, bodyHtml, footerButtons = [], wide = false, onMount }) {
  const root = document.getElementById('modal-root');
  root.classList.remove('hidden');
  root.setAttribute('aria-hidden', 'false');
  root.innerHTML = `
    <div class="modal-card ${wide ? 'modal-wide' : ''}" role="dialog" aria-modal="true">
      <div class="modal-header">
        <h3 style="margin:0;font-size:1.05rem;">${esc(title)}</h3>
        <button type="button" class="btn btn-sm btn-ghost" data-close-modal="1">Close</button>
      </div>
      <div class="modal-body">${bodyHtml}</div>
      <div class="modal-footer">
        ${footerButtons.map((b, i) => `<button type="button" class="${esc(b.className || 'btn')}" data-modal-btn="${i}">${esc(b.label)}</button>`).join('')}
        <button type="button" class="btn" data-close-modal="1">Close</button>
      </div>
    </div>
  `;

  const close = () => {
    root.classList.add('hidden');
    root.setAttribute('aria-hidden', 'true');
    root.innerHTML = '';
  };

  root.querySelectorAll('[data-close-modal]').forEach((b) => b.addEventListener('click', close));
  root.addEventListener('click', (e) => {
    if (e.target === root) close();
  }, { once: true });

  footerButtons.forEach((b, idx) => {
    const btn = root.querySelector(`[data-modal-btn="${idx}"]`);
    if (btn && b.onClick) {
      btn.addEventListener('click', () => b.onClick(close, root));
    }
  });

  if (onMount) onMount(root, close);
  return close;
}

async function ensureTables(tables) {
  for (const t of tables) {
    if (state.loadedTables.has(t)) continue;
    if (t === 'settings') {
      const rows = await data.load('settings');
      for (const r of rows) {
        if (r.key === 'branding') state.settings.branding = { ...state.settings.branding, ...r.value };
        if (r.key === 'visibility') state.settings.visibility = { ...state.settings.visibility, ...r.value };
      }
      state.loadedTables.add('settings');
    } else {
      state[t] = await data.load(t);
      state.loadedTables.add(t);
    }
  }
}

async function refreshTable(table) {
  state.loadedTables.delete(table);
  await ensureTables([table]);
}

function syncRealtimeSubscriptions(neededTables) {
  data.unsubscribeAll();
  for (const t of neededTables) {
    if (!REALTIME_TABLES.has(t)) continue;
    data.subscribe(t, (evt) => {
      const pkMap = {
        students: 'StudentID',
        teaching_assignments: 'AssignmentID',
        timetable: 'SlotID',
        exam_timetable: 'ExamID'
      };
      const pk = pkMap[t];
      if (evt.type === 'DELETE') {
        state[t] = state[t].filter((x) => x[pk] !== evt.key);
      } else if (evt.row) {
        const idx = state[t].findIndex((x) => x[pk] === evt.row[pk]);
        if (idx >= 0) state[t][idx] = evt.row;
        else state[t].push(evt.row);
      }
      renderActiveTab();
    });
  }
}

async function recordActivity(kind, text) {
  if (state.isAdmin) {
    await data.logAdminActivity(kind, text);
  } else if (state.teacher) {
    await data.teacherLogActivity(state.teacher.TeacherCode, state.teacher.Passcode, kind, text);
  }
}

// ============================================================================
// Tab Definitions & Shell
// ============================================================================
function getAllowedTabs() {
  const vis = getVisibility();
  const isAdmin = state.isAdmin;
  const isTeacher = Boolean(state.teacher);
  const canShow = (key) => isAdmin || vis[key] !== false;

  const tabs = [{ id: 'Home', label: 'Home' }];
  if (canShow('Students')) tabs.push({ id: 'Students', label: 'Students' });
  if (canShow('Teachers')) tabs.push({ id: 'Teachers', label: 'Teachers' });
  if (isTeacher && canShow('MySubjects')) tabs.push({ id: 'My subjects', label: 'My subjects' });
  if (isTeacher && canShow('Timetable')) tabs.push({ id: 'My timetable', label: 'My timetable' });
  if ((isTeacher || isAdmin) && canShow('Attendance')) tabs.push({ id: 'Attendance', label: 'Attendance' });
  if (canShow('Calendar')) tabs.push({ id: 'Calendar', label: 'Calendar' });
  if (canShow('Exams')) tabs.push({ id: 'Exams', label: 'Exams' });

  if (isAdmin) {
    tabs.push(
      { id: 'Dashboard', label: 'Dashboard' },
      { id: 'Classes', label: 'Classes' },
      { id: 'Subjects', label: 'Subjects' },
      { id: 'Timetable', label: 'Timetable' },
      { id: 'Exports', label: 'Exports' },
      { id: 'Audit', label: 'Audit' },
      { id: 'Activity log', label: 'Activity log' },
      { id: 'Settings', label: 'Settings' }
    );
  }
  return tabs;
}

const TABLES_BY_TAB = {
  Home: ['students', 'staff', 'classes', 'subjects', 'calendar_events', 'exam_timetable', 'settings'],
  Students: ['students', 'classes', 'subjects', 'staff', 'teaching_assignments', 'exam_timetable'],
  Teachers: ['staff', 'subjects', 'teaching_assignments', 'students', 'exam_timetable', 'timetable'],
  'My subjects': ['staff', 'subjects', 'classes', 'students', 'teaching_assignments'],
  'My timetable': ['staff', 'subjects', 'classes', 'venues', 'teaching_assignments', 'timetable'],
  Attendance: ['staff', 'subjects', 'classes', 'students', 'teaching_assignments', 'calendar_events'],
  Calendar: ['calendar_events'],
  Exams: ['exam_timetable', 'subjects', 'classes', 'students', 'venues', 'staff'],
  Dashboard: ['staff', 'students', 'classes', 'subjects', 'teaching_assignments'],
  Classes: ['classes', 'students', 'staff', 'subjects', 'venues'],
  Subjects: ['subjects', 'classes', 'students', 'staff', 'teaching_assignments', 'venues'],
  Timetable: ['staff', 'subjects', 'classes', 'venues', 'teaching_assignments', 'timetable'],
  Exports: ['students', 'classes', 'subjects', 'staff', 'teaching_assignments', 'exam_timetable', 'timetable', 'venues'],
  Audit: ['students', 'classes', 'subjects', 'staff', 'teaching_assignments', 'exam_timetable'],
  'Activity log': [],
  Settings: ['settings']
};

function updateHeaderUI() {
  const b = getBranding();
  const logoEl = document.getElementById('brand-logo');
  logoEl.src = b.logoDataUrl || 'icons/icon-192.png';
  document.getElementById('brand-name').textContent = b.schoolName || 'INTERNATIONAL ISLAMIC SCHOOL MALAYSIA (SECONDARY)';
  document.getElementById('brand-sub').textContent = b.subLine || 'Academic Manager';

  const demoBanner = document.getElementById('demo-banner');
  demoBanner.classList.toggle('hidden', !state.demoMode);

  const badge = document.getElementById('mode-badge');
  const btnTeacher = document.getElementById('btn-teacher-auth');
  const btnAdmin = document.getElementById('btn-admin-auth');

  if (state.isAdmin) {
    badge.textContent = `Admin (${state.adminEmail || 'Signed in'})`;
    badge.className = 'badge badge-accent';
    btnAdmin.textContent = 'Sign out admin';
  } else if (state.teacher) {
    badge.textContent = `Teacher: ${state.teacher.TeacherCode}`;
    badge.className = 'badge badge-ok';
    btnAdmin.textContent = 'Admin';
  } else {
    badge.textContent = state.demoMode ? 'Public view (Demo)' : 'Public view';
    badge.className = 'badge badge-muted';
    btnAdmin.textContent = 'Admin';
  }

  btnTeacher.textContent = state.teacher ? `Sign out (${state.teacher.TeacherCode})` : 'Teacher sign in';
}

function renderTabBar() {
  const tabs = getAllowedTabs();
  if (!tabs.some((t) => t.id === state.activeTab)) state.activeTab = 'Home';
  const bar = document.getElementById('tab-bar');
  bar.innerHTML = tabs.map((t) => `
    <button type="button" class="tab-btn ${t.id === state.activeTab ? 'active' : ''}" data-tab="${esc(t.id)}">${esc(t.label)}</button>
  `).join('');
  bar.querySelectorAll('.tab-btn').forEach((btn) => {
    btn.addEventListener('click', () => switchTab(btn.dataset.tab));
  });
}

async function switchTab(tabId) {
  state.activeTab = tabId;
  renderTabBar();
  const needed = TABLES_BY_TAB[tabId] || [];
  const main = document.getElementById('main-content');
  main.innerHTML = '<div class="card muted">Loading view...</div>';
  try {
    await ensureTables(needed);
    syncRealtimeSubscriptions(needed);
    renderActiveTab();
  } catch (err) {
    main.innerHTML = `<div class="card">Could not load data for ${esc(tabId)}.</div>`;
  }
}

const features = installFeatures({
  state,
  data,
  isAdmin: () => state.isAdmin,
  getBranding,
  getTeacherFullName,
  refreshTable,
  recordActivity,
  openModal,
  toast,
  printHtml,
  downloadBlob,
  downloadText,
  rerender: () => renderActiveTab()
});

function renderActiveTab() {
  const main = document.getElementById('main-content');
  switch (state.activeTab) {
    case 'Home': renderHome(main); break;
    case 'Students': renderStudents(main); break;
    case 'Teachers': renderTeachers(main); break;
    case 'My subjects': renderMySubjects(main); break;
    case 'My timetable': renderTimetable(main, true); break;
    case 'Attendance': features.renderAttendance(main); break;
    case 'Calendar': features.renderCalendar(main); break;
    case 'Exams': renderExams(main); break;
    case 'Dashboard': renderDashboard(main); break;
    case 'Classes': renderClasses(main); break;
    case 'Subjects': renderSubjects(main); break;
    case 'Timetable': renderTimetable(main, false); break;
    case 'Exports': renderExports(main); break;
    case 'Audit': renderAudit(main); break;
    case 'Activity log': features.renderActivityLog(main); break;
    case 'Settings': renderSettings(main); break;
    default: renderHome(main);
  }
}

// ============================================================================
// 1. HOME
// ============================================================================
function renderHome(container) {
  const tabs = getAllowedTabs().filter((t) => t.id !== 'Home');
  const byGrade = [7, 8, 9, 10, 11].map((g) => ({
    grade: g,
    count: state.students.filter((s) => Number(s.Grade) === g).length,
    boys: state.students.filter((s) => Number(s.Grade) === g && s.Gender === 'M').length,
    girls: state.students.filter((s) => Number(s.Grade) === g && s.Gender === 'F').length
  }));

  const countForTab = (id) => {
    if (id === 'Students') return `${state.students.length} students`;
    if (id === 'Teachers') return `${state.staff.length} staff`;
    if (id === 'Classes') return `${state.classes.length} classes`;
    if (id === 'Subjects') return `${state.subjects.length} subjects`;
    if (id === 'Exams') return `${state.exam_timetable.length} scheduled`;
    if (id === 'Calendar') return `${state.calendar_events.length} events`;
    return 'Open';
  };

  container.innerHTML = `
    <div class="card">
      <div class="card-header">
        <div>
          <h2 class="card-title">Welcome to IISM Academic Manager</h2>
          <p class="muted" style="margin:4px 0 0;">Secondary School (Grades 7 to 11). Choose a section below.</p>
        </div>
      </div>
      <div class="grid grid-4">
        ${byGrade.map((g) => `
          <button type="button" class="tile home-grade-tile" data-grade="${g.grade}">
            <div class="tile-title">Grade ${g.grade}</div>
            <div class="tile-stat">${g.count}</div>
            <div class="muted">${g.boys} boys, ${g.girls} girls</div>
          </button>
        `).join('')}
      </div>
    </div>

    <div class="grid grid-3">
      ${tabs.map((t) => `
        <button type="button" class="tile home-tab-tile" data-tab="${esc(t.id)}">
          <div class="tile-title">${esc(t.label)}</div>
          <div class="muted">${esc(countForTab(t.id))}</div>
        </button>
      `).join('')}
    </div>
  `;

  container.querySelectorAll('.home-tab-tile').forEach((el) => {
    el.addEventListener('click', () => switchTab(el.dataset.tab));
  });
  container.querySelectorAll('.home-grade-tile').forEach((el) => {
    el.addEventListener('click', () => {
      state.ui.stuGrade = el.dataset.grade;
      state.ui.stuClass = '';
      state.ui.stuShowAll = true;
      switchTab('Students');
    });
  });
}

// ============================================================================
// 2. STUDENTS
// ============================================================================
function getFilteredStudents() {
  const q = state.ui.stuSearch.trim().toLowerCase();
  let list = state.students.filter((s) => {
    if (state.ui.stuGrade && String(s.Grade) !== String(state.ui.stuGrade)) return false;
    if (state.ui.stuClass && s.Class !== state.ui.stuClass) return false;
    if (q) {
      return (
        s.Name.toLowerCase().includes(q) ||
        s.StudentID.toLowerCase().includes(q) ||
        s.Class.toLowerCase().includes(q)
      );
    }
    return true;
  });

  const dir = state.ui.stuSortDir || 1;
  list.sort((a, b) => {
    switch (state.ui.stuSort) {
      case 'az': return a.Name.localeCompare(b.Name) * dir;
      case 'boys': return (a.Gender === b.Gender ? a.Name.localeCompare(b.Name) : a.Gender === 'M' ? -1 : 1) * dir;
      case 'girls': return (a.Gender === b.Gender ? a.Name.localeCompare(b.Name) : a.Gender === 'F' ? -1 : 1) * dir;
      case 'id': return a.StudentID.localeCompare(b.StudentID) * dir;
      case 'class':
      default:
        return (a.Class.localeCompare(b.Class) || a.Name.localeCompare(b.Name)) * dir;
    }
  });
  return list;
}

function buildStudentSubjectSlipHtml(stu) {
  const b = getBranding();
  const evalRes = evaluateStudentCurriculum(stu);
  const rows = Object.keys(stu.EnrolledSubjects || {}).sort().map((subjName, idx) => {
    const grp = stu.EnrolledSubjects[subjName];
    const subjObj = state.subjects.find((s) => s.Name === subjName);
    const info = resolveStudentSubjectTeacher(stu, subjName, state.subjects, state.teaching_assignments, state.staff);
    const extra = evalRes.extraSubjects.includes(subjName) ? ' (Extra)' : '';
    return `
      <tr>
        <td>${idx + 1}</td>
        <td>${esc(subjObj ? subjObj.SubjectID : '')}</td>
        <td>${esc(subjName + extra)}</td>
        <td>${esc(grp)}</td>
        <td>${esc(info.teacherName || '-')}</td>
      </tr>
    `;
  }).join('');

  return `
    <div class="slip-box">
      <div style="font-weight:700;font-size:10pt;">${esc(b.schoolName)}</div>
      <div style="font-size:8.5pt;margin-bottom:6px;">Student Subject List</div>
      <div><strong>${esc(stu.Name)}</strong> (${esc(stu.StudentID)})</div>
      <div style="margin-bottom:6px;">Class: ${esc(stu.Class)} | Gender: ${esc(stu.Gender)} | Stream: ${esc(stu.Stream || '-')}</div>
      <table class="data-table" style="font-size:8pt;">
        <thead><tr><th>#</th><th>Code</th><th>Subject</th><th>Group</th><th>Teacher</th></tr></thead>
        <tbody>${rows || '<tr><td colspan="5">No enrolled subjects</td></tr>'}</tbody>
      </table>
    </div>
  `;
}

function buildStudentExamSlipHtml(stu) {
  const b = getBranding();
  const myExams = state.exam_timetable
    .filter((ex) => (ex.AssignedStudentIDs || []).includes(stu.StudentID))
    .sort((a, b) => String(a.Date).localeCompare(String(b.Date)) || String(a.StartTime).localeCompare(String(b.StartTime)));

  const rows = myExams.map((ex) => {
    const subj = state.subjects.find((s) => s.SubjectID === ex.SubjectID);
    return `
      <tr>
        <td>${esc(ex.Date)}</td>
        <td>${esc(ex.StartTime)} - ${esc(ex.EndTime)}</td>
        <td>${esc(subj ? subj.Name : ex.SubjectID)} ${esc(ex.PaperName)}</td>
        <td>${esc(ex.VenueID)}</td>
      </tr>
    `;
  }).join('');

  return `
    <div class="slip-box">
      <div style="font-weight:700;font-size:10pt;">${esc(b.schoolName)}</div>
      <div style="font-size:8.5pt;margin-bottom:6px;">Personal Exam Slip</div>
      <div><strong>${esc(stu.Name)}</strong> (${esc(stu.StudentID)})</div>
      <div style="margin-bottom:6px;">Class: ${esc(stu.Class)} | Grade: ${esc(stu.Grade)}</div>
      <table class="data-table" style="font-size:8pt;">
        <thead><tr><th>Date</th><th>Time</th><th>Subject / Paper</th><th>Venue</th></tr></thead>
        <tbody>${rows || '<tr><td colspan="4">No exams scheduled yet</td></tr>'}</tbody>
      </table>
    </div>
  `;
}

function openStudentModal(stu) {
  const evalRes = evaluateStudentCurriculum(stu);
  const isAdmin = state.isAdmin;
  const taken = Object.keys(stu.EnrolledSubjects || {}).sort();
  const myExams = state.exam_timetable
    .filter((ex) => (ex.AssignedStudentIDs || []).includes(stu.StudentID))
    .sort((a, b) => String(a.Date).localeCompare(String(b.Date)));

  const propsEntries = Object.entries(stu.Props || {});
  const offeredSubjects = state.subjects.filter((s) => isSubjectOfferedTo(s, stu.Grade, stu.Class));

  const bodyHtml = `
    <div class="grid grid-2" style="margin-bottom:12px;">
      <div>
        <div><strong>StudentID:</strong> ${esc(stu.StudentID)}</div>
        <div><strong>Class / Grade:</strong> ${esc(stu.Class)} (Grade ${stu.Grade})</div>
        <div><strong>Gender:</strong> ${esc(stu.Gender)}</div>
        <div><strong>Stream:</strong> ${esc(stu.Stream || 'Unset')} ${stu.IntensiveEnglish ? '<span class="badge badge-warn">Intensive English</span>' : ''}</div>
      </div>
      <div>
        <div><strong>Sport House:</strong> ${esc(stu.SportHouse || '-')}</div>
        <div><strong>Club:</strong> ${esc(stu.Club || '-')}</div>
        <div><strong>Nationality:</strong> ${esc(stu.Nationality || '-')}</div>
        ${isAdmin ? `<div><strong>Birth Date:</strong> ${esc(stu.BirthDate || '-')}</div>` : ''}
      </div>
    </div>

    ${propsEntries.length > 0 ? `
      <div class="pill-row" style="margin-bottom:10px;">
        ${propsEntries.map(([k, v]) => `<span class="badge badge-muted">${esc(k)}: ${esc(v)}</span>`).join('')}
      </div>
    ` : ''}

    ${evalRes.isFlagged ? `
      <div class="card" style="background:var(--warn-bg);border-color:#fde68a;padding:10px;">
        <strong>Curriculum warning:</strong> ${esc(evalRes.missingRequired.join('; '))}
      </div>
    ` : ''}

    <h4 style="margin:10px 0 6px;">Enrolled Subjects (${taken.length})</h4>
    <div class="table-wrap" style="margin-bottom:12px;">
      <table class="data-table">
        <thead><tr><th>ID</th><th>Subject</th><th>Group</th><th>Teacher</th><th>Status</th>${isAdmin ? '<th></th>' : ''}</tr></thead>
        <tbody>
          ${taken.map((sName) => {
            const subj = state.subjects.find((s) => s.Name === sName);
            const grp = stu.EnrolledSubjects[sName];
            const info = resolveStudentSubjectTeacher(stu, sName, state.subjects, state.teaching_assignments, state.staff);
            const isExtra = evalRes.extraSubjects.includes(sName);
            return `
              <tr>
                <td>${esc(subj ? subj.SubjectID : '')}</td>
                <td>${esc(sName)}</td>
                <td>${esc(grp)}</td>
                <td>${esc(info.teacherName || '-')}</td>
                <td>${isExtra ? '<span class="badge badge-accent">Extra Subject</span>' : '<span class="badge badge-ok">Standard</span>'}</td>
                ${isAdmin ? `<td><button type="button" class="btn btn-sm btn-danger rm-stu-subj" data-subj="${esc(sName)}">Remove</button></td>` : ''}
              </tr>
            `;
          }).join('') || '<tr><td colspan="6" class="muted">No subjects enrolled.</td></tr>'}
        </tbody>
      </table>
    </div>

    ${isAdmin ? `
      <div class="card" style="background:var(--surface-alt);">
        <h4 style="margin:0 0 8px;">Admin Edit</h4>
        <div class="grid grid-3">
          <div class="field"><label>Add / Set Subject</label>
            <select id="adm-stu-subj">
              ${offeredSubjects.map((s) => `<option value="${esc(s.Name)}">${esc(s.Name)}</option>`).join('')}
            </select>
          </div>
          <div class="field"><label>Group code</label><input id="adm-stu-grp" class="input" value="01"></div>
          <div class="field"><label>&nbsp;</label><button type="button" id="adm-stu-add-subj" class="btn btn-primary">Set subject</button></div>
        </div>
        <div class="grid grid-3" style="margin-top:8px;">
          <div class="field"><label>Stream</label>
            <select id="adm-stu-stream">
              <option value="Lower" ${stu.Stream === 'Lower' ? 'selected' : ''}>Lower</option>
              <option value="Science" ${stu.Stream === 'Science' ? 'selected' : ''}>Science</option>
              <option value="Humanities" ${stu.Stream === 'Humanities' ? 'selected' : ''}>Humanities</option>
              <option value="" ${!stu.Stream ? 'selected' : ''}>Unset</option>
            </select>
          </div>
          <div class="field"><label>Sport House</label><input id="adm-stu-house" class="input" value="${esc(stu.SportHouse)}"></div>
          <div class="field"><label>Club</label><input id="adm-stu-club" class="input" value="${esc(stu.Club)}"></div>
          <div class="field"><label>Nationality</label><input id="adm-stu-nat" class="input" value="${esc(stu.Nationality)}"></div>
          <div class="field"><label>Override / Exception note</label><input id="adm-stu-note" class="input" value="${esc(stu.SubjectOverrideNotes)}"></div>
          <div class="field"><label>Intensive English (G7-9)</label>
            <label style="display:flex;align-items:center;gap:6px;margin-top:6px;">
              <input id="adm-stu-ie" type="checkbox" ${stu.IntensiveEnglish ? 'checked' : ''}> Flag Intensive English
            </label>
          </div>
        </div>
        <div class="toolbar" style="margin-top:10px;margin-bottom:0;">
          <button type="button" id="adm-stu-add-prop" class="btn btn-sm">+ Add property</button>
          <button type="button" id="adm-stu-save" class="btn btn-primary btn-sm">Save student details</button>
        </div>
      </div>
    ` : ''}

    <h4 style="margin:10px 0 6px;">Exam Schedule (${myExams.length})</h4>
    <div class="table-wrap">
      <table class="data-table">
        <thead><tr><th>Date</th><th>Time</th><th>Subject</th><th>Paper</th><th>Venue</th></tr></thead>
        <tbody>
          ${myExams.map((ex) => {
            const subj = state.subjects.find((s) => s.SubjectID === ex.SubjectID);
            return `<tr><td>${esc(ex.Date)}</td><td>${esc(ex.StartTime)}-${esc(ex.EndTime)}</td><td>${esc(subj ? subj.Name : ex.SubjectID)}</td><td>${esc(ex.PaperName)}</td><td>${esc(ex.VenueID)}</td></tr>`;
          }).join('') || '<tr><td colspan="5" class="muted">No scheduled exams.</td></tr>'}
        </tbody>
      </table>
    </div>
  `;

  openModal({
    title: `${stu.Name} (${stu.StudentID})`,
    wide: true,
    bodyHtml,
    footerButtons: [
      {
        label: 'Print exam slip',
        className: 'btn btn-outline',
        onClick: () => printHtml(`<div class="slips-grid">${buildStudentExamSlipHtml(stu)}</div>`, false)
      },
      {
        label: 'Print subject list',
        className: 'btn btn-outline',
        onClick: () => printHtml(`<div class="slips-grid">${buildStudentSubjectSlipHtml(stu)}</div>`, false)
      },
      {
        label: 'Download CSV',
        className: 'btn',
        onClick: () => {
          const rows = [
            ['StudentID', 'Name', 'Class', 'Gender', 'Subject', 'Group', 'Teacher'],
            ...taken.map((sName) => {
              const info = resolveStudentSubjectTeacher(stu, sName, state.subjects, state.teaching_assignments, state.staff);
              return [stu.StudentID, stu.Name, stu.Class, stu.Gender, sName, stu.EnrolledSubjects[sName], info.teacherName];
            })
          ];
          downloadText(toCsv(rows), `${stu.StudentID}_subjects.csv`, 'text/csv');
        }
      }
    ],
    onMount: (modalEl, close) => {
      if (!isAdmin) return;
      modalEl.querySelectorAll('.rm-stu-subj').forEach((btn) => {
        btn.addEventListener('click', async () => {
          const next = { ...(stu.EnrolledSubjects || {}) };
          delete next[btn.dataset.subj];
          stu.EnrolledSubjects = next;
          await data.upsert('students', [stu]);
          await recordActivity('enrolments', `Removed ${btn.dataset.subj} from ${stu.StudentID}`);
          close();
          openStudentModal(stu);
          renderActiveTab();
        });
      });

      modalEl.querySelector('#adm-stu-add-subj').addEventListener('click', async () => {
        const sName = modalEl.querySelector('#adm-stu-subj').value;
        const grp = modalEl.querySelector('#adm-stu-grp').value.trim() || '01';
        stu.EnrolledSubjects = { ...(stu.EnrolledSubjects || {}), [sName]: grp };
        await data.upsert('students', [stu]);
        await recordActivity('enrolments', `Set ${sName} (${grp}) for ${stu.StudentID}`);
        close();
        openStudentModal(stu);
        renderActiveTab();
      });

      modalEl.querySelector('#adm-stu-add-prop').addEventListener('click', async () => {
        const k = window.prompt('Property name (for example Guardian Phone):');
        if (!k || !k.trim()) return;
        const v = window.prompt(`Value for ${k.trim()}:`) || '';
        stu.Props = { ...(stu.Props || {}), [k.trim()]: v.trim() };
        await data.upsert('students', [stu]);
        await recordActivity('other', `Added property ${k.trim()} on ${stu.StudentID}`);
        close();
        openStudentModal(stu);
      });

      modalEl.querySelector('#adm-stu-save').addEventListener('click', async () => {
        const ieChecked = modalEl.querySelector('#adm-stu-ie').checked;
        stu.Stream = modalEl.querySelector('#adm-stu-stream').value;
        stu.SportHouse = modalEl.querySelector('#adm-stu-house').value.trim();
        stu.Club = modalEl.querySelector('#adm-stu-club').value.trim();
        stu.Nationality = modalEl.querySelector('#adm-stu-nat').value.trim();
        stu.SubjectOverrideNotes = modalEl.querySelector('#adm-stu-note').value.trim();
        if (ieChecked && !stu.IntensiveEnglish && stu.Grade <= 9) {
          stu.EnrolledSubjects = applyIntensiveEnglishRule(stu.EnrolledSubjects);
        }
        stu.IntensiveEnglish = ieChecked;
        await data.upsert('students', [stu]);
        await recordActivity('other', `Updated student details for ${stu.StudentID}`);
        toast('Student saved.', 'ok');
        close();
        renderActiveTab();
      });
    }
  });
}

function renderStudents(container) {
  const grades = [7, 8, 9, 10, 11];
  const hasActiveFilter = Boolean(state.ui.stuSearch.trim() || state.ui.stuGrade || state.ui.stuClass || state.ui.stuShowAll);
  const filtered = hasActiveFilter ? getFilteredStudents() : [];

  const galleryHtml = `
    <div class="grid grid-3" style="margin-bottom:14px;">
      ${grades.map((g) => {
        const gStus = state.students.filter((s) => Number(s.Grade) === g);
        const boys = gStus.filter((s) => s.Gender === 'M').length;
        const girls = gStus.filter((s) => s.Gender === 'F').length;
        const gClasses = state.classes.filter((c) => Number(c.Grade) === g).sort((a, b) => a.ClassID.localeCompare(b.ClassID));
        return `
          <div class="card" style="margin-bottom:0;">
            <div class="card-header" style="margin-bottom:8px;">
              <button type="button" class="btn btn-sm btn-outline stu-pick-grade" data-grade="${g}">Grade ${g}</button>
              <span class="badge badge-muted">${gStus.length} (${boys}M / ${girls}F)</span>
            </div>
            <div class="pill-row">
              ${gClasses.map((c) => `<button type="button" class="btn btn-sm stu-pick-class ${state.ui.stuClass === c.ClassID ? 'btn-primary' : ''}" data-class="${esc(c.ClassID)}">${esc(c.ClassID)}</button>`).join('')}
            </div>
          </div>
        `;
      }).join('')}
      <button type="button" class="tile stu-all-btn" style="justify-content:center;align-items:center;">
        <div class="tile-title">All students</div>
        <div class="tile-stat">${state.students.length}</div>
        <div class="muted">Click to view all grades</div>
      </button>
    </div>
  `;

  let listHtml = '';
  if (!hasActiveFilter) {
    listHtml = '<div class="card muted">Student names stay hidden until you search, pick a grade or class, or press Show all.</div>';
  } else if (state.ui.stuView === 'table') {
    listHtml = `
      <div class="table-wrap">
        <table class="data-table">
          <thead>
            <tr>
              <th class="sortable" data-sort="id">StudentID</th>
              <th class="sortable" data-sort="az">Name</th>
              <th class="sortable" data-sort="class">Class</th>
              <th class="sortable" data-sort="boys">Gender</th>
              <th>Stream</th>
              <th>Subjects</th>
            </tr>
          </thead>
          <tbody>
            ${filtered.map((s) => {
              const ev = evaluateStudentCurriculum(s);
              return `
                <tr class="stu-row-open" data-sid="${esc(s.StudentID)}" style="cursor:pointer;">
                  <td><strong>${esc(s.StudentID)}</strong></td>
                  <td>${esc(s.Name)} ${ev.isFlagged ? '<span class="badge badge-warn">Check</span>' : ''}</td>
                  <td>${esc(s.Class)}</td>
                  <td>${esc(s.Gender)}</td>
                  <td>${esc(s.Stream || '-')}</td>
                  <td>${Object.keys(s.EnrolledSubjects || {}).length}</td>
                </tr>
              `;
            }).join('') || '<tr><td colspan="6" class="muted">No matching students.</td></tr>'}
          </tbody>
        </table>
      </div>
    `;
  } else {
    const grouped = new Map();
    for (const s of filtered) {
      if (!grouped.has(s.Class)) grouped.set(s.Class, []);
      grouped.get(s.Class).push(s);
    }
    listHtml = Array.from(grouped.entries()).map(([cls, members]) => `
      <div class="card">
        <div class="card-header">
          <h3 class="card-title">${esc(cls)}</h3>
          <span class="badge badge-muted">${members.length} student(s)</span>
        </div>
        <div class="grid grid-3">
          ${members.map((s) => {
            const ev = evaluateStudentCurriculum(s);
            return `
              <button type="button" class="tile stu-row-open" data-sid="${esc(s.StudentID)}">
                <div style="display:flex;justify-content:space-between;width:100%;">
                  <strong>${esc(s.Name)}</strong>
                  <span class="badge badge-muted">${esc(s.Gender)}</span>
                </div>
                <div class="muted">${esc(s.StudentID)} | ${Object.keys(s.EnrolledSubjects || {}).length} subjects ${ev.isFlagged ? '| Missing track' : ''}</div>
              </button>
            `;
          }).join('')}
        </div>
      </div>
    `).join('') || '<div class="card muted">No matching students.</div>';
  }

  container.innerHTML = `
    <div class="card">
      <div class="toolbar" style="margin-bottom:0;">
        <input id="stu-search" class="input" style="min-width:220px;flex:1;" placeholder="Search student name, ID, or class..." value="${esc(state.ui.stuSearch)}">
        <select id="stu-sort">
          <option value="class" ${state.ui.stuSort === 'class' ? 'selected' : ''}>Sort: Class</option>
          <option value="az" ${state.ui.stuSort === 'az' ? 'selected' : ''}>Sort: A to Z</option>
          <option value="boys" ${state.ui.stuSort === 'boys' ? 'selected' : ''}>Sort: Boys first</option>
          <option value="girls" ${state.ui.stuSort === 'girls' ? 'selected' : ''}>Sort: Girls first</option>
          <option value="id" ${state.ui.stuSort === 'id' ? 'selected' : ''}>Sort: StudentID</option>
        </select>
        <button type="button" id="stu-toggle-view" class="btn">${state.ui.stuView === 'cards' ? 'Table view' : 'Cards view'}</button>
        <button type="button" id="stu-show-all" class="btn btn-outline">Show all</button>
        <button type="button" id="stu-clear-filter" class="btn">Clear</button>
      </div>
    </div>
    ${galleryHtml}
    ${listHtml}
  `;

  container.querySelector('#stu-search').addEventListener('input', (e) => {
    state.ui.stuSearch = e.target.value;
    renderStudents(container);
    const inp = container.querySelector('#stu-search');
    if (inp) { inp.focus(); inp.setSelectionRange(inp.value.length, inp.value.length); }
  });
  container.querySelector('#stu-sort').addEventListener('change', (e) => {
    state.ui.stuSort = e.target.value;
    state.ui.stuSortDir = 1;
    renderStudents(container);
  });
  container.querySelector('#stu-toggle-view').addEventListener('click', () => {
    state.ui.stuView = state.ui.stuView === 'cards' ? 'table' : 'cards';
    renderStudents(container);
  });
  container.querySelector('#stu-show-all').addEventListener('click', () => {
    state.ui.stuGrade = '';
    state.ui.stuClass = '';
    state.ui.stuShowAll = true;
    renderStudents(container);
  });
  container.querySelector('#stu-clear-filter').addEventListener('click', () => {
    state.ui.stuSearch = '';
    state.ui.stuGrade = '';
    state.ui.stuClass = '';
    state.ui.stuShowAll = false;
    renderStudents(container);
  });
  container.querySelectorAll('.stu-pick-grade').forEach((b) => b.addEventListener('click', () => {
    state.ui.stuGrade = b.dataset.grade;
    state.ui.stuClass = '';
    state.ui.stuShowAll = true;
    renderStudents(container);
  }));
  container.querySelectorAll('.stu-pick-class').forEach((b) => b.addEventListener('click', () => {
    state.ui.stuClass = b.dataset.class;
    state.ui.stuGrade = '';
    state.ui.stuShowAll = true;
    renderStudents(container);
  }));
  container.querySelector('.stu-all-btn').addEventListener('click', () => {
    state.ui.stuGrade = '';
    state.ui.stuClass = '';
    state.ui.stuShowAll = true;
    renderStudents(container);
  });
  container.querySelectorAll('th.sortable').forEach((th) => th.addEventListener('click', () => {
    const key = th.dataset.sort;
    if (state.ui.stuSort === key) state.ui.stuSortDir *= -1;
    else { state.ui.stuSort = key; state.ui.stuSortDir = 1; }
    renderStudents(container);
  }));
  container.querySelectorAll('.stu-row-open').forEach((el) => el.addEventListener('click', () => {
    const stu = state.students.find((s) => s.StudentID === el.dataset.sid);
    if (stu) openStudentModal(stu);
  }));
}

// ============================================================================
// 3. TEACHERS
// ============================================================================
function getStudentsForAssignment(asgn) {
  const subj = state.subjects.find((s) => s.SubjectID === asgn.SubjectID);
  const subjName = subj ? subj.Name : '';
  return state.students.filter((stu) => {
    if (Number(stu.Grade) !== Number(asgn.Grade)) return false;
    if (asgn.Class) {
      if (normalizeClassId(stu.Class) !== normalizeClassId(asgn.Class)) return false;
      return !subjName || Boolean(stu.EnrolledSubjects?.[subjName]) || asgn.SubjectID === 'PE';
    }
    if (String(asgn.Group || '').toUpperCase() === 'ALL') return true;
    return subjName && String(stu.EnrolledSubjects?.[subjName] || '').toUpperCase() === String(asgn.Group).toUpperCase();
  }).sort((a, b) => a.Class.localeCompare(b.Class) || a.Name.localeCompare(b.Name));
}

function openTeacherModal(staffMember) {
  const code = staffMember.TeacherCode;
  const myAsgns = state.teaching_assignments.filter((a) => !a.removed && a.TeacherCode === code);
  const myExams = state.exam_timetable.filter((ex) => (ex.InvigilatorTeacherCodes || []).includes(code));

  const bodyHtml = `
    <p><strong>${esc(staffMember.Name)}</strong> | Code: <strong>${esc(code)}</strong> | Role: ${esc(staffMember.Role)}</p>

    <h4 style="margin:10px 0 6px;">Assigned Subjects (${myAsgns.length})</h4>
    <div class="table-wrap" style="margin-bottom:12px;">
      <table class="data-table">
        <thead><tr><th>Subject</th><th>Grade</th><th>Class / Group</th><th>Venue</th><th></th></tr></thead>
        <tbody>
          ${myAsgns.map((a) => {
            const subj = state.subjects.find((s) => s.SubjectID === a.SubjectID);
            const target = a.Class || (a.Group === 'ALL' ? 'Whole grade' : `Group ${a.Group}`);
            return `
              <tr>
                <td>${esc(subj ? subj.Name : a.SubjectID)}</td>
                <td>Grade ${a.Grade}</td>
                <td>${esc(target)}</td>
                <td>${esc(a.Venue || '-')}</td>
                <td><button type="button" class="btn btn-sm tea-name-list" data-aid="${esc(a.AssignmentID)}">Name list</button></td>
              </tr>
            `;
          }).join('') || '<tr><td colspan="5" class="muted">No active subject assignments.</td></tr>'}
        </tbody>
      </table>
    </div>

    <h4 style="margin:10px 0 6px;">Exam Invigilations (${myExams.length})</h4>
    <div class="table-wrap">
      <table class="data-table">
        <thead><tr><th>Date</th><th>Time</th><th>Subject</th><th>Grade</th><th>Venue</th></tr></thead>
        <tbody>
          ${myExams.map((ex) => `
            <tr><td>${esc(ex.Date)}</td><td>${esc(ex.StartTime)}-${esc(ex.EndTime)}</td><td>${esc(ex.SubjectID)} ${esc(ex.PaperName)}</td><td>Grade ${ex.Grade}</td><td>${esc(ex.VenueID)}</td></tr>
          `).join('') || '<tr><td colspan="5" class="muted">No invigilations assigned.</td></tr>'}
        </tbody>
      </table>
    </div>
  `;

  openModal({
    title: `Teacher: ${staffMember.Name}`,
    wide: true,
    bodyHtml,
    footerButtons: [
      {
        label: 'Print timetable',
        className: 'btn btn-primary',
        onClick: () => printHtml(buildTeacherTimetablePrintHtml(code), true)
      },
      {
        label: 'Print schedule',
        className: 'btn btn-outline',
        onClick: () => printHtml(buildTeacherInvigilationPrintHtml(staffMember), false)
      },
      {
        label: 'CSV',
        className: 'btn',
        onClick: () => {
          const rows = [
            ['Type', 'Subject', 'Grade', 'ClassOrGroup', 'Venue', 'Date', 'Time'],
            ...myAsgns.map((a) => ['Teaching', a.SubjectID, a.Grade, a.Class || a.Group, a.Venue, '', '']),
            ...myExams.map((ex) => ['Invigilation', `${ex.SubjectID} ${ex.PaperName}`, ex.Grade, '', ex.VenueID, ex.Date, `${ex.StartTime}-${ex.EndTime}`])
          ];
          downloadText(toCsv(rows), `${code}_schedule.csv`, 'text/csv');
        }
      }
    ],
    onMount: (modalEl) => {
      modalEl.querySelectorAll('.tea-name-list').forEach((btn) => {
        btn.addEventListener('click', () => {
          const asgn = myAsgns.find((a) => a.AssignmentID === btn.dataset.aid);
          if (!asgn) return;
          const stus = getStudentsForAssignment(asgn);
          openModal({
            title: `Name list: ${asgn.SubjectID} Grade ${asgn.Grade} ${asgn.Class || asgn.Group}`,
            bodyHtml: `
              <p class="muted">${stus.length} student(s)</p>
              <div class="table-wrap">
                <table class="data-table">
                  <thead><tr><th>#</th><th>StudentID</th><th>Name</th><th>Class</th><th>Gender</th></tr></thead>
                  <tbody>${stus.map((s, i) => `<tr><td>${i + 1}</td><td>${esc(s.StudentID)}</td><td>${esc(s.Name)}</td><td>${esc(s.Class)}</td><td>${esc(s.Gender)}</td></tr>`).join('') || '<tr><td colspan="5" class="muted">No students matched.</td></tr>'}</tbody>
                </table>
              </div>
            `,
            footerButtons: [{
              label: 'Download CSV',
              className: 'btn btn-primary',
              onClick: () => {
                const rows = [['No', 'StudentID', 'Name', 'Class', 'Gender'], ...stus.map((s, i) => [i + 1, s.StudentID, s.Name, s.Class, s.Gender])];
                downloadText(toCsv(rows), `${code}_${asgn.SubjectID}_G${asgn.Grade}.csv`, 'text/csv');
              }
            }]
          });
        });
      });
    }
  });
}

function buildTeacherInvigilationPrintHtml(staffMember) {
  const b = getBranding();
  const myExams = state.exam_timetable.filter((ex) => (ex.InvigilatorTeacherCodes || []).includes(staffMember.TeacherCode));
  return `
    <div>
      <h3>${esc(b.schoolName)}</h3>
      <p><strong>Invigilation Schedule:</strong> ${esc(staffMember.Name)} (${esc(staffMember.TeacherCode)})</p>
      <table class="data-table">
        <thead><tr><th>Date</th><th>Time</th><th>Grade</th><th>Subject / Paper</th><th>Venue</th></tr></thead>
        <tbody>${myExams.map((ex) => `<tr><td>${esc(ex.Date)}</td><td>${esc(ex.StartTime)}-${esc(ex.EndTime)}</td><td>G${ex.Grade}</td><td>${esc(ex.SubjectID)} ${esc(ex.PaperName)}</td><td>${esc(ex.VenueID)}</td></tr>`).join('') || '<tr><td colspan="5">None</td></tr>'}</tbody>
      </table>
    </div>
  `;
}

function renderTeachers(container) {
  const q = state.ui.teaSearch.trim().toLowerCase();
  const visible = state.ui.teaShowAll || Boolean(q);
  const filtered = visible
    ? getAllStaffSorted().filter((s) => !q || s.Name.toLowerCase().includes(q) || s.TeacherCode.toLowerCase().includes(q) || s.Role.toLowerCase().includes(q))
    : [];

  container.innerHTML = `
    <div class="card">
      <div class="toolbar" style="margin-bottom:0;">
        <input id="tea-search" class="input" style="min-width:220px;flex:1;" placeholder="Search staff name, code, or role..." value="${esc(state.ui.teaSearch)}">
        <button type="button" id="tea-toggle-view" class="btn">${state.ui.teaView === 'cards' ? 'Table view' : 'Cards view'}</button>
        <button type="button" id="tea-show-all" class="btn btn-outline">Show all (${state.staff.length})</button>
      </div>
    </div>

    ${!visible ? '<div class="card muted">Staff names stay hidden until you search or press Show all.</div>' : state.ui.teaView === 'table' ? `
      <div class="table-wrap">
        <table class="data-table">
          <thead><tr><th>Code</th><th>Name</th><th>Role</th><th>Assignments</th></tr></thead>
          <tbody>
            ${filtered.map((s) => {
              const cnt = state.teaching_assignments.filter((a) => !a.removed && a.TeacherCode === s.TeacherCode).length;
              return `<tr class="tea-open" data-code="${esc(s.TeacherCode)}" style="cursor:pointer;"><td><strong>${esc(s.TeacherCode)}</strong></td><td>${esc(s.Name)}</td><td>${esc(s.Role)}</td><td>${cnt}</td></tr>`;
            }).join('')}
          </tbody>
        </table>
      </div>
    ` : `
      <div class="grid grid-3">
        ${filtered.map((s) => {
          const cnt = state.teaching_assignments.filter((a) => !a.removed && a.TeacherCode === s.TeacherCode).length;
          return `
            <button type="button" class="tile tea-open" data-code="${esc(s.TeacherCode)}">
              <div style="display:flex;justify-content:space-between;width:100%;">
                <strong>${esc(s.TeacherCode)}</strong>
                <span class="badge badge-muted">${esc(s.Role)}</span>
              </div>
              <div>${esc(s.Name)}</div>
              <div class="muted">${cnt} subject assignment(s)</div>
            </button>
          `;
        }).join('')}
      </div>
    `}
  `;

  container.querySelector('#tea-search').addEventListener('input', (e) => {
    state.ui.teaSearch = e.target.value;
    renderTeachers(container);
    const inp = container.querySelector('#tea-search');
    if (inp) { inp.focus(); inp.setSelectionRange(inp.value.length, inp.value.length); }
  });
  container.querySelector('#tea-toggle-view').addEventListener('click', () => {
    state.ui.teaView = state.ui.teaView === 'cards' ? 'table' : 'cards';
    renderTeachers(container);
  });
  container.querySelector('#tea-show-all').addEventListener('click', () => {
    state.ui.teaShowAll = true;
    renderTeachers(container);
  });
  container.querySelectorAll('.tea-open').forEach((el) => {
    el.addEventListener('click', () => {
      const m = state.staff.find((s) => s.TeacherCode === el.dataset.code);
      if (m) openTeacherModal(m);
    });
  });
}

// ============================================================================
// 4. MY SUBJECTS (Teacher)
// ============================================================================
function renderMySubjects(container) {
  if (!state.teacher) {
    container.innerHTML = '<div class="card">Sign in as a teacher to manage your subjects.</div>';
    return;
  }
  const tCode = state.teacher.TeacherCode;
  const mine = state.teaching_assignments.filter((a) => !a.removed && a.TeacherCode === tCode);
  const allVenues = [...state.classes.map((c) => c.ClassID), ...state.venues.map((v) => v.VenueID)];

  container.innerHTML = `
    <div class="card">
      <div class="card-header">
        <h2 class="card-title">My Subjects (${esc(tCode)})</h2>
      </div>
      <div class="grid grid-4">
        <div class="field"><label>Grade</label>
          <select id="my-grade">
            ${[7, 8, 9, 10, 11].map((g) => `<option value="${g}">Grade ${g}</option>`).join('')}
          </select>
        </div>
        <div class="field"><label>Subject</label><select id="my-subj"></select></div>
        <div class="field"><label>Assignment type</label>
          <select id="my-mode">
            <option value="class">Whole class</option>
            <option value="group">No class: grade group</option>
            <option value="all">Whole grade (for example PE)</option>
          </select>
        </div>
        <div class="field" id="my-target-wrap"></div>
      </div>
      <div class="grid grid-3" style="margin-top:10px;">
        <div class="field"><label>Venue</label>
          <input id="my-venue" class="input" list="venue-datalist" placeholder="Class or lab name">
          <datalist id="venue-datalist">${allVenues.map((v) => `<option value="${esc(v)}">`).join('')}</datalist>
        </div>
        <div class="field"><label>Notes (optional)</label><input id="my-notes" class="input"></div>
        <div class="field"><label>&nbsp;</label><button type="button" id="my-save-btn" class="btn btn-primary">Add / Save assignment</button></div>
      </div>
    </div>

    <div class="card">
      <h3 class="card-title" style="margin-bottom:10px;">Your Active Assignments (${mine.length})</h3>
      <div class="table-wrap">
        <table class="data-table">
          <thead><tr><th>Grade</th><th>Subject</th><th>Class / Group</th><th>Venue</th><th>Actions</th></tr></thead>
          <tbody>
            ${mine.map((a) => {
              const sObj = state.subjects.find((s) => s.SubjectID === a.SubjectID);
              const target = a.Class || (a.Group === 'ALL' ? 'Whole grade' : `Group ${a.Group}`);
              return `
                <tr>
                  <td>Grade ${a.Grade}</td>
                  <td>${esc(sObj ? sObj.Name : a.SubjectID)}</td>
                  <td>${esc(target)}</td>
                  <td>${esc(a.Venue || '-')}</td>
                  <td>
                    <div class="pill-row">
                      <button type="button" class="btn btn-sm btn-outline my-enrol-btn" data-aid="${esc(a.AssignmentID)}">Students</button>
                      <button type="button" class="btn btn-sm btn-danger my-rm-btn" data-aid="${esc(a.AssignmentID)}">Remove</button>
                    </div>
                  </td>
                </tr>
              `;
            }).join('') || '<tr><td colspan="5" class="muted">No active assignments yet.</td></tr>'}
          </tbody>
        </table>
      </div>
    </div>
  `;

  const gradeSel = container.querySelector('#my-grade');
  const subjSel = container.querySelector('#my-subj');
  const modeSel = container.querySelector('#my-mode');
  const targetWrap = container.querySelector('#my-target-wrap');

  const refreshSubjOptions = () => {
    const g = Number(gradeSel.value);
    const offered = state.subjects.filter((s) => isSubjectOfferedTo(s, g));
    subjSel.innerHTML = offered.map((s) => `<option value="${esc(s.SubjectID)}">${esc(s.Name)}</option>`).join('');
  };

  const refreshTargetUi = () => {
    const g = Number(gradeSel.value);
    const mode = modeSel.value;
    if (mode === 'class') {
      const clsList = state.classes.filter((c) => Number(c.Grade) === g);
      targetWrap.innerHTML = `<label>Class</label><select id="my-class">${clsList.map((c) => `<option value="${esc(c.ClassID)}">${esc(c.ClassID)}</option>`).join('')}</select>`;
    } else if (mode === 'group') {
      targetWrap.innerHTML = `<label>Group code</label><input id="my-group" class="input" placeholder="e.g. 01 or Q1">`;
    } else {
      targetWrap.innerHTML = `<label>Scope</label><input class="input" value="ALL (Whole grade)" disabled>`;
    }
  };

  gradeSel.addEventListener('change', () => { refreshSubjOptions(); refreshTargetUi(); });
  modeSel.addEventListener('change', refreshTargetUi);
  refreshSubjOptions();
  refreshTargetUi();

  container.querySelector('#my-save-btn').addEventListener('click', async () => {
    const grade = Number(gradeSel.value);
    const subjectId = subjSel.value;
    const mode = modeSel.value;
    const cls = mode === 'class' ? (container.querySelector('#my-class')?.value || '') : '';
    const grp = mode === 'group' ? (container.querySelector('#my-group')?.value.trim() || '') : (mode === 'all' ? 'ALL' : '');
    if (mode === 'group' && !grp) {
      toast('Please enter a group code.', 'error');
      return;
    }
    const venue = container.querySelector('#my-venue').value.trim() || cls;
    const notes = container.querySelector('#my-notes').value.trim();

    await data.teacherUpsertAssignment(tCode, state.teacher.Passcode, {
      SubjectID: subjectId,
      Grade: grade,
      Class: cls,
      Group: grp,
      Venue: venue,
      Notes: notes,
      removed: false
    });
    await refreshTable('teaching_assignments');
    toast('Assignment saved.', 'ok');
    renderMySubjects(container);
  });

  container.querySelectorAll('.my-rm-btn').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const a = mine.find((x) => x.AssignmentID === btn.dataset.aid);
      if (!a) return;
      await data.teacherUpsertAssignment(tCode, state.teacher.Passcode, { ...a, removed: true });
      await refreshTable('teaching_assignments');
      toast('Assignment removed.', 'ok');
      renderMySubjects(container);
    });
  });

  container.querySelectorAll('.my-enrol-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const a = mine.find((x) => x.AssignmentID === btn.dataset.aid);
      if (a) openTeacherEnrolmentModal(a);
    });
  });
}

function openTeacherEnrolmentModal(asgn) {
  const tCode = state.teacher.TeacherCode;
  const subj = state.subjects.find((s) => s.SubjectID === asgn.SubjectID);
  const subjName = subj ? subj.Name : asgn.SubjectID;
  const targetGroup = asgn.Class ? '01' : (asgn.Group || '01');

  const gradeStudents = state.students
    .filter((s) => Number(s.Grade) === Number(asgn.Grade) && (!asgn.Class || normalizeClassId(s.Class) === normalizeClassId(asgn.Class)))
    .sort((a, b) => a.Class.localeCompare(b.Class) || a.Name.localeCompare(b.Name));

  const otherClassTeachers = new Set(
    state.teaching_assignments
      .filter((x) => !x.removed && x.SubjectID === asgn.SubjectID && Number(x.Grade) === Number(asgn.Grade) && x.Class && x.TeacherCode !== tCode)
      .map((x) => normalizeClassId(x.Class))
  );

  const myGroupsForSubj = new Set(
    state.teaching_assignments
      .filter((x) => !x.removed && x.SubjectID === asgn.SubjectID && Number(x.Grade) === Number(asgn.Grade) && x.TeacherCode === tCode)
      .map((x) => String(x.Group || '01').toUpperCase())
  );

  const rowsHtml = gradeStudents.map((stu) => {
    const curGrp = String(stu.EnrolledSubjects?.[subjName] || '');
    const isMine = curGrp !== '' && (asgn.Class || curGrp.toUpperCase() === targetGroup.toUpperCase());
    const ieLocked = stu.IntensiveEnglish && stu.Grade <= 9 && IE_REMOVED_SUBJECTS.includes(subjName);
    const otherClassLocked = otherClassTeachers.has(normalizeClassId(stu.Class));
    const otherGroupLocked = !asgn.Class && curGrp !== '' && curGrp.toUpperCase() !== targetGroup.toUpperCase() && !myGroupsForSubj.has(curGrp.toUpperCase());
    const lockedReason = ieLocked
      ? 'Intensive English'
      : otherClassLocked
        ? 'Taught by another class teacher'
        : otherGroupLocked
          ? `In group ${curGrp}`
          : '';
    const disabled = Boolean(lockedReason);

    return `
      <tr>
        <td><input type="checkbox" class="t-enrol-cb" data-sid="${esc(stu.StudentID)}" ${isMine ? 'checked' : ''} ${disabled ? 'disabled' : ''}></td>
        <td>${esc(stu.StudentID)}</td>
        <td>${esc(stu.Name)}</td>
        <td>${esc(stu.Class)}</td>
        <td>${lockedReason ? `<span class="badge badge-muted">${esc(lockedReason)}</span>` : (curGrp ? `<span class="badge badge-ok">${esc(curGrp)}</span>` : '-')}</td>
      </tr>
    `;
  }).join('');

  openModal({
    title: `Enrol Students: ${subjName} (Grade ${asgn.Grade} ${asgn.Class || asgn.Group})`,
    wide: true,
    bodyHtml: `
      <p class="muted">Students locked by Intensive English, another class teacher, or another group cannot be changed here.</p>
      <div class="table-wrap">
        <table class="data-table">
          <thead><tr><th>Enrol</th><th>ID</th><th>Name</th><th>Class</th><th>Status</th></tr></thead>
          <tbody>${rowsHtml}</tbody>
        </table>
      </div>
    `,
    onMount: (modalEl) => {
      modalEl.querySelectorAll('.t-enrol-cb').forEach((cb) => {
        cb.addEventListener('change', async () => {
          const sid = cb.dataset.sid;
          const nextGrp = cb.checked ? targetGroup : '';
          try {
            const updatedMap = await data.teacherUpdateStudentSubject(tCode, state.teacher.Passcode, sid, subjName, nextGrp);
            const stu = state.students.find((s) => s.StudentID === sid);
            if (stu) stu.EnrolledSubjects = updatedMap;
            toast(cb.checked ? `Enrolled ${sid}.` : `Removed ${sid}.`, 'ok');
          } catch (err) {
            cb.checked = !cb.checked;
          }
        });
      });
    }
  });
}

// ============================================================================
// 5. DASHBOARD (Admin)
// ============================================================================
function renderDashboard(container) {
  if (!state.isAdmin) {
    container.innerHTML = '<div class="card">Sign in as admin to view the Dashboard.</div>';
    return;
  }

  const workload = computeTeacherWorkload(state.staff, state.students, state.teaching_assignments, state.subjects);
  const flaggedStudents = state.students.filter((s) => evaluateStudentCurriculum(s).isFlagged);

  container.innerHTML = `
    <div class="grid grid-4" style="margin-bottom:14px;">
      <div class="card" style="margin:0;"><div class="muted">Students</div><div class="tile-stat">${state.students.length}</div></div>
      <div class="card" style="margin:0;"><div class="muted">Staff</div><div class="tile-stat">${state.staff.length}</div></div>
      <div class="card" style="margin:0;"><div class="muted">Active Assignments</div><div class="tile-stat">${state.teaching_assignments.filter((a) => !a.removed).length}</div></div>
      <div class="card" style="margin:0;"><div class="muted">Validation Alerts</div><div class="tile-stat" style="color:${flaggedStudents.length ? 'var(--warn)' : 'var(--ok)'};">${flaggedStudents.length}</div></div>
    </div>

    <div class="card">
      <div class="card-header">
        <h2 class="card-title">Data Tools & Backup</h2>
      </div>
      <div class="toolbar" style="margin-bottom:0;">
        <label class="btn btn-primary" style="cursor:pointer;">
          Import CSV / Excel (.xlsx)
          <input id="dash-import-file" type="file" accept=".xlsx,.csv" class="hidden">
        </label>
        <button type="button" id="dash-seed-btn" class="btn btn-outline">Seed Sample Data</button>
        <button type="button" id="dash-backup-btn" class="btn">Download Backup (JSON)</button>
        <button type="button" id="dash-clear-btn" class="btn btn-danger">Clear Academic Data</button>
      </div>
      <p id="dash-progress" class="muted" style="margin:8px 0 0;"></p>
    </div>

    <div class="grid grid-2">
      <div class="card">
        <h3 class="card-title" style="margin-bottom:8px;">Live Teacher Workload</h3>
        <div class="table-wrap" style="max-height:380px;">
          <table class="data-table">
            <thead><tr><th>Teacher</th><th>Name</th><th>Units</th><th>Unique Students</th></tr></thead>
            <tbody>
              ${workload.map((w) => `<tr><td><strong>${esc(w.TeacherCode)}</strong></td><td>${esc(w.Name)}</td><td>${w.units}</td><td>${w.uniqueStudents}</td></tr>`).join('')}
            </tbody>
          </table>
        </div>
      </div>

      <div class="card">
        <h3 class="card-title" style="margin-bottom:8px;">Validation Alerts (${flaggedStudents.length})</h3>
        <div class="table-wrap" style="max-height:380px;">
          <table class="data-table">
            <thead><tr><th>Student</th><th>Class</th><th>Missing Requirement</th></tr></thead>
            <tbody>
              ${flaggedStudents.slice(0, 60).map((s) => {
                const ev = evaluateStudentCurriculum(s);
                return `<tr class="dash-stu-open" data-sid="${esc(s.StudentID)}" style="cursor:pointer;"><td>${esc(s.Name)} (${esc(s.StudentID)})</td><td>${esc(s.Class)}</td><td class="muted">${esc(ev.missingRequired[0] || '')}</td></tr>`;
              }).join('') || '<tr><td colspan="3" class="muted">No validation alerts.</td></tr>'}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  `;

  const progEl = container.querySelector('#dash-progress');

  container.querySelector('#dash-import-file').addEventListener('change', async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    try {
      progEl.textContent = 'Reading file...';
      const res = await importWorkbookOrCsvFile(file, state.subjects);
      for (const tbl of ['staff', 'classes', 'subjects', 'students', 'teaching_assignments']) {
        if (res.data[tbl] && res.data[tbl].length > 0) {
          progEl.textContent = `Uploading ${tbl} (${res.data[tbl].length} rows)...`;
          await data.upsert(tbl, res.data[tbl], (done, total) => {
            progEl.textContent = `Uploading ${tbl}: ${done}/${total}`;
          });
          await refreshTable(tbl);
        }
      }
      await recordActivity('other', `Imported file ${file.name}`);
      progEl.textContent = `Import finished: ${JSON.stringify(res.counts)}`;
      toast('Import complete.', 'ok');
      renderDashboard(container);
    } catch (err) {
      progEl.textContent = '';
      toast(err.message || 'Import failed.', 'error');
    }
  });

  container.querySelector('#dash-seed-btn').addEventListener('click', async () => {
    if (!window.confirm('Load all sample data into the database? Existing matching IDs will be updated.')) return;
    await data.seedSampleData((msg) => { progEl.textContent = msg; });
    state.loadedTables.clear();
    await ensureTables(TABLES_BY_TAB.Dashboard);
    progEl.textContent = 'Sample data seeded.';
    toast('Sample data seeded.', 'ok');
    renderDashboard(container);
  });

  container.querySelector('#dash-backup-btn').addEventListener('click', async () => {
    const tables = ['staff', 'classes', 'subjects', 'students', 'teaching_assignments', 'venues', 'timetable', 'exam_timetable', 'calendar_events', 'settings'];
    await ensureTables(tables);
    const backup = {
      exportedAt: new Date().toISOString(),
      staff: state.staff,
      classes: state.classes,
      subjects: state.subjects,
      students: state.students,
      teaching_assignments: state.teaching_assignments,
      venues: state.venues,
      timetable: state.timetable,
      exam_timetable: state.exam_timetable,
      calendar_events: state.calendar_events,
      settings: state.settings
    };
    downloadText(JSON.stringify(backup, null, 2), `iism-backup-${new Date().toISOString().slice(0, 10)}.json`, 'application/json');
  });

  container.querySelector('#dash-clear-btn').addEventListener('click', async () => {
    if (!window.confirm('Clear all academic tables (students, staff, classes, subjects, timetable, exams, calendar)? Activity log is preserved.')) return;
    await data.clearAllTables((msg) => { progEl.textContent = msg; });
    state.loadedTables.clear();
    await ensureTables(TABLES_BY_TAB.Dashboard);
    progEl.textContent = 'Academic tables cleared.';
    toast('Data cleared.', 'ok');
    renderDashboard(container);
  });

  container.querySelectorAll('.dash-stu-open').forEach((tr) => {
    tr.addEventListener('click', () => {
      const s = state.students.find((x) => x.StudentID === tr.dataset.sid);
      if (s) openStudentModal(s);
    });
  });
}

// ============================================================================
// 6. CLASSES (Admin)
// ============================================================================
function renderClasses(container) {
  if (!state.isAdmin) {
    container.innerHTML = '<div class="card">Sign in as admin to manage Classes.</div>';
    return;
  }

  const teachingStaff = getSortedTeachingStaff();
  const sortedClasses = [...state.classes].sort((a, b) => a.Grade - b.Grade || a.ClassID.localeCompare(b.ClassID));

  container.innerHTML = `
    <div class="card">
      <div class="card-header">
        <h2 class="card-title">Bulk Class & Stream Assignment</h2>
      </div>
      <div class="toolbar" style="margin-bottom:0;">
        <select id="cls-bulk-id">
          ${sortedClasses.map((c) => `<option value="${esc(c.ClassID)}">${esc(c.ClassID)} (Grade ${c.Grade})</option>`).join('')}
        </select>
        <select id="cls-bulk-stream">
          <option value="Lower">Lower (Grades 7-9)</option>
          <option value="Science">Science (Grades 10-11)</option>
          <option value="Humanities">Humanities (Grades 10-11)</option>
        </select>
        <button type="button" id="cls-bulk-apply" class="btn btn-primary">Assign stream & core subjects (01)</button>
      </div>
    </div>

    <div class="card">
      <h3 class="card-title" style="margin-bottom:10px;">Classes & Room Capacities</h3>
      <div class="table-wrap">
        <table class="data-table">
          <thead><tr><th>ClassID</th><th>Class Name</th><th>Grade</th><th>Stream</th><th>Homeroom Teacher</th><th>Enrolled</th><th>Room Capacity</th><th>Actions</th></tr></thead>
          <tbody>
            ${sortedClasses.map((c) => {
              const count = state.students.filter((s) => normalizeClassId(s.Class) === c.ClassID).length;
              const effectiveCap = c.Capacity != null ? c.Capacity : count;
              return `
                <tr data-cid="${esc(c.ClassID)}">
                  <td><strong>${esc(c.ClassID)}</strong></td>
                  <td><input class="input cls-name" value="${esc(c.ClassName || '')}" placeholder="e.g. Ibnu Nafis" style="width:140px;"></td>
                  <td>${c.Grade}</td>
                  <td>
                    <select class="cls-stream">
                      <option value="" ${!c.Stream ? 'selected' : ''}>Unset</option>
                      <option value="Lower" ${c.Stream === 'Lower' ? 'selected' : ''}>Lower</option>
                      <option value="Science" ${c.Stream === 'Science' ? 'selected' : ''}>Science</option>
                      <option value="Humanities" ${c.Stream === 'Humanities' ? 'selected' : ''}>Humanities</option>
                    </select>
                  </td>
                  <td>
                    <select class="cls-hr">
                      <option value="">-</option>
                      ${teachingStaff.map((t) => `<option value="${esc(t.TeacherCode)}" ${c.HomeroomTeacherCode === t.TeacherCode ? 'selected' : ''}>${esc(t.TeacherCode)}</option>`).join('')}
                    </select>
                  </td>
                  <td>${count}</td>
                  <td><input class="input cls-cap" type="number" min="1" max="500" value="${effectiveCap}" style="width:76px;"></td>
                  <td>
                    <div class="pill-row">
                      <button type="button" class="btn btn-sm btn-primary cls-save">Save</button>
                      <button type="button" class="btn btn-sm cls-reset-cap">Reset cap</button>
                    </div>
                  </td>
                </tr>
              `;
            }).join('')}
          </tbody>
        </table>
      </div>
    </div>
  `;

  container.querySelector('#cls-bulk-apply').addEventListener('click', async () => {
    const cid = container.querySelector('#cls-bulk-id').value;
    const stream = container.querySelector('#cls-bulk-stream').value;
    const clsObj = state.classes.find((c) => c.ClassID === cid);
    if (!clsObj) return;
    clsObj.Stream = normalizeStream(stream, clsObj.Grade);
    await data.upsert('classes', [clsObj]);

    const targets = state.students.filter((s) => normalizeClassId(s.Class) === cid);
    for (const stu of targets) {
      stu.Stream = clsObj.Stream;
      stu.EnrolledSubjects = autoAssignStreamCore(stu, clsObj.Stream, '01');
    }
    await data.upsert('students', targets);
    await recordActivity('enrolments', `Assigned ${clsObj.Stream} stream & core subjects to ${cid} (${targets.length} students)`);
    toast(`Updated ${targets.length} students in ${cid}.`, 'ok');
    renderClasses(container);
  });

  container.querySelectorAll('tr[data-cid]').forEach((tr) => {
    const cid = tr.dataset.cid;
    const clsObj = state.classes.find((c) => c.ClassID === cid);
    tr.querySelector('.cls-save').addEventListener('click', async () => {
      clsObj.ClassName = tr.querySelector('.cls-name').value.trim();
      clsObj.Stream = tr.querySelector('.cls-stream').value;
      clsObj.HomeroomTeacherCode = tr.querySelector('.cls-hr').value;
      const capVal = tr.querySelector('.cls-cap').value;
      clsObj.Capacity = capVal ? Number(capVal) : null;
      await data.upsert('classes', [clsObj]);
      await recordActivity('other', `Updated class ${cid}`);
      toast(`Saved ${cid}.`, 'ok');
    });
    tr.querySelector('.cls-reset-cap').addEventListener('click', async () => {
      clsObj.Capacity = null;
      await data.upsert('classes', [clsObj]);
      renderClasses(container);
    });
  });
}

// ============================================================================
// 7. SUBJECTS (Admin)
// ============================================================================
function renderSubjects(container) {
  if (!state.isAdmin) {
    container.innerHTML = '<div class="card">Sign in as admin to manage Subjects.</div>';
    return;
  }

  const grade = Number(state.ui.subjGrade || 10);
  const offered = state.subjects.filter((s) => isSubjectOfferedTo(s, grade)).sort((a, b) => a.Name.localeCompare(b.Name));
  const hasPe = state.subjects.some((s) => s.SubjectID === 'PE' || s.Name === 'Physical Education');
  const teachingStaff = getSortedTeachingStaff();
  const gradeClasses = state.classes.filter((c) => Number(c.Grade) === grade).sort((a, b) => a.ClassID.localeCompare(b.ClassID));
  const activeGradeAsgns = state.teaching_assignments.filter((a) => !a.removed && Number(a.Grade) === grade);

  container.innerHTML = `
    ${!hasPe ? `
      <div class="card" style="background:var(--warn-bg);border-color:#fde68a;">
        <div class="toolbar" style="margin:0;justify-content:space-between;">
          <span>Physical Education (PE) is not in the subjects table yet.</span>
          <button type="button" id="add-pe-banner" class="btn btn-primary btn-sm">Add Physical Education (PE)</button>
        </div>
      </div>
    ` : ''}

    <div class="card">
      <div class="card-header">
        <h2 class="card-title">Subjects & Teacher Assignments</h2>
        <div class="toolbar" style="margin:0;">
          <label>Grade:</label>
          <select id="subj-grade-sel">
            ${[7, 8, 9, 10, 11].map((g) => `<option value="${g}" ${g === grade ? 'selected' : ''}>Grade ${g}</option>`).join('')}
          </select>
          <button type="button" id="subj-manage-btn" class="btn btn-outline">Manage subject list</button>
        </div>
      </div>

      <div class="grid grid-2">
        <div class="card" style="margin:0;background:var(--surface-alt);">
          <h3 class="card-title" style="margin-bottom:8px;">Assign Teacher (Grade ${grade})</h3>
          <div class="field" style="margin-bottom:8px;">
            <label>Subject (offered to Grade ${grade})</label>
            <select id="asgn-subj">
              ${offered.map((s) => `<option value="${esc(s.SubjectID)}">${esc(s.Name)} (${esc(s.SubjectID)})</option>`).join('')}
            </select>
          </div>
          <div class="field" style="margin-bottom:8px;">
            <label>Teacher (teaching roles A-Z)</label>
            <select id="asgn-teacher">
              ${teachingStaff.map((t) => `<option value="${esc(t.TeacherCode)}">${esc(t.TeacherCode)} - ${esc(t.Name)}</option>`).join('')}
            </select>
          </div>
          <div class="field" style="margin-bottom:8px;">
            <label>Mode</label>
            <select id="asgn-mode">
              <option value="class">Whole class (default)</option>
              <option value="group">No class: grade group</option>
              <option value="whole">Whole grade (ALL)</option>
            </select>
          </div>
          <div id="asgn-mode-fields" style="margin-bottom:8px;"></div>
          <div class="field" style="margin-bottom:10px;">
            <label>Venue (optional)</label>
            <input id="asgn-venue" class="input" placeholder="Defaults to class room">
          </div>
          <button type="button" id="asgn-save-btn" class="btn btn-primary">Save assignment</button>
        </div>

        <div>
          <h3 class="card-title" style="margin-bottom:8px;">Grade ${grade} Assignments (${activeGradeAsgns.length})</h3>
          <div class="table-wrap" style="max-height:420px;">
            <table class="data-table">
              <thead><tr><th>Subject</th><th>Teacher</th><th>Scope</th><th>Venue</th><th></th></tr></thead>
              <tbody>
                ${activeGradeAsgns.map((a) => `
                  <tr>
                    <td>${esc(a.SubjectID)}</td>
                    <td><strong>${esc(a.TeacherCode)}</strong></td>
                    <td>${esc(a.Class || (a.Group === 'ALL' ? 'Whole grade' : `Group ${a.Group}`))}</td>
                    <td>${esc(a.Venue || '-')}</td>
                    <td><button type="button" class="btn btn-sm btn-danger del-asgn" data-aid="${esc(a.AssignmentID)}">Delete</button></td>
                  </tr>
                `).join('') || '<tr><td colspan="5" class="muted">No assignments for Grade ' + grade + '.</td></tr>'}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  `;

  const peBtn = container.querySelector('#add-pe-banner');
  if (peBtn) {
    peBtn.addEventListener('click', async () => {
      await data.upsert('subjects', [{
        SubjectID: 'PE',
        Name: 'Physical Education',
        Groups: {},
        ExamPapers: {},
        OfferedGrades: [7, 8, 9, 10, 11],
        OfferedClasses: [],
        WholeGrade: true
      }]);
      await refreshTable('subjects');
      toast('Added Physical Education.', 'ok');
      renderSubjects(container);
    });
  }

  container.querySelector('#subj-grade-sel').addEventListener('change', (e) => {
    state.ui.subjGrade = Number(e.target.value);
    renderSubjects(container);
  });

  const modeSel = container.querySelector('#asgn-mode');
  const modeWrap = container.querySelector('#asgn-mode-fields');
  const drawModeFields = () => {
    if (modeSel.value === 'class') {
      modeWrap.innerHTML = `
        <div class="field">
          <label>Tick classes of Grade ${grade}</label>
          <div class="pill-row">
            ${gradeClasses.map((c) => `<label><input type="checkbox" class="asgn-cls-cb" value="${esc(c.ClassID)}" checked> ${esc(c.ClassID)}</label>`).join('')}
          </div>
        </div>
        <label style="display:flex;align-items:center;gap:6px;margin-top:6px;font-size:0.84rem;">
          <input type="checkbox" id="asgn-enrol-stu"> Enrol every student of ticked classes (group 01)
        </label>
      `;
    } else if (modeSel.value === 'group') {
      modeWrap.innerHTML = `<div class="field"><label>Group code (required)</label><input id="asgn-grp" class="input" placeholder="e.g. 01 or Q1"></div>`;
    } else {
      modeWrap.innerHTML = `<p class="muted">Assigns teacher to ALL of Grade ${grade}.</p>`;
    }
  };
  modeSel.addEventListener('change', drawModeFields);
  drawModeFields();

  container.querySelector('#asgn-save-btn').addEventListener('click', async () => {
    const subjId = container.querySelector('#asgn-subj').value;
    const tCode = container.querySelector('#asgn-teacher').value;
    const mode = modeSel.value;
    const venue = container.querySelector('#asgn-venue').value.trim();

    if (mode === 'class') {
      const ticked = Array.from(container.querySelectorAll('.asgn-cls-cb:checked')).map((el) => el.value);
      if (ticked.length === 0) { toast('Tick at least one class.', 'error'); return; }
      const newRows = ticked.map((cid) => ({
        AssignmentID: `${tCode}|${subjId}|${grade}|${cid}|`,
        TeacherCode: tCode,
        SubjectID: subjId,
        Grade: grade,
        Class: cid,
        Group: '',
        Venue: venue || cid,
        Notes: '',
        removed: false
      }));
      await data.upsert('teaching_assignments', newRows);

      if (container.querySelector('#asgn-enrol-stu')?.checked) {
        const subjObj = state.subjects.find((s) => s.SubjectID === subjId);
        const subjName = subjObj ? subjObj.Name : '';
        if (subjName) {
          const affected = state.students.filter((s) => Number(s.Grade) === grade && ticked.includes(s.Class));
          for (const s of affected) {
            s.EnrolledSubjects = { ...(s.EnrolledSubjects || {}), [subjName]: '01' };
          }
          await data.upsert('students', affected);
        }
      }
    } else if (mode === 'group') {
      const grp = container.querySelector('#asgn-grp').value.trim();
      if (!grp) { toast('Group code is required.', 'error'); return; }
      const wholeClassCovered = gradeClasses.length > 0 && gradeClasses.every((c) =>
        activeGradeAsgns.some((a) => a.SubjectID === subjId && a.Class === c.ClassID)
      );
      if (wholeClassCovered) {
        toast('Every class in this grade already has a whole-class teacher for this subject.', 'error');
        return;
      }
      await data.upsert('teaching_assignments', [{
        AssignmentID: `${tCode}|${subjId}|${grade}||${grp}`,
        TeacherCode: tCode,
        SubjectID: subjId,
        Grade: grade,
        Class: '',
        Group: grp,
        Venue: venue,
        Notes: '',
        removed: false
      }]);
    } else {
      await data.upsert('teaching_assignments', [{
        AssignmentID: `${tCode}|${subjId}|${grade}||ALL`,
        TeacherCode: tCode,
        SubjectID: subjId,
        Grade: grade,
        Class: '',
        Group: 'ALL',
        Venue: venue,
        Notes: '',
        removed: false
      }]);
    }

    await refreshTable('teaching_assignments');
    await recordActivity('subjects', `Assigned ${tCode} to ${subjId} Grade ${grade}`);
    toast('Assignment saved.', 'ok');
    renderSubjects(container);
  });

  container.querySelectorAll('.del-asgn').forEach((btn) => {
    btn.addEventListener('click', async () => {
      await data.remove('teaching_assignments', btn.dataset.aid);
      await refreshTable('teaching_assignments');
      await recordActivity('subjects', `Deleted assignment ${btn.dataset.aid}`);
      renderSubjects(container);
    });
  });

  container.querySelector('#subj-manage-btn').addEventListener('click', () => openManageSubjectsModal(container));
}

function openManageSubjectsModal(parentContainer) {
  const sorted = [...state.subjects].sort((a, b) => a.Name.localeCompare(b.Name));
  const allClassIds = [...state.classes].sort((a, b) => a.Grade - b.Grade || a.ClassID.localeCompare(b.ClassID)).map((c) => c.ClassID);

  openModal({
    title: 'Manage Subject List',
    wide: true,
    bodyHtml: `
      <div class="card" style="background:var(--surface-alt);">
        <h4 style="margin:0 0 8px;">Add or Update Subject</h4>
        <div class="grid grid-3">
          <div class="field"><label>SubjectID</label><input id="ms-id" class="input" placeholder="e.g. PHY"></div>
          <div class="field"><label>Subject Name</label><input id="ms-name" class="input" placeholder="e.g. Physics"></div>
          <div class="field"><label>Whole grade</label><label style="margin-top:8px;"><input id="ms-wg" type="checkbox"> Whole grade subject</label></div>
        </div>
        <div class="field" style="margin-top:8px;">
          <label>Offered Grades</label>
          <div class="pill-row">
            ${[7, 8, 9, 10, 11].map((g) => `<label><input type="checkbox" class="ms-gr" value="${g}" checked> Grade ${g}</label>`).join('')}
          </div>
        </div>
        <div class="field" style="margin-top:8px;">
          <label>Offered Classes (leave all unticked for all classes of ticked grades)</label>
          <div class="pill-row">
            ${allClassIds.map((c) => `<label><input type="checkbox" class="ms-cl" value="${esc(c)}"> ${esc(c)}</label>`).join('')}
          </div>
        </div>
        <button type="button" id="ms-save" class="btn btn-primary btn-sm" style="margin-top:10px;">Save subject</button>
      </div>

      <div class="table-wrap">
        <table class="data-table">
          <thead><tr><th>ID</th><th>Name</th><th>Grades</th><th>Classes</th><th></th></tr></thead>
          <tbody>
            ${sorted.map((s) => `
              <tr>
                <td><strong>${esc(s.SubjectID)}</strong></td>
                <td>${esc(s.Name)}</td>
                <td>${(s.OfferedGrades || []).join(', ')}</td>
                <td>${(s.OfferedClasses || []).join(', ') || 'All in grade'}</td>
                <td>
                  <div class="pill-row">
                    <button type="button" class="btn btn-sm ms-edit" data-id="${esc(s.SubjectID)}">Edit</button>
                    <button type="button" class="btn btn-sm btn-danger ms-del" data-id="${esc(s.SubjectID)}">Delete</button>
                  </div>
                </td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      </div>
    `,
    onMount: (modalEl, close) => {
      modalEl.querySelector('#ms-save').addEventListener('click', async () => {
        const sid = modalEl.querySelector('#ms-id').value.trim().toUpperCase();
        const name = modalEl.querySelector('#ms-name').value.trim();
        if (!sid || !name) { toast('SubjectID and Name are required.', 'error'); return; }
        const prev = state.subjects.find((s) => s.SubjectID === sid);
        const grades = Array.from(modalEl.querySelectorAll('.ms-gr:checked')).map((el) => Number(el.value));
        const classes = Array.from(modalEl.querySelectorAll('.ms-cl:checked')).map((el) => el.value);
        await data.upsert('subjects', [{
          SubjectID: sid,
          Name: name,
          Groups: prev ? prev.Groups || {} : {},
          ExamPapers: prev ? prev.ExamPapers || {} : {},
          OfferedGrades: grades,
          OfferedClasses: classes,
          WholeGrade: modalEl.querySelector('#ms-wg').checked
        }]);
        await refreshTable('subjects');
        close();
        renderSubjects(parentContainer);
      });

      modalEl.querySelectorAll('.ms-edit').forEach((b) => {
        b.addEventListener('click', () => {
          const s = state.subjects.find((x) => x.SubjectID === b.dataset.id);
          if (!s) return;
          modalEl.querySelector('#ms-id').value = s.SubjectID;
          modalEl.querySelector('#ms-name').value = s.Name;
          modalEl.querySelector('#ms-wg').checked = Boolean(s.WholeGrade);
          modalEl.querySelectorAll('.ms-gr').forEach((cb) => { cb.checked = (s.OfferedGrades || []).includes(Number(cb.value)); });
          modalEl.querySelectorAll('.ms-cl').forEach((cb) => { cb.checked = (s.OfferedClasses || []).includes(cb.value); });
        });
      });

      modalEl.querySelectorAll('.ms-del').forEach((b) => {
        b.addEventListener('click', async () => {
          if (!window.confirm(`Delete subject ${b.dataset.id}?`)) return;
          await data.remove('subjects', b.dataset.id);
          await refreshTable('subjects');
          close();
          renderSubjects(parentContainer);
        });
      });
    }
  });
}

// ============================================================================
// 8. TIMETABLE & PRINT LAYOUT (Admin + Teacher My Timetable)
// ============================================================================
function getTeacherTimetableSlots(tCode) {
  return state.timetable.filter((s) => s.TeacherCode === tCode);
}

function buildTeacherTimetablePrintHtml(tCode) {
  const b = getBranding();
  const logoSrc = b.logoDataUrl || 'icons/icon-192.png';
  const rawName = b.schoolName || 'INTERNATIONAL ISLAMIC SCHOOL MALAYSIA (SECONDARY)';
  const m = rawName.match(/^(.*?)(\s*\([^)]+\))$/);
  const line1 = m ? m[1].trim() : rawName;
  const line2 = m ? m[2].trim() : '';
  const slots = getTeacherTimetableSlots(tCode);
  const slotMap = new Map(slots.map((s) => [`${s.Day}|${s.Period}`, s]));
  const genDate = new Date().toLocaleDateString('en-GB');

  const headerCells = TIMETABLE_PERIODS.map((p) => `
    <th>
      <span class="p-num">${p.period}</span>
      <span>${esc(p.time)}</span>
    </th>
  `).join('');

  const rowsHtml = TIMETABLE_DAYS.map((d) => {
    let dayLessons = 0;
    const cells = TIMETABLE_PERIODS.map((p) => {
      const slot = slotMap.get(`${d.code}|${p.period}`);
      const entries = slot ? (slot.Entries || []) : [];
      if (entries.length > 0) dayLessons += 1;
      const bg = entries[0]?.color ? `background:${esc(entries[0].color)};` : '';
      const friTime = d.code === 'Fr' && p.friTime ? p.friTime : '';

      const inner = entries.length > 0
        ? entries.map((en) => `
            <div class="tt-cell-inner">
              <div class="tt-cell-venue">${esc(en.venue || '')}</div>
              <div class="tt-cell-target">${esc(en.target || '')}</div>
              <div class="tt-cell-bottom">
                <span>${esc(en.label || en.subjectId || '')}</span>
                <span>${esc(friTime)}</span>
              </div>
            </div>
          `).join('')
        : (friTime ? `<div class="tt-cell-inner"><div></div><div></div><div class="tt-cell-bottom"><span></span><span>${esc(friTime)}</span></div></div>` : '');

      return `<td style="${bg}">${inner}</td>`;
    }).join('');

    return `
      <tr>
        <td class="day-col">${esc(d.code)}</td>
        ${cells}
        <td class="sum-col">${dayLessons}</td>
      </tr>
    `;
  }).join('');

  return `
    <div class="tt-print-page print-landscape-doc">
      <div class="tt-print-header">
        <div>
          <img class="tt-print-logo" src="${esc(logoSrc)}" alt="Logo">
          <div class="tt-print-subline">${esc(b.subLine || 'IIUM SCHOOLS SDN BHD, KL, WILAYAH PERSEKUTUAN')}</div>
        </div>
        <div class="tt-print-school">
          <div>${esc(line1)}</div>
          ${line2 ? `<div>${esc(line2)}</div>` : ''}
        </div>
        <div class="tt-print-teacher">${esc(tCode)}</div>
      </div>

      <table class="tt-print-table">
        <colgroup>
          <col style="width:7%;">
          ${TIMETABLE_PERIODS.map(() => '<col style="width:8.5%;">').join('')}
          <col style="width:8%;">
        </colgroup>
        <thead>
          <tr>
            <th></th>
            ${headerCells}
            <th>Sum of<br>lessons</th>
          </tr>
        </thead>
        <tbody>${rowsHtml}</tbody>
      </table>

      <div class="tt-print-footer">
        <span>Timetable generated: ${esc(genDate)}</span>
        <span>International Islamic School Malaysia</span>
      </div>
    </div>
  `;
}

function renderTimetable(container, teacherOnly = false) {
  const teachingStaff = getSortedTeachingStaff();
  if (teacherOnly && state.teacher) {
    state.ui.ttTeacher = state.teacher.TeacherCode;
  } else if (!state.ui.ttTeacher && teachingStaff.length > 0) {
    state.ui.ttTeacher = teachingStaff[0].TeacherCode;
  }

  const tCode = state.ui.ttTeacher;
  const canEdit = state.isAdmin || (state.teacher && state.teacher.TeacherCode === tCode);
  const slots = getTeacherTimetableSlots(tCode);
  const slotMap = new Map(slots.map((s) => [`${s.Day}|${s.Period}`, s]));
  const teacherAsgns = state.teaching_assignments.filter((a) => !a.removed && a.TeacherCode === tCode);
  const venueConflicts = findVenueConflicts(state.timetable);

  // Build assigned subjects placement counts
  const placedCounts = new Map();
  for (const s of slots) {
    for (const en of s.Entries || []) {
      const k = `${en.subjectId}|${en.target}`;
      placedCounts.set(k, (placedCounts.get(k) || 0) + 1);
    }
  }

  const freeSlots = state.ui.ttCompare.length > 0 ? findCommonFreePeriods(state.ui.ttCompare, state.timetable) : [];

  container.innerHTML = `
    <div class="card">
      <div class="card-header">
        <h2 class="card-title">${teacherOnly ? 'My Timetable' : 'Timetable'} (${esc(tCode)})</h2>
        <div class="toolbar" style="margin:0;">
          ${!teacherOnly ? `
            <select id="tt-teacher-sel">
              ${teachingStaff.map((t) => `<option value="${esc(t.TeacherCode)}" ${t.TeacherCode === tCode ? 'selected' : ''}>${esc(t.TeacherCode)} - ${esc(t.Name)}</option>`).join('')}
            </select>
            <button type="button" id="tt-bulk-print" class="btn btn-outline">Bulk print</button>
          ` : ''}
          <button type="button" id="tt-print-one" class="btn btn-primary">Print A4 Landscape</button>
        </div>
      </div>

      ${venueConflicts.length > 0 ? `
        <div class="card" style="background:var(--warn-bg);border-color:#fde68a;padding:8px 12px;">
          <strong>Venue overlaps detected:</strong> ${esc(venueConflicts.slice(0, 3).map((c) => `${c.Day} P${c.Period} ${c.Venue} (${c.Teachers.join(' & ')})`).join('; '))}
        </div>
      ` : ''}

      <div class="table-wrap">
        <table class="tt-grid">
          <thead>
            <tr>
              <th style="width:60px;">Day</th>
              ${TIMETABLE_PERIODS.map((p) => `<th>P${p.period}<br><span style="font-weight:400;font-size:0.7rem;">${esc(p.time)}</span></th>`).join('')}
              <th style="width:56px;">Sum</th>
            </tr>
          </thead>
          <tbody>
            ${TIMETABLE_DAYS.map((d) => {
              let sum = 0;
              const cells = TIMETABLE_PERIODS.map((p) => {
                const isBreak = (d.code !== 'Fr' && p.isBreakMonThu) || (d.code === 'Fr' && p.isBreakFri);
                const slot = slotMap.get(`${d.code}|${p.period}`);
                const entries = slot ? (slot.Entries || []) : [];
                if (entries.length > 0) sum += 1;
                const bg = entries[0]?.color || '';
                if (isBreak && entries.length === 0) {
                  return `<td class="tt-break">${canEdit ? `<button type="button" class="tt-slot-btn" data-day="${d.code}" data-period="${p.period}">Break</button>` : 'Break'}</td>`;
                }
                const txt = entries.map((en) => `<strong>${esc(en.label || en.subjectId)}</strong><br>${esc(en.target)}<br><span class="muted">${esc(en.venue || '')}</span>`).join('<hr style="margin:2px 0;">');
                const friTag = d.code === 'Fr' && p.friTime ? `<span class="muted" style="font-size:0.65rem;">${esc(p.friTime)}</span>` : '';
                return `
                  <td style="${bg ? `background:${esc(bg)};` : ''}">
                    <button type="button" class="tt-slot-btn" data-day="${d.code}" data-period="${p.period}" ${canEdit ? '' : 'disabled'}>
                      <div>${txt || '<span class="muted">-</span>'}</div>
                      ${friTag}
                    </button>
                  </td>
                `;
              }).join('');
              return `<tr><td style="text-align:center;font-weight:700;">${d.code}</td>${cells}<td style="text-align:center;font-weight:700;">${sum}</td></tr>`;
            }).join('')}
          </tbody>
        </table>
      </div>
    </div>

    <div class="grid grid-2">
      <div class="card">
        <h3 class="card-title" style="margin-bottom:8px;">Assigned Subjects</h3>
        <div class="table-wrap">
          <table class="data-table">
            <thead><tr><th>Subject</th><th>Target</th><th>Periods placed</th><th>Status</th></tr></thead>
            <tbody>
              ${teacherAsgns.map((a) => {
                const target = a.Class || (a.Group === 'ALL' ? `G${a.Grade} ALL` : `G${a.Grade} ${a.Group}`);
                const exactCnt = slots.reduce((acc, s) => acc + (s.Entries || []).filter((e) => e.subjectId === a.SubjectID && (!a.Class || String(e.target).includes(a.Class))).length, 0);
                return `
                  <tr>
                    <td>${esc(a.SubjectID)}</td>
                    <td>${esc(target)}</td>
                    <td>${exactCnt}</td>
                    <td>${exactCnt > 0 ? '<span class="badge badge-ok">In timetable</span>' : '<span class="badge badge-warn">Not placed yet</span>'}</td>
                  </tr>
                `;
              }).join('') || '<tr><td colspan="4" class="muted">No active subject assignments for this teacher.</td></tr>'}
            </tbody>
          </table>
        </div>
      </div>

      <div class="card">
        <h3 class="card-title" style="margin-bottom:8px;">Compare Free Periods (up to 5 teachers)</h3>
        <div class="pill-row" style="margin-bottom:10px;max-height:110px;overflow-y:auto;">
          ${teachingStaff.map((t) => `
            <label style="font-size:0.8rem;">
              <input type="checkbox" class="tt-cmp-cb" value="${esc(t.TeacherCode)}" ${state.ui.ttCompare.includes(t.TeacherCode) ? 'checked' : ''}>
              ${esc(t.TeacherCode)}
            </label>
          `).join('')}
        </div>
        ${state.ui.ttCompare.length > 0 ? `
          <div class="pill-row">
            ${freeSlots.map((f) => `<span class="badge badge-accent">${f.Day} P${f.Period} (${f.Time})</span>`).join('') || '<span class="muted">No common free periods.</span>'}
          </div>
        ` : '<p class="muted">Select up to 5 teachers to find common free slots.</p>'}
      </div>
    </div>
  `;

  const sel = container.querySelector('#tt-teacher-sel');
  if (sel) sel.addEventListener('change', (e) => {
    state.ui.ttTeacher = e.target.value;
    renderTimetable(container, teacherOnly);
  });

  container.querySelector('#tt-print-one').addEventListener('click', () => {
    printHtml(buildTeacherTimetablePrintHtml(tCode), true);
  });

  const bulkBtn = container.querySelector('#tt-bulk-print');
  if (bulkBtn) {
    bulkBtn.addEventListener('click', () => {
      openModal({
        title: 'Bulk Print Timetables',
        bodyHtml: `
          <div class="pill-row">
            ${teachingStaff.map((t) => `<label><input type="checkbox" class="bp-cb" value="${esc(t.TeacherCode)}" ${state.timetable.some((s) => s.TeacherCode === t.TeacherCode) ? 'checked' : ''}> ${esc(t.TeacherCode)}</label>`).join('')}
          </div>
        `,
        footerButtons: [{
          label: 'Print selected',
          className: 'btn btn-primary',
          onClick: (close, modalEl) => {
            const codes = Array.from(modalEl.querySelectorAll('.bp-cb:checked')).map((el) => el.value);
            if (codes.length === 0) return;
            const html = codes.map((c, idx) => `<div class="${idx < codes.length - 1 ? 'page-break' : ''}">${buildTeacherTimetablePrintHtml(c)}</div>`).join('');
            close();
            printHtml(html, true);
          }
        }]
      });
    });
  }

  container.querySelectorAll('.tt-cmp-cb').forEach((cb) => {
    cb.addEventListener('change', () => {
      const checked = Array.from(container.querySelectorAll('.tt-cmp-cb:checked')).map((el) => el.value).slice(0, 5);
      state.ui.ttCompare = checked;
      renderTimetable(container, teacherOnly);
    });
  });

  if (canEdit) {
    container.querySelectorAll('.tt-slot-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const day = btn.dataset.day;
        const period = Number(btn.dataset.period);
        openTimetableSlotModal(tCode, day, period, teacherAsgns, slotMap.get(`${day}|${period}`), () => renderTimetable(container, teacherOnly));
      });
    });
  }
}

function openTimetableSlotModal(tCode, day, period, teacherAsgns, existingSlot, onDone) {
  const existingEntries = existingSlot ? (existingSlot.Entries || []) : [];
  const currentColor = existingEntries[0]?.color || '';
  const presets = ['', '#fef3c7', '#dcfce7', '#dbeafe', '#fae8ff', '#fee2e2'];

  const bodyHtml = `
    <p class="muted">Tick one or more assignments for ${esc(tCode)} on ${day} Period ${period}.</p>
    <div style="display:flex;flex-direction:column;gap:8px;margin-bottom:12px;">
      ${teacherAsgns.map((a, idx) => {
        const target = a.Class || (a.Group === 'ALL' ? `Grade ${a.Grade} ALL` : `G${a.Grade} ${a.Group}`);
        const match = existingEntries.find((e) => e.subjectId === a.SubjectID && e.target === target);
        return `
          <div style="display:flex;gap:8px;align-items:center;">
            <label style="flex:1;">
              <input type="checkbox" class="slot-asgn-cb" data-idx="${idx}" ${match ? 'checked' : ''}>
              <strong>${esc(a.SubjectID)}</strong> - ${esc(target)}
            </label>
            <input class="input slot-venue-inp" data-idx="${idx}" value="${esc(match ? match.venue : (a.Venue || a.Class || ''))}" placeholder="Venue" style="width:130px;">
          </div>
        `;
      }).join('') || '<p class="muted">No assignments yet. Add them in Subjects or My subjects first.</p>'}
    </div>
    <div class="field">
      <label>Slot colour</label>
      <div class="pill-row">
        ${presets.map((c) => `<button type="button" class="swatch slot-col-preset ${currentColor === c ? 'active' : ''}" data-col="${esc(c)}" style="background:${c || '#ffffff'};border:1px solid #cbd5e1;" title="${c || 'None'}"></button>`).join('')}
        <input id="slot-col-custom" type="color" value="${esc(currentColor || '#dbeafe')}">
      </div>
    </div>
    <p id="slot-venue-warn" class="muted" style="color:var(--warn);margin-top:8px;"></p>
  `;

  let chosenColor = currentColor;

  openModal({
    title: `Edit Slot: ${tCode} (${day} P${period})`,
    bodyHtml,
    footerButtons: [
      {
        label: 'Clear slot',
        className: 'btn btn-danger',
        onClick: async (close) => {
          if (state.isAdmin) {
            await data.upsert('timetable', [{ SlotID: `${tCode}|${day}|${period}`, TeacherCode: tCode, Day: day, Period: period, Entries: [] }]);
            await recordActivity('timetable', `Cleared timetable slot ${tCode} ${day} P${period}`);
          } else {
            await data.teacherUpsertTimetableSlot(tCode, state.teacher.Passcode, day, period, []);
          }
          await refreshTable('timetable');
          close();
          onDone();
        }
      },
      {
        label: 'Save slot',
        className: 'btn btn-primary',
        onClick: async (close, modalEl) => {
          const entries = [];
          modalEl.querySelectorAll('.slot-asgn-cb:checked').forEach((cb) => {
            const a = teacherAsgns[Number(cb.dataset.idx)];
            const venue = modalEl.querySelector(`.slot-venue-inp[data-idx="${cb.dataset.idx}"]`).value.trim();
            const target = a.Class || (a.Group === 'ALL' ? `Grade ${a.Grade} ALL` : `G${a.Grade} ${a.Group}`);
            entries.push({
              subjectId: a.SubjectID,
              label: a.SubjectID,
              target,
              venue,
              color: chosenColor
            });
          });
          if (state.isAdmin) {
            await data.upsert('timetable', [{ SlotID: `${tCode}|${day}|${period}`, TeacherCode: tCode, Day: day, Period: period, Entries: entries }]);
            await recordActivity('timetable', `Updated timetable slot ${tCode} ${day} P${period}`);
          } else {
            await data.teacherUpsertTimetableSlot(tCode, state.teacher.Passcode, day, period, entries);
          }
          await refreshTable('timetable');
          close();
          onDone();
        }
      }
    ],
    onMount: (modalEl) => {
      const checkWarn = () => {
        const venues = Array.from(modalEl.querySelectorAll('.slot-asgn-cb:checked')).map((cb) =>
          modalEl.querySelector(`.slot-venue-inp[data-idx="${cb.dataset.idx}"]`).value.trim().toUpperCase()
        ).filter(Boolean);
        const clashes = state.timetable
          .filter((s) => s.TeacherCode !== tCode && s.Day === day && Number(s.Period) === period)
          .filter((s) => (s.Entries || []).some((e) => venues.includes(String(e.venue || '').trim().toUpperCase())))
          .map((s) => s.TeacherCode);
        modalEl.querySelector('#slot-venue-warn').textContent = clashes.length > 0
          ? `Warning: ${clashes.join(', ')} also uses this venue in ${day} P${period}.`
          : '';
      };
      modalEl.querySelectorAll('.slot-asgn-cb, .slot-venue-inp').forEach((el) => el.addEventListener('change', checkWarn));
      checkWarn();

      modalEl.querySelectorAll('.slot-col-preset').forEach((btn) => {
        btn.addEventListener('click', () => {
          chosenColor = btn.dataset.col;
          modalEl.querySelectorAll('.slot-col-preset').forEach((x) => x.classList.remove('active'));
          btn.classList.add('active');
        });
      });
      modalEl.querySelector('#slot-col-custom').addEventListener('input', (e) => {
        chosenColor = e.target.value;
      });
    }
  });
}

// ============================================================================
// 9. EXAMS
// ============================================================================
function renderExams(container) {
  const isAdmin = state.isAdmin;
  const grade = Number(state.ui.examGrade || 10);
  const offered = state.subjects.filter((s) => isSubjectOfferedTo(s, grade)).sort((a, b) => a.Name.localeCompare(b.Name));
  if (!offered.some((s) => s.SubjectID === state.ui.examSubjectId)) {
    state.ui.examSubjectId = offered[0]?.SubjectID || '';
  }
  const subjObj = offered.find((s) => s.SubjectID === state.ui.examSubjectId);
  const noPaper = subjObj && SUBJECTS_NO_EXAM_PAPERS.has(subjObj.Name);
  const papers = noPaper ? [] : ((subjObj?.ExamPapers?.[String(grade)]) || ['Paper 1']);
  if (!papers.includes(state.ui.examPaper)) state.ui.examPaper = papers[0] || '';

  const gradeClasses = state.classes.filter((c) => Number(c.Grade) === grade).sort((a, b) => a.ClassID.localeCompare(b.ClassID));
  const allVenues = [
    ...state.venues.map((v) => ({ id: v.VenueID, cap: v.SeatingCapacity })),
    ...state.classes.map((c) => ({
      id: c.ClassID,
      cap: c.Capacity != null ? c.Capacity : state.students.filter((s) => s.Class === c.ClassID).length
    }))
  ];
  const allStaff = getAllStaffSorted();

  const sortedExams = [...state.exam_timetable].sort((a, b) => String(a.Date).localeCompare(String(b.Date)) || String(a.StartTime).localeCompare(String(b.StartTime)));

  container.innerHTML = `
    ${isAdmin ? `
      <div class="card">
        <div class="card-header">
          <h2 class="card-title">Schedule Exam</h2>
        </div>
        <div class="grid grid-4">
          <div class="field"><label>Grade</label>
            <select id="ex-grade">${[7, 8, 9, 10, 11].map((g) => `<option value="${g}" ${g === grade ? 'selected' : ''}>Grade ${g}</option>`).join('')}</select>
          </div>
          <div class="field"><label>Subject</label>
            <select id="ex-subj">${offered.map((s) => `<option value="${esc(s.SubjectID)}" ${s.SubjectID === state.ui.examSubjectId ? 'selected' : ''}>${esc(s.Name)}</option>`).join('')}</select>
          </div>
          <div class="field"><label>Paper</label>
            ${noPaper ? '<input class="input" value="No paper (single)" disabled>' : `
              <div style="display:flex;gap:4px;">
                <select id="ex-paper" style="flex:1;">${papers.map((p) => `<option value="${esc(p)}" ${p === state.ui.examPaper ? 'selected' : ''}>${esc(p)}</option>`).join('')}</select>
                <button type="button" id="ex-add-paper" class="btn btn-sm">+ Paper</button>
                <button type="button" id="ex-ren-paper" class="btn btn-sm">Rename</button>
              </div>
            `}
          </div>
          <div class="field"><label>Venue</label>
            <select id="ex-venue">${allVenues.map((v) => `<option value="${esc(v.id)}">${esc(v.id)} (${v.cap} seats)</option>`).join('')}</select>
          </div>
          <div class="field"><label>Date</label><input id="ex-date" type="date" class="input" value="2026-11-30"></div>
          <div class="field"><label>Start time</label><input id="ex-start" type="time" class="input" value="08:30"></div>
          <div class="field"><label>End time</label><input id="ex-end" type="time" class="input" value="10:00"></div>
          <div class="field"><label>Filter group (optional)</label><input id="ex-group" class="input" placeholder="All groups"></div>
        </div>
        <div class="field" style="margin-top:8px;">
          <label>Classes (all ticked by default)</label>
          <div class="pill-row">
            ${gradeClasses.map((c) => `<label><input type="checkbox" class="ex-cls-cb" value="${esc(c.ClassID)}" checked> ${esc(c.ClassID)}</label>`).join('')}
          </div>
        </div>
        <div class="field" style="margin-top:8px;">
          <label>Invigilators (all staff A-Z)</label>
          <div class="pill-row" style="max-height:90px;overflow-y:auto;">
            ${allStaff.map((t) => `<label style="font-size:0.8rem;"><input type="checkbox" class="ex-inv-cb" value="${esc(t.TeacherCode)}"> ${esc(t.TeacherCode)}</label>`).join('')}
          </div>
        </div>
        <div id="ex-live-check" style="margin-top:10px;"></div>
        <button type="button" id="ex-save-btn" class="btn btn-primary" style="margin-top:10px;">Save exam</button>
      </div>
    ` : ''}

    <div class="card">
      <div class="card-header">
        <h2 class="card-title">Scheduled Exams (${sortedExams.length})</h2>
      </div>
      <div class="grid grid-2">
        ${sortedExams.map((ex) => {
          const subj = state.subjects.find((s) => s.SubjectID === ex.SubjectID);
          const conf = detectExamConflicts(ex, state.exam_timetable, state.venues, state.classes, state.students);
          const cap = conf.venueCap || 1;
          const pct = Math.min(100, Math.round((conf.enrolledCount / cap) * 100));
          const over = conf.enrolledCount > cap;
          const invNames = (ex.InvigilatorTeacherCodes || []).map((c) => getTeacherFullName(c));
          return `
            <div class="item-card">
              <div style="display:flex;justify-content:space-between;align-items:center;">
                <strong>Grade ${ex.Grade} - ${esc(subj ? subj.Name : ex.SubjectID)} ${esc(ex.PaperName)}</strong>
                <span class="badge badge-muted">${esc(ex.Date)} ${esc(ex.StartTime)}-${esc(ex.EndTime)}</span>
              </div>
              <div class="muted">Venue: <strong>${esc(ex.VenueID)}</strong> | Enrolled: ${conf.enrolledCount} / ${conf.venueCap ?? '?'}</div>
              <div class="cap-bar-wrap"><div class="cap-bar-fill ${over ? 'over' : ''}" style="width:${pct}%;"></div></div>
              ${conf.warnings.length > 0 ? `<div class="muted" style="color:var(--warn);">${esc(conf.warnings.join(' '))}</div>` : ''}
              <div class="muted">Invigilators: ${esc(invNames.join(', ') || 'None')}</div>
              <div class="pill-row">
                <button type="button" class="btn btn-sm ex-view-list" data-exid="${esc(ex.ExamID)}">Name list</button>
                ${isAdmin ? `<button type="button" class="btn btn-sm btn-danger ex-del" data-exid="${esc(ex.ExamID)}">Delete</button>` : ''}
              </div>
            </div>
          `;
        }).join('') || '<p class="muted">No exams scheduled yet.</p>'}
      </div>
    </div>
  `;

  if (isAdmin) {
    const updatePreview = () => {
      const selClasses = Array.from(container.querySelectorAll('.ex-cls-cb:checked')).map((el) => el.value);
      const grp = container.querySelector('#ex-group').value.trim();
      const matched = matchStudentsForExam({
        grade,
        subjectName: subjObj ? subjObj.Name : '',
        selectedClasses: selClasses,
        selectedGroups: grp ? [grp] : [],
        students: state.students
      });
      const cand = {
        ExamID: `EX-${grade}-${state.ui.examSubjectId}-${(state.ui.examPaper || 'S').replace(/\s+/g, '')}`,
        SubjectID: state.ui.examSubjectId,
        PaperName: state.ui.examPaper,
        Grade: grade,
        Date: container.querySelector('#ex-date').value,
        StartTime: container.querySelector('#ex-start').value,
        EndTime: container.querySelector('#ex-end').value,
        VenueID: container.querySelector('#ex-venue').value,
        InvigilatorTeacherCodes: Array.from(container.querySelectorAll('.ex-inv-cb:checked')).map((el) => el.value),
        AssignedStudentIDs: matched
      };
      const conf = detectExamConflicts(cand, state.exam_timetable, state.venues, state.classes, state.students);
      const pct = conf.venueCap ? Math.min(100, Math.round((matched.length / conf.venueCap) * 100)) : 0;
      container.querySelector('#ex-live-check').innerHTML = `
        <div><strong>Matched students: ${matched.length}</strong> / ${conf.venueCap ?? '?'} seats in ${esc(cand.VenueID)}</div>
        <div class="cap-bar-wrap"><div class="cap-bar-fill ${conf.venueCap && matched.length > conf.venueCap ? 'over' : ''}" style="width:${pct}%;"></div></div>
        ${conf.warnings.length ? `<div class="muted" style="color:var(--warn);margin-top:4px;">${esc(conf.warnings.join(' '))}</div>` : ''}
      `;
      return cand;
    };

    container.querySelector('#ex-grade').addEventListener('change', (e) => {
      state.ui.examGrade = Number(e.target.value);
      renderExams(container);
    });
    container.querySelector('#ex-subj').addEventListener('change', (e) => {
      state.ui.examSubjectId = e.target.value;
      renderExams(container);
    });
    const paperSel = container.querySelector('#ex-paper');
    if (paperSel) paperSel.addEventListener('change', (e) => { state.ui.examPaper = e.target.value; });

    const addPaperBtn = container.querySelector('#ex-add-paper');
    if (addPaperBtn && subjObj) {
      addPaperBtn.addEventListener('click', async () => {
        const name = window.prompt('New paper name (for example Paper 3):');
        if (!name || !name.trim()) return;
        const map = { ...(subjObj.ExamPapers || {}) };
        const arr = [...(map[String(grade)] || papers)];
        if (!arr.includes(name.trim())) arr.push(name.trim());
        map[String(grade)] = arr;
        subjObj.ExamPapers = map;
        await data.upsert('subjects', [subjObj]);
        state.ui.examPaper = name.trim();
        renderExams(container);
      });
    }

    const renPaperBtn = container.querySelector('#ex-ren-paper');
    if (renPaperBtn && subjObj) {
      renPaperBtn.addEventListener('click', async () => {
        const oldName = state.ui.examPaper;
        const newName = window.prompt(`Rename "${oldName}" to:`, oldName);
        if (!newName || !newName.trim() || newName.trim() === oldName) return;
        const clean = newName.trim();
        const map = { ...(subjObj.ExamPapers || {}) };
        map[String(grade)] = (map[String(grade)] || papers).map((p) => (p === oldName ? clean : p));
        subjObj.ExamPapers = map;
        await data.upsert('subjects', [subjObj]);
        const affectedExams = state.exam_timetable.filter((ex) => ex.SubjectID === subjObj.SubjectID && Number(ex.Grade) === grade && ex.PaperName === oldName);
        for (const ex of affectedExams) ex.PaperName = clean;
        if (affectedExams.length > 0) await data.upsert('exam_timetable', affectedExams);
        state.ui.examPaper = clean;
        renderExams(container);
      });
    }

    container.querySelectorAll('#ex-venue, #ex-date, #ex-start, #ex-end, #ex-group, .ex-cls-cb, .ex-inv-cb').forEach((el) => {
      el.addEventListener('change', updatePreview);
    });
    updatePreview();

    container.querySelector('#ex-save-btn').addEventListener('click', async () => {
      const cand = updatePreview();
      await data.upsert('exam_timetable', [cand]);
      await refreshTable('exam_timetable');
      await recordActivity('other', `Saved exam ${cand.SubjectID} Grade ${cand.Grade} ${cand.PaperName}`);
      toast('Exam saved.', 'ok');
      renderExams(container);
    });
  }

  container.querySelectorAll('.ex-view-list').forEach((btn) => {
    btn.addEventListener('click', () => {
      const ex = state.exam_timetable.find((x) => x.ExamID === btn.dataset.exid);
      if (!ex) return;
      const stus = state.students.filter((s) => (ex.AssignedStudentIDs || []).includes(s.StudentID))
        .sort((a, b) => a.Class.localeCompare(b.Class) || a.Name.localeCompare(b.Name));
      const invNames = (ex.InvigilatorTeacherCodes || []).map((c) => getTeacherFullName(c));
      openModal({
        title: `Exam List: ${ex.SubjectID} ${ex.PaperName} (Grade ${ex.Grade})`,
        wide: true,
        bodyHtml: `
          <p class="muted">${esc(ex.Date)} ${esc(ex.StartTime)}-${esc(ex.EndTime)} | Venue: ${esc(ex.VenueID)} | ${stus.length} students</p>
          <div class="table-wrap">
            <table class="data-table">
              <thead><tr><th>#</th><th>StudentID</th><th>Name</th><th>Class</th><th>Gender</th></tr></thead>
              <tbody>${stus.map((s, i) => `<tr><td>${i + 1}</td><td>${esc(s.StudentID)}</td><td>${esc(s.Name)}</td><td>${esc(s.Class)}</td><td>${esc(s.Gender)}</td></tr>`).join('')}</tbody>
            </table>
          </div>
          <p style="margin-top:10px;"><strong>Invigilators:</strong> ${esc(invNames.join(', ') || 'None')}</p>
        `
      });
    });
  });

  container.querySelectorAll('.ex-del').forEach((btn) => {
    btn.addEventListener('click', async () => {
      await data.remove('exam_timetable', btn.dataset.exid);
      await refreshTable('exam_timetable');
      renderExams(container);
    });
  });
}

// ============================================================================
// 10. EXPORTS (Admin)
// ============================================================================
function renderExports(container) {
  if (!state.isAdmin) {
    container.innerHTML = '<div class="card">Sign in as admin to use Exports.</div>';
    return;
  }

  const classes = [...state.classes].sort((a, b) => a.Grade - b.Grade || a.ClassID.localeCompare(b.ClassID));
  const subjects = [...state.subjects].sort((a, b) => a.Name.localeCompare(b.Name));
  const staffList = getSortedTeachingStaff();

  container.innerHTML = `
    <div class="grid grid-2">
      <div class="card">
        <h3 class="card-title" style="margin-bottom:8px;">Filtered Name Lists (Per-Class / Per-Group Page Breaks)</h3>
        <div class="grid grid-2">
          <div class="field"><label>Filter by</label>
            <select id="exp-nl-mode">
              <option value="class">Class (or multiple classes)</option>
              <option value="subject">Subject</option>
              <option value="exam">Exam venue</option>
            </select>
          </div>
          <div class="field" id="exp-nl-pick"></div>
        </div>
        <div class="toolbar" style="margin-top:10px;margin-bottom:0;">
          <button type="button" id="exp-nl-pdf" class="btn btn-primary">Print A4 PDF</button>
          <button type="button" id="exp-nl-csv" class="btn btn-outline">Download CSV</button>
        </div>
      </div>

      <div class="card">
        <h3 class="card-title" style="margin-bottom:8px;">Student Batch Slips (4 per A4 Page)</h3>
        <div class="grid grid-2">
          <div class="field"><label>Scope</label>
            <select id="exp-slip-scope">
              <option value="class">By Class</option>
              <option value="student">Single StudentID</option>
            </select>
          </div>
          <div class="field" id="exp-slip-pick"></div>
        </div>
        <div class="toolbar" style="margin-top:10px;margin-bottom:0;">
          <button type="button" id="exp-slip-exam" class="btn btn-primary">Print Exam Slips</button>
          <button type="button" id="exp-slip-subj" class="btn btn-outline">Print Subject Lists</button>
        </div>
      </div>

      <div class="card">
        <h3 class="card-title" style="margin-bottom:8px;">Teacher Timetable & Invigilation</h3>
        <div class="field" style="margin-bottom:10px;"><label>TeacherCode</label>
          <select id="exp-tea-code">${staffList.map((t) => `<option value="${esc(t.TeacherCode)}">${esc(t.TeacherCode)} - ${esc(t.Name)}</option>`).join('')}</select>
        </div>
        <div class="toolbar" style="margin-bottom:0;">
          <button type="button" id="exp-tea-tt" class="btn btn-primary">Print Timetable</button>
          <button type="button" id="exp-tea-inv" class="btn btn-outline">Print Invigilation Schedule</button>
        </div>
      </div>
    </div>
  `;

  const nlMode = container.querySelector('#exp-nl-mode');
  const nlPick = container.querySelector('#exp-nl-pick');
  const drawNlPick = () => {
    if (nlMode.value === 'class') {
      nlPick.innerHTML = `<label>Class</label><select id="exp-nl-val"><option value="__ALL__">All classes (separate page per class)</option>${classes.map((c) => `<option value="${esc(c.ClassID)}">${esc(c.ClassID)}</option>`).join('')}</select>`;
    } else if (nlMode.value === 'subject') {
      nlPick.innerHTML = `<label>Subject</label><select id="exp-nl-val">${subjects.map((s) => `<option value="${esc(s.Name)}">${esc(s.Name)}</option>`).join('')}</select>`;
    } else {
      nlPick.innerHTML = `<label>Exam</label><select id="exp-nl-val">${state.exam_timetable.map((e) => `<option value="${esc(e.ExamID)}">${esc(e.SubjectID)} G${e.Grade} (${esc(e.VenueID)})</option>`).join('')}</select>`;
    }
  };
  nlMode.addEventListener('change', drawNlPick);
  drawNlPick();

  const getBlocks = () => {
    const mode = nlMode.value;
    const val = container.querySelector('#exp-nl-val')?.value || '';
    const blocks = [];
    if (mode === 'class') {
      const targetClasses = val === '__ALL__' ? classes.map((c) => c.ClassID) : [val];
      for (const cid of targetClasses) {
        const list = state.students.filter((s) => s.Class === cid).sort((a, b) => a.Name.localeCompare(b.Name));
        if (list.length) blocks.push({ title: `Class ${cid}`, students: list });
      }
    } else if (mode === 'subject') {
      const matching = state.students.filter((s) => s.EnrolledSubjects && s.EnrolledSubjects[val]);
      const byGrp = new Map();
      for (const s of matching) {
        const key = `${s.Grade} - Group ${s.EnrolledSubjects[val]}`;
        if (!byGrp.has(key)) byGrp.set(key, []);
        byGrp.get(key).push(s);
      }
      for (const [k, list] of Array.from(byGrp.entries()).sort()) {
        blocks.push({ title: `${val} (Grade ${k})`, students: list.sort((a, b) => a.Class.localeCompare(b.Class) || a.Name.localeCompare(b.Name)) });
      }
    } else {
      const ex = state.exam_timetable.find((e) => e.ExamID === val);
      if (ex) {
        const list = state.students.filter((s) => (ex.AssignedStudentIDs || []).includes(s.StudentID))
          .sort((a, b) => a.Class.localeCompare(b.Class) || a.Name.localeCompare(b.Name));
        blocks.push({ title: `Exam ${ex.SubjectID} ${ex.PaperName} - Venue ${ex.VenueID}`, students: list });
      }
    }
    return blocks;
  };

  container.querySelector('#exp-nl-pdf').addEventListener('click', () => {
    const blocks = getBlocks();
    const b = getBranding();
    const html = blocks.map((blk, idx) => `
      <div class="${idx < blocks.length - 1 ? 'page-break' : ''}">
        <h3 style="margin:0 0 4px;">${esc(b.schoolName)}</h3>
        <p style="margin:0 0 8px;"><strong>${esc(blk.title)}</strong> (${blk.students.length} students)</p>
        <table class="data-table">
          <thead><tr><th>No.</th><th>StudentID</th><th>Name</th><th>Class</th><th>Gender</th></tr></thead>
          <tbody>${blk.students.map((s, i) => `<tr><td>${i + 1}</td><td>${esc(s.StudentID)}</td><td>${esc(s.Name)}</td><td>${esc(s.Class)}</td><td>${esc(s.Gender)}</td></tr>`).join('')}</tbody>
        </table>
      </div>
    `).join('');
    if (html) printHtml(html, false);
  });

  container.querySelector('#exp-nl-csv').addEventListener('click', () => {
    const blocks = getBlocks();
    const rows = [];
    for (const blk of blocks) {
      rows.push([`${blk.title} (${blk.students.length} students)`]);
      rows.push(['No.', 'StudentID', 'Name', 'Class', 'Gender', 'SportHouse', 'Club', 'Nationality']);
      blk.students.forEach((s, i) => {
        rows.push([i + 1, s.StudentID, s.Name, s.Class, s.Gender, s.SportHouse || '', s.Club || '', s.Nationality || '']);
      });
      rows.push([]);
    }
    downloadText(toCsv(rows), 'iism-name-lists.csv', 'text/csv');
  });

  const slipScope = container.querySelector('#exp-slip-scope');
  const slipPick = container.querySelector('#exp-slip-pick');
  const drawSlipPick = () => {
    if (slipScope.value === 'class') {
      slipPick.innerHTML = `<label>Class</label><select id="exp-slip-val">${classes.map((c) => `<option value="${esc(c.ClassID)}">${esc(c.ClassID)}</option>`).join('')}</select>`;
    } else {
      slipPick.innerHTML = `<label>StudentID</label><input id="exp-slip-val" class="input" placeholder="e.g. IS4418">`;
    }
  };
  slipScope.addEventListener('change', drawSlipPick);
  drawSlipPick();

  const printSlips = (kind) => {
    const val = container.querySelector('#exp-slip-val').value.trim();
    const list = slipScope.value === 'class'
      ? state.students.filter((s) => s.Class === val).sort((a, b) => a.Name.localeCompare(b.Name))
      : state.students.filter((s) => s.StudentID.toUpperCase() === val.toUpperCase());
    if (list.length === 0) { toast('No matching students.', 'error'); return; }
    const pages = [];
    for (let i = 0; i < list.length; i += 4) {
      const slice = list.slice(i, i + 4);
      const slips = slice.map((s) => kind === 'exam' ? buildStudentExamSlipHtml(s) : buildStudentSubjectSlipHtml(s)).join('');
      pages.push(`<div class="slips-grid ${i + 4 < list.length ? 'page-break' : ''}">${slips}</div>`);
    }
    printHtml(pages.join(''), false);
  };

  container.querySelector('#exp-slip-exam').addEventListener('click', () => printSlips('exam'));
  container.querySelector('#exp-slip-subj').addEventListener('click', () => printSlips('subj'));

  container.querySelector('#exp-tea-tt').addEventListener('click', () => {
    const code = container.querySelector('#exp-tea-code').value;
    printHtml(buildTeacherTimetablePrintHtml(code), true);
  });
  container.querySelector('#exp-tea-inv').addEventListener('click', () => {
    const code = container.querySelector('#exp-tea-code').value;
    const m = state.staff.find((s) => s.TeacherCode === code);
    if (m) printHtml(buildTeacherInvigilationPrintHtml(m), false);
  });
}

// ============================================================================
// 11. AUDIT (Admin)
// ============================================================================
function renderAudit(container) {
  if (!state.isAdmin) {
    container.innerHTML = '<div class="card">Sign in as admin to view Audit reports.</div>';
    return;
  }

  const evals = state.students.map((s) => ({ stu: s, ev: evaluateStudentCurriculum(s) }));
  const missingList = evals.filter((x) => x.ev.isFlagged);
  const extraList = evals.filter((x) => x.ev.extraSubjects.length > 0);
  const exceptionList = evals.filter((x) => x.ev.hasApprovedException);
  const noStreamClasses = state.classes.filter((c) => !c.Stream);

  const sortHealth = (arr, isClass) => {
    const k = state.ui.auditHealthSort || 'id';
    const d = state.ui.auditHealthDir || 1;
    return [...arr].sort((a, b) => {
      if (isClass) {
        if (k === 'grade') return (a.Grade - b.Grade) * d;
        return a.ClassID.localeCompare(b.ClassID) * d;
      }
      if (k === 'name') return a.stu.Name.localeCompare(b.stu.Name) * d;
      if (k === 'class') return a.stu.Class.localeCompare(b.stu.Class) * d;
      return a.stu.StudentID.localeCompare(b.stu.StudentID) * d;
    });
  };

  let healthHtml = '';
  if (state.ui.auditFilter === 'no_stream') {
    const sortedCls = sortHealth(noStreamClasses, true);
    healthHtml = `
      <table class="data-table">
        <thead><tr><th class="sortable" data-hsort="id">ClassID</th><th class="sortable" data-hsort="grade">Grade</th><th>Stream</th></tr></thead>
        <tbody>${sortedCls.map((c) => `<tr><td>${esc(c.ClassID)}</td><td>${c.Grade}</td><td>Unset</td></tr>`).join('') || '<tr><td colspan="3" class="muted">All classes have streams.</td></tr>'}</tbody>
      </table>
    `;
  } else {
    const activeRows = sortHealth(
      state.ui.auditFilter === 'extra'
        ? extraList
        : state.ui.auditFilter === 'exception'
          ? exceptionList
          : missingList,
      false
    );
    healthHtml = `
      <table class="data-table">
        <thead><tr><th class="sortable" data-hsort="id">StudentID</th><th class="sortable" data-hsort="name">Name</th><th class="sortable" data-hsort="class">Class</th><th>Details</th></tr></thead>
        <tbody>
          ${activeRows.slice(0, 120).map(({ stu, ev }) => `
            <tr>
              <td>${esc(stu.StudentID)}</td>
              <td>${esc(stu.Name)}</td>
              <td>${esc(stu.Class)}</td>
              <td class="muted">${esc(
                state.ui.auditFilter === 'extra'
                  ? ev.extraSubjects.join(', ')
                  : state.ui.auditFilter === 'exception'
                    ? stu.SubjectOverrideNotes
                    : ev.missingRequired.join('; ')
              )}</td>
            </tr>
          `).join('') || '<tr><td colspan="4" class="muted">None found.</td></tr>'}
        </tbody>
      </table>
    `;
  }

  // Two-list comparison options (Class, Subject, Subject+Group, Teacher, Exam)
  const subjGroupPairs = new Set();
  for (const stu of state.students) {
    for (const [sName, grp] of Object.entries(stu.EnrolledSubjects || {})) {
      if (grp) subjGroupPairs.add(`${sName}|||${grp}`);
    }
  }
  const listOptions = [
    ...state.classes.map((c) => ({ key: `class:${c.ClassID}`, label: `Class: ${c.ClassID}` })),
    ...state.subjects.map((s) => ({ key: `subject:${s.Name}`, label: `Subject: ${s.Name}` })),
    ...Array.from(subjGroupPairs).sort().map((pair) => {
      const [sn, g] = pair.split('|||');
      return { key: `subjgrp:${pair}`, label: `Subject & Group: ${sn} (${g})` };
    }),
    ...getSortedTeachingStaff().map((t) => ({ key: `teacher:${t.TeacherCode}`, label: `Teacher: ${t.TeacherCode}` })),
    ...state.exam_timetable.map((e) => ({ key: `exam:${e.ExamID}`, label: `Exam: ${e.SubjectID} G${e.Grade} ${e.PaperName}` }))
  ];
  if (!state.ui.auditA && listOptions[0]) state.ui.auditA = listOptions[0].key;
  if (!state.ui.auditB && listOptions[1]) state.ui.auditB = listOptions[1].key;

  const resolveList = (key) => {
    const idx = String(key || '').indexOf(':');
    const kind = idx >= 0 ? key.slice(0, idx) : '';
    const val = idx >= 0 ? key.slice(idx + 1) : '';
    if (kind === 'class') return state.students.filter((s) => s.Class === val);
    if (kind === 'subject') return state.students.filter((s) => s.EnrolledSubjects && s.EnrolledSubjects[val]);
    if (kind === 'subjgrp') {
      const [sn, g] = val.split('|||');
      return state.students.filter((s) => s.EnrolledSubjects && s.EnrolledSubjects[sn] === g);
    }
    if (kind === 'teacher') {
      const asgns = state.teaching_assignments.filter((a) => !a.removed && a.TeacherCode === val);
      const ids = new Set();
      for (const a of asgns) for (const s of getStudentsForAssignment(a)) ids.add(s.StudentID);
      return state.students.filter((s) => ids.has(s.StudentID));
    }
    if (kind === 'exam') {
      const ex = state.exam_timetable.find((e) => e.ExamID === val);
      return ex ? state.students.filter((s) => (ex.AssignedStudentIDs || []).includes(s.StudentID)) : [];
    }
    return [];
  };

  const sortCmp = (arr) => {
    const k = state.ui.auditCmpSort || 'name';
    const d = state.ui.auditCmpDir || 1;
    return [...arr].sort((a, b) => (k === 'class' ? a.Class.localeCompare(b.Class) || a.Name.localeCompare(b.Name) : a.Name.localeCompare(b.Name)) * d);
  };

  const listA = resolveList(state.ui.auditA);
  const listB = resolveList(state.ui.auditB);
  const setA = new Set(listA.map((s) => s.StudentID));
  const setB = new Set(listB.map((s) => s.StudentID));
  const overlap = sortCmp(listA.filter((s) => setB.has(s.StudentID)));
  const aOnly = sortCmp(listA.filter((s) => !setB.has(s.StudentID)));
  const bOnly = sortCmp(listB.filter((s) => !setA.has(s.StudentID)));

  container.innerHTML = `
    <div class="card">
      <h2 class="card-title" style="margin-bottom:10px;">Enrollment Health Report</h2>
      <div class="pill-row" style="margin-bottom:12px;">
        <button type="button" class="btn btn-sm ${state.ui.auditFilter === 'missing' ? 'btn-primary' : ''}" data-af="missing">Missing required (${missingList.length})</button>
        <button type="button" class="btn btn-sm ${state.ui.auditFilter === 'extra' ? 'btn-primary' : ''}" data-af="extra">Extra subjects (${extraList.length})</button>
        <button type="button" class="btn btn-sm ${state.ui.auditFilter === 'exception' ? 'btn-primary' : ''}" data-af="exception">Manual exceptions (${exceptionList.length})</button>
        <button type="button" class="btn btn-sm ${state.ui.auditFilter === 'no_stream' ? 'btn-primary' : ''}" data-af="no_stream">Classes with no stream (${noStreamClasses.length})</button>
      </div>
      <div class="table-wrap" style="max-height:340px;">${healthHtml}</div>
    </div>

    <div class="card">
      <h2 class="card-title" style="margin-bottom:10px;">Two-List Comparison</h2>
      <div class="grid grid-2" style="margin-bottom:12px;">
        <div class="field"><label>List A</label>
          <select id="aud-a">${listOptions.map((o) => `<option value="${esc(o.key)}" ${o.key === state.ui.auditA ? 'selected' : ''}>${esc(o.label)}</option>`).join('')}</select>
        </div>
        <div class="field"><label>List B</label>
          <select id="aud-b">${listOptions.map((o) => `<option value="${esc(o.key)}" ${o.key === state.ui.auditB ? 'selected' : ''}>${esc(o.label)}</option>`).join('')}</select>
        </div>
      </div>
      <div class="pill-row" style="margin-bottom:10px;">
        <span class="badge badge-accent">Overlap: ${overlap.length}</span>
        <span class="badge badge-ok">A only: ${aOnly.length}</span>
        <span class="badge badge-warn">B only: ${bOnly.length}</span>
      </div>
      <div class="grid grid-3">
        <div class="table-wrap" style="max-height:260px;">
          <table class="data-table"><thead><tr><th class="sortable" data-csort="name">Overlap (${overlap.length})</th><th class="sortable" data-csort="class">Class</th></tr></thead><tbody>${overlap.map((s) => `<tr><td>${esc(s.Name)}</td><td>${esc(s.Class)}</td></tr>`).join('') || '<tr><td colspan="2" class="muted">None</td></tr>'}</tbody></table>
        </div>
        <div class="table-wrap" style="max-height:260px;">
          <table class="data-table"><thead><tr><th class="sortable" data-csort="name">A only (${aOnly.length})</th><th class="sortable" data-csort="class">Class</th></tr></thead><tbody>${aOnly.map((s) => `<tr><td>${esc(s.Name)}</td><td>${esc(s.Class)}</td></tr>`).join('') || '<tr><td colspan="2" class="muted">None</td></tr>'}</tbody></table>
        </div>
        <div class="table-wrap" style="max-height:260px;">
          <table class="data-table"><thead><tr><th class="sortable" data-csort="name">B only (${bOnly.length})</th><th class="sortable" data-csort="class">Class</th></tr></thead><tbody>${bOnly.map((s) => `<tr><td>${esc(s.Name)}</td><td>${esc(s.Class)}</td></tr>`).join('') || '<tr><td colspan="2" class="muted">None</td></tr>'}</tbody></table>
        </div>
      </div>
    </div>
  `;

  container.querySelectorAll('[data-af]').forEach((b) => {
    b.addEventListener('click', () => { state.ui.auditFilter = b.dataset.af; renderAudit(container); });
  });
  container.querySelectorAll('[data-hsort]').forEach((th) => {
    th.addEventListener('click', () => {
      const k = th.dataset.hsort;
      if (state.ui.auditHealthSort === k) state.ui.auditHealthDir *= -1;
      else { state.ui.auditHealthSort = k; state.ui.auditHealthDir = 1; }
      renderAudit(container);
    });
  });
  container.querySelectorAll('[data-csort]').forEach((th) => {
    th.addEventListener('click', () => {
      const k = th.dataset.csort;
      if (state.ui.auditCmpSort === k) state.ui.auditCmpDir *= -1;
      else { state.ui.auditCmpSort = k; state.ui.auditCmpDir = 1; }
      renderAudit(container);
    });
  });
  container.querySelector('#aud-a').addEventListener('change', (e) => { state.ui.auditA = e.target.value; renderAudit(container); });
  container.querySelector('#aud-b').addEventListener('change', (e) => { state.ui.auditB = e.target.value; renderAudit(container); });
}

// ============================================================================
// 12. SETTINGS (Admin)
// ============================================================================
function renderSettings(container) {
  if (!state.isAdmin) {
    container.innerHTML = '<div class="card">Sign in as admin to manage Settings.</div>';
    return;
  }
  const b = getBranding();
  const vis = getVisibility();

  container.innerHTML = `
    <div class="grid grid-2">
      <div class="card">
        <h2 class="card-title" style="margin-bottom:10px;">Tab Visibility (Visitors & Teachers)</h2>
        <p class="muted">Admin always sees every tab.</p>
        <div style="display:flex;flex-direction:column;gap:8px;margin-bottom:12px;">
          ${['Students', 'Teachers', 'MySubjects', 'Timetable', 'Attendance', 'Calendar', 'Exams'].map((k) => `
            <label><input type="checkbox" class="vis-cb" value="${k}" ${vis[k] !== false ? 'checked' : ''}> Show ${k}</label>
          `).join('')}
        </div>
        <button type="button" id="set-save-vis" class="btn btn-primary">Save visibility</button>
      </div>

      <div class="card">
        <h2 class="card-title" style="margin-bottom:10px;">School Branding</h2>
        <div class="field" style="margin-bottom:8px;"><label>School name</label><input id="set-name" class="input" value="${esc(b.schoolName || '')}"></div>
        <div class="field" style="margin-bottom:8px;"><label>Sub line</label><input id="set-sub" class="input" value="${esc(b.subLine || '')}"></div>
        <div class="field" style="margin-bottom:8px;"><label>Address line</label><input id="set-addr" class="input" value="${esc(b.addressLine || '')}"></div>
        <div class="field" style="margin-bottom:10px;">
          <label>School logo (automatically resized to max 300 px)</label>
          <input id="set-logo-file" type="file" accept="image/*" class="input">
        </div>
        <div class="toolbar" style="margin-bottom:0;">
          <button type="button" id="set-save-brand" class="btn btn-primary">Save branding</button>
          <button type="button" id="set-clear-logo" class="btn">Use default app icon</button>
        </div>
      </div>
    </div>
  `;

  container.querySelector('#set-save-vis').addEventListener('click', async () => {
    const next = {};
    container.querySelectorAll('.vis-cb').forEach((cb) => { next[cb.value] = cb.checked; });
    state.settings.visibility = next;
    await data.upsert('settings', [{ key: 'visibility', value: next }]);
    await recordActivity('other', 'Updated tab visibility settings');
    renderTabBar();
    toast('Tab visibility saved.', 'ok');
  });

  container.querySelector('#set-logo-file').addEventListener('change', async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      const scale = Math.min(1, 300 / Math.max(img.width, img.height));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(img.width * scale));
      canvas.height = Math.max(1, Math.round(img.height * scale));
      canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
      state.settings.branding.logoDataUrl = canvas.toDataURL('image/png');
      URL.revokeObjectURL(url);
      updateHeaderUI();
      toast('Logo resized to ' + canvas.width + 'x' + canvas.height + '. Click Save branding to store.', 'ok');
    };
    img.src = url;
  });

  container.querySelector('#set-clear-logo').addEventListener('click', async () => {
    state.settings.branding.logoDataUrl = '';
    await data.upsert('settings', [{ key: 'branding', value: state.settings.branding }]);
    updateHeaderUI();
    toast('Reverted to default app icon.', 'ok');
  });

  container.querySelector('#set-save-brand').addEventListener('click', async () => {
    state.settings.branding.schoolName = container.querySelector('#set-name').value.trim();
    state.settings.branding.subLine = container.querySelector('#set-sub').value.trim();
    state.settings.branding.addressLine = container.querySelector('#set-addr').value.trim();
    await data.upsert('settings', [{ key: 'branding', value: state.settings.branding }]);
    await recordActivity('other', 'Updated school branding');
    updateHeaderUI();
    toast('Branding saved.', 'ok');
  });
}

// ============================================================================
// Auth, Colour Picker & Boot
// ============================================================================
function openColourModal() {
  const theme = window.__IISM_THEME__;
  const current = theme.getAccentColor();
  openModal({
    title: 'Choose App Colour',
    bodyHtml: `
      <p class="muted">Saved on this device only.</p>
      <div class="swatch-grid">
        ${theme.PRESET_COLORS.map((c) => `
          <button type="button" class="swatch ${current === c.hex ? 'active' : ''}" data-hex="${c.hex}" style="background:${c.hex};" title="${c.name}"></button>
        `).join('')}
        <label style="display:flex;align-items:center;gap:6px;">
          Custom:
          <input id="custom-accent-inp" type="color" value="${esc(current)}">
        </label>
      </div>
    `,
    onMount: (modalEl) => {
      modalEl.querySelectorAll('.swatch').forEach((btn) => {
        btn.addEventListener('click', () => {
          theme.setAccentColor(btn.dataset.hex);
          modalEl.querySelectorAll('.swatch').forEach((x) => x.classList.remove('active'));
          btn.classList.add('active');
        });
      });
      modalEl.querySelector('#custom-accent-inp').addEventListener('input', (e) => {
        theme.setAccentColor(e.target.value);
      });
    }
  });
}

async function openTeacherSignInModal() {
  await ensureTables(['staff']);
  const teaching = getSortedTeachingStaff();
  openModal({
    title: 'Teacher Sign In',
    bodyHtml: `
      <p class="muted">Select your TeacherCode and enter your TeacherID as passcode.</p>
      <div class="field" style="margin-bottom:10px;">
        <label for="t-login-code">TeacherCode</label>
        <select id="t-login-code">
          ${teaching.map((t) => `<option value="${esc(t.TeacherCode)}">${esc(t.TeacherCode)} - ${esc(t.Name)}</option>`).join('')}
        </select>
      </div>
      <div class="field" style="margin-bottom:10px;">
        <label for="t-login-pass">TeacherID passcode</label>
        <input id="t-login-pass" type="password" class="input" placeholder="e.g. IIS1436">
      </div>
      <label style="display:flex;align-items:center;gap:6px;font-size:0.86rem;">
        <input id="t-login-remember" type="checkbox" checked> Keep me signed in on this device
      </label>
    `,
    footerButtons: [{
      label: 'Sign in',
      className: 'btn btn-primary',
      onClick: async (close, modalEl) => {
        const code = modalEl.querySelector('#t-login-code').value;
        const pass = modalEl.querySelector('#t-login-pass').value.trim();
        const remember = modalEl.querySelector('#t-login-remember').checked;
        const ok = await data.teacherLogin(code, pass);
        if (!ok) {
          toast('Teacher code or TeacherID passcode is incorrect.', 'error');
          return;
        }
        const staffRow = state.staff.find((s) => s.TeacherCode === code);
        state.teacher = {
          TeacherCode: code,
          Passcode: pass,
          Name: staffRow ? staffRow.Name : code,
          Role: staffRow ? staffRow.Role : 'TEACHER'
        };
        if (remember) {
          localStorage.setItem(TEACHER_SESSION_KEY, JSON.stringify({ TeacherCode: code, Passcode: pass }));
        } else {
          localStorage.removeItem(TEACHER_SESSION_KEY);
        }
        updateHeaderUI();
        renderTabBar();
        close();
        toast(`Signed in as ${code}.`, 'ok');
        switchTab('My subjects');
      }
    }]
  });
}

async function init() {
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  }

  const authInfo = await data.initAuth();
  state.demoMode = authInfo.demoMode;
  state.isAdmin = authInfo.isAdmin;
  state.adminEmail = authInfo.email;

  data.onAuthChange(async ({ isAdmin, email }) => {
    state.isAdmin = isAdmin;
    state.adminEmail = email;
    state.loadedTables.clear();
    updateHeaderUI();
    renderTabBar();
    await switchTab(state.activeTab);
  });

  // Restore saved teacher session if checked previously
  try {
    const raw = localStorage.getItem(TEACHER_SESSION_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed?.TeacherCode && parsed?.Passcode) {
        const ok = await data.teacherLogin(parsed.TeacherCode, parsed.Passcode);
        if (ok) {
          await ensureTables(['staff']);
          const s = state.staff.find((x) => x.TeacherCode === parsed.TeacherCode);
          state.teacher = {
            TeacherCode: parsed.TeacherCode,
            Passcode: parsed.Passcode,
            Name: s ? s.Name : parsed.TeacherCode,
            Role: s ? s.Role : 'TEACHER'
          };
        } else {
          localStorage.removeItem(TEACHER_SESSION_KEY);
        }
      }
    }
  } catch (e) {
    // Ignore invalid storage
  }

  document.getElementById('btn-colour').addEventListener('click', openColourModal);
  document.getElementById('btn-refresh').addEventListener('click', async () => {
    state.loadedTables.clear();
    await switchTab(state.activeTab);
    toast('Data refreshed.', 'ok');
  });

  document.getElementById('btn-teacher-auth').addEventListener('click', () => {
    if (state.teacher) {
      state.teacher = null;
      localStorage.removeItem(TEACHER_SESSION_KEY);
      updateHeaderUI();
      renderTabBar();
      switchTab('Home');
      toast('Teacher signed out.', 'info');
    } else {
      openTeacherSignInModal();
    }
  });

  document.getElementById('btn-admin-auth').addEventListener('click', async () => {
    if (state.isAdmin) {
      await data.signOutAdmin();
      state.isAdmin = false;
      state.adminEmail = '';
      state.loadedTables.clear();
      updateHeaderUI();
      renderTabBar();
      switchTab('Home');
      toast('Admin signed out.', 'info');
    } else {
      const res = await data.signInAdminGoogle();
      if (res?.isAdmin) {
        state.isAdmin = true;
        state.adminEmail = res.email;
        updateHeaderUI();
        renderTabBar();
        switchTab('Dashboard');
        toast('Signed in as demo admin.', 'ok');
      }
    }
  });

  updateHeaderUI();
  renderTabBar();
  await switchTab('Home');
}

init();
