// Pure business logic for IISM Academic Manager (no DOM dependencies)

export const TEACHING_ROLES = ['TEACHER', 'TEACHER AL', 'COORDINATOR', 'HEAD OF IISM AL'];

export const SUBJECTS_NO_EXAM_PAPERS = new Set(['Quran', "Iqra'", 'Tahfiz', 'Physical Education']);

export const IE_REMOVED_SUBJECTS = [
  'History',
  'Arabic Foreign Language',
  'Islamic History',
  'English First Language',
  'English Second Language'
];

export const IE_ADDED_SUBJECTS = [
  'IE - Grammar',
  'IE - Listening',
  'IE - Reading'
];

export const LOWER_CORE_SUBJECTS = [
  'Islamic Studies',
  'Islamic History',
  'Mathematics',
  'Science',
  'ICT',
  'Geography',
  'History',
  'Art',
  'Physical Education'
];

export const LOWER_QURAN_TRACK = ['Quran', "Iqra'", 'Tahfiz'];
export const LOWER_LANGUAGE_TRACK = ['Arabic Foreign Language', 'Malay Non Native', 'Malay Native', 'French'];
export const LOWER_ENGLISH_TRACK = ['English First Language', 'English Second Language'];

export const UPPER_SCIENCE_CORE = [
  'Quran',
  'Islamic Studies',
  'Mathematics',
  'ICT',
  'Biology',
  'Chemistry',
  'Physics'
];

export const UPPER_HUMANITIES_CORE = [
  'Quran',
  'Islamic Studies',
  'Mathematics',
  'ICT',
  'Environmental Management'
];

export const UPPER_LANGUAGE_TRACK = ['Arabic Foreign Language', 'Malay Non Native', 'French'];
export const UPPER_ENGLISH_TRACK = ['English First Language', 'English Second Language'];
export const UPPER_SCIENCE_ELECTIVE = ['Business Studies', 'Add Math', 'Art'];
export const UPPER_HUM_ELECTIVE_1 = ['Geography', 'Business Studies', 'Add Math', 'Art'];
export const UPPER_HUM_ELECTIVE_2 = ['History', 'Accounting'];

export const TIMETABLE_DAYS = [
  { code: 'Mo', label: 'Monday' },
  { code: 'Tu', label: 'Tuesday' },
  { code: 'We', label: 'Wednesday' },
  { code: 'Th', label: 'Thursday' },
  { code: 'Fr', label: 'Friday' }
];

export const TIMETABLE_PERIODS = [
  { period: 0, time: '8:30 - 8:45', friTime: '', isBreak: false },
  { period: 1, time: '8:45 - 9:45', friTime: '9:15 - 9:45', isBreak: false },
  { period: 2, time: '9:45 - 10:45', friTime: '9:45 - 10:15', isBreak: false },
  { period: 3, time: '10:45 - 11:15', friTime: '10:15 - 10:45', isBreakMonThu: true },
  { period: 4, time: '11:15 - 12:15', friTime: '', isBreakFri: true },
  { period: 5, time: '12:15 - 13:15', friTime: '11:15 - 11:45', isBreak: false },
  { period: 6, time: '13:15 - 14:15', friTime: '11:45 - 12:15', isBreak: false },
  { period: 7, time: '14:15 - 15:15', friTime: '12:15 - 12:45', isBreakMonThu: true },
  { period: 8, time: '15:15 - 16:15', friTime: '', isBreak: false },
  { period: 9, time: '16:15 - 16:30', friTime: '', isBreak: false }
];

export const CALENDAR_EVENT_TYPES = [
  { type: 'Public holiday', color: '#fde047', textColor: '#1f2937' },
  { type: 'Beginning of term', color: '#f472b6', textColor: '#1f2937' },
  { type: 'MTP', color: '#38bdf8', textColor: '#0f172a' },
  { type: 'Exam related period', color: '#c4b5fd', textColor: '#1f2937' },
  { type: 'Term or semester break', color: '#84cc16', textColor: '#1f2937' },
  { type: 'Sports', color: '#ef4444', textColor: '#ffffff' },
  { type: 'Awards day', color: '#fbbf24', textColor: '#1f2937' },
  { type: 'Other event', color: '#94a3b8', textColor: '#0f172a' }
];

