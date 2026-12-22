/**
 * Pure-JS Zero-Dependency XLSX & CSV Parser tailored for
 * Serampore Girls' College Routine_2026 spreadsheets (and general routine sheets).
 *
 * Uses native browser DecompressionStream('deflate-raw') + DOMParser so it works
 * 100% offline with zero external CDN scripts (fast NFC tap loads + CSP safe).
 */

const DAY_ALIASES = {
  monday: 'Monday',
  mon: 'Monday',
  tuesday: 'Tuesday',
  tue: 'Tuesday',
  tues: 'Tuesday',
  wednesday: 'Wednesday',
  wed: 'Wednesday',
  thursday: 'Thursday',
  thu: 'Thursday',
  thur: 'Thursday',
  thurs: 'Thursday',
  friday: 'Friday',
  fri: 'Friday',
  saturday: 'Saturday',
  sat: 'Saturday',
  sunday: 'Sunday',
  sun: 'Sunday',
};

const DAY_ORDER = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

/**
 * Convert Excel column letters (e.g. "A", "AA") to 0-based index.
 */
function colLettersToIndex(letters) {
  let col = 0;
  for (let i = 0; i < letters.length; i++) {
    col = col * 26 + (letters.charCodeAt(i) - 64);
  }
  return col - 1;
}

/**
 * Parse a cell reference like "D9" into { row: 8, col: 3 } (0-based).
 */
function parseCellRef(ref) {
  const m = /^([A-Z]+)(\d+)$/i.exec(ref.trim());
  if (!m) return null;
  return {
    col: colLettersToIndex(m[1].toUpperCase()),
    row: parseInt(m[2], 10) - 1,
  };
}

/**
 * Normalize college time values (e.g., "9:45", "1:45") into 24-hour minutes from midnight.
 * In daytime Indian college routines without AM/PM:
 *   hours 1..6 => PM (+12h, i.e., 13:00..18:59)
 *   hours 7..12 => 07:00..12:59
 * Explicit AM/PM suffixes override this heuristic.
 */
export function parseTimeToMinutes(raw) {
  if (!raw) return null;
  const s = String(raw).trim().toLowerCase();
  const m = /(\d{1,2})[:.](\d{2})\s*(am|pm)?/i.exec(s);
  if (!m) return null;
  let h = parseInt(m[1], 10);
  const min = parseInt(m[2], 10);
  const meridiem = m[3] ? m[3].toLowerCase() : null;
  if (Number.isNaN(h) || Number.isNaN(min) || min > 59 || h > 23) return null;

  if (meridiem === 'pm' && h < 12) h += 12;
  else if (meridiem === 'am' && h === 12) h = 0;
  else if (!meridiem && h >= 1 && h <= 6) h += 12;

  return h * 60 + min;
}

export function formatMinutes12h(totalMin) {
  const h24 = Math.floor(totalMin / 60) % 24;
  const m = totalMin % 60;
  const period = h24 >= 12 ? 'PM' : 'AM';
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  return `${h12}:${String(m).padStart(2, '0')} ${period}`;
}

export function formatMinutesCompact(totalMin) {
  const h24 = Math.floor(totalMin / 60) % 24;
  const m = totalMin % 60;
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  return `${h12}:${String(m).padStart(2, '0')}`;
}

/**
 * Extract a time slot { startMin, endMin, label } from a string such as:
 * "9:45 10:45", "10:45-11:45", "11:45 – 12:45", "12.45 to 1.45"
 */
export function extractTimeSlot(text) {
  if (!text) return null;
  const str = String(text).trim();
  const m = /(\d{1,2}[:.]\d{2}\s*(?:am|pm)?)\s*(?:[-–—]+|\bto\b|\s+)\s*(\d{1,2}[:.]\d{2}\s*(?:am|pm)?)/i.exec(str);
  if (!m) return null;
  const startMin = parseTimeToMinutes(m[1]);
  let endMin = parseTimeToMinutes(m[2]);
  if (startMin === null || endMin === null) return null;
  if (endMin <= startMin && endMin + 720 > startMin) {
    endMin += 720;
  }
  if (endMin <= startMin) return null;
  return {
    startMin,
    endMin,
    label: `${formatMinutesCompact(startMin)} – ${formatMinutesCompact(endMin)}`,
  };
}

/**
 * Detect a day name from a sheet name or cell text.
 */
