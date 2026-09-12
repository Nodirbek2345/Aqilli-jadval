import { Outlet } from 'react-router-dom';
import { Sidebar } from './Sidebar';
import { TopBar } from './TopBar';
import { OnboardingModal } from '../../components/OnboardingModal';

export function MainLayout() {
  return (
    <div className="flex h-screen w-full bg-background overflow-hidden relative">
      <OnboardingModal />
      <Sidebar />
      <div className="flex flex-col flex-1 h-full min-w-0">
        <TopBar />
        <main className="flex-1 overflow-y-auto p-6 bg-slate-50 dark:bg-slate-900/50">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
