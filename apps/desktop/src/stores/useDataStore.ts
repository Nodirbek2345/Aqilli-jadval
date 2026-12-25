import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import {
  createDiskBackupSafe,
  deleteDiskBackupSafe,
  extractPersistableData,
  flushStateNow,
  isTauriRuntime,
  listDiskBackupsSafe,
  readDiskBackupSafe,
  reportClientError,
  scheduleStateSave,
  type DiskBackupMeta,
} from '../lib/persistenceBridge';

// ============ Types ============

export interface Teacher {
  id: string;
  name: string;
  phone: string;
  email: string;
  subjects: string[];
  maxHoursPerWeek: number;
  createdAt: string;
}

export interface Group {
  id: string;
  name: string;
  studentCount: number;
  shift: number;
  grade: number;
  createdAt: string;
}

export interface Subject {
  id: string;
  name: string;
  shortName: string;
  weeklyHours: number;
  type: 'academic' | 'elective' | 'lab';
  color: string;
  createdAt: string;
}

export interface Room {
  id: string;
  name: string;
  capacity: number;
  type: 'classroom' | 'lab' | 'gym' | 'computer' | 'other';
  building: string;
  createdAt: string;
}

export type WorkloadMode = 'EachTeacherFull' | 'SplitHours' | 'PrimaryTeacher';
export type TeachingMode = 'TeamTeaching' | 'SplitTeaching';

export interface Lesson {
  id: string;
  subjectId: string;
  teacherIds: string[];
  groupId: string;
  weeklyHours: number;
  workloadMode?: WorkloadMode;
  teachingMode?: TeachingMode;
  createdAt: string;
}

export interface SpecialLesson {
  id: string;
  name: string;
  teacherIds: string[];
  groupId?: string;
  roomId?: string;
  durationHours: number;
  frequency: 'once' | 'weekly' | 'monthly';
  createdAt: string;
}

export interface Constraint {
  id: string;
  name: string;
  type: 'teacher_unavailable' | 'room_preference' | 'max_hours_per_day' | 'no_gaps' | 'consecutive_lessons' | 'custom';
  description: string;
  isActive: boolean;
  params: Record<string, string>;
  createdAt: string;
}

export interface TimetableEntry {
  id: string;
  day: number;
  slot: number;
  lessonId: string;
  roomId: string;
}

export interface Conflict {
  id: string;
  type: 'teacher_overlap' | 'room_overlap' | 'group_overlap';
  description: string;
  entries: string[];
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  timestamp: string;
}

export interface BackupRecord {
  id: string;
  name: string;
  size: string;
  data: string;
  createdAt: string;
  kind?: 'manual' | 'auto' | 'safety' | string;
  diskBacked?: boolean;
}

export interface AutoRule {
  id: string;
  name: string;
  desc: string;
  active: boolean;
}

export interface ExportHeaderConfig {
  directorLine: string;
  dateLine: string;
  methodistTitle: string;
  methodistName: string;
}

export interface PairSlotConfig {
  start: string;
  end: string;
}

const DEFAULT_PAIR_SLOTS: PairSlotConfig[] = [
  { start: '08:00', end: '09:20' },
  { start: '09:30', end: '10:50' },
  { start: '11:00', end: '12:20' },
  { start: '12:30', end: '13:50' },
];

// ============ Store ============

interface DataState {
  // Data
  teachers: Teacher[];
  groups: Group[];
  subjects: Subject[];
  rooms: Room[];
  lessons: Lesson[];
  specialLessons: SpecialLesson[];
  constraints: Constraint[];
  timetableId: string | null;
  timetable: TimetableEntry[];
  conflicts: Conflict[];
  chatMessages: ChatMessage[];
  backups: BackupRecord[];
  institutionName: string;
  institutionType: 'school' | 'college' | 'university';
  academicYear: string;
  geminiApiKey: string;
  exportHeader: ExportHeaderConfig;
  pairSlots: PairSlotConfig[];
  closedDays: number[];
  preferEarlyDays: boolean;
  blockedTeacherDays: Record<string, number[]>;
  blockedTeacherPairs: Record<string, string[]>;
  blockedSubjectDays: Record<string, number[]>;
  blockedSubjectPairs: Record<string, string[]>;
  blockedGroupDays: Record<string, number[]>;
  blockedGroupPairs: Record<string, string[]>;

  // Teachers
  addTeacher: (t: Omit<Teacher, 'id' | 'createdAt'>) => void;
  updateTeacher: (id: string, t: Partial<Teacher>) => void;
  deleteTeacher: (id: string) => void;
  clearTeachers: () => void;