export function normalizeStream(raw, grade = 7) {
  const s = String(raw || '').trim();
  if (/humanities/i.test(s) || /ghazali/i.test(s)) return 'Humanities';
  if (/science/i.test(s)) return 'Science';
  if (/lower/i.test(s)) return 'Lower';
  return Number(grade) <= 9 ? 'Lower' : '';
}

export function normalizeClassId(rawClassId, knownClasses = []) {
  const raw = String(rawClassId || '').trim().toUpperCase();
  if (!raw) return '';
  if (knownClasses && knownClasses.length > 0) {
    if (knownClasses.includes(raw)) return raw;
    const stripped = raw.replace(/^(\d{1,2})A([FGR])$/, '$1$2');
    if (knownClasses.includes(stripped)) return stripped;
    const expanded = raw.replace(/^(\d{1,2})([FGR])$/, '$1A$2');
    if (knownClasses.includes(expanded)) return expanded;
  }
  return raw.replace(/^(\d{1,2})A([FGR])$/, '$1$2');
}

export function gradeFromClass(classId) {
  const m = String(classId || '').trim().match(/^(\d{1,2})/);
  return m ? Number(m[1]) : 7;
}

export function sectionFromClass(classId) {
  const m = String(classId || '').trim().match(/^\d{1,2}(.+)$/);
  return m ? m[1].toUpperCase() : '';
}

export function defaultOfferedGrades(subjectName) {
  const n = String(subjectName || '').trim();
  if (['Science', 'Islamic History', 'IE - Grammar', 'IE - Listening', 'IE - Reading', "Iqra'", 'Tahfiz'].includes(n)) {
    return [7, 8, 9];
  }
  if (['Biology', 'Chemistry', 'Physics', 'Environmental Management', 'Business Studies', 'Accounting', 'Add Math'].includes(n)) {
    return [10, 11];
  }
  return [7, 8, 9, 10, 11];
}

export function getSubjectOfferedGrades(subject) {
  if (subject && Array.isArray(subject.OfferedGrades) && subject.OfferedGrades.length > 0) {
    return subject.OfferedGrades.map(Number);
  }
  return defaultOfferedGrades(subject ? subject.Name : '');
}

export function isSubjectOfferedTo(subject, grade, classId = '') {
  const g = Number(grade);
  const grades = getSubjectOfferedGrades(subject);
  if (!grades.includes(g)) return false;
  if (classId && Array.isArray(subject.OfferedClasses) && subject.OfferedClasses.length > 0) {
    const norm = normalizeClassId(classId, subject.OfferedClasses);
    return subject.OfferedClasses.map((c) => normalizeClassId(c)).includes(norm);
  }
  return true;
}

export function isTeachingRole(role) {
  return TEACHING_ROLES.includes(String(role || '').trim().toUpperCase());
}

export function applyIntensiveEnglishRule(enrolledSubjects = {}) {
  const next = { ...(enrolledSubjects || {}) };
  for (const subj of IE_REMOVED_SUBJECTS) {
    delete next[subj];
  }
  for (const subj of IE_ADDED_SUBJECTS) {
    if (!next[subj]) next[subj] = '01';
  }
  return next;
}

export function getStreamCoreSubjects(grade, stream) {
  const g = Number(grade);
  const st = normalizeStream(stream, g);
  if (g <= 9) return LOWER_CORE_SUBJECTS.slice();
  if (st === 'Science') return UPPER_SCIENCE_CORE.slice();
  if (st === 'Humanities') return UPPER_HUMANITIES_CORE.slice();
  return [];
}

export function autoAssignStreamCore(student, stream, groupCode = '01') {
  const g = Number(student.Grade || gradeFromClass(student.Class));
  const st = normalizeStream(stream || student.Stream, g);
  let next = { ...(student.EnrolledSubjects || {}) };
  const core = getStreamCoreSubjects(g, st);
  for (const subj of core) {
    if (!next[subj]) next[subj] = groupCode;
  }
  if (g <= 9 && student.IntensiveEnglish) {
    next = applyIntensiveEnglishRule(next);
  }
  return next;
}

