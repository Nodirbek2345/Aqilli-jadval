import { useMemo } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { Briefcase } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useDataStore } from '../../stores/useDataStore';

export function WorkloadPage() {
  const navigate = useNavigate();
  const { teachers, lessons } = useDataStore(
    useShallow((s) => ({ teachers: s.teachers, lessons: s.lessons }))
  );

  // Calculate workloads once per teacher/lesson change
  const workloads = useMemo(() => {
    const countMap = new Map<string, number>();
    const hoursMap = new Map<string, number>();
    for (const l of lessons) {
      for (const tid of l.teacherIds) {
        countMap.set(tid, (countMap.get(tid) || 0) + 1);
        hoursMap.set(tid, (hoursMap.get(tid) || 0) + l.weeklyHours);
      }
    }
    return teachers
      .map((teacher) => {
        const totalHours = hoursMap.get(teacher.id) || 0;
        const lessonCount = countMap.get(teacher.id) || 0;
        const progress = teacher.maxHoursPerWeek > 0 ? (totalHours / teacher.maxHoursPerWeek) * 100 : 0;
        const isOverloaded = totalHours > teacher.maxHoursPerWeek;
        return {
          ...teacher,
          totalHours,
          lessonCount,
          progress: Math.min(progress, 100),
          isOverloaded,
        };
      })
      .sort((a, b) => b.totalHours - a.totalHours);
  }, [teachers, lessons]);

  return (
    <div className="h-full flex flex-col p-6 animate-in fade-in zoom-in duration-500">
      <div className="flex items-center justify-between mb-6">
        <div>
          <h2 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white flex items-center gap-2">
            <Briefcase className="w-6 h-6 text-brand-500" />
            Dars Yuklamalari
          </h2>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
            O'qituvchilarning jami dars paralari va limitlari hisoboti
          </p>
        </div>
        <button 
          onClick={() => navigate('/lessons')}
          className="px-4 py-2 bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 font-medium rounded-lg transition-colors text-sm"
        >
          Orqaga qaytish
        </button>
      </div>

      <div className="flex-1 bg-card border rounded-xl shadow-sm overflow-hidden flex flex-col">
        <div className="overflow-auto flex-1 p-0">
          <table className="w-full text-left text-sm whitespace-nowrap">
            <thead className="bg-muted sticky top-0 z-10">
              <tr>
                <th className="px-6 py-4 font-medium text-muted-foreground w-1/3">O'qituvchi</th>
                <th className="px-6 py-4 font-medium text-muted-foreground">Biriktirilgan darslar</th>
                <th className="px-6 py-4 font-medium text-muted-foreground text-center">Jami para</th>
                <th className="px-6 py-4 font-medium text-muted-foreground w-1/3">Yuklama holati</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {workloads.length === 0 ? (
                <tr>
                  <td colSpan={4} className="px-6 py-12 text-center text-muted-foreground">
                    O'qituvchilar yoki darslar mavjud emas.
                  </td>
                </tr>
              ) : (
                workloads.map((w) => (
                  <tr key={w.id} className="hover:bg-muted/30 transition-colors group">
                    <td className="px-6 py-4">
                      <div className="font-medium text-foreground">{w.name}</div>
                      <div className="text-xs text-muted-foreground mt-0.5">{w.subjects.join(', ') || "Fan biriktirilmagan"}</div>
                    </td>
                    <td className="px-6 py-4">
                      <span className="inline-flex items-center px-2 py-1 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 text-xs font-medium border border-slate-200 dark:border-slate-700">
                        {w.lessonCount} ta dars
                      </span>
                    </td>
                    <td className="px-6 py-4 text-center">
                      <div className={`inline-flex items-center justify-center w-10 h-10 rounded-full font-bold ${w.isOverloaded ? 'bg-red-100 text-red-600 dark:bg-red-900/30 dark:text-red-400' : 'bg-brand-50 text-brand-600 dark:bg-brand-900/30 dark:text-brand-400'}`}>
                        {w.totalHours}
                      </div>
                      <div className="text-[10px] text-muted-foreground mt-1">/ {w.maxHoursPerWeek} para</div>
                    </td>
                    <td className="px-6 py-4">
                      <div className="flex items-center gap-3">
                        <div className="flex-1 h-2 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                          <div 
                            className={`h-full rounded-full transition-all duration-1000 ${w.isOverloaded ? 'bg-red-500' : 'bg-brand-500'}`}
                            style={{ width: w.progress + '%' }}
                          />
                        </div>
                        <span className={`text-xs font-medium w-10 text-right ${w.isOverloaded ? 'text-red-500' : 'text-muted-foreground'}`}>
                          {w.progress.toFixed(0)}%
                        </span>
                      </div>
                      {w.isOverloaded && (
                        <p className="text-[10px] text-red-500 mt-1">Limitdan oshib ketdi!</p>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
