// Attendance, Academic Calendar, and Activity Log features

import {
  CALENDAR_EVENT_TYPES,
  normalizeClassId,
  parseCsv,
  toCsv,
  toTitleCaseName
} from './rules-engine.js';

const MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December'
];

const WEEKDAYS_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

function esc(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

// Pure-JS uncompressed ZIP (.xlsx) builder so Excel opens cleanly with zero warnings
function crc32(bytes) {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    c ^= bytes[i];
    for (let k = 0; k < 8; k++) {
      c = (c >>> 1) ^ (c & 1 ? 0xedb88320 : 0);
    }
  }
  return (c ^ 0xffffffff) >>> 0;
}

function buildStoredZip(entries) {
  const enc = new TextEncoder();
  const localParts = [];
  const centralParts = [];
  let offset = 0;

  for (const ent of entries) {
    const nameBytes = enc.encode(ent.name);
    const dataBytes = typeof ent.content === 'string' ? enc.encode(ent.content) : ent.content;
    const crc = crc32(dataBytes);

    const lh = new Uint8Array(30 + nameBytes.length);
    const lv = new DataView(lh.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true);
    lv.setUint16(8, 0, true); // method 0 (stored)
    lv.setUint32(14, crc, true);
    lv.setUint32(18, dataBytes.length, true);
    lv.setUint32(22, dataBytes.length, true);
    lv.setUint16(26, nameBytes.length, true);
    lh.set(nameBytes, 30);

    localParts.push(lh, dataBytes);

    const ch = new Uint8Array(46 + nameBytes.length);
    const cv = new DataView(ch.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint16(10, 0, true);
    cv.setUint32(16, crc, true);
    cv.setUint32(20, dataBytes.length, true);
    cv.setUint32(24, dataBytes.length, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint32(42, offset, true);
    ch.set(nameBytes, 46);

    centralParts.push(ch);
    offset += lh.length + dataBytes.length;
  }

  let cdSize = 0;
  for (const c of centralParts) cdSize += c.length;
  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(8, entries.length, true);
  ev.setUint16(10, entries.length, true);
  ev.setUint32(12, cdSize, true);
  ev.setUint32(16, offset, true);

  return new Blob([...localParts, ...centralParts, eocd], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
  });
}

function colLetter(idx) {
  let s = '';
  let n = idx + 1;
  while (n > 0) {
    const rem = (n - 1) % 26;
    s = String.fromCharCode(65 + rem) + s;
    n = Math.floor((n - 1) / 26);
  }
  return s;
}

function buildXlsxBlob(sheetName, rows) {
  const safeSheet = String(sheetName || 'Sheet1').slice(0, 31);
  let rowXml = '';
  for (let r = 0; r < rows.length; r++) {
    const row = rows[r] || [];
    let cells = '';
    for (let c = 0; c < row.length; c++) {
      const val = row[c];
      if (val === '' || val == null) continue;
      const ref = `${colLetter(c)}${r + 1}`;
      if (typeof val === 'number' && Number.isFinite(val)) {
        cells += `<c r="${ref}"><v>${val}</v></c>`;
      } else {
        cells += `<c r="${ref}" t="inlineStr"><is><t>${esc(val)}</t></is></c>`;
      }
    }
    rowXml += `<row r="${r + 1}">${cells}</row>`;
  }

  const entries = [
    {
      name: '[Content_Types].xml',
      content:
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
        '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
        '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
        '<Default Extension="xml" ContentType="application/xml"/>' +
        '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>' +
        '<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>' +
        '</Types>'
    },
    {
      name: '_rels/.rels',
      content:
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
        '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>' +
        '</Relationships>'
    },
    {
      name: 'xl/workbook.xml',
      content:
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
        '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">' +
        `<sheets><sheet name="${esc(safeSheet)}" sheetId="1" r:id="rId1"/></sheets>` +
        '</workbook>'
    },
    {
      name: 'xl/_rels/workbook.xml.rels',
      content:
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
        '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>' +
        '</Relationships>'
    },
    {
      name: 'xl/worksheets/sheet1.xml',
      content:
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
        '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
        `<sheetData>${rowXml}</sheetData>` +
        '</worksheet>'
    }
  ];
  return buildStoredZip(entries);
}

function isoDatesBetween(startIso, endIso) {
  const out = [];
  const s = new Date(`${startIso}T00:00:00`);
  const e = new Date(`${(endIso || startIso)}T00:00:00`);
  if (Number.isNaN(s.getTime())) return out;
  const cur = new Date(s);
  let guard = 0;
  while (cur <= e && guard < 400) {
    out.push(cur.toISOString().slice(0, 10));
    cur.setDate(cur.getDate() + 1);
    guard += 1;
  }
  return out;
}

function parseGoogleOrCsvDate(str) {
  const s = String(str || '').trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  const m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (m) {
    const a = Number(m[1]);
    const b = Number(m[2]);
    const y = m[3];
    // Treat MM/DD/YYYY when first part <= 12 and second > 12, else DD/MM/YYYY or MM/DD/YYYY
    if (a <= 12 && b > 12) return `${y}-${String(a).padStart(2, '0')}-${String(b).padStart(2, '0')}`;
    if (b <= 12) return `${y}-${String(b).padStart(2, '0')}-${String(a).padStart(2, '0')}`;
    return `${y}-${String(a).padStart(2, '0')}-${String(b).padStart(2, '0')}`;
  }
  const d = new Date(s);
  if (!Number.isNaN(d.getTime())) return d.toISOString().slice(0, 10);
  return '';
}

function parseIcsEvents(text) {
  const lines = String(text || '').replace(/\r\n[ \t]/g, '').replace(/\n[ \t]/g, '').split(/\r?\n/);
  const events = [];
  let cur = null;
  for (const raw of lines) {
    const line = raw.trim();
    if (line === 'BEGIN:VEVENT') {
      cur = {};
    } else if (line === 'END:VEVENT') {
      if (cur && cur.Title && cur.Start) {
        events.push({
          EventID: cur.UID || `ics-${cur.Start}-${events.length + 1}`,
          Title: cur.Title,
          Start: cur.Start,
          End: cur.End || cur.Start,
          AllDay: cur.AllDay !== false,
          StartTime: cur.StartTime || '',
          EndTime: cur.EndTime || '',
          Type: 'Other event',
          Color: '#94a3b8',
          Notes: cur.Notes || '',
          Holiday: false
        });
      }
      cur = null;
    } else if (cur) {
      const idx = line.indexOf(':');
      if (idx < 0) continue;
      const keyPart = line.slice(0, idx).toUpperCase();
      const val = line.slice(idx + 1).replace(/\\n/g, ' ').replace(/\\,/g, ',').trim();
      const key = keyPart.split(';')[0];
      if (key === 'SUMMARY') cur.Title = val;
      if (key === 'UID') cur.UID = val.slice(0, 70);
      if (key === 'DESCRIPTION') cur.Notes = val.slice(0, 900);
      if (key === 'DTSTART') {
        const m = val.match(/^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2}))?/);
        if (m) {
          cur.Start = `${m[1]}-${m[2]}-${m[3]}`;
          if (m[4]) {
            cur.AllDay = false;
            cur.StartTime = `${m[4]}:${m[5]}`;
          } else {
            cur.AllDay = true;
          }
        }
      }
      if (key === 'DTEND') {
        const m = val.match(/^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2}))?/);
        if (m) {
          let endIso = `${m[1]}-${m[2]}-${m[3]}`;
          if (!m[4] && cur.Start && endIso > cur.Start) {
            const dt = new Date(`${endIso}T00:00:00`);
            dt.setDate(dt.getDate() - 1);
            endIso = dt.toISOString().slice(0, 10);
          }
          cur.End = endIso;
          if (m[4]) cur.EndTime = `${m[4]}:${m[5]}`;
        }
      }
    }
  }
  return events;
}

