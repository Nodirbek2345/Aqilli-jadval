import type {
  Group,
  Lesson,
  Room,
  Subject,
  Teacher,
  TimetableEntry,
} from '../stores/useDataStore';

export interface MergedRegion {
  startRow: number;
  startCol: number;
  endRow: number;
  endCol: number;
}

export interface ExcelSheetData {
  name: string;
  rows: string[][];
  mergedRegions: MergedRegion[];
}

export interface ExcelWorkbookData {
  fileName: string;
  sheets: ExcelSheetData[];
}

export interface ExistingStoreSnapshot {
  teachers: Teacher[];
  groups: Group[];
  subjects: Subject[];
  rooms: Room[];
  lessons: Lesson[];
}

export interface ParsedExcelImport {
  fileName: string;
  detectedSheets: { name: string; kind: string; detail: string }[];
  warnings: string[];
  teachers: Teacher[];
  groups: Group[];
  subjects: Subject[];
  rooms: Room[];
  lessons: Lesson[];
  timetable: TimetableEntry[];
  hasSchedule: boolean;
}

const SUBJECT_COLORS = [
  '#3b82f6', '#ef4444', '#22c55e', '#f59e0b', '#8b5cf6',
  '#ec4899', '#14b8a6', '#f97316', '#06b6d4', '#84cc16',
];

const uid = () =>
  typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
    ? crypto.randomUUID()
    : `${Math.random().toString(36).slice(2, 10)}${Date.now().toString(36)}`;

const nowIso = () => new Date().toISOString();