export function normalizeDayName(raw) {
  if (!raw) return null;
  const cleaned = String(raw).trim().toLowerCase().replace(/[^a-z]/g, '');
  if (DAY_ALIASES[cleaned]) return DAY_ALIASES[cleaned];
  for (const [key, canonical] of Object.entries(DAY_ALIASES)) {
    if (cleaned.startsWith(key) && key.length >= 3) return canonical;
  }
  return null;
}

/**
 * Detect whether a subject cell belongs to the Bengali department.
 */
export function isBengaliSubject(subject) {
  if (!subject) return false;
  const s = String(subject).trim();
  return /\b(bengali|beng|bng|bangla|bn)\b|বাংলা/i.test(s);
}

/**
 * Detect semester headers like "Sem 1", "Sem-3", "Semester 5", "SEMESTER II".
 */
function extractSemester(text) {
  if (!text) return null;
  const s = String(text).trim();
  const m = /\bsem(?:ester)?\s*[-:.]?\s*(\d+|[ivx]+)\b/i.exec(s);
  if (!m) return null;
  return `Sem ${m[1].toUpperCase()}`;
}

/**
 * Detect category headers like "Major", "Minor", "CVAC Major", "CVAC MDC",
 * "MDC SUB 1", "MDC Minor", "SEC", "AEC", "IDC", "Honours", "General".
 */
function extractCategory(text) {
  if (!text) return null;
  const s = String(text).trim();
  if (!s || s.length > 36) return null;
  if (/^(major|minor|cvac(?:\s+\w+)*|mdc(?:\s+[\w\d]+)*|sec(?:\s+\w+)*|aec(?:\s+\w+)*|idc(?:\s+\w+)*|honours|hons|general|pass|elective|core|dse|ge|lcc|mil)$/i.test(s)) {
    return s.replace(/\s+/g, ' ');
  }
  if (/^(mdc|cvac|major|minor|sec|aec|idc)\b/i.test(s) && !/bengali|english|history|sanskrit|philosophy|geography|education|sociology|physics|chemistry|botany|zoology|math|computer|pol/i.test(s)) {
    return s.replace(/\s+/g, ' ');
  }
  return null;
}

/**
 * Normalize teacher codes. Handles lowercase ("sc" -> "SC"), parentheticals ("AC (P)" -> "AC (P)"),
 * and multi-teacher cells ("AH / SS" or "AH, SS" or "AH+SS").
 */
export function parseTeacherCodes(raw) {
  if (!raw) return [];
  const cleaned = String(raw).trim();
  if (!cleaned || /^(teacher|faculty|name|-+|n\/a|nil|none)$/i.test(cleaned)) return [];
  const parts = cleaned.split(/\s*(?:\/|,|&|\+|\band\b)\s*/i);
  const codes = [];
  for (const part of parts) {
    const trimmed = part.trim().replace(/\s+/g, ' ');
    if (!trimmed) continue;
    // Strip trailing "(P)" or "(Pr)" into a tag if needed, keep clean uppercase code
    const code = trimmed.toUpperCase();
    if (code.length >= 1 && code.length <= 24) {
      codes.push(code);
    }
  }
  return [...new Set(codes)];
}

/**
 * Minimal ZIP reader using native DecompressionStream('deflate-raw').
 * Works in all modern browsers (Chrome 80+, Safari 16.4+, Firefox 113+) and Node 18+.
 */
