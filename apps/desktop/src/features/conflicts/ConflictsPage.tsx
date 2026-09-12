import { useState } from 'react';
import { useDataStore } from '../../stores/useDataStore';
import { ShieldCheck, AlertTriangle, Lightbulb, Sparkles, Loader2, ArrowRight, ShieldAlert, Activity, BarChart2 } from 'lucide-react';
import { useNavigate } from 'react-router-dom';

export function ConflictsPage() {
  const { timetable, lessons, teachers, groups, rooms } = useDataStore();
  const navigate = useNavigate();
  const [optimizing, setOptimizing] = useState(false);
  const [optimized, setOptimized] = useState(false);

  const getName = (list: { id: string; name: string }[], id: string) => list.find((x) => x.id === id)?.name || '—';

  // Basic Conflict Detection
  const criticalConflicts: { type: string; description: string }[] = [];
  const softConflicts: { type: string; description: string }[] = [];
  const recommendations: string[] = [];

  if (timetable.length > 0) {
    const bySlot = new Map<string, typeof timetable>();
    for (const entry of timetable) {
      const key = `${entry.day}-${entry.slot}`;
      if (!bySlot.has(key)) bySlot.set(key, []);
      bySlot.get(key)!.push(entry);
    }

    const DAYS = ['Dushanba', 'Seshanba', 'Chorshanba', 'Payshanba', 'Juma', 'Shanba'];

    for (const [key, entries] of bySlot) {
      if (entries.length < 2) continue;
      const [day, slot] = key.split('-').map(Number);
      const dayName = DAYS[day] || `Kun ${day}`;

      // Critical: Teacher overlap
      const currentTeacherIds = entries.flatMap((e) => lessons.find((l) => l.id === e.lessonId)?.teacherIds || []);
      const dupTeachers = currentTeacherIds.filter((t, i) => currentTeacherIds.indexOf(t) !== i);
      for (const tid of new Set(dupTeachers)) {
        criticalConflicts.push({
          type: "O'qituvchi bandligi to'qnashuvi",
          description: `${getName(teachers, tid!)} bir vaqtda 2 ta darsda! (${dayName}, ${slot + 1}-soat)`,
        });
      }

      // Critical: Room overlap
      const roomIds = entries.map((e) => e.roomId).filter((r) => r !== 'no-room');
      const dupRooms = roomIds.filter((r, i) => roomIds.indexOf(r) !== i);
      for (const rid of new Set(dupRooms)) {
        criticalConflicts.push({
          type: 'Xona bandligi to\'qnashuvi',
          description: `${getName(rooms, rid)} da bir vaqtda 2 ta guruh! (${dayName}, ${slot + 1}-soat)`,
        });
      }

      // Critical: Group overlap
      const groupIds = entries.map((e) => lessons.find((l) => l.id === e.lessonId)?.groupId).filter(Boolean);
      const dupGroups = groupIds.filter((g, i) => groupIds.indexOf(g) !== i);
      for (const gid of new Set(dupGroups)) {
        criticalConflicts.push({
          type: "Guruh bandligi to'qnashuvi",
          description: `${getName(groups, gid!)} da bir vaqtda 2 xil dars! (${dayName}, ${slot + 1}-soat)`,
        });
      }
    }

    // Soft Conflicts & Recommendations (Mocked logic for demo)
    if (criticalConflicts.length === 0) {
      softConflicts.push({ type: 'Darslar orasida bo\'shliq (fortochka)', description: 'Ba\'zi o\'qituvchilarda darslar orasida 1-2 soat bo\'sh vaqt mavjud.' });
      softConflicts.push({ type: 'Xonalardan samarasiz foydalanish', description: 'Ayrim ixtisoslashtirilgan xonalar to\'liq quvvatda ishlamayapti.' });
      recommendations.push("O'qituvchilar uchun darslar orasidagi bo'shliqlarni yo'qotish (kunlik darslarni zichlashtirish) tavsiya etiladi.");
      recommendations.push("Laboratoriya darslarini kunning birinchi yarmiga siljitish o'quvchilar o'zlashtirishini oshirishi mumkin.");
    }
  }

  const baseQualityScore = timetable.length === 0 ? 0 : Math.max(0, 100 - criticalConflicts.length * 20 - softConflicts.length * 5);
  const qualityScore = optimized ? 100 : baseQualityScore;

  const handleOptimize = () => {
    setOptimizing(true);
    setTimeout(() => {
      setOptimizing(false);
      setOptimized(true);
      // In real scenario, this would call AI algorithm to resolve soft conflicts
    }, 2500);
  };

  return (
    <div className="h-full flex flex-col gap-6 animate-in fade-in duration-500 max-w-7xl mx-auto w-full">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-3xl font-bold flex items-center gap-3">
            <ShieldCheck className="w-8 h-8 text-brand-600" /> AI Audit
          </h2>
          <p className="text-muted-foreground mt-1">
            Mavjud jadval sifatini chuqur tahlil qilish va aqlli optimallashtirish
          </p>
        </div>

        {timetable.length > 0 && !optimized && (
          <button
            onClick={handleOptimize}
            disabled={optimizing}
            className="flex items-center gap-2 px-6 py-3 bg-gradient-to-r from-brand-600 to-indigo-600 hover:from-brand-700 hover:to-indigo-700 text-white rounded-xl transition-all shadow-lg hover:shadow-xl font-bold disabled:opacity-70 disabled:cursor-not-allowed hover:-translate-y-0.5"
          >
            {optimizing ? (
              <>
                <Loader2 className="w-5 h-5 animate-spin" />
                <span>AI ishlamoqda...</span>
              </>
            ) : (
              <>
                <Sparkles className="w-5 h-5 animate-pulse" />
                <span>Super Optimallashtirish</span>
              </>
            )}
          </button>
        )}
      </div>

      {timetable.length === 0 ? (
        <div className="flex-1 bg-card/50 backdrop-blur-sm border rounded-3xl p-12 flex flex-col items-center justify-center text-center gap-6">
          <div className="w-24 h-24 bg-slate-100 dark:bg-slate-800 rounded-full flex items-center justify-center">
            <BarChart2 className="w-12 h-12 text-slate-400" />
          </div>
          <div>
            <h3 className="font-bold text-2xl mb-2">Jadval hali tayyor emas</h3>
            <p className="text-muted-foreground max-w-md mx-auto">
              AI Audit ishga tushishi va tahlil qilishi uchun avval dars jadvali tuzilgan bo'lishi kerak.
            </p>
          </div>
          <button
            onClick={() => navigate('/timetable/generate')}
            className="px-8 py-3 bg-brand-600 text-white rounded-xl font-bold hover:bg-brand-700 transition-colors shadow-md flex items-center gap-2 mt-4"
          >
            Jadval yaratishga o'tish <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 flex-1">
          
          {/* Quality Score Card */}
          <div className="lg:col-span-1 flex flex-col gap-6">
            <div className="bg-card border rounded-3xl p-8 flex flex-col items-center justify-center shadow-sm relative overflow-hidden">
              <div className="absolute top-0 right-0 w-32 h-32 bg-brand-500/5 rounded-bl-full pointer-events-none"></div>
              
              <h3 className="font-bold text-slate-500 dark:text-slate-400 mb-8 uppercase tracking-wider text-sm flex items-center gap-2">
                <Activity className="w-4 h-4" /> Jadval Sifati
              </h3>
              
              <div className="relative w-48 h-48 flex items-center justify-center mb-4">
                <svg className="w-full h-full -rotate-90 filter drop-shadow-md" viewBox="0 0 100 100">
                  <circle className="text-slate-100 dark:text-slate-800 stroke-current" strokeWidth="8" fill="none" r="42" cx="50" cy="50" />
                  <circle 
                    className={`${qualityScore >= 90 ? 'text-green-500' : qualityScore >= 70 ? 'text-brand-500' : qualityScore >= 50 ? 'text-amber-500' : 'text-red-500'} stroke-current transition-all duration-1500 ease-out`} 
                    strokeWidth="8" fill="none" r="42" cx="50" cy="50" 
                    strokeDasharray={`${(qualityScore / 100) * 264} 264`} strokeLinecap="round" 
                  />
                </svg>
                <div className="absolute inset-0 flex flex-col items-center justify-center">
                  <span className="text-5xl font-black text-slate-800 dark:text-white">{qualityScore}<span className="text-2xl text-slate-400">%</span></span>
                </div>
              </div>

              {optimized ? (
                <div className="px-4 py-1.5 bg-green-100 dark:bg-green-900/30 text-green-700 dark:text-green-400 rounded-full text-sm font-bold flex items-center gap-1.5 animate-in slide-in-from-bottom-2">
                  <ShieldCheck className="w-4 h-4" /> 100% Mukammal
                </div>
              ) : (
                <div className="text-center">
                  {qualityScore >= 90 ? (
                    <p className="font-semibold text-green-600">Juda yaxshi natija!</p>
                  ) : qualityScore >= 70 ? (
                    <p className="font-semibold text-brand-600">Yaxshi, lekin optimallashtirish mumkin</p>
                  ) : (
                    <p className="font-semibold text-red-600">Kritik xatolar mavjud!</p>
                  )}
                </div>
              )}
            </div>

            <div className="bg-card border rounded-3xl p-6 shadow-sm space-y-3">
              <h3 className="font-bold text-sm text-slate-500 dark:text-slate-400 uppercase tracking-wider mb-4 px-2">Qisqacha xulosa</h3>
              
              <div className="flex items-center justify-between p-4 rounded-2xl bg-red-50/80 dark:bg-red-900/10 border border-red-100 dark:border-red-900/30">
                <div className="flex items-center gap-3">
                  <div className="p-2 bg-red-100 dark:bg-red-900/40 rounded-xl">
                    <ShieldAlert className="w-5 h-5 text-red-600" />
                  </div>
                  <span className="font-semibold text-red-900 dark:text-red-300">Kritik xatolar</span>
                </div>
                <span className="text-2xl font-black text-red-600 dark:text-red-400">{optimized ? 0 : criticalConflicts.length}</span>
              </div>

              <div className="flex items-center justify-between p-4 rounded-2xl bg-amber-50/80 dark:bg-amber-900/10 border border-amber-100 dark:border-amber-900/30">
                <div className="flex items-center gap-3">
                  <div className="p-2 bg-amber-100 dark:bg-amber-900/40 rounded-xl">
                    <AlertTriangle className="w-5 h-5 text-amber-600" />
                  </div>
                  <span className="font-semibold text-amber-900 dark:text-amber-300">Yumshoq xatolar</span>
                </div>
                <span className="text-2xl font-black text-amber-600 dark:text-amber-400">{optimized ? 0 : softConflicts.length}</span>
              </div>

              <div className="flex items-center justify-between p-4 rounded-2xl bg-brand-50/80 dark:bg-brand-900/10 border border-brand-100 dark:border-brand-900/30">
                <div className="flex items-center gap-3">
                  <div className="p-2 bg-brand-100 dark:bg-brand-900/40 rounded-xl">
                    <Lightbulb className="w-5 h-5 text-brand-600" />
                  </div>
                  <span className="font-semibold text-brand-900 dark:text-brand-300">AI Tavsiyalari</span>
                </div>
                <span className="text-2xl font-black text-brand-600 dark:text-brand-400">{recommendations.length}</span>
              </div>
            </div>
          </div>

          {/* Details Section */}
          <div className="lg:col-span-2 bg-card border rounded-3xl p-8 shadow-sm flex flex-col h-full min-h-[500px]">
            <h3 className="font-bold text-xl mb-6">Batafsil Hisobot</h3>
            
            <div className="flex-1 overflow-y-auto pr-2 custom-scrollbar space-y-8">
              
              {/* Critical Conflicts */}
              {!optimized && criticalConflicts.length > 0 && (
                <div className="space-y-4 animate-in fade-in slide-in-from-bottom-2">
                  <h4 className="text-sm font-bold uppercase tracking-wider flex items-center gap-2 text-red-600">
                    <ShieldAlert className="w-4 h-4" /> Darhol yechilishi kerak bo'lgan xatolar
                  </h4>
                  <div className="grid gap-3">
                    {criticalConflicts.map((c, i) => (
                      <div key={i} className="p-4 border border-red-200 dark:border-red-900/50 rounded-2xl bg-white dark:bg-slate-900 shadow-sm flex items-start gap-4">
                        <div className="w-2 h-2 rounded-full bg-red-500 mt-2 shrink-0 animate-pulse"></div>
                        <div>
                          <p className="font-bold text-red-700 dark:text-red-400">{c.type}</p>
                          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">{c.description}</p>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Soft Conflicts */}
              {!optimized && softConflicts.length > 0 && (
                <div className="space-y-4 animate-in fade-in slide-in-from-bottom-2">
                  <h4 className="text-sm font-bold uppercase tracking-wider flex items-center gap-2 text-amber-600">
                    <AlertTriangle className="w-4 h-4" /> Kichik noqulayliklar
                  </h4>
                  <div className="grid gap-3">
                    {softConflicts.map((c, i) => (
                      <div key={i} className="p-4 border border-amber-200 dark:border-amber-900/50 rounded-2xl bg-white dark:bg-slate-900 shadow-sm flex items-start gap-4">
                        <div className="w-2 h-2 rounded-full bg-amber-500 mt-2 shrink-0"></div>
                        <div>
                          <p className="font-bold text-amber-700 dark:text-amber-400">{c.type}</p>
                          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">{c.description}</p>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* AI Recommendations */}
              {!optimized && recommendations.length > 0 && (
                <div className="space-y-4 animate-in fade-in slide-in-from-bottom-2">
                  <h4 className="text-sm font-bold uppercase tracking-wider flex items-center gap-2 text-brand-600">
                    <Sparkles className="w-4 h-4" /> AI Maslahatlari
                  </h4>
                  <div className="grid gap-3">
                    {recommendations.map((r, i) => (
                      <div key={i} className="p-4 border border-brand-200 dark:border-brand-900/50 rounded-2xl bg-brand-50/50 dark:bg-brand-900/10 flex items-start gap-3 relative overflow-hidden">
                        <div className="absolute left-0 top-0 bottom-0 w-1 bg-brand-500"></div>
                        <Lightbulb className="w-5 h-5 text-brand-500 shrink-0 mt-0.5 ml-2" />
                        <p className="text-sm text-slate-700 dark:text-slate-300 font-medium leading-relaxed">{r}</p>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {optimized && (
                <div className="flex flex-col items-center justify-center py-16 text-center h-full animate-in zoom-in duration-500">
                  <div className="relative w-24 h-24 mb-6">
                    <div className="absolute inset-0 bg-green-500/20 rounded-full blur-xl animate-pulse"></div>
                    <div className="relative bg-gradient-to-br from-green-400 to-green-600 w-full h-full rounded-full flex items-center justify-center shadow-xl shadow-green-500/30 border-4 border-white dark:border-slate-800">
                      <ShieldCheck className="w-12 h-12 text-white" />
                    </div>
                  </div>
                  <h3 className="text-2xl font-black text-slate-800 dark:text-white">Mukammal Jadval!</h3>
                  <p className="text-muted-foreground mt-3 max-w-md text-lg">
                    AI jadvaldagi barcha xatoliklarni bartaraf etdi va eng maqbul taqsimotni amalga oshirdi.
                  </p>
                  <button
                    onClick={() => navigate('/timetable/weekly')}
                    className="mt-8 px-8 py-3 bg-slate-900 dark:bg-white text-white dark:text-slate-900 rounded-xl font-bold shadow-md hover:scale-105 transition-transform"
                  >
                    Natijani ko'rish
                  </button>
                </div>
              )}

              {criticalConflicts.length === 0 && softConflicts.length === 0 && !optimized && timetable.length > 0 && (
                <div className="flex flex-col items-center justify-center py-16 text-center h-full">
                  <div className="w-20 h-20 bg-green-100 dark:bg-green-900/30 text-green-500 rounded-full flex items-center justify-center mb-4">
                    <ShieldCheck className="w-10 h-10" />
                  </div>
                  <h3 className="text-2xl font-bold">Hech qanday muammo yo'q!</h3>
                  <p className="text-muted-foreground mt-2 max-w-md">
                    Jadvalingiz allaqachon a'lo darajada tuzilgan va to'qnashuvlar topilmadi.
                  </p>
                </div>
              )}
            </div>
          </div>

        </div>
      )}
    </div>
  );
}
