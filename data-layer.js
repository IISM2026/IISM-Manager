// Unified Data Layer: Supabase (live) + Demo Mode (in-memory) + IndexedDB Offline Cache

import { supabase, isSupabaseConfigured, ADMIN_EMAIL } from './supabase-config.js';
import { SAMPLE_DATA } from './sample-data.js';
import { normalizeClassId, normalizeStream, gradeFromClass } from './rules-engine.js';

const IDB_NAME = 'iism-academic-manager-cache';
const IDB_STORE = 'tables';
const IDB_VERSION = 1;
const CHUNK_SIZE = 500;
const PAGE_SIZE = 500;

export const REALTIME_TABLES = new Set([
  'students',
  'teaching_assignments',
  'timetable',
  'exam_timetable'
]);

const PK_BY_TABLE = {
  staff: 'TeacherCode',
  classes: 'ClassID',
  subjects: 'SubjectID',
  students: 'StudentID',
  teaching_assignments: 'AssignmentID',
  venues: 'VenueID',
  exam_timetable: 'ExamID',
  timetable: 'SlotID',
  calendar_events: 'EventID',
  settings: 'key',
  activity_log: 'id'
};

const DB_PK_BY_TABLE = {
  staff: 'teacher_code',
  classes: 'class_id',
  subjects: 'subject_id',
  students: 'student_id',
  teaching_assignments: 'assignment_id',
  venues: 'venue_id',
  exam_timetable: 'exam_id',
  timetable: 'slot_id',
  calendar_events: 'event_id',
  settings: 'key',
  activity_log: 'id'
};

const PUBLIC_COLUMNS = {
  staff: 'teacher_code,name,role,updated_at',
  students: 'student_id,name,gender,class,grade,stream,intensive_english,enrolled_subjects,subject_override_notes,sport_house,club,nationality,props,updated_at',
  classes: 'class_id,class_name,grade,section,stream,homeroom_teacher_code,capacity,updated_at',
  subjects: 'subject_id,name,groups,exam_papers,offered_grades,offered_classes,whole_grade,updated_at',
  teaching_assignments: 'assignment_id,teacher_code,subject_id,grade,class,group_code,venue,notes,removed,updated_at',
  venues: 'venue_id,name,seating_capacity,updated_at',
  exam_timetable: 'exam_id,subject_id,paper_name,grade,exam_date,start_time,end_time,venue_id,invigilator_teacher_codes,assigned_student_ids,updated_at',
  timetable: 'slot_id,teacher_code,day,period,entries,updated_at',
  calendar_events: 'event_id,title,start_date,end_date,all_day,start_time,end_time,type,color,notes,holiday,updated_at',
  settings: 'key,value,updated_at'
};

const ADMIN_COLUMNS = {
  ...PUBLIC_COLUMNS,
  activity_log: 'id,who,role,kind,text,created_at'
};

function deepClone(val) {
  return JSON.parse(JSON.stringify(val));
}