function getSemesterHeading(monthName, year = 2026) {
  const idx = MONTHS.indexOf(monthName);
  const sem = idx >= 7 ? 1 : 2;
  const acadYear = idx >= 7 ? `${year}-${year + 1}` : `${year - 1}-${year}`;
  return `SEMESTER ${sem} ${acadYear} : ATTENDANCE SHEET`;
}

export function installFeatures(api) {
  // Local UI state for Attendance, Calendar, Activity log
  const attState = {
    sourceType: api.state.teacher ? 'my' : 'class',
    assignmentId: '',
    classId: api.state.classes[0]?.ClassID || '10IN',
    subjectId: 'ISL',
    groupCode: '',
    subjectLabel: 'Islamic Studies',
    gradeLabel: '10 Ibnu Nafis',
    month: 'August',
    year: 2026,
    heading: 'SEMESTER 1 2026-2027 : ATTENDANCE SHEET',
    headingEdited: false,
    teacherName: api.state.teacher ? (api.getTeacherFullName(api.state.teacher.TeacherCode) || '') : '',
    colCount: 19,
    fillDates: false,
    weekdays: [1, 2, 3, 4, 5] // Mon-Fri
  };

  const calState = {
    view: 'month',
    year: 2026,
    month: 7, // August (0-indexed)
    weekStart: '2026-08-17',
    hiddenTypes: new Set()
  };

  const logState = {
    loaded: false,
    limit: 50,
    entries: [],
    filterWho: '',
    filterKind: '',
    filterText: ''
  };

  // ==========================================================================
  // 1. ATTENDANCE
  // ==========================================================================
  function computeHolidayDateSet() {
    const set = new Set();
    for (const ev of api.state.calendar_events || []) {
      if (ev.Holiday || ev.Type === 'Public holiday' || ev.Type === 'Term or semester break') {
        for (const d of isoDatesBetween(ev.Start, ev.End)) set.add(d);
      }
    }
    return set;
  }

  function getAttendanceDateHeaders() {
    if (!attState.fillDates) {
      return Array.from({ length: attState.colCount }, () => '');
    }
    const mIdx = MONTHS.indexOf(attState.month);
    const holidays = computeHolidayDateSet();
    const dates = [];
    const cur = new Date(attState.year, mIdx, 1);
    while (cur.getMonth() === mIdx && dates.length < attState.colCount) {
      const dow = cur.getDay();
      const iso = `${cur.getFullYear()}-${String(cur.getMonth() + 1).padStart(2, '0')}-${String(cur.getDate()).padStart(2, '0')}`;
      if (attState.weekdays.includes(dow) && !holidays.has(iso)) {
        dates.push(`${cur.getDate()}/${cur.getMonth() + 1}`);
      }
      cur.setDate(cur.getDate() + 1);
    }
    while (dates.length < attState.colCount) dates.push('');
    return dates;
  }

  function getAttendanceStudents() {
    let list = [];
    const students = api.state.students || [];
    const subj = (api.state.subjects || []).find((s) => s.SubjectID === attState.subjectId);
    const subjName = subj ? subj.Name : attState.subjectLabel;

    if (attState.sourceType === 'my') {
      const asgn = (api.state.teaching_assignments || []).find((a) => a.AssignmentID === attState.assignmentId);
      if (asgn) {
        const sObj = (api.state.subjects || []).find((s) => s.SubjectID === asgn.SubjectID);
        const sName = sObj ? sObj.Name : '';
        list = students.filter((stu) => {
          if (Number(stu.Grade) !== Number(asgn.Grade)) return false;
          if (asgn.Class) return normalizeClassId(stu.Class) === normalizeClassId(asgn.Class);
          if (String(asgn.Group).toUpperCase() === 'ALL') return true;
          return sName && stu.EnrolledSubjects && String(stu.EnrolledSubjects[sName] || '').toUpperCase() === String(asgn.Group).toUpperCase();
        });
      }
    } else if (attState.sourceType === 'class') {
      list = students.filter((s) => normalizeClassId(s.Class) === normalizeClassId(attState.classId));
    } else if (attState.sourceType === 'subject') {
      list = students.filter((s) => {
        if (!s.EnrolledSubjects || !s.EnrolledSubjects[subjName]) return false;
        if (attState.groupCode) {
          return String(s.EnrolledSubjects[subjName]).toUpperCase() === attState.groupCode.toUpperCase();
        }
        return true;
      });
    }

    const boys = list
      .filter((s) => s.Gender === 'M')
      .sort((a, b) => a.Name.localeCompare(b.Name));
    const girls = list
      .filter((s) => s.Gender === 'F')
      .sort((a, b) => a.Name.localeCompare(b.Name));
    return [...boys, ...girls];
  }

  function buildAttendancePagesHtml(students) {
    const branding = api.getBranding();
    const logoSrc = branding.logoDataUrl || 'icons/icon-192.png';
    const schoolName = branding.schoolName || 'INTERNATIONAL ISLAMIC SCHOOL MALAYSIA (SECONDARY)';
    const dateCols = getAttendanceDateHeaders();
    const pages = [];
    const perPage = 30;
    const totalPages = Math.max(1, Math.ceil(students.length / perPage));

    for (let p = 0; p < totalPages; p++) {
      const slice = students.slice(p * perPage, (p + 1) * perPage);
      const rowsHtml = [];
      for (let i = 0; i < perPage; i++) {
        const stu = slice[i];
        const rowNum = p * perPage + i + 1;
        const cells = dateCols.map(() => '<td></td>').join('');
        rowsHtml.push(`
          <tr>
            <td class="num">${rowNum}</td>
            <td class="stu-name">${stu ? esc(toTitleCaseName(stu.Name)) : ''}</td>
            <td class="gender">${stu ? esc(stu.Gender) : ''}</td>
            ${cells}
            <td></td>
          </tr>
        `);
      }

      const dateThs = dateCols.map((d) => `<th style="width:22px;">${esc(d)}</th>`).join('');
      const pageBreakClass = p < totalPages - 1 ? 'page-break' : '';
      pages.push(`
        <div class="att-sheet print-landscape-doc ${pageBreakClass}">
          <div class="att-header-top">
            <div><img class="att-logo" src="${esc(logoSrc)}" alt="Logo"></div>
            <div class="att-titles">
              <div class="school">${esc(schoolName)}</div>
              <div class="sem">${esc(attState.heading)}</div>
            </div>
            <div></div>
          </div>
          <div class="att-meta-row">
            <div>Subject: ${esc(attState.subjectLabel)}</div>
            <div>Grade: ${esc(attState.gradeLabel)}</div>
            <div>Month: ${esc(attState.month)}</div>
          </div>
          <table class="att-table">
            <thead>
              <tr>
                <th style="width:28px;">No.</th>
                <th style="width:230px;">Name</th>
                <th style="width:46px;">Gender</th>
                ${dateThs}
                <th style="width:62px;">Total<br>Absence</th>
              </tr>
            </thead>
            <tbody>${rowsHtml.join('')}</tbody>
          </table>
          <div class="att-sigs">
            <div>
              <div>Prepared by:</div>
              <div class="att-sig-prep">${esc(toTitleCaseName(attState.teacherName))}</div>
              <div class="att-sig-line"></div>
              <div>${esc(attState.subjectLabel || 'Subject')} Teacher</div>
            </div>
            <div>
              <div>Checked by:</div>
              <div class="att-sig-prep"></div>
              <div class="att-sig-line"></div>
              <div>Coordinator</div>
            </div>
            <div>
              <div>Verified by:</div>
              <div class="att-sig-prep"></div>
              <div class="att-sig-line"></div>
              <div>Academic Coordinator</div>
            </div>
            <div>
              <div>Endorsed by:</div>
              <div class="att-sig-prep"></div>
              <div class="att-sig-line"></div>
              <div>Principal</div>
            </div>
          </div>
        </div>
      `);
    }
    return pages.join('');
  }

  function renderAttendance(container) {
    const teacher = api.state.teacher;
    const myAssignments = teacher
      ? (api.state.teaching_assignments || []).filter((a) => !a.removed && a.TeacherCode === teacher.TeacherCode)
      : [];

    if (attState.sourceType === 'my' && !attState.assignmentId && myAssignments.length > 0) {
      const first = myAssignments[0];
      attState.assignmentId = first.AssignmentID;
      const sObj = (api.state.subjects || []).find((s) => s.SubjectID === first.SubjectID);
      attState.subjectLabel = sObj ? sObj.Name : first.SubjectID;
      attState.gradeLabel = first.Class || `Grade ${first.Grade} (${first.Group || 'ALL'})`;
      attState.teacherName = api.getTeacherFullName(teacher.TeacherCode);
    }

    const students = getAttendanceStudents();
    const previewHtml = buildAttendancePagesHtml(students);

    container.innerHTML = `
      <div class="card">
        <div class="card-header">
          <h2 class="card-title">Attendance Sheet (HR-10IN Format)</h2>
          <div class="toolbar" style="margin:0;">
            <button type="button" id="att-print-btn" class="btn btn-primary">Print / Save PDF (A4 Landscape)</button>
            <button type="button" id="att-xlsx-btn" class="btn btn-outline">Export Excel (.xlsx)</button>
          </div>
        </div>

        <div class="grid grid-4">
          <div class="field">
            <label for="att-source">List source</label>
            <select id="att-source">
              ${teacher ? '<option value="my">My subjects</option>' : ''}
              <option value="class">Class</option>
              <option value="subject">Subject / Group</option>
            </select>
          </div>

          ${attState.sourceType === 'my' ? `
            <div class="field">
              <label for="att-asgn">Assigned class / group</label>
              <select id="att-asgn">
                ${myAssignments.length === 0 ? '<option value="">No assignments yet</option>' : ''}
                ${myAssignments.map((a) => {
                  const sObj = (api.state.subjects || []).find((s) => s.SubjectID === a.SubjectID);
                  const lbl = `${sObj ? sObj.Name : a.SubjectID} - ${a.Class || `G${a.Grade} ${a.Group || 'ALL'}`}`;
                  return `<option value="${esc(a.AssignmentID)}">${esc(lbl)}</option>`;
                }).join('')}
              </select>
            </div>
          ` : ''}

          ${attState.sourceType === 'class' ? `
            <div class="field">
              <label for="att-class">Class</label>
              <select id="att-class">
                ${(api.state.classes || []).map((c) => {
                  const lbl = c.ClassName ? `${c.ClassID} (${c.ClassName})` : c.ClassID;
                  return `<option value="${esc(c.ClassID)}">${esc(lbl)}</option>`;
                }).join('')}
              </select>
            </div>
          ` : ''}

          ${attState.sourceType === 'subject' ? `
            <div class="field">
              <label for="att-subj">Subject</label>
              <select id="att-subj">
                ${(api.state.subjects || []).map((s) => `<option value="${esc(s.SubjectID)}">${esc(s.Name)}</option>`).join('')}
              </select>
            </div>
            <div class="field">
              <label for="att-grp">Group (optional)</label>
              <input id="att-grp" class="input" value="${esc(attState.groupCode)}" placeholder="e.g. 01 or Q1">
            </div>
          ` : ''}

          <div class="field">
            <label for="att-month">Month</label>
            <select id="att-month">
              ${MONTHS.map((m) => `<option value="${esc(m)}">${esc(m)}</option>`).join('')}
            </select>
          </div>

          <div class="field">
            <label for="att-cols">Date columns</label>
            <input id="att-cols" class="input" type="number" min="5" max="31" value="${attState.colCount}">
          </div>
        </div>

        <div class="grid grid-4" style="margin-top:10px;">
          <div class="field">
            <label for="att-subj-lbl">Subject header</label>
            <input id="att-subj-lbl" class="input" value="${esc(attState.subjectLabel)}">
          </div>
          <div class="field">
            <label for="att-grade-lbl">Grade header</label>
            <input id="att-grade-lbl" class="input" value="${esc(attState.gradeLabel)}">
          </div>
          <div class="field">
            <label for="att-heading">Semester heading</label>
            <input id="att-heading" class="input" value="${esc(attState.heading)}">
          </div>
          <div class="field">
            <label for="att-teacher-name">Prepared by (optional)</label>
            <input id="att-teacher-name" class="input" value="${esc(attState.teacherName)}" placeholder="Leave blank for signature line">
          </div>
        </div>

        <div class="toolbar" style="margin-top:10px; margin-bottom:0;">
          <label style="display:flex;align-items:center;gap:6px;font-size:0.86rem;">
            <input type="checkbox" id="att-fill-dates" ${attState.fillDates ? 'checked' : ''}>
            Fill date headers automatically (skip holidays and breaks from Calendar)
          </label>
          ${attState.fillDates ? `
            <span class="pill-row">
              ${[1, 2, 3, 4, 5].map((d) => `
                <label style="font-size:0.82rem;display:inline-flex;align-items:center;gap:3px;">
                  <input type="checkbox" class="att-wd" value="${d}" ${attState.weekdays.includes(d) ? 'checked' : ''}>
                  ${WEEKDAYS_SHORT[d]}
                </label>
              `).join('')}
            </span>
          ` : ''}
          <span class="badge badge-muted">${students.length} student(s), ${Math.max(1, Math.ceil(students.length / 30))} page(s)</span>
        </div>
      </div>

      <div class="att-preview-wrap">
        ${previewHtml}
      </div>
    `;

    const selSource = container.querySelector('#att-source');
    selSource.value = attState.sourceType;
    selSource.addEventListener('change', (e) => {
      attState.sourceType = e.target.value;
      renderAttendance(container);
    });

    const selAsgn = container.querySelector('#att-asgn');
    if (selAsgn) {
      selAsgn.value = attState.assignmentId;
      selAsgn.addEventListener('change', (e) => {
        attState.assignmentId = e.target.value;
        const asgn = myAssignments.find((a) => a.AssignmentID === attState.assignmentId);
        if (asgn) {
          const sObj = (api.state.subjects || []).find((s) => s.SubjectID === asgn.SubjectID);
          const cObj = (api.state.classes || []).find((c) => c.ClassID === asgn.Class);
          attState.subjectLabel = sObj ? sObj.Name : asgn.SubjectID;
          attState.gradeLabel = cObj && cObj.ClassName ? `${cObj.Grade} ${cObj.ClassName}` : (asgn.Class || `Grade ${asgn.Grade}`);
        }
        renderAttendance(container);
      });
    }

    const selCls = container.querySelector('#att-class');
    if (selCls) {
      selCls.value = attState.classId;
      selCls.addEventListener('change', (e) => {
        attState.classId = e.target.value;
        const cObj = (api.state.classes || []).find((c) => c.ClassID === attState.classId);
        attState.gradeLabel = cObj && cObj.ClassName ? `${cObj.Grade} ${cObj.ClassName}` : attState.classId;
        renderAttendance(container);
      });
    }

    const selSubj = container.querySelector('#att-subj');
    if (selSubj) {
      selSubj.value = attState.subjectId;
      selSubj.addEventListener('change', (e) => {
        attState.subjectId = e.target.value;
        const sObj = (api.state.subjects || []).find((s) => s.SubjectID === attState.subjectId);
        attState.subjectLabel = sObj ? sObj.Name : attState.subjectId;
        renderAttendance(container);
      });
    }

    const grpInp = container.querySelector('#att-grp');
    if (grpInp) {
      grpInp.addEventListener('change', (e) => {
        attState.groupCode = e.target.value.trim();
        renderAttendance(container);
      });
    }

    const selMonth = container.querySelector('#att-month');
    selMonth.value = attState.month;
    selMonth.addEventListener('change', (e) => {
      attState.month = e.target.value;
      const mIdx = MONTHS.indexOf(attState.month);
      attState.year = mIdx >= 7 ? 2026 : 2027;
      if (!attState.headingEdited) {
        attState.heading = getSemesterHeading(attState.month, 2026);
      }
      renderAttendance(container);
    });

    container.querySelector('#att-cols').addEventListener('change', (e) => {
      attState.colCount = Math.max(5, Math.min(31, Number(e.target.value) || 19));
      renderAttendance(container);
    });
    container.querySelector('#att-subj-lbl').addEventListener('input', (e) => {
      attState.subjectLabel = e.target.value;
    });
    container.querySelector('#att-grade-lbl').addEventListener('input', (e) => {
      attState.gradeLabel = e.target.value;
    });
    container.querySelector('#att-heading').addEventListener('input', (e) => {
      attState.heading = e.target.value;
      attState.headingEdited = true;
    });
    container.querySelector('#att-teacher-name').addEventListener('input', (e) => {
      attState.teacherName = e.target.value;
    });

    container.querySelector('#att-fill-dates').addEventListener('change', (e) => {
      attState.fillDates = e.target.checked;
      renderAttendance(container);
    });
    container.querySelectorAll('.att-wd').forEach((cb) => {
      cb.addEventListener('change', () => {
        attState.weekdays = Array.from(container.querySelectorAll('.att-wd:checked')).map((el) => Number(el.value));
        renderAttendance(container);
      });
    });

    container.querySelector('#att-print-btn').addEventListener('click', async () => {
      const html = buildAttendancePagesHtml(getAttendanceStudents());
      api.printHtml(html, true);
      await api.recordActivity('attendance', `Printed attendance sheet (${attState.subjectLabel}, ${attState.gradeLabel}, ${attState.month})`);
    });

    container.querySelector('#att-xlsx-btn').addEventListener('click', async () => {
      const stus = getAttendanceStudents();
      const branding = api.getBranding();
      const dateCols = getAttendanceDateHeaders();
      const rows = [
        [branding.schoolName || 'INTERNATIONAL ISLAMIC SCHOOL MALAYSIA (SECONDARY)'],
        [attState.heading],
        [`Subject: ${attState.subjectLabel}`, '', `Grade: ${attState.gradeLabel}`, '', `Month: ${attState.month}`],
        [],
        ['No.', 'Name', 'Gender', ...dateCols, 'Total Absence']
      ];
      const totalRows = Math.max(30, stus.length);
      for (let i = 0; i < totalRows; i++) {
        const s = stus[i];
        rows.push([
          i + 1,
          s ? toTitleCaseName(s.Name) : '',
          s ? s.Gender : '',
          ...dateCols.map(() => ''),
          ''
        ]);
      }
      rows.push([]);
      rows.push(['Prepared by:', toTitleCaseName(attState.teacherName), '', 'Checked by:', '', 'Verified by:', '', 'Endorsed by:']);
      rows.push([`${attState.subjectLabel || 'Subject'} Teacher`, '', '', 'Coordinator', '', 'Academic Coordinator', '', 'Principal']);
      const blob = buildXlsxBlob('Attendance', rows);
      api.downloadBlob(blob, `attendance_${attState.gradeLabel.replace(/[^a-z0-9]+/gi, '_')}_${attState.month}.xlsx`);
      await api.recordActivity('attendance', `Exported attendance Excel (${attState.subjectLabel}, ${attState.gradeLabel})`);
    });
  }

  // ==========================================================================
  // 2. ACADEMIC CALENDAR
  // ==========================================================================
  function getEventColor(ev) {
    if (ev.Color) return ev.Color;
    const found = CALENDAR_EVENT_TYPES.find((t) => t.type === ev.Type);
    return found ? found.color : '#94a3b8';
  }

  function getVisibleCalendarEvents() {
    return (api.state.calendar_events || [])
      .filter((ev) => !calState.hiddenTypes.has(ev.Type || 'Other event'))
      .sort((a, b) => String(a.Start).localeCompare(String(b.Start)));
  }

  function eventsOnDate(iso, events) {
    return events.filter((ev) => ev.Start <= iso && (ev.End || ev.Start) >= iso);
  }

  function buildMonthGridHtml(year, monthIdx, events, compact = false) {
    const first = new Date(year, monthIdx, 1);
    const startOffset = (first.getDay() + 6) % 7; // Monday first
    const daysInMonth = new Date(year, monthIdx + 1, 0).getDate();
    const cells = [];

    for (let i = 0; i < startOffset; i++) {
      cells.push(compact ? '<div class="cal-mini-day"></div>' : '<div class="cal-day-cell out-month"></div>');
    }

    for (let d = 1; d <= daysInMonth; d++) {
      const iso = `${year}-${String(monthIdx + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      const dayEvents = eventsOnDate(iso, events);
      if (compact) {
        const bg = dayEvents.length > 0 ? getEventColor(dayEvents[0]) : 'transparent';
        const title = dayEvents.map((e) => e.Title).join('; ');
        cells.push(`<div class="cal-mini-day" style="background:${esc(bg)};" title="${esc(title)}">${d}</div>`);
      } else {
        const chips = dayEvents.map((ev) => {
          const bg = getEventColor(ev);
          return `<div class="cal-event-chip" data-ev-id="${esc(ev.EventID)}" style="background:${esc(bg)};color:#0f172a;" title="${esc(ev.Title)}">${esc(ev.Title)}</div>`;
        }).join('');
        cells.push(`
          <div class="cal-day-cell" data-date="${iso}">
            <div class="cal-day-num">${d}</div>
            ${chips}
          </div>
        `);
      }
    }

    if (compact) {
      return `
        <div class="cal-mini-month">
          <div class="cal-mini-title">${MONTHS[monthIdx]} ${year}</div>
          <div class="cal-mini-days">
            <div>Mo</div><div>Tu</div><div>We</div><div>Th</div><div>Fr</div><div>Sa</div><div>Su</div>
            ${cells.join('')}
          </div>
        </div>
      `;
    }

    return `
      <div class="cal-grid">
        <div class="cal-head-cell">Mon</div>
        <div class="cal-head-cell">Tue</div>
        <div class="cal-head-cell">Wed</div>
        <div class="cal-head-cell">Thu</div>
        <div class="cal-head-cell">Fri</div>
        <div class="cal-head-cell">Sat</div>
        <div class="cal-head-cell">Sun</div>
        ${cells.join('')}
      </div>
    `;
  }

  function openCalendarEventModal(existing, presetDate = '') {
    const isAdmin = api.isAdmin();
    const ev = existing || {
      EventID: `ev-${Date.now()}`,
      Title: '',
      Start: presetDate || `${calState.year}-${String(calState.month + 1).padStart(2, '0')}-01`,
      End: presetDate || `${calState.year}-${String(calState.month + 1).padStart(2, '0')}-01`,
      AllDay: true,
      StartTime: '',
      EndTime: '',
      Type: 'Other event',
      Color: '#94a3b8',
      Notes: '',
      Holiday: false
    };

    const bodyHtml = isAdmin
      ? `
        <div class="grid grid-2">
          <div class="field"><label>Title</label><input id="ev-title" class="input" value="${esc(ev.Title)}"></div>
          <div class="field"><label>Type</label>
            <select id="ev-type">
              ${CALENDAR_EVENT_TYPES.map((t) => `<option value="${esc(t.type)}" ${t.type === ev.Type ? 'selected' : ''}>${esc(t.type)}</option>`).join('')}
            </select>
          </div>
          <div class="field"><label>Start date</label><input id="ev-start" type="date" class="input" value="${esc(ev.Start)}"></div>
          <div class="field"><label>End date</label><input id="ev-end" type="date" class="input" value="${esc(ev.End || ev.Start)}"></div>
          <div class="field"><label>Colour</label><input id="ev-color" type="color" class="input" value="${esc(getEventColor(ev))}"></div>
          <div class="field">
            <label>Options</label>
            <div class="pill-row">
              <label><input id="ev-allday" type="checkbox" ${ev.AllDay !== false ? 'checked' : ''}> All day</label>
              <label><input id="ev-holiday" type="checkbox" ${ev.Holiday ? 'checked' : ''}> Holiday</label>
            </div>
          </div>
          <div class="field"><label>Start time</label><input id="ev-stime" type="time" class="input" value="${esc(ev.StartTime || '')}"></div>
          <div class="field"><label>End time</label><input id="ev-etime" type="time" class="input" value="${esc(ev.EndTime || '')}"></div>
        </div>
        <div class="field" style="margin-top:10px;"><label>Notes</label><textarea id="ev-notes">${esc(ev.Notes || '')}</textarea></div>
      `
      : `
        <p><strong>${esc(ev.Title)}</strong></p>
        <p class="muted">Dates: ${esc(ev.Start)}${ev.End && ev.End !== ev.Start ? ` to ${esc(ev.End)}` : ''}</p>
        <p class="muted">Type: ${esc(ev.Type)}${ev.Holiday ? ' (Holiday / Break)' : ''}</p>
        ${ev.StartTime ? `<p class="muted">Time: ${esc(ev.StartTime)}${ev.EndTime ? ` - ${esc(ev.EndTime)}` : ''}</p>` : ''}
        ${ev.Notes ? `<p>${esc(ev.Notes)}</p>` : ''}
      `;

    api.openModal({
      title: isAdmin ? (existing ? 'Edit Calendar Event' : 'Add Calendar Event') : 'Calendar Event',
      bodyHtml,
      footerButtons: isAdmin
        ? [
            ...(existing
              ? [{
                  label: 'Delete',
                  className: 'btn btn-danger',
                  onClick: async (close) => {
                    await api.data.remove('calendar_events', ev.EventID);
                    await api.refreshTable('calendar_events');
                    await api.recordActivity('other', `Deleted calendar event: ${ev.Title}`);
                    close();
                    api.rerender();
                  }
                }]
              : []),
            {
              label: 'Save event',
              className: 'btn btn-primary',
              onClick: async (close, modalEl) => {
                const title = modalEl.querySelector('#ev-title').value.trim();
                const start = modalEl.querySelector('#ev-start').value;
                if (!title || !start) {
                  api.toast('Title and start date are required.', 'error');
                  return;
                }
                const updated = {
                  EventID: ev.EventID,
                  Title: title,
                  Start: start,
                  End: modalEl.querySelector('#ev-end').value || start,
                  AllDay: modalEl.querySelector('#ev-allday').checked,
                  StartTime: modalEl.querySelector('#ev-stime').value,
                  EndTime: modalEl.querySelector('#ev-etime').value,
                  Type: modalEl.querySelector('#ev-type').value,
                  Color: modalEl.querySelector('#ev-color').value,
                  Holiday: modalEl.querySelector('#ev-holiday').checked,
                  Notes: modalEl.querySelector('#ev-notes').value.trim()
                };
                await api.data.upsert('calendar_events', [updated]);
                await api.refreshTable('calendar_events');
                await api.recordActivity('other', `Saved calendar event: ${updated.Title}`);
                close();
                api.rerender();
              }
            }
          ]
        : [],
      onMount: (modalEl) => {
        const typeEl = modalEl.querySelector('#ev-type');
        const colEl = modalEl.querySelector('#ev-color');
        if (typeEl && colEl) {
          typeEl.addEventListener('change', () => {
            const found = CALENDAR_EVENT_TYPES.find((t) => t.type === typeEl.value);
            if (found) colEl.value = found.color;
          });
        }
      }
    });
  }

  function exportCalendarIcs(events) {
    const lines = [
      'BEGIN:VCALENDAR',
      'VERSION:2.0',
      'PRODID:-//IISM Academic Manager//EN'
    ];
    for (const ev of events) {
      const s = String(ev.Start || '').replace(/-/g, '');
      if (!s) continue;
      const endDate = new Date(`${ev.End || ev.Start}T00:00:00`);
      endDate.setDate(endDate.getDate() + 1);
      const e = endDate.toISOString().slice(0, 10).replace(/-/g, '');
      lines.push('BEGIN:VEVENT');
      lines.push(`UID:${ev.EventID}@iism`);
      lines.push(`DTSTART;VALUE=DATE:${s}`);
      lines.push(`DTEND;VALUE=DATE:${e}`);
      lines.push(`SUMMARY:${ev.Title}`);
      if (ev.Notes) lines.push(`DESCRIPTION:${ev.Notes}`);
      lines.push('END:VEVENT');
    }
    lines.push('END:VCALENDAR');
    api.downloadText(lines.join('\r\n'), 'iism-academic-calendar.ics', 'text/calendar');
  }

  function exportCalendarPng(events) {
    const canvas = document.createElement('canvas');
    canvas.width = 1400;
    canvas.height = 960;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = '#0f172a';
    ctx.font = 'bold 24px Arial';
    ctx.fillText(`IISM Academic Calendar - ${MONTHS[calState.month]} ${calState.year}`, 36, 44);

    const headers = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
    const startX = 36;
    const startY = 70;
    const colW = (canvas.width - 72) / 7;
    const rowH = 140;

    ctx.font = 'bold 14px Arial';
    for (let c = 0; c < 7; c++) {
      ctx.fillStyle = '#f1f5f9';
      ctx.fillRect(startX + c * colW, startY, colW, 32);
      ctx.strokeStyle = '#cbd5e1';
      ctx.strokeRect(startX + c * colW, startY, colW, 32);
      ctx.fillStyle = '#0f172a';
      ctx.fillText(headers[c], startX + c * colW + 10, startY + 21);
    }

    const first = new Date(calState.year, calState.month, 1);
    const offset = (first.getDay() + 6) % 7;
    const days = new Date(calState.year, calState.month + 1, 0).getDate();
    for (let d = 1; d <= days; d++) {
      const idx = offset + d - 1;
      const r = Math.floor(idx / 7);
      const c = idx % 7;
      const x = startX + c * colW;
      const y = startY + 32 + r * rowH;
      ctx.strokeStyle = '#cbd5e1';
      ctx.strokeRect(x, y, colW, rowH);
      ctx.fillStyle = '#0f172a';
      ctx.font = 'bold 13px Arial';
      ctx.fillText(String(d), x + 8, y + 18);

      const iso = `${calState.year}-${String(calState.month + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      const dayEvs = eventsOnDate(iso, events).slice(0, 4);
      dayEvs.forEach((ev, k) => {
        ctx.fillStyle = getEventColor(ev);
        ctx.fillRect(x + 6, y + 26 + k * 24, colW - 12, 20);
        ctx.fillStyle = '#0f172a';
        ctx.font = '11px Arial';
        ctx.fillText(ev.Title.slice(0, 22), x + 10, y + 40 + k * 24);
      });
    }

    canvas.toBlob((blob) => {
      if (blob) api.downloadBlob(blob, `calendar_${calState.year}_${calState.month + 1}.png`);
    });
  }

  function renderCalendar(container) {
    const isAdmin = api.isAdmin();
    const events = getVisibleCalendarEvents();
    const branding = api.getBranding();

    let bodyHtml = '';
    if (calState.view === 'month') {
      bodyHtml = buildMonthGridHtml(calState.year, calState.month, events, false);
    } else if (calState.view === 'week') {
      const start = new Date(`${calState.weekStart}T00:00:00`);
      const rows = [];
      for (let i = 0; i < 7; i++) {
        const dt = new Date(start);
        dt.setDate(start.getDate() + i);
        const iso = dt.toISOString().slice(0, 10);
        const evs = eventsOnDate(iso, events);
        rows.push(`
          <div class="item-card">
            <div style="display:flex;justify-content:space-between;align-items:center;">
              <strong>${WEEKDAYS_SHORT[dt.getDay()]} ${iso}</strong>
              ${isAdmin ? `<button type="button" class="btn btn-sm cal-add-day" data-date="${iso}">Add</button>` : ''}
            </div>
            <div class="pill-row">
              ${evs.length === 0 ? '<span class="muted">No scheduled events</span>' : evs.map((ev) => `
                <span class="badge cal-event-chip" data-ev-id="${esc(ev.EventID)}" style="background:${esc(getEventColor(ev))};color:#0f172a;">${esc(ev.Title)}</span>
              `).join('')}
            </div>
          </div>
        `);
      }
      bodyHtml = `<div class="grid">${rows.join('')}</div>`;
    } else {
      // Academic Year view: Aug 2026 to Aug 2027 (12 or 13 months)
      const monthsList = [];
      for (let i = 0; i < 12; i++) {
        const m = (7 + i) % 12;
        const y = 7 + i >= 12 ? calState.year + 1 : calState.year;
        monthsList.push(buildMonthGridHtml(y, m, events, true));
      }
      bodyHtml = `<div class="cal-year-grid">${monthsList.join('')}</div>`;
    }

    container.innerHTML = `
      <div class="card">
        <div class="card-header">
          <h2 class="card-title">Academic Calendar</h2>
          <div class="toolbar" style="margin:0;">
            <button type="button" class="btn btn-sm ${calState.view === 'month' ? 'btn-primary' : ''}" data-cal-view="month">Month</button>
            <button type="button" class="btn btn-sm ${calState.view === 'week' ? 'btn-primary' : ''}" data-cal-view="week">Week</button>
            <button type="button" class="btn btn-sm ${calState.view === 'year' ? 'btn-primary' : ''}" data-cal-view="year">Year</button>
            ${isAdmin ? '<button type="button" id="cal-add-btn" class="btn btn-primary btn-sm">Add event</button>' : ''}
          </div>
        </div>

        <div class="toolbar">
          ${calState.view === 'month' ? `
            <button type="button" id="cal-prev" class="btn btn-sm">Prev</button>
            <strong>${MONTHS[calState.month]} ${calState.year}</strong>
            <button type="button" id="cal-next" class="btn btn-sm">Next</button>
          ` : calState.view === 'week' ? `
            <button type="button" id="cal-w-prev" class="btn btn-sm">Prev week</button>
            <input id="cal-week-date" type="date" class="input" value="${esc(calState.weekStart)}">
            <button type="button" id="cal-w-next" class="btn btn-sm">Next week</button>
          ` : `
            <button type="button" id="cal-y-prev" class="btn btn-sm">Prev year</button>
            <strong>${calState.year} / ${calState.year + 1}</strong>
            <button type="button" id="cal-y-next" class="btn btn-sm">Next year</button>
          `}

          <button type="button" id="cal-pdf-btn" class="btn btn-sm">Print PDF (Landscape)</button>
          <button type="button" id="cal-png-btn" class="btn btn-sm">Export PNG</button>
          <button type="button" id="cal-csv-btn" class="btn btn-sm">Export CSV</button>
          <button type="button" id="cal-ics-btn" class="btn btn-sm">Export ICS</button>
          ${isAdmin ? `
            <label class="btn btn-sm btn-outline" style="cursor:pointer;">
              Import CSV / ICS
              <input id="cal-import-file" type="file" accept=".csv,.ics" class="hidden">
            </label>
          ` : ''}
        </div>

        <div class="pill-row" style="margin-bottom:12px;">
          ${CALENDAR_EVENT_TYPES.map((t) => {
            const visible = !calState.hiddenTypes.has(t.type);
            return `
              <label class="badge" style="background:${esc(t.color)};color:${esc(t.textColor)};cursor:pointer;">
                <input type="checkbox" class="cal-legend-cb" value="${esc(t.type)}" ${visible ? 'checked' : ''} style="margin-right:4px;">
                ${esc(t.type)}
              </label>
            `;
          }).join('')}
        </div>

        ${bodyHtml}
      </div>
    `;

    container.querySelectorAll('[data-cal-view]').forEach((btn) => {
      btn.addEventListener('click', () => {
        calState.view = btn.dataset.calView;
        renderCalendar(container);
      });
    });

    const prev = container.querySelector('#cal-prev');
    const next = container.querySelector('#cal-next');
    if (prev) prev.addEventListener('click', () => {
      calState.month -= 1;
      if (calState.month < 0) { calState.month = 11; calState.year -= 1; }
      renderCalendar(container);
    });
    if (next) next.addEventListener('click', () => {
      calState.month += 1;
      if (calState.month > 11) { calState.month = 0; calState.year += 1; }
      renderCalendar(container);
    });

    const wPrev = container.querySelector('#cal-w-prev');
    const wNext = container.querySelector('#cal-w-next');
    const wInp = container.querySelector('#cal-week-date');
    if (wPrev) wPrev.addEventListener('click', () => {
      const d = new Date(`${calState.weekStart}T00:00:00`);
      d.setDate(d.getDate() - 7);
      calState.weekStart = d.toISOString().slice(0, 10);
      renderCalendar(container);
    });
    if (wNext) wNext.addEventListener('click', () => {
      const d = new Date(`${calState.weekStart}T00:00:00`);
      d.setDate(d.getDate() + 7);
      calState.weekStart = d.toISOString().slice(0, 10);
      renderCalendar(container);
    });
    if (wInp) wInp.addEventListener('change', (e) => {
      calState.weekStart = e.target.value;
      renderCalendar(container);
    });

    const yPrev = container.querySelector('#cal-y-prev');
    const yNext = container.querySelector('#cal-y-next');
    if (yPrev) yPrev.addEventListener('click', () => { calState.year -= 1; renderCalendar(container); });
    if (yNext) yNext.addEventListener('click', () => { calState.year += 1; renderCalendar(container); });

    container.querySelectorAll('.cal-legend-cb').forEach((cb) => {
      cb.addEventListener('change', () => {
        if (cb.checked) calState.hiddenTypes.delete(cb.value);
        else calState.hiddenTypes.add(cb.value);
        renderCalendar(container);
      });
    });

    const addBtn = container.querySelector('#cal-add-btn');
    if (addBtn) addBtn.addEventListener('click', () => openCalendarEventModal(null));

    container.querySelectorAll('.cal-event-chip').forEach((chip) => {
      chip.addEventListener('click', (e) => {
        e.stopPropagation();
        const ev = (api.state.calendar_events || []).find((x) => x.EventID === chip.dataset.evId);
        if (ev) openCalendarEventModal(ev);
      });
    });

    if (isAdmin) {
      container.querySelectorAll('.cal-day-cell[data-date], .cal-add-day[data-date]').forEach((el) => {
        el.addEventListener('click', () => openCalendarEventModal(null, el.dataset.date));
      });
    }

    container.querySelector('#cal-csv-btn').addEventListener('click', () => {
      const rows = [
        ['Title', 'Start', 'End', 'Start Time', 'End Time', 'Type', 'Colour', 'Holiday', 'Notes'],
        ...events.map((ev) => [ev.Title, ev.Start, ev.End, ev.StartTime, ev.EndTime, ev.Type, getEventColor(ev), ev.Holiday ? 'true' : 'false', ev.Notes])
      ];
      api.downloadText(toCsv(rows), 'iism-academic-calendar.csv', 'text/csv');
    });

    container.querySelector('#cal-ics-btn').addEventListener('click', () => exportCalendarIcs(events));
    container.querySelector('#cal-png-btn').addEventListener('click', () => exportCalendarPng(events));

    container.querySelector('#cal-pdf-btn').addEventListener('click', () => {
      const logoSrc = branding.logoDataUrl || 'icons/icon-192.png';
      const monthsHtml = [];
      for (let i = 0; i < 12; i++) {
        const m = (7 + i) % 12;
        const y = 7 + i >= 12 ? calState.year + 1 : calState.year;
        monthsHtml.push(buildMonthGridHtml(y, m, events, true));
      }
      const listRows = events.map((ev) => `
        <tr>
          <td>${esc(ev.Start)}</td>
          <td>${esc(ev.End || ev.Start)}</td>
          <td>${esc(ev.Title)}</td>
          <td>${esc(ev.Type)}</td>
          <td>${ev.Holiday ? 'Yes' : 'No'}</td>
        </tr>
      `).join('');

      const html = `
        <div class="print-landscape-doc page-break">
          <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:8px;">
            <img src="${esc(logoSrc)}" style="height:38px;" alt="Logo">
            <div style="text-align:center;">
              <div style="font-weight:700;font-size:15px;">${esc(branding.schoolName || 'INTERNATIONAL ISLAMIC SCHOOL MALAYSIA (SECONDARY)')}</div>
              <div style="font-size:12px;">ACADEMIC CALENDAR ${calState.year}/${calState.year + 1}</div>
            </div>
            <div style="width:60px;"></div>
          </div>
          <div class="cal-year-grid" style="grid-template-columns:repeat(4,1fr);gap:6px;">${monthsHtml.join('')}</div>
        </div>
        <div class="print-landscape-doc">
          <h3 style="margin:0 0 8px;">Calendar Events List (${events.length})</h3>
          <table class="data-table" style="font-size:10px;">
            <thead><tr><th>Start</th><th>End</th><th>Title</th><th>Type</th><th>Holiday</th></tr></thead>
            <tbody>${listRows}</tbody>
          </table>
        </div>
      `;
      api.printHtml(html, true);
    });

    const impInp = container.querySelector('#cal-import-file');
    if (impInp) {
      impInp.addEventListener('change', async (e) => {
        const file = e.target.files[0];
        if (!file) return;
        const text = await file.text();
        let imported = [];
        if (file.name.toLowerCase().endsWith('.ics')) {
          imported = parseIcsEvents(text);
        } else {
          const rows = parseCsv(text);
          if (rows.length < 2) {
            api.toast('CSV has no event rows.', 'error');
            return;
          }
          const hdr = rows[0].map((h) => String(h || '').trim().toLowerCase());
          const col = (...names) => hdr.findIndex((h) => names.some((n) => h === n));
          const iTitle = col('title', 'subject');
          const iStart = col('start', 'start date');
          const iEnd = col('end', 'end date');
          const iST = col('start time');
          const iET = col('end time');
          const iType = col('type');
          const iColor = col('colour', 'color');
          const iHol = col('holiday');
          const iNotes = col('notes', 'description');
          const iAllDay = col('all day event', 'allday');

          if (iTitle < 0 || iStart < 0) {
            api.toast('CSV must include Title (or Subject) and Start (or Start Date) columns.', 'error');
            return;
          }
          for (let i = 1; i < rows.length; i++) {
            const r = rows[i];
            const title = String(r[iTitle] || '').trim();
            const start = parseGoogleOrCsvDate(r[iStart]);
            if (!title || !start) continue;
            const end = iEnd >= 0 ? (parseGoogleOrCsvDate(r[iEnd]) || start) : start;
            const type = iType >= 0 && r[iType] ? r[iType].trim() : 'Other event';
            const typeDef = CALENDAR_EVENT_TYPES.find((t) => t.type.toLowerCase() === type.toLowerCase());
            const hol = iHol >= 0 ? /true|yes|1/i.test(String(r[iHol])) : false;
            imported.push({
              EventID: `imp-${start}-${i}-${Date.now()}`,
              Title: title,
              Start: start,
              End: end,
              AllDay: iAllDay >= 0 ? !/false|0|no/i.test(String(r[iAllDay])) : !(iST >= 0 && r[iST]),
              StartTime: iST >= 0 ? String(r[iST] || '').trim() : '',
              EndTime: iET >= 0 ? String(r[iET] || '').trim() : '',
              Type: typeDef ? typeDef.type : 'Other event',
              Color: iColor >= 0 && r[iColor] ? r[iColor].trim() : (typeDef ? typeDef.color : '#94a3b8'),
              Holiday: hol,
              Notes: iNotes >= 0 ? String(r[iNotes] || '').trim() : ''
            });
          }
        }
        if (imported.length === 0) {
          api.toast('No valid events found in file.', 'error');
          return;
        }
        await api.data.upsert('calendar_events', imported);
        await api.refreshTable('calendar_events');
        await api.recordActivity('other', `Imported ${imported.length} calendar events`);
        api.toast(`Imported ${imported.length} calendar event(s).`, 'ok');
        renderCalendar(container);
      });
    }
  }

  // ==========================================================================
  // 3. ACTIVITY LOG (Admin only, on-demand load)
  // ==========================================================================
  function getFilteredLogEntries() {
    return (logState.entries || []).filter((e) => {
      if (logState.filterWho && e.who !== logState.filterWho) return false;
      if (logState.filterKind && e.kind !== logState.filterKind) return false;
      if (logState.filterText) {
        const q = logState.filterText.toLowerCase();
        if (!String(e.text).toLowerCase().includes(q) && !String(e.who).toLowerCase().includes(q)) return false;
      }
      return true;
    });
  }

  function renderActivityLog(container) {
    if (!api.isAdmin()) {
      container.innerHTML = '<div class="card">Sign in as admin to view the activity log.</div>';
      return;
    }

    const filtered = getFilteredLogEntries();
    const byPerson = new Map();
    for (const e of logState.entries) {
      if (!byPerson.has(e.who)) {
        byPerson.set(e.who, {
          who: e.who,
          actions: 0,
          subjects: 0,
          enrolments: 0,
          timetable: 0,
          attendance: 0,
          other: 0,
          lastActive: e.created_at
        });
      }
      const p = byPerson.get(e.who);
      p.actions += 1;
      if (['subjects', 'enrolments', 'timetable', 'attendance'].includes(e.kind)) p[e.kind] += 1;
      else p.other += 1;
      if (String(e.created_at) > String(p.lastActive)) p.lastActive = e.created_at;
    }

    const peopleList = Array.from(byPerson.keys()).sort();

    container.innerHTML = `
      <div class="card">
        <div class="card-header">
          <h2 class="card-title">Activity Log (On-Demand)</h2>
          <div class="toolbar" style="margin:0;">
            <select id="log-limit">
              <option value="50" ${logState.limit === 50 ? 'selected' : ''}>Newest 50</option>
              <option value="100" ${logState.limit === 100 ? 'selected' : ''}>Newest 100</option>
              <option value="300" ${logState.limit === 300 ? 'selected' : ''}>Newest 300</option>
            </select>
            <button type="button" id="log-load-btn" class="btn btn-primary">Load</button>
            <button type="button" id="log-csv-btn" class="btn btn-outline" ${filtered.length === 0 ? 'disabled' : ''}>Download CSV</button>
            <button type="button" id="log-del-btn" class="btn btn-danger" ${filtered.length === 0 ? 'disabled' : ''}>Delete shown entries</button>
          </div>
        </div>
        <p class="muted">Loaded only when you press Load to keep database egress low.</p>

        ${!logState.loaded ? '<p class="muted">No entries loaded yet. Choose a limit and press Load.</p>' : `
          <h3 style="margin:12px 0 8px;font-size:0.95rem;">Summary per person</h3>
          <div class="table-wrap" style="margin-bottom:14px;">
            <table class="data-table">
              <thead>
                <tr><th>Person</th><th>Actions</th><th>Subjects</th><th>Enrolments</th><th>Timetable</th><th>Attendance</th><th>Other</th><th>Last active</th></tr>
              </thead>
              <tbody>
                ${Array.from(byPerson.values()).map((p) => `
                  <tr>
                    <td><strong>${esc(p.who)}</strong></td>
                    <td>${p.actions}</td>
                    <td>${p.subjects}</td>
                    <td>${p.enrolments}</td>
                    <td>${p.timetable}</td>
                    <td>${p.attendance}</td>
                    <td>${p.other}</td>
                    <td>${esc(String(p.lastActive).replace('T', ' ').slice(0, 19))}</td>
                  </tr>
                `).join('') || '<tr><td colspan="8" class="muted">No activity records found.</td></tr>'}
              </tbody>
            </table>
          </div>

          <div class="toolbar">
            <select id="log-f-who">
              <option value="">All people</option>
              ${peopleList.map((w) => `<option value="${esc(w)}" ${logState.filterWho === w ? 'selected' : ''}>${esc(w)}</option>`).join('')}
            </select>
            <select id="log-f-kind">
              <option value="">All kinds</option>
              ${['subjects', 'enrolments', 'timetable', 'attendance', 'other'].map((k) => `<option value="${k}" ${logState.filterKind === k ? 'selected' : ''}>${k}</option>`).join('')}
            </select>
            <input id="log-f-text" class="input" placeholder="Filter details..." value="${esc(logState.filterText)}">
          </div>

          <div class="table-wrap">
            <table class="data-table">
              <thead><tr><th>Time</th><th>Who</th><th>Role</th><th>Kind</th><th>Details</th></tr></thead>
              <tbody>
                ${filtered.map((e) => `
                  <tr>
                    <td>${esc(String(e.created_at).replace('T', ' ').slice(0, 19))}</td>
                    <td>${esc(e.who)}</td>
                    <td>${esc(e.role)}</td>
                    <td><span class="badge badge-muted">${esc(e.kind)}</span></td>
                    <td>${esc(e.text)}</td>
                  </tr>
                `).join('') || '<tr><td colspan="5" class="muted">No matching entries.</td></tr>'}
              </tbody>
            </table>
          </div>
        `}
      </div>
    `;

    container.querySelector('#log-limit').addEventListener('change', (e) => {
      logState.limit = Number(e.target.value) || 50;
    });

    container.querySelector('#log-load-btn').addEventListener('click', async () => {
      logState.entries = await api.data.load('activity_log', { limit: logState.limit });
      logState.loaded = true;
      renderActivityLog(container);
    });

    const fWho = container.querySelector('#log-f-who');
    if (fWho) fWho.addEventListener('change', (e) => { logState.filterWho = e.target.value; renderActivityLog(container); });
    const fKind = container.querySelector('#log-f-kind');
    if (fKind) fKind.addEventListener('change', (e) => { logState.filterKind = e.target.value; renderActivityLog(container); });
    const fText = container.querySelector('#log-f-text');
    if (fText) fText.addEventListener('input', (e) => { logState.filterText = e.target.value; });

    container.querySelector('#log-csv-btn').addEventListener('click', () => {
      const rows = [
        ['Time', 'Who', 'Role', 'Kind', 'Details'],
        ...filtered.map((e) => [e.created_at, e.who, e.role, e.kind, e.text])
      ];
      api.downloadText(toCsv(rows), 'activity-log.csv', 'text/csv');
    });

    container.querySelector('#log-del-btn').addEventListener('click', async () => {
      const ids = filtered.map((e) => e.id).filter(Boolean);
      if (ids.length === 0) return;
      if (!window.confirm(`Delete ${ids.length} shown activity log entries?`)) return;
      await api.data.deleteActivityLogEntries(ids);
      logState.entries = logState.entries.filter((e) => !ids.includes(e.id));
      renderActivityLog(container);
    });
  }

  return {
    renderAttendance,
    renderCalendar,
    renderActivityLog
  };
}
