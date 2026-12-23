import { useCallback } from 'react';
import { useDataStore } from '../stores/useDataStore';

type TermKey = 
  | 'group'
  | 'groups'
  | 'student'
  | 'students'
  | 'subject'
  | 'subjects'
  | 'teacher'
  | 'teachers'
  | 'grade'
  | 'shift'
  | 'institution'
  | 'rooms'
  | 'lessons';

const schoolTerms: Record<TermKey, string> = {
  group: 'Sinf',
  groups: 'Sinflar',
  student: 'O\'quvchi',
  students: 'O\'quvchilar',
  subject: 'Fan',
  subjects: 'Fanlar',
  teacher: 'O\'qituvchi',
  teachers: 'O\'qituvchilar',
  grade: 'Sinf (Bosqich)',
  shift: 'Smena',
  institution: 'Maktab',
  rooms: 'Xonalar',
  lessons: 'Darslar',
};

const collegeTerms: Record<TermKey, string> = {
  group: 'Guruh',
  groups: 'Guruhlar',
  student: 'Talaba',
  students: 'Talabalar',
  subject: 'Modul / Fan',
  subjects: 'Modullar',
  teacher: 'O\'qituvchi',
  teachers: 'O\'qituvchilar',
  grade: 'Kurs',
  shift: 'Smena',
  institution: 'Texnikum / Kollej',
  rooms: 'Xonalar',
  lessons: 'Darslar',
};

const universityTerms: Record<TermKey, string> = {
  group: 'Guruh',
  groups: 'Guruhlar',
  student: 'Talaba',
  students: 'Talabalar',
  subject: 'Fan',
  subjects: 'Fanlar',
  teacher: 'Professor-o\'qituvchi',
  teachers: 'Professor-o\'qituvchilar',
  grade: 'Kurs',
  shift: 'Smena',
  institution: 'Universitet / Institut',
  rooms: 'Xonalar',
  lessons: 'Darslar',
};

export function useTerminology() {
  const institutionType = useDataStore((s) => s.institutionType);

  const getTerm = useCallback(
    (key: TermKey): string => {
      switch (institutionType) {
        case 'college':
          return collegeTerms[key];
        case 'university':
          return universityTerms[key];
        case 'school':
        default:
          return schoolTerms[key];
      }
    },
    [institutionType]
  );

  return { t: getTerm, institutionType };
}