export function fromDbRow(table, row) {
  if (!row) return null;
  switch (table) {
    case 'staff':
      return {
        TeacherCode: row.teacher_code,
        Name: row.name,
        TeacherID: row.teacher_id || '',
        Role: row.role
      };
    case 'classes':
      return {
        ClassID: row.class_id,
        ClassName: row.class_name || '',
        Grade: Number(row.grade),
        Section: row.section || '',
        Stream: row.stream || '',
        HomeroomTeacherCode: row.homeroom_teacher_code || '',
        Capacity: row.capacity == null ? null : Number(row.capacity)
      };
    case 'subjects':
      return {
        SubjectID: row.subject_id,
        Name: row.name,
        Groups: row.groups || {},
        ExamPapers: row.exam_papers || {},
        OfferedGrades: Array.isArray(row.offered_grades) ? row.offered_grades.map(Number) : [],
        OfferedClasses: Array.isArray(row.offered_classes) ? row.offered_classes : [],
        WholeGrade: Boolean(row.whole_grade)
      };
    case 'students':
      return {
        StudentID: row.student_id,
        Name: row.name,
        Gender: row.gender,
        Class: row.class,
        Grade: Number(row.grade),
        Stream: row.stream || '',
        IntensiveEnglish: Boolean(row.intensive_english),
        BirthDate: row.birth_date || '',
        EnrolledSubjects: row.enrolled_subjects || {},
        SubjectOverrideNotes: row.subject_override_notes || '',
        SportHouse: row.sport_house || '',
        Club: row.club || '',
        Nationality: row.nationality || '',
        Props: row.props || {}
      };
    case 'teaching_assignments':
      return {
        AssignmentID: row.assignment_id,
        TeacherCode: row.teacher_code,
        SubjectID: row.subject_id,
        Grade: Number(row.grade),
        Class: row.class || '',
        Group: row.group_code || '',
        Venue: row.venue || '',
        Notes: row.notes || '',
        removed: Boolean(row.removed)
      };
    case 'venues':
      return {
        VenueID: row.venue_id,
        Name: row.name,
        SeatingCapacity: Number(row.seating_capacity || 30)
      };
    case 'exam_timetable':
      return {
        ExamID: row.exam_id,
        SubjectID: row.subject_id,
        PaperName: row.paper_name || '',
        Grade: Number(row.grade),
        Date: row.exam_date || '',
        StartTime: row.start_time || '',
        EndTime: row.end_time || '',
        VenueID: row.venue_id || '',
        InvigilatorTeacherCodes: Array.isArray(row.invigilator_teacher_codes) ? row.invigilator_teacher_codes : [],
        AssignedStudentIDs: Array.isArray(row.assigned_student_ids) ? row.assigned_student_ids : []
      };
    case 'timetable':
      return {
        SlotID: row.slot_id,
        TeacherCode: row.teacher_code,
        Day: row.day,
        Period: Number(row.period),
        Entries: Array.isArray(row.entries) ? row.entries : []
      };
    case 'calendar_events':
      return {
        EventID: row.event_id,
        Title: row.title,
        Start: row.start_date,
        End: row.end_date || row.start_date,
        AllDay: row.all_day !== false,
        StartTime: row.start_time || '',
        EndTime: row.end_time || '',
        Type: row.type || 'Other event',
        Color: row.color || '',
        Notes: row.notes || '',
        Holiday: Boolean(row.holiday)
      };
    case 'settings':
      return {
        key: row.key,
        value: row.value || {}
      };
    case 'activity_log':
      return {
        id: row.id,
        who: row.who,
        role: row.role || '',
        kind: row.kind || 'other',
        text: row.text,
        created_at: row.created_at
      };
    default:
      return row;
  }
}

