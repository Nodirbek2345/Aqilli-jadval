import { Routes, Route, Navigate } from 'react-router-dom';
import { MainLayout } from './layout/MainLayout';
import { DashboardPage } from '../features/dashboard/DashboardPage';
import { TimetableGeneratePage } from '../features/timetable/TimetableGeneratePage';
import { TimetableWeeklyPage, TimetableDailyPage, TimetableGroupPage, TimetableTeacherPage, TimetableRoomPage } from '../features/timetable/TimetableSubPages';
import { TeachersPage } from '../features/teachers/TeachersPage';
import { TeacherDetailPage } from '../features/teachers/TeacherDetailPage';
import { GroupsPage } from '../features/groups/GroupsPage';
import { SubjectsPage } from '../features/subjects/SubjectsPage';
import { RoomsPage } from '../features/rooms/RoomsPage';
import { LessonsPage } from '../features/lessons/LessonsPage';
import { SpecialLessonsPage } from '../features/lessons/SpecialLessonsPage';
import { WorkloadPage } from '../features/lessons/LessonSubPages';
import { TeacherConstraintsPage, GroupConstraintsPage, RoomConstraintsPage, SubjectConstraintsPage, AutoConstraintsPage } from '../features/constraints/ConstraintSubPages';
import { ConflictsPage } from '../features/conflicts/ConflictsPage';
import { AIAssistantPage } from '../features/ai-assistant/AIAssistantPage';
import { ReportsPage } from '../features/reports/ReportsPage';
import { ImportPage } from '../features/import/ImportPage';
import { BackupPage } from '../features/backup/BackupPage';
import { SettingsPage } from '../features/settings/SettingsPage';
import { WizardPage } from '../features/wizard/WizardPage';
import { UpdatePage } from '../features/update/UpdatePage';

export function AppRouter() {
  return (
    <Routes>
      <Route element={<MainLayout />}>
        <Route path="/" element={<DashboardPage />} />
        
        {/* Timetable Routes */}
        <Route path="/timetable" element={<Navigate to="/timetable/weekly" replace />} />
        <Route path="/timetable/generate" element={<TimetableGeneratePage />} />
        <Route path="/timetable/weekly" element={<TimetableWeeklyPage />} />
        <Route path="/timetable/daily" element={<TimetableDailyPage />} />
        <Route path="/timetable/group" element={<TimetableGroupPage />} />
        <Route path="/timetable/teacher" element={<TimetableTeacherPage />} />
        <Route path="/timetable/room" element={<TimetableRoomPage />} />

        <Route path="/teachers" element={<TeachersPage />} />
        <Route path="/teachers/:id" element={<TeacherDetailPage />} />
        <Route path="/groups" element={<GroupsPage />} />
        <Route path="/subjects" element={<SubjectsPage />} />
        <Route path="/rooms" element={<RoomsPage />} />

        {/* Lessons Routes */}
        <Route path="/lessons" element={<LessonsPage />} />
        <Route path="/lessons/special" element={<SpecialLessonsPage />} />
        <Route path="/lessons/workload" element={<WorkloadPage />} />

        {/* Constraints Routes */}
        <Route path="/constraints" element={<Navigate to="/constraints/teacher" replace />} />
        <Route path="/constraints/teacher" element={<TeacherConstraintsPage />} />
        <Route path="/constraints/group" element={<GroupConstraintsPage />} />
        <Route path="/constraints/room" element={<RoomConstraintsPage />} />
        <Route path="/constraints/subject" element={<SubjectConstraintsPage />} />
        <Route path="/constraints/auto" element={<AutoConstraintsPage />} />

        {/* AI Audit / Conflicts */}
        <Route path="/conflicts" element={<ConflictsPage />} />

        <Route path="/ai" element={<AIAssistantPage />} />
        <Route path="/reports" element={<ReportsPage />} />
        <Route path="/import" element={<ImportPage />} />
        <Route path="/backup" element={<BackupPage />} />
        <Route path="/update" element={<UpdatePage />} />
        <Route path="/settings" element={<SettingsPage />} />
        <Route path="/wizard" element={<WizardPage />} />
      </Route>
    </Routes>
  );
}