async function unzipEntries(arrayBuffer) {
  const bytes = new Uint8Array(arrayBuffer);
  const view = new DataView(arrayBuffer);

  // Locate End of Central Directory (EOCD) signature 0x06054b50
  let eocdOffset = -1;
  const minOffset = Math.max(0, bytes.length - 65557);
  for (let i = bytes.length - 22; i >= minOffset; i--) {
    if (view.getUint32(i, true) === 0x06054b50) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset === -1) {
    throw new Error('Invalid .xlsx file: ZIP directory not found.');
  }

  const cdEntries = view.getUint16(eocdOffset + 10, true);
  let cdOffset = view.getUint32(eocdOffset + 16, true);
  const decoder = new TextDecoder('utf-8');
  const files = new Map();

  for (let i = 0; i < cdEntries; i++) {
    if (view.getUint32(cdOffset, true) !== 0x02014b50) break;
    const compressionMethod = view.getUint16(cdOffset + 10, true);
    const compressedSize = view.getUint32(cdOffset + 20, true);
    const nameLen = view.getUint16(cdOffset + 28, true);
    const extraLen = view.getUint16(cdOffset + 30, true);
    const commentLen = view.getUint16(cdOffset + 32, true);
    const localHeaderOffset = view.getUint32(cdOffset + 42, true);

    const fileName = decoder.decode(bytes.subarray(cdOffset + 46, cdOffset + 46 + nameLen));
    cdOffset += 46 + nameLen + extraLen + commentLen;

    // Only decompress XML/rels files we actually need
    if (!fileName.endsWith('.xml') && !fileName.endsWith('.rels')) continue;

    const localNameLen = view.getUint16(localHeaderOffset + 26, true);
    const localExtraLen = view.getUint16(localHeaderOffset + 28, true);
    const dataStart = localHeaderOffset + 30 + localNameLen + localExtraLen;
    const compressedData = bytes.subarray(dataStart, dataStart + compressedSize);

    let rawData;
    if (compressionMethod === 0) {
      rawData = compressedData;
    } else if (compressionMethod === 8) {
      rawData = await inflateRaw(compressedData);
    } else {
      continue;
    }

    files.set(fileName, decoder.decode(rawData));
  }

  return files;
}

async function inflateRaw(compressedBytes) {
  if (typeof DecompressionStream !== 'undefined') {
    const ds = new DecompressionStream('deflate-raw');
    const writer = ds.writable.getWriter();
    writer.write(compressedBytes);
    writer.close();
    const reader = ds.readable.getReader();
    const chunks = [];
    let total = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      chunks.push(value);
      total += value.length;
    }
    const out = new Uint8Array(total);
    let offset = 0;
    for (const chunk of chunks) {
      out.set(chunk, offset);
      offset += chunk.length;
    }
    return out;
  }
  throw new Error('Browser does not support DecompressionStream for .xlsx files.');
}

/**
 * Lightweight XML parser wrapper that works in browsers (DOMParser) and Node tests (optional injection).
 */
function parseXmlString(xmlText, customDomParser) {
  const ParserClass = customDomParser || (typeof DOMParser !== 'undefined' ? DOMParser : null);
  if (!ParserClass) {
    throw new Error('DOMParser is not available in this environment.');
  }
  return new ParserClass().parseFromString(xmlText, 'application/xml');
}

function getElementsByLocalName(root, localName) {
  const all = root.getElementsByTagName('*');
  const out = [];
  for (let i = 0; i < all.length; i++) {
    const el = all[i];
    const name = el.localName || el.nodeName.replace(/^.*:/, '');
    if (name === localName) out.push(el);
  }
  return out;
}

/**
 * Convert an XLSX ArrayBuffer into a map of { sheetName: string[][] } (2D grid with merged cells propagated).
 */
export async function readXlsxToSheets(arrayBuffer, customDomParser) {
  const files = await unzipEntries(arrayBuffer);

  // 1. Shared strings
  const sharedStrings = [];
  const ssXml = files.get('xl/sharedStrings.xml');
  if (ssXml) {
    const ssDoc = parseXmlString(ssXml, customDomParser);
    const siNodes = getElementsByLocalName(ssDoc, 'si');
    for (const si of siNodes) {
      const tNodes = getElementsByLocalName(si, 't');
      let text = '';
      for (const t of tNodes) text += t.textContent || '';
      sharedStrings.push(text);
    }
  }

  // 2. Workbook relationships (r:id -> target path)
  const relMap = new Map();
  const relsXml = files.get('xl/_rels/workbook.xml.rels');
  if (relsXml) {
    const relsDoc = parseXmlString(relsXml, customDomParser);
    for (const rel of getElementsByLocalName(relsDoc, 'Relationship')) {
      const id = rel.getAttribute('Id');
      let target = rel.getAttribute('Target') || '';
      if (target.startsWith('/')) target = target.slice(1);
      else if (!target.startsWith('xl/')) target = `xl/${target}`;
      if (id) relMap.set(id, target);
    }
  }

  // 3. Workbook sheet list
  const wbXml = files.get('xl/workbook.xml');
  if (!wbXml) throw new Error('Invalid .xlsx file: xl/workbook.xml missing.');
  const wbDoc = parseXmlString(wbXml, customDomParser);
  const sheetNodes = getElementsByLocalName(wbDoc, 'sheet');

  const sheets = [];
  for (const sheetEl of sheetNodes) {
    const name = sheetEl.getAttribute('name') || 'Sheet';
    const rId =
      sheetEl.getAttribute('r:id') ||
      sheetEl.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'id') ||
      sheetEl.getAttribute('id');
    const target = relMap.get(rId);
    const sheetXml = target ? files.get(target) : null;
    if (!sheetXml) continue;

    const grid = parseWorksheetXml(sheetXml, sharedStrings, customDomParser);
    sheets.push({ name, grid });
  }

  return sheets;
}

