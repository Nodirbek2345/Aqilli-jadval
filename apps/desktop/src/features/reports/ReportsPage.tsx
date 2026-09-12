import { useDataStore } from '../../stores/useDataStore';
import { BarChart3, Users, BookOpen, DoorOpen, Clock, TrendingUp, TrendingDown, LayoutDashboard } from 'lucide-react';
import { useTerminology } from '../../hooks/useTerminology';

export function ReportsPage() {
  const { teachers, groups, subjects, rooms, lessons, timetable } = useDataStore();
  const { t } = useTerminology();

  const totalHours = lessons.reduce((sum, l) => sum + l.weeklyHours, 0);

  // Teacher workload
  const teacherLoad = teachers.map((t) => {
    const hours = lessons.filter((l) => l.teacherIds.includes(t.id)).reduce((sum, l) => sum + l.weeklyHours, 0);
    return { name: t.name, hours, max: t.maxHoursPerWeek, percent: t.maxHoursPerWeek > 0 ? Math.round((hours / t.maxHoursPerWeek) * 100) : 0 };
  }).sort((a, b) => b.percent - a.percent); // Sort by highest load

  // Room usage
  const roomUsage = rooms.map((r) => {
    const count = timetable.filter((e) => e.roomId === r.id).length;
    const maxSlots = 42; // 6 days * 7 slots max (assuming full week)
    return { name: r.name, count, percent: Math.round((count / maxSlots) * 100) };
  }).sort((a, b) => b.percent - a.percent);

  const noData = teachers.length === 0 && groups.length === 0;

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
        <div className="flex-1 bg-card/50 backdrop-blur-sm border rounded-3xl p-12 flex flex-col items-center justify-center text-center gap-6">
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
            <div className="bg-card border border-slate-200 dark:border-slate-800 rounded-3xl p-6 flex flex-col relative overflow-hidden group hover:shadow-lg transition-all hover:border-blue-300 dark:hover:border-blue-900/50">
              <div className="absolute -right-4 -top-4 w-24 h-24 bg-blue-500/10 rounded-full blur-2xl group-hover:bg-blue-500/20 transition-all"></div>
              <div className="flex items-center gap-4 relative z-10">
                <div className="p-3 bg-blue-100 dark:bg-blue-900/40 rounded-2xl">
                  <Users className="w-8 h-8 text-blue-600" />
                </div>
                <div>
                  <div className="text-3xl font-black text-slate-800 dark:text-white">{teachers.length}</div>
                  <div className="text-sm font-semibold text-slate-500 uppercase tracking-wider">{t('teachers')}</div>
                </div>
              </div>
            </div>
            
            <div className="bg-card border border-slate-200 dark:border-slate-800 rounded-3xl p-6 flex flex-col relative overflow-hidden group hover:shadow-lg transition-all hover:border-orange-300 dark:hover:border-orange-900/50">
              <div className="absolute -right-4 -top-4 w-24 h-24 bg-orange-500/10 rounded-full blur-2xl group-hover:bg-orange-500/20 transition-all"></div>
              <div className="flex items-center gap-4 relative z-10">
                <div className="p-3 bg-orange-100 dark:bg-orange-900/40 rounded-2xl">
                  <BookOpen className="w-8 h-8 text-orange-600" />
                </div>
                <div>
                  <div className="text-3xl font-black text-slate-800 dark:text-white">{subjects.length}</div>
                  <div className="text-sm font-semibold text-slate-500 uppercase tracking-wider">{t('subjects')}</div>
                </div>
              </div>
            </div>
            
            <div className="bg-card border border-slate-200 dark:border-slate-800 rounded-3xl p-6 flex flex-col relative overflow-hidden group hover:shadow-lg transition-all hover:border-purple-300 dark:hover:border-purple-900/50">
              <div className="absolute -right-4 -top-4 w-24 h-24 bg-purple-500/10 rounded-full blur-2xl group-hover:bg-purple-500/20 transition-all"></div>
              <div className="flex items-center gap-4 relative z-10">
                <div className="p-3 bg-purple-100 dark:bg-purple-900/40 rounded-2xl">
                  <DoorOpen className="w-8 h-8 text-purple-600" />
                </div>
                <div>
                  <div className="text-3xl font-black text-slate-800 dark:text-white">{rooms.length}</div>
                  <div className="text-sm font-semibold text-slate-500 uppercase tracking-wider">Xonalar</div>
                </div>
              </div>
            </div>
            
            <div className="bg-card border border-slate-200 dark:border-slate-800 rounded-3xl p-6 flex flex-col relative overflow-hidden group hover:shadow-lg transition-all hover:border-green-300 dark:hover:border-green-900/50">
              <div className="absolute -right-4 -top-4 w-24 h-24 bg-green-500/10 rounded-full blur-2xl group-hover:bg-green-500/20 transition-all"></div>
              <div className="flex items-center gap-4 relative z-10">
                <div className="p-3 bg-green-100 dark:bg-green-900/40 rounded-2xl">
                  <Clock className="w-8 h-8 text-green-600" />
                </div>
                <div>
                  <div className="text-3xl font-black text-slate-800 dark:text-white">{totalHours}</div>
                  <div className="text-sm font-semibold text-slate-500 uppercase tracking-wider">Jami soat</div>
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
                    Haftalik soatlar
                  </div>
                </div>
                
                <div className="space-y-6 overflow-y-auto pr-2 custom-scrollbar flex-1 relative z-10">
                  {teacherLoad.map((t) => (
                    <div key={t.name} className="flex flex-col gap-2">
                      <div className="flex items-center justify-between">
                        <span className="font-semibold text-slate-800 dark:text-slate-200">{t.name}</span>
                        <div className="flex items-center gap-2 text-sm">
                          <span className="font-bold">{t.hours}</span> / <span className="text-muted-foreground">{t.max} soat</span>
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
                        <span className={`text-xs font-bold w-12 text-right ${t.percent > 100 ? 'text-red-600' : t.percent > 80 ? 'text-amber-600' : 'text-slate-500'}`}>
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
                    <div key={r.name} className="flex flex-col gap-2">
                      <div className="flex items-center justify-between">
                        <span className="font-semibold text-slate-800 dark:text-slate-200">{r.name}</span>
                        <div className="flex items-center gap-2 text-sm">
                          <span className="font-bold">{r.count}</span> <span className="text-muted-foreground">ta dars</span>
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
