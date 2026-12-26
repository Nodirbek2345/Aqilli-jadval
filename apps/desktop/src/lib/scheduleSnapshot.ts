import type {
  Constraint,
  Group,
  Lesson,
  PairSlotConfig,
  Room,
  Subject,
  Teacher,
  TimetableEntry,
} from '../stores/useDataStore';
import {
  buildGroupPairSlotsMap,
  collectBlockedSubjectSlots,
  collectBlockedGroupSlots,
  collectBlockedTeacherSlots,
  collectBlockedTeacherGroupSlots,
  getMaxPairCountAcrossGroups,
  getNormalizedPairSlots,
  type BlockedEntitySlot,
  type BlockedTeacherGroupSlot,
  type ShiftPairSlots,
} from './scheduleConfig';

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
  slotTimes: PairSlotConfig[];
  groupSlotTimes: Record<string, PairSlotConfig[]>;
  closedDays: number[];
  blockedTeacherSlots: BlockedEntitySlot[];
  blockedTeacherGroupSlots: BlockedTeacherGroupSlot[];
  blockedSubjectSlots: BlockedEntitySlot[];
  blockedGroupSlots: BlockedEntitySlot[];
  preferEarlyDays: boolean;
}

export function buildScheduleSnapshot(data: {
  timetable: TimetableEntry[];
  lessons: Lesson[];
  teachers: Teacher[];
  groups: Group[];
  rooms: Room[];
  subjects: Subject[];
  constraints: Constraint[];
  pairSlots?: PairSlotConfig[];
  shiftPairSlots?: Partial<ShiftPairSlots>;
  groupPairSlots?: Record<string, PairSlotConfig[]>;
  closedDays?: number[];
  preferEarlyDays?: boolean;
  blockedTeacherDays?: Record<string, number[]>;
  blockedTeacherPairs?: Record<string, string[]>;
  blockedTeacherShiftDays?: Record<string, number[]>;
  blockedTeacherShiftPairs?: Record<string, string[]>;
  blockedSubjectDays?: Record<string, number[]>;
  blockedSubjectPairs?: Record<string, string[]>;
  blockedSubjectShiftDays?: Record<string, number[]>;
  blockedSubjectShiftPairs?: Record<string, string[]>;
  blockedGroupDays?: Record<string, number[]>;
  blockedGroupPairs?: Record<string, string[]>;
}): LiveScheduleSnapshot {
  const slotTimes = getNormalizedPairSlots(data.shiftPairSlots?.[1] ?? data.pairSlots);
  const groupSlotTimes = buildGroupPairSlotsMap(
    data.groups,
    data.shiftPairSlots,
    data.groupPairSlots,
    data.pairSlots
  );
  const pairCount = getMaxPairCountAcrossGroups(
    data.groups,
    data.shiftPairSlots,
    data.groupPairSlots,
    data.pairSlots
  );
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
      shift: g.shift === 2 ? 2 : 1,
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
    slotTimes,
    groupSlotTimes,
    closedDays: data.closedDays || [],
    blockedTeacherSlots: collectBlockedTeacherSlots({
      blockedTeacherDays: data.blockedTeacherDays,
      blockedTeacherPairs: data.blockedTeacherPairs,
      blockedTeacherShiftDays: data.blockedTeacherShiftDays,
      blockedTeacherShiftPairs: data.blockedTeacherShiftPairs,
      constraints: data.constraints,
      pairCount,
    }),
    blockedTeacherGroupSlots: collectBlockedTeacherGroupSlots({
      constraints: data.constraints,
      pairCount,
    }),
    blockedSubjectSlots: collectBlockedSubjectSlots({
      blockedSubjectDays: data.blockedSubjectDays,
      blockedSubjectPairs: data.blockedSubjectPairs,
      blockedSubjectShiftDays: data.blockedSubjectShiftDays,
      blockedSubjectShiftPairs: data.blockedSubjectShiftPairs,
      pairCount,
    }),
    blockedGroupSlots: collectBlockedGroupSlots({
      blockedGroupDays: data.blockedGroupDays,
      blockedGroupPairs: data.blockedGroupPairs,
      pairCount,
    }),
    preferEarlyDays: data.preferEarlyDays !== false,
  };
}
