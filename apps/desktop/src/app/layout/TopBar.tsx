import { memo, useEffect, useMemo, useRef, useState } from 'react';
import { Bell, DownloadCloud, Search, Sun, Moon, Gem, Sparkles, ArrowRight, X } from 'lucide-react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useShallow } from 'zustand/react/shallow';
import { useThemeStore } from '../../stores/useThemeStore';
import { useDataStore } from '../../stores/useDataStore';
import { useUpdateStore } from '../../stores/useUpdateStore';

const routeTitles: Record<string, string> = {
  '/': 'Dashboard',
  '/timetable': 'Dars jadvali',
  '/timetable/weekly': 'Haftalik umumiy jadval',
  '/timetable/editor': 'Asosiy jadval muharriri',
  '/timetable/generate': 'Avtomatik jadval (AI)',
  '/timetable/daily': "Kunlik ko'rinish",
  '/timetable/group': "Guruh bo'yicha jadval",
  '/timetable/teacher': "O'qituvchi bo'yicha jadval",
  '/timetable/room': "Xona bo'yicha jadval",
  '/teachers': "O'qituvchilar",
  '/groups': 'Guruhlar',
  '/subjects': 'Fanlar / Modullar',
  '/rooms': 'Xonalar',
  '/lessons': 'Barcha darslar',
  '/lessons/special': 'Maxsus darslar',
  '/lessons/workload': 'Dars yuklamasi',
  '/constraints': 'Qoidalar',
  '/constraints/teacher': "O'qituvchi qoidalari",
  '/constraints/group': 'Guruh qoidalari',
  '/constraints/room': 'Xona qoidalari',
  '/constraints/subject': "Fan bog'liqliklari",
  '/constraints/auto': 'Avtomatik qoidalar',
  '/conflicts': 'Tekshiruv (Audit)',
  '/ai': 'AI Assistent',
  '/reports': 'Hisobotlar',
  '/import': 'Import',
  '/backup': 'Backup',
  '/update': 'Yangilanish',
  '/settings': 'Sozlamalar',
  '/wizard': 'Boshlang‘ich sozlash',
};

interface QuickItem {
  label: string;
  sublabel: string;
  to: string;
}

const STATIC_PAGES: QuickItem[] = [
  { label: 'Dashboard', sublabel: 'Sahifa', to: '/' },
  { label: 'Modullar / Fanlar', sublabel: "Ma'lumotlar", to: '/subjects' },
  { label: 'Guruhlar / Sinflar', sublabel: "Ma'lumotlar", to: '/groups' },
  { label: 'Xonalar', sublabel: "Ma'lumotlar", to: '/rooms' },
  { label: "O'qituvchilar", sublabel: "Ma'lumotlar", to: '/teachers' },
  { label: 'Barcha darslar', sublabel: 'Darslar', to: '/lessons' },
  { label: 'Maxsus darslar', sublabel: 'Darslar', to: '/lessons/special' },
  { label: 'Dars yuklamasi', sublabel: 'Darslar', to: '/lessons/workload' },
  { label: "O'qituvchi qoidalari", sublabel: 'Qoidalar', to: '/constraints/teacher' },
  { label: 'Guruh qoidalari', sublabel: 'Qoidalar', to: '/constraints/group' },
  { label: 'Xona qoidalari', sublabel: 'Qoidalar', to: '/constraints/room' },
  { label: "Fan bog'liqliklari", sublabel: 'Qoidalar', to: '/constraints/subject' },
  { label: 'Avtomatik qoidalar', sublabel: 'Qoidalar', to: '/constraints/auto' },
  { label: 'Haftalik umumiy jadval', sublabel: 'Jadval', to: '/timetable/weekly' },
  { label: 'Asosiy jadval (Muharrir)', sublabel: 'Jadval', to: '/timetable/editor' },
  { label: 'Avtomatik yaratish (AI)', sublabel: 'Jadval', to: '/timetable/generate' },
  { label: "Kunlik ko'rinish", sublabel: 'Jadval', to: '/timetable/daily' },
  { label: "Guruh bo'yicha", sublabel: 'Jadval', to: '/timetable/group' },
  { label: "O'qituvchi bo'yicha", sublabel: 'Jadval', to: '/timetable/teacher' },
  { label: "Xona bo'yicha", sublabel: 'Jadval', to: '/timetable/room' },
  { label: 'Tekshiruv (Audit)', sublabel: 'Jadval', to: '/conflicts' },
  { label: 'Hisobotlar', sublabel: 'Tahlil', to: '/reports' },
  { label: 'AI Assistent', sublabel: 'Yordamchi', to: '/ai' },
  { label: 'Import', sublabel: 'Tizim', to: '/import' },
  { label: 'Backup', sublabel: 'Tizim', to: '/backup' },
  { label: 'Yangilanish', sublabel: 'Tizim', to: '/update' },
  { label: 'Sozlamalar', sublabel: 'Tizim', to: '/settings' },
];