export function evaluateStudentCurriculum(student) {
  const g = Number(student.Grade || gradeFromClass(student.Class));
  const st = normalizeStream(student.Stream, g);
  const enrolled = student.EnrolledSubjects || {};
  const takenNames = Object.keys(enrolled).filter((k) => enrolled[k] !== '' && enrolled[k] != null);
  const hasApprovedException = Boolean(String(student.SubjectOverrideNotes || '').trim());

  const missingRequired = [];
  const standardSet = new Set();

  if (g <= 9) {
    const isIE = Boolean(student.IntensiveEnglish);
    const requiredCore = isIE
      ? LOWER_CORE_SUBJECTS.filter((s) => s !== 'History' && s !== 'Islamic History')
      : LOWER_CORE_SUBJECTS;

    for (const c of requiredCore) {
      standardSet.add(c);
      if (!takenNames.includes(c)) missingRequired.push(`Missing core: ${c}`);
    }

    if (isIE) {
      for (const ieSubj of IE_ADDED_SUBJECTS) {
        standardSet.add(ieSubj);
        if (!takenNames.includes(ieSubj)) missingRequired.push(`Missing IE subject: ${ieSubj}`);
      }
    }

    const quranMatches = LOWER_QURAN_TRACK.filter((s) => takenNames.includes(s));
    if (quranMatches.length === 0) missingRequired.push('Missing Quran track (Quran / Iqra\' / Tahfiz)');
    if (quranMatches.length > 0) standardSet.add(quranMatches[0]);

    if (!isIE) {
      const langMatches = LOWER_LANGUAGE_TRACK.filter((s) => takenNames.includes(s));
      if (langMatches.length === 0) missingRequired.push('Missing Language track');
      if (langMatches.length > 0) standardSet.add(langMatches[0]);

      const engMatches = LOWER_ENGLISH_TRACK.filter((s) => takenNames.includes(s));
      if (engMatches.length === 0) missingRequired.push('Missing English track');
      if (engMatches.length > 0) standardSet.add(engMatches[0]);
    } else {
      const langMatches = LOWER_LANGUAGE_TRACK.filter((s) => s !== 'Arabic Foreign Language' && takenNames.includes(s));
      if (langMatches.length > 0) standardSet.add(langMatches[0]);
    }
  } else {
    if (st === 'Science') {
      for (const c of UPPER_SCIENCE_CORE) {
        standardSet.add(c);
        if (!takenNames.includes(c)) missingRequired.push(`Missing core: ${c}`);
      }
      const langMatches = UPPER_LANGUAGE_TRACK.filter((s) => takenNames.includes(s));
      if (langMatches.length === 0) missingRequired.push('Missing Language choice');
      if (langMatches.length > 0) standardSet.add(langMatches[0]);

      const engMatches = UPPER_ENGLISH_TRACK.filter((s) => takenNames.includes(s));
      if (engMatches.length === 0) missingRequired.push('Missing English choice');
      if (engMatches.length > 0) standardSet.add(engMatches[0]);

      const elecMatches = UPPER_SCIENCE_ELECTIVE.filter((s) => takenNames.includes(s));
      if (elecMatches.length === 0) missingRequired.push('Missing Science elective');
      if (elecMatches.length > 0) standardSet.add(elecMatches[0]);
    } else if (st === 'Humanities') {
      for (const c of UPPER_HUMANITIES_CORE) {
        standardSet.add(c);
        if (!takenNames.includes(c)) missingRequired.push(`Missing core: ${c}`);
      }
      const langMatches = UPPER_LANGUAGE_TRACK.filter((s) => takenNames.includes(s));
      if (langMatches.length === 0) missingRequired.push('Missing Language choice');
      if (langMatches.length > 0) standardSet.add(langMatches[0]);

      const engMatches = UPPER_ENGLISH_TRACK.filter((s) => takenNames.includes(s));
      if (engMatches.length === 0) missingRequired.push('Missing English choice');
      if (engMatches.length > 0) standardSet.add(engMatches[0]);

      const e1Matches = UPPER_HUM_ELECTIVE_1.filter((s) => takenNames.includes(s));
      if (e1Matches.length === 0) missingRequired.push('Missing Humanities elective 1');
      if (e1Matches.length > 0) standardSet.add(e1Matches[0]);

      const e2Matches = UPPER_HUM_ELECTIVE_2.filter((s) => takenNames.includes(s));
      if (e2Matches.length === 0) missingRequired.push('Missing Humanities elective 2');
      if (e2Matches.length > 0) standardSet.add(e2Matches[0]);
    } else {
      missingRequired.push('Stream not assigned (Science or Humanities)');
      for (const c of UPPER_HUMANITIES_CORE) {
        if (takenNames.includes(c)) standardSet.add(c);
      }
    }
  }

  const extraSubjects = takenNames.filter((s) => !standardSet.has(s));
  return {
    standardSubjects: Array.from(standardSet),
    extraSubjects,
    missingRequired,
    hasApprovedException,
    isFlagged: missingRequired.length > 0 && !hasApprovedException
  };
}