export function toDbRow(table, obj) {
  if (!obj) return null;
  switch (table) {
    case 'staff':
      return {
        teacher_code: String(obj.TeacherCode || '').trim(),
        name: String(obj.Name || '').trim(),
        role: String(obj.Role || 'TEACHER').trim()
      };
    case 'classes':
      return {
        class_id: normalizeClassId(obj.ClassID),
        class_name: String(obj.ClassName || '').trim(),
        grade: Number(obj.Grade || gradeFromClass(obj.ClassID)),
        section: String(obj.Section || '').trim(),
        stream: normalizeStream(obj.Stream, obj.Grade),
        homeroom_teacher_code: String(obj.HomeroomTeacherCode || '').trim(),
        capacity: obj.Capacity == null || obj.Capacity === '' ? null : Number(obj.Capacity)
      };
    case 'subjects':
      return {
        subject_id: String(obj.SubjectID || '').trim().toUpperCase(),
        name: String(obj.Name || '').trim(),
        groups: obj.Groups || {},
        exam_papers: obj.ExamPapers || {},
        offered_grades: (obj.OfferedGrades || []).map(Number),
        offered_classes: obj.OfferedClasses || [],
        whole_grade: Boolean(obj.WholeGrade)
      };
    case 'students':
      return {
        student_id: String(obj.StudentID || '').trim(),
        name: String(obj.Name || '').trim(),
        gender: String(obj.Gender || 'M').trim().toUpperCase(),
        class: normalizeClassId(obj.Class),
        grade: Number(obj.Grade || gradeFromClass(obj.Class)),
        stream: normalizeStream(obj.Stream, obj.Grade || gradeFromClass(obj.Class)),
        intensive_english: Boolean(obj.IntensiveEnglish),
        enrolled_subjects: obj.EnrolledSubjects || {},
        subject_override_notes: String(obj.SubjectOverrideNotes || '').trim(),
        sport_house: String(obj.SportHouse || '').trim(),
        club: String(obj.Club || '').trim(),
        nationality: String(obj.Nationality || '').trim(),
        props: obj.Props || {}
      };
    case 'teaching_assignments': {
      const cls = obj.Class ? normalizeClassId(obj.Class) : '';
      const grp = String(obj.Group || '').trim();
      const aid = obj.AssignmentID || `${obj.TeacherCode}|${obj.SubjectID}|${obj.Grade}|${cls}|${grp}`;
      return {
        assignment_id: aid,
        teacher_code: String(obj.TeacherCode || '').trim(),
        subject_id: String(obj.SubjectID || '').trim().toUpperCase(),
        grade: Number(obj.Grade),
        class: cls,
        group_code: grp,
        venue: String(obj.Venue || '').trim(),
        notes: String(obj.Notes || '').trim(),
        removed: Boolean(obj.removed)
      };
    }
    case 'venues':
      return {
        venue_id: String(obj.VenueID || '').trim(),
        name: String(obj.Name || obj.VenueID || '').trim(),
        seating_capacity: Number(obj.SeatingCapacity || 30)
      };
    case 'exam_timetable':
      return {
        exam_id: String(obj.ExamID || '').trim(),
        subject_id: String(obj.SubjectID || '').trim().toUpperCase(),
        paper_name: String(obj.PaperName || '').trim(),
        grade: Number(obj.Grade),
        exam_date: String(obj.Date || '').trim(),
        start_time: String(obj.StartTime || '').trim(),
        end_time: String(obj.EndTime || '').trim(),
        venue_id: String(obj.VenueID || '').trim(),
        invigilator_teacher_codes: obj.InvigilatorTeacherCodes || [],
        assigned_student_ids: obj.AssignedStudentIDs || []
      };
    case 'timetable': {
      const sid = obj.SlotID || `${obj.TeacherCode}|${obj.Day}|${obj.Period}`;
      return {
        slot_id: sid,
        teacher_code: String(obj.TeacherCode || '').trim(),
        day: obj.Day,
        period: Number(obj.Period),
        entries: Array.isArray(obj.Entries) ? obj.Entries : []
      };
    }
    case 'calendar_events':
      return {
        event_id: String(obj.EventID || '').trim(),
        title: String(obj.Title || '').trim(),
        start_date: String(obj.Start || '').trim(),
        end_date: String(obj.End || obj.Start || '').trim(),
        all_day: obj.AllDay !== false,
        start_time: String(obj.StartTime || '').trim(),
        end_time: String(obj.EndTime || '').trim(),
        type: String(obj.Type || 'Other event').trim(),
        color: String(obj.Color || '').trim(),
        notes: String(obj.Notes || '').trim(),
        holiday: Boolean(obj.Holiday)
      };
    case 'settings':
      return {
        key: obj.key,
        value: obj.value || {}
      };
    case 'activity_log':
      return {
        who: String(obj.who || '').trim(),
        role: String(obj.role || '').trim(),
        kind: String(obj.kind || 'other').trim(),
        text: String(obj.text || '').trim()
      };
    default:
      return obj;
  }
}

export function formatFriendlyError(err) {
  if (!err) return 'Something went wrong.';
  const msg = String(err.message || err.error_description || err.details || err);
  if (/row-level security|permission denied|not allowed|insufficient_privilege|42501/i.test(msg)) {
    return 'Sign in as admin to do this.';
  }
  if (/invalid teacher code|passcode/i.test(msg)) {
    return 'Teacher code or TeacherID passcode is incorrect.';
  }
  if (/failed to fetch|network|offline|load failed|fetch/i.test(msg)) {
    return 'Cannot reach Supabase right now. Check your connection or whether the Free project is paused.';
  }
  return msg;
}

