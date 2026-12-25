import { useMemo, useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import {
  Clock,
  Sparkles,
  CheckCircle2,
  Loader2,
  ArrowRight,
  BrainCircuit,
  ShieldCheck,
  Zap,
  AlertTriangle,
  Copy,
} from 'lucide-react';
import { useDataStore } from '../../stores/useDataStore';
import { useNavigate } from 'react-router-dom';
import { useTerminology } from '../../hooks/useTerminology';
import { PairTimesModal } from '../../components/PairTimesModal';
import {
  SCHEDULE_DAY_LABELS,
  SCHEDULE_DAY_SHORT,
  collectBlockedSubjectSlots,
  collectBlockedGroupSlots,
  collectBlockedTeacherSlots,
  countOpenSlotsForEntity,
  getMaxWeekSlots,
  getNormalizedPairSlots,
  getOpenDayIndices,
  getPairSlotsSummary,
} from '../../lib/scheduleConfig';

const STEPS = [
  "Ma'lumotlar tahlil qilinmoqda...",
  "Ma'lumotlar bazasi optimallashtirildi",
  'Cheklovlar modeli qurilmoqda...',
  'Barcha guruhlar joylashtirilmoqda...',
  'Jadval optimallashtirilmoqda...',
  'Konfliktlar tekshirilmoqda...',
  'Yakuniy tekshiruv va Saqlash',
  'Konfliktsiz jadval tayyor!',
];

export function TimetableGeneratePage() {
  const {
    teachers,
    groups,
    subjects,
    rooms,
    lessons,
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
    toggleClosedDay,
    setPreferEarlyDays,
    copyGroupLessons,
    setTimetable,
    setTimetableId,
  } = useDataStore(
    useShallow((s) => ({
      teachers: s.teachers,
      groups: s.groups,
      subjects: s.subjects,
      rooms: s.rooms,
      lessons: s.lessons,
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
      toggleClosedDay: s.toggleClosedDay,
      setPreferEarlyDays: s.setPreferEarlyDays,
      copyGroupLessons: s.copyGroupLessons,
      setTimetable: s.setTimetable,
      setTimetableId: s.setTimetableId,
    }))
  );
  const { t } = useTerminology();
  const navigate = useNavigate();
  const activePairSlots = useMemo(() => getNormalizedPairSlots(pairSlots), [pairSlots]);
  const pairCount = activePairSlots.length;
  const openDaysCount = useMemo(() => getOpenDayIndices(closedDays).length, [closedDays]);
  const maxWeekSlots = useMemo(() => getMaxWeekSlots(closedDays, pairCount), [closedDays, pairCount]);

  const [generating, setGenerating] = useState(false);
  const [currentStep, setCurrentStep] = useState(0);
  const [progress, setProgress] = useState(0);
  const [errorMsg, setErrorMsg] = useState('');
  const [genSummary, setGenSummary] = useState<{
    entries: number;
    hardConflicts: number;
    softViolations: number;
    groupsCovered: number;
  } | null>(null);
  const [copyNotice, setCopyNotice] = useState<string>('');
  const [showPairTimes, setShowPairTimes] = useState(false);

  // Per-group hours & readiness check
  const readiness = useMemo(() => {
    const groupHours = new Map<string, number>();
    const groupCount = new Map<string, number>();
    for (const g of groups) {
      groupHours.set(g.id, 0);
      groupCount.set(g.id, 0);
    }
    const teacherHours = new Map<string, number>();
    let totalRoomSlotsNeeded = 0;

    for (const l of lessons) {
      groupHours.set(l.groupId, (groupHours.get(l.groupId) || 0) + l.weeklyHours);
      groupCount.set(l.groupId, (groupCount.get(l.groupId) || 0) + 1);
      for (const tid of l.teacherIds) {
        teacherHours.set(tid, (teacherHours.get(tid) || 0) + l.weeklyHours);
      }
      totalRoomSlotsNeeded +=
        l.teachingMode === 'SplitTeaching' && l.teacherIds.length > 1
          ? l.weeklyHours * l.teacherIds.length
          : l.weeklyHours;
    }

    const filledGroups = groups.filter((g) => (groupCount.get(g.id) || 0) > 0);
    const emptyGroups = groups.filter((g) => (groupCount.get(g.id) || 0) === 0);

    let templateGroup: (typeof groups)[number] | null = null;
    let bestCount = 0;
    for (const g of groups) {
      const c = groupCount.get(g.id) || 0;
      if (c > bestCount) {
        bestCount = c;
        templateGroup = g;
      }
    }

    const blockers: string[] = [];
    if (openDaysCount === 0) {
      blockers.push("Kamida 1 ta hafta kuni ochiq bo'lishi kerak.");
    }
    const groupSubjectHours = new Map<string, number>();
    for (const l of lessons) {
      const k = `${l.groupId}|${l.subjectId}`;
      groupSubjectHours.set(k, (groupSubjectHours.get(k) || 0) + l.weeklyHours);
    }

    const groupOpenSlots = new Map<string, number>();
    for (const g of groups) {
      const h = groupHours.get(g.id) || 0;
      const openSlots = countOpenSlotsForEntity({
        entityId: g.id,
        blockedDays: blockedGroupDays,
        blockedPairs: blockedGroupPairs,
        closedDays,
        pairCount,
      });
      groupOpenSlots.set(g.id, openSlots);
      if (h > openSlots) {
        blockers.push(`"${g.name}" guruhida ${h} para bor, lekin ochiq joy: ${openSlots} para!`);
      }
    }
    for (const x of teachers) {
      const h = teacherHours.get(x.id) || 0;
      const openSlots = countOpenSlotsForEntity({
        entityId: x.id,
        blockedDays: blockedTeacherDays,
        blockedPairs: blockedTeacherPairs,
        closedDays,
        pairCount,
      });
      if (h > openSlots) {
        blockers.push(
          `"${x.name}" o'qituvchisining jami yuklamasi ${h} para, lekin ochiq joy: ${openSlots} para! Ba'zi guruhlarni boshqa o'qituvchiga taqsimlang yoki yopiq kun/parani oching.`
        );
      }
    }
    for (const [k, h] of groupSubjectHours) {
      const [gid, sid] = k.split('|');
      const openSlots = countOpenSlotsForEntity({
        entityId: sid,
        blockedDays: blockedSubjectDays,
        blockedPairs: blockedSubjectPairs,
        closedDays,
        pairCount,
      });
      if (h > openSlots) {
        const sName = subjects.find((s) => s.id === sid)?.name || 'Fan';
        const gName = groups.find((g) => g.id === gid)?.name || 'Guruh';
        blockers.push(
          `"${gName}" uchun "${sName}" fani ${h} para, lekin ochiq joy: ${openSlots} para!`
        );
      }
    }
    if (rooms.length > 0) {
      const maxCap = Math.max(...rooms.map((r) => r.capacity));
      for (const g of filledGroups) {
        if (g.studentCount > maxCap) {
          blockers.push(
            `"${g.name}" (${g.studentCount} o'quvchi) uchun yetarli sig'imli xona yo'q (max xona: ${maxCap}).`
          );
        }
      }
      const totalRoomCap = rooms.length * maxWeekSlots;
      if (totalRoomSlotsNeeded > totalRoomCap) {
        blockers.push(
          `Jami ${totalRoomSlotsNeeded} para kerak, lekin ${rooms.length} ta xonada max ${totalRoomCap} para mavjud.`
        );
      }
    }

    return {
      groupHours,
      groupOpenSlots,
      filledGroups,
      emptyGroups,
      templateGroup,
      blockers,
      totalRoomSlotsNeeded,
    };
  }, [
    groups,
    lessons,
    teachers,
    rooms,
    subjects,
    closedDays,
    pairCount,
    openDaysCount,
    maxWeekSlots,
    blockedTeacherDays,
    blockedTeacherPairs,
    blockedSubjectDays,
    blockedSubjectPairs,
    blockedGroupDays,
    blockedGroupPairs,
  ]);

  const isReady =
    teachers.length > 0 &&
    groups.length > 0 &&
    subjects.length > 0 &&
    lessons.length > 0 &&
    readiness.blockers.length === 0;

  const handleCopyEmptyGroups = () => {
    if (!readiness.templateGroup || readiness.emptyGroups.length === 0) return;
    const res = copyGroupLessons(
      readiness.templateGroup.id,
      readiness.emptyGroups.map((g) => g.id),
      true
    );
    setCopyNotice(
      `"${readiness.templateGroup.name}" darslari ${readiness.emptyGroups.length} ta guruhga nusxalandi (+${res.added} ta dars). Endi barcha guruhlar tayyor!`
    );
  };

  const startGeneration = async () => {
    if (!isReady) return;
    setGenerating(true);
    setCurrentStep(0);
    setProgress(0);
    setErrorMsg('');
    setGenSummary(null);

    let unlisten: any;

    try {
      const { invoke } = await import('@tauri-apps/api/core');
      const { listen } = await import('@tauri-apps/api/event');

      unlisten = await listen<string>('generate-progress', (event) => {
        const p = event.payload;
        if (p === 'VALIDATING_DATA') { setCurrentStep(0); setProgress(5); }
        else if (p === 'BUILDING_CONSTRAINT_MODEL') { setCurrentStep(2); setProgress(18); }
        else if (p === 'GENERATING_CANDIDATE') { setCurrentStep(3); setProgress(35); }
        else if (p === 'BACKTRACKING') { setCurrentStep(3); setProgress(48); }
        else if (p === 'OPTIMIZING') { setCurrentStep(4); setProgress(65); }
        else if (p === 'CHECKING_CONFLICTS') { setCurrentStep(5); setProgress(80); }
        else if (p === 'CALCULATING_SCORE') { setCurrentStep(5); setProgress(85); }
        else if (p === 'FINAL_VALIDATION') { setCurrentStep(6); setProgress(92); }
        else if (p === 'SAVING') { setCurrentStep(6); setProgress(96); }
        else if (p === 'COMPLETED') { setCurrentStep(7); setProgress(100); }
        else if (p === 'UNFEASIBLE') {
          setErrorMsg(
            "Jadval tuzish imkonsiz (Unfeasible). Qoidalarni biroz yumshatib ko'ring yoki xonalar/o'qituvchilar sonini tekshiring."
          );
          setGenerating(false);
        }
      });

      const result: any = await invoke('generate_timetable', {
        request: {
          institutionId: '00000000-0000-0000-0000-000000000000',
          seed: Math.floor(Math.random() * 1000000),
          lessons: lessons.map((l) => ({
            id: l.id,
            subjectId: l.subjectId,
            teacherIds: l.teacherIds,
            groupId: l.groupId,
            weeklyHours: l.weeklyHours,
            isSplit: l.teachingMode === 'SplitTeaching',
          })),
          teachers: teachers.map((x) => ({
            id: x.id,
            name: x.name,
          })),
          rooms: rooms.map((r) => ({
            id: r.id,
            name: r.name,
            capacity: r.capacity,
            type: r.type,
          })),
          groups: groups.map((g) => ({
            id: g.id,
            name: g.name,
            studentCount: g.studentCount,
          })),
          subjects: subjects.map((s) => ({
            id: s.id,
            name: s.name,
            shortName: s.shortName,
            weeklyHours: s.weeklyHours,
            type: s.type,
          })),
          consecutiveSubjectIds: constraints
            .filter((c) => c.isActive && c.type === 'consecutive_lessons' && c.params?.subjectId)
            .map((c) => c.params.subjectId),
          slotTimes: activePairSlots,
          closedDays,
          blockedTeacherSlots: collectBlockedTeacherSlots({
            blockedTeacherDays,
            blockedTeacherPairs,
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
          preferEarlyDays,
        },
      });

      const entries = result.entries || [];
      const lessonGroupMap = new Map(lessons.map((l) => [l.id, l.groupId]));
      const coveredSet = new Set<string>();
      for (const e of entries) {
        const gid = lessonGroupMap.get(e.lessonId);
        if (gid) coveredSet.add(gid);
      }

      setTimetable(entries);
      setTimetableId(result.timetableId);
      setGenSummary({
        entries: entries.length,
        hardConflicts: result.hardConflicts ?? 0,
        softViolations: result.softViolations ?? 0,
        groupsCovered: coveredSet.size,
      });

      setTimeout(() => {
        navigate('/timetable/weekly');
      }, 1500);
    } catch (e: any) {
      console.error(e);
      const errorStr = typeof e === 'string' ? e : e?.message || JSON.stringify(e);
      setErrorMsg(errorStr);
      setGenerating(false);
    } finally {
      if (unlisten) unlisten();
    }
  };

  return (
    <div className="h-full flex flex-col items-center justify-center p-6 bg-slate-50 dark:bg-slate-900 relative overflow-y-auto">
      <div className="max-w-3xl w-full flex flex-col items-center text-center space-y-6 relative z-10 my-auto">
        {/* Header */}
        <div className="space-y-3">
          <div className="w-16 h-16 bg-gradient-to-br from-brand-100 to-indigo-100 dark:from-brand-900/40 dark:to-indigo-900/40 text-brand-600 rounded-2xl flex items-center justify-center mx-auto relative shadow-md border border-brand-200 dark:border-brand-800">
            <BrainCircuit className="w-8 h-8" />
          </div>
          <div>
            <h1 className="text-3xl md:text-4xl font-extrabold tracking-tight mb-2 bg-clip-text text-transparent bg-gradient-to-r from-slate-900 to-slate-600 dark:from-white dark:to-slate-400">
              Barcha guruhlar uchun AI jadval
            </h1>
            <p className="text-sm md:text-base text-slate-600 dark:text-slate-400 max-w-xl mx-auto">
              Barcha guruhlarni bir vaqtda, o&apos;qituvchi/xona/guruh parallel to&apos;qnashuvisiz, bo&apos;shliqsiz va balansli kunlar bilan tuzadi.
            </p>
          </div>
        </div>

        {/* Status / Main Action */}
        {!generating ? (
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 w-full shadow-md space-y-5">
            <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-4">
              <h3 className="font-bold text-base flex items-center gap-2">
                <ShieldCheck className="w-5 h-5 text-green-500" /> Tizim tayyorgarligi
              </h3>
              <span className="text-xs font-semibold px-3 py-1 bg-slate-100 dark:bg-slate-800 rounded-full">
                {readiness.filledGroups.length}/{groups.length} guruh tayyor
              </span>
            </div>

            <div className="grid grid-cols-3 md:grid-cols-6 gap-3">
              <StatusItem label={t('teachers')} count={teachers.length} />
              <StatusItem label={t('groups')} count={groups.length} />
              <StatusItem label={t('subjects')} count={subjects.length} />
              <StatusItem label={t('rooms')} count={rooms.length} forceReady />
              <StatusItem label={t('lessons')} count={lessons.length} />
              <StatusItem label="Paralar" count={readiness.totalRoomSlotsNeeded} forceReady />
            </div>

            {/* Quick Weekday Lock & Early Week Preference */}
            <div className="text-left bg-indigo-50/60 dark:bg-indigo-900/15 rounded-xl p-3.5 border border-indigo-200/80 dark:border-indigo-900/50 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-xs font-bold text-slate-700 dark:text-slate-200">
                  Hafta rejimi: kuniga {pairCount} para ({getPairSlotsSummary(activePairSlots)}) · {openDaysCount} ochiq kun · max {maxWeekSlots} para
                </div>
                <div className="flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    onClick={() => setShowPairTimes(true)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-indigo-200 dark:border-indigo-700 bg-white dark:bg-slate-800 text-[11px] font-semibold text-indigo-700 dark:text-indigo-300 hover:bg-indigo-100/70 transition-colors"
                  >
                    <Clock className="w-3 h-3" /> Vaqtlarni sozlash
                  </button>
                  <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-indigo-700 dark:text-indigo-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={preferEarlyDays}
                      onChange={(e) => setPreferEarlyDays(e.target.checked)}
                      className="rounded border-indigo-300 text-indigo-600 focus:ring-indigo-500"
                    />
                    Dastlabki kunlarga joylash (Du→Ju)
                  </label>
                </div>
              </div>
              <div className="grid grid-cols-3 sm:grid-cols-6 gap-1.5">
                {SCHEDULE_DAY_LABELS.map((label, dayIdx) => {
                  const isClosed = closedDays.includes(dayIdx);
                  return (
                    <button
                      key={label}
                      type="button"
                      onClick={() => toggleClosedDay(dayIdx)}
                      title={`${label} — ${isClosed ? 'ochish' : 'yopish'}`}
                      className={`px-2 py-1.5 rounded-lg text-[11px] font-bold border transition-colors ${
                        isClosed
                          ? 'bg-rose-100 border-rose-300 text-rose-700 dark:bg-rose-900/30 dark:border-rose-800 dark:text-rose-300'
                          : 'bg-white dark:bg-slate-800 border-emerald-300 text-emerald-700 dark:border-emerald-800 dark:text-emerald-300'
                      }`}
                    >
                      {SCHEDULE_DAY_SHORT[dayIdx]} {isClosed ? '(Yopiq)' : '✓'}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Per-group coverage pills */}
            {groups.length > 0 && (
              <div className="text-left bg-slate-50 dark:bg-slate-800/40 rounded-xl p-3 border border-slate-200/70 dark:border-slate-700/70">
                <div className="text-xs font-semibold text-slate-600 dark:text-slate-300 mb-2">
                  Guruhlar bo&apos;yicha haftalik paralar:
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {groups.map((g) => {
                    const hrs = readiness.groupHours.get(g.id) || 0;
                    const over = hrs > (readiness.groupOpenSlots.get(g.id) ?? maxWeekSlots);
                    return (
                      <span
                        key={g.id}
                        className={`px-2.5 py-1 rounded-md text-xs font-semibold border ${
                          over
                            ? 'bg-red-100 text-red-700 border-red-300 dark:bg-red-900/30 dark:text-red-300'
                            : hrs === 0
                              ? 'bg-amber-100 text-amber-800 border-amber-300 dark:bg-amber-900/30 dark:text-amber-300'
                              : 'bg-green-100 text-green-800 border-green-300 dark:bg-green-900/30 dark:text-green-300'
                        }`}
                      >
                        {g.name}: {hrs}p {hrs === 0 ? '!' : over ? '✕' : '✓'}
                      </span>
                    );
                  })}
                </div>
              </div>
            )}

            {copyNotice && (
              <div className="p-3 bg-green-50 dark:bg-green-900/20 border border-green-200 dark:border-green-800 text-green-700 dark:text-green-300 rounded-xl text-xs font-medium text-left flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0" /> {copyNotice}
              </div>
            )}

            {/* Empty groups warning + 1-click copy */}
            {readiness.templateGroup && readiness.emptyGroups.length > 0 && (
              <div className="p-4 bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-800 rounded-xl text-left flex flex-wrap items-center justify-between gap-3">
                <div className="text-xs text-amber-800 dark:text-amber-200 flex items-start gap-2 flex-1 min-w-[220px]">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600" />
                  <div>
                    <strong>{readiness.emptyGroups.length} ta guruh bo&apos;sh</strong> (
                    {readiness.emptyGroups.map((g) => g.name).join(', ')}). Hozir generatsiya qilsangiz, faqat{' '}
                    <strong>{readiness.filledGroups.map((g) => g.name).join(', ')}</strong> uchun jadval tuziladi!
                  </div>
                </div>
                <button
                  type="button"
                  onClick={handleCopyEmptyGroups}
                  className="flex items-center gap-1.5 px-3.5 py-2 bg-amber-600 hover:bg-amber-700 text-white rounded-lg text-xs font-bold shrink-0"
                >
                  <Copy className="w-3.5 h-3.5" />
                  {readiness.templateGroup.name} dan barchasiga nusxalash
                </button>
              </div>
            )}

            {/* Hard feasibility blockers */}
            {readiness.blockers.length > 0 && (
              <div className="p-4 bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 rounded-xl text-left space-y-1">
                {readiness.blockers.map((b, i) => (
                  <div key={i} className="text-xs text-red-700 dark:text-red-300 flex items-start gap-2 font-medium">
                    <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>{b}</span>
                  </div>
                ))}
              </div>
            )}

            {errorMsg && (
              <div className="p-3.5 bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 text-red-700 dark:text-red-300 rounded-xl text-xs font-semibold text-left">
                {errorMsg}
              </div>
            )}

            <div>
              {isReady ? (
                <button
                  onClick={startGeneration}
                  className="w-full relative overflow-hidden group flex items-center justify-center gap-3 bg-gradient-to-r from-brand-600 via-indigo-600 to-brand-700 text-white p-4 rounded-xl text-base font-bold transition-all hover:shadow-[0_0_30px_rgba(79,70,229,0.35)] hover:-translate-y-0.5"
                >
                  <Sparkles className="w-5 h-5" />
                  <span>
                    {readiness.filledGroups.length > 1
                      ? `${readiness.filledGroups.length} TA GURUH UCHUN BIRGA GENERATSIYA QILISH`
                      : 'JADVALNI GENERATSIYA QILISH'}
                  </span>
                  <Zap className="w-5 h-5" />
                </button>
              ) : (
                <div className="p-4 bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-900/50 text-amber-800 dark:text-amber-300 rounded-xl text-sm font-medium flex items-start gap-3 text-left">
                  <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0" />
                  <p>
                    {readiness.blockers.length > 0
                      ? "Yuqoridagi cheklovlarni bartaraf eting (paralarni yoki xonalarni moslang)."
                      : "AI jadval yaratishi uchun o'qituvchilar, guruhlar, fanlar va darslarni to'ldiring."}
                  </p>
                </div>
              )}
            </div>
          </div>
        ) : (
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-8 w-full shadow-lg relative overflow-hidden">
            <div className="absolute top-0 left-0 w-full h-1 bg-slate-100 dark:bg-slate-800">
              <div
                className="h-full bg-gradient-to-r from-brand-500 to-indigo-500 transition-all duration-300 ease-out"
                style={{ width: `${progress}%` }}
              />
            </div>

            <h3 className="font-extrabold text-2xl text-center bg-clip-text text-transparent bg-gradient-to-r from-brand-600 to-indigo-600 mb-6">
              {errorMsg ? 'Xatolik yuz berdi' : STEPS[currentStep]}
            </h3>

            {errorMsg && (
              <div className="p-4 mb-6 bg-red-50 text-red-600 rounded-xl text-center font-semibold border border-red-200 text-sm">
                {errorMsg}
              </div>
            )}

            <div className="space-y-6 max-w-lg mx-auto">
              <div className="relative pt-6 pb-2">
                <div className="flex items-center justify-between text-xs font-bold uppercase tracking-wider mb-2">
                  <span className={currentStep >= 0 ? 'text-brand-600' : 'text-slate-400'}>Tahlil</span>
                  <span className={currentStep >= 2 ? 'text-indigo-600' : 'text-slate-400'}>Joylashtirish</span>
                  <span className={currentStep >= 4 ? 'text-purple-600' : 'text-slate-400'}>Optimizatsiya</span>
                </div>
                <div className="h-3.5 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden relative shadow-inner">
                  <div
                    className="absolute left-0 top-0 h-full bg-gradient-to-r from-brand-500 via-indigo-500 to-purple-500 transition-[width] duration-300 ease-out"
                    style={{ width: `${Math.max(5, progress)}%` }}
                  />
                </div>
              </div>

              <div className="bg-slate-50 dark:bg-slate-800/50 p-5 rounded-xl border border-slate-100 dark:border-slate-700/50 space-y-3">
                <StepRow label="Ma'lumotlar va sig'imlar tekshirilmoqda" done={currentStep >= 1} active={currentStep === 0} />
                <StepRow label="Cheklovlar modeli qurilmoqda" done={currentStep >= 3} active={currentStep === 1 || currentStep === 2} />
                <StepRow label="Barcha guruhlarga parallel to'qnashuvisiz joylashtirish" done={currentStep >= 4} active={currentStep === 3} />
                <StepRow label="Oynalarni kamaytirish va fanlarni yoyish" done={currentStep >= 6} active={currentStep === 4 || currentStep === 5} />
              </div>
            </div>

            {currentStep >= 7 && (
              <div className="pt-6 flex flex-col items-center">
                <div className="w-16 h-16 bg-green-100 dark:bg-green-900/30 text-green-500 rounded-full flex items-center justify-center mb-4 border border-green-200 dark:border-green-800">
                  <CheckCircle2 className="w-8 h-8" />
                </div>
                <p className="text-lg font-bold text-green-600 mb-1">Jadval muvaffaqiyatli yaratildi!</p>
                {genSummary && (
                  <p className="text-xs text-slate-500 mb-4">
                    {genSummary.groupsCovered} ta guruh · {genSummary.entries} ta para · Kritik to&apos;qnashuv:{' '}
                    <strong>{genSummary.hardConflicts}</strong> · Yumshoq ogohlantirish: {genSummary.softViolations}
                  </p>
                )}
                <button
                  onClick={() => navigate('/timetable/weekly')}
                  className="flex items-center gap-2 px-6 py-3 bg-slate-900 dark:bg-white text-white dark:text-slate-900 rounded-xl font-bold text-sm"
                >
                  Jadvalni ko&apos;rish <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            )}
          </div>
        )}
      </div>
      <PairTimesModal isOpen={showPairTimes} onClose={() => setShowPairTimes(false)} />
    </div>
  );
}

function StatusItem({ label, count, forceReady }: { label: string; count: number; forceReady?: boolean }) {
  const ready = forceReady || count > 0;
  return (
    <div
      className={`flex flex-col items-center p-3 rounded-xl border ${
        ready
          ? 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700'
          : 'bg-slate-50 dark:bg-slate-900/50 border-dashed border-slate-300 dark:border-slate-700 opacity-70'
      }`}
    >
      <span className={`text-2xl font-extrabold ${ready ? 'text-slate-800 dark:text-white' : 'text-slate-400'}`}>
        {count}
      </span>
      <span className="font-semibold text-[10px] text-slate-500 uppercase tracking-wide mt-0.5 truncate max-w-full">
        {label}
      </span>
    </div>
  );
}

function StepRow({ label, done, active }: { label: string; done: boolean; active: boolean }) {
  return (
    <div
      className={`flex items-center gap-3 text-sm ${
        done
          ? 'text-slate-700 dark:text-slate-300'
          : active
            ? 'text-brand-600 dark:text-brand-400 font-semibold'
            : 'text-slate-400 dark:text-slate-600'
      }`}
    >
      <div
        className={`w-5 h-5 rounded-full flex items-center justify-center shrink-0 ${
          done ? 'bg-green-100 text-green-500' : active ? 'bg-brand-100 text-brand-600' : 'bg-slate-100 dark:bg-slate-800'
        }`}
      >
        {done ? (
          <CheckCircle2 className="w-3.5 h-3.5" />
        ) : active ? (
          <Loader2 className="w-3.5 h-3.5 animate-spin" />
        ) : (
          <div className="w-1.5 h-1.5 rounded-full bg-slate-300 dark:bg-slate-600" />
        )}
      </div>
      <span>{label}</span>
    </div>
  );
}
