// Pure-JS CSV and Excel (.xlsx) Importer (no external build or CDN required)

import {
  parseCsv,
  normalizeClassId,
  normalizeStream,
  gradeFromClass,
  sectionFromClass,
  defaultOfferedGrades
} from './rules-engine.js';

function readUint16(view, offset) {
  return view.getUint16(offset, true);
}

function readUint32(view, offset) {
  return view.getUint32(offset, true);
}

async function inflateRaw(compressedBytes) {
  if (typeof DecompressionStream === 'undefined') {
    throw new Error('Your browser does not support built-in XLSX decompression. Export sheets as CSV instead.');
  }
  const ds = new DecompressionStream('deflate-raw');
  const writer = ds.writable.getWriter();
  writer.write(compressedBytes);
  writer.close();
  const buf = await new Response(ds.readable).arrayBuffer();
  return new Uint8Array(buf);
}

async function unzipXlsx(arrayBuffer) {
  const bytes = new Uint8Array(arrayBuffer);
  const view = new DataView(arrayBuffer);
  const decoder = new TextDecoder('utf-8');

  // Locate End of Central Directory (signature 0x06054b50)
  let eocdOffset = -1;
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 65557); i--) {
    if (readUint32(view, i) === 0x06054b50) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset < 0) throw new Error('Invalid .xlsx file (missing ZIP directory).');

  const cdCount = readUint16(view, eocdOffset + 10);
  const cdOffset = readUint32(view, eocdOffset + 16);

  const files = new Map();
  let ptr = cdOffset;
  for (let i = 0; i < cdCount; i++) {
    if (readUint32(view, ptr) !== 0x02014b50) break;
    const method = readUint16(view, ptr + 10);
    const compSize = readUint32(view, ptr + 20);
    const nameLen = readUint16(view, ptr + 28);
    const extraLen = readUint16(view, ptr + 30);
    const commentLen = readUint16(view, ptr + 32);
    const localOffset = readUint32(view, ptr + 42);
    const fileName = decoder.decode(bytes.subarray(ptr + 46, ptr + 46 + nameLen));
    ptr += 46 + nameLen + extraLen + commentLen;

    if (readUint32(view, localOffset) !== 0x04034b50) continue;
    const lNameLen = readUint16(view, localOffset + 26);
    const lExtraLen = readUint16(view, localOffset + 28);
    const dataStart = localOffset + 30 + lNameLen + lExtraLen;
    const rawSlice = bytes.subarray(dataStart, dataStart + compSize);

    let outBytes;
    if (method === 0) {
      outBytes = rawSlice;
    } else if (method === 8) {
      outBytes = await inflateRaw(rawSlice);
    } else {
      continue;
    }
    files.set(fileName, decoder.decode(outBytes));
  }
  return files;
}

function colRefToIndex(ref) {
  const letters = String(ref || '').replace(/[0-9]/g, '').toUpperCase();
  let idx = 0;
  for (let i = 0; i < letters.length; i++) {
    idx = idx * 26 + (letters.charCodeAt(i) - 64);
  }
  return Math.max(0, idx - 1);
}

function parseXml(xmlText) {
  return new DOMParser().parseFromString(xmlText, 'application/xml');
}

