import { memo, useCallback, useEffect, useMemo, useState } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import { useShallow } from 'zustand/react/shallow';
import { useAppStore } from '../../stores/useAppStore';
import { useDataStore } from '../../stores/useDataStore';
import { useUpdateStore } from '../../stores/useUpdateStore';
import {
  LayoutDashboard,
  Calendar,
  CalendarDays,
  Users,
  GraduationCap,
  BookOpen,
  BookOpenCheck,
  ShieldCheck,
  ShieldAlert,
  BarChart3,
  Upload,
  Database,
  Settings,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  Sparkles,
  CalendarClock,
  UserSquare2,
  ListTodo,
  Star,
  Briefcase,
  UserCog,
  Network,
  Wand2,
  Archive,
  DownloadCloud,
  Edit3,
  CircleDot,
} from 'lucide-react';
import { cn } from '../../lib/utils';
import { useTerminology } from '../../hooks/useTerminology';
import { preloadRoute } from '../router';
// @ts-ignore
import Logo from '../../assets/logo.jpg';

interface SubItem {
  to: string;
  label: string;
  icon: React.ElementType;
  badge?: number;
}

interface NavItem {
  id?: string;
  to?: string;
  label: string;
  icon?: React.ElementType;
  subItems?: SubItem[];
  isGroup?: boolean;
  badge?: number;
  isAlertBadge?: boolean;
  alertSubtitle?: string;
  isAccent?: boolean;
}

const MENU_PREFIXES: Record<string, string> = {
  lessons: '/lessons',
  constraints: '/constraints',
  timetable: '/timetable',
};

function getInitialOpenMenus(pathname: string): Record<string, boolean> {
  return {
    lessons: pathname.startsWith('/lessons'),
    constraints: pathname.startsWith('/constraints'),
    timetable: pathname.startsWith('/timetable'),
  };
}

