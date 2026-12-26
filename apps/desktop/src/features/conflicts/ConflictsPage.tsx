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
  SCHEDULE_DAYS,
  type CriticalConflictItem,
  type SoftConflictItem,
} from '../../lib/conflictResolver';
import { diffMoves, softTotalOf, suggestFixes, type EntryMove, type FixOption, type FixSuggestions } from '../../lib/conflictFixes';
import type { TimetableEntry } from '../../stores/useDataStore';
import {
  collectBlockedSubjectSlots,
  collectBlockedGroupSlots,
  collectBlockedTeacherSlots,
  collectBlockedTeacherGroupSlots,
  getMaxPairCountAcrossGroups,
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
    shiftPairSlots,
    groupPairSlots,
    closedDays,
    preferEarlyDays,
    blockedTeacherDays,
    blockedTeacherPairs,
    blockedTeacherShiftDays,
    blockedTeacherShiftPairs,
    blockedSubjectDays,
    blockedSubjectPairs,
    blockedSubjectShiftDays,
    blockedSubjectShiftPairs,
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
      shiftPairSlots: s.shiftPairSlots,
      groupPairSlots: s.groupPairSlots,
      closedDays: s.closedDays,
      preferEarlyDays: s.preferEarlyDays,
      blockedTeacherDays: s.blockedTeacherDays,
      blockedTeacherPairs: s.blockedTeacherPairs,
      blockedTeacherShiftDays: s.blockedTeacherShiftDays,
      blockedTeacherShiftPairs: s.blockedTeacherShiftPairs,
      blockedSubjectDays: s.blockedSubjectDays,
      blockedSubjectPairs: s.blockedSubjectPairs,
      blockedSubjectShiftDays: s.blockedSubjectShiftDays,
      blockedSubjectShiftPairs: s.blockedSubjectShiftPairs,
      blockedGroupDays: s.blockedGroupDays,
      blockedGroupPairs: s.blockedGroupPairs,
      setTimetable: s.setTimetable,
    }))
  );

  const navigate = useNavigate();
  const scheduleOpts = useMemo(() => {
    const pairCount = getMaxPairCountAcrossGroups(groups, shiftPairSlots, groupPairSlots, pairSlots);
    return {
      pairCount,
      closedDays,
      preferEarlyDays,
      shiftPairSlots,
      groupPairSlots,
      legacyPairSlots: pairSlots,
      blockedTeacherSlots: collectBlockedTeacherSlots({
        blockedTeacherDays,
        blockedTeacherPairs,
        blockedTeacherShiftDays,
        blockedTeacherShiftPairs,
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
        blockedSubjectShiftDays,
        blockedSubjectShiftPairs,
        pairCount,
      }),
      blockedGroupSlots: collectBlockedGroupSlots({
        blockedGroupDays,
        blockedGroupPairs,
        pairCount,
      }),
    };
  }, [groups, pairSlots, shiftPairSlots, groupPairSlots, closedDays, preferEarlyDays, blockedTeacherDays, blockedTeacherPairs, blockedTeacherShiftDays, blockedTeacherShiftPairs, blockedSubjectDays, blockedSubjectPairs, blockedSubjectShiftDays, blockedSubjectShiftPairs, blockedGroupDays, blockedGroupPairs, constraints]);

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

  // Qo'llangan o'zgarish: ro'yxati va bekor qilish uchun oldingi holat
  const [applied, setApplied] = useState<{
    before: TimetableEntry[]; after: TimetableEntry[]; moves: EntryMove[]; hard: [number, number]; soft: [number, number];
  } | null>(null);
  const [fix, setFix] = useState<{ id: string; source: TimetableEntry[]; result: FixSuggestions } | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');

  const analyze = (t: TimetableEntry[]) =>
    analyzeTimetableConflicts(t, lessons, teachers, groups, rooms, subjects, constraints, scheduleOpts);
  const lessonOf = (lessonId: string) => lessons.find((l) => l.id === lessonId);
  const groupName = (id?: string) => groups.find((g) => g.id === id)?.name || 'Guruh';
  const cellName = (day: number, slot: number) => `${SCHEDULE_DAYS[day]} ${slot + 1}-para`;
  const moveText = (m: EntryMove) => {
    const l = lessonOf(m.lessonId);
    const subject = subjects.find((x) => x.id === l?.subjectId)?.name || 'Fan';
    return `${groupName(l?.groupId)} · ${subject}: ${cellName(m.fromDay, m.fromSlot)} → ${cellName(m.toDay, m.toSlot)}`;
  };

  const apply = (next: TimetableEntry[]) => {
    const a = analyze(timetable);
    const b = analyze(next);
    setTimetable(next);
    setApplied({
      before: timetable, after: next, moves: diffMoves(timetable, next),
      hard: [a.criticalConflicts.length, b.criticalConflicts.length], soft: [softTotalOf(a), softTotalOf(b)],
    });
    setFix(null);
    setNotice('');
  };

  const handleAutoResolve = () => {
    setBusy(true);
    setNotice('');
    // Tugma "band" holatini chizib olishi uchun hisobni keyingi navbatga qo'yamiz
    setTimeout(() => {
      const result = autoResolveConflicts(
        timetable, lessons, teachers, groups, rooms, subjects, constraints, scheduleOpts
      );
      setBusy(false);
      if (result.movedCount > 0) apply(result.entries);
      else setNotice("Avtomatik ko'chirish bilan yaxshilab bo'lmadi. Har bir to'qnashuvdagi \"Tuzatish\" variantlarini ko'ring yoki yopiq vaqtlarni tekshiring.");
    }, 30);
  };

  const showFixes = (conflict: CriticalConflictItem) => {
    if (fix?.id === conflict.id) { setFix(null); return; }
    const result = suggestFixes({
      conflict,
      timetable,
      analyze,
      groupOfLesson: (lessonId) => lessonOf(lessonId)?.groupId,
      pairCount: scheduleOpts.pairCount,
      closedDays,
    });
    setFix({ id: conflict.id, source: timetable, result });
  };

  const openSoft = (c: SoftConflictItem) => {
    if (c.groupId) { openInEditor(c.groupId, c.day); return; }
    // O'qituvchi oynasi: shu kuni u dars beradigan birinchi guruhni ochamiz
    const teacherId = c.id.slice(3, c.id.lastIndexOf('|'));
    const entry = timetable
      .filter((e) => e.day === c.day && lessonOf(e.lessonId)?.teacherIds.includes(teacherId))
      .sort((x, y) => x.slot - y.slot)[0];
    if (entry) openInEditor(lessonOf(entry.lessonId)?.groupId, entry.day, entry.slot);
  };

  const conflictGroups = (c: CriticalConflictItem) => [
    ...new Set(
      c.entryIds
        .map((id) => lessonOf(timetable.find((e) => e.id === id)?.lessonId || '')?.groupId)
        .filter((g): g is string => Boolean(g))
    ),
  ];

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
                disabled={busy}
                className="disabled:opacity-60 flex items-center gap-2 px-5 py-2.5 bg-brand-600 hover:bg-brand-700 text-white rounded-xl transition-colors font-semibold text-sm shadow-sm"
              >
                <Wrench className="w-4 h-4" />
                <span>{busy ? 'Hisoblanmoqda…' : 'Avtomatik tuzatish'}</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => navigate('/timetable/generate')}
              className="flex items-center gap-2 px-4 py-2.5 bg-card border border-border hover:bg-muted text-foreground rounded-xl transition-colors font-medium text-sm"
            >
              <Sparkles className="w-4 h-4 text-brand-600" />
              <span>Jadvalni qayta yaratish</span>
            </button>
          </div>
        )}
      </div>

      {notice && (
        <div className="p-4 rounded-xl border border-amber-300 text-sm text-amber-700 dark:text-amber-300">{notice}</div>
      )}

      {applied && (
        <div className="p-4 rounded-xl border border-green-300 dark:border-green-800 text-sm space-y-2">
          <div className="flex items-center gap-2 font-semibold">
            <CheckCircle2 className="w-5 h-5 text-green-600" />
            <span className="flex-1">
              {applied.moves.length} ta dars ko&apos;chirildi. Kritik: {applied.hard[0]} → {applied.hard[1]}, noqulaylik: {applied.soft[0]} → {applied.soft[1]} para
            </span>
            {timetable === applied.after && (
              <button type="button" className="underline" onClick={() => { setTimetable(applied.before); setApplied(null); }}>
                Bekor qilish
              </button>
            )}
            <button type="button" className="text-xs opacity-70" onClick={() => setApplied(null)}>Yopish</button>
          </div>
          <ul className="text-xs space-y-0.5 max-h-32 overflow-y-auto">
            {applied.moves.map((m) => <li key={m.entryId}>{moveText(m)}</li>)}
          </ul>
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
                    <div key={c.id} className="p-3.5 border border-red-200 dark:border-red-900/50 rounded-xl bg-red-50/40 dark:bg-red-900/10 space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div className="min-w-0 flex-1">
                          <p className="font-bold text-sm text-red-700 dark:text-red-400">{c.type}</p>
                          <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">{c.description}</p>
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <button type="button" onClick={() => showFixes(c)} className="px-2.5 py-1.5 text-xs font-semibold bg-brand-600 hover:bg-brand-700 text-white rounded-lg flex items-center gap-1">
                            <Wrench className="w-3 h-3" /> Tuzatish
                          </button>
                          {conflictGroups(c).map((gid) => (
                            <button key={gid} type="button" onClick={() => openInEditor(gid, c.day, c.slot)} className="px-2.5 py-1.5 text-xs font-semibold border border-red-200 dark:border-red-800 text-red-700 dark:text-red-300 rounded-lg flex items-center gap-1">
                              {groupName(gid)} <ArrowRight className="w-3 h-3" />
                            </button>
                          ))}
                        </div>
                      </div>
                      {fix?.id === c.id && fix.source === timetable && (
                        <div className="border-t pt-2 space-y-1.5">
                          {fix.result.options.map((o: FixOption, i: number) => (
                            <div key={i} className="flex items-center justify-between gap-3 text-xs">
                              <div>
                                {o.moves.map((m) => <p key={m.entryId} className="font-medium">{moveText(m)}</p>)}
                                <p className="text-muted-foreground">Keyin: kritik {o.hard}, noqulaylik {o.soft} para, sifat {o.score}%</p>
                              </div>
                              <button type="button" onClick={() => apply(o.entries)} className="shrink-0 px-2.5 py-1 font-semibold border rounded-lg hover:bg-muted">
                                Qo&apos;llash
                              </button>
                            </div>
                          ))}
                          {fix.result.options.length === 0 && (
                            <p className="text-xs">
                              Bitta ko&apos;chirish yoki almashtirish bilan yechib bo&apos;lmaydi. Yaroqsiz variantlar: o&apos;qituvchi band: {fix.result.blocked.teacher}, guruhda dars bor: {fix.result.blocked.group}, yopiq vaqt: {fix.result.blocked.closed}. &quot;Avtomatik tuzatish&quot; yoki muharrirni sinang.
                            </p>
                          )}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}

            {softConflicts.length > 0 && (
              <div className="space-y-2.5">
                <h4 className="text-xs font-bold uppercase tracking-wider flex items-center gap-2 text-amber-600 dark:text-amber-300">
                  <AlertTriangle className="w-4 h-4" /> Yumshoq noqulayliklar ({softConflicts.length} ta holat, {softTotal} para)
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
                      {(c.groupId || c.kind === 'teacher_gap') && (
                        <button
                          type="button"
                          onClick={() => openSoft(c)}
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