  // Groups
  addGroup: (g: Omit<Group, 'id' | 'createdAt'>) => void;
  updateGroup: (id: string, g: Partial<Group>) => void;
  updateGroupsBulk: (ids: string[], g: Partial<Pick<Group, 'studentCount' | 'grade' | 'shift'>>) => void;
  deleteGroup: (id: string) => void;
  clearGroups: () => void;

  // Subjects
  addSubject: (s: Omit<Subject, 'id' | 'createdAt'>) => void;
  updateSubject: (id: string, s: Partial<Subject>) => void;
  deleteSubject: (id: string) => void;
  clearSubjects: () => void;

  // Rooms
  addRoom: (r: Omit<Room, 'id' | 'createdAt'>) => void;
  updateRoom: (id: string, r: Partial<Room>) => void;
  deleteRoom: (id: string) => void;
  clearRooms: () => void;

  // Lessons
  addLesson: (l: Omit<Lesson, 'id' | 'createdAt'>) => void;
  addLessonsBulk: (items: Omit<Lesson, 'id' | 'createdAt'>[]) => number;
  updateLesson: (id: string, data: Partial<Omit<Lesson, 'id' | 'createdAt'>>) => void;
  copyGroupLessons: (sourceGroupId: string, targetGroupIds: string[], skipSameSubject?: boolean) => { added: number; skipped: number };
  deleteLesson: (id: string) => void;
  clearLessons: () => void;

  // Special Lessons
  addSpecialLesson: (l: Omit<SpecialLesson, 'id' | 'createdAt'>) => void;
  updateSpecialLesson: (id: string, l: Partial<SpecialLesson>) => void;
  deleteSpecialLesson: (id: string) => void;

  // Constraints
  addConstraint: (c: Omit<Constraint, 'id' | 'createdAt'>) => void;
  toggleConstraint: (id: string) => void;
  updateConstraint: (id: string, updates: Partial<Constraint>) => void;
  deleteConstraint: (id: string) => void;
  
  autoRules: AutoRule[];
  toggleAutoRule: (id: string) => void;

  // Timetable
  setTimetableId: (id: string | null) => void;
  setTimetable: (entries: TimetableEntry[]) => void;
  clearTimetable: () => void;
  addTimetableEntry: (entry: Omit<TimetableEntry, 'id'>) => void;
  updateTimetableEntry: (id: string, updates: Partial<TimetableEntry>) => void;
  deleteTimetableEntry: (id: string) => void;
  moveTimetableEntry: (id: string, newDay: number, newSlot: number) => void;

  // Conflicts
  setConflicts: (c: Conflict[]) => void;

  // Chat
  addChatMessage: (msg: Omit<ChatMessage, 'id' | 'timestamp'>) => void;
  clearChat: () => void;

  // Backup
  createBackup: () => void;
  restoreBackup: (id: string) => Promise<boolean> | boolean;
  deleteBackup: (id: string) => void;
  setBackupsFromDisk: (metas: DiskBackupMeta[]) => void;
  hydrateFromDisk: (data: Record<string, any>) => void;

  // Settings
  setInstitutionName: (name: string) => void;
  setInstitutionType: (type: 'school' | 'college' | 'university') => void;
  setAcademicYear: (year: string) => void;
  setGeminiApiKey: (key: string) => void;
  setExportHeader: (header: Partial<ExportHeaderConfig>) => void;
  setPairSlots: (slots: PairSlotConfig[]) => void;
  toggleClosedDay: (day: number) => void;
  setClosedDays: (days: number[]) => void;
  setPreferEarlyDays: (val: boolean) => void;
  toggleTeacherBlockedDay: (teacherId: string, day: number) => void;
  toggleTeacherBlockedPair: (teacherId: string, day: number, slot: number) => void;
  toggleSubjectBlockedDay: (subjectId: string, day: number) => void;
  toggleSubjectBlockedPair: (subjectId: string, day: number, slot: number) => void;
  toggleGroupBlockedDay: (groupId: string, day: number) => void;
  toggleGroupBlockedPair: (groupId: string, day: number, slot: number) => void;
  clearGroupBlocks: () => void;
  clearTeacherBlocks: () => void;

  // Import & Clear
  importData: (data: { teachers?: Omit<Teacher, 'id' | 'createdAt'>[] | any[]; groups?: Omit<Group, 'id' | 'createdAt'>[] | any[]; subjects?: Omit<Subject, 'id' | 'createdAt'>[] | any[]; rooms?: Omit<Room, 'id' | 'createdAt'>[] | any[]; lessons?: Omit<Lesson, 'id' | 'createdAt'>[] | any[] }) => void;
  applyExcelImport: (payload: {
    teachers: Teacher[];
    groups: Group[];
    subjects: Subject[];
    rooms: Room[];
    lessons: Lesson[];
    timetable: TimetableEntry[];
    replaceTimetable?: boolean;
  }) => void;
  clearAllData: () => void;

}

