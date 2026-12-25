import { useMemo } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { useDataStore } from '../../stores/useDataStore';
import { BarChart3, Users, BookOpen, DoorOpen, Clock, TrendingUp, TrendingDown, LayoutDashboard } from 'lucide-react';
import { useTerminology } from '../../hooks/useTerminology';
import { getMaxWeekSlots, getNormalizedPairSlots } from '../../lib/scheduleConfig';

export function ReportsPage() {
  const { teachers, groupsCount, subjectsCount, rooms, lessons, timetable, pairSlots, closedDays } = useDataStore(
    useShallow((s) => ({
      teachers: s.teachers,
      groupsCount: s.groups.length,
      subjectsCount: s.subjects.length,
      rooms: s.rooms,
      lessons: s.lessons,
      timetable: s.timetable,
      pairSlots: s.pairSlots,
      closedDays: s.closedDays,
    }))
  );
  const { t } = useTerminology();
  const maxWeekSlots = useMemo(
    () => getMaxWeekSlots(closedDays, getNormalizedPairSlots(pairSlots).length),
    [closedDays, pairSlots]
  );

  const totalHours = useMemo(() => lessons.reduce((sum, l) => sum + l.weeklyHours, 0), [lessons]);

  // O(L + T log T) teacher workload aggregation instead of O(T * L)
  const teacherLoad = useMemo(() => {
    const hoursByTeacher = new Map<string, number>();
    for (const l of lessons) {
      for (const tid of l.teacherIds) {
        hoursByTeacher.set(tid, (hoursByTeacher.get(tid) || 0) + l.weeklyHours);
      }
    }
    return teachers
      .map((x) => {
        const hours = hoursByTeacher.get(x.id) || 0;
        return {
          id: x.id,
          name: x.name,
          hours,
          max: x.maxHoursPerWeek,
          percent: x.maxHoursPerWeek > 0 ? Math.round((hours / x.maxHoursPerWeek) * 100) : 0,
        };
      })
      .sort((a, b) => b.percent - a.percent);
  }, [teachers, lessons]);

  // O(E + R log R) room usage aggregation instead of O(R * E)
  const roomUsage = useMemo(() => {
    const countByRoom = new Map<string, number>();
    for (const e of timetable) {
      countByRoom.set(e.roomId, (countByRoom.get(e.roomId) || 0) + 1);
    }
    const maxSlots = Math.max(1, maxWeekSlots);
    return rooms
      .map((r) => {
        const count = countByRoom.get(r.id) || 0;
        return { id: r.id, name: r.name, count, max: maxSlots, percent: Math.round((count / maxSlots) * 100) };
      })
      .sort((a, b) => b.percent - a.percent);
  }, [rooms, timetable, maxWeekSlots]);

  const noData = teachers.length === 0 && groupsCount === 0;

  return (
    <div className="h-full flex flex-col gap-6 animate-in fade-in duration-500 max-w-7xl mx-auto w-full">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-3xl font-bold flex items-center gap-3">
            <LayoutDashboard className="w-8 h-8 text-brand-600" /> Analitika va Hisobotlar
          </h2>
          <p className="text-muted-foreground mt-1">
            Muassasaning umumiy statistikasi, ustozlar yuklamasi va xonalar bandligi tahlili
          </p>
        </div>
      </div>

      {noData ? (
        <div className="flex-1 bg-card border border-slate-200 dark:border-slate-800 rounded-2xl p-12 flex flex-col items-center justify-center text-center gap-6">
          <div className="w-24 h-24 bg-slate-100 dark:bg-slate-800 rounded-full flex items-center justify-center">
            <BarChart3 className="w-12 h-12 text-slate-400" />
          </div>
          <div>
            <h3 className="font-bold text-2xl mb-2">Ma'lumotlar yetarli emas</h3>
            <p className="text-muted-foreground max-w-md mx-auto">
              Hisobotlar va tahlillarni ko'rish uchun avval o'qituvchilar, guruhlar va darslarni tizimga kiriting.
            </p>
          </div>
        </div>
      ) : (
        <div className="flex-1 overflow-auto space-y-8 pr-2 custom-scrollbar pb-10">
          
          {/* Summary Widgets */}
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4 md:gap-6">
            <div className="bg-card border border-slate-200 dark:border-slate-800 rounded-2xl p-5 flex flex-col hover:border-blue-300 dark:hover:border-blue-900/50 transition-colors">
              <div className="flex items-center gap-4">
                <div className="p-3 bg-blue-100 dark:bg-blue-900/40 rounded-xl">
                  <Users className="w-7 h-7 text-blue-600" />
                </div>
                <div>
                  <div className="text-3xl font-black text-slate-800 dark:text-white tabular-nums">{teachers.length}</div>
                  <div className="text-xs font-semibold text-slate-500 uppercase tracking-wider">{t('teachers')}</div>
                </div>
              </div>
            </div>
            
            <div className="bg-card border border-slate-200 dark:border-slate-800 rounded-2xl p-5 flex flex-col hover:border-orange-300 dark:hover:border-orange-900/50 transition-colors">
              <div className="flex items-center gap-4">
                <div className="p-3 bg-orange-100 dark:bg-orange-900/40 rounded-xl">
                  <BookOpen className="w-7 h-7 text-orange-600" />
                </div>
                <div>
                  <div className="text-3xl font-black text-slate-800 dark:text-white tabular-nums">{subjectsCount}</div>
                  <div className="text-xs font-semibold text-slate-500 uppercase tracking-wider">{t('subjects')}</div>
                </div>
              </div>
            </div>
            
            <div className="bg-card border border-slate-200 dark:border-slate-800 rounded-2xl p-5 flex flex-col hover:border-purple-300 dark:hover:border-purple-900/50 transition-colors">
              <div className="flex items-center gap-4">
                <div className="p-3 bg-purple-100 dark:bg-purple-900/40 rounded-xl">
                  <DoorOpen className="w-7 h-7 text-purple-600" />
                </div>
                <div>
                  <div className="text-3xl font-black text-slate-800 dark:text-white tabular-nums">{rooms.length}</div>
                  <div className="text-xs font-semibold text-slate-500 uppercase tracking-wider">Xonalar</div>
                </div>
              </div>
            </div>
            
            <div className="bg-card border border-slate-200 dark:border-slate-800 rounded-2xl p-5 flex flex-col hover:border-green-300 dark:hover:border-green-900/50 transition-colors">
              <div className="flex items-center gap-4">
                <div className="p-3 bg-green-100 dark:bg-green-900/40 rounded-xl">
                  <Clock className="w-7 h-7 text-green-600" />
                </div>
                <div>
                  <div className="text-3xl font-black text-slate-800 dark:text-white tabular-nums">{totalHours}</div>
                  <div className="text-xs font-semibold text-slate-500 uppercase tracking-wider">Jami para</div>
                </div>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
            
            {/* Teacher workload */}
            {teacherLoad.length > 0 && (
              <div className="bg-card border border-slate-200 dark:border-slate-800 rounded-3xl p-8 shadow-sm flex flex-col relative overflow-hidden h-[500px]">
                <div className="flex items-center justify-between mb-8 z-10 relative border-b border-slate-100 dark:border-slate-800 pb-4">
                  <h3 className="text-xl font-bold flex items-center gap-2">
                    <BarChart3 className="w-5 h-5 text-brand-600" /> O'qituvchilar yuklamasi
                  </h3>
                  <div className="px-3 py-1 rounded-full bg-slate-100 dark:bg-slate-800 text-xs font-semibold text-slate-600 dark:text-slate-300">
                    Haftalik paralar
                  </div>
                </div>
                
                <div className="space-y-6 overflow-y-auto pr-2 custom-scrollbar flex-1 relative z-10">
                  {teacherLoad.map((t) => (
                    <div key={t.id} className="flex flex-col gap-2">
                      <div className="flex items-center justify-between">
                        <span className="font-semibold text-slate-800 dark:text-slate-200">{t.name}</span>
                        <div className="flex items-center gap-2 text-sm">
                          <span className="font-bold">{t.hours}</span> / <span className="text-muted-foreground">{t.max} para</span>
                        </div>
                      </div>
                      <div className="flex items-center gap-3">
                        <div className="flex-1 h-3 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden shadow-inner relative">
                          <div
                            className={`absolute left-0 top-0 h-full rounded-full transition-all duration-1000 ${
                              t.percent > 100 ? 'bg-gradient-to-r from-red-500 to-rose-600' : 
                              t.percent > 80 ? 'bg-gradient-to-r from-amber-400 to-orange-500' : 
                              'bg-gradient-to-r from-brand-400 to-indigo-500'
                            }`}
                            style={{ width: `${Math.min(100, t.percent)}%` }}
                          />
                        </div>
                        <span className={`text-xs font-bold w-12 text-right ${t.percent > 100 ? 'text-red-600 dark:text-rose-300' : t.percent > 80 ? 'text-amber-600 dark:text-amber-300' : 'text-slate-500 dark:text-slate-300'}`}>
                          {t.percent}%
                        </span>
                        {t.percent > 100 ? <TrendingUp className="w-4 h-4 text-red-500 shrink-0" /> : <TrendingDown className="w-4 h-4 text-green-500 shrink-0 opacity-0" />}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Room usage */}
            {roomUsage.length > 0 && timetable.length > 0 && (
              <div className="bg-card border border-slate-200 dark:border-slate-800 rounded-3xl p-8 shadow-sm flex flex-col relative overflow-hidden h-[500px]">
                <div className="flex items-center justify-between mb-8 z-10 relative border-b border-slate-100 dark:border-slate-800 pb-4">
                  <h3 className="text-xl font-bold flex items-center gap-2">
                    <DoorOpen className="w-5 h-5 text-purple-600" /> Xonalar bandligi
                  </h3>
                  <div className="px-3 py-1 rounded-full bg-slate-100 dark:bg-slate-800 text-xs font-semibold text-slate-600 dark:text-slate-300">
                    Foydalanish darajasi
                  </div>
                </div>
                
                <div className="space-y-6 overflow-y-auto pr-2 custom-scrollbar flex-1 relative z-10">
                  {roomUsage.map((r) => (
                    <div key={r.id} className="flex flex-col gap-2">
                      <div className="flex items-center justify-between">
                        <span className="font-semibold text-slate-800 dark:text-slate-200">{r.name}</span>
                        <div className="flex items-center gap-2 text-sm">
                          <span className="font-bold">{r.count}</span> / <span className="text-muted-foreground">{r.max} para</span>
                        </div>
                      </div>
                      <div className="flex items-center gap-3">
                        <div className="flex-1 h-3 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden shadow-inner relative">
                          <div 
                            className="absolute left-0 top-0 h-full bg-gradient-to-r from-purple-400 to-fuchsia-500 rounded-full transition-all duration-1000" 
                            style={{ width: `${Math.min(100, r.percent)}%` }} 
                          />
                        </div>
                        <span className="text-xs font-bold w-12 text-right text-slate-500">
                          {r.percent}%
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
            
          </div>
        </div>
      )}
    </div>
  );
}
