import { lazy, Suspense } from 'react';
import { Routes, Route, Navigate } from 'react-router-dom';
import { MainLayout } from './layout/MainLayout';
import { DashboardPage } from '../features/dashboard/DashboardPage';

const TimetableGeneratePage = lazy(() =>
  import('../features/timetable/TimetableGeneratePage').then((m) => ({ default: m.TimetableGeneratePage }))
);
const TimetableEditorPage = lazy(() =>
  import('../features/timetable/TimetableEditorPage').then((m) => ({ default: m.TimetableEditorPage }))
);
const TimetableWeeklyPage = lazy(() =>
  import('../features/timetable/TimetableSubPages').then((m) => ({ default: m.TimetableWeeklyPage }))
);
const TimetableDailyPage = lazy(() =>
  import('../features/timetable/TimetableSubPages').then((m) => ({ default: m.TimetableDailyPage }))
);
const TimetableGroupPage = lazy(() =>
  import('../features/timetable/TimetableSubPages').then((m) => ({ default: m.TimetableGroupPage }))
);
const TimetableTeacherPage = lazy(() =>
  import('../features/timetable/TimetableSubPages').then((m) => ({ default: m.TimetableTeacherPage }))
);
const TimetableRoomPage = lazy(() =>
  import('../features/timetable/TimetableSubPages').then((m) => ({ default: m.TimetableRoomPage }))
);
const SavedTimetablesPage = lazy(() =>
  import('../features/timetable/SavedTimetablesPage').then((m) => ({ default: m.SavedTimetablesPage }))
);
const TeachersPage = lazy(() =>
  import('../features/teachers/TeachersPage').then((m) => ({ default: m.TeachersPage }))
);
const TeacherDetailPage = lazy(() =>
  import('../features/teachers/TeacherDetailPage').then((m) => ({ default: m.TeacherDetailPage }))
);
const GroupsPage = lazy(() =>
  import('../features/groups/GroupsPage').then((m) => ({ default: m.GroupsPage }))
);
const SubjectsPage = lazy(() =>
  import('../features/subjects/SubjectsPage').then((m) => ({ default: m.SubjectsPage }))
);
const RoomsPage = lazy(() =>
  import('../features/rooms/RoomsPage').then((m) => ({ default: m.RoomsPage }))
);
const LessonsPage = lazy(() =>
  import('../features/lessons/LessonsPage').then((m) => ({ default: m.LessonsPage }))
);
const SpecialLessonsPage = lazy(() =>
  import('../features/lessons/SpecialLessonsPage').then((m) => ({ default: m.SpecialLessonsPage }))
);
const WorkloadPage = lazy(() =>
  import('../features/lessons/LessonSubPages').then((m) => ({ default: m.WorkloadPage }))
);
const TeacherConstraintsPage = lazy(() =>
  import('../features/constraints/ConstraintSubPages').then((m) => ({ default: m.TeacherConstraintsPage }))
);
const GroupSetupPage = lazy(() =>
  import('../features/groups/GroupSetupPage').then((m) => ({ default: m.GroupSetupPage }))
);
const GroupConstraintsPage = lazy(() =>
  import('../features/constraints/ConstraintSubPages').then((m) => ({ default: m.GroupConstraintsPage }))
);
const RoomConstraintsPage = lazy(() =>
  import('../features/constraints/ConstraintSubPages').then((m) => ({ default: m.RoomConstraintsPage }))
);
const SubjectConstraintsPage = lazy(() =>
  import('../features/constraints/ConstraintSubPages').then((m) => ({ default: m.SubjectConstraintsPage }))
);
const AutoConstraintsPage = lazy(() =>
  import('../features/constraints/ConstraintSubPages').then((m) => ({ default: m.AutoConstraintsPage }))
);
const ConflictsPage = lazy(() =>
  import('../features/conflicts/ConflictsPage').then((m) => ({ default: m.ConflictsPage }))
);
const ReportsPage = lazy(() =>
  import('../features/reports/ReportsPage').then((m) => ({ default: m.ReportsPage }))
);
const ImportPage = lazy(() =>
  import('../features/import/ImportPage').then((m) => ({ default: m.ImportPage }))
);
const BackupPage = lazy(() =>
  import('../features/backup/BackupPage').then((m) => ({ default: m.BackupPage }))
);
const SettingsPage = lazy(() =>
  import('../features/settings/SettingsPage').then((m) => ({ default: m.SettingsPage }))
);
const WizardPage = lazy(() =>
  import('../features/wizard/WizardPage').then((m) => ({ default: m.WizardPage }))
);
const UpdatePage = lazy(() =>
  import('../features/update/UpdatePage').then((m) => ({ default: m.UpdatePage }))
);
const AIAssistantPage = lazy(() =>
  import('../features/ai-assistant/AIAssistantPage').then((m) => ({ default: m.AIAssistantPage }))
);

function RouteFallback() {
  return (
    <div className="flex h-full items-center justify-center p-8 text-sm text-muted-foreground">
      Yuklanmoqda...
    </div>
  );
}

export function AppRouter() {
  return (
    <Suspense fallback={<RouteFallback />}>
      <Routes>
        <Route element={<MainLayout />}>
          <Route path="/" element={<DashboardPage />} />

          {/* Timetable Routes */}
          <Route path="/timetable" element={<Navigate to="/timetable/weekly" replace />} />
          <Route path="/timetable/generate" element={<TimetableGeneratePage />} />
          <Route path="/timetable/saved" element={<SavedTimetablesPage />} />
          <Route path="/timetable/editor" element={<TimetableEditorPage />} />
          <Route path="/timetable/weekly" element={<TimetableWeeklyPage />} />
          <Route path="/timetable/daily" element={<TimetableDailyPage />} />
          <Route path="/timetable/group" element={<TimetableGroupPage />} />
          <Route path="/timetable/teacher" element={<TimetableTeacherPage />} />
          <Route path="/timetable/room" element={<TimetableRoomPage />} />

          <Route path="/teachers" element={<TeachersPage />} />
          <Route path="/teachers/:id" element={<TeacherDetailPage />} />
          <Route path="/groups" element={<GroupsPage />} />
          <Route path="/groups/:id" element={<GroupSetupPage />} />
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
    </Suspense>
  );
}