const uid = () => crypto.randomUUID();
const now = () => new Date().toISOString();

const SUBJECT_COLORS = [
  '#3b82f6', '#ef4444', '#22c55e', '#f59e0b', '#8b5cf6',
  '#ec4899', '#14b8a6', '#f97316', '#06b6d4', '#84cc16',
];
let colorIndex = 0;

export const useDataStore = create<DataState>()(
  persist(
    (set, get) => ({
      teachers: [],
      groups: [],
      subjects: [],
      rooms: [],
      lessons: [],
      specialLessons: [],
      constraints: [],
      timetableId: null,
      timetable: [],
      conflicts: [],
      chatMessages: [],
      backups: [],
      institutionName: '',
      institutionType: 'school',
      academicYear: '2024-2025',
      geminiApiKey: '',
      exportHeader: {
        directorLine: 'Surxondaryo yuridik texnikumi\ndirektori v.v.b:________ Boltayev K.J.',
        dateLine: '“_______” ______________ 2026 yil',
        methodistTitle: 'O‘quv metodik bo‘lim boshlig‘i:',
        methodistName: 'K. Xurramov',
      },
      pairSlots: DEFAULT_PAIR_SLOTS,
      closedDays: [],
      preferEarlyDays: true,
      blockedTeacherDays: {},
      blockedTeacherPairs: {},
      blockedSubjectDays: {},
      blockedSubjectPairs: {},
      blockedGroupDays: {},
      blockedGroupPairs: {},

      // Teachers
      addTeacher: (t) => set((s) => ({
        teachers: [...s.teachers, { ...t, id: uid(), createdAt: now() }],
      })),
      updateTeacher: (id, data) => set((s) => ({
        teachers: s.teachers.map((t) => (t.id === id ? { ...t, ...data } : t)),
      })),
      deleteTeacher: (id) => set((s) => {
        const remainingLessons = s.lessons
          .map(l => ({ ...l, teacherIds: l.teacherIds.filter(t => t !== id) }))
          .filter(l => l.teacherIds.length > 0);
        const { [id]: _d, ...restTDays } = s.blockedTeacherDays;
        const { [id]: _p, ...restTPairs } = s.blockedTeacherPairs;

        return {
          teachers: s.teachers.filter((t) => t.id !== id),
          lessons: remainingLessons,
          blockedTeacherDays: restTDays,
          blockedTeacherPairs: restTPairs,
        };
      }),
      clearTeachers: () => set({ teachers: [], lessons: [] }),

      // Groups
      addGroup: (g) => set((s) => ({
        groups: [...s.groups, { ...g, id: uid(), createdAt: now() }],
      })),
      updateGroup: (id, data) => set((s) => ({
        groups: s.groups.map((g) => (g.id === id ? { ...g, ...data } : g)),
      })),
      updateGroupsBulk: (ids, data) => set((s) => {
        const idSet = new Set(ids);
        return {
          groups: s.groups.map((g) => (idSet.has(g.id) ? { ...g, ...data } : g)),
        };
      }),
      deleteGroup: (id) => set((s) => {
        const { [id]: _d, ...restGDays } = s.blockedGroupDays;
        const { [id]: _p, ...restGPairs } = s.blockedGroupPairs;
        return {
          groups: s.groups.filter((g) => g.id !== id),
          lessons: s.lessons.filter((l) => l.groupId !== id),
          blockedGroupDays: restGDays,
          blockedGroupPairs: restGPairs,
        };
      }),
      clearGroups: () => set({ groups: [], lessons: [], blockedGroupDays: {}, blockedGroupPairs: {} }),

      // Subjects
      addSubject: (sub) => set((s) => ({
        subjects: [...s.subjects, {
          ...sub,
          id: uid(),
          color: sub.color || SUBJECT_COLORS[colorIndex++ % SUBJECT_COLORS.length],
          createdAt: now(),
        }],
      })),
      updateSubject: (id, data) => set((s) => ({
        subjects: s.subjects.map((sub) => (sub.id === id ? { ...sub, ...data } : sub)),
      })),
      deleteSubject: (id) => set((s) => {
        const { [id]: _d, ...restSDays } = s.blockedSubjectDays;
        const { [id]: _p, ...restSPairs } = s.blockedSubjectPairs;
        return {
          subjects: s.subjects.filter((sub) => sub.id !== id),
          lessons: s.lessons.filter((l) => l.subjectId !== id),
          blockedSubjectDays: restSDays,
          blockedSubjectPairs: restSPairs,
        };
      }),
      clearSubjects: () => set({ subjects: [], lessons: [] }),

      // Rooms
      addRoom: (r) => set((s) => ({
        rooms: [...s.rooms, { ...r, id: uid(), createdAt: now() }],
      })),
      updateRoom: (id, data) => set((s) => ({
        rooms: s.rooms.map((r) => (r.id === id ? { ...r, ...data } : r)),
      })),
      deleteRoom: (id) => set((s) => ({
        rooms: s.rooms.filter((r) => r.id !== id),
      })),
      clearRooms: () => set({ rooms: [] }),

      // Lessons
      addLesson: (l) => set((s) => ({
        lessons: [...s.lessons, { ...l, id: uid(), createdAt: now() }],
      })),
      addLessonsBulk: (items) => {
        if (items.length === 0) return 0;
        const ts = now();
        const created = items.map((l) => ({ ...l, id: uid(), createdAt: ts }));
        set((s) => ({ lessons: [...s.lessons, ...created] }));
        return created.length;
      },
      updateLesson: (id, data) => set((s) => ({
        lessons: s.lessons.map((l) => (l.id === id ? { ...l, ...data } : l)),
      })),
      copyGroupLessons: (sourceGroupId, targetGroupIds, skipSameSubject = true) => {
        const state = get();
        const sourceLessons = state.lessons.filter((l) => l.groupId === sourceGroupId);
        if (sourceLessons.length === 0 || targetGroupIds.length === 0) {
          return { added: 0, skipped: 0 };
        }
        const existingByGroupSubject = new Set<string>();
        const existingExact = new Set<string>();
        for (const l of state.lessons) {
          existingByGroupSubject.add(`${l.groupId}|${l.subjectId}`);
          const tKey = [...l.teacherIds].sort().join(',');
          existingExact.add(`${l.groupId}|${l.subjectId}|${tKey}`);
        }
        const ts = now();
        const additions: Lesson[] = [];
        let skipped = 0;
        for (const targetId of targetGroupIds) {
          if (targetId === sourceGroupId) continue;
          for (const src of sourceLessons) {
            const gsKey = `${targetId}|${src.subjectId}`;
            const tKey = [...src.teacherIds].sort().join(',');
            const exactKey = `${targetId}|${src.subjectId}|${tKey}`;
            if ((skipSameSubject && existingByGroupSubject.has(gsKey)) || (!skipSameSubject && existingExact.has(exactKey))) {
              skipped++;
              continue;
            }
            additions.push({
              id: uid(),
              subjectId: src.subjectId,
              teacherIds: [...src.teacherIds],
              groupId: targetId,
              weeklyHours: src.weeklyHours,
              workloadMode: src.workloadMode,
              teachingMode: src.teachingMode,
              createdAt: ts,
            });
            existingByGroupSubject.add(gsKey);
            existingExact.add(exactKey);
          }
        }
        if (additions.length > 0) {
          set((s) => ({ lessons: [...s.lessons, ...additions] }));
        }
        return { added: additions.length, skipped };
      },
      deleteLesson: (id) => set((s) => ({
        lessons: s.lessons.filter((l) => l.id !== id),
      })),
      clearLessons: () => set({ lessons: [] }),

      // Special Lessons
      addSpecialLesson: (l) => set((s) => ({
        specialLessons: [...s.specialLessons, { ...l, id: uid(), createdAt: now() }],
      })),
      updateSpecialLesson: (id, data) => set((s) => ({
        specialLessons: s.specialLessons.map((l) => (l.id === id ? { ...l, ...data } : l)),
      })),
      deleteSpecialLesson: (id) => set((s) => ({
        specialLessons: s.specialLessons.filter((l) => l.id !== id),
      })),

      // Constraints
      addConstraint: (c) => set((s) => ({
        constraints: [...s.constraints, { ...c, id: uid(), createdAt: now() }],
      })),
      toggleConstraint: (id) => set((s) => ({
        constraints: s.constraints.map((c) =>
          c.id === id ? { ...c, isActive: !c.isActive } : c
        ),
      })),
      updateConstraint: (id, updates) => set((state) => ({
        constraints: state.constraints.map(c => c.id === id ? { ...c, ...updates, updatedAt: new Date().toISOString() } : c)
      })),
      deleteConstraint: (id) => set((s) => ({
        constraints: s.constraints.filter((c) => c.id !== id),
      })),

      autoRules: [
        { id: 'auto_1', name: "O'qituvchilar uchun fortochka (oyna) qoldirmaslik", desc: "AI iloji boricha o'qituvchilarni darslari orasida bo'shliq qoldirmaslikka harakat qiladi.", active: true },
        { id: 'auto_2', name: "Sinflar uchun fortochka (oyna) qoldirmaslik", desc: "O'quvchilar dars jadvalida ochiq paralar (bo'sh dars) bo'lmaydi.", active: true },
        { id: 'auto_3', name: "Asosiy fanlarni erta qo'yish", desc: "Matematika, Ona tili, Fizika kabi qiyin fanlarni kunning birinchi yarmiga (1-2 paralarga) joylashtirish.", active: false },
        { id: 'auto_4', name: "Tanaffus va tushlik (O'qituvchilar)", desc: "O'qituvchilarga kun o'rtasida tushlik uchun kamida 1 para bo'sh vaqt ajratish.", active: false },
      ],
      toggleAutoRule: (id) => set((s) => ({
        autoRules: s.autoRules.map(r => r.id === id ? { ...r, active: !r.active } : r)
      })),

      // Timetable
      setTimetableId: (id) => set({ timetableId: id }),
      setTimetable: (entries) => set({ timetable: entries }),
      clearTimetable: () => {
        const state = get();
        if (state.timetable.length > 0 && isTauriRuntime()) {
          const { geminiApiKey: _omit, ...safeCopy } = extractPersistableData(state);
          void createDiskBackupSafe(
            `Jadvalni tozalashdan oldin — ${new Date().toLocaleString('uz-UZ')}`,
            JSON.stringify(safeCopy),
            'safety'
          ).then(async () => {
            const fresh = await listDiskBackupsSafe();
            get().setBackupsFromDisk(fresh);
          });
        }
        set({ timetable: [], timetableId: null, conflicts: [] });
      },
      addTimetableEntry: (entry) => set((s) => ({
        timetable: [...s.timetable, { ...entry, id: uid() }],
      })),
      updateTimetableEntry: (id, updates) => set((s) => ({
        timetable: s.timetable.map((e) => (e.id === id ? { ...e, ...updates } : e)),
      })),
      deleteTimetableEntry: (id) => set((s) => ({
        timetable: s.timetable.filter((e) => e.id !== id),
      })),
      moveTimetableEntry: (id, newDay, newSlot) => set((s) => ({
        timetable: s.timetable.map((e) => (e.id === id ? { ...e, day: newDay, slot: newSlot } : e)),
      })),

      // Conflicts
      setConflicts: (c) => set({ conflicts: c }),

      // Chat
      addChatMessage: (msg) => set((s) => ({
        chatMessages: [...s.chatMessages, { ...msg, id: uid(), timestamp: now() }],
      })),
      clearChat: () => set({ chatMessages: [] }),

      // Backup (disk-backed inside Tauri so localStorage never bloats or hits 5 MB quota!)
      createBackup: () => {
        const state = get();
        const { geminiApiKey: _omit, ...backupData } = extractPersistableData(state);
        const json = JSON.stringify(backupData);
        const sizeKb = (new Blob([json]).size / 1024).toFixed(1);
        const name = `Zaxira — ${new Date().toLocaleString('uz-UZ')}`;

        if (isTauriRuntime()) {
          void createDiskBackupSafe(name, json, 'manual').then(async (meta) => {
            if (meta) {
              const fresh = await listDiskBackupsSafe();
              get().setBackupsFromDisk(fresh);
            }
          });
          return;
        }

        set((s) => ({
          backups: [
            ...s.backups,
            {
              id: uid(),
              name,
              size: `${sizeKb} KB`,
              data: json,
              createdAt: now(),
              kind: 'manual',
              diskBacked: false,
            },
          ].slice(-10),
        }));
      },
      restoreBackup: async (id) => {
        const backup = get().backups.find((b) => b.id === id);
        if (!backup) return false;

        try {
          let rawData = backup.data;
          if (!rawData && backup.diskBacked) {
            const fromDisk = await readDiskBackupSafe(id);
            if (!fromDisk) return false;
            rawData = fromDisk;
          }
          if (!rawData) return false;
          const data = JSON.parse(rawData);
          if (!data || typeof data !== 'object') return false;

          // Safety snapshot before restoring so user can always roll back
          if (isTauriRuntime()) {
            const { geminiApiKey: _omit, ...curSafe } = extractPersistableData(get());
            await createDiskBackupSafe(
              `Tiklashdan oldin — ${new Date().toLocaleString('uz-UZ')}`,
              JSON.stringify(curSafe),
              'safety'
            );
          }

          set({
            teachers: Array.isArray(data.teachers) ? data.teachers : [],
            groups: Array.isArray(data.groups) ? data.groups : [],
            subjects: Array.isArray(data.subjects) ? data.subjects : [],
            rooms: Array.isArray(data.rooms) ? data.rooms : [],
            lessons: Array.isArray(data.lessons) ? data.lessons : [],
            specialLessons: Array.isArray(data.specialLessons) ? data.specialLessons : [],
            constraints: Array.isArray(data.constraints) ? data.constraints : [],
            autoRules: Array.isArray(data.autoRules) ? data.autoRules : get().autoRules,
            timetable: Array.isArray(data.timetable) ? data.timetable : [],
            institutionName: data.institutionName || '',
            institutionType: data.institutionType || 'school',
            academicYear: data.academicYear || '',
            exportHeader: data.exportHeader || get().exportHeader,
            pairSlots:
              Array.isArray(data.pairSlots) && data.pairSlots.length > 0
                ? data.pairSlots
                : DEFAULT_PAIR_SLOTS,
            closedDays: Array.isArray(data.closedDays) ? data.closedDays : [],
            preferEarlyDays: typeof data.preferEarlyDays === 'boolean' ? data.preferEarlyDays : true,
            blockedTeacherDays: data.blockedTeacherDays || {},
            blockedTeacherPairs: data.blockedTeacherPairs || {},
            blockedSubjectDays: data.blockedSubjectDays || {},
            blockedSubjectPairs: data.blockedSubjectPairs || {},
            blockedGroupDays: data.blockedGroupDays || {},
            blockedGroupPairs: data.blockedGroupPairs || {},
          });
          if (isTauriRuntime()) {
            const fresh = await listDiskBackupsSafe();
            get().setBackupsFromDisk(fresh);
          }
          await flushStateNow(true);
          return true;
        } catch (err) {
          void reportClientError('restoreBackup', err);
          return false;
        }
      },
      deleteBackup: (id) => {
        const target = get().backups.find((b) => b.id === id);
        if (target?.diskBacked) {
          void deleteDiskBackupSafe(id);
        }
        set((s) => ({
          backups: s.backups.filter((b) => b.id !== id),
        }));
      },
      setBackupsFromDisk: (metas) =>
        set({
          backups: metas.map((m) => ({
            id: m.id,
            name: m.name,
            size: m.size,
            data: '',
            createdAt: m.createdAt,
            kind: m.kind,
            diskBacked: true,
          })),
        }),
      hydrateFromDisk: (data) => {
        const cur = get();
        const legacy = new Set([
          'Direktor:\n________________',
          '«___» __________ 202__ yil',
          '________________',
        ]);
        const ph = data.exportHeader;
        const ch = cur.exportHeader;
        const pick = (v: string | undefined, fb: string) =>
          !v || !v.trim() || legacy.has(v.trim()) ? fb : v;
        set({
          teachers: Array.isArray(data.teachers) ? data.teachers : cur.teachers,
          groups: Array.isArray(data.groups) ? data.groups : cur.groups,
          subjects: Array.isArray(data.subjects) ? data.subjects : cur.subjects,
          rooms: Array.isArray(data.rooms) ? data.rooms : cur.rooms,
          lessons: Array.isArray(data.lessons) ? data.lessons : cur.lessons,
          specialLessons: Array.isArray(data.specialLessons) ? data.specialLessons : cur.specialLessons,
          constraints: Array.isArray(data.constraints) ? data.constraints : cur.constraints,
          autoRules: Array.isArray(data.autoRules) && data.autoRules.length > 0 ? data.autoRules : cur.autoRules,
          timetableId: data.timetableId ?? cur.timetableId,
          timetable: Array.isArray(data.timetable) ? data.timetable : cur.timetable,
          conflicts: Array.isArray(data.conflicts) ? data.conflicts : cur.conflicts,
          chatMessages: Array.isArray(data.chatMessages) ? data.chatMessages : cur.chatMessages,
          institutionName: typeof data.institutionName === 'string' ? data.institutionName : cur.institutionName,
          institutionType:
            data.institutionType === 'school' ||
            data.institutionType === 'college' ||
            data.institutionType === 'university'
              ? data.institutionType
              : cur.institutionType,
          academicYear: typeof data.academicYear === 'string' ? data.academicYear : cur.academicYear,
          geminiApiKey: typeof data.geminiApiKey === 'string' ? data.geminiApiKey : cur.geminiApiKey,
          exportHeader: {
            directorLine: pick(ph?.directorLine, ch.directorLine),
            dateLine: pick(ph?.dateLine, ch.dateLine),
            methodistTitle: pick(ph?.methodistTitle, ch.methodistTitle),
            methodistName: pick(ph?.methodistName, ch.methodistName),
          },
          pairSlots:
            Array.isArray(data.pairSlots) && data.pairSlots.length > 0
              ? data.pairSlots
              : DEFAULT_PAIR_SLOTS,
          closedDays: Array.isArray(data.closedDays) ? data.closedDays : cur.closedDays,
          preferEarlyDays: typeof data.preferEarlyDays === 'boolean' ? data.preferEarlyDays : cur.preferEarlyDays,
          blockedTeacherDays: data.blockedTeacherDays || {},
          blockedTeacherPairs: data.blockedTeacherPairs || {},
          blockedSubjectDays: data.blockedSubjectDays || {},
          blockedSubjectPairs: data.blockedSubjectPairs || {},
          blockedGroupDays: data.blockedGroupDays || {},
          blockedGroupPairs: data.blockedGroupPairs || {},
        });
      },

      // Settings
      setInstitutionName: (name) => set({ institutionName: name }),
      setInstitutionType: (type) => set({ institutionType: type }),
      setAcademicYear: (year) => set({ academicYear: year }),
      setGeminiApiKey: (key) => set({ geminiApiKey: key }),
      setExportHeader: (header) => set((s) => ({
        exportHeader: { ...s.exportHeader, ...header },
      })),
      setPairSlots: (slots) => set({ pairSlots: slots.length > 0 ? slots : DEFAULT_PAIR_SLOTS }),
      toggleClosedDay: (day) => set((s) => {
        const has = s.closedDays.includes(day);
        const next = has ? s.closedDays.filter((d) => d !== day) : [...s.closedDays, day].sort((a, b) => a - b);
        if (next.length >= 6) return s; // Never close all 6 days
        return { closedDays: next };
      }),
      setClosedDays: (days) => set({
        closedDays: [...new Set(days)].filter((d) => d >= 0 && d <= 5).slice(0, 5).sort((a, b) => a - b),
      }),
      setPreferEarlyDays: (val) => set({ preferEarlyDays: val }),
      toggleTeacherBlockedDay: (teacherId, day) => set((s) => {
        const cur = s.blockedTeacherDays[teacherId] || [];
        const next = cur.includes(day) ? cur.filter((d) => d !== day) : [...cur, day].sort((a, b) => a - b);
        return { blockedTeacherDays: { ...s.blockedTeacherDays, [teacherId]: next } };
      }),
      toggleTeacherBlockedPair: (teacherId, day, slot) => set((s) => {
        const key = `${day}-${slot}`;
        const cur = s.blockedTeacherPairs[teacherId] || [];
        const next = cur.includes(key) ? cur.filter((k) => k !== key) : [...cur, key];
        return { blockedTeacherPairs: { ...s.blockedTeacherPairs, [teacherId]: next } };
      }),
      toggleSubjectBlockedDay: (subjectId, day) => set((s) => {
        const cur = s.blockedSubjectDays[subjectId] || [];
        const next = cur.includes(day) ? cur.filter((d) => d !== day) : [...cur, day].sort((a, b) => a - b);
        return { blockedSubjectDays: { ...s.blockedSubjectDays, [subjectId]: next } };
      }),
      toggleSubjectBlockedPair: (subjectId, day, slot) => set((s) => {
        const key = `${day}-${slot}`;
        const cur = s.blockedSubjectPairs[subjectId] || [];
        const next = cur.includes(key) ? cur.filter((k) => k !== key) : [...cur, key];
        return { blockedSubjectPairs: { ...s.blockedSubjectPairs, [subjectId]: next } };
      }),

      toggleGroupBlockedDay: (groupId, day) => set((s) => {
        const cur = s.blockedGroupDays[groupId] || [];
        const next = cur.includes(day) ? cur.filter((d) => d !== day) : [...cur, day].sort((a, b) => a - b);
        return { blockedGroupDays: { ...s.blockedGroupDays, [groupId]: next } };
      }),
      toggleGroupBlockedPair: (groupId, day, slot) => set((s) => {
        const key = `${day}-${slot}`;
        const cur = s.blockedGroupPairs[groupId] || [];
        const next = cur.includes(key) ? cur.filter((k) => k !== key) : [...cur, key];
        return { blockedGroupPairs: { ...s.blockedGroupPairs, [groupId]: next } };
      }),
      clearGroupBlocks: () => set({ blockedGroupDays: {}, blockedGroupPairs: {} }),
      clearTeacherBlocks: () => set({ blockedTeacherDays: {}, blockedTeacherPairs: {} }),

      // Import
      importData: (data) => set((s) => ({
        teachers: [
          ...s.teachers,
          ...(data.teachers || []).map((t: any) => ({ ...t, id: t.id || uid(), createdAt: t.createdAt || now() })),
        ],
        groups: [
          ...s.groups,
          ...(data.groups || []).map((g: any) => ({ ...g, id: g.id || uid(), createdAt: g.createdAt || now() })),
        ],
        subjects: [
          ...s.subjects,
          ...(data.subjects || []).map((sub: any) => ({
            ...sub,
            id: sub.id || uid(),
            color: sub.color || SUBJECT_COLORS[colorIndex++ % SUBJECT_COLORS.length],
            createdAt: sub.createdAt || now(),
          })),
        ],
        rooms: [
          ...s.rooms,
          ...(data.rooms || []).map((r: any) => ({ ...r, id: r.id || uid(), createdAt: r.createdAt || now() })),
        ],
        lessons: [
          ...s.lessons,
          ...(data.lessons || []).map((l: any) => ({ ...l, id: l.id || uid(), createdAt: l.createdAt || now() })),
        ]
      })),

      applyExcelImport: (payload) => {
        const state = get();
        if (isTauriRuntime() && (state.teachers.length > 0 || state.lessons.length > 0 || state.timetable.length > 0)) {
          const { geminiApiKey: _omit, ...safeCopy } = extractPersistableData(state);
          void createDiskBackupSafe(
            `Excel importdan oldin — ${new Date().toLocaleString('uz-UZ')}`,
            JSON.stringify(safeCopy),
            'safety'
          ).then(async () => {
            const fresh = await listDiskBackupsSafe();
            get().setBackupsFromDisk(fresh);
          });
        }
        set((s) => ({
          teachers: payload.teachers.length > 0 ? [...s.teachers, ...payload.teachers] : s.teachers,
          groups: payload.groups.length > 0 ? [...s.groups, ...payload.groups] : s.groups,
          subjects: payload.subjects.length > 0 ? [...s.subjects, ...payload.subjects] : s.subjects,
          rooms: payload.rooms.length > 0 ? [...s.rooms, ...payload.rooms] : s.rooms,
          lessons: payload.lessons.length > 0 ? [...s.lessons, ...payload.lessons] : s.lessons,
          timetable: payload.timetable.length > 0
            ? (payload.replaceTimetable ? payload.timetable : [...s.timetable, ...payload.timetable])
            : s.timetable,
          conflicts: payload.replaceTimetable && payload.timetable.length > 0 ? [] : s.conflicts,
        }));
      },

      clearAllData: () => {
        const state = get();
        const hadData =
          state.teachers.length > 0 ||
          state.groups.length > 0 ||
          state.lessons.length > 0 ||
          state.timetable.length > 0;
        const doClear = () => {
          set({
            teachers: [],
            groups: [],
            subjects: [],
            rooms: [],
            lessons: [],
            specialLessons: [],
            constraints: [],
            timetableId: null,
            timetable: [],
            conflicts: [],
            blockedTeacherDays: {},
            blockedTeacherPairs: {},
            blockedSubjectDays: {},
            blockedSubjectPairs: {},
            blockedGroupDays: {},
            blockedGroupPairs: {},
          });
          void flushStateNow(true);
        };
        if (hadData && isTauriRuntime()) {
          const { geminiApiKey: _omit, ...safeCopy } = extractPersistableData(state);
          void createDiskBackupSafe(
            `Tozalashdan oldin (avtomatik) — ${new Date().toLocaleString('uz-UZ')}`,
            JSON.stringify(safeCopy),
            'safety'
          ).then(async () => {
            const fresh = await listDiskBackupsSafe();
            get().setBackupsFromDisk(fresh);
            doClear();
          });
          return;
        }
        doClear();
      },

    }),
    {
      name: 'aqilli-jadval-data',
      storage: createJSONStorage(() => ({
        getItem: (name) => {
          try {
            return localStorage.getItem(name);
          } catch {
            return null;
          }
        },
        setItem: (name, value) => {
          try {
            localStorage.setItem(name, value);
          } catch (err) {
            // Never crash UI on QuotaExceededError; disk state.json remains primary!
            console.warn('localStorage write skipped:', err);
          }
        },
        removeItem: (name) => {
          try {
            localStorage.removeItem(name);
          } catch {
            // ignore
          }
        },
      })),
      // Exclude full backup blobs from localStorage so saves stay tiny & fast (<50 KB)!
      partialize: (state) => extractPersistableData(state),
      merge: (persistedState: any, currentState) => {
        const persisted = persistedState && typeof persistedState === 'object' ? persistedState : {};
        const legacy = new Set([
          'Direktor:\n________________',
          '«___» __________ 202__ yil',
          '________________',
        ]);
        const ph = persisted.exportHeader;
        const ch = currentState.exportHeader;
        const pick = (v: string | undefined, fb: string) =>
          !v || !v.trim() || legacy.has(v.trim()) ? fb : v;
        return {
          ...currentState,
          ...persisted,
          // Ensure backups never accidentally hydrate into localStorage memory bloat
          backups: currentState.backups,
          exportHeader: {
            directorLine: pick(ph?.directorLine, ch.directorLine),
            dateLine: pick(ph?.dateLine, ch.dateLine),
            methodistTitle: pick(ph?.methodistTitle, ch.methodistTitle),
            methodistName: pick(ph?.methodistName, ch.methodistName),
          },
          pairSlots:
            Array.isArray(persisted.pairSlots) && persisted.pairSlots.length > 0
              ? persisted.pairSlots
              : DEFAULT_PAIR_SLOTS,
        };
      },
    }
  )
);

// Mirror every durable state change to atomic disk storage (debounced 450ms, zero UI lag).
useDataStore.subscribe((state) => {
  scheduleStateSave(state);
});