function openIdb() {
  return new Promise((resolve) => {
    if (typeof indexedDB === 'undefined') {
      resolve(null);
      return;
    }
    try {
      const req = indexedDB.open(IDB_NAME, IDB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(IDB_STORE)) {
          db.createObjectStore(IDB_STORE, { keyPath: 'table' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch (e) {
      resolve(null);
    }
  });
}

async function readIdbSnapshot(table) {
  const db = await openIdb();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, 'readonly');
      const req = tx.objectStore(IDB_STORE).get(table);
      req.onsuccess = () => resolve(req.result ? req.result.rows : null);
      req.onerror = () => resolve(null);
    } catch (e) {
      resolve(null);
    }
  });
}

async function writeIdbSnapshot(table, rows) {
  const db = await openIdb();
  if (!db) return;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).put({ table, rows, savedAt: Date.now() });
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch (e) {
      resolve();
    }
  });
}

function makeInitialDemoMemory() {
  return {
    staff: deepClone(SAMPLE_DATA.staff || []),
    classes: deepClone(SAMPLE_DATA.classes || []),
    subjects: deepClone(SAMPLE_DATA.subjects || []),
    students: deepClone(SAMPLE_DATA.students || []),
    teaching_assignments: deepClone(SAMPLE_DATA.teaching_assignments || []),
    venues: deepClone(SAMPLE_DATA.venues || []),
    timetable: deepClone(SAMPLE_DATA.timetable || []),
    exam_timetable: deepClone(SAMPLE_DATA.exam_timetable || []),
    calendar_events: deepClone(SAMPLE_DATA.calendar_events || []),
    settings: [
      { key: 'branding', value: deepClone(SAMPLE_DATA.settings.branding) },
      { key: 'visibility', value: deepClone(SAMPLE_DATA.settings.visibility) }
    ],
    activity_log: []
  };
}


// Private columns (TeacherID passcode, BirthDate) live in admin-only tables.
const PRIVATE_TABLES = {
  staff: { table: 'staff_private', pk: 'teacher_code', field: 'teacher_id', objPk: 'TeacherCode', objField: 'TeacherID' },
  students: { table: 'student_private', pk: 'student_id', field: 'birth_date', objPk: 'StudentID', objField: 'BirthDate' }
};

