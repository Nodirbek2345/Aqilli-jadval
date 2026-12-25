import { useMemo, useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { useDataStore } from '../../stores/useDataStore';
import {
  ShieldCheck,
  AlertTriangle,
  Lightbulb,
  Sparkles,
  ArrowRight,
  ShieldAlert,
  Activity,
  BarChart2,
  CheckCircle2,
  Wrench,
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import {
  analyzeTimetableConflicts,
  autoResolveConflicts,
  type AutoResolveResult,
} from '../../lib/conflictResolver';
import {
  collectBlockedSubjectSlots,
  collectBlockedGroupSlots,
  collectBlockedTeacherSlots,
  collectBlockedTeacherGroupSlots,
  getNormalizedPairSlots,
} from '../../lib/scheduleConfig';

export function ConflictsPage() {
  const {
    timetable,
    lessons,
    teachers,
    groups,
    rooms,
    subjects,
    constraints,
    pairSlots,
    closedDays,
    preferEarlyDays,
    blockedTeacherDays,
    blockedTeacherPairs,
    blockedSubjectDays,
    blockedSubjectPairs,
    blockedGroupDays,
    blockedGroupPairs,
    setTimetable,
  } = useDataStore(
    useShallow((s) => ({
      timetable: s.timetable,
      lessons: s.lessons,
      teachers: s.teachers,
      groups: s.groups,
      rooms: s.rooms,
      subjects: s.subjects,
      constraints: s.constraints,
      pairSlots: s.pairSlots,
      closedDays: s.closedDays,
      preferEarlyDays: s.preferEarlyDays,
      blockedTeacherDays: s.blockedTeacherDays,
      blockedTeacherPairs: s.blockedTeacherPairs,
      blockedSubjectDays: s.blockedSubjectDays,
      blockedSubjectPairs: s.blockedSubjectPairs,
      blockedGroupDays: s.blockedGroupDays,
      blockedGroupPairs: s.blockedGroupPairs,
      setTimetable: s.setTimetable,
    }))
  );

  const navigate = useNavigate();
  const [resolveSummary, setResolveSummary] = useState<AutoResolveResult | null>(null);

  const scheduleOpts = useMemo(() => {
    const pairCount = getNormalizedPairSlots(pairSlots).length;
    return {
      pairCount,
      closedDays,
      preferEarlyDays,
      blockedTeacherSlots: collectBlockedTeacherSlots({
        blockedTeacherDays,
        blockedTeacherPairs,
        constraints,
        pairCount,
      }),
      blockedTeacherGroupSlots: collectBlockedTeacherGroupSlots({
        constraints,
        pairCount,
      }),
      blockedSubjectSlots: collectBlockedSubjectSlots({
        blockedSubjectDays,
        blockedSubjectPairs,
        pairCount,
      }),
      blockedGroupSlots: collectBlockedGroupSlots({
        blockedGroupDays,
        blockedGroupPairs,
        pairCount,
      }),
    };
  }, [pairSlots, closedDays, preferEarlyDays, blockedTeacherDays, blockedTeacherPairs, blockedSubjectDays, blockedSubjectPairs, blockedGroupDays, blockedGroupPairs, constraints]);

  const analysis = useMemo(
    () =>
      analyzeTimetableConflicts(
        timetable,
        lessons,
        teachers,
        groups,
        rooms,
        subjects,
        constraints,
        scheduleOpts
      ),
    [timetable, lessons, teachers, groups, rooms, subjects, constraints, scheduleOpts]
  );

  const { criticalConflicts, softConflicts, recommendations, qualityScore } = analysis;
  const softTotal =
    analysis.teacherGapCount + analysis.groupGapCount + analysis.sameDayDuplicateCount;

  const handleAutoResolve = () => {
    const result = autoResolveConflicts(
      timetable,
      lessons,
      teachers,
      groups,
      rooms,
      subjects,
      constraints,
      scheduleOpts
    );
    if (result.movedCount > 0) {
      setTimetable(result.entries);
    }
    setResolveSummary(result);
  };

  const openInEditor = (groupId: string | undefined, day: number | undefined, slot?: number) => {
    const params = new URLSearchParams();
    if (groupId) params.set('group', groupId);
    if (typeof day === 'number') params.set('day', String(day));
    if (typeof slot === 'number') params.set('slot', String(slot));
    const qs = params.toString();
    navigate(qs ? `/timetable/editor?${qs}` : '/timetable/editor');
  };

  return (
    <div className="h-full flex flex-col gap-5 max-w-7xl mx-auto w-full">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold flex items-center gap-2.5">
            <ShieldCheck className="w-7 h-7 text-brand-600" /> Tekshiruv va Konflikt Yechish
          </h2>
          <p className="text-sm text-muted-foreground mt-1">
            Haqiqiy to&apos;qnashuvlar, oynalar (bo&apos;shliqlar) va bir kunda takrorlangan fanlar tahlili
          </p>
        </div>

        {timetable.length > 0 && (
          <div className="flex items-center gap-2">
            {(criticalConflicts.length > 0 || softTotal > 0) && (
              <button
                type="button"
                onClick={handleAutoResolve}
                className="flex items-center gap-2 px-5 py-2.5 bg-brand-600 hover:bg-brand-700 text-white rounded-xl transition-colors font-semibold text-sm shadow-sm"
              >
                <Wrench className="w-4 h-4" />
                <span>Avtomatik tuzatish</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => navigate('/timetable/generate')}
              className="flex items-center gap-2 px-4 py-2.5 bg-card border border-border hover:bg-muted text-foreground rounded-xl transition-colors font-medium text-sm"
            >
              <Sparkles className="w-4 h-4 text-brand-600" />
              <span>AI qayta tuzish</span>
            </button>
          </div>
        )}
      </div>

      {/* Honest auto-resolve report */}
      {resolveSummary && (
        <div
          className={`flex items-start gap-3 p-4 rounded-xl border text-sm ${
            resolveSummary.movedCount > 0
              ? 'bg-green-50 dark:bg-green-900/20 border-green-200 dark:border-green-800 text-green-800 dark:text-green-200'
              : 'bg-amber-50 dark:bg-amber-900/20 border-amber-200 dark:border-amber-800 text-amber-800 dark:text-amber-200'
          }`}
        >
          {resolveSummary.movedCount > 0 ? (
            <CheckCircle2 className="w-5 h-5 shrink-0 mt-0.5 text-green-600 dark:text-green-400" />
          ) : (
            <AlertTriangle className="w-5 h-5 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
          )}
          <div className="flex-1">
            {resolveSummary.movedCount > 0 ? (
              <p className="font-medium">
                <strong>{resolveSummary.movedCount}</strong> ta dars ko&apos;chirildi. Kritik xatolar:{' '}
                <strong>{resolveSummary.beforeHard} → {resolveSummary.afterHard}</strong>, yumshoq
                noqulayliklar: <strong>{resolveSummary.beforeSoft} → {resolveSummary.afterSoft}</strong>,
                sifat: <strong>{resolveSummary.beforeScore}% → {resolveSummary.afterScore}%</strong>.
              </p>
            ) : (
              <p className="font-medium">
                Avtomatik ko&apos;chirish orqali qo&apos;shimcha yaxshilanish topilmadi (kritik:{' '}
                <strong>{resolveSummary.afterHard}</strong>, yumshoq:{' '}
                <strong>{resolveSummary.afterSoft}</strong>). Yopiq kun/paralar yoki o&apos;qituvchi
                bandligini tekshiring, yoki &quot;AI qayta tuzish&quot; ni ishlating.
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={() => setResolveSummary(null)}
            className="text-xs font-semibold opacity-70 hover:opacity-100"
          >
            Yopish
          </button>
        </div>
      )}

      {timetable.length === 0 ? (
        <div className="flex-1 bg-card border rounded-2xl p-12 flex flex-col items-center justify-center text-center gap-5">
          <div className="w-20 h-20 bg-slate-100 dark:bg-slate-800 rounded-full flex items-center justify-center">
            <BarChart2 className="w-10 h-10 text-slate-400" />
          </div>
          <div>
            <h3 className="font-bold text-xl mb-1.5">Jadval hali tayyor emas</h3>
            <p className="text-sm text-muted-foreground max-w-md mx-auto">
              Konfliktlarni tekshirish va tuzatish uchun avval dars jadvalini yarating.
            </p>
          </div>
          <button
            type="button"
            onClick={() => navigate('/timetable/generate')}
            className="px-6 py-2.5 bg-brand-600 text-white rounded-xl font-semibold hover:bg-brand-700 transition-colors flex items-center gap-2 text-sm"
          >
            Jadval yaratishga o&apos;tish <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5 flex-1 min-h-0">
          {/* Score Card */}
          <div className="lg:col-span-1 flex flex-col gap-4">
            <div className="bg-card border rounded-2xl p-6 flex flex-col items-center justify-center shadow-sm">
              <h3 className="font-bold text-slate-500 dark:text-slate-400 mb-5 uppercase tracking-wider text-xs flex items-center gap-2">
                <Activity className="w-4 h-4" /> Jadval Sifati
              </h3>

              <div className="relative w-40 h-40 flex items-center justify-center mb-3">
                <svg className="w-full h-full -rotate-90" viewBox="0 0 100 100">
                  <circle
                    className="text-slate-100 dark:text-slate-800 stroke-current"
                    strokeWidth="8"
                    fill="none"
                    r="42"
                    cx="50"
                    cy="50"
                  />
                  <circle
                    className={`${
                      qualityScore >= 90
                        ? 'text-green-500'
                        : qualityScore >= 70
                          ? 'text-brand-500'
                          : qualityScore >= 50
                            ? 'text-amber-500'
                            : 'text-red-500'
                    } stroke-current`}
                    strokeWidth="8"
                    fill="none"
                    r="42"
                    cx="50"
                    cy="50"
                    strokeDasharray={`${(qualityScore / 100) * 264} 264`}
                    strokeLinecap="round"
                  />
                </svg>
                <div className="absolute inset-0 flex flex-col items-center justify-center">
                  <span className="text-4xl font-black text-slate-800 dark:text-white tabular-nums">
                    {qualityScore}
                    <span className="text-xl text-slate-400">%</span>
                  </span>
                </div>
              </div>

              <p
                className={`text-sm font-semibold ${
                  criticalConflicts.length > 0
                    ? 'text-red-600'
                    : qualityScore >= 90
                      ? 'text-green-600'
                      : 'text-brand-600'
                }`}
              >
                {criticalConflicts.length > 0
                  ? 'Kritik to‘qnashuvlar mavjud'
                  : qualityScore >= 90
                    ? 'A‘lo natija — konfliktsiz'
                    : 'Konfliktsiz, lekin zichlashtirish mumkin'}
              </p>
            </div>

            <div className="bg-card border rounded-2xl p-5 shadow-sm space-y-2.5">
              <h3 className="font-bold text-xs text-slate-500 dark:text-slate-400 uppercase tracking-wider mb-2">
                Aniq statistika
              </h3>

              <div className="flex items-center justify-between p-3 rounded-xl bg-red-50 dark:bg-red-900/15 border border-red-100 dark:border-red-900/30">
                <div className="flex items-center gap-2.5">
                  <ShieldAlert className="w-4 h-4 text-red-600" />
                  <span className="text-sm font-medium text-red-900 dark:text-red-300">Kritik xatolar</span>
                </div>
                <span className="text-lg font-black text-red-600 dark:text-red-400 tabular-nums">
                  {criticalConflicts.length}
                </span>
              </div>

              <div className="flex items-center justify-between p-3 rounded-xl bg-amber-50 dark:bg-amber-900/15 border border-amber-100 dark:border-amber-900/30">
                <div className="flex items-center gap-2.5">
                  <AlertTriangle className="w-4 h-4 text-amber-600" />
                  <span className="text-sm font-medium text-amber-900 dark:text-amber-300">Oynalar (o&apos;qit./guruh)</span>
                </div>
                <span className="text-lg font-black text-amber-600 dark:text-amber-400 tabular-nums">
                  {analysis.teacherGapCount}/{analysis.groupGapCount}
                </span>
              </div>

              <div className="flex items-center justify-between p-3 rounded-xl bg-blue-50 dark:bg-blue-900/15 border border-blue-100 dark:border-blue-900/30">
                <div className="flex items-center gap-2.5">
                  <Lightbulb className="w-4 h-4 text-blue-600" />
                  <span className="text-sm font-medium text-blue-900 dark:text-blue-300">Takroriy fan (bir kunda)</span>
                </div>
                <span className="text-lg font-black text-blue-600 dark:text-blue-400 tabular-nums">
                  {analysis.sameDayDuplicateCount}
                </span>
              </div>
            </div>
          </div>

          {/* Details list */}
          <div className="lg:col-span-2 bg-card border rounded-2xl p-5 shadow-sm overflow-y-auto custom-scrollbar space-y-6">
            {criticalConflicts.length > 0 && (
              <div className="space-y-2.5">
                <h4 className="text-xs font-bold uppercase tracking-wider flex items-center gap-2 text-red-600 dark:text-rose-300">
                  <ShieldAlert className="w-4 h-4" /> Darhol yechilishi kerak bo&apos;lgan to&apos;qnashuvlar ({criticalConflicts.length})
                </h4>
                <div className="grid gap-2.5">
                  {criticalConflicts.map((c) => (
                    <div
                      key={c.id}
                      className="p-3.5 border border-red-200 dark:border-red-900/50 rounded-xl bg-red-50/40 dark:bg-red-900/10 flex items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <p className="font-bold text-sm text-red-700 dark:text-red-400">{c.type}</p>
                        <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">{c.description}</p>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={handleAutoResolve}
                          className="px-2.5 py-1.5 text-xs font-semibold bg-brand-600 hover:bg-brand-700 text-white rounded-lg transition-colors flex items-center gap-1"
                        >
                          <Wrench className="w-3 h-3" /> Tuzatish
                        </button>
                        <button
                          type="button"
                          onClick={() => openInEditor(c.groupId, c.day, c.slot)}
                          className="px-3 py-1.5 text-xs font-semibold bg-white dark:bg-slate-800 border border-red-200 dark:border-red-800 text-red-700 dark:text-red-300 rounded-lg hover:bg-red-50 dark:hover:bg-red-900/30 transition-colors flex items-center gap-1"
                        >
                          Muharrirda <ArrowRight className="w-3 h-3" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {softConflicts.length > 0 && (
              <div className="space-y-2.5">
                <h4 className="text-xs font-bold uppercase tracking-wider flex items-center gap-2 text-amber-600 dark:text-amber-300">
                  <AlertTriangle className="w-4 h-4" /> Yumshoq noqulayliklar ({softConflicts.length})
                </h4>
                <div className="grid gap-2">
                  {softConflicts.slice(0, 40).map((c) => (
                    <div
                      key={c.id}
                      className="p-3 border border-amber-300/70 dark:border-amber-700/50 rounded-xl bg-white/50 dark:bg-white/5 flex items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <p className="font-semibold text-xs text-amber-700 dark:text-amber-400">{c.type}</p>
                        <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">{c.description}</p>
                      </div>
                      {c.groupId && (
                        <button
                          type="button"
                          onClick={() => openInEditor(c.groupId, c.day)}
                          className="shrink-0 px-2.5 py-1 text-[11px] font-medium border border-border rounded-lg hover:bg-muted transition-colors"
                        >
                          Ko&apos;rish
                        </button>
                      )}
                    </div>
                  ))}
                  {softConflicts.length > 40 && (
                    <p className="text-xs text-muted-foreground text-center py-1">
                      ...va yana {softConflicts.length - 40} ta kichik noqulaylik
                    </p>
                  )}
                </div>
              </div>
            )}

            {recommendations.length > 0 && (
              <div className="space-y-2.5">
                <h4 className="text-xs font-bold uppercase tracking-wider flex items-center gap-2 text-brand-600 dark:text-blue-300">
                  <Lightbulb className="w-4 h-4" /> Tavsiyalar
                </h4>
                <div className="grid gap-2">
                  {recommendations.map((r, i) => (
                    <div
                      key={i}
                      className="p-3 border border-brand-200 dark:border-brand-900/50 rounded-xl bg-brand-50/50 dark:bg-brand-900/10 flex items-start gap-2.5"
                    >
                      <Lightbulb className="w-4 h-4 text-brand-500 shrink-0 mt-0.5" />
                      <p className="text-xs text-slate-700 dark:text-slate-300 font-medium leading-relaxed">{r}</p>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {criticalConflicts.length === 0 && softConflicts.length === 0 && (
              <div className="flex flex-col items-center justify-center py-14 text-center">
                <div className="w-16 h-16 bg-green-100 dark:bg-emerald-500/25 text-green-600 dark:text-emerald-300 rounded-full flex items-center justify-center mb-3">
                  <ShieldCheck className="w-8 h-8" />
                </div>
                <h3 className="text-xl font-bold">Hech qanday konflikt topilmadi!</h3>
                <p className="text-sm text-muted-foreground mt-1 max-w-md">
                  O&apos;qituvchi, guruh, yopiq kun/para, oynalar va fan taqsimoti bo&apos;yicha muammo yo&apos;q.
                </p>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