export function getTeacherNameMap(staffList) {
  const map = new Map();
  for (const s of staffList || []) {
    if (s.TeacherCode) map.set(s.TeacherCode, s.Name || s.TeacherCode);
  }
  return map;
}

export function resolveStudentSubjectTeacher(student, subjectName, subjectsList, assignmentsList, staffList) {
  const subjectObj = (subjectsList || []).find((s) => s.Name === subjectName);
  const groupCode = student.EnrolledSubjects ? student.EnrolledSubjects[subjectName] : '';
  const teacherMap = getTeacherNameMap(staffList);
  const grade = Number(student.Grade || gradeFromClass(student.Class));
  const cls = normalizeClassId(student.Class);

  if (subjectObj) {
    const active = (assignmentsList || []).filter((a) => !a.removed && a.SubjectID === subjectObj.SubjectID && Number(a.Grade) === grade);
    const classMatch = active.find((a) => normalizeClassId(a.Class) === cls);
    if (classMatch) {
      return {
        teacherCode: classMatch.TeacherCode,
        teacherName: teacherMap.get(classMatch.TeacherCode) || classMatch.TeacherCode,
        venue: classMatch.Venue || cls
      };
    }
    const wholeGradeMatch = active.find((a) => !a.Class && String(a.Group || '').toUpperCase() === 'ALL');
    if (wholeGradeMatch) {
      return {
        teacherCode: wholeGradeMatch.TeacherCode,
        teacherName: teacherMap.get(wholeGradeMatch.TeacherCode) || wholeGradeMatch.TeacherCode,
        venue: wholeGradeMatch.Venue || ''
      };
    }
    if (groupCode) {
      const groupMatch = active.find((a) => !a.Class && String(a.Group || '').toUpperCase() === String(groupCode).toUpperCase());
      if (groupMatch) {
        return {
          teacherCode: groupMatch.TeacherCode,
          teacherName: teacherMap.get(groupMatch.TeacherCode) || groupMatch.TeacherCode,
          venue: groupMatch.Venue || ''
        };
      }
    }
  }
  return { teacherCode: '', teacherName: '', venue: '' };
}