export function createDataLayer({ onToast } = {}) {
  const demoMode = !isSupabaseConfigured();
  let memory = demoMode ? makeInitialDemoMemory() : {};
  let isAdminSession = false;
  let adminEmail = '';
  const activeChannels = new Map();
  const privateCache = { staff: new Map(), students: new Map() };

  function notifyError(err) {
    const text = formatFriendlyError(err);
    if (onToast) onToast(text, 'error');
    return text;
  }

  async function initAuth() {
    if (demoMode) return { demoMode: true, isAdmin: false, email: '' };
    try {
      const { data } = await supabase.auth.getSession();
      const user = data?.session?.user || null;
      if (user) {
        await verifyAdminFromUser(user);
      }
    } catch (err) {
      notifyError(err);
    }
    return { demoMode: false, isAdmin: isAdminSession, email: adminEmail };
  }

  async function verifyAdminFromUser(user) {
    if (!user || !user.email) {
      isAdminSession = false;
      adminEmail = '';
      return false;
    }
    try {
      const { data, error } = await supabase.rpc('is_admin');
      if (error) {
        isAdminSession = ADMIN_EMAIL && user.email.toLowerCase() === ADMIN_EMAIL.toLowerCase();
      } else {
        isAdminSession = Boolean(data);
      }
      adminEmail = isAdminSession ? user.email : '';
      return isAdminSession;
    } catch (e) {
      isAdminSession = false;
      adminEmail = '';
      return false;
    }
  }

  function onAuthChange(cb) {
    if (demoMode || !supabase) return () => {};
    const { data } = supabase.auth.onAuthStateChange(async (_event, session) => {
      const user = session?.user || null;
      await verifyAdminFromUser(user);
      cb({ isAdmin: isAdminSession, email: adminEmail, user });
    });
    return () => data.subscription.unsubscribe();
  }

  async function signInAdminGoogle() {
    if (demoMode) {
      isAdminSession = true;
      adminEmail = 'demo-admin@iism.local';
      return { isAdmin: true, email: adminEmail };
    }
    const redirectTo = window.location.origin + window.location.pathname;
    const { error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo }
    });
    if (error) throw new Error(notifyError(error));
    return null;
  }

  async function signOutAdmin() {
    if (demoMode) {
      isAdminSession = false;
      adminEmail = '';
      return;
    }
    await supabase.auth.signOut();
    isAdminSession = false;
    adminEmail = '';
  }

  async function loadCachedSnapshot(table) {
    if (demoMode) return deepClone(memory[table] || []);
    return await readIdbSnapshot(table);
  }

  async function mergePrivate(table, items) {
    const cfg = PRIVATE_TABLES[table];
    const cache = privateCache[table];
    cache.clear();
    let from = 0;
    while (true) {
      const { data, error } = await supabase
        .from(cfg.table)
        .select(`${cfg.pk},${cfg.field}`)
        .order(cfg.pk, { ascending: true })
        .range(from, from + PAGE_SIZE - 1);
      if (error) throw error;
      for (const r of data || []) cache.set(r[cfg.pk], r[cfg.field] || '');
      if (!data || data.length < PAGE_SIZE) break;
      from += PAGE_SIZE;
    }
    for (const it of items) it[cfg.objField] = cache.get(it[cfg.objPk]) || '';
  }

  async function load(table, opts = {}) {
    if (demoMode) {
      let rows = deepClone(memory[table] || []);
      if (table === 'activity_log') {
        rows.sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)));
        if (opts.limit) rows = rows.slice(0, Number(opts.limit));
      }
      return rows;
    }

    const cols = isAdminSession ? ADMIN_COLUMNS[table] : PUBLIC_COLUMNS[table];
    if (!cols) return [];

    try {
      if (table === 'activity_log') {
        const limit = Number(opts.limit || 50);
        const { data, error } = await supabase
          .from('activity_log')
          .select(cols)
          .order('created_at', { ascending: false })
          .limit(limit);
        if (error) throw error;
        return (data || []).map((r) => fromDbRow(table, r));
      }

      const all = [];
      let from = 0;
      const pkCol = DB_PK_BY_TABLE[table];
      while (true) {
        let q = supabase.from(table).select(cols);
        if (pkCol) q = q.order(pkCol, { ascending: true });
        q = q.range(from, from + PAGE_SIZE - 1);
        const { data, error } = await q;
        if (error) throw error;
        const batch = (data || []).map((r) => fromDbRow(table, r));
        all.push(...batch);
        if (batch.length < PAGE_SIZE) break;
        from += PAGE_SIZE;
      }
      // Offline snapshot keeps public fields only (no passcodes or birth dates on the device).
      writeIdbSnapshot(table, all.map((r) => ({ ...r, TeacherID: undefined, BirthDate: undefined })));
      if (isAdminSession && PRIVATE_TABLES[table]) {
        await mergePrivate(table, all);
      }
      return all;
    } catch (err) {
      const cached = await readIdbSnapshot(table);
      if (cached && cached.length > 0) {
        if (onToast) onToast(`Showing offline cached ${table}.`, 'info');
        return cached;
      }
      notifyError(err);
      throw err;
    }
  }

  function subscribe(table, callback) {
    if (demoMode || !supabase || !REALTIME_TABLES.has(table)) return () => {};
    if (activeChannels.has(table)) {
      return activeChannels.get(table).unsub;
    }
    const pkField = PK_BY_TABLE[table];
    const channel = supabase
      .channel(`rt-${table}`)
      .on('postgres_changes', { event: '*', schema: 'public', table }, (payload) => {
        if (payload.eventType === 'DELETE') {
          const oldMapped = fromDbRow(table, payload.old);
          callback({ type: 'DELETE', key: oldMapped ? oldMapped[pkField] : payload.old?.[DB_PK_BY_TABLE[table]] });
        } else {
          const row = fromDbRow(table, payload.new);
          const cfg = PRIVATE_TABLES[table];
          if (cfg && isAdminSession) row[cfg.objField] = privateCache[table].get(row[cfg.objPk]) || '';
          callback({ type: payload.eventType, row });
        }
      })
      .subscribe();

    const unsub = () => {
      try {
        supabase.removeChannel(channel);
      } catch (e) {
        // Ignore cleanup error
      }
      activeChannels.delete(table);
    };
    activeChannels.set(table, { channel, unsub });
    return unsub;
  }

  function unsubscribeAll() {
    for (const entry of activeChannels.values()) {
      try {
        supabase.removeChannel(entry.channel);
      } catch (e) {
        // Ignore
      }
    }
    activeChannels.clear();
  }

  async function upsert(table, rows, onProgress) {
    const list = Array.isArray(rows) ? rows : [rows];
    if (list.length === 0) return [];
    const pkField = PK_BY_TABLE[table];

    if (demoMode) {
      const target = memory[table] || (memory[table] = []);
      for (const item of list) {
        const mapped = deepClone(item);
        const idx = target.findIndex((x) => x[pkField] === mapped[pkField]);
        if (idx >= 0) target[idx] = mapped;
        else target.push(mapped);
      }
      if (onProgress) onProgress(list.length, list.length);
      return list;
    }

    const dbRows = list.map((r) => toDbRow(table, r));
    const dbPk = DB_PK_BY_TABLE[table];
    const out = [];
    for (let i = 0; i < dbRows.length; i += CHUNK_SIZE) {
      const chunk = dbRows.slice(i, i + CHUNK_SIZE);
      const { data, error } = await supabase
        .from(table)
        .upsert(chunk, { onConflict: dbPk })
        .select();
      if (error) {
        notifyError(error);
        throw error;
      }
      for (const r of data || []) out.push(fromDbRow(table, r));
      if (onProgress) onProgress(Math.min(i + chunk.length, dbRows.length), dbRows.length);
    }
    const cfg = PRIVATE_TABLES[table];
    if (cfg) {
      const privRows = list
        .filter((r) => String(r[cfg.objField] || '').trim() !== '')
        .map((r) => ({ [cfg.pk]: String(r[cfg.objPk]).trim(), [cfg.field]: String(r[cfg.objField]).trim() }));
      for (let i = 0; i < privRows.length; i += CHUNK_SIZE) {
        const { error } = await supabase
          .from(cfg.table)
          .upsert(privRows.slice(i, i + CHUNK_SIZE), { onConflict: cfg.pk });
        if (error) {
          notifyError(error);
          throw error;
        }
      }
      for (const r of privRows) privateCache[table].set(r[cfg.pk], r[cfg.field]);
      for (const o of out) o[cfg.objField] = privateCache[table].get(o[cfg.objPk]) || '';
    }
    return out;
  }

  async function remove(table, key) {
    const pkField = PK_BY_TABLE[table];
    if (demoMode) {
      memory[table] = (memory[table] || []).filter((x) => String(x[pkField]) !== String(key));
      return true;
    }
    const dbPk = DB_PK_BY_TABLE[table];
    const { error } = await supabase.from(table).delete().eq(dbPk, key);
    if (error) {
      notifyError(error);
      throw error;
    }
    return true;
  }

  async function batch(ops = []) {
    const results = [];
    for (const op of ops) {
      if (op.type === 'upsert') {
        results.push(await upsert(op.table, op.rows));
      } else if (op.type === 'remove') {
        results.push(await remove(op.table, op.key));
      }
    }
    return results;
  }

  async function logAdminActivity(kind, text) {
    const entry = {
      who: adminEmail || 'Admin',
      role: 'ADMIN',
      kind: kind || 'other',
      text,
      created_at: new Date().toISOString()
    };
    if (demoMode) {
      entry.id = (memory.activity_log.length || 0) + 1;
      memory.activity_log.unshift(entry);
      return entry;
    }
    const { error } = await supabase.from('activity_log').insert(toDbRow('activity_log', entry));
    if (error) {
      // Non-fatal if activity log insert fails
      console.warn('Activity log error:', error);
    }
    return entry;
  }

  async function teacherLogin(code, pass) {
    if (!code || !pass) return false;
    if (demoMode) {
      const found = (memory.staff || []).find(
        (s) =>
          s.TeacherCode.toLowerCase() === String(code).trim().toLowerCase() &&
          s.TeacherID &&
          s.TeacherID.toLowerCase() === String(pass).trim().toLowerCase()
      );
      if (!found) return false;
      const r = String(found.Role || '').toUpperCase();
      return ['TEACHER', 'TEACHER AL', 'COORDINATOR', 'HEAD OF IISM AL'].includes(r);
    }
    const { data, error } = await supabase.rpc('teacher_login', {
      p_code: String(code).trim(),
      p_pass: String(pass).trim()
    });
    if (error) {
      notifyError(error);
      return false;
    }
    return Boolean(data);
  }

  async function teacherUpsertAssignment(code, pass, payload) {
    if (demoMode) {
      const ok = await teacherLogin(code, pass);
      if (!ok) throw new Error('Invalid teacher code or TeacherID passcode');
      const aid = payload.AssignmentID || `${code}|${payload.SubjectID}|${payload.Grade}|${payload.Class || ''}|${payload.Group || ''}`;
      const row = {
        AssignmentID: aid,
        TeacherCode: code,
        SubjectID: payload.SubjectID,
        Grade: Number(payload.Grade),
        Class: payload.Class || '',
        Group: payload.Group || '',
        Venue: payload.Venue || '',
        Notes: payload.Notes || '',
        removed: Boolean(payload.removed)
      };
      await upsert('teaching_assignments', [row]);
      memory.activity_log.unshift({
        id: memory.activity_log.length + 1,
        who: code,
        role: 'TEACHER',
        kind: 'subjects',
        text: row.removed ? `Removed assignment ${row.SubjectID} Grade ${row.Grade}` : `Saved assignment ${row.SubjectID} Grade ${row.Grade}`,
        created_at: new Date().toISOString()
      });
      return row;
    }
    const { data, error } = await supabase.rpc('teacher_upsert_assignment', {
      p_code: code,
      p_pass: pass,
      p_subject_id: payload.SubjectID,
      p_grade: Number(payload.Grade),
      p_class: payload.Class || '',
      p_group: payload.Group || '',
      p_venue: payload.Venue || '',
      p_notes: payload.Notes || '',
      p_removed: Boolean(payload.removed)
    });
    if (error) {
      notifyError(error);
      throw error;
    }
    return data;
  }

  async function teacherUpsertTimetableSlot(code, pass, day, period, entries) {
    if (demoMode) {
      const ok = await teacherLogin(code, pass);
      if (!ok) throw new Error('Invalid teacher code or TeacherID passcode');
      const row = {
        SlotID: `${code}|${day}|${period}`,
        TeacherCode: code,
        Day: day,
        Period: Number(period),
        Entries: entries || []
      };
      await upsert('timetable', [row]);
      memory.activity_log.unshift({
        id: memory.activity_log.length + 1,
        who: code,
        role: 'TEACHER',
        kind: 'timetable',
        text: `Updated timetable slot ${day} P${period}`,
        created_at: new Date().toISOString()
      });
      return row;
    }
    const { data, error } = await supabase.rpc('teacher_upsert_timetable_slot', {
      p_code: code,
      p_pass: pass,
      p_day: day,
      p_period: Number(period),
      p_entries: entries || []
    });
    if (error) {
      notifyError(error);
      throw error;
    }
    return data;
  }

  async function teacherUpdateStudentSubject(code, pass, studentId, subjectName, groupCode) {
    if (demoMode) {
      const ok = await teacherLogin(code, pass);
      if (!ok) throw new Error('Invalid teacher code or TeacherID passcode');
      const stu = (memory.students || []).find((s) => s.StudentID === studentId);
      if (!stu) throw new Error('Student not found');
      const next = { ...(stu.EnrolledSubjects || {}) };
      if (groupCode) next[subjectName] = groupCode;
      else delete next[subjectName];
      stu.EnrolledSubjects = next;
      memory.activity_log.unshift({
        id: memory.activity_log.length + 1,
        who: code,
        role: 'TEACHER',
        kind: 'enrolments',
        text: groupCode ? `Enrolled ${studentId} in ${subjectName} (${groupCode})` : `Unenrolled ${studentId} from ${subjectName}`,
        created_at: new Date().toISOString()
      });
      return next;
    }
    const { data, error } = await supabase.rpc('teacher_update_student_subject', {
      p_code: code,
      p_pass: pass,
      p_student_id: studentId,
      p_subject_name: subjectName,
      p_group_code: groupCode || ''
    });
    if (error) {
      notifyError(error);
      throw error;
    }
    return data;
  }

  async function teacherLogActivity(code, pass, kind, text) {
    if (demoMode) {
      const ok = await teacherLogin(code, pass);
      if (!ok) return;
      memory.activity_log.unshift({
        id: memory.activity_log.length + 1,
        who: code,
        role: 'TEACHER',
        kind: kind || 'other',
        text,
        created_at: new Date().toISOString()
      });
      return;
    }
    const { error } = await supabase.rpc('teacher_log_activity', {
      p_code: code,
      p_pass: pass,
      p_kind: kind || 'other',
      p_text: text
    });
    if (error) console.warn('teacherLogActivity failed:', error);
  }

  async function seedSampleData(onProgress) {
    const tablesOrder = [
      'staff',
      'classes',
      'subjects',
      'venues',
      'students',
      'teaching_assignments',
      'timetable',
      'exam_timetable',
      'calendar_events'
    ];
    let step = 0;
    for (const t of tablesOrder) {
      step += 1;
      const rows = SAMPLE_DATA[t] || [];
      if (onProgress) onProgress(`Seeding ${t} (${rows.length} rows) [${step}/${tablesOrder.length}]`);
      await upsert(t, rows);
    }
    const settingsRows = [
      { key: 'branding', value: SAMPLE_DATA.settings.branding },
      { key: 'visibility', value: SAMPLE_DATA.settings.visibility }
    ];
    await upsert('settings', settingsRows);
    await logAdminActivity('other', 'Seeded sample data into database');
  }

  async function clearAllTables(onProgress) {
    // Skips activity_log intentionally
    const tablesOrder = [
      'exam_timetable',
      'timetable',
      'teaching_assignments',
      'students',
      'subjects',
      'classes',
      'venues',
      'calendar_events',
      'staff'
    ];
    if (demoMode) {
      for (const t of tablesOrder) memory[t] = [];
      return;
    }
    for (let i = 0; i < tablesOrder.length; i++) {
      const t = tablesOrder[i];
      if (onProgress) onProgress(`Clearing ${t} (${i + 1}/${tablesOrder.length})`);
      const dbPk = DB_PK_BY_TABLE[t];
      const { error } = await supabase.from(t).delete().neq(dbPk, '__never__');
      if (error) {
        notifyError(error);
        throw error;
      }
    }
    await logAdminActivity('other', 'Cleared academic tables (activity log preserved)');
  }

  async function deleteActivityLogEntries(ids = []) {
    if (!ids || ids.length === 0) return;
    if (demoMode) {
      const set = new Set(ids);
      memory.activity_log = (memory.activity_log || []).filter((x) => !set.has(x.id));
      return;
    }
    for (let i = 0; i < ids.length; i += CHUNK_SIZE) {
      const chunk = ids.slice(i, i + CHUNK_SIZE);
      const { error } = await supabase.from('activity_log').delete().in('id', chunk);
      if (error) {
        notifyError(error);
        throw error;
      }
    }
  }

  return {
    demoMode,
    get isAdmin() {
      return isAdminSession;
    },
    get adminEmail() {
      return adminEmail;
    },
    initAuth,
    onAuthChange,
    signInAdminGoogle,
    signOutAdmin,
    loadCachedSnapshot,
    load,
    subscribe,
    unsubscribeAll,
    upsert,
    remove,
    batch,
    logAdminActivity,
    teacherLogin,
    teacherUpsertAssignment,
    teacherUpsertTimetableSlot,
    teacherUpdateStudentSubject,
    teacherLogActivity,
    seedSampleData,
    clearAllTables,
    deleteActivityLogEntries
  };
}
