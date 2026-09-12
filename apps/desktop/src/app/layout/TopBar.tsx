import { Bell, Search, Sun, Moon, Sparkles } from 'lucide-react';
import { useState } from 'react';
import { useLocation } from 'react-router-dom';
import { useThemeStore } from '../../stores/useThemeStore';

const routeTitles: Record<string, string> = {
  '/': 'Dashboard',
  '/timetable': 'Jadval',
  '/teachers': "O'qituvchilar",
  '/groups': 'Guruhlar',
  '/subjects': 'Fanlar',
  '/rooms': 'Xonalar',
  '/lessons': 'Darslar',
  '/constraints': 'Qoidalar',
  '/conflicts': 'Konfliktlar',
  '/ai': 'AI Assistent',
  '/reports': 'Hisobotlar',
  '/import': 'Import',
  '/backup': 'Backup',
  '/settings': 'Sozlamalar',
  '/wizard': 'Wizard',
};

export function TopBar() {
  const { pathname } = useLocation();
  const { theme, toggleTheme } = useThemeStore();
  const [showNotifications, setShowNotifications] = useState(false);
  const [hasNotification, setHasNotification] = useState(true);
  
  // Try to match exact route or use default
  const title = routeTitles[pathname] || 
                (pathname.startsWith('/teachers/') ? "O'qituvchi ma'lumoti" : 'Aqilli jadval');

  return (
    <header className="h-[var(--topbar-height)] border-b border-border bg-card flex items-center justify-between px-6 shrink-0">
      <div className="flex items-center gap-4">
        <h1 className="text-lg font-semibold text-foreground">{title}</h1>
      </div>
      
      <div className="flex-1 max-w-md mx-6 hidden sm:block">
        <div className="relative">
          <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
          <input
            type="text"
            placeholder="Qidirish..."
            className="w-full bg-muted/50 border border-input rounded-md pl-9 pr-4 py-1.5 text-sm focus:outline-none focus:ring-1 focus:ring-ring"
          />
        </div>
      </div>
      
      <div className="flex items-center gap-2">
        <button className="p-2 text-brand-600 bg-brand-50 hover:bg-brand-100 dark:bg-brand-900/30 dark:hover:bg-brand-900/50 rounded-full transition-colors flex items-center gap-1.5 px-3">
          <Sparkles className="w-4 h-4" />
          <span className="text-sm font-medium">AI Yordam</span>
        </button>
        
        <button
          onClick={toggleTheme}
          className="p-2 text-muted-foreground hover:bg-muted rounded-full transition-colors"
          title="Toggle theme"
        >
          {theme === 'dark' ? <Sun className="w-5 h-5" /> : <Moon className="w-5 h-5" />}
        </button>
        
        <div className="relative">
          <button 
            onClick={() => {
              setShowNotifications(!showNotifications);
              setHasNotification(false);
            }}
            className="p-2 text-muted-foreground hover:bg-muted rounded-full transition-colors relative"
          >
            <Bell className="w-5 h-5" />
            {hasNotification && (
              <span className="absolute top-1.5 right-1.5 w-2 h-2 bg-red-500 rounded-full animate-pulse"></span>
            )}
          </button>
          
          {showNotifications && (
            <div className="absolute right-0 mt-2 w-72 bg-card border rounded-xl shadow-lg overflow-hidden z-50 animate-in slide-in-from-top-2 opacity-100">
              <div className="p-4 border-b bg-muted/30">
                <h3 className="font-semibold text-sm">Xabarnomalar</h3>
              </div>
              <div className="p-6 text-center text-muted-foreground flex flex-col items-center gap-2">
                <Bell className="w-8 h-8 text-muted-foreground/30" />
                <p className="text-sm">Hozircha yangi xabarnomalar yo'q</p>
              </div>
            </div>
          )}
        </div>
      </div>
    </header>
  );
}
