import type {
  ExportHeaderConfig,
  Group as StoreGroup,
  Lesson,
  PairSlotConfig,
  Room,
  Subject,
  Teacher,
  TimetableEntry,
} from '../stores/useDataStore';
import { getGroupPairSlots, type ShiftPairSlots } from './scheduleConfig';

export type Header = ExportHeaderConfig;

export const DEFAULT_HEADER: Header = {
  directorLine: 'Surxondaryo yuridik texnikumi\ndirektori v.v.b:________ Boltayev K.J.',
  dateLine: '“_______” ______________ 2026 yil',
  methodistTitle: 'O‘quv metodik bo‘lim boshlig‘i:',
  methodistName: 'K. Xurramov',
};

const LEGACY_PLACEHOLDERS = new Set([
  'Direktor:\n________________',
  '«___» __________ 202__ yil',
  '________________',
]);

export function resolveExportHeader(header?: Partial<Header> | null): Header {
  const pick = (value: string | undefined, fallback: string) => {
    const trimmed = (value ?? '').trim();
    if (!trimmed || LEGACY_PLACEHOLDERS.has(trimmed)) return fallback;
    return value as string;
  };
  return {
    directorLine: pick(header?.directorLine, DEFAULT_HEADER.directorLine),
    dateLine: pick(header?.dateLine, DEFAULT_HEADER.dateLine),
    methodistTitle: pick(header?.methodistTitle, DEFAULT_HEADER.methodistTitle),
    methodistName: pick(header?.methodistName, DEFAULT_HEADER.methodistName),
  };
}
export type Entry = { subject: string; teacher: string; room: string };
export type Pair = { number: number; time?: string; entries: Entry[] };
export type Day = { name: string; pairs: Pair[] };
export type Group = { title: string; days: Day[] };
export type Sheet = { name: string; groups: Group[] }; // name: <=31 belgi, takrorlanmas, []:*?/\ siz
export type ScheduleDoc = { header: Header; sheets: Sheet[] };

// Store'dagi ma'lumotni shu ko'rinishga o'tkazish
export type FlatLesson = {
  day: number; // 0 = Dushanba
  pair: number; // 1 dan
  half?: 0 | 1; // bo'lingan para: 0 = yuqori qator, 1 = pastki
  subject: string;
  teacher: string;
  room?: string;
};

export const SCHEDULE_DAY_NAMES = [
  'Dushanba',
  'Seshanba',
  'Chorshanba',
  'Payshanba',
  'Juma',
  'Shanba',
];

const join = (xs: string[]) => [...new Set(xs.filter(Boolean))].join('\n');

const toEntry = (ls: FlatLesson[]): Entry => ({
  subject: join(ls.map((l) => l.subject)),
  teacher: join(ls.map((l) => l.teacher)),
  room: join(ls.map((l) => l.room ?? '')),
});

export function sanitizeSheetName(raw: string, used: Set<string>): string {
  const cleaned = raw.replace(/[\\/?*[\]:]/g, '-').trim() || 'Jadval';
  const base = cleaned.slice(0, 28);
  let candidate = base;
  let suffix = 2;
  while (used.has(candidate.toLowerCase())) {
    const ext = `_${suffix}`;
    candidate = `${base.slice(0, Math.max(1, 31 - ext.length))}${ext}`;
    suffix++;
  }
  used.add(candidate.toLowerCase());
  return candidate;
}

export function buildGroup(
  title: string,
  lessons: FlatLesson[],
  dayCount = 6,
  minPairs = 4,
  slotTimes?: PairSlotConfig[]
): Group {
  return {
    title,
    days: SCHEDULE_DAY_NAMES.slice(0, dayCount).map((name, d) => {
      const today = lessons.filter((l) => l.day === d);
      const max = Math.max(minPairs, ...today.map((l) => l.pair));
      return {
        name,
        pairs: Array.from({ length: max }, (_, i) => {
          const here = today.filter((l) => l.pair === i + 1);
          const split = here.some((l) => l.half !== undefined);
          const entries = split
            ? [0, 1].map((h) => toEntry(here.filter((l) => l.half === h || l.half === undefined)))
            : here.length
              ? [toEntry(here)]
              : [];
          const st = slotTimes?.[i];
          const time = st && st.start && st.end ? `${st.start}–${st.end}` : undefined;
          return { number: i + 1, time, entries };
        }),
      };
    }),
  };
}

