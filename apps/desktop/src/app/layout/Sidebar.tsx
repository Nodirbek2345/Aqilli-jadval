import { useState, useEffect } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import { useAppStore } from '../../stores/useAppStore';
import {
  LayoutDashboard,
  Calendar,
  Users,
  GraduationCap,
  BookOpen,
  DoorOpen,
  BookOpenCheck,
  ShieldCheck,
  AlertTriangle,
  Bot,
  BarChart3,
  Upload,
  Database,
  Settings,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  Sparkles,
  CalendarDays,
  CalendarClock,
  UserSquare2,
  MapPin,
  ListTodo,
  Star,
  Briefcase,
  UserCog,
  LayoutTemplate,
  Network,
  Wand2,
  CircleDot,
  DownloadCloud
} from 'lucide-react';
import { cn } from '../../lib/utils';
import { useTerminology } from '../../hooks/useTerminology';
// @ts-ignore
import Logo from '../../assets/logo.jpg';

interface NavItem {
  to?: string;
  label: string;
  icon?: React.ElementType;
  subItems?: { to: string; label: string; icon?: React.ElementType }[];
  isGroup?: boolean;
}

export function Sidebar() {
  const { sidebarCollapsed, toggleSidebar } = useAppStore();
  const location = useLocation();
  const { t } = useTerminology();
  const [openMenus, setOpenMenus] = useState<Record<string, boolean>>({
    'Darslar': false,
    'Jadval': false,
    'Qoidalar': false,
  });

  const toggleMenu = (label: string) => {
    if (sidebarCollapsed) toggleSidebar();
    setOpenMenus(prev => ({ ...prev, [label]: !prev[label] }));
  };

  // Keep menu open if a subitem is active
  useEffect(() => {
    if (location.pathname.startsWith('/lessons')) setOpenMenus(p => ({ ...p, 'Darslar': true }));
    if (location.pathname.startsWith('/timetable')) setOpenMenus(p => ({ ...p, 'Jadval': true }));
    if (location.pathname.startsWith('/constraints')) setOpenMenus(p => ({ ...p, 'Qoidalar': true }));
  }, [location.pathname]);

  const navItems: NavItem[] = [
    { label: 'Boshqaruv Paneli', isGroup: true },
    { to: '/', label: 'Dashboard', icon: LayoutDashboard },
    
    { label: 'Ma\'lumotlar', isGroup: true },
    { to: '/subjects', label: t('subjects'), icon: BookOpen },
    { to: '/groups', label: t('groups'), icon: GraduationCap },
    { to: '/rooms', label: 'Xonalar', icon: DoorOpen },
    { to: '/teachers', label: t('teachers'), icon: Users },
    {
      label: 'Darslar', icon: BookOpenCheck,
      subItems: [
        { to: '/lessons', label: 'Barcha darslar', icon: ListTodo },
        { to: '/lessons/special', label: 'Maxsus darslar', icon: Star },
        { to: '/lessons/workload', label: 'Dars yuklamasi', icon: Briefcase },
      ]
    },

    { label: 'Munosabatlar', isGroup: true },
    {
      label: 'Qoidalar', icon: ShieldCheck,
      subItems: [
        { to: '/constraints/teacher', label: t('teacher'), icon: UserCog },
        { to: '/constraints/group', label: t('group'), icon: Users },
        { to: '/constraints/room', label: 'Xona', icon: LayoutTemplate },
        { to: '/constraints/subject', label: 'Fan bog\'liqliklari', icon: Network },
        { to: '/constraints/auto', label: 'Avtomatik', icon: Wand2 },
      ]
    },

    { label: 'Yaratish va Test', isGroup: true },
    { to: '/conflicts', label: 'AI Audit', icon: AlertTriangle },
    { to: '/timetable/generate', label: 'AI Yaratish', icon: Sparkles },

    { label: 'Natijalar', isGroup: true },
    {
      label: 'Jadvalni ko\'rish', icon: Calendar,
      subItems: [
        { to: '/timetable/weekly', label: 'Haftalik', icon: CalendarDays },
        { to: '/timetable/daily', label: 'Kunlik', icon: CalendarClock },
        { to: '/timetable/group', label: `${t('group')} bo'yicha`, icon: GraduationCap },
        { to: '/timetable/teacher', label: `${t('teacher')} bo'yicha`, icon: UserSquare2 },
        { to: '/timetable/room', label: 'Xona bo\'yicha', icon: MapPin },
      ]
    },
    { to: '/reports', label: 'Hisobotlar', icon: BarChart3 },

    { label: 'Tizim', isGroup: true },
    { to: '/ai', label: 'AI Assistent', icon: Bot },
    { to: '/import', label: 'Import', icon: Upload },
    { to: '/backup', label: 'Backup', icon: Database },
    { to: '/update', label: 'Yangilanish', icon: DownloadCloud },
    { to: '/settings', label: 'Sozlamalar', icon: Settings },
  ];

  return (
    <aside
      className={cn(
        "flex flex-col h-full bg-sidebar dark:bg-sidebar-dark border-r border-border transition-all duration-300 shadow-sm relative z-20",
        sidebarCollapsed ? "w-16" : "w-[var(--sidebar-width)]"
      )}
    >
      <div className="flex items-center justify-between p-4 border-b border-border/50 h-[var(--topbar-height)]">
        {!sidebarCollapsed && (
          <div className="flex items-center gap-3 overflow-hidden">
            <img src={Logo} alt="Logo" className="w-9 h-9 rounded-xl object-cover shrink-0 shadow-md shadow-brand-500/20" />
            <span className="font-bold text-lg whitespace-nowrap text-foreground tracking-tight">Aqlli Jadval</span>
          </div>
        )}
        {sidebarCollapsed && (
          <img src={Logo} alt="Logo" className="w-9 h-9 rounded-xl object-cover mx-auto shrink-0 shadow-md shadow-brand-500/20" />
        )}
      </div>

      <div className="flex-1 overflow-y-auto py-6 flex flex-col gap-1.5 px-3 no-select custom-scrollbar">
        {navItems.map((item, idx) => (
          item.isGroup ? (
            <div key={item.label || idx} className={cn("px-3 mt-4 mb-2 text-xs font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500", sidebarCollapsed && "text-center text-[10px]")}>
              {sidebarCollapsed ? "•••" : item.label}
            </div>
          ) : (
          <div key={item.label || idx} className="mb-0.5">
            {item.subItems ? (
              <div className="flex flex-col gap-1">
                <button
                  onClick={() => toggleMenu(item.label)}
                  className={cn(
                    "flex items-center w-full gap-3 px-3 py-2.5 rounded-xl transition-all duration-200 group",
                    sidebarCollapsed && "justify-center px-0",
                    openMenus[item.label] && !sidebarCollapsed 
                      ? "text-brand-700 dark:text-brand-300 font-semibold bg-brand-50 dark:bg-brand-900/20" 
                      : "text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800/60 hover:text-slate-900 dark:hover:text-slate-100"
                  )}
                  title={sidebarCollapsed ? item.label : undefined}
                >
                  {item.icon && <item.icon className={cn(
                    "w-[22px] h-[22px] shrink-0 transition-colors",
                    openMenus[item.label] && !sidebarCollapsed ? "text-brand-600 dark:text-brand-400" : "text-slate-400 group-hover:text-brand-500"
                  )} strokeWidth={openMenus[item.label] && !sidebarCollapsed ? 2.5 : 2} />}
                  
                  {!sidebarCollapsed && (
                    <>
                      <span className="truncate flex-1 text-left text-[15px]">{item.label}</span>
                      <ChevronDown className={cn("w-4 h-4 transition-transform duration-300 text-slate-400", openMenus[item.label] && "rotate-180 text-brand-600")} />
                    </>
                  )}
                </button>
                
                {/* Sub items */}
                {!sidebarCollapsed && (
                  <div className={cn(
                    "grid transition-all duration-300 ease-in-out",
                    openMenus[item.label] ? "grid-rows-[1fr] opacity-100 mt-1" : "grid-rows-[0fr] opacity-0"
                  )}>
                    <div className="overflow-hidden space-y-1 relative before:absolute before:left-[21px] before:top-2 before:bottom-2 before:w-px before:bg-slate-200 dark:before:bg-slate-700">
                      {item.subItems.map(sub => {
                        const SubIcon = sub.icon || CircleDot;
                        return (
                          <NavLink
                            key={sub.to}
                            to={sub.to}
                            end
                            className={({ isActive }) => cn(
                              "flex items-center gap-3 pl-10 pr-3 py-2.5 rounded-xl text-[14px] transition-all duration-200 relative group/sub",
                              isActive
                                ? "bg-white dark:bg-slate-800 text-brand-600 dark:text-brand-400 font-semibold shadow-sm ring-1 ring-slate-200 dark:ring-slate-700"
                                : "text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800/50"
                            )}
                          >
                            {({ isActive }) => (
                              <>
                                <div className={cn(
                                  "absolute left-[19px] top-1/2 -translate-y-1/2 w-1.5 h-1.5 rounded-full transition-all duration-300",
                                  isActive ? "bg-brand-500 scale-125 shadow-[0_0_8px_rgba(59,130,246,0.5)]" : "bg-slate-300 dark:bg-slate-600 group-hover/sub:bg-brand-400"
                                )} />
                                <SubIcon className={cn(
                                  "w-4 h-4 shrink-0 transition-colors",
                                  isActive ? "text-brand-500" : "text-slate-400 group-hover/sub:text-slate-600 dark:group-hover/sub:text-slate-300"
                                )} strokeWidth={isActive ? 2.5 : 2} />
                                <span className={cn(
                                  "truncate",
                                  sub.label.includes('AI') && !isActive && "bg-gradient-to-r from-brand-600 to-indigo-600 bg-clip-text text-transparent font-medium"
                                )}>
                                  {sub.label}
                                </span>
                              </>
                            )}
                          </NavLink>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <NavLink
                to={item.to!}
                end
                className={({ isActive }) => cn(
                  "flex items-center w-full gap-3 px-3 py-2.5 rounded-xl transition-all duration-300 group relative overflow-hidden",
                  isActive
                    ? "text-brand-700 dark:text-brand-300 font-bold bg-brand-50 dark:bg-brand-900/20 shadow-sm"
                    : "text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800/60 hover:text-slate-900 dark:hover:text-slate-100 font-medium",
                  sidebarCollapsed && "justify-center px-0",
                  item.label.includes('AI') && !isActive && "hover:bg-indigo-50 dark:hover:bg-indigo-900/20"
                )}
                title={sidebarCollapsed ? item.label : undefined}
              >
                {({ isActive }) => (
                  <>
                    {isActive && (
                      <div className="absolute left-0 top-1.5 bottom-1.5 w-1.5 bg-gradient-to-b from-brand-400 to-brand-600 rounded-r-full shadow-[2px_0_8px_rgba(79,70,229,0.4)]" />
                    )}
                    {item.label.includes('AI') && !isActive && (
                      <div className="absolute inset-0 bg-gradient-to-r from-transparent via-indigo-500/5 to-transparent -translate-x-full group-hover:translate-x-full transition-transform duration-1000" />
                    )}
                    
                    {item.icon && <item.icon className={cn(
                      "w-[22px] h-[22px] shrink-0 transition-all duration-300",
                      isActive ? "text-brand-600 dark:text-brand-400 scale-110" : "text-slate-400 group-hover:text-brand-500",
                      item.label.includes('AI') && "text-indigo-500 group-hover:text-indigo-600 group-hover:animate-pulse"
                    )} strokeWidth={isActive ? 2.5 : 2} />}
                    
                    {!sidebarCollapsed && (
                      <div className="flex flex-1 items-center justify-between">
                        <span className={cn(
                          "truncate text-left text-[15px]",
                          item.label.includes('AI') && "bg-clip-text text-transparent bg-gradient-to-r from-indigo-600 to-brand-600 group-hover:from-indigo-700 group-hover:to-brand-700 font-bold"
                        )}>
                          {item.label}
                        </span>
                        
                        {item.label === 'AI Yaratish' && (
                          <span className="flex h-5 items-center justify-center rounded-full bg-gradient-to-r from-amber-400 to-orange-500 px-2 text-[9px] font-black uppercase text-white shadow-sm shadow-orange-500/30">
                            PRO
                          </span>
                        )}
                      </div>
                    )}
                  </>
                )}
              </NavLink>
            )}
          </div>
          )
        ))}
      </div>

      <div className="p-4 border-t border-border/50 mt-auto bg-slate-50/50 dark:bg-slate-900/20">
        <button
          onClick={toggleSidebar}
          className="flex items-center justify-center w-full p-2.5 text-slate-400 hover:text-slate-700 hover:bg-white dark:hover:bg-slate-800 rounded-xl transition-all shadow-sm ring-1 ring-inset ring-slate-200/50 dark:ring-slate-700/50"
          title={sidebarCollapsed ? "Kengaytirish" : "Yig'ish"}
        >
          {sidebarCollapsed ? <ChevronRight className="w-5 h-5" /> : <ChevronLeft className="w-5 h-5" />}
        </button>
      </div>
    </aside>
  );
}