export function computeTeacherWorkload(staffList, studentsList, assignmentsList, subjectsList) {
  const subjById = new Map((subjectsList || []).map((s) => [s.SubjectID, s]));
  const active = (assignmentsList || []).filter((a) => !a.removed);
  const byTeacher = new Map();

  for (const s of staffList || []) {
    if (!isTeachingRole(s.Role)) continue;
    byTeacher.set(s.TeacherCode, {
      TeacherCode: s.TeacherCode,
      Name: s.Name,
      Role: s.Role,
      units: 0,
      studentIds: new Set(),
      assignments: []
    });
  }

  for (const a of active) {
    if (!byTeacher.has(a.TeacherCode)) {
      byTeacher.set(a.TeacherCode, {
        TeacherCode: a.TeacherCode,
        Name: a.TeacherCode,
        Role: 'TEACHER',
        units: 0,
        studentIds: new Set(),
        assignments: []
      });
    }
    const rec = byTeacher.get(a.TeacherCode);
    rec.units += 1;
    rec.assignments.push(a);

    const subj = subjById.get(a.SubjectID);
    const subjName = subj ? subj.Name : '';
    const g = Number(a.Grade);

    for (const stu of studentsList || []) {
      if (Number(stu.Grade) !== g) continue;
      if (a.Class) {
        if (normalizeClassId(stu.Class) === normalizeClassId(a.Class)) {
          if (!subjName || !stu.EnrolledSubjects || stu.EnrolledSubjects[subjName] || a.SubjectID === 'PE') {
            rec.studentIds.add(stu.StudentID);
          }
        }
      } else if (String(a.Group || '').toUpperCase() === 'ALL') {
        rec.studentIds.add(stu.StudentID);
      } else if (a.Group && subjName && stu.EnrolledSubjects && String(stu.EnrolledSubjects[subjName] || '').toUpperCase() === String(a.Group).toUpperCase()) {
        rec.studentIds.add(stu.StudentID);
      }
    }
  }

  return Array.from(byTeacher.values())
    .map((r) => ({
      TeacherCode: r.TeacherCode,
      Name: r.Name,
      Role: r.Role,
      units: r.units,
      uniqueStudents: r.studentIds.size
    }))
    .sort((a, b) => b.uniqueStudents - a.uniqueStudents || b.units - a.units || a.TeacherCode.localeCompare(b.TeacherCode));
}

export function parseTimeMinutes(hhmm) {
  const m = String(hhmm || '').trim().match(/^(\d{1,2}):(\d{2})$/);
  if (!m) return null;
  return Number(m[1]) * 60 + Number(m[2]);
}

export function timesOverlap(startA, endA, startB, endB) {
  const sa = parseTimeMinutes(startA);
  const ea = parseTimeMinutes(endA);
  const sb = parseTimeMinutes(startB);
  const eb = parseTimeMinutes(endB);
  if (sa == null || ea == null || sb == null || eb == null) return false;
  return sa < eb && sb < ea;
}

export function matchStudentsForExam({ grade, subjectName, selectedClasses = [], selectedGroups = [], students = [] }) {
  const g = Number(grade);
  const classSet = new Set((selectedClasses || []).map((c) => normalizeClassId(c)));
  const groupSet = new Set((selectedGroups || []).map((grp) => String(grp).toUpperCase()));

  return (students || [])
    .filter((stu) => {
      if (Number(stu.Grade) !== g) return false;
      if (classSet.size > 0 && !classSet.has(normalizeClassId(stu.Class))) return false;
      const enrolled = stu.EnrolledSubjects || {};
      const grp = enrolled[subjectName];
      if (!grp) return false;
      if (groupSet.size > 0 && !groupSet.has(String(grp).toUpperCase())) return false;
      return true;
    })
    .sort((a, b) => String(a.Class).localeCompare(String(b.Class)) || String(a.Name).localeCompare(String(b.Name)))
    .map((stu) => stu.StudentID);
}

export function detectExamConflicts(candidateExam, allExams = [], venues = [], classes = [], students = []) {
  const warnings = [];
  const venueId = candidateExam.VenueID || '';
  let venueCap = null;
  const venueObj = (venues || []).find((v) => v.VenueID === venueId);
  if (venueObj) {
    venueCap = Number(venueObj.SeatingCapacity);
  } else {
    const clsObj = (classes || []).find((c) => c.ClassID === venueId);
    if (clsObj) {
      venueCap = clsObj.Capacity != null
        ? Number(clsObj.Capacity)
        : (students || []).filter((s) => normalizeClassId(s.Class) === clsObj.ClassID).length;
    }
  }

  const enrolledCount = (candidateExam.AssignedStudentIDs || []).length;
  if (venueCap != null && enrolledCount > venueCap) {
    warnings.push(`Venue capacity exceeded (${enrolledCount} enrolled vs ${venueCap} seats in ${venueId}).`);
  }

  const others = (allExams || []).filter(
    (e) => e.ExamID !== candidateExam.ExamID && e.Date && e.Date === candidateExam.Date &&
      timesOverlap(candidateExam.StartTime, candidateExam.EndTime, e.StartTime, e.EndTime)
  );

  const candInvs = new Set(candidateExam.InvigilatorTeacherCodes || []);
  const candStudents = new Set(candidateExam.AssignedStudentIDs || []);

  for (const other of others) {
    if (venueId && other.VenueID === venueId) {
      warnings.push(`Venue clash with ${other.SubjectID} (${other.PaperName || `Grade ${other.Grade}`}) in ${venueId}.`);
    }
    const invClashes = (other.InvigilatorTeacherCodes || []).filter((t) => candInvs.has(t));
    if (invClashes.length > 0) {
      warnings.push(`Invigilator clash (${invClashes.join(', ')}) with ${other.SubjectID} Grade ${other.Grade}.`);
    }
    const stuClashes = (other.AssignedStudentIDs || []).filter((id) => candStudents.has(id));
    if (stuClashes.length > 0) {
      warnings.push(`${stuClashes.length} student time clash(es) with ${other.SubjectID} Grade ${other.Grade}.`);
    }
  }

  return { warnings, venueCap, enrolledCount };
}