/** Split multi-teacher rows ("Artiqov F, Bozorova Z") onto separate lines as specified in EKSPORT_YECHIMI.md */
function formatTeacherLines(teacherIds: string[], teacherMap: Map<string, Teacher>): string {
  const parts: string[] = [];
  for (const tid of teacherIds) {
    const raw = teacherMap.get(tid)?.name?.trim() || '';
    if (!raw) continue;
    for (const seg of raw.split(/\s*[\n,]\s*/)) {
      const clean = seg.trim();
      if (clean) parts.push(clean);
    }
  }
  return [...new Set(parts)].join('\n');
}

export function buildScheduleDoc(params: {
  groups: StoreGroup[];
  lessons: Lesson[];
  teachers: Teacher[];
  subjects: Subject[];
  rooms: Room[];
  timetable: TimetableEntry[];
  header: Header;
  institutionType: 'school' | 'college' | 'university';
  targetGroupId?: string;
  minPairs?: number;
  pairSlots?: PairSlotConfig[];
  shiftPairSlots?: Partial<ShiftPairSlots>;
  groupPairSlots?: Record<string, PairSlotConfig[]>;
}): ScheduleDoc {
  const {
    groups,
    lessons,
    teachers,
    subjects,
    rooms,
    timetable,
    header,
    institutionType,
    targetGroupId,
    minPairs = 4,
    pairSlots,
    shiftPairSlots,
    groupPairSlots,
  } = params;

  const lessonMap = new Map(lessons.map((l) => [l.id, l]));
  const teacherMap = new Map(teachers.map((t) => [t.id, t]));
  const subjectMap = new Map(subjects.map((s) => [s.id, s]));
  const roomMap = new Map(rooms.map((r) => [r.id, r]));

  const selectedGroups = targetGroupId
    ? groups.filter((g) => g.id === targetGroupId)
    : groups;

  // Group entries by groupId -> (day|slot) so SplitTeaching pairs get half: 0 / half: 1
  const entriesByGroup = new Map<string, TimetableEntry[]>();
  for (const e of timetable) {
    const l = lessonMap.get(e.lessonId);
    if (!l) continue;
    const list = entriesByGroup.get(l.groupId);
    if (list) list.push(e);
    else entriesByGroup.set(l.groupId, [e]);
  }

  // Bucket groups by course/grade => 1 sheet per course/grade
  const buckets = new Map<number, StoreGroup[]>();
  for (const g of selectedGroups) {
    const key = g.grade || 1;
    const list = buckets.get(key);
    if (list) list.push(g);
    else buckets.set(key, [g]);
  }

  const usedNames = new Set<string>();
  const gradeLabel = institutionType === 'school' ? 'sinf' : 'kurs';
  const sortedGrades = [...buckets.keys()].sort((a, b) => a - b);

  const sheets: Sheet[] = sortedGrades.map((grade) => {
    const sheetGroups = buckets.get(grade) || [];
    const sheetName = sanitizeSheetName(`${grade}-${gradeLabel}`, usedNames);

    return {
      name: sheetName,
      groups: sheetGroups.map((g) => {
        const gEntries = entriesByGroup.get(g.id) || [];
        // Group by day|slot to assign half: 0 / 1 for split lessons
        const byDaySlot = new Map<string, TimetableEntry[]>();
        for (const e of gEntries) {
          const k = `${e.day}|${e.slot}`;
          const arr = byDaySlot.get(k);
          if (arr) arr.push(e);
          else byDaySlot.set(k, [e]);
        }

        const flatLessons: FlatLesson[] = [];
        for (const list of byDaySlot.values()) {
          const isSplitPair = list.length >= 2;
          list.forEach((entry, idx) => {
            const lesson = lessonMap.get(entry.lessonId);
            if (!lesson) return;
            const subject = subjectMap.get(lesson.subjectId)?.name || '—';
            const teacher = formatTeacherLines(lesson.teacherIds, teacherMap);
            const room =
              entry.roomId && entry.roomId !== 'no-room'
                ? roomMap.get(entry.roomId)?.name || ''
                : '';

            flatLessons.push({
              day: entry.day,
              pair: entry.slot + 1,
              half: isSplitPair ? ((idx === 0 ? 0 : 1) as 0 | 1) : undefined,
              subject,
              teacher,
              room,
            });
          });
        }

        const gSlots = getGroupPairSlots(g, shiftPairSlots, groupPairSlots, pairSlots);
        const cleanGroupName = g.name.trim();
        const title = /\bguruh\b/i.test(cleanGroupName)
          ? `${cleanGroupName} dars jadvali`
          : `${cleanGroupName} guruh dars jadvali`;
        return buildGroup(title, flatLessons, 6, Math.max(minPairs, gSlots.length), gSlots);
      }),
    };
  });

  return { header: resolveExportHeader(header), sheets };
}
