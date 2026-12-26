import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import {
  DEFAULT_PARA_SLOTS,
  normalizeGroupPairSlots,
  normalizeShiftPairSlots,
  type ShiftNumber,
  type ShiftPairSlots,
} from '../lib/scheduleConfig';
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

export interface ImportBatch {
  id: string;
  fileName: string;
  source: 'excel' | 'xml' | 'json' | 'csv';
  importedAt: string;
  teacherIds: string[];
  groupIds: string[];
  subjectIds: string[];
  roomIds: string[];
  lessonIds: string[];
  timetableIds: string[];
  counts: {
    teachers: number;
    groups: number;
    subjects: number;
    rooms: number;
    lessons: number;
    timetable: number;
  };
}

export interface SavedTimetable {
  id: string;
  name: string;
  createdAt: string;
  updatedAt: string;
  locked: boolean;
  entries: TimetableEntry[];
  groupCount: number;
  entryCount: number;
  pairSlotsSnapshot: PairSlotConfig[];
  shiftPairSlotsSnapshot?: ShiftPairSlots;
  groupPairSlotsSnapshot?: Record<string, PairSlotConfig[]>;
  closedDaysSnapshot: number[];
}

export interface RemovalSummary {
  batches: number;
  teachers: number;
  groups: number;
  subjects: number;
  rooms: number;
  lessons: number;
  timetable: number;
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
  savedTimetables: SavedTimetable[];
  activeSavedId: string | null;
  activeSavedLocked: boolean;
  importHistory: ImportBatch[];
  conflicts: Conflict[];
  chatMessages: ChatMessage[];
  backups: BackupRecord[];
  institutionName: string;
  institutionType: 'school' | 'college' | 'university';
  academicYear: string;
  geminiApiKey: string;
  exportHeader: ExportHeaderConfig;
  pairSlots: PairSlotConfig[];
  shiftPairSlots: ShiftPairSlots;
  groupPairSlots: Record<string, PairSlotConfig[]>;
  closedDays: number[];
  preferEarlyDays: boolean;
  blockedTeacherDays: Record<string, number[]>;
  blockedTeacherPairs: Record<string, string[]>;
  blockedTeacherShiftDays: Record<string, number[]>;
  blockedTeacherShiftPairs: Record<string, string[]>;
  blockedSubjectDays: Record<string, number[]>;
  blockedSubjectPairs: Record<string, string[]>;
  blockedSubjectShiftDays: Record<string, number[]>;
  blockedSubjectShiftPairs: Record<string, string[]>;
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
  clearTimetableForGroups: (groupIds: string[]) => number;
  addTimetableEntry: (entry: Omit<TimetableEntry, 'id'>) => void;
  updateTimetableEntry: (id: string, updates: Partial<TimetableEntry>) => void;
  deleteTimetableEntry: (id: string) => void;
  moveTimetableEntry: (id: string, newDay: number, newSlot: number) => void;
  archiveCurrentTimetable: (name?: string) => SavedTimetable | null;
  startNewTimetable: (archiveName?: string, saveCurrentFirst?: boolean) => SavedTimetable | null;
  openSavedTimetable: (id: string, mode: 'view' | 'clone') => boolean;
  renameSavedTimetable: (id: string, name: string) => void;
  toggleLockSavedTimetable: (id: string) => void;
  deleteSavedTimetable: (id: string) => void;

  // Conflicts
  setConflicts: (c: Conflict[]) => void;

  // Chat
  addChatMessage: (msg: Omit<ChatMessage, 'id' | 'timestamp'>) => void;
  clearChat: () => void;

  // Backup
  createBackup: () => void;
  restoreBackup: (id: string) => Promise<boolean> | boolean;
  importBackupPayload: (rawJson: string, label?: string) => Promise<{ ok: boolean; error?: string }>;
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
  setShiftPairSlots: (shift: ShiftNumber, slots: PairSlotConfig[]) => void;
  setGroupPairSlots: (groupId: string, slots: PairSlotConfig[]) => void;
  clearGroupPairSlots: (groupId: string) => void;
  toggleClosedDay: (day: number) => void;
  setClosedDays: (days: number[]) => void;
  setPreferEarlyDays: (val: boolean) => void;
  toggleTeacherBlockedDay: (teacherId: string, day: number, shift?: ShiftNumber) => void;
  toggleTeacherBlockedPair: (teacherId: string, day: number, slot: number, shift?: ShiftNumber) => void;
  toggleSubjectBlockedDay: (subjectId: string, day: number, shift?: ShiftNumber) => void;
  toggleSubjectBlockedPair: (subjectId: string, day: number, slot: number, shift?: ShiftNumber) => void;
  toggleGroupBlockedDay: (groupId: string, day: number) => void;
  toggleGroupBlockedPair: (groupId: string, day: number, slot: number) => void;
  clearGroupBlocks: () => void;
  clearTeacherBlocks: () => void;
  clearSubjectBlocks: () => void;
  toggleSubjectBlockedAllWeek: (subjectId: string) => void;

