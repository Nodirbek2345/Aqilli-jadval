import { lazy } from 'react';
import { Routes, Route, Navigate } from 'react-router-dom';
import { MainLayout } from './layout/MainLayout';
import { DashboardPage } from '../features/dashboard/DashboardPage';

const loadTimetableGenerate = () => import('../features/timetable/TimetableGeneratePage');
const loadTimetableEditor = () => import('../features/timetable/TimetableEditorPage');
const loadTimetableSubPages = () => import('../features/timetable/TimetableSubPages');
const loadSavedTimetables = () => import('../features/timetable/SavedTimetablesPage');
const loadTeachers = () => import('../features/teachers/TeachersPage');
const loadTeacherDetail = () => import('../features/teachers/TeacherDetailPage');
const loadGroups = () => import('../features/groups/GroupsPage');
const loadGroupSetup = () => import('../features/groups/GroupSetupPage');
const loadSubjects = () => import('../features/subjects/SubjectsPage');
const loadRooms = () => import('../features/rooms/RoomsPage');
const loadLessons = () => import('../features/lessons/LessonsPage');
const loadSpecialLessons = () => import('../features/lessons/SpecialLessonsPage');
const loadLessonSubPages = () => import('../features/lessons/LessonSubPages');
const loadConstraintSubPages = () => import('../features/constraints/ConstraintSubPages');
const loadConflicts = () => import('../features/conflicts/ConflictsPage');
const loadReports = () => import('../features/reports/ReportsPage');
const loadImport = () => import('../features/import/ImportPage');
const loadBackup = () => import('../features/backup/BackupPage');
const loadSettings = () => import('../features/settings/SettingsPage');
const loadWizard = () => import('../features/wizard/WizardPage');
const loadUpdate = () => import('../features/update/UpdatePage');
const loadAIAssistant = () => import('../features/ai-assistant/AIAssistantPage');

const preloaded = new Set<() => Promise<unknown>>();
function runLoader(loader?: () => Promise<unknown>) {
  if (!loader || preloaded.has(loader)) return;
  preloaded.add(loader);
  void loader().catch(() => {
    preloaded.delete(loader);
  });
}

const ROUTE_LOADERS: Record<string, () => Promise<unknown>> = {
  '/timetable/generate': loadTimetableGenerate,
  '/timetable/editor': loadTimetableEditor,
  '/timetable/weekly': loadTimetableSubPages,
  '/timetable/daily': loadTimetableSubPages,
  '/timetable/group': loadTimetableSubPages,
  '/timetable/teacher': loadTimetableSubPages,
  '/timetable/room': loadTimetableSubPages,
  '/timetable/saved': loadSavedTimetables,
  '/teachers': loadTeachers,
  '/groups': loadGroups,
  '/subjects': loadSubjects,
  '/rooms': loadRooms,
  '/lessons': loadLessons,
  '/lessons/special': loadSpecialLessons,
  '/lessons/workload': loadLessonSubPages,
  '/constraints/teacher': loadConstraintSubPages,
  '/constraints/group': loadConstraintSubPages,
  '/constraints/room': loadConstraintSubPages,
  '/constraints/subject': loadConstraintSubPages,
  '/constraints/auto': loadConstraintSubPages,
  '/conflicts': loadConflicts,
  '/reports': loadReports,
  '/import': loadImport,
  '/backup': loadBackup,
  '/settings': loadSettings,
  '/wizard': loadWizard,
  '/update': loadUpdate,
  '/ai': loadAIAssistant,
};

export function preloadRoute(path?: string) {
  if (!path) return;
  runLoader(ROUTE_LOADERS[path]);
}

let idlePreloadStarted = false;
export function preloadAllRoutesIdle() {
  if (idlePreloadStarted || typeof window === 'undefined') return;
  idlePreloadStarted = true;
  const uniqueLoaders = Array.from(new Set(Object.values(ROUTE_LOADERS)));
  let idx = 0;
  const step = () => {
    if (idx >= uniqueLoaders.length) return;
    runLoader(uniqueLoaders[idx++]);
    if (idx < uniqueLoaders.length) {
      if ('requestIdleCallback' in window) {
        (window as Window & { requestIdleCallback: (cb: () => void, opts?: { timeout: number }) => number }).requestIdleCallback(step, { timeout: 600 });
      } else {
        setTimeout(step, 80);
      }
    }
  };
  setTimeout(step, 600);
}

