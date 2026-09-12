export interface Institution {
  id: string;
  name: string;
  working_days: DayOfWeek[];
  periods_per_day: number;
}

export interface Teacher {
  id: string;
  first_name: string;
  last_name: string;
  max_hours_per_week: number;
  max_days_per_week: number;
  available_periods: TimeSlot[];
}

export interface Group {
  id: string;
  name: string;
  grade_level: number;
  student_count: number;
}

export interface Subject {
  id: string;
  name: string;
  subject_type: SubjectType;
  requires_special_room: boolean;
}

export interface Room {
  id: string;
  name: string;
  capacity: number;
  room_type: RoomType;
}

export interface Lesson {
  id: string;
  subject_id: string;
  teacher_id: string;
  group_id: string;
  periods_per_week: number;
  requires_consecutive_periods: boolean;
}

export interface TimeSlot {
  day: DayOfWeek;
  period: number;
}

export interface Timetable {
  id: string;
  institution_id: string;
  entries: TimetableEntry[];
  status: TimetableStatus;
  fitness_score: number;
  validation_errors: string[];
}

export interface TimetableEntry {
  id: string;
  timetable_id: string;
  lesson_id: string;
  room_id: string;
  day: DayOfWeek;
  period: number;
}

export interface Constraint {
  id: string;
  name: string;
  constraint_type: ConstraintType;
  weight: number;
  is_hard: boolean;
  parameters: Record<string, any>;
}

export interface Conflict {
  id: string;
  timetable_id: string;
  conflict_type: ConflictType;
  description: string;
  involved_entities: Record<string, string>;
  severity: number;
}

export type DayOfWeek = 'Monday' | 'Tuesday' | 'Wednesday' | 'Thursday' | 'Friday' | 'Saturday' | 'Sunday';
export type SubjectType = 'Lecture' | 'Practice' | 'Lab' | 'Sport';
export type RoomType = 'Standard' | 'ComputerLab' | 'ScienceLab' | 'Gym' | 'Workshop';
export type TimetableStatus = 'Draft' | 'Generating' | 'Completed' | 'Failed';
export type ConstraintType = 'TeacherDoubleBooking' | 'GroupDoubleBooking' | 'RoomDoubleBooking' | 'TeacherMaxHours' | 'RoomCapacity';
export type ConflictType = 'Hard' | 'Soft';
