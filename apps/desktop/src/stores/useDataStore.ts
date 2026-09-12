import { create } from 'zustand';
import { persist } from 'zustand/middleware';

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
}

export interface AutoRule {
  id: string;
  name: string;
  desc: string;
  active: boolean;
}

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

  // Teachers
  addTeacher: (t: Omit<Teacher, 'id' | 'createdAt'>) => void;
  updateTeacher: (id: string, t: Partial<Teacher>) => void;
  deleteTeacher: (id: string) => void;

  // Groups
  addGroup: (g: Omit<Group, 'id' | 'createdAt'>) => void;
  updateGroup: (id: string, g: Partial<Group>) => void;
  deleteGroup: (id: string) => void;

  // Subjects
  addSubject: (s: Omit<Subject, 'id' | 'createdAt'>) => void;
  updateSubject: (id: string, s: Partial<Subject>) => void;
  deleteSubject: (id: string) => void;

  // Rooms
  addRoom: (r: Omit<Room, 'id' | 'createdAt'>) => void;
  updateRoom: (id: string, r: Partial<Room>) => void;
  deleteRoom: (id: string) => void;

  // Lessons
  addLesson: (l: Omit<Lesson, 'id' | 'createdAt'>) => void;
  deleteLesson: (id: string) => void;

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

  // Conflicts
  setConflicts: (c: Conflict[]) => void;

  // Chat
  addChatMessage: (msg: Omit<ChatMessage, 'id' | 'timestamp'>) => void;
  clearChat: () => void;

  // Backup
  createBackup: () => void;
  restoreBackup: (id: string) => void;
  deleteBackup: (id: string) => void;

  // Settings
  setInstitutionName: (name: string) => void;
  setInstitutionType: (type: 'school' | 'college' | 'university') => void;
  setAcademicYear: (year: string) => void;
  setGeminiApiKey: (key: string) => void;

  // Import
  importData: (data: { teachers?: Omit<Teacher, 'id' | 'createdAt'>[] | any[]; groups?: Omit<Group, 'id' | 'createdAt'>[] | any[]; subjects?: Omit<Subject, 'id' | 'createdAt'>[] | any[]; rooms?: Omit<Room, 'id' | 'createdAt'>[] | any[]; lessons?: Omit<Lesson, 'id' | 'createdAt'>[] | any[] }) => void;
  loadDemoData: () => void;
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
          
        return {
          teachers: s.teachers.filter((t) => t.id !== id),
          lessons: remainingLessons,
        };
      }),

      // Groups
      addGroup: (g) => set((s) => ({
        groups: [...s.groups, { ...g, id: uid(), createdAt: now() }],
      })),
      updateGroup: (id, data) => set((s) => ({
        groups: s.groups.map((g) => (g.id === id ? { ...g, ...data } : g)),
      })),
      deleteGroup: (id) => set((s) => ({
        groups: s.groups.filter((g) => g.id !== id),
        lessons: s.lessons.filter((l) => l.groupId !== id),
      })),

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
      deleteSubject: (id) => set((s) => ({
        subjects: s.subjects.filter((sub) => sub.id !== id),
        lessons: s.lessons.filter((l) => l.subjectId !== id),
      })),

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

      // Lessons
      addLesson: (l) => set((s) => ({
        lessons: [...s.lessons, { ...l, id: uid(), createdAt: now() }],
      })),
      deleteLesson: (id) => set((s) => ({
        lessons: s.lessons.filter((l) => l.id !== id),
      })),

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
        { id: 'auto_2', name: "Sinflar uchun fortochka (oyna) qoldirmaslik", desc: "O'quvchilar dars jadvalida ochiq soatlar (bo'sh dars) bo'lmaydi.", active: true },
        { id: 'auto_3', name: "Asosiy fanlarni erta qo'yish", desc: "Matematika, Ona tili, Fizika kabi qiyin fanlarni kunning birinchi yarmiga (1-3 soatlarga) joylashtirish.", active: false },
        { id: 'auto_4', name: "Tanaffus va tushlik (O'qituvchilar)", desc: "O'qituvchilarga kun o'rtasida tushlik uchun kamida 1 soat bo'sh vaqt ajratish.", active: false },
      ],
      toggleAutoRule: (id) => set((s) => ({
        autoRules: s.autoRules.map(r => r.id === id ? { ...r, active: !r.active } : r)
      })),

      // Timetable
      setTimetableId: (id) => set({ timetableId: id }),
      setTimetable: (entries) => set({ timetable: entries }),
      clearTimetable: () => set({ timetable: [], timetableId: null, conflicts: [] }),

      // Conflicts
      setConflicts: (c) => set({ conflicts: c }),

      // Chat
      addChatMessage: (msg) => set((s) => ({
        chatMessages: [...s.chatMessages, { ...msg, id: uid(), timestamp: now() }],
      })),
      clearChat: () => set({ chatMessages: [] }),

      // Backup
      createBackup: () => set((s) => {
        const state = get();
        const backupData = {
          teachers: state.teachers,
          groups: state.groups,
          subjects: state.subjects,
          rooms: state.rooms,
          lessons: state.lessons,
          constraints: state.constraints,
          timetable: state.timetable,
          institutionName: state.institutionName,
          institutionType: state.institutionType,
          academicYear: state.academicYear,
        };
        const json = JSON.stringify(backupData);
        const sizeKb = (new Blob([json]).size / 1024).toFixed(1);
        return {
          backups: [
            ...s.backups,
            {
              id: uid(),
              name: `Zaxira — ${new Date().toLocaleString('uz-UZ')}`,
              size: `${sizeKb} KB`,
              data: json,
              createdAt: now(),
            },
          ],
        };
      }),
      restoreBackup: (id) => {
        const backup = get().backups.find((b) => b.id === id);
        if (backup) {
          const data = JSON.parse(backup.data);
          set({
            teachers: data.teachers || [],
            groups: data.groups || [],
            subjects: data.subjects || [],
            rooms: data.rooms || [],
            lessons: data.lessons || [],
            constraints: data.constraints || [],
            timetable: data.timetable || [],
            institutionName: data.institutionName || '',
            institutionType: data.institutionType || 'school',
            academicYear: data.academicYear || '',
          });
        }
      },
      deleteBackup: (id) => set((s) => ({
        backups: s.backups.filter((b) => b.id !== id),
      })),

      // Settings
      setInstitutionName: (name) => set({ institutionName: name }),
      setInstitutionType: (type) => set({ institutionType: type }),
      setAcademicYear: (year) => set({ academicYear: year }),
      setGeminiApiKey: (key) => set({ geminiApiKey: key }),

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

      loadDemoData: () => set(() => {
        const demoTeachers: Teacher[] = [
          { id: uid(), name: 'Ahmedov Baxtiyor', email: '', phone: '', subjects: [], maxHoursPerWeek: 20, createdAt: now() },
          { id: uid(), name: 'Toshmatov Anvar', email: '', phone: '', subjects: [], maxHoursPerWeek: 20, createdAt: now() },
          { id: uid(), name: 'Karimova Malika', email: '', phone: '', subjects: [], maxHoursPerWeek: 20, createdAt: now() },
        ];
        const demoGroups: Group[] = [
          { id: uid(), name: '10-A', studentCount: 25, shift: 1, grade: 10, createdAt: now() },
          { id: uid(), name: '10-B', studentCount: 24, shift: 1, grade: 10, createdAt: now() },
          { id: uid(), name: '11-A', studentCount: 22, shift: 1, grade: 11, createdAt: now() },
        ];
        const demoSubjects: Subject[] = [
          { id: uid(), name: 'Matematika', shortName: 'Mat', weeklyHours: 5, type: 'academic', color: '#3b82f6', createdAt: now() },
          { id: uid(), name: 'Fizika', shortName: 'Fiz', weeklyHours: 3, type: 'academic', color: '#ef4444', createdAt: now() },
          { id: uid(), name: 'Ingliz tili', shortName: 'Ing', weeklyHours: 4, type: 'academic', color: '#22c55e', createdAt: now() },
        ];
        const demoRooms: Room[] = [
          { id: uid(), name: '101-xona', capacity: 30, type: 'classroom', building: 'Asosiy', createdAt: now() },
          { id: uid(), name: '102-xona', capacity: 30, type: 'classroom', building: 'Asosiy', createdAt: now() },
          { id: uid(), name: '201-Fizika lab', capacity: 30, type: 'lab', building: 'Asosiy', createdAt: now() },
        ];
        
        // Generate some basic lessons
        const demoLessons: Lesson[] = [];
        demoGroups.forEach(g => {
          demoSubjects.forEach((s, idx) => {
            demoLessons.push({
              id: uid(),
              groupId: g.id,
              subjectId: s.id,
              teacherIds: [demoTeachers[idx % demoTeachers.length].id],
              weeklyHours: s.weeklyHours,
              createdAt: now()
            });
          });
        });

        return {
          teachers: demoTeachers,
          groups: demoGroups,
          subjects: demoSubjects,
          rooms: demoRooms,
          lessons: demoLessons,
          specialLessons: [],
          constraints: [],
          timetable: [],
          timetableId: null,
          conflicts: []
        };
      }),
    }),
    {
      name: 'aqilli-jadval-data',
    }
  )
);