function parseWorksheetXml(xmlText, sharedStrings, customDomParser) {
  const doc = parseXmlString(xmlText, customDomParser);
  const rows = [];
  let maxCol = 0;

  const rowNodes = getElementsByLocalName(doc, 'row');
  for (const rowEl of rowNodes) {
    const rAttr = rowEl.getAttribute('r');
    const rowIdx = rAttr ? parseInt(rAttr, 10) - 1 : rows.length;
    if (!rows[rowIdx]) rows[rowIdx] = [];

    const cells = getElementsByLocalName(rowEl, 'c');
    for (const cEl of cells) {
      const ref = cEl.getAttribute('r');
      const pos = ref ? parseCellRef(ref) : null;
      const colIdx = pos ? pos.col : rows[rowIdx].length;
      const type = cEl.getAttribute('t');

      let value = '';
      if (type === 's') {
        const vNode = getElementsByLocalName(cEl, 'v')[0];
        if (vNode) {
          const idx = parseInt(vNode.textContent, 10);
          value = sharedStrings[idx] ?? '';
        }
      } else if (type === 'inlineStr') {
        const tNodes = getElementsByLocalName(cEl, 't');
        value = tNodes.map((t) => t.textContent || '').join('');
      } else if (type === 'str' || type === 'e') {
        const vNode = getElementsByLocalName(cEl, 'v')[0];
        value = vNode ? vNode.textContent || '' : '';
      } else {
        const vNode = getElementsByLocalName(cEl, 'v')[0];
        value = vNode ? vNode.textContent || '' : '';
      }

      rows[rowIdx][colIdx] = String(value).trim();
      if (colIdx > maxCol) maxCol = colIdx;
    }
  }

  // Propagate merged cell values (critical for headers like "10:45 11:45" or "Sem 1" merged across 3 columns)
  const mergeNodes = getElementsByLocalName(doc, 'mergeCell');
  for (const mEl of mergeNodes) {
    const ref = mEl.getAttribute('ref');
    if (!ref || !ref.includes(':')) continue;
    const [startStr, endStr] = ref.split(':');
    const start = parseCellRef(startStr);
    const end = parseCellRef(endStr);
    if (!start || !end) continue;
    const val = (rows[start.row] && rows[start.row][start.col]) || '';
    if (!val) continue;
    for (let r = start.row; r <= end.row; r++) {
      if (!rows[r]) rows[r] = [];
      for (let c = start.col; c <= end.col; c++) {
        if (!rows[r][c]) rows[r][c] = val;
        if (c > maxCol) maxCol = c;
      }
    }
  }

  // Normalize dense rectangular array
  for (let r = 0; r < rows.length; r++) {
    if (!rows[r]) rows[r] = [];
    for (let c = 0; c <= maxCol; c++) {
      if (rows[r][c] === undefined) rows[r][c] = '';
    }
  }

  return rows;
}

/**
 * Parse a CSV string into a 2D array (RFC 4180 compliant).
 */