const TimetableGeneratePage = lazy(() =>
  loadTimetableGenerate().then((m) => ({ default: m.TimetableGeneratePage }))
);
const TimetableEditorPage = lazy(() =>
  loadTimetableEditor().then((m) => ({ default: m.TimetableEditorPage }))
);
const TimetableWeeklyPage = lazy(() =>
  loadTimetableSubPages().then((m) => ({ default: m.TimetableWeeklyPage }))
);
const TimetableDailyPage = lazy(() =>
  loadTimetableSubPages().then((m) => ({ default: m.TimetableDailyPage }))
);
const TimetableGroupPage = lazy(() =>
  loadTimetableSubPages().then((m) => ({ default: m.TimetableGroupPage }))
);
const TimetableTeacherPage = lazy(() =>
  loadTimetableSubPages().then((m) => ({ default: m.TimetableTeacherPage }))
);
const TimetableRoomPage = lazy(() =>
  loadTimetableSubPages().then((m) => ({ default: m.TimetableRoomPage }))
);
const SavedTimetablesPage = lazy(() =>
  loadSavedTimetables().then((m) => ({ default: m.SavedTimetablesPage }))
);
const TeachersPage = lazy(() =>
  loadTeachers().then((m) => ({ default: m.TeachersPage }))
);
const TeacherDetailPage = lazy(() =>
  loadTeacherDetail().then((m) => ({ default: m.TeacherDetailPage }))
);
const GroupsPage = lazy(() =>
  loadGroups().then((m) => ({ default: m.GroupsPage }))
);
const SubjectsPage = lazy(() =>
  loadSubjects().then((m) => ({ default: m.SubjectsPage }))
);
const RoomsPage = lazy(() =>
  loadRooms().then((m) => ({ default: m.RoomsPage }))
);
const LessonsPage = lazy(() =>
  loadLessons().then((m) => ({ default: m.LessonsPage }))
);
const SpecialLessonsPage = lazy(() =>
  loadSpecialLessons().then((m) => ({ default: m.SpecialLessonsPage }))
);
const WorkloadPage = lazy(() =>
  loadLessonSubPages().then((m) => ({ default: m.WorkloadPage }))
);
const TeacherConstraintsPage = lazy(() =>
  loadConstraintSubPages().then((m) => ({ default: m.TeacherConstraintsPage }))
);
const GroupSetupPage = lazy(() =>
  loadGroupSetup().then((m) => ({ default: m.GroupSetupPage }))
);
const GroupConstraintsPage = lazy(() =>
  loadConstraintSubPages().then((m) => ({ default: m.GroupConstraintsPage }))
);
const RoomConstraintsPage = lazy(() =>
  loadConstraintSubPages().then((m) => ({ default: m.RoomConstraintsPage }))
);
const SubjectConstraintsPage = lazy(() =>
  loadConstraintSubPages().then((m) => ({ default: m.SubjectConstraintsPage }))
);
const AutoConstraintsPage = lazy(() =>
  loadConstraintSubPages().then((m) => ({ default: m.AutoConstraintsPage }))
);
const ConflictsPage = lazy(() =>
  loadConflicts().then((m) => ({ default: m.ConflictsPage }))
);
const ReportsPage = lazy(() =>
  loadReports().then((m) => ({ default: m.ReportsPage }))
);
const ImportPage = lazy(() =>
  loadImport().then((m) => ({ default: m.ImportPage }))
);
const BackupPage = lazy(() =>
  loadBackup().then((m) => ({ default: m.BackupPage }))
);
const SettingsPage = lazy(() =>
  loadSettings().then((m) => ({ default: m.SettingsPage }))
);
const WizardPage = lazy(() =>
  loadWizard().then((m) => ({ default: m.WizardPage }))
);
const UpdatePage = lazy(() =>
  loadUpdate().then((m) => ({ default: m.UpdatePage }))
);
const AIAssistantPage = lazy(() =>
  loadAIAssistant().then((m) => ({ default: m.AIAssistantPage }))
);

export function AppRouter() {
  return (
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
  );
}