export const Sidebar = memo(function Sidebar() {
  const { sidebarCollapsed, toggleSidebar } = useAppStore(
    useShallow((s) => ({
      sidebarCollapsed: s.sidebarCollapsed,
      toggleSidebar: s.toggleSidebar,
    }))
  );

  // Primitive selectors: Sidebar only re-renders when a count actually changes
  const counts = useDataStore(
    useShallow((s) => ({
      subjects: s.subjects.length,
      groups: s.groups.length,
      teachers: s.teachers.length,
      lessons: s.lessons.length,
      timetable: s.timetable.length,
    }))
  );
  const availableVersion = useUpdateStore((s) =>
    s.status === 'available' ? (s.updateInfo?.version || '') : null
  );
  const hasUpdate = availableVersion !== null;

  const location = useLocation();
  const { t } = useTerminology();

  const [openMenus, setOpenMenus] = useState<Record<string, boolean>>(() =>
    getInitialOpenMenus(location.pathname)
  );

  // Auto-open parent group when navigating to a nested route
  useEffect(() => {
    const { pathname } = location;
    setOpenMenus((prev) => {
      const next = { ...prev };
      let changed = false;
      for (const [key, prefix] of Object.entries(MENU_PREFIXES)) {
        if (pathname.startsWith(prefix) && !prev[key]) {
          next[key] = true;
          changed = true;
        }
      }
      return changed ? next : prev;
    });
  }, [location.pathname]);

  const toggleMenu = useCallback(
    (id: string) => {
      if (sidebarCollapsed) {
        toggleSidebar();
        setOpenMenus((prev) => (prev[id] ? prev : { ...prev, [id]: true }));
        return;
      }
      setOpenMenus((prev) => ({ ...prev, [id]: !prev[id] }));
    },
    [sidebarCollapsed, toggleSidebar]
  );

  const navItems: NavItem[] = useMemo(
    () => [
      { label: 'Boshqaruv paneli', isGroup: true },
      { to: '/', label: 'Dashboard', icon: LayoutDashboard },

      { label: "Ma'lumotlar", isGroup: true },
      { to: '/subjects', label: t('subjects'), icon: BookOpen, badge: counts.subjects },
      { to: '/groups', label: t('groups'), icon: GraduationCap, badge: counts.groups },
      { to: '/teachers', label: t('teachers'), icon: Users, badge: counts.teachers },
      {
        id: 'lessons',
        label: 'Darslar',
        icon: BookOpenCheck,
        badge: counts.lessons,
        subItems: [
          { to: '/lessons', label: 'Barcha darslar', icon: ListTodo, badge: counts.lessons },
          { to: '/lessons/special', label: 'Maxsus darslar', icon: Star },
          { to: '/lessons/workload', label: 'Dars yuklamasi', icon: Briefcase },
        ],
      },

      { label: 'Munosabatlar', isGroup: true },
      {
        id: 'constraints',
        label: 'Qoidalar',
        icon: ShieldCheck,
        subItems: [
          { to: '/constraints/teacher', label: t('teacher'), icon: UserCog },
          { to: '/constraints/group', label: t('group'), icon: Users },
          { to: '/constraints/subject', label: "Fan bog'liqliklari", icon: Network },
          { to: '/constraints/auto', label: 'Avtomatik qoidalar', icon: Wand2 },
        ],
      },

      { label: 'Jadval', isGroup: true },
      {
        id: 'timetable',
        label: 'Dars jadvali',
        icon: Calendar,
        subItems: [
          { to: '/timetable/weekly', label: 'Haftalik umumiy', icon: CalendarDays },
          { to: '/timetable/editor', label: 'Asosiy jadval', icon: Edit3 },
          { to: '/timetable/generate', label: 'Avtomatik (AI)', icon: Sparkles },
          { to: '/timetable/saved', label: 'Saqlangan jadvallar', icon: Archive },
          { to: '/timetable/daily', label: "Kunlik ko'rinish", icon: CalendarClock },
          { to: '/timetable/group', label: `${t('group')} bo'yicha`, icon: GraduationCap },
          { to: '/timetable/teacher', label: `${t('teacher')} bo'yicha`, icon: UserSquare2 },
        ],
      },
      { to: '/conflicts', label: 'Tekshiruv (Audit)', icon: ShieldAlert },
      { to: '/reports', label: 'Hisobotlar', icon: BarChart3 },
      { to: '/ai', label: 'AI Assistent', icon: Sparkles, isAccent: true },

      { label: 'Tizim', isGroup: true },
      { to: '/import', label: 'Import', icon: Upload },
      { to: '/backup', label: 'Backup', icon: Database },
      {
        to: '/update',
        label: 'Yangilanish',
        icon: DownloadCloud,
        badge: hasUpdate ? 1 : undefined,
        isAlertBadge: hasUpdate,
        alertSubtitle: hasUpdate
          ? `Yangilanish keldi${availableVersion ? ` · v${availableVersion}` : ''}!`
          : undefined,
      },
      { to: '/settings', label: 'Sozlamalar', icon: Settings },
    ],
    [t, counts, hasUpdate, availableVersion]
  );

  return (
    <aside
      aria-label="Asosiy menyu"
      className={cn(
        'flex flex-col h-full glass-chrome border-r shrink-0 relative z-20',
        sidebarCollapsed ? 'w-[60px]' : 'w-[var(--sidebar-width)]'
      )}
    >
      {/* Brand Header */}
      <div
        className={cn(
          'flex items-center border-b border-border/60 h-[var(--topbar-height)] shrink-0',
          sidebarCollapsed ? 'justify-center px-2' : 'gap-2.5 px-3.5'
        )}
      >
        <img
          src={Logo}
          alt="Aqlli Jadval"
          width={32}
          height={32}
          decoding="async"
          className="w-8 h-8 rounded-lg object-cover shrink-0 shadow-sm"
        />
        {!sidebarCollapsed && (
          <span className="font-bold text-[15px] whitespace-nowrap text-foreground tracking-tight truncate">
            Aqlli Jadval
          </span>
        )}
      </div>

      {/* Scrollable Navigation (compact spacing so all items fit on standard laptop screens) */}
      <nav
        className="flex-1 overflow-y-auto py-2 px-2 flex flex-col gap-0.5 no-select custom-scrollbar"
        style={{ contain: 'layout paint style' }}
      >
        {navItems.map((item, idx) => {
          if (item.isGroup) {
            return (
              <div
                key={item.label}
                className={cn(
                  'px-2.5 text-[10px] font-bold uppercase tracking-wider text-slate-600/80 dark:text-slate-300/80',
                  idx === 0 ? 'mt-1 mb-0.5' : 'mt-2.5 mb-0.5',
                  sidebarCollapsed && 'text-center px-0'
                )}
              >
                {sidebarCollapsed ? '•••' : item.label}
              </div>
            );
          }

          if (item.subItems && item.id) {
            const isOpen = !!openMenus[item.id];
            const prefix = MENU_PREFIXES[item.id];
            const hasActiveChild = prefix ? location.pathname.startsWith(prefix) : false;
            const Icon = item.icon;

            return (
              <div key={item.id}>
                <button
                  type="button"
                  onClick={() => toggleMenu(item.id!)}
                  onPointerEnter={() => item.subItems?.forEach((sub) => preloadRoute(sub.to))}
                  aria-expanded={!sidebarCollapsed && isOpen}
                  title={sidebarCollapsed ? item.label : undefined}
                  className={cn(
                    'flex items-center w-full gap-2.5 px-2.5 py-1.5 rounded-lg transition-[background-color,color] duration-75 group relative',
                    sidebarCollapsed && 'justify-center px-0',
                    hasActiveChild
                      ? 'text-brand-700 dark:text-brand-200 bg-brand-500/15 dark:bg-brand-400/20 font-semibold border border-brand-400/30'
                      : isOpen && !sidebarCollapsed
                        ? 'text-slate-900 dark:text-slate-100 bg-white/40 dark:bg-white/10 font-medium'
                        : 'text-slate-700 dark:text-slate-200 hover:bg-white/45 dark:hover:bg-white/10 hover:text-slate-950 dark:hover:text-white'
                  )}
                >
                  {hasActiveChild && sidebarCollapsed && (
                    <span className="absolute left-0 top-1.5 bottom-1.5 w-1 bg-brand-600 rounded-r-full" />
                  )}
                  {Icon && (
                    <Icon
                      className={cn(
                        'w-[18px] h-[18px] shrink-0',
                        hasActiveChild
                          ? 'text-brand-600 dark:text-brand-400'
                          : 'text-slate-400 group-hover:text-slate-600 dark:group-hover:text-slate-300'
                      )}
                      strokeWidth={hasActiveChild ? 2.25 : 1.9}
                    />
                  )}
                  {!sidebarCollapsed && (
                    <>
                      <span className="truncate flex-1 text-left text-[13.5px]">{item.label}</span>
                      {typeof item.badge === 'number' && item.badge > 0 && (
                        <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 tabular-nums">
                          {item.badge}
                        </span>
                      )}
                      <ChevronDown
                        className={cn(
                          'w-3.5 h-3.5 text-slate-400 shrink-0 transition-transform duration-100',
                          isOpen && 'rotate-180 text-brand-600 dark:text-brand-400'
                        )}
                      />
                    </>
                  )}
                </button>

                {/* Conditional render avoids grid-row layout animations on old PCs */}
                {!sidebarCollapsed && isOpen && (
                  <div className="mt-0.5 ml-[19px] pl-3 border-l border-slate-200 dark:border-slate-700/80 space-y-0.5">
                    {item.subItems.map((sub) => {
                      const SubIcon = sub.icon || CircleDot;
                      return (
                        <NavLink
                          key={sub.to}
                          to={sub.to}
                          end
                          onPointerEnter={() => preloadRoute(sub.to)}
                          onFocus={() => preloadRoute(sub.to)}
                          className={({ isActive }) =>
                            cn(
                              'flex items-center gap-2 px-2 py-1.5 rounded-md text-[12.5px] transition-[background-color,color] duration-75 group/sub',
                              isActive
                                ? 'bg-brand-500/15 dark:bg-brand-400/20 text-brand-700 dark:text-brand-200 font-semibold'
                                : 'text-slate-700 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white hover:bg-white/40 dark:hover:bg-white/10'
                            )
                          }
                        >
                          {({ isActive }) => (
                            <>
                              <SubIcon
                                className={cn(
                                  'w-3.5 h-3.5 shrink-0',
                                  isActive
                                    ? 'text-brand-600 dark:text-brand-400'
                                    : 'text-slate-400 group-hover/sub:text-slate-600 dark:group-hover/sub:text-slate-300'
                                )}
                                strokeWidth={isActive ? 2.25 : 1.9}
                              />
                              <span className="truncate flex-1">{sub.label}</span>
                              {typeof sub.badge === 'number' && sub.badge > 0 && (
                                <span className="text-[10px] font-medium text-slate-400 tabular-nums">
                                  {sub.badge}
                                </span>
                              )}
                            </>
                          )}
                        </NavLink>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          }

          const Icon = item.icon;
          return (
            <NavLink
              key={item.to}
              to={item.to!}
              end
              onPointerEnter={() => preloadRoute(item.to)}
              onFocus={() => preloadRoute(item.to)}
              title={
                item.alertSubtitle
                  ? `${item.label} — ${item.alertSubtitle}`
                  : sidebarCollapsed
                    ? item.label
                    : undefined
              }
              className={({ isActive }) =>
                cn(
                  'flex items-center w-full gap-2.5 px-2.5 py-1.5 rounded-lg transition-[background-color,color] duration-75 group relative',
                  sidebarCollapsed && 'justify-center px-0',
                  item.isAlertBadge
                    ? 'bg-red-50 dark:bg-red-950/45 border border-red-400/80 text-red-700 dark:text-red-300 font-semibold animate-update-blink'
                    : isActive
                      ? 'text-brand-700 dark:text-brand-200 font-semibold bg-brand-500/15 dark:bg-brand-400/20 border border-brand-400/30'
                      : item.isAccent
                        ? 'text-indigo-700 dark:text-indigo-300 hover:bg-indigo-500/15 dark:hover:bg-indigo-400/15 font-medium'
                        : 'text-slate-700 dark:text-slate-200 hover:bg-white/45 dark:hover:bg-white/10 hover:text-slate-950 dark:hover:text-white font-medium'
                )
              }
            >
              {({ isActive }) => (
                <>
                  {isActive && !item.isAlertBadge && (
                    <span className="absolute left-0 top-1.5 bottom-1.5 w-1 bg-brand-600 dark:bg-brand-400 rounded-r-full" />
                  )}
                  {Icon && (
                    <span className="relative shrink-0">
                      <Icon
                        className={cn(
                          'w-[18px] h-[18px] shrink-0',
                          item.isAlertBadge
                            ? 'text-red-600 dark:text-red-400 animate-pulse'
                            : isActive
                              ? 'text-brand-600 dark:text-brand-400'
                              : item.isAccent
                                ? 'text-indigo-500 dark:text-indigo-400'
                                : 'text-slate-400 group-hover:text-slate-600 dark:group-hover:text-slate-300'
                        )}
                        strokeWidth={isActive || item.isAlertBadge ? 2.25 : 1.9}
                      />
                      {sidebarCollapsed && item.isAlertBadge && typeof item.badge === 'number' && item.badge > 0 && (
                        <span className="absolute -top-1.5 -right-2 min-w-[16px] h-4 px-1 flex items-center justify-center rounded-full bg-red-500 text-white text-[9px] font-bold leading-none shadow-sm tabular-nums">
                          <span className="absolute inset-0 rounded-full bg-red-400 animate-ping opacity-75" />
                          <span className="relative">{item.badge}</span>
                        </span>
                      )}
                    </span>
                  )}
                  {!sidebarCollapsed && (
                    <>
                      <span className="flex-1 min-w-0 text-left flex flex-col leading-tight">
                        <span className="truncate text-[13.5px]">{item.label}</span>
                        {item.alertSubtitle && (
                          <span className="truncate text-[10px] font-bold text-red-600 dark:text-red-400 mt-0.5">
                            {item.alertSubtitle}
                          </span>
                        )}
                      </span>
                      {typeof item.badge === 'number' && item.badge > 0 && (
                        <span
                          className={cn(
                            'relative text-[10px] font-semibold px-1.5 py-0.5 rounded-md tabular-nums shrink-0',
                            item.isAlertBadge
                              ? 'min-w-[20px] h-[20px] flex items-center justify-center rounded-full bg-red-600 text-white font-bold px-1 shadow-sm'
                              : isActive
                                ? 'bg-brand-100 dark:bg-brand-800/50 text-brand-700 dark:text-brand-200'
                                : 'bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400'
                          )}
                        >
                          {item.isAlertBadge && (
                            <span className="absolute inset-0 rounded-full bg-red-400 animate-ping opacity-75" />
                          )}
                          <span className="relative">{item.badge}</span>
                        </span>
                      )}
                    </>
                  )}
                </>
              )}
            </NavLink>
          );
        })}
      </nav>

      {/* Developer credit & collapse button */}
      <div className="p-2 border-t border-border/60 shrink-0 space-y-1.5">
        {!sidebarCollapsed ? (
          <div className="px-2 py-1 rounded-lg bg-white/30 dark:bg-white/5 border border-border/40 text-center">
            <p className="text-[9.5px] font-medium uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Dasturchi
            </p>
            <p className="text-[11px] font-bold text-slate-700 dark:text-slate-200 truncate">
              Bekmurodov Nodirbek
            </p>
          </div>
        ) : (
          <div
            title="Dasturchi: Bekmurodov Nodirbek"
            className="text-center text-[9px] font-bold text-slate-500 dark:text-slate-400 select-none"
          >
            BN
          </div>
        )}
        <button
          type="button"
          onClick={toggleSidebar}
          aria-label={sidebarCollapsed ? 'Menyuni kengaytirish' : "Menyuni yig'ish"}
          title={sidebarCollapsed ? 'Kengaytirish' : "Yig'ish"}
          className="flex items-center justify-center gap-2 w-full py-1.5 text-slate-500 hover:text-slate-800 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg transition-colors duration-150 text-xs font-medium"
        >
          {sidebarCollapsed ? (
            <ChevronRight className="w-4 h-4" />
          ) : (
            <>
              <ChevronLeft className="w-4 h-4" />
              <span>Yig&apos;ish</span>
            </>
          )}
        </button>
      </div>
    </aside>
  );
});