export function findCommonFreePeriods(teacherCodes = [], timetableRows = []) {
  const codes = teacherCodes.filter(Boolean).slice(0, 5);
  if (codes.length === 0) return [];
  const busySet = new Set();
  for (const row of timetableRows || []) {
    if (!codes.includes(row.TeacherCode)) continue;
    if (Array.isArray(row.Entries) && row.Entries.length > 0) {
      busySet.add(`${row.Day}|${row.Period}`);
    }
  }
  const free = [];
  for (const day of TIMETABLE_DAYS) {
    for (const p of TIMETABLE_PERIODS) {
      if (day.code === 'Fr' && !p.friTime) continue;
      if (day.code !== 'Fr' && p.isBreakMonThu) continue;
      if (day.code === 'Fr' && p.isBreakFri) continue;
      if (p.period === 0 || p.period === 9) continue;
      if (!busySet.has(`${day.code}|${p.period}`)) {
        free.push({
          Day: day.code,
          DayLabel: day.label,
          Period: p.period,
          Time: day.code === 'Fr' ? p.friTime : p.time
        });
      }
    }
  }
  return free;
}

export function findVenueConflicts(timetableRows = []) {
  const map = new Map();
  const conflicts = [];
  for (const row of timetableRows || []) {
    for (const entry of row.Entries || []) {
      const venue = String(entry.venue || '').trim();
      if (!venue) continue;
      const key = `${row.Day}|${row.Period}|${venue.toUpperCase()}`;
      if (!map.has(key)) map.set(key, []);
      map.get(key).push({ TeacherCode: row.TeacherCode, SubjectID: entry.subjectId, Target: entry.target });
    }
  }
  for (const [key, list] of map.entries()) {
    const teachers = new Set(list.map((x) => x.TeacherCode));
    if (teachers.size > 1) {
      const [Day, Period, Venue] = key.split('|');
      conflicts.push({ Day, Period: Number(Period), Venue, Teachers: Array.from(teachers) });
    }
  }
  return conflicts;
}

export function toCsvCell(val) {
  const s = val == null ? '' : String(val);
  if (/[",\r\n]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

export function toCsvRow(arr) {
  return (arr || []).map(toCsvCell).join(',');
}

export function toCsv(rows) {
  return (rows || []).map(toCsvRow).join('\r\n');
}

export function parseCsv(text) {
  const rows = [];
  let row = [];
  let cell = '';
  let inQuotes = false;
  const src = String(text || '').replace(/^\uFEFF/, '');
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (inQuotes) {
      if (ch === '"') {
        if (src[i + 1] === '"') {
          cell += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        cell += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(cell);
      cell = '';
    } else if (ch === '\r') {
      if (src[i + 1] === '\n') i += 1;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else if (ch === '\n') {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else {
      cell += ch;
    }
  }
  if (cell.length > 0 || row.length > 0) {
    row.push(cell);
    rows.push(row);
  }
  return rows;
}

export function toTitleCaseName(str) {
  return String(str || '')
    .trim()
    .toLowerCase()
    .replace(/\b([a-z])/g, (m, c) => c.toUpperCase())
    .replace(/\bBin\b/g, 'Bin')
    .replace(/\bBinti\b/g, 'Binti')
    .replace(/\bBt\b/g, 'Bt');
}