export async function readXlsxSheets(arrayBuffer) {
  const files = await unzipXlsx(arrayBuffer);
  const sharedStrings = [];
  if (files.has('xl/sharedStrings.xml')) {
    const ssDoc = parseXml(files.get('xl/sharedStrings.xml'));
    const sis = ssDoc.getElementsByTagName('si');
    for (let i = 0; i < sis.length; i++) {
      const ts = sis[i].getElementsByTagName('t');
      let text = '';
      for (let j = 0; j < ts.length; j++) text += ts[j].textContent || '';
      sharedStrings.push(text);
    }
  }

  const relMap = new Map();
  if (files.has('xl/_rels/workbook.xml.rels')) {
    const relDoc = parseXml(files.get('xl/_rels/workbook.xml.rels'));
    const rels = relDoc.getElementsByTagName('Relationship');
    for (let i = 0; i < rels.length; i++) {
      relMap.set(rels[i].getAttribute('Id'), rels[i].getAttribute('Target'));
    }
  }

  const sheets = {};
  const wbDoc = parseXml(files.get('xl/workbook.xml'));
  const sheetNodes = wbDoc.getElementsByTagName('sheet');
  for (let i = 0; i < sheetNodes.length; i++) {
    const sNode = sheetNodes[i];
    const name = sNode.getAttribute('name');
    const rId = sNode.getAttribute('r:id') || sNode.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'id');
    let target = (relMap.get(rId) || '').replace(/^\/+/, '');
    if (!target.startsWith('xl/')) target = 'xl/' + target;
    const sheetXml = files.get(target);
    if (!sheetXml) continue;

    const sDoc = parseXml(sheetXml);
    const rowNodes = sDoc.getElementsByTagName('row');
    const rows = [];
    for (let r = 0; r < rowNodes.length; r++) {
      const cells = rowNodes[r].getElementsByTagName('c');
      const rowArr = [];
      for (let c = 0; c < cells.length; c++) {
        const cell = cells[c];
        const colIdx = colRefToIndex(cell.getAttribute('r'));
        while (rowArr.length <= colIdx) rowArr.push('');
        const t = cell.getAttribute('t');
        let val = '';
        if (t === 's') {
          const vNode = cell.getElementsByTagName('v')[0];
          const idx = vNode ? parseInt(vNode.textContent, 10) : -1;
          val = idx >= 0 && idx < sharedStrings.length ? sharedStrings[idx] : '';
        } else if (t === 'inlineStr') {
          const tNodes = cell.getElementsByTagName('t');
          for (let k = 0; k < tNodes.length; k++) val += tNodes[k].textContent || '';
        } else {
          const vNode = cell.getElementsByTagName('v')[0];
          val = vNode ? vNode.textContent || '' : '';
        }
        rowArr[colIdx] = val;
      }
      if (rowArr.some((x) => String(x).trim() !== '')) {
        rows.push(rowArr);
      }
    }
    sheets[name] = rows;
  }
  return sheets;
}

const DEFAULT_SUBJECT_IDS = {
  "Quran": "QUR",
  "Iqra'": "IQR",
  "Tahfiz": "TAH",
  "Islamic Studies": "ISL",
  "Islamic History": "ISH",
  "Mathematics": "MAT",
  "Science": "SCI",
  "ICT": "ICT",
  "IE - Grammar": "IEG",
  "IE - Listening": "IEL",
  "IE - Reading": "IER",
  "Biology": "BIO",
  "Chemistry": "CHM",
  "Physics": "PHY",
  "Environmental Management": "EVM",
  "Geography": "GEO",
  "History": "HIS",
  "Arabic Foreign Language": "ARA",
  "Malay Non Native": "MNN",
  "Malay Native": "MNV",
  "French": "FRE",
  "English First Language": "ENG1",
  "English Second Language": "ENG2",
  "Business Studies": "BUS",
  "Accounting": "ACC",
  "Add Math": "AMM",
  "Art": "ART",
  "Physical Education": "PE"
};

function makeSubjectId(name) {
  if (DEFAULT_SUBJECT_IDS[name]) return DEFAULT_SUBJECT_IDS[name];
  return name.replace(/[^A-Za-z0-9]/g, '').slice(0, 5).toUpperCase() || 'SUBJ';
}