  // Import & Clear
  importData: (
    data: { teachers?: Omit<Teacher, 'id' | 'createdAt'>[] | any[]; groups?: Omit<Group, 'id' | 'createdAt'>[] | any[]; subjects?: Omit<Subject, 'id' | 'createdAt'>[] | any[]; rooms?: Omit<Room, 'id' | 'createdAt'>[] | any[]; lessons?: Omit<Lesson, 'id' | 'createdAt'>[] | any[] },
    importMeta?: { fileName: string; source: ImportBatch['source'] }
  ) => void;
  applyExcelImport: (
    payload: {
      teachers: Teacher[];
      groups: Group[];
      subjects: Subject[];
      rooms: Room[];
      lessons: Lesson[];
      timetable: TimetableEntry[];
      replaceTimetable?: boolean;
    },
    importMeta?: { fileName: string; source: 'excel' }
  ) => void;
  removeImportBatch: (batchId: string) => RemovalSummary;
  removeAddedSince: (cutoffIso: string) => RemovalSummary;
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
      savedTimetables: [],
      activeSavedId: null,
      activeSavedLocked: false,
      importHistory: [],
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
      shiftPairSlots: { 1: DEFAULT_PARA_SLOTS.map((s) => ({ ...s })), 2: [] },
      groupPairSlots: {},
      closedDays: [],
      preferEarlyDays: true,
      blockedTeacherDays: {},
      blockedTeacherPairs: {},
      blockedTeacherShiftDays: {},
      blockedTeacherShiftPairs: {},
      blockedSubjectDays: {},
      blockedSubjectPairs: {},
      blockedSubjectShiftDays: {},
      blockedSubjectShiftPairs: {},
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
        const { [id]: _s, ...restGSlots } = s.groupPairSlots;
        return {
          groups: s.groups.filter((g) => g.id !== id),
          lessons: s.lessons.filter((l) => l.groupId !== id),
          blockedGroupDays: restGDays,
          blockedGroupPairs: restGPairs,
          groupPairSlots: restGSlots,
        };
      }),
      clearGroups: () => set({ groups: [], lessons: [], blockedGroupDays: {}, blockedGroupPairs: {}, groupPairSlots: {} }),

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
      clearTimetableForGroups: (groupIds) => {
        const targetSet = new Set(groupIds);
        if (targetSet.size === 0) return 0;
        const state = get();
        if (state.timetable.length === 0) return 0;

        const lessonGroupMap = new Map(state.lessons.map((l) => [l.id, l.groupId]));
        const remaining = state.timetable.filter((e) => {
          const gid = lessonGroupMap.get(e.lessonId);
          return !gid || !targetSet.has(gid);
        });
        const removedCount = state.timetable.length - remaining.length;
        if (removedCount === 0) return 0;

        if (isTauriRuntime()) {
          const { geminiApiKey: _omit, ...safeCopy } = extractPersistableData(state);
          void createDiskBackupSafe(
            `${targetSet.size} ta guruh jadvalini tozalashdan oldin — ${new Date().toLocaleString('uz-UZ')}`,
            JSON.stringify(safeCopy),
            'safety'
          ).then(async () => {
            const fresh = await listDiskBackupsSafe();
            get().setBackupsFromDisk(fresh);
          });
        }

        const removedEntryIds = new Set(
          state.timetable.filter((e) => {
            const gid = lessonGroupMap.get(e.lessonId);
            return gid ? targetSet.has(gid) : false;
          }).map((e) => e.id)
        );

        set({
          timetable: remaining,
          timetableId: remaining.length === 0 ? null : state.timetableId,
          conflicts: state.conflicts.filter(
            (c) => !c.entries.some((eid) => removedEntryIds.has(eid))
          ),
        });
        return removedCount;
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
      archiveCurrentTimetable: (customName) => {
        const state = get();
        if (state.timetable.length === 0) return null;
        const lessonGroupMap = new Map(state.lessons.map((l) => [l.id, l.groupId]));
        const gSet = new Set<string>();
        for (const e of state.timetable) {
          const gid = lessonGroupMap.get(e.lessonId);
          if (gid) gSet.add(gid);
        }
        const ts = now();
        const saved: SavedTimetable = {
          id: uid(),
          name:
            customName?.trim() ||
            `Jadval #${state.savedTimetables.length + 1} (${new Date().toLocaleDateString('uz-UZ')} ${new Date().toLocaleTimeString('uz-UZ', { hour: '2-digit', minute: '2-digit' })})`,
          createdAt: ts,
          updatedAt: ts,
          locked: true,
          entries: state.timetable.map((e) => ({ ...e })),
          groupCount: gSet.size,
          entryCount: state.timetable.length,
          pairSlotsSnapshot: state.pairSlots.map((p) => ({ ...p })),
          shiftPairSlotsSnapshot: {
            1: (state.shiftPairSlots?.[1] || state.pairSlots).map((p) => ({ ...p })),
            2: (state.shiftPairSlots?.[2] || []).map((p) => ({ ...p })),
          },
          groupPairSlotsSnapshot: Object.fromEntries(
            Object.entries(state.groupPairSlots || {}).map(([gid, slots]) => [gid, slots.map((p) => ({ ...p }))])
          ),
          closedDaysSnapshot: [...state.closedDays],
        };
        set((s) => ({
          savedTimetables: [...s.savedTimetables, saved].slice(-50),
        }));
        return saved;
      },
      startNewTimetable: (archiveName, saveCurrentFirst = true) => {
        const state = get();
        let archived: SavedTimetable | null = null;
        if (saveCurrentFirst && state.timetable.length > 0 && !state.activeSavedLocked) {
          archived = get().archiveCurrentTimetable(archiveName);
        }
        set({
          timetable: [],
          timetableId: null,
          activeSavedId: null,
          activeSavedLocked: false,
          conflicts: [],
        });
        return archived;
      },
      openSavedTimetable: (id, mode) => {
        const state = get();
        const target = state.savedTimetables.find((x) => x.id === id);
        if (!target) return false;
        // Preserve current editable timetable untouched before switching away.
        if (state.timetable.length > 0 && !state.activeSavedLocked && state.activeSavedId !== id) {
          get().archiveCurrentTimetable();
        }
        if (mode === 'clone') {
          const nextShift = target.shiftPairSlotsSnapshot
            ? normalizeShiftPairSlots(target.shiftPairSlotsSnapshot, target.pairSlotsSnapshot || state.pairSlots)
            : target.pairSlotsSnapshot?.length > 0
              ? normalizeShiftPairSlots({ 1: target.pairSlotsSnapshot, 2: state.shiftPairSlots?.[2] || [] }, state.pairSlots)
              : state.shiftPairSlots;
          set({
            timetable: target.entries.map((e) => ({ ...e, id: uid() })),
            timetableId: null,
            activeSavedId: null,
            activeSavedLocked: false,
            pairSlots:
              target.pairSlotsSnapshot?.length > 0
                ? target.pairSlotsSnapshot.map((p) => ({ ...p }))
                : state.pairSlots,
            shiftPairSlots: nextShift,
            groupPairSlots: target.groupPairSlotsSnapshot
              ? normalizeGroupPairSlots(target.groupPairSlotsSnapshot)
              : state.groupPairSlots,
            closedDays: Array.isArray(target.closedDaysSnapshot)
              ? [...target.closedDaysSnapshot]
              : state.closedDays,
            conflicts: [],
          });
        } else {
          const nextShift = target.shiftPairSlotsSnapshot
            ? normalizeShiftPairSlots(target.shiftPairSlotsSnapshot, target.pairSlotsSnapshot || state.pairSlots)
            : target.pairSlotsSnapshot?.length > 0
              ? normalizeShiftPairSlots({ 1: target.pairSlotsSnapshot, 2: state.shiftPairSlots?.[2] || [] }, state.pairSlots)
              : state.shiftPairSlots;
          set({
            timetable: target.entries.map((e) => ({ ...e })),
            timetableId: target.id,
            activeSavedId: target.id,
            activeSavedLocked: target.locked,
            pairSlots:
              target.pairSlotsSnapshot?.length > 0
                ? target.pairSlotsSnapshot.map((p) => ({ ...p }))
                : state.pairSlots,
            shiftPairSlots: nextShift,
            groupPairSlots: target.groupPairSlotsSnapshot
              ? normalizeGroupPairSlots(target.groupPairSlotsSnapshot)
              : state.groupPairSlots,
            closedDays: Array.isArray(target.closedDaysSnapshot)
              ? [...target.closedDaysSnapshot]
              : state.closedDays,
            conflicts: [],
          });
        }
        return true;
      },
      renameSavedTimetable: (id, name) => {
        const trimmed = name.trim();
        if (!trimmed) return;
        set((s) => ({
          savedTimetables: s.savedTimetables.map((x) =>
            x.id === id ? { ...x, name: trimmed, updatedAt: now() } : x
          ),
        }));
      },
      toggleLockSavedTimetable: (id) =>
        set((s) => {
          const next = s.savedTimetables.map((x) =>
            x.id === id ? { ...x, locked: !x.locked, updatedAt: now() } : x
          );
          const active = next.find((x) => x.id === s.activeSavedId);
          return {
            savedTimetables: next,
            activeSavedLocked: active ? active.locked : s.activeSavedLocked,
          };
        }),
      deleteSavedTimetable: (id) => {
        const state = get();
        if (isTauriRuntime()) {
          const { geminiApiKey: _omit, ...safeCopy } = extractPersistableData(state);
          void createDiskBackupSafe(
            `Arxiv jadval o'chirishdan oldin — ${new Date().toLocaleString('uz-UZ')}`,
            JSON.stringify(safeCopy),
            'safety'
          ).then(async () => {
            const fresh = await listDiskBackupsSafe();
            get().setBackupsFromDisk(fresh);
          });
        }
        set((s) => ({
          savedTimetables: s.savedTimetables.filter((x) => x.id !== id),
          ...(s.activeSavedId === id ? { activeSavedId: null, activeSavedLocked: false } : {}),
        }));
      },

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
          const parsed = JSON.parse(rawData);
          const data =
            parsed?.format === 'aqilli-jadval-backup' && parsed?.payload && typeof parsed.payload === 'object'
              ? parsed.payload
              : parsed?.state && typeof parsed.state === 'object'
                ? parsed.state
                : parsed;
          if (!data || typeof data !== 'object' || Array.isArray(data)) return false;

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
            timetableId: data.timetableId ?? null,
            timetable: Array.isArray(data.timetable) ? data.timetable : [],
            savedTimetables: Array.isArray(data.savedTimetables) ? data.savedTimetables.slice(-50) : [],
            activeSavedId: data.activeSavedId ?? null,
            activeSavedLocked: Boolean(data.activeSavedLocked),
            importHistory: Array.isArray(data.importHistory) ? data.importHistory.slice(-100) : [],
            conflicts: Array.isArray(data.conflicts) ? data.conflicts : [],
            chatMessages: Array.isArray(data.chatMessages) ? data.chatMessages.slice(-200) : [],
            institutionName: typeof data.institutionName === 'string' ? data.institutionName : '',
            institutionType: typeof data.institutionType === 'string' ? data.institutionType : 'school',
            academicYear: typeof data.academicYear === 'string' ? data.academicYear : '',
            exportHeader: data.exportHeader || get().exportHeader,
            pairSlots:
              Array.isArray(data.pairSlots) && data.pairSlots.length > 0
                ? data.pairSlots
                : DEFAULT_PAIR_SLOTS,
            shiftPairSlots: normalizeShiftPairSlots(data.shiftPairSlots, data.pairSlots),
            groupPairSlots: normalizeGroupPairSlots(data.groupPairSlots),
            closedDays: Array.isArray(data.closedDays) ? data.closedDays : [],
            preferEarlyDays: typeof data.preferEarlyDays === 'boolean' ? data.preferEarlyDays : true,
            blockedTeacherDays: data.blockedTeacherDays || {},
            blockedTeacherPairs: data.blockedTeacherPairs || {},
            blockedTeacherShiftDays: data.blockedTeacherShiftDays || {},
            blockedTeacherShiftPairs: data.blockedTeacherShiftPairs || {},
            blockedSubjectDays: data.blockedSubjectDays || {},
            blockedSubjectPairs: data.blockedSubjectPairs || {},
            blockedSubjectShiftDays: data.blockedSubjectShiftDays || {},
            blockedSubjectShiftPairs: data.blockedSubjectShiftPairs || {},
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
      importBackupPayload: async (rawJson, label) => {
        if (!rawJson || typeof rawJson !== 'string') {
          return { ok: false, error: "Fayl bo'sh." };
        }
        if (rawJson.length > 25 * 1024 * 1024) {
          return { ok: false, error: 'Fayl hajmi juda katta (25 MB dan oshmasligi kerak).' };
        }
        try {
          const parsed = JSON.parse(rawJson);
          const data =
            parsed?.format === 'aqilli-jadval-backup' && parsed?.payload && typeof parsed.payload === 'object'
              ? parsed.payload
              : parsed?.state && typeof parsed.state === 'object'
                ? parsed.state
                : parsed;
          if (!data || typeof data !== 'object' || Array.isArray(data)) {
            return { ok: false, error: "Noto'g'ri zaxira fayl formati." };
          }
          const hasRecognizedKey = [
            'teachers',
            'groups',
            'subjects',
            'lessons',
            'timetable',
            'savedTimetables',
          ].some((k) => Array.isArray(data[k]));
          if (!hasRecognizedKey) {
            return {
              ok: false,
              error: "Bu fayl Aqlli Jadval zaxira nusxasiga o'xshamaydi.",
            };
          }

          // Strip any stray API key from imported file so local key stays intact.
          const { geminiApiKey: _importedKey, ...cleanImported } = data;
          const importedJson = JSON.stringify(cleanImported);

          // Save safety snapshot of current PC data before replacing.
          if (isTauriRuntime()) {
            const { geminiApiKey: _curKey, ...curSafe } = extractPersistableData(get());
            await createDiskBackupSafe(
              `Importdan oldin — ${new Date().toLocaleString('uz-UZ')}`,
              JSON.stringify(curSafe),
              'safety'
            );
            await createDiskBackupSafe(
              label ? `Import: ${label}` : `Import — ${new Date().toLocaleString('uz-UZ')}`,
              importedJson,
              'manual'
            );
          } else {
            const sizeKb = (new Blob([importedJson]).size / 1024).toFixed(1);
            set((s) => ({
              backups: [
                ...s.backups,
                {
                  id: uid(),
                  name: label ? `Import: ${label}` : `Import — ${new Date().toLocaleString('uz-UZ')}`,
                  size: `${sizeKb} KB`,
                  data: importedJson,
                  createdAt: now(),
                  kind: 'manual',
                  diskBacked: false,
                },
              ].slice(-10),
            }));
          }

          set({
            teachers: Array.isArray(cleanImported.teachers) ? cleanImported.teachers : [],
            groups: Array.isArray(cleanImported.groups) ? cleanImported.groups : [],
            subjects: Array.isArray(cleanImported.subjects) ? cleanImported.subjects : [],
            rooms: Array.isArray(cleanImported.rooms) ? cleanImported.rooms : [],
            lessons: Array.isArray(cleanImported.lessons) ? cleanImported.lessons : [],
            specialLessons: Array.isArray(cleanImported.specialLessons) ? cleanImported.specialLessons : [],
            constraints: Array.isArray(cleanImported.constraints) ? cleanImported.constraints : [],
            autoRules: Array.isArray(cleanImported.autoRules) ? cleanImported.autoRules : get().autoRules,
            timetableId: cleanImported.timetableId ?? null,
            timetable: Array.isArray(cleanImported.timetable) ? cleanImported.timetable : [],
            savedTimetables: Array.isArray(cleanImported.savedTimetables)
              ? cleanImported.savedTimetables.slice(-50)
              : [],
            activeSavedId: cleanImported.activeSavedId ?? null,
            activeSavedLocked: Boolean(cleanImported.activeSavedLocked),
            importHistory: Array.isArray(cleanImported.importHistory)
              ? cleanImported.importHistory.slice(-100)
              : [],
            conflicts: Array.isArray(cleanImported.conflicts) ? cleanImported.conflicts : [],
            chatMessages: Array.isArray(cleanImported.chatMessages)
              ? cleanImported.chatMessages.slice(-200)
              : [],
            institutionName: typeof cleanImported.institutionName === 'string' ? cleanImported.institutionName : '',
            institutionType: typeof cleanImported.institutionType === 'string' ? cleanImported.institutionType : 'school',
            academicYear: typeof cleanImported.academicYear === 'string' ? cleanImported.academicYear : '',
            exportHeader: cleanImported.exportHeader || get().exportHeader,
            pairSlots:
              Array.isArray(cleanImported.pairSlots) && cleanImported.pairSlots.length > 0
                ? cleanImported.pairSlots
                : DEFAULT_PAIR_SLOTS,
            shiftPairSlots: normalizeShiftPairSlots(cleanImported.shiftPairSlots, cleanImported.pairSlots),
            groupPairSlots: normalizeGroupPairSlots(cleanImported.groupPairSlots),
            closedDays: Array.isArray(cleanImported.closedDays) ? cleanImported.closedDays : [],
            preferEarlyDays:
              typeof cleanImported.preferEarlyDays === 'boolean' ? cleanImported.preferEarlyDays : true,
            blockedTeacherDays: cleanImported.blockedTeacherDays || {},
            blockedTeacherPairs: cleanImported.blockedTeacherPairs || {},
            blockedTeacherShiftDays: cleanImported.blockedTeacherShiftDays || {},
            blockedTeacherShiftPairs: cleanImported.blockedTeacherShiftPairs || {},
            blockedSubjectDays: cleanImported.blockedSubjectDays || {},
            blockedSubjectPairs: cleanImported.blockedSubjectPairs || {},
            blockedSubjectShiftDays: cleanImported.blockedSubjectShiftDays || {},
            blockedSubjectShiftPairs: cleanImported.blockedSubjectShiftPairs || {},
            blockedGroupDays: cleanImported.blockedGroupDays || {},
            blockedGroupPairs: cleanImported.blockedGroupPairs || {},
          });

          if (isTauriRuntime()) {
            const fresh = await listDiskBackupsSafe();
            get().setBackupsFromDisk(fresh);
          }
          await flushStateNow(true);
          return { ok: true };
        } catch (err) {
          void reportClientError('importBackupPayload', err);
          return { ok: false, error: "JSON faylni o'qib bo'lmadi (fayl shikastlangan bo'lishi mumkin)." };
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
          savedTimetables: Array.isArray(data.savedTimetables) ? data.savedTimetables : cur.savedTimetables,
          activeSavedId: data.activeSavedId ?? cur.activeSavedId,
          activeSavedLocked: typeof data.activeSavedLocked === 'boolean' ? data.activeSavedLocked : cur.activeSavedLocked,
          importHistory: Array.isArray(data.importHistory) ? data.importHistory : cur.importHistory,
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
          shiftPairSlots: normalizeShiftPairSlots(data.shiftPairSlots, data.pairSlots),
          groupPairSlots: normalizeGroupPairSlots(data.groupPairSlots),
          closedDays: Array.isArray(data.closedDays) ? data.closedDays : cur.closedDays,
          preferEarlyDays: typeof data.preferEarlyDays === 'boolean' ? data.preferEarlyDays : cur.preferEarlyDays,
          blockedTeacherDays: data.blockedTeacherDays || {},
          blockedTeacherPairs: data.blockedTeacherPairs || {},
          blockedTeacherShiftDays: data.blockedTeacherShiftDays || {},
          blockedTeacherShiftPairs: data.blockedTeacherShiftPairs || {},
          blockedSubjectDays: data.blockedSubjectDays || {},
          blockedSubjectPairs: data.blockedSubjectPairs || {},
          blockedSubjectShiftDays: data.blockedSubjectShiftDays || {},
          blockedSubjectShiftPairs: data.blockedSubjectShiftPairs || {},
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
      setPairSlots: (slots) => set((s) => {
        const next = slots.length > 0 ? slots.map((p) => ({ ...p })) : DEFAULT_PAIR_SLOTS.map((p) => ({ ...p }));
        return {
          pairSlots: next,
          shiftPairSlots: { ...normalizeShiftPairSlots(s.shiftPairSlots, s.pairSlots), 1: next },
        };
      }),
      setShiftPairSlots: (shift, slots) => set((s) => {
        const base = normalizeShiftPairSlots(s.shiftPairSlots, s.pairSlots);
        const clean = slots.length > 0 ? slots.map((p) => ({ ...p })) : [];
        if (shift === 1) {
          const safe1 = clean.length > 0 ? clean : DEFAULT_PAIR_SLOTS.map((p) => ({ ...p }));
          return {
            pairSlots: safe1,
            shiftPairSlots: { ...base, 1: safe1 },
          };
        }
        return {
          shiftPairSlots: { ...base, 2: clean },
        };
      }),
      setGroupPairSlots: (groupId, slots) => set((s) => {
        if (!Array.isArray(slots) || slots.length === 0) {
          const { [groupId]: _rm, ...rest } = s.groupPairSlots;
          return { groupPairSlots: rest };
        }
        return {
          groupPairSlots: {
            ...s.groupPairSlots,
            [groupId]: slots.map((p) => ({ ...p })),
          },
        };
      }),
      clearGroupPairSlots: (groupId) => set((s) => {
        if (!(groupId in s.groupPairSlots)) return s;
        const { [groupId]: _rm, ...rest } = s.groupPairSlots;
        return { groupPairSlots: rest };
      }),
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
      toggleTeacherBlockedDay: (teacherId, day, shift) => set((s) => {
        if (shift === 1 || shift === 2) {
          const sk = `${shift}:${teacherId}`;
          const cur = s.blockedTeacherShiftDays[sk] || [];
          const next = cur.includes(day) ? cur.filter((d) => d !== day) : [...cur, day].sort((a, b) => a - b);
          return { blockedTeacherShiftDays: { ...s.blockedTeacherShiftDays, [sk]: next } };
        }
        const cur = s.blockedTeacherDays[teacherId] || [];
        const next = cur.includes(day) ? cur.filter((d) => d !== day) : [...cur, day].sort((a, b) => a - b);
        return { blockedTeacherDays: { ...s.blockedTeacherDays, [teacherId]: next } };
      }),
      toggleTeacherBlockedPair: (teacherId, day, slot, shift) => set((s) => {
        const key = `${day}-${slot}`;
        if (shift === 1 || shift === 2) {
          const sk = `${shift}:${teacherId}`;
          const cur = s.blockedTeacherShiftPairs[sk] || [];
          const next = cur.includes(key) ? cur.filter((k) => k !== key) : [...cur, key];
          return { blockedTeacherShiftPairs: { ...s.blockedTeacherShiftPairs, [sk]: next } };
        }
        const cur = s.blockedTeacherPairs[teacherId] || [];
        const next = cur.includes(key) ? cur.filter((k) => k !== key) : [...cur, key];
        return { blockedTeacherPairs: { ...s.blockedTeacherPairs, [teacherId]: next } };
      }),
      toggleSubjectBlockedDay: (subjectId, day, shift) => set((s) => {
        if (shift === 1 || shift === 2) {
          const sk = `${shift}:${subjectId}`;
          const cur = s.blockedSubjectShiftDays[sk] || [];
          const next = cur.includes(day) ? cur.filter((d) => d !== day) : [...cur, day].sort((a, b) => a - b);
          return { blockedSubjectShiftDays: { ...s.blockedSubjectShiftDays, [sk]: next } };
        }
        const cur = s.blockedSubjectDays[subjectId] || [];
        const next = cur.includes(day) ? cur.filter((d) => d !== day) : [...cur, day].sort((a, b) => a - b);
        return { blockedSubjectDays: { ...s.blockedSubjectDays, [subjectId]: next } };
      }),
      toggleSubjectBlockedPair: (subjectId, day, slot, shift) => set((s) => {
        const key = `${day}-${slot}`;
        if (shift === 1 || shift === 2) {
          const sk = `${shift}:${subjectId}`;
          const cur = s.blockedSubjectShiftPairs[sk] || [];
          const next = cur.includes(key) ? cur.filter((k) => k !== key) : [...cur, key];
          return { blockedSubjectShiftPairs: { ...s.blockedSubjectShiftPairs, [sk]: next } };
        }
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
      clearTeacherBlocks: () => set({ blockedTeacherDays: {}, blockedTeacherPairs: {}, blockedTeacherShiftDays: {}, blockedTeacherShiftPairs: {} }),
      clearSubjectBlocks: () => set({ blockedSubjectDays: {}, blockedSubjectPairs: {}, blockedSubjectShiftDays: {}, blockedSubjectShiftPairs: {} }),
      toggleSubjectBlockedAllWeek: (subjectId) => set((s) => {
        const cur = s.blockedSubjectDays[subjectId] || [];
        const allClosed = [0, 1, 2, 3, 4, 5].every((d) => cur.includes(d));
        if (allClosed) {
          const { [subjectId]: _d, ...restD } = s.blockedSubjectDays;
          const { [subjectId]: _p, ...restP } = s.blockedSubjectPairs;
          return { blockedSubjectDays: restD, blockedSubjectPairs: restP };
        }
        return {
          blockedSubjectDays: { ...s.blockedSubjectDays, [subjectId]: [0, 1, 2, 3, 4, 5] },
        };
      }),

      // Import
      importData: (data, importMeta) => {
        const ts = now();
        const addedTeachers: Teacher[] = (data.teachers || []).map((t: any) => ({
          ...t,
          id: t.id || uid(),
          createdAt: t.createdAt || ts,
        }));
        const addedGroups: Group[] = (data.groups || []).map((g: any) => ({
          ...g,
          id: g.id || uid(),
          createdAt: g.createdAt || ts,
        }));
        const addedSubjects: Subject[] = (data.subjects || []).map((sub: any) => ({
          ...sub,
          id: sub.id || uid(),
          color: sub.color || SUBJECT_COLORS[colorIndex++ % SUBJECT_COLORS.length],
          createdAt: sub.createdAt || ts,
        }));
        const addedRooms: Room[] = (data.rooms || []).map((r: any) => ({
          ...r,
          id: r.id || uid(),
          createdAt: r.createdAt || ts,
        }));
        const addedLessons: Lesson[] = (data.lessons || []).map((l: any) => ({
          ...l,
          id: l.id || uid(),
          createdAt: l.createdAt || ts,
        }));

        const batch: ImportBatch | null = importMeta
          ? {
              id: uid(),
              fileName: importMeta.fileName,
              source: importMeta.source,
              importedAt: ts,
              teacherIds: addedTeachers.map((x) => x.id),
              groupIds: addedGroups.map((x) => x.id),
              subjectIds: addedSubjects.map((x) => x.id),
              roomIds: addedRooms.map((x) => x.id),
              lessonIds: addedLessons.map((x) => x.id),
              timetableIds: [],
              counts: {
                teachers: addedTeachers.length,
                groups: addedGroups.length,
                subjects: addedSubjects.length,
                rooms: addedRooms.length,
                lessons: addedLessons.length,
                timetable: 0,
              },
            }
          : null;

        set((s) => ({
          teachers: [...s.teachers, ...addedTeachers],
          groups: [...s.groups, ...addedGroups],
          subjects: [...s.subjects, ...addedSubjects],
          rooms: [...s.rooms, ...addedRooms],
          lessons: [...s.lessons, ...addedLessons],
          importHistory: batch ? [...s.importHistory, batch].slice(-100) : s.importHistory,
        }));
      },

      applyExcelImport: (payload, importMeta) => {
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
        const ts = now();
        const tWithTs = payload.teachers.map((x) => ({ ...x, createdAt: ts }));
        const gWithTs = payload.groups.map((x) => ({ ...x, createdAt: ts }));
        const sWithTs = payload.subjects.map((x) => ({ ...x, createdAt: ts }));
        const rWithTs = payload.rooms.map((x) => ({ ...x, createdAt: ts }));
        const lWithTs = payload.lessons.map((x) => ({ ...x, createdAt: ts }));

        const batch: ImportBatch | null = importMeta
          ? {
              id: uid(),
              fileName: importMeta.fileName,
              source: importMeta.source,
              importedAt: ts,
              teacherIds: tWithTs.map((x) => x.id),
              groupIds: gWithTs.map((x) => x.id),
              subjectIds: sWithTs.map((x) => x.id),
              roomIds: rWithTs.map((x) => x.id),
              lessonIds: lWithTs.map((x) => x.id),
              timetableIds: payload.timetable.map((x) => x.id),
              counts: {
                teachers: tWithTs.length,
                groups: gWithTs.length,
                subjects: sWithTs.length,
                rooms: rWithTs.length,
                lessons: lWithTs.length,
                timetable: payload.timetable.length,
              },
            }
          : null;

        set((s) => ({
          teachers: tWithTs.length > 0 ? [...s.teachers, ...tWithTs] : s.teachers,
          groups: gWithTs.length > 0 ? [...s.groups, ...gWithTs] : s.groups,
          subjects: sWithTs.length > 0 ? [...s.subjects, ...sWithTs] : s.subjects,
          rooms: rWithTs.length > 0 ? [...s.rooms, ...rWithTs] : s.rooms,
          lessons: lWithTs.length > 0 ? [...s.lessons, ...lWithTs] : s.lessons,
          timetable: payload.timetable.length > 0
            ? (payload.replaceTimetable ? payload.timetable : [...s.timetable, ...payload.timetable])
            : s.timetable,
          conflicts: payload.replaceTimetable && payload.timetable.length > 0 ? [] : s.conflicts,
          importHistory: batch ? [...s.importHistory, batch].slice(-100) : s.importHistory,
        }));
      },

      removeImportBatch: (batchId) => {
        const state = get();
        const batch = state.importHistory.find((b) => b.id === batchId);
        if (!batch) {
          return { batches: 0, teachers: 0, groups: 0, subjects: 0, rooms: 0, lessons: 0, timetable: 0 };
        }
        if (isTauriRuntime()) {
          const { geminiApiKey: _omit, ...safeCopy } = extractPersistableData(state);
          void createDiskBackupSafe(
            `Importni olib tashlashdan oldin (${batch.fileName}) — ${new Date().toLocaleString('uz-UZ')}`,
            JSON.stringify(safeCopy),
            'safety'
          ).then(async () => {
            const fresh = await listDiskBackupsSafe();
            get().setBackupsFromDisk(fresh);
          });
        }
        const rmT = new Set(batch.teacherIds);
        const rmG = new Set(batch.groupIds);
        const rmS = new Set(batch.subjectIds);
        const rmR = new Set(batch.roomIds);
        const rmL = new Set(batch.lessonIds);
        const rmTT = new Set(batch.timetableIds);

        const nextTeachers = state.teachers.filter((x) => !rmT.has(x.id));
        const nextGroups = state.groups.filter((x) => !rmG.has(x.id));
        const nextSubjects = state.subjects.filter((x) => !rmS.has(x.id));
        const nextRooms = state.rooms.filter((x) => !rmR.has(x.id));
        const nextLessons = state.lessons
          .filter((l) => !rmL.has(l.id) && !rmG.has(l.groupId) && !rmS.has(l.subjectId))
          .map((l) => ({ ...l, teacherIds: l.teacherIds.filter((tid) => !rmT.has(tid)) }))
          .filter((l) => l.teacherIds.length > 0);
        const keptLessonIds = new Set(nextLessons.map((l) => l.id));
        const nextTimetable = state.timetable.filter(
          (e) => !rmTT.has(e.id) && keptLessonIds.has(e.lessonId) && !rmR.has(e.roomId)
        );
        const strip = <T,>(rec: Record<string, T>, ids: Set<string>) =>
          Object.fromEntries(Object.entries(rec).filter(([k]) => !ids.has(k)));

        const summary: RemovalSummary = {
          batches: 1,
          teachers: state.teachers.length - nextTeachers.length,
          groups: state.groups.length - nextGroups.length,
          subjects: state.subjects.length - nextSubjects.length,
          rooms: state.rooms.length - nextRooms.length,
          lessons: state.lessons.length - nextLessons.length,
          timetable: state.timetable.length - nextTimetable.length,
        };

        set({
          teachers: nextTeachers,
          groups: nextGroups,
          subjects: nextSubjects,
          rooms: nextRooms,
          lessons: nextLessons,
          timetable: nextTimetable,
          importHistory: state.importHistory.filter((b) => b.id !== batchId),
          blockedTeacherDays: strip(state.blockedTeacherDays, rmT),
          blockedTeacherPairs: strip(state.blockedTeacherPairs, rmT),
          blockedGroupDays: strip(state.blockedGroupDays, rmG),
          blockedGroupPairs: strip(state.blockedGroupPairs, rmG),
          groupPairSlots: strip(state.groupPairSlots || {}, rmG),
          blockedSubjectDays: strip(state.blockedSubjectDays, rmS),
          blockedSubjectPairs: strip(state.blockedSubjectPairs, rmS),
          conflicts: [],
        });
        return summary;
      },

      removeAddedSince: (cutoffIso) => {
        const cutoffMs = new Date(cutoffIso).getTime();
        if (Number.isNaN(cutoffMs)) {
          return { batches: 0, teachers: 0, groups: 0, subjects: 0, rooms: 0, lessons: 0, timetable: 0 };
        }
        const state = get();
        const isAfter = (iso?: string) => {
          if (!iso) return false;
          const ms = new Date(iso).getTime();
          return !Number.isNaN(ms) && ms >= cutoffMs;
        };

        const rmBatches = state.importHistory.filter((b) => isAfter(b.importedAt));
        const rmT = new Set<string>(state.teachers.filter((x) => isAfter(x.createdAt)).map((x) => x.id));
        const rmG = new Set<string>(state.groups.filter((x) => isAfter(x.createdAt)).map((x) => x.id));
        const rmS = new Set<string>(state.subjects.filter((x) => isAfter(x.createdAt)).map((x) => x.id));
        const rmR = new Set<string>(state.rooms.filter((x) => isAfter(x.createdAt)).map((x) => x.id));
        const rmL = new Set<string>(state.lessons.filter((x) => isAfter(x.createdAt)).map((x) => x.id));
        const rmTT = new Set<string>();
        for (const b of rmBatches) {
          b.teacherIds.forEach((id) => rmT.add(id));
          b.groupIds.forEach((id) => rmG.add(id));
          b.subjectIds.forEach((id) => rmS.add(id));
          b.roomIds.forEach((id) => rmR.add(id));
          b.lessonIds.forEach((id) => rmL.add(id));
          b.timetableIds.forEach((id) => rmTT.add(id));
        }

        const nothing =
          rmBatches.length === 0 &&
          rmT.size === 0 &&
          rmG.size === 0 &&
          rmS.size === 0 &&
          rmR.size === 0 &&
          rmL.size === 0 &&
          rmTT.size === 0;
        if (nothing) {
          return { batches: 0, teachers: 0, groups: 0, subjects: 0, rooms: 0, lessons: 0, timetable: 0 };
        }

        if (isTauriRuntime()) {
          const { geminiApiKey: _omit, ...safeCopy } = extractPersistableData(state);
          void createDiskBackupSafe(
            `Vaqt bo'yicha o'chirishdan oldin — ${new Date().toLocaleString('uz-UZ')}`,
            JSON.stringify(safeCopy),
            'safety'
          ).then(async () => {
            const fresh = await listDiskBackupsSafe();
            get().setBackupsFromDisk(fresh);
          });
        }

        const nextTeachers = state.teachers.filter((x) => !rmT.has(x.id));
        const nextGroups = state.groups.filter((x) => !rmG.has(x.id));
        const nextSubjects = state.subjects.filter((x) => !rmS.has(x.id));
        const nextRooms = state.rooms.filter((x) => !rmR.has(x.id));
        const nextLessons = state.lessons
          .filter((l) => !rmL.has(l.id) && !rmG.has(l.groupId) && !rmS.has(l.subjectId))
          .map((l) => ({ ...l, teacherIds: l.teacherIds.filter((tid) => !rmT.has(tid)) }))
          .filter((l) => l.teacherIds.length > 0);
        const keptLessonIds = new Set(nextLessons.map((l) => l.id));
        const nextTimetable = state.timetable.filter(
          (e) => !rmTT.has(e.id) && keptLessonIds.has(e.lessonId) && !rmR.has(e.roomId)
        );
        const rmBatchIds = new Set(rmBatches.map((b) => b.id));
        const strip = <T,>(rec: Record<string, T>, ids: Set<string>) =>
          Object.fromEntries(Object.entries(rec).filter(([k]) => !ids.has(k)));

        const summary: RemovalSummary = {
          batches: rmBatches.length,
          teachers: state.teachers.length - nextTeachers.length,
          groups: state.groups.length - nextGroups.length,
          subjects: state.subjects.length - nextSubjects.length,
          rooms: state.rooms.length - nextRooms.length,
          lessons: state.lessons.length - nextLessons.length,
          timetable: state.timetable.length - nextTimetable.length,
        };

        set({
          teachers: nextTeachers,
          groups: nextGroups,
          subjects: nextSubjects,
          rooms: nextRooms,
          lessons: nextLessons,
          timetable: nextTimetable,
          importHistory: state.importHistory.filter((b) => !rmBatchIds.has(b.id)),
          blockedTeacherDays: strip(state.blockedTeacherDays, rmT),
          blockedTeacherPairs: strip(state.blockedTeacherPairs, rmT),
          blockedGroupDays: strip(state.blockedGroupDays, rmG),
          blockedGroupPairs: strip(state.blockedGroupPairs, rmG),
          groupPairSlots: strip(state.groupPairSlots || {}, rmG),
          blockedSubjectDays: strip(state.blockedSubjectDays, rmS),
          blockedSubjectPairs: strip(state.blockedSubjectPairs, rmS),
          conflicts: [],
        });
        return summary;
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
          shiftPairSlots: normalizeShiftPairSlots(persisted.shiftPairSlots, persisted.pairSlots),
          groupPairSlots: normalizeGroupPairSlots(persisted.groupPairSlots),
        };
      },
    }
  )
);

// Mirror every durable state change to atomic disk storage (debounced 450ms, zero UI lag).
useDataStore.subscribe((state) => {
  scheduleStateSave(state);
});