export function parseCsvToGrid(text) {
  const rows = [];
  let row = [];
  let cell = '';
  let inQuotes = false;
  const s = text.replace(/\r\n/g, '\n').replace(/\r/g, '\n');

  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (inQuotes) {
      if (ch === '"') {
        if (s[i + 1] === '"') {
          cell += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        cell += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(cell.trim());
      cell = '';
    } else if (ch === '\n') {
      row.push(cell.trim());
      rows.push(row);
      row = [];
      cell = '';
    } else {
      cell += ch;
    }
  }
  if (cell.length > 0 || row.length > 0) {
    row.push(cell.trim());
    rows.push(row);
  }
  return rows;
}

/**
 * Parse a Serampore Girls' College style worksheet grid for one day.
 * Automatically discovers (Subject, Teacher, Room) triplets, time slots,
 * semesters (Sem 1/3/5), and categories (Major/Minor/MDC/CVAC).
 */
function parseCollegeSheetGrid(grid, fallbackDay) {
  const classes = [];
  if (!grid || grid.length === 0) return classes;

  // Detect college header title if present
  let collegeTitle = '';
  for (let r = 0; r < Math.min(4, grid.length); r++) {
    const joined = (grid[r] || []).filter(Boolean).join(' ').trim();
    if (/serampore|college|routine/i.test(joined) && !collegeTitle) {
      collegeTitle = joined;
    }
  }

  // Locate header row(s) containing Subject / Teacher / Room
  const triplets = [];
  const seenSubCols = new Set();
  const maxHeaderScan = Math.min(12, grid.length);

  for (let r = 0; r < maxHeaderScan; r++) {
    const row = grid[r] || [];
    for (let c = 0; c < row.length; c++) {
      const val = (row[c] || '').toLowerCase().trim();
      if (val === 'subject' || val === 'sub') {
        // Look ahead for Teacher and Room in c+1, c+2
        const next1 = (row[c + 1] || '').toLowerCase().trim();
        const next2 = (row[c + 2] || '').toLowerCase().trim();
        if (
          (next1.includes('teacher') || next1.includes('faculty') || next1 === 'tr') &&
          !seenSubCols.has(c)
        ) {
          const roomCol = next2.includes('room') || next2.includes('venue') || next2.includes('hall') ? c + 2 : c + 2;
          triplets.push({
            subCol: c,
            teacherCol: c + 1,
            roomCol,
            headerRow: r,
          });
          seenSubCols.add(c);
        }
      } else if ((val === 'teacher' || val === 'faculty') && c > 0 && !seenSubCols.has(c - 1)) {
        // Handles edge case where Subject header cell was cut off or blank (e.g. Col A empty, Col B=Teacher, Col C=Room)
        const next1 = (row[c + 1] || '').toLowerCase().trim();
        if (next1.includes('room') || next1.includes('venue')) {
          triplets.push({
            subCol: c - 1,
            teacherCol: c,
            roomCol: c + 1,
            headerRow: r,
          });
          seenSubCols.add(c - 1);
        }
      }
    }
  }

  // Fallback: check if this is a flat table CSV/XLSX (Day, Time/Start, End, Subject, Teacher, Room, Semester, Category)
  if (triplets.length === 0) {
    return parseFlatTableGrid(grid, fallbackDay);
  }

  triplets.sort((a, b) => a.subCol - b.subCol);

  // Determine day for each triplet (either from sheet name or row above header)
  const tripletState = triplets.map((t) => {
    let detectedDay = fallbackDay;
    for (let r = Math.max(0, t.headerRow - 3); r <= t.headerRow; r++) {
      const row = grid[r] || [];
      for (const col of [t.subCol, t.teacherCol, t.roomCol]) {
        const d = normalizeDayName(row[col]);
        if (d) {
          detectedDay = d;
          break;
        }
      }
      if (detectedDay) break;
    }
    return {
      ...t,
      day: detectedDay || 'Monday',
      timeSlot: null,
      semester: '',
      category: '',
    };
  });

  const startRow = Math.min(...triplets.map((t) => t.headerRow));

  for (let r = startRow; r < grid.length; r++) {
    const row = grid[r] || [];

    // Check if this row sets a row-wide semester (helpful when semester is only written in some columns)
    let rowWideSemester = null;
    for (let c = 0; c < row.length; c++) {
      const sem = extractSemester(row[c]);
      if (sem) {
        rowWideSemester = sem;
        break;
      }
    }

    for (const st of tripletState) {
      const subCell = (row[st.subCol] || '').trim();
      const teacherCell = (row[st.teacherCol] || '').trim();
      const roomCell = (row[st.roomCol] || '').trim();

      // 1. Check for time slot in any of the 3 cells
      const slot =
        extractTimeSlot(subCell) ||
        extractTimeSlot(teacherCell) ||
        extractTimeSlot(roomCell);
      if (slot) {
        st.timeSlot = slot;
        continue;
      }

      // 2. Check for header repeat rows ("Subject", "Teacher", "Room", or day names)
      if (
        /^(subject|sub)$/i.test(subCell) ||
        /^(teacher|faculty)$/i.test(teacherCell) ||
        /^(room|venue)$/i.test(roomCell)
      ) {
        continue;
      }
      if (normalizeDayName(subCell) && (!teacherCell || normalizeDayName(teacherCell))) {
        continue;
      }

      // 3. Check for Semester row
      const sem =
        extractSemester(subCell) ||
        extractSemester(teacherCell) ||
        extractSemester(roomCell);
      if (sem) {
        st.semester = sem;
        st.category = ''; // Reset category when entering a new semester block
        continue;
      } else if (rowWideSemester && !subCell && !teacherCell && !roomCell) {
        st.semester = rowWideSemester;
        st.category = '';
        continue;
      }

      // 4. Check for Category header row (e.g., "Major", "CVAC Major", "MDC SUB 1")
      if (subCell && !teacherCell && !roomCell) {
        const cat = extractCategory(subCell);
        if (cat) {
          st.category = cat;
          continue;
        }
      }

      // 5. Data row: must have at least a teacher AND either a subject or a room, plus a valid timeSlot
      if (!st.timeSlot) continue;
      const teachers = parseTeacherCodes(teacherCell);
      if (teachers.length === 0) continue;
      if (!subCell && !roomCell) continue;

      for (const teacher of teachers) {
        classes.push({
          day: st.day,
          startMin: st.timeSlot.startMin,
          endMin: st.timeSlot.endMin,
          timeLabel: st.timeSlot.label,
          subject: subCell || 'Bengali',
          teacher,
          room: roomCell || 'TBA',
          semester: st.semester || 'General',
          category: st.category || 'Class',
          rawSubjectEmpty: !subCell,
        });
      }
    }
  }

  return classes;
}

/**
 * Fallback parser for simple flat tables with columns:
 * Day | Time (or Start/End) | Subject | Teacher | Room | Semester | Category
 */
function parseFlatTableGrid(grid, fallbackDay) {
  const classes = [];
  let headerIdx = -1;
  let colMap = {};

  for (let r = 0; r < Math.min(10, grid.length); r++) {
    const row = (grid[r] || []).map((c) => String(c || '').toLowerCase().trim());
    const subCol = row.findIndex((v) => v.includes('subject') || v === 'sub' || v === 'paper');
    const teacherCol = row.findIndex((v) => v.includes('teacher') || v.includes('faculty') || v === 'code');
    if (subCol !== -1 && teacherCol !== -1) {
      headerIdx = r;
      colMap = {
        day: row.findIndex((v) => v.includes('day')),
        time: row.findIndex((v) => v.includes('time') || v.includes('slot') || v.includes('period')),
        start: row.findIndex((v) => v.includes('start') || v === 'from'),
        end: row.findIndex((v) => v.includes('end') || v === 'to'),
        subject: subCol,
        teacher: teacherCol,
        room: row.findIndex((v) => v.includes('room') || v.includes('venue') || v.includes('hall')),
        semester: row.findIndex((v) => v.includes('sem')),
        category: row.findIndex((v) => v.includes('cat') || v.includes('type') || v.includes('stream') || v.includes('course')),
      };
      break;
    }
  }

  if (headerIdx === -1) return classes;

  for (let r = headerIdx + 1; r < grid.length; r++) {
    const row = grid[r] || [];
    const day = (colMap.day !== -1 ? normalizeDayName(row[colMap.day]) : null) || fallbackDay;
    if (!day) continue;

    let slot = colMap.time !== -1 ? extractTimeSlot(row[colMap.time]) : null;
    if (!slot && colMap.start !== -1 && colMap.end !== -1) {
      const sMin = parseTimeToMinutes(row[colMap.start]);
      let eMin = parseTimeToMinutes(row[colMap.end]);
      if (sMin !== null && eMin !== null) {
        if (eMin <= sMin) eMin += 720;
        slot = {
          startMin: sMin,
          endMin: eMin,
          label: `${formatMinutesCompact(sMin)} – ${formatMinutesCompact(eMin)}`,
        };
      }
    }
    if (!slot) continue;

    const subject = (row[colMap.subject] || '').trim();
    const teachers = parseTeacherCodes(row[colMap.teacher]);
    if (!subject || teachers.length === 0) continue;

    const room = colMap.room !== -1 ? (row[colMap.room] || '').trim() || 'TBA' : 'TBA';
    const semester = colMap.semester !== -1 ? extractSemester(row[colMap.semester]) || (row[colMap.semester] || '').trim() || 'General' : 'General';
    const category = colMap.category !== -1 ? (row[colMap.category] || '').trim() || 'Class' : 'Class';

    for (const teacher of teachers) {
      classes.push({
        day,
        startMin: slot.startMin,
        endMin: slot.endMin,
        timeLabel: slot.label,
        subject,
        teacher,
        room,
        semester,
        category,
        rawSubjectEmpty: false,
      });
    }
  }

  return classes;
}

/**
 * Filter parsed routine classes to ONLY the Bengali department.
 *
 * Strategy:
 * 1. Identify every teacher code who teaches at least one Bengali subject row.
 * 2. Keep all rows where subject matches Bengali (e.g., "Bengali", "MIL Bengali", "AEC Bengali").
 * 3. If `includeCrossDeptForBengaliTeachers` is true, also keep non-Bengali classes
 *    (like ENVS / CVAC / Constitution) taught by those Bengali department teachers,
 *    OR rows where subject was cut off/blank in the first column for a known Bengali teacher.
 */
export function filterBengaliDepartment(allClasses, options = {}) {
  const { includeCrossDeptForBengaliTeachers = false } = options;

  // Step 1: Discover all Bengali department teacher codes
  const bengaliTeachersSet = new Set();
  for (const cls of allClasses) {
    if (!cls.rawSubjectEmpty && isBengaliSubject(cls.subject)) {
      bengaliTeachersSet.add(cls.teacher);
    }
  }

  // Step 2: Filter rows
  const filtered = [];
  const dedupe = new Set();

  for (const cls of allClasses) {
    const isBengSubject = !cls.rawSubjectEmpty && isBengaliSubject(cls.subject);
    const isKnownBengTeacher = bengaliTeachersSet.has(cls.teacher);

    const keep =
      isBengSubject ||
      (cls.rawSubjectEmpty && isKnownBengTeacher) ||
      (includeCrossDeptForBengaliTeachers && isKnownBengTeacher);

    if (!keep) continue;

    const cleanClass = {
      id: `${cls.day}-${cls.startMin}-${cls.teacher}-${cls.semester}-${cls.room}`.replace(/\s+/g, '_'),
      day: cls.day,
      startMin: cls.startMin,
      endMin: cls.endMin,
      timeLabel: cls.timeLabel,
      subject: cls.rawSubjectEmpty ? 'Bengali' : cls.subject,
      teacher: cls.teacher,
      room: cls.room,
      semester: cls.semester,
      category: cls.category,
    };

    const key = `${cleanClass.day}|${cleanClass.startMin}|${cleanClass.endMin}|${cleanClass.teacher}|${cleanClass.semester}|${cleanClass.room}|${cleanClass.subject}`;
    if (dedupe.has(key)) continue;
    dedupe.add(key);
    filtered.push(cleanClass);
  }

  // Sort deterministically by day order, then start time, then teacher
  filtered.sort((a, b) => {
    const dDiff = DAY_ORDER.indexOf(a.day) - DAY_ORDER.indexOf(b.day);
    if (dDiff !== 0) return dDiff;
    if (a.startMin !== b.startMin) return a.startMin - b.startMin;
    return a.teacher.localeCompare(b.teacher);
  });

  const teachers = [...new Set(filtered.map((c) => c.teacher))].sort();
  const daysFound = [...new Set(filtered.map((c) => c.day))].sort(
    (a, b) => DAY_ORDER.indexOf(a) - DAY_ORDER.indexOf(b)
  );

  return {
    department: 'Bengali',
    college: "Serampore Girls' College",
    teachers,
    daysFound,
    classes: filtered,
    totalScannedRows: allClasses.length,
    importedAt: new Date().toISOString(),
  };
}

/**
 * Main entry point: parse an uploaded .xlsx, .csv, or .json routine file.
 */
export async function parseRoutineFile(file, options = {}) {
  const name = (file.name || '').toLowerCase();

  if (name.endsWith('.json')) {
    const text = await file.text();
    const data = JSON.parse(text);
    if (!Array.isArray(data.classes)) {
      throw new Error('JSON file does not contain a valid "classes" array.');
    }
    return {
      department: data.department || 'Bengali',
      college: data.college || "Serampore Girls' College",
      teachers: data.teachers || [...new Set(data.classes.map((c) => c.teacher))].sort(),
      daysFound: data.daysFound || [...new Set(data.classes.map((c) => c.day))],
      classes: data.classes,
      totalScannedRows: data.classes.length,
      sourceFile: file.name,
      importedAt: new Date().toISOString(),
    };
  }

  if (name.endsWith('.csv')) {
    const text = await file.text();
    const grid = parseCsvToGrid(text);
    const inferredDay = normalizeDayName(file.name.replace(/\.csv$/i, ''));
    const allClasses = parseCollegeSheetGrid(grid, inferredDay);
    const result = filterBengaliDepartment(allClasses, options);
    result.sourceFile = file.name;
    return result;
  }

  if (name.endsWith('.xlsx')) {
    const buffer = await file.arrayBuffer();
    const sheets = await readXlsxToSheets(buffer, options.DOMParser);
    const allClasses = [];
    for (const sheet of sheets) {
      const dayFromTab = normalizeDayName(sheet.name);
      // Skip non-day summary sheets unless they contain valid routine triplets
      const parsed = parseCollegeSheetGrid(sheet.grid, dayFromTab);
      allClasses.push(...parsed);
    }
    const result = filterBengaliDepartment(allClasses, options);
    result.sourceFile = file.name;
    result.sheetsScanned = sheets.map((s) => s.name);
    return result;
  }

  if (name.endsWith('.xls')) {
    throw new Error('Legacy .xls file detected. Please save or export it as .xlsx or .csv from Excel or Google Sheets.');
  }

  throw new Error('Unsupported file format. Please upload a .xlsx, .csv, or .json routine file.');
}

/**
 * Extract the Google Sheets spreadsheet ID from a URL or raw ID string.
 */
export function extractGoogleSheetId(input) {
  const s = String(input || '').trim();
  const m = /\/spreadsheets\/d\/([a-zA-Z0-9_-]{15,})/.exec(s);
  if (m) return m[1];
  if (/^[a-zA-Z0-9_-]{20,}$/.test(s)) return s;
  return null;
}

/**
 * Fetch and parse a Google Sheet directly from the browser via GViz CSV endpoints
 * (works when the copy sheet is shared as "Anyone with the link can view").
 */
export async function parseGoogleSheetUrl(urlOrId, options = {}) {
  const sheetId = extractGoogleSheetId(urlOrId);
  if (!sheetId) {
    throw new Error('Invalid Google Sheets link or ID.');
  }

  const tabGroups = [
    { day: 'Monday', names: ['Monday', 'MONDAY'] },
    { day: 'Tuesday', names: ['Tuesday', 'TUESDAY'] },
    { day: 'Wednesday', names: ['WEDNESDAY', 'Wednesday'] },
    { day: 'Thursday', names: ['Thursday', 'THURSDAY'] },
    { day: 'Friday', names: ['Friday', 'FRIDAY'] },
    { day: 'Saturday', names: ['Saturday', 'SATURDAY'] },
  ];

  const allClasses = [];
  const fetchedTabs = [];

  for (const group of tabGroups) {
    let tabClasses = [];
    for (const tabName of group.names) {
      const url = `https://docs.google.com/spreadsheets/d/${sheetId}/gviz/tq?tqx=out:csv&sheet=${encodeURIComponent(tabName)}`;
      const res = await fetch(url);
      if (!res.ok) continue;
      const text = await res.text();
      if (!text || text.trim().startsWith('<!DOCTYPE') || text.trim().startsWith('<html')) {
        throw new Error('Sheet is private. Set sharing on your "sgc routine" copy to "Anyone with the link → Viewer" for live web sync, or upload the .xlsx export instead.');
      }
      const grid = parseCsvToGrid(text);
      const parsed = parseCollegeSheetGrid(grid, group.day);
      if (parsed.length > 0) {
        tabClasses = parsed;
        fetchedTabs.push(tabName);
        break;
      }
    }
    allClasses.push(...tabClasses);
  }

  const result = filterBengaliDepartment(allClasses, options);
  result.sourceName = 'sgc routine';
  result.sourceSheetId = sheetId;
  result.sourceFile = 'Google Sheet (live sync)';
  result.sheetsScanned = fetchedTabs;
  return result;
}