export function mapSheetsToDatabase(sheets, existingSubjects = []) {
  const warnings = [];
  const staff = [];
  const teacherByName = new Map();
  const classes = [];
  const subjects = [];
  const studentsMap = new Map();
  const assignments = [];

  if (sheets.Teachers && sheets.Teachers.length > 1) {
    for (let i = 1; i < sheets.Teachers.length; i++) {
      const r = sheets.Teachers[i];
      const Name = String(r[0] || '').trim();
      const TeacherID = String(r[1] || '').trim();
      const Role = String(r[2] || 'TEACHER').trim();
      const TeacherCode = String(r[3] || '').trim();
      if (!Name || !TeacherCode) continue;
      staff.push({ Name, TeacherID, Role, TeacherCode });
      teacherByName.set(Name.toUpperCase(), TeacherCode);
    }
  }

  const knownClasses = [];
  if (sheets.Classes && sheets.Classes.length > 1) {
    for (let i = 1; i < sheets.Classes.length; i++) {
      const r = sheets.Classes[i];
      const Grade = parseInt(r[0], 10);
      const Section = String(r[1] || '').trim().toUpperCase();
      const rawCid = String(r[2] || '').trim().toUpperCase();
      if (!rawCid || Number.isNaN(Grade)) continue;
      const ClassID = normalizeClassId(rawCid);
      knownClasses.push(ClassID);
      const trsName = String(r[3] || '').trim().toUpperCase();
      const HomeroomTeacherCode = teacherByName.get(trsName) || '';
      const capRaw = String(r[4] || '').trim();
      const Capacity = capRaw ? parseInt(capRaw, 10) : null;
      classes.push({
        ClassID,
        ClassName: ClassID === '10IN' ? 'Ibnu Nafis' : '',
        Grade,
        Section,
        Stream: Grade <= 9 ? 'Lower' : '',
        HomeroomTeacherCode,
        Capacity: Number.isNaN(Capacity) ? null : Capacity
      });
    }
  }

  if (sheets.Subjects && sheets.Subjects.length > 1) {
    const existingByName = new Map((existingSubjects || []).map((s) => [s.Name, s]));
    const names = new Set();
    for (let i = 1; i < sheets.Subjects.length; i++) {
      const n = String(sheets.Subjects[i][0] || '').trim();
      if (n) names.add(n);
    }
    names.add('Physical Education');
    for (const n of names) {
      const prev = existingByName.get(n);
      subjects.push({
        SubjectID: prev ? prev.SubjectID : makeSubjectId(n),
        Name: n,
        Groups: prev ? prev.Groups || {} : {},
        ExamPapers: prev ? prev.ExamPapers || {} : {},
        OfferedGrades: prev && prev.OfferedGrades?.length ? prev.OfferedGrades : defaultOfferedGrades(n),
        OfferedClasses: prev ? prev.OfferedClasses || [] : [],
        WholeGrade: n === 'Physical Education'
      });
    }
  }

  if (sheets.Students && sheets.Students.length > 1) {
    const hdr = sheets.Students[0].map((h) => String(h || '').trim().toLowerCase());
    const idxName = Math.max(0, hdr.indexOf('name'));
    const idxId = hdr.indexOf('studentid') >= 0 ? hdr.indexOf('studentid') : 1;
    const idxGender = hdr.indexOf('gender') >= 0 ? hdr.indexOf('gender') : 2;
    const idxClass = hdr.indexOf('class') >= 0 ? hdr.indexOf('class') : 3;
    const idxDob = hdr.findIndex((h) => h.includes('birth'));
    const idxHouse = hdr.findIndex((h) => h.includes('house'));
    const idxClub = hdr.findIndex((h) => h.includes('club'));
    const idxNat = hdr.findIndex((h) => h.includes('nation'));
    const idxStream = hdr.findIndex((h) => h.includes('stream'));

    for (let i = 1; i < sheets.Students.length; i++) {
      const r = sheets.Students[i];
      const Name = String(r[idxName] || '').trim();
      const StudentID = String(r[idxId] || '').trim();
      const Gender = String(r[idxGender] || 'M').trim().toUpperCase().slice(0, 1);
      const rawClass = String(r[idxClass] || '').trim().toUpperCase();
      if (!StudentID || !Name || !rawClass) continue;
      const Class = normalizeClassId(rawClass, knownClasses);
      const Grade = gradeFromClass(Class);
      const Stream = idxStream >= 0 ? normalizeStream(r[idxStream], Grade) : Grade <= 9 ? 'Lower' : '';
      studentsMap.set(StudentID, {
        StudentID,
        Name,
        Gender: Gender === 'F' ? 'F' : 'M',
        Class,
        Grade,
        Stream,
        IntensiveEnglish: false,
        BirthDate: idxDob >= 0 ? String(r[idxDob] || '').trim() : '',
        EnrolledSubjects: {},
        SubjectOverrideNotes: '',
        SportHouse: idxHouse >= 0 ? String(r[idxHouse] || '').trim() : '',
        Club: idxClub >= 0 ? String(r[idxClub] || '').trim() : '',
        Nationality: idxNat >= 0 ? String(r[idxNat] || '').trim() : '',
        Props: {}
      });
    }
  }

  // Merge Grade 7..11 enrolment matrix tabs if present
  for (const sheetName of Object.keys(sheets)) {
    if (!/^Grade\s*\d{1,2}$/i.test(sheetName.trim())) continue;
    const rows = sheets[sheetName];
    if (!rows || rows.length < 2) continue;
    const headerRowIdx = rows.findIndex((r) => String(r[0] || '').trim().toLowerCase() === 'name');
    if (headerRowIdx < 0) continue;
    const headers = rows[headerRowIdx];
    for (let i = headerRowIdx + 1; i < rows.length; i++) {
      const r = rows[i];
      const sid = String(r[1] || '').trim();
      if (!sid) continue;
      let stu = studentsMap.get(sid);
      if (!stu) {
        const rawClass = String(r[3] || '').trim().toUpperCase();
        const cls = normalizeClassId(rawClass, knownClasses);
        const gr = gradeFromClass(cls);
        stu = {
          StudentID: sid,
          Name: String(r[0] || '').trim(),
          Gender: String(r[2] || 'M').trim().toUpperCase() === 'F' ? 'F' : 'M',
          Class: cls,
          Grade: gr,
          Stream: gr <= 9 ? 'Lower' : '',
          IntensiveEnglish: false,
          BirthDate: '',
          EnrolledSubjects: {},
          SubjectOverrideNotes: '',
          SportHouse: '',
          Club: '',
          Nationality: '',
          Props: {}
        };
        studentsMap.set(sid, stu);
      }
      for (let c = 4; c < headers.length; c++) {
        const subjName = String(headers[c] || '').trim();
        const grp = String(r[c] || '').trim();
        if (subjName && grp) {
          stu.EnrolledSubjects[subjName] = grp;
        }
      }
    }
  }

  if (sheets.Assignments && sheets.Assignments.length > 1) {
    for (let i = 1; i < sheets.Assignments.length; i++) {
      const r = sheets.Assignments[i];
      const TeacherCode = String(r[0] || '').trim();
      const SubjectID = String(r[1] || '').trim().toUpperCase();
      const Grade = parseInt(r[2], 10);
      if (!TeacherCode || !SubjectID || Number.isNaN(Grade)) continue;
      const rawCls = String(r[3] || '').trim();
      const Class = rawCls ? normalizeClassId(rawCls, knownClasses) : '';
      const rawGrp = String(r[4] || '').trim();
      const Group = rawGrp === '1' || rawGrp === '1.0' ? '01' : rawGrp;
      const rawVenue = String(r[5] || '').trim();
      const Venue = rawVenue ? normalizeClassId(rawVenue, knownClasses) : '';
      const Notes = String(r[6] || '').trim();
      assignments.push({
        AssignmentID: `${TeacherCode}|${SubjectID}|${Grade}|${Class}|${Group}`,
        TeacherCode,
        SubjectID,
        Grade,
        Class,
        Group,
        Venue,
        Notes,
        removed: false
      });
    }
  }

  // Ensure classes exist even if Classes sheet omitted any student class
  const classIds = new Set(classes.map((c) => c.ClassID));
  for (const stu of studentsMap.values()) {
    if (!classIds.has(stu.Class)) {
      classIds.add(stu.Class);
      classes.push({
        ClassID: stu.Class,
        ClassName: '',
        Grade: stu.Grade,
        Section: sectionFromClass(stu.Class),
        Stream: stu.Grade <= 9 ? 'Lower' : '',
        HomeroomTeacherCode: '',
        Capacity: null
      });
    }
  }

  if (studentsMap.size === 0 && staff.length === 0 && classes.length === 0) {
    warnings.push('No recognizable Teachers, Classes, or Students sheets were found.');
  }

  return {
    data: {
      staff,
      classes,
      subjects,
      students: Array.from(studentsMap.values()),
      teaching_assignments: assignments
    },
    counts: {
      staff: staff.length,
      classes: classes.length,
      subjects: subjects.length,
      students: studentsMap.size,
      teaching_assignments: assignments.length
    },
    warnings
  };
}

