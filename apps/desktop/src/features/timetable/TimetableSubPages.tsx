import { TimetablePage } from './TimetablePage';

export function TimetableWeeklyPage() {
  return <TimetablePage viewMode="weekly" />;
}
export function TimetableDailyPage() {
  return <TimetablePage viewMode="daily" />;
}
export function TimetableGroupPage() {
  return <TimetablePage viewMode="group" />;
}
export function TimetableTeacherPage() {
  return <TimetablePage viewMode="teacher" />;
}
export function TimetableRoomPage() {
  return <TimetablePage viewMode="room" />;
}