export function normalizeExcelText(raw: string): string {
  return (raw || '')
    .replace(/[\u2018\u2019\u02BB\u02BC\u2032`´]/g, "'")
    .replace(/\u00A0/g, ' ')
    .replace(/[ \t]+/g, ' ')
    .trim()
    .toLowerCase();
}

function cleanDisplay(raw: string): string {
  return (raw || '')
    .replace(/\u00A0/g, ' ')
    .replace(/\r/g, '')
    .trim();
}

function parsePositiveInt(raw: string | undefined, fallback: number): number {
  if (!raw) return fallback;
  const cleaned = raw.replace(',', '.').replace(/[^\d.]/g, '');
  if (!cleaned) return fallback;
  const num = Number(cleaned);
  if (!Number.isFinite(num) || num <= 0) return fallback;
  return Math.round(num);
}

function parseDayIndex(raw: string): number | null {
  const s = normalizeExcelText(raw).replace(/[^a-zа-яё]/gi, '');
  if (!s) return null;
  if (s.startsWith('dushan') || s === 'du' || s === 'dush' || s.startsWith('понед') || s === 'пн' || s.startsWith('mon')) return 0;
  if (s.startsWith('seshan') || s === 'se' || s === 'sesh' || s.startsWith('вторн') || s === 'вт' || s.startsWith('tue')) return 1;
  if (s.startsWith('chorshan') || s === 'ch' || s === 'chor' || s.startsWith('сред') || s === 'ср' || s.startsWith('wed')) return 2;
  if (s.startsWith('payshan') || s === 'pa' || s === 'paysh' || s.startsWith('четв') || s === 'чт' || s.startsWith('thu')) return 3;
  if (s.startsWith('juma') || s === 'ju' || s === 'jum' || s.startsWith('пятн') || s === 'пт' || s.startsWith('fri')) return 4;
  if (s.startsWith('shanba') || s === 'sh' || s === 'shan' || s.startsWith('субб') || s === 'сб' || s.startsWith('sat')) return 5;
  return null;
}

function parsePairNumber(raw: string): number | null {
  const s = normalizeExcelText(raw);
  if (!s) return null;
  // Ignore lines that are obviously clock times only, e.g. "08:00-09:20"
  const firstLine = s.split('\n')[0].trim();
  const m = firstLine.match(/(\d+)/);
  if (!m) return null;
  const n = Number(m[1]);
  if (!Number.isInteger(n) || n < 1 || n > 12) return null;
  return n;
}

function makeShortName(name: string): string {
  const words = cleanDisplay(name).split(/\s+/).filter(Boolean);
  if (words.length === 0) return '';
  if (words.length === 1) return words[0].slice(0, 5);
  return words
    .slice(0, 3)
    .map((w) => w[0])
    .join('')
    .toUpperCase();
}

function parseGradeFromText(text: string): number | null {
  const m = normalizeExcelText(text).match(/\b([1-9]|1[0-1])\s*[- ]?\s*(kurs|sinf|курс|класс)\b/);
  return m ? Number(m[1]) : null;
}

function cleanGroupTitle(raw: string): string {
  const cleaned = cleanDisplay(raw).replace(/\s+/g, ' ');
  const stripped = cleaned
    .replace(/\s*(guruh(ining)?|sinf(ining)?)\s*(dars\s*)?jadvali$/i, '')
    .replace(/\s*dars\s*jadvali$/i, '')
    .replace(/\s*jadvali$/i, '')
    .trim();
  return stripped || cleaned;
}

function splitTeacherNames(raw: string): string[] {
  if (!raw) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const part of raw.split(/[\n,;+]+/)) {
    const clean = cleanDisplay(part);
    if (!clean) continue;
    const k = normalizeExcelText(clean);
    if (!seen.has(k)) {
      seen.add(k);
      out.push(clean);
    }
  }
  return out;
}

function expandMergedRows(sheet: ExcelSheetData): string[][] {
  const grid = sheet.rows.map((r) => [...r]);
  for (const m of sheet.mergedRegions || []) {
    const val = grid[m.startRow]?.[m.startCol] ?? '';
    if (!val) continue;
    for (let r = m.startRow; r <= m.endRow; r++) {
      if (!grid[r]) continue;
      for (let c = m.startCol; c <= m.endCol; c++) {
        if (!grid[r][c]) grid[r][c] = val;
      }
    }
  }
  return grid;
}

function findHeaderRow(rows: string[][], maxScan = 15): { rowIdx: number; headers: string[] } | null {
  for (let r = 0; r < Math.min(rows.length, maxScan); r++) {
    const norm = rows[r].map(normalizeExcelText);
    const nonEmpty = norm.filter(Boolean);
    if (nonEmpty.length < 2) continue;
    return { rowIdx: r, headers: norm };
  }
  return null;
}

function colIndex(headers: string[], predicates: ((h: string) => boolean)[]): number {
  for (const pred of predicates) {
    const idx = headers.findIndex((h) => h && pred(h));
    if (idx !== -1) return idx;
  }
  return -1;
}

function isOfficialScheduleHeader(row: string[]): boolean {
  const norm = row.map(normalizeExcelText);
  const hasDay = norm.some((c) => c.includes('hafta') && c.includes('kun'));
  const hasPair = norm.some((c) => c.includes('tartib') || c.includes('para') || c === '№');
  const hasSubj = norm.some((c) => c.includes('fan'));
  return hasDay && hasPair && hasSubj;
}

function isGroupMatrixSheet(rows: string[][]): { headerRow: number; pairCol: number; dayCols: { col: number; day: number }[] } | null {
  for (let r = 0; r < Math.min(rows.length, 10); r++) {
    const row = rows[r];
    let pairCol = -1;
    const dayCols: { col: number; day: number }[] = [];
    row.forEach((cell, c) => {
      const n = normalizeExcelText(cell);
      if (pairCol === -1 && (n.includes('para') || n.includes('vaqt') || n.includes('soat'))) {
        pairCol = c;
      }
      const d = parseDayIndex(cell);
      if (d !== null && !dayCols.some((x) => x.day === d)) {
        dayCols.push({ col: c, day: d });
      }
    });
    if (pairCol !== -1 && dayCols.length >= 3) {
      return { headerRow: r, pairCol, dayCols };
    }
  }
  return null;
}

function isMasterGridSheet(rows: string[][]): {
  dayRow: number;
  subHeaderRow: number;
  groupCol: number;
  slots: { col: number; day: number; slot: number }[];
} | null {
  for (let r = 0; r < Math.min(rows.length, 8); r++) {
    const row = rows[r];
    const dayHits: { col: number; day: number }[] = [];
    row.forEach((cell, c) => {
      const d = parseDayIndex(cell);
      if (d !== null) dayHits.push({ col: c, day: d });
    });
    const uniqueDays = new Set(dayHits.map((x) => x.day));
    if (uniqueDays.size < 3 || r + 1 >= rows.length) continue;

    // Require subheader row with pair indices (e.g. 1-p, 2-p, 1, 2)
    const subRow = rows[r + 1];
    const slots: { col: number; day: number; slot: number }[] = [];
    const seenPerDay = new Map<number, number>();
    for (const hit of dayHits) {
      const subVal = subRow[hit.col] || '';
      const pNum = parsePairNumber(subVal);
      if (pNum !== null) {
        slots.push({ col: hit.col, day: hit.day, slot: pNum - 1 });
      } else {
        const next = seenPerDay.get(hit.day) ?? 0;
        seenPerDay.set(hit.day, next + 1);
        slots.push({ col: hit.col, day: hit.day, slot: next });
      }
    }

    const groupCol = Math.max(0, dayHits[0].col - 1);
    const hasSubHeaderPairs = subRow.slice(dayHits[0].col).filter((v) => parsePairNumber(v) !== null).length >= 3;
    if (hasSubHeaderPairs && slots.length >= 3) {
      return { dayRow: r, subHeaderRow: r + 1, groupCol, slots };
    }
  }
  return null;
}

function parseSubjectType(raw: string): Subject['type'] {
  const s = normalizeExcelText(raw);
  if (s.includes('lab') || s.includes('лаб')) return 'lab';
  if (s.includes('elect') || s.includes('tanlov') || s.includes('амал') || s.includes('practice')) return 'elective';
  return 'academic';
}

function parseRoomType(raw: string): Room['type'] {
  const s = normalizeExcelText(raw);
  if (s.includes('lab') || s.includes('лаб')) return 'lab';
  if (s.includes('comp') || s.includes('komp') || s.includes('инф') || s.includes('it')) return 'computer';
  if (s.includes('gym') || s.includes('sport') || s.includes('зал')) return 'gym';
  if (s.includes('other') || s.includes('boshqa')) return 'other';
  return 'classroom';
}

export function parseExcelWorkbook(
  wb: ExcelWorkbookData,
  existing: ExistingStoreSnapshot
): ParsedExcelImport {
  const warnings: string[] = [];
  const detectedSheets: { name: string; kind: string; detail: string }[] = [];

  const teacherByKey = new Map<string, Teacher>();
  const groupByKey = new Map<string, Group>();
  const subjectByKey = new Map<string, Subject>();
  const roomByKey = new Map<string, Room>();

  for (const t of existing.teachers) teacherByKey.set(normalizeExcelText(t.name), t);
  for (const g of existing.groups) groupByKey.set(normalizeExcelText(g.name), g);
  for (const s of existing.subjects) {
    subjectByKey.set(normalizeExcelText(s.name), s);
    if (s.shortName) subjectByKey.set(normalizeExcelText(s.shortName), s);
  }
  for (const r of existing.rooms) roomByKey.set(normalizeExcelText(r.name), r);

  const newTeachers: Teacher[] = [];
  const newGroups: Group[] = [];
  const newSubjects: Subject[] = [];
  const newRooms: Room[] = [];
  const newLessons: Lesson[] = [];
  const timetableEntries: TimetableEntry[] = [];

  let colorIdx = existing.subjects.length;
  const ts = nowIso();

  const getOrCreateTeacher = (rawName: string, extra?: Partial<Teacher>): Teacher => {
    const clean = cleanDisplay(rawName);
    const key = normalizeExcelText(clean);
    const found = teacherByKey.get(key);
    if (found) return found;
    const item: Teacher = {
      id: uid(),
      name: clean,
      phone: extra?.phone || '',
      email: extra?.email || '',
      subjects: extra?.subjects || [],
      maxHoursPerWeek: extra?.maxHoursPerWeek || 36,
      createdAt: ts,
    };
    teacherByKey.set(key, item);
    newTeachers.push(item);
    return item;
  };

  const getOrCreateGroup = (rawName: string, extra?: Partial<Group>): Group => {
    const clean = cleanDisplay(rawName);
    const key = normalizeExcelText(clean);
    const found = groupByKey.get(key);
    if (found) return found;
    const item: Group = {
      id: uid(),
      name: clean,
      studentCount: extra?.studentCount || 25,
      shift: extra?.shift || 1,
      grade: extra?.grade || 1,
      createdAt: ts,
    };
    groupByKey.set(key, item);
    newGroups.push(item);
    return item;
  };

  const getOrCreateSubject = (rawName: string, extra?: Partial<Subject>): Subject => {
    const clean = cleanDisplay(rawName);
    const key = normalizeExcelText(clean);
    const found = subjectByKey.get(key);
    if (found) return found;
    const item: Subject = {
      id: uid(),
      name: clean,
      shortName: extra?.shortName || makeShortName(clean),
      weeklyHours: extra?.weeklyHours || 2,
      type: extra?.type || 'academic',
      color: extra?.color || SUBJECT_COLORS[colorIdx++ % SUBJECT_COLORS.length],
      createdAt: ts,
    };
    subjectByKey.set(key, item);
    if (item.shortName) {
      const sk = normalizeExcelText(item.shortName);
      if (!subjectByKey.has(sk)) subjectByKey.set(sk, item);
    }
    newSubjects.push(item);
    return item;
  };

  const getOrCreateRoom = (rawName: string, extra?: Partial<Room>): Room => {
    const clean = cleanDisplay(rawName);
    const key = normalizeExcelText(clean);
    const found = roomByKey.get(key);
    if (found) return found;
    const item: Room = {
      id: uid(),
      name: clean,
      capacity: extra?.capacity || 30,
      type: extra?.type || 'classroom',
      building: extra?.building || '',
      createdAt: ts,
    };
    roomByKey.set(key, item);
    newRooms.push(item);
    return item;
  };

  // Pre-expand merged regions for every sheet.
  const expandedSheets = wb.sheets.map((sheet) => ({
    sheet,
    grid: expandMergedRows(sheet),
  }));

  // If workbook contains detailed group matrix sheets (from export_excel), prefer them over summary sheets.
  const hasDetailedGroupMatrices = expandedSheets.some(({ grid }) => isGroupMatrixSheet(grid) !== null);
  const hasOfficialSchedules = expandedSheets.some(({ grid }) => grid.some(isOfficialScheduleHeader));

  // Track scheduled occurrences so we build exact Lesson weeklyHours after parsing schedule sheets.
  type OccurrenceKey = string;
  const lessonByScheduleKey = new Map<OccurrenceKey, Lesson>();
  const existingLessonByExact = new Map<string, Lesson>();
  for (const l of existing.lessons) {
    const exact = `${l.groupId}|${l.subjectId}|${[...l.teacherIds].sort().join(',')}|${l.teachingMode || 'TeamTeaching'}`;
    existingLessonByExact.set(exact, l);
  }

  const recordScheduledSlot = (params: {
    group: Group;
    subject: Subject;
    teachers: Teacher[];
    room: Room | null;
    day: number;
    slot: number;
    isSplit: boolean;
  }) => {
    const teachingMode: Lesson['teachingMode'] = params.isSplit ? 'SplitTeaching' : 'TeamTeaching';
    const teacherIds = params.teachers.map((t) => t.id);
    const key = `${params.group.id}|${params.subject.id}|${[...teacherIds].sort().join(',')}|${teachingMode}`;
    let lesson = lessonByScheduleKey.get(key);
    if (!lesson) {
      lesson = {
        id: uid(),
        subjectId: params.subject.id,
        teacherIds,
        groupId: params.group.id,
        weeklyHours: 0,
        teachingMode,
        createdAt: ts,
      };
      lessonByScheduleKey.set(key, lesson);
      newLessons.push(lesson);
    }
    lesson.weeklyHours += 1;

    timetableEntries.push({
      id: uid(),
      day: params.day,
      slot: params.slot,
      lessonId: lesson.id,
      roomId: params.room?.id || 'no-room',
    });
  };

  for (const { sheet, grid } of expandedSheets) {
    if (grid.length === 0) continue;
    const sheetNorm = normalizeExcelText(sheet.name);

    // 1. Official Vertical Schedule format (from export_schedule_xlsx / texnikum schedules)
    const officialHeaders: number[] = [];
    grid.forEach((row, idx) => {
      if (isOfficialScheduleHeader(row)) officialHeaders.push(idx);
    });
    if (officialHeaders.length > 0) {
      const sheetGrade = parseGradeFromText(sheet.name) ?? 1;
      let groupCount = 0;
      let entryCount = 0;

      for (let hIdx = 0; hIdx < officialHeaders.length; hIdx++) {
        const headerRow = officialHeaders[hIdx];
        const nextHeader = officialHeaders[hIdx + 1] ?? grid.length;
        const hNorm = grid[headerRow].map(normalizeExcelText);

        const dayCol = colIndex(hNorm, [(h) => h.includes('hafta') && h.includes('kun'), (h) => h.includes('kun')]);
        const pairCol = colIndex(hNorm, [(h) => h.includes('tartib') || h.includes('para') || h === '№']);
        const subjCol = colIndex(hNorm, [(h) => h.includes('fan')]);
        const teacherCol = colIndex(hNorm, [(h) => h.includes("o'qituvchi") || h.includes('teacher') || h.includes('препод')]);
        const roomCol = colIndex(hNorm, [(h) => h.includes('xona') || h.includes('room') || h.includes('ауд')]);

        // Find group title right above header row
        let groupTitle = '';
        for (let r = headerRow - 1; r >= Math.max(0, headerRow - 3); r--) {
          const candidate = grid[r].find((c) => {
            const n = normalizeExcelText(c);
            return n && !n.includes('tasdiqlayman') && !n.includes('direktor') && !n.includes('yil');
          });
          if (candidate) {
            groupTitle = cleanGroupTitle(candidate);
            break;
          }
        }
        const group = getOrCreateGroup(groupTitle || `${sheet.name}-${hIdx + 1}`, { grade: sheetGrade });
        groupCount++;

        // Collect rows in this group block grouped by (day, slot) so split pairs are detected accurately.
        const rawSlotRows = new Map<string, { day: number; slot: number; subject: string; teacher: string; room: string }[]>();
        let currentDay: number | null = null;
        let currentPair: number | null = null;

        for (let r = headerRow + 1; r < nextHeader; r++) {
          const row = grid[r];
          if (!row) continue;
          const joinedNorm = normalizeExcelText(row.join(' '));
          if (
            !joinedNorm ||
            joinedNorm.includes('tasdiqlayman') ||
            joinedNorm.includes("o'quv metodik") ||
            joinedNorm.includes('metodist') ||
            joinedNorm.includes('direktor')
          ) {
            if (currentDay !== null && joinedNorm.includes("o'quv metodik")) break;
            if (currentDay !== null && joinedNorm.includes('tasdiqlayman')) break;
            continue;
          }

          const dParsed = dayCol >= 0 ? parseDayIndex(row[dayCol] || '') : null;
          if (dParsed !== null) {
            if (currentDay !== dParsed) currentPair = null;
            currentDay = dParsed;
          }
          const pParsed = pairCol >= 0 ? parsePairNumber(row[pairCol] || '') : null;
          if (pParsed !== null) currentPair = pParsed;

          const subjText = subjCol >= 0 ? cleanDisplay(row[subjCol] || '') : '';
          if (!subjText || currentDay === null || currentPair === null) continue;

          const teacherText = teacherCol >= 0 ? cleanDisplay(row[teacherCol] || '') : '';
          const roomText = roomCol >= 0 ? cleanDisplay(row[roomCol] || '') : '';
          const slotKey = `${currentDay}|${currentPair - 1}`;
          const list = rawSlotRows.get(slotKey) || [];
          list.push({ day: currentDay, slot: currentPair - 1, subject: subjText, teacher: teacherText, room: roomText });
          rawSlotRows.set(slotKey, list);
        }

        for (const list of rawSlotRows.values()) {
          const isSplit = list.length >= 2;
          for (const rec of list) {
            const subject = getOrCreateSubject(rec.subject);
            const teachers = splitTeacherNames(rec.teacher).map((n) => getOrCreateTeacher(n));
            const room = rec.room ? getOrCreateRoom(rec.room) : null;
            recordScheduledSlot({ group, subject, teachers, room, day: rec.day, slot: rec.slot, isSplit });
            entryCount++;
          }
        }
      }

      detectedSheets.push({
        name: sheet.name,
        kind: 'Namunaviy jadval',
        detail: `${groupCount} guruh, ${entryCount} ta dars katagi`,
      });
      continue;
    }

    // 2. Skip summary sheets from our own excel.rs export when detailed sheets exist
    if (
      (hasDetailedGroupMatrices || hasOfficialSchedules) &&
      (sheetNorm === 'umumiy jadval' || sheetNorm === "o'qituvchilar")
    ) {
      continue;
    }

    // 3. Detailed per-group matrix sheet (from export_excel group tabs)
    const matrixMeta = isGroupMatrixSheet(grid);
    if (matrixMeta) {
      const groupName = cleanGroupTitle(
        grid
          .slice(0, matrixMeta.headerRow)
          .flat()
          .find((c) => normalizeExcelText(c).includes('jadval')) || sheet.name
      );
      const group = getOrCreateGroup(groupName || sheet.name, {
        grade: parseGradeFromText(sheet.name) ?? 1,
      });
      let entryCount = 0;

      for (let r = matrixMeta.headerRow + 1; r < grid.length; r++) {
        const row = grid[r];
        const pNum = parsePairNumber(row[matrixMeta.pairCol] || '');
        if (pNum === null) continue;
        const slot = pNum - 1;

        for (const { col, day } of matrixMeta.dayCols) {
          const rawCell = cleanDisplay(row[col] || '');
          if (!rawCell) continue;
          const blocks = rawCell.split(/\n?---\n?/).map((b) => b.trim()).filter(Boolean);
          const isSplit = blocks.length >= 2;
          for (const block of blocks) {
            const lines = block.split('\n').map(cleanDisplay).filter(Boolean);
            if (lines.length === 0) continue;
            const subject = getOrCreateSubject(lines[0]);
            const teachers = lines.length >= 2 ? splitTeacherNames(lines[1]).map((n) => getOrCreateTeacher(n)) : [];
            const room = lines.length >= 3 ? getOrCreateRoom(lines[2]) : null;
            recordScheduledSlot({ group, subject, teachers, room, day, slot, isSplit });
            entryCount++;
          }
        }
      }

      detectedSheets.push({
        name: sheet.name,
        kind: 'Guruh jadvali',
        detail: `${group.name}: ${entryCount} ta dars katagi`,
      });
      continue;
    }

    // 4. Master Grid sheet ("Umumiy jadval" standalone)
    const masterMeta = isMasterGridSheet(grid);
    if (masterMeta) {
      let groupCount = 0;
      let entryCount = 0;
      for (let r = masterMeta.subHeaderRow + 1; r < grid.length; r++) {
        const row = grid[r];
        const gName = cleanDisplay(row[masterMeta.groupCol] || '');
        if (!gName) continue;
        const group = getOrCreateGroup(gName);
        groupCount++;

        for (const { col, day, slot } of masterMeta.slots) {
          const rawCell = cleanDisplay(row[col] || '');
          if (!rawCell) continue;
          const parts = rawCell.split('/').map((p) => p.trim()).filter(Boolean);
          const isSplit = parts.length >= 2;
          for (const part of parts) {
            const lines = part.split('\n').map(cleanDisplay).filter(Boolean);
            if (lines.length === 0) continue;
            const subject = getOrCreateSubject(lines[0]);
            const room = lines.length >= 2 ? getOrCreateRoom(lines[1]) : null;
            recordScheduledSlot({ group, subject, teachers: [], room, day, slot, isSplit });
            entryCount++;
          }
        }
      }
      detectedSheets.push({
        name: sheet.name,
        kind: 'Umumiy jadval',
        detail: `${groupCount} guruh, ${entryCount} ta dars katagi`,
      });
      continue;
    }

    // 5. Tabular entity or workload sheet
    const header = findHeaderRow(grid);
    if (!header) continue;
    const h = header.headers;
    const dataRows = grid.slice(header.rowIdx + 1).filter((r) => r.some((c) => cleanDisplay(c) !== ''));
    if (dataRows.length === 0) continue;

    const lessonSubjCol = colIndex(h, [(x) => x.includes('fan') || x.includes('modul') || x.includes('subject') || x.includes('предмет')]);
    const lessonTeachCol = colIndex(h, [(x) => x.includes("o'qituvchi") || x.includes('teacher') || x.includes('учитель') || x.includes('препод')]);
    const lessonGroupCol = colIndex(h, [(x) => x.includes('guruh') || x.includes('sinf') || x.includes('group') || x.includes('class') || x.includes('группа') || x.includes('класс')]);

    // 5a. Workload / Lessons table (Subject + Teacher + Group)
    if (lessonSubjCol !== -1 && lessonTeachCol !== -1 && lessonGroupCol !== -1) {
      const hoursCol = colIndex(h, [(x) => x.includes('para') || x.includes('soat') || x.includes('hour') || x.includes('hafta') || x.includes('yuklama') || x.includes('час')]);
      const splitCol = colIndex(h, [(x) => x.includes('split') || x.includes("bo'lin") || x.includes('подгр')]);
      let added = 0;

      for (const row of dataRows) {
        const sName = cleanDisplay(row[lessonSubjCol] || '');
        const tRaw = cleanDisplay(row[lessonTeachCol] || '');
        const gName = cleanDisplay(row[lessonGroupCol] || '');
        if (!sName || !gName) continue;

        const subject = getOrCreateSubject(sName);
        const group = getOrCreateGroup(gName);
        const teachers = splitTeacherNames(tRaw).map((n) => getOrCreateTeacher(n));
        if (teachers.length === 0) continue;

        const weeklyHours = parsePositiveInt(hoursCol >= 0 ? row[hoursCol] : undefined, subject.weeklyHours || 2);
        const splitNorm = splitCol >= 0 ? normalizeExcelText(row[splitCol] || '') : '';
        const teachingMode: Lesson['teachingMode'] =
          teachers.length > 1 && (splitNorm === 'ha' || splitNorm === 'true' || splitNorm === '1' || splitNorm.includes('split'))
            ? 'SplitTeaching'
            : 'TeamTeaching';

        const exactKey = `${group.id}|${subject.id}|${teachers.map((t) => t.id).sort().join(',')}|${teachingMode}`;
        if (!existingLessonByExact.has(exactKey) && !lessonByScheduleKey.has(exactKey)) {
          const lesson: Lesson = {
            id: uid(),
            subjectId: subject.id,
            teacherIds: teachers.map((t) => t.id),
            groupId: group.id,
            weeklyHours,
            teachingMode,
            createdAt: ts,
          };
          lessonByScheduleKey.set(exactKey, lesson);
          newLessons.push(lesson);
          added++;
        }
      }
      detectedSheets.push({ name: sheet.name, kind: 'Darslar (Yuklama)', detail: `${added} ta yangi dars` });
      continue;
    }

    // 5b. Teachers sheet
    const looksTeachers =
      sheetNorm.includes("o'qituvchi") ||
      sheetNorm.includes('teacher') ||
      sheetNorm.includes('учител') ||
      sheetNorm.includes('препод') ||
      h.some((x) => x.includes('f.i.sh') || x.includes('fio') || x.includes('telefon') || x.includes('phone') || x.includes('email'));
    if (looksTeachers) {
      const nameCol = colIndex(h, [
        (x) => x.includes('ism') || x.includes('f.i.sh') || x.includes('fio') || x.includes('name') || x.includes("o'qituvchi") || x.includes('фио') || x.includes('имя'),
        () => true,
      ]);
      const phoneCol = colIndex(h, [(x) => x.includes('telefon') || x.includes('tel') || x.includes('phone') || x.includes('тел')]);
      const emailCol = colIndex(h, [(x) => x.includes('email') || x.includes('pochta') || x.includes('mail')]);
      const maxCol = colIndex(h, [(x) => x.includes('max') || x.includes('para') || x.includes('soat') || x.includes('hour') || x.includes('yuklama') || x.includes('час')]);

      const before = newTeachers.length;
      for (const row of dataRows) {
        const name = cleanDisplay(row[nameCol] || '');
        if (!name) continue;
        getOrCreateTeacher(name, {
          phone: phoneCol >= 0 ? cleanDisplay(row[phoneCol] || '') : '',
          email: emailCol >= 0 ? cleanDisplay(row[emailCol] || '') : '',
          maxHoursPerWeek: parsePositiveInt(maxCol >= 0 ? row[maxCol] : undefined, 18),
        });
      }
      detectedSheets.push({ name: sheet.name, kind: "O'qituvchilar", detail: `${newTeachers.length - before} ta yangi` });
      continue;
    }

    // 5c. Groups sheet
    const looksGroups =
      sheetNorm.includes('guruh') ||
      sheetNorm.includes('sinf') ||
      sheetNorm.includes('group') ||
      sheetNorm.includes('групп') ||
      sheetNorm.includes('класс') ||
      h.some((x) => x.includes('student') || x.includes("o'quvchi") || x.includes('talaba') || x.includes('kurs') || x.includes('smena'));
    if (looksGroups) {
      const nameCol = colIndex(h, [(x) => x.includes('guruh') || x.includes('sinf') || x.includes('name') || x.includes('nom') || x.includes('group') || x.includes('групп')]);
      const countCol = colIndex(h, [(x) => x.includes("o'quvchi") || x.includes('talaba') || x.includes('student') || x.includes('soni') || x.includes('колич')]);
      const gradeCol = colIndex(h, [(x) => x.includes('kurs') || x.includes('grade') || x.includes('курс') || x.includes('bosqich')]);
      const shiftCol = colIndex(h, [(x) => x.includes('smena') || x.includes('shift') || x.includes('смен')]);

      const before = newGroups.length;
      for (const row of dataRows) {
        const name = cleanDisplay(row[nameCol !== -1 ? nameCol : 0] || '');
        if (!name) continue;
        getOrCreateGroup(name, {
          studentCount: parsePositiveInt(countCol >= 0 ? row[countCol] : undefined, 25),
          grade: parsePositiveInt(gradeCol >= 0 ? row[gradeCol] : undefined, 1),
          shift: parsePositiveInt(shiftCol >= 0 ? row[shiftCol] : undefined, 1),
        });
      }
      detectedSheets.push({ name: sheet.name, kind: 'Guruhlar', detail: `${newGroups.length - before} ta yangi` });
      continue;
    }

    // 5d. Subjects sheet
    const looksSubjects =
      sheetNorm.includes('fan') ||
      sheetNorm.includes('modul') ||
      sheetNorm.includes('subject') ||
      sheetNorm.includes('предмет') ||
      h.some((x) => x.includes('qisqa') || x.includes('short') || x.includes('weeklyhour') || x.includes('haftalik'));
    if (looksSubjects) {
      const nameCol = colIndex(h, [(x) => x.includes('fan') || x.includes('modul') || x.includes('name') || x.includes('nom') || x.includes('subject') || x.includes('предмет')]);
      const shortCol = colIndex(h, [(x) => x.includes('qisqa') || x.includes('short') || x.includes('сокр')]);
      const hoursCol = colIndex(h, [(x) => x.includes('para') || x.includes('soat') || x.includes('hafta') || x.includes('hour') || x.includes('час')]);
      const typeCol = colIndex(h, [(x) => x.includes('tur') || x.includes('type') || x.includes('тип')]);

      const before = newSubjects.length;
      for (const row of dataRows) {
        const name = cleanDisplay(row[nameCol !== -1 ? nameCol : 0] || '');
        if (!name) continue;
        getOrCreateSubject(name, {
          shortName: shortCol >= 0 ? cleanDisplay(row[shortCol] || '') : '',
          weeklyHours: parsePositiveInt(hoursCol >= 0 ? row[hoursCol] : undefined, 2),
          type: parseSubjectType(typeCol >= 0 ? row[typeCol] || '' : ''),
        });
      }
      detectedSheets.push({ name: sheet.name, kind: 'Fanlar', detail: `${newSubjects.length - before} ta yangi` });
      continue;
    }

    // 5e. Rooms sheet
    const looksRooms =
      sheetNorm.includes('xona') ||
      sheetNorm.includes('room') ||
      sheetNorm.includes('auditor') ||
      sheetNorm.includes('кабин') ||
      h.some((x) => x.includes("sig'im") || x.includes('capacity') || x.includes('bino') || x.includes('building'));
    if (looksRooms) {
      const nameCol = colIndex(h, [(x) => x.includes('xona') || x.includes('name') || x.includes('nom') || x.includes('room') || x.includes('кабин')]);
      const capCol = colIndex(h, [(x) => x.includes("sig'im") || x.includes('capacity') || x.includes("o'rin") || x.includes('вмест')]);
      const bldCol = colIndex(h, [(x) => x.includes('bino') || x.includes('building') || x.includes('корп')]);
      const typeCol = colIndex(h, [(x) => x.includes('tur') || x.includes('type') || x.includes('тип')]);

      const before = newRooms.length;
      for (const row of dataRows) {
        const name = cleanDisplay(row[nameCol !== -1 ? nameCol : 0] || '');
        if (!name) continue;
        getOrCreateRoom(name, {
          capacity: parsePositiveInt(capCol >= 0 ? row[capCol] : undefined, 30),
          building: bldCol >= 0 ? cleanDisplay(row[bldCol] || '') : '',
          type: parseRoomType(typeCol >= 0 ? row[typeCol] || '' : ''),
        });
      }
      detectedSheets.push({ name: sheet.name, kind: 'Xonalar', detail: `${newRooms.length - before} ta yangi` });
      continue;
    }

    warnings.push(`"${sheet.name}" varag'i tanilmadi — ustun nomlarini tekshiring (Shablon .xlsx dan foydalanishingiz mumkin).`);
  }

  return {
    fileName: wb.fileName,
    detectedSheets,
    warnings,
    teachers: newTeachers,
    groups: newGroups,
    subjects: newSubjects,
    rooms: newRooms,
    lessons: newLessons,
    timetable: timetableEntries,
    hasSchedule: timetableEntries.length > 0,
  };
}
