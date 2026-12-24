import type {
  Constraint,
  Group,
  Lesson,
  Room,
  Subject,
  Teacher,
  TimetableEntry,
} from '../stores/useDataStore';

export interface LiveScheduleSnapshot {
  entries: {
    id: string;
    day: number;
    slot: number;
    lessonId: string;
    roomId: string;
  }[];
  lessons: {
    id: string;
    subjectId: string;
    teacherIds: string[];
    groupId: string;
    weeklyHours: number;
    isSplit: boolean;
  }[];
  teachers: {
    id: string;
    name: string;
  }[];
  groups: {
    id: string;
    name: string;
    studentCount: number;
  }[];
  rooms: {
    id: string;
    name: string;
    capacity: number;
    type: string;
  }[];
  subjects: {
    id: string;
    name: string;
    shortName: string;
    weeklyHours: number;
    type: string;
  }[];
  consecutiveSubjectIds: string[];
}

export function buildScheduleSnapshot(data: {
  timetable: TimetableEntry[];
  lessons: Lesson[];
  teachers: Teacher[];
  groups: Group[];
  rooms: Room[];
  subjects: Subject[];
  constraints: Constraint[];
}): LiveScheduleSnapshot {
  return {
    entries: data.timetable.map((e) => ({
      id: e.id,
      day: e.day,
      slot: e.slot,
      lessonId: e.lessonId,
      roomId: e.roomId,
    })),
    lessons: data.lessons.map((l) => ({
      id: l.id,
      subjectId: l.subjectId,
      teacherIds: l.teacherIds,
      groupId: l.groupId,
      weeklyHours: l.weeklyHours,
      isSplit: l.teachingMode === 'SplitTeaching',
    })),
    teachers: data.teachers.map((t) => ({
      id: t.id,
      name: t.name,
    })),
    groups: data.groups.map((g) => ({
      id: g.id,
      name: g.name,
      studentCount: g.studentCount,
    })),
    rooms: data.rooms.map((r) => ({
      id: r.id,
      name: r.name,
      capacity: r.capacity,
      type: r.type,
    })),
    subjects: data.subjects.map((s) => ({
      id: s.id,
      name: s.name,
      shortName: s.shortName,
      weeklyHours: s.weeklyHours,
      type: s.type,
    })),
    consecutiveSubjectIds: data.constraints
      .filter((c) => c.isActive && c.type === 'consecutive_lessons' && c.params?.subjectId)
      .map((c) => c.params.subjectId),
  };
}