export async function importWorkbookOrCsvFile(file, existingSubjects = []) {
  const name = String(file.name || '').toLowerCase();
  if (name.endsWith('.xlsx')) {
    const buf = await file.arrayBuffer();
    const sheets = await readXlsxSheets(buf);
    return mapSheetsToDatabase(sheets, existingSubjects);
  }
  if (name.endsWith('.csv')) {
    const text = await file.text();
    const rows = parseCsv(text);
    if (rows.length < 2) throw new Error('CSV file has no data rows.');
    const hdr = rows[0].map((h) => String(h || '').trim().toLowerCase());
    if (hdr.includes('studentid')) return mapSheetsToDatabase({ Students: rows }, existingSubjects);
    if (hdr.includes('teachercode') && hdr.includes('subjectid')) return mapSheetsToDatabase({ Assignments: rows }, existingSubjects);
    if (hdr.includes('teacherid')) return mapSheetsToDatabase({ Teachers: rows }, existingSubjects);
    if (hdr.includes('classid')) return mapSheetsToDatabase({ Classes: rows }, existingSubjects);
    throw new Error('Could not detect CSV type. Include standard header columns (StudentID, TeacherID, ClassID, or TeacherCode + SubjectID).');
  }
  throw new Error('Unsupported file format. Please upload an .xlsx or .csv file.');
}