export const TopBar = memo(function TopBar() {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const theme = useThemeStore((s) => s.theme);
  const toggleTheme = useThemeStore((s) => s.toggleTheme);

  const { lessonCount, timetableCount } = useDataStore(
    useShallow((s) => ({
      lessonCount: s.lessons.length,
      timetableCount: s.timetable.length,
    }))
  );
  const availableVersion = useUpdateStore((s) =>
    s.status === 'available' ? (s.updateInfo?.version || '') : null
  );

  const [query, setQuery] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);
  const [showNotifications, setShowNotifications] = useState(false);
  const searchRef = useRef<HTMLInputElement>(null);
  const searchWrapRef = useRef<HTMLDivElement>(null);
  const notifWrapRef = useRef<HTMLDivElement>(null);

  const title =
    routeTitles[pathname] ||
    (pathname.startsWith('/teachers/') ? "O'qituvchi ma'lumoti" : 'Aqlli Jadval');

  // Ctrl+K focuses search; Escape closes popovers
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        searchRef.current?.focus();
        setSearchOpen(true);
      } else if (e.key === 'Escape') {
        setSearchOpen(false);
        setShowNotifications(false);
        searchRef.current?.blur();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  // Close popovers when clicking outside
  useEffect(() => {
    if (!searchOpen && !showNotifications) return;
    const onClick = (e: MouseEvent) => {
      const target = e.target as Node;
      if (searchOpen && searchWrapRef.current && !searchWrapRef.current.contains(target)) {
        setSearchOpen(false);
      }
      if (showNotifications && notifWrapRef.current && !notifWrapRef.current.contains(target)) {
        setShowNotifications(false);
      }
    };
    document.addEventListener('mousedown', onClick);
    return () => document.removeEventListener('mousedown', onClick);
  }, [searchOpen, showNotifications]);

  // Only read entity arrays when user actually opens search with a query (zero idle overhead)
  const searchResults = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!searchOpen || !q) return [];
    const results: QuickItem[] = [];
    for (const p of STATIC_PAGES) {
      if (p.label.toLowerCase().includes(q) || p.sublabel.toLowerCase().includes(q)) {
        results.push(p);
        if (results.length >= 10) return results;
      }
    }
    const state = useDataStore.getState();
    for (const x of state.teachers) {
      if (x.name.toLowerCase().includes(q)) {
        results.push({ label: x.name, sublabel: "O'qituvchi", to: '/teachers' });
        if (results.length >= 10) return results;
      }
    }
    for (const x of state.groups) {
      if (x.name.toLowerCase().includes(q)) {
        results.push({ label: x.name, sublabel: 'Guruh', to: '/groups' });
        if (results.length >= 10) return results;
      }
    }
    for (const x of state.subjects) {
      if (x.name.toLowerCase().includes(q)) {
        results.push({ label: x.name, sublabel: 'Fan / Modul', to: '/subjects' });
        if (results.length >= 10) return results;
      }
    }
    for (const x of state.rooms) {
      if (x.name.toLowerCase().includes(q)) {
        results.push({ label: x.name, sublabel: 'Xona', to: '/rooms' });
        if (results.length >= 10) return results;
      }
    }
    return results;
  }, [query, searchOpen]);

  const statusNotifications = useMemo(() => {
    const items: { text: string; to: string; urgent?: boolean }[] = [];
    if (availableVersion !== null) {
      items.push({
        text: `Yangilanish keldi${availableVersion ? ` (v${availableVersion})` : ''}! O'rnatish uchun bosing.`,
        to: '/update',
        urgent: true,
      });
    }
    if (lessonCount === 0) {
      items.push({ text: "Darslar kiritilmagan — Import yoki Darslar bo'limidan boshlang.", to: '/import' });
    } else if (timetableCount === 0) {
      items.push({ text: `${lessonCount} ta dars tayyor — AI orqali jadval yaratishingiz mumkin.`, to: '/timetable/generate' });
    }
    return items;
  }, [availableVersion, lessonCount, timetableCount]);

  return (
    <header className="h-[var(--topbar-height)] border-b glass-chrome flex items-center justify-between px-4 sm:px-5 shrink-0 z-10">
      <div className="flex items-center gap-3 min-w-0">
        <h1 className="text-[15px] sm:text-base font-semibold text-foreground truncate">{title}</h1>
      </div>

      {/* Quick jump search */}
      <div ref={searchWrapRef} className="flex-1 max-w-sm mx-4 hidden sm:block relative">
        <div className="relative">
          <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground pointer-events-none" />
          <input
            ref={searchRef}
            type="text"
            value={query}
            onFocus={() => setSearchOpen(true)}
            onChange={(e) => {
              setQuery(e.target.value);
              if (!searchOpen) setSearchOpen(true);
            }}
            placeholder="Tezkor qidiruv... (Ctrl+K)"
            className="w-full bg-muted/60 border border-input rounded-lg pl-8 pr-8 py-1.5 text-xs focus:outline-none focus:ring-1 focus:ring-ring"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              aria-label="Qidiruvni tozalash"
              className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        {searchOpen && query.trim() !== '' && (
          <div className="absolute left-0 right-0 mt-1.5 glass-modal rounded-xl overflow-hidden z-50">
            {searchResults.length > 0 ? (
              <div className="py-1 max-h-72 overflow-y-auto">
                {searchResults.map((item, i) => (
                  <button
                    key={`${item.to}-${item.label}-${i}`}
                    type="button"
                    onClick={() => {
                      navigate(item.to);
                      setSearchOpen(false);
                      setQuery('');
                    }}
                    className="w-full flex items-center justify-between px-3 py-2 text-left text-xs hover:bg-muted transition-colors"
                  >
                    <span className="font-medium text-foreground truncate">{item.label}</span>
                    <span className="text-[10px] text-muted-foreground ml-2 shrink-0 flex items-center gap-1">
                      {item.sublabel}
                      <ArrowRight className="w-3 h-3" />
                    </span>
                  </button>
                ))}
              </div>
            ) : (
              <div className="px-3 py-4 text-center text-xs text-muted-foreground">
                Natija topilmadi
              </div>
            )}
          </div>
        )}
      </div>

      <div className="flex items-center gap-1.5 shrink-0">
        {availableVersion !== null && (
          <button
            type="button"
            onClick={() => navigate('/update')}
            className="text-red-700 dark:text-red-200 bg-red-50 hover:bg-red-100 dark:bg-red-950/60 dark:hover:bg-red-900/60 border border-red-400/80 rounded-lg transition-colors flex items-center gap-1.5 px-2.5 py-1.5 animate-update-blink"
            title={`Yangi versiya mavjud${availableVersion ? `: v${availableVersion}` : ''}`}
          >
            <DownloadCloud className="w-3.5 h-3.5 text-red-600 dark:text-red-400" />
            <span className="text-xs font-bold whitespace-nowrap">
              Yangilanish keldi{availableVersion ? ` · v${availableVersion}` : ''}!
            </span>
          </button>
        )}

        <button
          type="button"
          onClick={() => navigate('/ai')}
          className="text-brand-700 dark:text-brand-300 bg-brand-50 hover:bg-brand-100 dark:bg-brand-900/30 dark:hover:bg-brand-900/50 rounded-lg transition-colors flex items-center gap-1.5 px-2.5 py-1.5"
        >
          <Sparkles className="w-3.5 h-3.5" />
          <span className="text-xs font-semibold hidden md:inline">AI Yordam</span>
        </button>

        <button
          type="button"
          onClick={toggleTheme}
          className={`p-2 rounded-lg transition-colors ${
            theme === 'crystal'
              ? 'text-sky-800 hover:bg-white/40'
              : 'text-muted-foreground hover:bg-muted'
          }`}
          title={
            theme === 'light'
              ? "Rejim: Shaffof yorug' (keyingi: Shaffof qorong'i)"
              : theme === 'dark'
                ? "Rejim: Shaffof qorong'i (keyingi: Billur oyna)"
                : "Rejim: Billur oyna (keyingi: Shaffof yorug')"
          }
          aria-label={
            theme === 'light'
              ? "Rejim: Shaffof yorug' (keyingi: Shaffof qorong'i)"
              : theme === 'dark'
                ? "Rejim: Shaffof qorong'i (keyingi: Billur oyna)"
                : "Rejim: Billur oyna (keyingi: Shaffof yorug')"
          }
        >
          {theme === 'light' ? (
            <Sun className="w-4 h-4 text-amber-500" />
          ) : theme === 'dark' ? (
            <Moon className="w-4 h-4 text-indigo-300" />
          ) : (
            <Gem className="w-4 h-4 text-sky-700" />
          )}
        </button>

        <div ref={notifWrapRef} className="relative">
          <button
            type="button"
            onClick={() => setShowNotifications((v) => !v)}
            aria-label="Xabarnomalar"
            className="p-2 text-muted-foreground hover:bg-muted rounded-lg transition-colors relative"
          >
            <Bell className="w-4 h-4" />
            {statusNotifications.length > 0 && (
              <span
                className={`absolute top-1.5 right-1.5 w-2 h-2 rounded-full ${
                  availableVersion !== null ? 'bg-red-500 animate-ping' : 'bg-amber-500'
                }`}
              />
            )}
            {availableVersion !== null && (
              <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-red-600" />
            )}
          </button>

          {showNotifications && (
            <div className="absolute right-0 mt-1.5 w-72 glass-modal rounded-xl overflow-hidden z-50">
              <div className="px-4 py-2.5 border-b border-border/60 bg-white/15 dark:bg-white/5">
                <h3 className="font-semibold text-xs">Holat va xabarnomalar</h3>
              </div>
              {statusNotifications.length > 0 ? (
                <div className="divide-y divide-border">
                  {statusNotifications.map((n) => (
                    <button
                      key={n.to}
                      type="button"
                      onClick={() => {
                        navigate(n.to);
                        setShowNotifications(false);
                      }}
                      className="w-full px-4 py-3 text-left text-xs text-foreground hover:bg-muted transition-colors"
                    >
                      {n.text}
                    </button>
                  ))}
                </div>
              ) : (
                <div className="p-5 text-center text-muted-foreground flex flex-col items-center gap-2">
                  <Bell className="w-6 h-6 text-muted-foreground/40" />
                  <p className="text-xs">Tizim tayyor — yangi xabarnomalar yo&apos;q</p>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </header>
  );
});
