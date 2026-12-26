import { useMemo, useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { Link, useNavigate } from 'react-router-dom';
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
  Users,
  UserCog,
  CalendarOff,
  Lock,
  Unlock,
  RotateCcw,
  ExternalLink,
  Search,
  BookOpen,
  Archive,
} from 'lucide-react';
import { useDataStore } from '../../stores/useDataStore';
import { useTerminology } from '../../hooks/useTerminology';
import { PairTimesModal } from '../../components/PairTimesModal';
import {
  SCHEDULE_DAY_LABELS,
  SCHEDULE_DAY_SHORT,
  buildGroupPairSlotsMap,
  collectBlockedSubjectSlots,
  collectBlockedGroupSlots,
  collectBlockedTeacherSlots,
  collectBlockedTeacherGroupSlots,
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

type ConfigTab = 'groups' | 'teachers' | 'subjects' | 'global';

export function TimetableGeneratePage() {
  const {
    teachers,
    groups,
    subjects,
    rooms,
    lessons,
    timetable,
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
    toggleClosedDay,
    toggleGroupBlockedDay,
    toggleGroupBlockedPair,
    toggleTeacherBlockedDay,
    toggleTeacherBlockedPair,
    toggleSubjectBlockedDay,
    toggleSubjectBlockedPair,
    clearGroupBlocks,
    clearTeacherBlocks,
    clearSubjectBlocks,
    setPreferEarlyDays,
    copyGroupLessons,
    setTimetable,
    setTimetableId,
    archiveCurrentTimetable,
    savedTimetables,
  } = useDataStore(
    useShallow((s) => ({
      teachers: s.teachers,
      groups: s.groups,
      subjects: s.subjects,
      rooms: s.rooms,
      lessons: s.lessons,
      timetable: s.timetable,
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
      toggleClosedDay: s.toggleClosedDay,
      toggleGroupBlockedDay: s.toggleGroupBlockedDay,
      toggleGroupBlockedPair: s.toggleGroupBlockedPair,
      toggleTeacherBlockedDay: s.toggleTeacherBlockedDay,
      toggleTeacherBlockedPair: s.toggleTeacherBlockedPair,
      toggleSubjectBlockedDay: s.toggleSubjectBlockedDay,
      toggleSubjectBlockedPair: s.toggleSubjectBlockedPair,
      clearGroupBlocks: s.clearGroupBlocks,
      clearTeacherBlocks: s.clearTeacherBlocks,
      clearSubjectBlocks: s.clearSubjectBlocks,
      setPreferEarlyDays: s.setPreferEarlyDays,
      copyGroupLessons: s.copyGroupLessons,
      setTimetable: s.setTimetable,
      setTimetableId: s.setTimetableId,
      archiveCurrentTimetable: s.archiveCurrentTimetable,
      savedTimetables: s.savedTimetables,
    }))
  );
  const { t } = useTerminology();
  const navigate = useNavigate();
  const activePairSlots = useMemo(() => getNormalizedPairSlots(pairSlots), [pairSlots]);
  const pairCount = activePairSlots.length;
  const openDaysCount = useMemo(() => getOpenDayIndices(closedDays).length, [closedDays]);

  const [generating, setGenerating] = useState(false);
  const [currentStep, setCurrentStep] = useState(0);
  const [progress, setProgress] = useState(0);
  const [errorMsg, setErrorMsg] = useState('');
  const [genSummary, setGenSummary] = useState<{
    entries: number;
    hardConflicts: number;
    softViolations: number;
    groupsCovered: number;
    unplacedCount: number;
    unplacedLessons: { lessonId: string; groupName: string; subjectName: string; count: number; reason?: string }[];
    fourthParaCount: number;
    elapsedSec: number;
    usedStrictThree: boolean;
    groupBalance: { groupId: string; groupName: string; counts: number[]; total: number }[];
    subjectsCovered: number;
    subjectsTotal: number;
  } | null>(null);
  const [elapsedMs, setElapsedMs] = useState(0);
  const [copyNotice, setCopyNotice] = useState<string>('');
  const [showPairTimes, setShowPairTimes] = useState(false);
  const [activeTab, setActiveTab] = useState<ConfigTab>('groups');
  const [teacherSearch, setTeacherSearch] = useState('');
  const [subjectSearch, setSubjectSearch] = useState('');
  const [teacherBlockShift, setTeacherBlockShift] = useState<'both' | 1 | 2>('both');
  const [subjectBlockShift, setSubjectBlockShift] = useState<'both' | 1 | 2>('both');
  const [keepPreviousTimetable, setKeepPreviousTimetable] = useState(true);
  const [oldArchiveName, setOldArchiveName] = useState('');
  // Default FALSE = smart mode (1-3-para FIRST, auto-overflow extra paras to 4-para so nothing gets left unplaced!)
  const [onlyThreeParas, setOnlyThreeParas] = useState(false);
  const [groupScopeMode, setGroupScopeMode] = useState<'all' | 'selected'>('all');
  const [selectedGenGroupIds, setSelectedGenGroupIds] = useState<string[]>([]);
  const [genGroupSearch, setGenGroupSearch] = useState('');

  const effectiveGenGroups = useMemo(() => {
    if (groupScopeMode === 'all') return groups;
    const set = new Set(selectedGenGroupIds);
    return groups.filter((g) => set.has(g.id));
  }, [groupScopeMode, groups, selectedGenGroupIds]);

  const effectiveGenGroupIdSet = useMemo(
    () => new Set(effectiveGenGroups.map((g) => g.id)),
    [effectiveGenGroups]
  );

  const toggleGenGroupId = (gid: string) => {
    setGroupScopeMode('selected');
    setSelectedGenGroupIds((prev) =>
      prev.includes(gid) ? prev.filter((x) => x !== gid) : [...prev, gid]
    );
  };

  // Count custom blocks for clear tab badges
  const customBlockedGroupCount = useMemo(() => {
    const ids = new Set<string>();
    for (const [id, days] of Object.entries(blockedGroupDays)) {
      if (days?.length) ids.add(id);
    }
    for (const [id, pairs] of Object.entries(blockedGroupPairs)) {
      if (pairs?.length) ids.add(id);
    }
    return ids.size;
  }, [blockedGroupDays, blockedGroupPairs]);

  const customBlockedTeacherCount = useMemo(() => {
    const ids = new Set<string>();
    for (const [id, days] of Object.entries(blockedTeacherDays)) {
      if (days?.length) ids.add(id);
    }
    for (const [id, pairs] of Object.entries(blockedTeacherPairs)) {
      if (pairs?.length) ids.add(id);
    }
    return ids.size;
  }, [blockedTeacherDays, blockedTeacherPairs]);

  const customBlockedSubjectCount = useMemo(() => {
    const ids = new Set<string>();
    for (const [id, days] of Object.entries(blockedSubjectDays)) {
      if (days?.length) ids.add(id);
    }
    for (const [id, pairs] of Object.entries(blockedSubjectPairs)) {
      if (pairs?.length) ids.add(id);
    }
    return ids.size;
  }, [blockedSubjectDays, blockedSubjectPairs]);

  const filteredTeachers = useMemo(() => {
    const q = teacherSearch.trim().toLowerCase();
    if (!q) return teachers;
    return teachers.filter((x) => x.name.toLowerCase().includes(q));
  }, [teachers, teacherSearch]);

  const filteredSubjects = useMemo(() => {
    const q = subjectSearch.trim().toLowerCase();
    if (!q) return subjects;
    return subjects.filter((s) => s.name.toLowerCase().includes(q) || (s.shortName || '').toLowerCase().includes(q));
  }, [subjects, subjectSearch]);

  // Per-group readiness check (no weekly load blockers)
  const readiness = useMemo(() => {
    const groupCount = new Map<string, number>();
    for (const g of groups) {
      groupCount.set(g.id, 0);
    }
    let totalRoomSlotsNeeded = 0;

    for (const l of lessons) {
      groupCount.set(l.groupId, (groupCount.get(l.groupId) || 0) + 1);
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

    const openThreeCap = openDaysCount * 3;
    const overflowGroups = effectiveGenGroups
      .map((g) => {
        const hrs = lessons
          .filter((l) => l.groupId === g.id)
          .reduce((sum, l) => sum + Math.max(0, l.weeklyHours), 0);
        return { id: g.id, name: g.name, hours: hrs };
      })
      .filter((x) => pairCount >= 4 && x.hours > openThreeCap);

    return {
      filledGroups,
      emptyGroups,
      templateGroup,
      blockers,
      totalRoomSlotsNeeded,
      overflowGroups,
      openThreeCap,
    };
  }, [
    groups,
    effectiveGenGroups,
    lessons,
    openDaysCount,
    pairCount,
  ]);

  const isReady =
    teachers.length > 0 &&
    effectiveGenGroups.length > 0 &&
    subjects.length > 0 &&
    lessons.some((l) => effectiveGenGroupIdSet.has(l.groupId)) &&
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

  const startGeneration = async (opts?: { forceAllowFourthPara?: boolean; skipArchive?: boolean }) => {
    if (!isReady) return;
    const useStrictThree = opts?.forceAllowFourthPara ? false : onlyThreeParas;
    if (opts?.forceAllowFourthPara) {
      setOnlyThreeParas(false);
    }
    const startedAt = performance.now();
    setElapsedMs(0);
    setGenerating(true);
    setCurrentStep(0);
    setProgress(4);
    setErrorMsg('');
    setGenSummary(null);

    const timerId = setInterval(() => {
      setElapsedMs(Math.round(performance.now() - startedAt));
    }, 100);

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
            "Jadval tuzish imkonsiz. Yopiq kun/paralarni yoki o'qituvchi bandligini tekshiring."
          );
          setGenerating(false);
        }
      });

      const targetLessons =
        groupScopeMode === 'selected'
          ? lessons.filter((l) => effectiveGenGroupIdSet.has(l.groupId))
          : lessons;
      const targetGroups =
        groupScopeMode === 'selected' ? effectiveGenGroups : groups;

      const result: any = await invoke('generate_timetable', {
        request: {
          institutionId: '00000000-0000-0000-0000-000000000000',
          seed: Math.floor(Math.random() * 1000000),
          lessons: targetLessons.map((l) => ({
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
          groups: targetGroups.map((g) => ({
            id: g.id,
            name: g.name,
            studentCount: g.studentCount,
            shift: g.shift === 2 ? 2 : 1,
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
          groupSlotTimes: buildGroupPairSlotsMap(
            targetGroups,
            shiftPairSlots,
            groupPairSlots,
            pairSlots
          ),
          closedDays,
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
          preferEarlyDays,
          allowFourthParaAuto: !useStrictThree,
        },
      });

      const generatedEntries = result.entries || [];
      const lessonGroupMap = new Map(lessons.map((l) => [l.id, l.groupId]));
      // Smart merge: when generating for selected groups, keep ALL unselected groups' existing entries untouched!
      const entries =
        groupScopeMode === 'selected'
          ? [
              ...timetable.filter((e) => {
                const gid = lessonGroupMap.get(e.lessonId);
                return !gid || !effectiveGenGroupIdSet.has(gid);
              }),
              ...generatedEntries,
            ]
          : generatedEntries;
      const coveredSet = new Set<string>();
      for (const e of entries) {
        const gid = lessonGroupMap.get(e.lessonId);
        if (gid) coveredSet.add(gid);
      }

      if (!opts?.skipArchive && keepPreviousTimetable && timetable.length > 0) {
        archiveCurrentTimetable(oldArchiveName.trim() || undefined);
      }
      const unplacedLessons: { lessonId: string; groupName: string; subjectName: string; count: number; reason?: string }[] =
        Array.isArray(result.unplacedLessons) ? result.unplacedLessons : [];
      const unplacedCount: number = result.unplacedCount ?? unplacedLessons.reduce((acc, u) => acc + u.count, 0);

      // Compute exact 4th-para usage and per-group daily para balance for transparent verification
      const openDays = getOpenDayIndices(closedDays);
      let fourthParaCount = 0;
      const groupDayMap = new Map<string, Map<number, number>>();
      for (const e of generatedEntries) {
        if (e.slot >= 3) fourthParaCount++;
        const gid = lessonGroupMap.get(e.lessonId);
        if (!gid) continue;
        let dm = groupDayMap.get(gid);
        if (!dm) {
          dm = new Map();
          groupDayMap.set(gid, dm);
        }
        dm.set(e.day, (dm.get(e.day) || 0) + 1);
      }
      const groupBalance = targetGroups
        .filter((g) => groupDayMap.has(g.id))
        .map((g) => {
          const dm = groupDayMap.get(g.id)!;
          const counts = openDays.map((d) => dm.get(d) || 0);
          return {
            groupId: g.id,
            groupName: g.name,
            counts,
            total: counts.reduce((a, b) => a + b, 0),
          };
        });
      const elapsedSec = Number(((performance.now() - startedAt) / 1000).toFixed(1));

      setTimetable(entries);
      setTimetableId(result.timetableId);
      setCurrentStep(7);
      setProgress(100);
      setElapsedMs(Math.round(performance.now() - startedAt));
      const lessonSubjectMap = new Map(lessons.map((l) => [l.id, l.subjectId]));
      const totalGSSet = new Set<string>();
      for (const l of targetLessons) {
        if (l.weeklyHours > 0) totalGSSet.add(`${l.groupId}|${l.subjectId}`);
      }
      const coveredGSSet = new Set<string>();
      for (const e of generatedEntries) {
        const gid = lessonGroupMap.get(e.lessonId);
        const sid = lessonSubjectMap.get(e.lessonId);
        if (gid && sid) coveredGSSet.add(`${gid}|${sid}`);
      }

      setGenSummary({
        entries: entries.length,
        hardConflicts: result.hardConflicts ?? 0,
        softViolations: result.softViolations ?? 0,
        groupsCovered: coveredSet.size,
        unplacedCount,
        unplacedLessons,
        fourthParaCount,
        elapsedSec,
        usedStrictThree: useStrictThree,
        groupBalance,
        subjectsCovered: coveredGSSet.size,
        subjectsTotal: totalGSSet.size,
      });
    } catch (e: any) {
      console.error(e);
      const errorStr = typeof e === 'string' ? e : e?.message || JSON.stringify(e);
      setErrorMsg(errorStr);
      setGenerating(false);
    } finally {
      clearInterval(timerId);
      if (unlisten) unlisten();
    }
  };

  return (
    <div className="h-full flex flex-col items-center p-4 sm:p-6 bg-transparent relative overflow-y-auto">
      <div className="max-w-5xl w-full flex flex-col items-center text-center space-y-5 relative z-10 pb-8">
        {/* Header */}
        <div className="space-y-2.5 pt-2">
          <div className="w-14 h-14 bg-gradient-to-br from-brand-100 to-indigo-100 dark:from-brand-900/40 dark:to-indigo-900/40 text-brand-600 rounded-2xl flex items-center justify-center mx-auto shadow-md border border-brand-200 dark:border-brand-800">
            <BrainCircuit className="w-7 h-7" />
          </div>
          <div>
            <h1 className="text-2xl md:text-3xl font-extrabold tracking-tight mb-1.5 bg-clip-text text-transparent bg-gradient-to-r from-slate-900 to-slate-600 dark:from-white dark:to-slate-400">
              Barcha guruhlar uchun AI jadval
            </h1>
            <p className="text-xs md:text-sm text-slate-600 dark:text-slate-400 max-w-2xl mx-auto">
              Har bir guruh va o&apos;qituvchining yopiq kun/paralarini alohida belgilab, barcha guruhlar uchun parallel to&apos;qnashuvisiz jadval tuzing.
            </p>
          </div>
        </div>

        {/* Status / Main Action */}
        {!generating ? (
          <div className="glass-panel rounded-2xl p-5 sm:p-6 w-full space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 dark:border-slate-800 pb-3.5">
              <h3 className="font-bold text-base flex items-center gap-2">
                <ShieldCheck className="w-5 h-5 text-green-500" /> Tizim tayyorgarligi
              </h3>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setShowPairTimes(true)}
                  className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg border border-indigo-200 dark:border-indigo-700 bg-indigo-50/70 dark:bg-indigo-900/25 text-xs font-semibold text-indigo-700 dark:text-indigo-300 hover:bg-indigo-100 transition-colors"
                >
                  <Clock className="w-3.5 h-3.5" /> {pairCount} para ({getPairSlotsSummary(activePairSlots)})
                </button>
                <span className="text-xs font-semibold px-3 py-1 bg-slate-100 dark:bg-slate-800 rounded-full">
                  {readiness.filledGroups.length}/{groups.length} guruh tayyor
                </span>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              <StatusItem label={t('teachers')} count={teachers.length} />
              <StatusItem label={t('groups')} count={groups.length} />
              <StatusItem label={t('subjects')} count={subjects.length} />
              <StatusItem label={t('lessons')} count={lessons.length} />
            </div>

            {pairCount >= 4 && (
              <div className="w-full text-left p-3.5 rounded-xl border border-emerald-400/45 bg-emerald-500/10 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-bold text-slate-800 dark:text-slate-100">
                    Para taqsimoti rejimi:
                  </span>
                  <div className="inline-flex rounded-lg border border-border/70 overflow-hidden text-xs">
                    <button
                      type="button"
                      onClick={() => setOnlyThreeParas(false)}
                      className={`px-3 py-1.5 font-bold transition-colors ${
                        !onlyThreeParas ? 'bg-emerald-600 text-white' : 'bg-card hover:bg-muted'
                      }`}
                    >
                      Aqlli: 1–3-para → 4-para
                    </button>
                    <button
                      type="button"
                      onClick={() => setOnlyThreeParas(true)}
                      className={`px-3 py-1.5 font-bold transition-colors border-l border-border/60 ${
                        onlyThreeParas ? 'bg-amber-600 text-white' : 'bg-card hover:bg-muted'
                      }`}
                    >
                      Faqat 1–3-para
                    </button>
                  </div>
                </div>
                <p className="text-[11px] text-slate-600 dark:text-slate-300 leading-snug">
                  {!onlyThreeParas ? (
                    <>
                      <strong>Tavsiya etilgan rejim:</strong> AI avval barcha ochiq kunlarga <strong>1–3-paralarni</strong> zich joylashtiradi.
                      Agar biror guruh <strong>{readiness.openThreeCap} paraga</strong> sig&apos;masa, faqat ortiqcha darslar avtomatik <strong>4-paraga</strong> konfliktsiz qo&apos;yiladi.
                    </>
                  ) : (
                    <>
                      AI faqat <strong>1–3-paralarni</strong> ({readiness.openThreeCap} ta joy) to&apos;ldiradi va 4-parani bo&apos;sh qoldiradi.
                      {readiness.openThreeCap} paradan ortiq darslar keyinroq 1 tugma bilan 4-paraga avtomatik joylanishi yoki qo&apos;lda qo&apos;shilishi mumkin.
                    </>
                  )}
                </p>
                {readiness.overflowGroups.length > 0 && (
                  <div className="text-[11px] px-2.5 py-1.5 rounded-lg bg-white/40 dark:bg-white/10 border border-border/40 text-slate-700 dark:text-slate-200">
                    <strong>{readiness.openThreeCap} paradan ortiq yuklamali guruhlar ({readiness.overflowGroups.length} ta):</strong>{' '}
                    {readiness.overflowGroups.slice(0, 8).map((g) => `${g.name} (${g.hours}p)`).join(', ')}
                    {readiness.overflowGroups.length > 8 ? ` va yana ${readiness.overflowGroups.length - 8} ta` : ''}{' '}
                    → {!onlyThreeParas ? 'ortiqcha paralar avtomatik 4-paraga qo‘yiladi.' : 'ortiqcha paralar 4-para uchun qoladi.'}
                  </div>
                )}
              </div>
            )}

            {/* Group scope selector: ALL groups OR choose specific multiple groups with FULL visible names */}
            <div className="text-left rounded-xl border border-blue-400/35 bg-blue-500/10 p-3.5 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs font-bold text-slate-800 dark:text-slate-100">
                    Qaysi guruhlar uchun jadval yaratiladi:
                  </span>
                  <div className="inline-flex rounded-lg border border-border/70 overflow-hidden text-xs">
                    <button
                      type="button"
                      onClick={() => setGroupScopeMode('all')}
                      className={`px-3 py-1 font-bold transition-colors ${
                        groupScopeMode === 'all' ? 'bg-brand-600 text-white' : 'bg-card hover:bg-muted'
                      }`}
                    >
                      Barcha guruhlar ({groups.length})
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setGroupScopeMode('selected');
                        if (selectedGenGroupIds.length === 0 && groups.length > 0) {
                          setSelectedGenGroupIds([groups[0].id]);
                        }
                      }}
                      className={`px-3 py-1 font-bold transition-colors ${
                        groupScopeMode === 'selected' ? 'bg-brand-600 text-white' : 'bg-card hover:bg-muted'
                      }`}
                    >
                      Tanlangan guruhlar ({selectedGenGroupIds.length})
                    </button>
                  </div>
                </div>
                {groupScopeMode === 'selected' && (
                  <div className="flex items-center gap-2 text-xs">
                    <button
                      type="button"
                      onClick={() => setSelectedGenGroupIds(groups.map((g) => g.id))}
                      className="text-brand-600 dark:text-blue-300 font-semibold hover:underline"
                    >
                      Barchasi
                    </button>
                    <button
                      type="button"
                      onClick={() => setSelectedGenGroupIds([])}
                      className="text-muted-foreground hover:underline"
                    >
                      Tozalash
                    </button>
                  </div>
                )}
              </div>

              {groupScopeMode === 'selected' && (
                <>
                  {selectedGenGroupIds.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 pt-1">
                      {groups
                        .filter((g) => selectedGenGroupIds.includes(g.id))
                        .map((g) => (
                          <span
                            key={g.id}
                            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-brand-600 text-white text-xs font-semibold"
                          >
                            <span>{g.name}</span>
                            <button
                              type="button"
                              onClick={() => toggleGenGroupId(g.id)}
                              className="hover:opacity-75"
                              title="Olib tashlash"
                            >
                              ×
                            </button>
                          </span>
                        ))}
                    </div>
                  )}
                  {groups.length > 5 && (
                    <input
                      type="text"
                      value={genGroupSearch}
                      onChange={(e) => setGenGroupSearch(e.target.value)}
                      placeholder="Guruh nomi bo'yicha qidirish..."
                      className="w-full sm:w-72 px-2.5 py-1 text-xs rounded-lg border"
                    />
                  )}
                  <div className="max-h-36 overflow-y-auto space-y-1 pr-1 custom-scrollbar">
                    {groups
                      .filter(
                        (g) =>
                          !genGroupSearch.trim() ||
                          g.name.toLowerCase().includes(genGroupSearch.trim().toLowerCase())
                      )
                      .map((g) => {
                        const checked = selectedGenGroupIds.includes(g.id);
                        return (
                          <label
                            key={g.id}
                            className={`flex items-center gap-2 px-2.5 py-1 rounded-lg border text-xs cursor-pointer transition-colors ${
                              checked
                                ? 'bg-brand-500/20 border-blue-400/50 font-semibold'
                                : 'bg-white/20 dark:bg-white/5 border-border/50 hover:bg-white/35 dark:hover:bg-white/10'
                            }`}
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => toggleGenGroupId(g.id)}
                              className="rounded border-slate-400 text-brand-600 shrink-0"
                            />
                            <span className="leading-snug">{g.name}</span>
                          </label>
                        );
                      })}
                  </div>
                  <p className="text-[11px] text-slate-600 dark:text-slate-300">
                    Boshqa guruhlarning mavjud jadvali o&apos;zgarmasdan saqlanib qoladi.
                  </p>
                </>
              )}
            </div>

            {/* Warning if a weekday is globally closed for ALL groups */}
            {closedDays.length > 0 && (
              <div className="text-left p-3.5 rounded-xl border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-900/20 flex flex-wrap items-center justify-between gap-2.5 text-xs text-amber-900 dark:text-amber-200">
                <div className="flex items-start gap-2 flex-1 min-w-[240px]">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600" />
                  <div>
                    <strong>Diqqat:</strong>{' '}
                    <strong>{closedDays.map((d) => SCHEDULE_DAY_LABELS[d]).join(', ')}</strong>{' '}
                    {groups.length > 1 ? `butun muassasa (${groups.length} ta guruh)` : 'umumiy'} uchun yopiq!
                    Agar faqat bitta guruhni yopmoqchi bo&apos;lsangiz, avval bu yerdan ochib, keyin{' '}
                    <strong>Guruhlar</strong> jadvalidan kerakli guruhni alohida yoping.
                  </div>
                </div>
                <div className="flex flex-wrap gap-1.5 shrink-0">
                  {closedDays.map((d) => (
                    <button
                      key={d}
                      type="button"
                      onClick={() => toggleClosedDay(d)}
                      className="px-2.5 py-1 rounded-lg bg-white dark:bg-slate-800 border border-amber-300 dark:border-amber-700 font-bold text-amber-800 dark:text-amber-200 hover:bg-amber-100"
                    >
                      {SCHEDULE_DAY_LABELS[d]}ni ochish
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Unified 3-Tab Schedule Controls: Per-Group | Per-Teacher | Global Week */}
            <div className="text-left rounded-xl border border-border/70 overflow-hidden bg-white/30 dark:bg-slate-900/25">
              {/* Tabs header */}
              <div className="flex flex-wrap items-center justify-between gap-2 p-2.5 bg-white/35 dark:bg-white/5 border-b border-border/60">
                <div className="flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    onClick={() => setActiveTab('groups')}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-colors ${
                      activeTab === 'groups'
                        ? 'bg-brand-600 text-white shadow-sm'
                        : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <Users className="w-3.5 h-3.5" />
                    Guruhlar ({groups.length})
                    {customBlockedGroupCount > 0 && (
                      <span className={`px-1.5 py-0.5 rounded-full text-[10px] font-bold ${activeTab === 'groups' ? 'bg-white/25 text-white' : 'bg-rose-100 text-rose-700 dark:bg-rose-900/40 dark:text-rose-300'}`}>
                        {customBlockedGroupCount}
                      </span>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveTab('teachers')}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-colors ${
                      activeTab === 'teachers'
                        ? 'bg-brand-600 text-white shadow-sm'
                        : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <UserCog className="w-3.5 h-3.5" />
                    O&apos;qituvchilar ({teachers.length})
                    {customBlockedTeacherCount > 0 && (
                      <span className={`px-1.5 py-0.5 rounded-full text-[10px] font-bold ${activeTab === 'teachers' ? 'bg-white/25 text-white' : 'bg-rose-100 text-rose-700 dark:bg-rose-900/40 dark:text-rose-300'}`}>
                        {customBlockedTeacherCount}
                      </span>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveTab('subjects')}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-colors ${
                      activeTab === 'subjects'
                        ? 'bg-brand-600 text-white shadow-sm'
                        : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <BookOpen className="w-3.5 h-3.5" />
                    {t('subjects')} ({subjects.length})
                    {customBlockedSubjectCount > 0 && (
                      <span className={`px-1.5 py-0.5 rounded-full text-[10px] font-bold ${activeTab === 'subjects' ? 'bg-white/25 text-white' : 'bg-rose-100 text-rose-700 dark:bg-rose-900/40 dark:text-rose-300'}`}>
                        {customBlockedSubjectCount}
                      </span>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveTab('global')}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-colors ${
                      activeTab === 'global'
                        ? 'bg-brand-600 text-white shadow-sm'
                        : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <CalendarOff className="w-3.5 h-3.5" />
                    Umumiy hafta
                    {closedDays.length > 0 && (
                      <span className={`px-1.5 py-0.5 rounded-full text-[10px] font-bold ${activeTab === 'global' ? 'bg-white/25 text-white' : 'bg-rose-100 text-rose-700 dark:bg-rose-900/40 dark:text-rose-300'}`}>
                        {closedDays.length}
                      </span>
                    )}
                  </button>
                </div>

                <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-indigo-700 dark:text-indigo-300 cursor-pointer px-1.5">
                  <input
                    type="checkbox"
                    checked={preferEarlyDays}
                    onChange={(e) => setPreferEarlyDays(e.target.checked)}
                    className="rounded border-indigo-300 text-indigo-600 focus:ring-indigo-500"
                  />
                  Haftaning dastlabki kunlariga ustuvorlik (Du→Sh)
                </label>
              </div>

              {/* TAB 1: Per-Group Day/Para Matrix */}
              {activeTab === 'groups' && (
                <div className="p-3 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-xs text-slate-600 dark:text-slate-300">
                      Faqat tanlangan guruh uchun kun yoki parani yoping — <strong>boshqa guruhlar ochiq qoladi.</strong>
                    </p>
                    <div className="flex items-center gap-2">
                      {customBlockedGroupCount > 0 && (
                        <button
                          type="button"
                          onClick={clearGroupBlocks}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 text-[11px] font-semibold hover:bg-slate-100 dark:hover:bg-slate-700"
                        >
                          <RotateCcw className="w-3 h-3" /> Hammasini ochish
                        </button>
                      )}
                      <Link
                        to="/groups"
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-brand-200 dark:border-brand-800 bg-brand-50 dark:bg-brand-900/20 text-[11px] font-semibold text-brand-700 dark:text-brand-300 hover:bg-brand-100"
                      >
                        Barcha guruhlar <ExternalLink className="w-3 h-3" />
                      </Link>
                    </div>
                  </div>

                  {groups.length === 0 ? (
                    <div className="p-6 text-center text-xs text-slate-500">Hali guruhlar kiritilmagan.</div>
                  ) : (
                    <div className="overflow-x-auto bg-white/40 dark:bg-slate-900/30 rounded-xl border border-border/70">
                      <table className="w-full text-xs border-collapse min-w-[740px]">
                        <thead>
                          <tr className="bg-slate-50 dark:bg-slate-800/60">
                            <th className="text-left px-3 py-2 font-bold border-b border-r min-w-[130px]">Guruh</th>
                            {SCHEDULE_DAY_LABELS.map((day, dIdx) => {
                              const globalClosed = closedDays.includes(dIdx);
                              return (
                                <th
                                  key={day}
                                  className={`text-center px-1.5 py-2 font-bold border-b border-r ${
                                    globalClosed ? 'bg-rose-50 dark:bg-rose-950/30 text-rose-500 line-through' : ''
                                  }`}
                                >
                                  {day}
                                </th>
                              );
                            })}
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                          {groups.map((g) => {
                            const dayBlocks = new Set(blockedGroupDays[g.id] || []);
                            const pairBlocks = new Set(blockedGroupPairs[g.id] || []);

                            return (
                              <tr key={g.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30">
                                <td className="px-3 py-2 border-r">
                                  <div className="flex items-center justify-between gap-1.5">
                                    <span className="font-bold text-slate-800 dark:text-slate-100">{g.name}</span>
                                    <Link
                                      to={`/groups/${g.id}`}
                                      title={`${g.name} — kunlar, fanlar va o'qituvchilarni sozlash`}
                                      className="text-[10px] font-semibold text-brand-600 dark:text-brand-400 hover:underline inline-flex items-center gap-0.5 shrink-0"
                                    >
                                      Sozlash
                                    </Link>
                                  </div>
                                </td>
                                {SCHEDULE_DAY_LABELS.map((day, dIdx) => {
                                  const globalClosed = closedDays.includes(dIdx);
                                  if (globalClosed) {
                                    return (
                                      <td
                                        key={day}
                                        className="px-1 py-1.5 border-r text-center bg-slate-100/80 dark:bg-slate-800/50 text-[10px] text-slate-400"
                                      >
                                        Umumiy yopiq
                                      </td>
                                    );
                                  }
                                  const whole = dayBlocks.has(dIdx);
                                  return (
                                    <td key={day} className="px-1 py-1 border-r align-middle">
                                      <button
                                        type="button"
                                        onClick={() => toggleGroupBlockedDay(g.id, dIdx)}
                                        className={`w-full mb-1 py-0.5 rounded text-[10px] font-bold flex items-center justify-center gap-0.5 transition-colors ${
                                          whole
                                            ? 'bg-rose-500 text-white hover:bg-rose-600'
                                            : 'bg-emerald-50 text-emerald-700 border border-emerald-200 hover:bg-emerald-100 dark:bg-emerald-900/20 dark:border-emerald-800 dark:text-emerald-300'
                                        }`}
                                      >
                                        {whole ? <Lock className="w-2.5 h-2.5" /> : <Unlock className="w-2.5 h-2.5" />}
                                        {whole ? 'Yopiq' : 'Ochiq'}
                                      </button>
                                      <div className="grid grid-cols-4 gap-0.5">
                                        {Array.from({ length: pairCount }).map((_, sIdx) => {
                                          const pBlocked = whole || pairBlocks.has(`${dIdx}-${sIdx}`);
                                          return (
                                            <button
                                              key={sIdx}
                                              type="button"
                                              disabled={whole}
                                              onClick={() => toggleGroupBlockedPair(g.id, dIdx, sIdx)}
                                              title={`${g.name} — ${day}, ${sIdx + 1}-para`}
                                              className={`py-0.5 rounded text-[9px] font-bold transition-colors ${
                                                pBlocked
                                                  ? 'bg-rose-500/85 text-white'
                                                  : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-emerald-100'
                                              } ${whole ? 'opacity-60 cursor-not-allowed' : ''}`}
                                            >
                                              {sIdx + 1}
                                            </button>
                                          );
                                        })}
                                      </div>
                                    </td>
                                  );
                                })}
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              )}

              {/* TAB 2: Per-Teacher Day/Para Matrix */}
              {activeTab === 'teachers' && (
                <div className="p-3 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="text-xs text-slate-600 dark:text-slate-300">
                        Yopilgan kun/para:{' '}
                        <strong>
                          {teacherBlockShift === 'both'
                            ? 'ikkala smena (barcha guruhlar)'
                            : `faqat ${teacherBlockShift}-smena`}
                        </strong>
                      </p>
                      <div className="inline-flex items-center rounded-lg border border-border/70 bg-white/60 dark:bg-slate-900/60 p-0.5 text-[10px] font-bold">
                        {([
                          { v: 'both', label: 'Ikkala' },
                          { v: 1, label: '1-smena' },
                          { v: 2, label: '2-smena' },
                        ] as const).map((opt) => (
                          <button
                            key={String(opt.v)}
                            type="button"
                            onClick={() => setTeacherBlockShift(opt.v)}
                            className={`px-2 py-0.5 rounded-md transition-colors ${
                              teacherBlockShift === opt.v
                                ? 'bg-indigo-600 text-white'
                                : 'text-slate-600 dark:text-slate-300 hover:bg-muted'
                            }`}
                          >
                            {opt.label}
                          </button>
                        ))}
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      {teachers.length > 5 && (
                        <div className="relative">
                          <Search className="w-3.5 h-3.5 absolute left-2 top-1/2 -translate-y-1/2 text-slate-400" />
                          <input
                            type="text"
                            value={teacherSearch}
                            onChange={(e) => setTeacherSearch(e.target.value)}
                            placeholder="O'qituvchi qidirish..."
                            className="pl-7 pr-2.5 py-1 text-[11px] rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 w-44"
                          />
                        </div>
                      )}
                      {customBlockedTeacherCount > 0 && (
                        <button
                          type="button"
                          onClick={clearTeacherBlocks}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 text-[11px] font-semibold hover:bg-slate-100 dark:hover:bg-slate-700"
                        >
                          <RotateCcw className="w-3 h-3" /> Hammasini ochish
                        </button>
                      )}
                    </div>
                  </div>

                  {filteredTeachers.length === 0 ? (
                    <div className="p-6 text-center text-xs text-slate-500">
                      {teachers.length === 0 ? "Hali o'qituvchilar kiritilmagan." : 'Qidiruv natijasi topilmadi.'}
                    </div>
                  ) : (
                    <div className="overflow-x-auto max-h-[380px] overflow-y-auto custom-scrollbar bg-white/40 dark:bg-slate-900/30 rounded-xl border border-border/70">
                      <table className="w-full text-xs border-collapse min-w-[740px]">
                        <thead className="sticky top-0 z-10">
                          <tr className="bg-slate-50 dark:bg-slate-800">
                            <th className="text-left px-3 py-2 font-bold border-b border-r min-w-[160px]">O&apos;qituvchi</th>
                            {SCHEDULE_DAY_LABELS.map((day, dIdx) => {
                              const globalClosed = closedDays.includes(dIdx);
                              return (
                                <th
                                  key={day}
                                  className={`text-center px-1.5 py-2 font-bold border-b border-r ${
                                    globalClosed ? 'bg-rose-50 dark:bg-rose-950/30 text-rose-500 line-through' : ''
                                  }`}
                                >
                                  {day}
                                </th>
                              );
                            })}
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                          {filteredTeachers.map((x) => {
                            const activeShiftArg = teacherBlockShift === 'both' ? undefined : teacherBlockShift;
                            const dayBlocks = new Set(
                              activeShiftArg
                                ? blockedTeacherShiftDays[`${activeShiftArg}:${x.id}`] || []
                                : blockedTeacherDays[x.id] || []
                            );
                            const pairBlocks = new Set(
                              activeShiftArg
                                ? blockedTeacherShiftPairs[`${activeShiftArg}:${x.id}`] || []
                                : blockedTeacherPairs[x.id] || []
                            );

                            return (
                              <tr key={x.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30">
                                <td className="px-3 py-2 border-r font-semibold text-slate-800 dark:text-slate-100">
                                  {x.name}
                                </td>
                                {SCHEDULE_DAY_LABELS.map((day, dIdx) => {
                                  const globalClosed = closedDays.includes(dIdx);
                                  if (globalClosed) {
                                    return (
                                      <td
                                        key={day}
                                        className="px-1 py-1.5 border-r text-center bg-slate-100/80 dark:bg-slate-800/50 text-[10px] text-slate-400"
                                      >
                                        Umumiy yopiq
                                      </td>
                                    );
                                  }
                                  const whole = dayBlocks.has(dIdx);
                                  return (
                                    <td key={day} className="px-1 py-1 border-r align-middle">
                                      <button
                                        type="button"
                                        onClick={() => toggleTeacherBlockedDay(x.id, dIdx, activeShiftArg)}
                                        className={`w-full mb-1 py-0.5 rounded text-[10px] font-bold flex items-center justify-center gap-0.5 transition-colors ${
                                          whole
                                            ? 'bg-rose-500 text-white hover:bg-rose-600'
                                            : 'bg-emerald-50 text-emerald-700 border border-emerald-200 hover:bg-emerald-100 dark:bg-emerald-900/20 dark:border-emerald-800 dark:text-emerald-300'
                                        }`}
                                      >
                                        {whole ? <Lock className="w-2.5 h-2.5" /> : <Unlock className="w-2.5 h-2.5" />}
                                        {whole ? 'Yopiq' : 'Ochiq'}
                                      </button>
                                      <div className="grid grid-cols-4 gap-0.5">
                                        {Array.from({ length: pairCount }).map((_, sIdx) => {
                                          const pBlocked = whole || pairBlocks.has(`${dIdx}-${sIdx}`);
                                          return (
                                            <button
                                              key={sIdx}
                                              type="button"
                                              disabled={whole}
                                              onClick={() => toggleTeacherBlockedPair(x.id, dIdx, sIdx, activeShiftArg)}
                                              title={`${x.name} — ${day}, ${sIdx + 1}-para`}
                                              className={`py-0.5 rounded text-[9px] font-bold transition-colors ${
                                                pBlocked
                                                  ? 'bg-rose-500/85 text-white'
                                                  : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-emerald-100'
                                              } ${whole ? 'opacity-60 cursor-not-allowed' : ''}`}
                                            >
                                              {sIdx + 1}
                                            </button>
                                          );
                                        })}
                                      </div>
                                    </td>
                                  );
                                })}
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              )}

              {/* TAB 3: Per-Subject / Module Day/Para Matrix */}
              {activeTab === 'subjects' && (
                <div className="p-3 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="text-xs text-slate-600 dark:text-slate-300">
                        Yopilgan fan/modul:{' '}
                        <strong>
                          {subjectBlockShift === 'both'
                            ? 'ikkala smena (barcha guruhlar)'
                            : `faqat ${subjectBlockShift}-smena`}
                        </strong>
                      </p>
                      <div className="inline-flex items-center rounded-lg border border-border/70 bg-white/60 dark:bg-slate-900/60 p-0.5 text-[10px] font-bold">
                        {([
                          { v: 'both', label: 'Ikkala' },
                          { v: 1, label: '1-smena' },
                          { v: 2, label: '2-smena' },
                        ] as const).map((opt) => (
                          <button
                            key={String(opt.v)}
                            type="button"
                            onClick={() => setSubjectBlockShift(opt.v)}
                            className={`px-2 py-0.5 rounded-md transition-colors ${
                              subjectBlockShift === opt.v
                                ? 'bg-indigo-600 text-white'
                                : 'text-slate-600 dark:text-slate-300 hover:bg-muted'
                            }`}
                          >
                            {opt.label}
                          </button>
                        ))}
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      {subjects.length > 5 && (
                        <div className="relative">
                          <Search className="w-3.5 h-3.5 absolute left-2 top-1/2 -translate-y-1/2 text-slate-400" />
                          <input
                            type="text"
                            value={subjectSearch}
                            onChange={(e) => setSubjectSearch(e.target.value)}
                            placeholder={`${t('subject')} qidirish...`}
                            className="pl-7 pr-2.5 py-1 text-[11px] rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 w-44"
                          />
                        </div>
                      )}
                      {customBlockedSubjectCount > 0 && (
                        <button
                          type="button"
                          onClick={clearSubjectBlocks}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 text-[11px] font-semibold hover:bg-slate-100 dark:hover:bg-slate-700"
                        >
                          <RotateCcw className="w-3 h-3" /> Hammasini ochish
                        </button>
                      )}
                    </div>
                  </div>

                  {filteredSubjects.length === 0 ? (
                    <div className="p-6 text-center text-xs text-slate-500">
                      {subjects.length === 0 ? `Hali ${t('subjects').toLowerCase()} kiritilmagan.` : 'Qidiruv natijasi topilmadi.'}
                    </div>
                  ) : (
                    <div className="overflow-x-auto max-h-[380px] overflow-y-auto custom-scrollbar bg-white/40 dark:bg-slate-900/30 rounded-xl border border-border/70">
                      <table className="w-full text-xs border-collapse min-w-[740px]">
                        <thead className="sticky top-0 z-10">
                          <tr className="bg-slate-50 dark:bg-slate-800">
                            <th className="text-left px-3 py-2 font-bold border-b border-r min-w-[160px]">{t('subject')}</th>
                            {SCHEDULE_DAY_LABELS.map((day, dIdx) => {
                              const globalClosed = closedDays.includes(dIdx);
                              return (
                                <th
                                  key={day}
                                  className={`text-center px-1.5 py-2 font-bold border-b border-r ${
                                    globalClosed ? 'bg-rose-50 dark:bg-rose-950/30 text-rose-500 line-through' : ''
                                  }`}
                                >
                                  {day}
                                </th>
                              );
                            })}
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                          {filteredSubjects.map((sub) => {
                            const activeSubShiftArg = subjectBlockShift === 'both' ? undefined : subjectBlockShift;
                            const dayBlocks = new Set(
                              activeSubShiftArg
                                ? blockedSubjectShiftDays[`${activeSubShiftArg}:${sub.id}`] || []
                                : blockedSubjectDays[sub.id] || []
                            );
                            const pairBlocks = new Set(
                              activeSubShiftArg
                                ? blockedSubjectShiftPairs[`${activeSubShiftArg}:${sub.id}`] || []
                                : blockedSubjectPairs[sub.id] || []
                            );
                            return (
                              <tr key={sub.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30">
                                <td className="px-3 py-2 border-r font-semibold text-slate-800 dark:text-slate-100">
                                  <div className="flex items-center gap-2">
                                    <span
                                      className="w-2.5 h-2.5 rounded-full shrink-0"
                                      style={{ backgroundColor: sub.color }}
                                    />
                                    <span className="truncate">{sub.name}</span>
                                  </div>
                                </td>
                                {SCHEDULE_DAY_LABELS.map((day, dIdx) => {
                                  const globalClosed = closedDays.includes(dIdx);
                                  if (globalClosed) {
                                    return (
                                      <td
                                        key={day}
                                        className="px-1 py-1.5 border-r text-center bg-slate-100/80 dark:bg-slate-800/50 text-[10px] text-slate-400"
                                      >
                                        Umumiy yopiq
                                      </td>
                                    );
                                  }
                                  const whole = dayBlocks.has(dIdx);
                                  return (
                                    <td key={day} className="px-1 py-1 border-r align-middle">
                                      <button
                                        type="button"
                                        onClick={() => toggleSubjectBlockedDay(sub.id, dIdx, activeSubShiftArg)}
                                        className={`w-full mb-1 py-0.5 rounded text-[10px] font-bold flex items-center justify-center gap-0.5 transition-colors ${
                                          whole
                                            ? 'bg-rose-500 text-white hover:bg-rose-600'
                                            : 'bg-emerald-50 text-emerald-700 border border-emerald-200 hover:bg-emerald-100 dark:bg-emerald-900/20 dark:border-emerald-800 dark:text-emerald-300'
                                        }`}
                                      >
                                        {whole ? <Lock className="w-2.5 h-2.5" /> : <Unlock className="w-2.5 h-2.5" />}
                                        {whole ? 'Yopiq' : 'Ochiq'}
                                      </button>
                                      <div className="grid grid-cols-4 gap-0.5">
                                        {Array.from({ length: pairCount }).map((_, sIdx) => {
                                          const pBlocked = whole || pairBlocks.has(`${dIdx}-${sIdx}`);
                                          return (
                                            <button
                                              key={sIdx}
                                              type="button"
                                              disabled={whole}
                                              onClick={() => toggleSubjectBlockedPair(sub.id, dIdx, sIdx, activeSubShiftArg)}
                                              title={`${sub.name} — ${day}, ${sIdx + 1}-para`}
                                              className={`py-0.5 rounded text-[9px] font-bold transition-colors ${
                                                pBlocked
                                                  ? 'bg-rose-500/85 text-white'
                                                  : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-emerald-100'
                                              } ${whole ? 'opacity-60 cursor-not-allowed' : ''}`}
                                            >
                                              {sIdx + 1}
                                            </button>
                                          );
                                        })}
                                      </div>
                                    </td>
                                  );
                                })}
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              )}

              {/* TAB 4: Global Institution-wide Closed Days */}
              {activeTab === 'global' && (
                <div className="p-4 space-y-3">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <div className="text-xs font-bold text-slate-800 dark:text-slate-100">
                        Butun muassasa uchun umumiy yopiq kunlar ({openDaysCount} ochiq kun)
                      </div>
                      <p className="text-[11px] text-rose-600 dark:text-rose-400 mt-0.5 font-medium">
                        Diqqat: bu tugmalar BARCHA ({groups.length} ta) guruhga birdaniga ta&apos;sir qiladi. Alohida guruh uchun &quot;Guruhlar&quot; bo&apos;limidan foydalaning.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setShowPairTimes(true)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-indigo-200 dark:border-indigo-700 bg-white dark:bg-slate-900 text-xs font-semibold text-indigo-700 dark:text-indigo-300 hover:bg-indigo-50 transition-colors"
                    >
                      <Clock className="w-3.5 h-3.5" /> Dars vaqtlarini sozlash
                    </button>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-6 gap-2">
                    {SCHEDULE_DAY_LABELS.map((label, dayIdx) => {
                      const isClosed = closedDays.includes(dayIdx);
                      return (
                        <button
                          key={label}
                          type="button"
                          onClick={() => toggleClosedDay(dayIdx)}
                          title={`${label} — ${isClosed ? 'barcha guruhlar uchun ochish' : 'barcha guruhlar uchun yopish'}`}
                          className={`px-2 py-2.5 rounded-xl text-xs font-bold border-2 transition-colors flex flex-col items-center gap-0.5 ${
                            isClosed
                              ? 'bg-rose-100 border-rose-400 text-rose-700 dark:bg-rose-900/35 dark:border-rose-700 dark:text-rose-300'
                              : 'bg-white dark:bg-slate-900 border-emerald-300 text-emerald-700 dark:border-emerald-800 dark:text-emerald-300 hover:bg-emerald-50'
                          }`}
                        >
                          <span>{SCHEDULE_DAY_SHORT[dayIdx]}</span>
                          <span className="text-[10px] font-medium opacity-85">
                            {isClosed ? 'Hammaga yopiq' : 'Hammaga ochiq'}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>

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

            {/* Preserve Previous Timetable as Locked Archive */}
            {timetable.length > 0 && (
              <div className="p-3.5 rounded-xl border border-emerald-400/40 bg-emerald-500/10 flex flex-wrap items-center justify-between gap-3 text-left text-xs">
                <label className="flex items-start gap-2.5 cursor-pointer flex-1 min-w-[240px]">
                  <input
                    type="checkbox"
                    checked={keepPreviousTimetable}
                    onChange={(e) => setKeepPreviousTimetable(e.target.checked)}
                    className="mt-0.5 rounded border-emerald-400 text-emerald-600 focus:ring-emerald-500"
                  />
                  <span>
                    <strong className="flex items-center gap-1.5 text-emerald-800 dark:text-emerald-200">
                      <Archive className="w-3.5 h-3.5" /> Oldingi jadvalni o&apos;chirmasdan saqlab qolish ({timetable.length} para)
                    </strong>
                    <span className="text-[11px] text-slate-600 dark:text-slate-300 block mt-0.5">
                      Yangi jadval tuzilganda oldingi jadval <strong>himoyalangan arxiv</strong> sifatida saqlanadi va o&apos;zgartirilmaydi.
                    </span>
                  </span>
                </label>
                <div className="flex items-center gap-2 shrink-0 flex-wrap">
                  {keepPreviousTimetable && (
                    <input
                      type="text"
                      value={oldArchiveName}
                      onChange={(e) => setOldArchiveName(e.target.value)}
                      placeholder={`Eski jadval nomi (ixtiyoriy)`}
                      className="px-2.5 py-1.5 rounded-lg border text-xs w-48"
                    />
                  )}
                  <Link
                    to="/timetable/saved"
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-border/70 bg-card text-xs font-semibold hover:bg-muted"
                  >
                    Saqlanganlar ({savedTimetables.length})
                  </Link>
                </div>
              </div>
            )}

            <div>
              {isReady ? (
                <button
                  onClick={() => void startGeneration()}
                  className="w-full relative overflow-hidden group flex items-center justify-center gap-3 bg-gradient-to-r from-brand-600 via-indigo-600 to-brand-700 text-white p-4 rounded-xl text-base font-bold transition-[transform,box-shadow] duration-150 hover:shadow-[0_0_30px_rgba(79,70,229,0.35)] hover:-translate-y-0.5"
                >
                  <Sparkles className="w-5 h-5" />
                  <span>
                    {groupScopeMode === 'selected'
                      ? `TANLANGAN ${effectiveGenGroups.length} TA GURUH UCHUN JADVAL YARATISH`
                      : readiness.filledGroups.length > 1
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
                      ? "Yuqoridagi cheklovlarni bartaraf eting (kamida 1 kun ochiq bo'lsin)."
                      : "AI jadval yaratishi uchun o'qituvchilar, guruhlar, fanlar va darslarni to'ldiring."}
                  </p>
                </div>
              )}
            </div>
          </div>
        ) : (
          <div className="glass-panel rounded-2xl p-8 w-full max-w-3xl relative overflow-hidden">
            <div className="absolute top-0 left-0 w-full h-1 bg-slate-100 dark:bg-slate-800">
              <div
                className="h-full bg-gradient-to-r from-brand-500 to-indigo-500 transition-all duration-300 ease-out"
                style={{ width: `${progress}%` }}
              />
            </div>

            <div className="flex items-center justify-center gap-2 mb-2">
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-brand-500/15 text-brand-700 dark:text-blue-200 border border-brand-400/30 tabular-nums">
                <Clock className="w-3 h-3" />
                {genSummary ? `${genSummary.elapsedSec.toFixed(1)}s` : `${(elapsedMs / 1000).toFixed(1)}s`}
              </span>
              <span className="text-[11px] font-semibold text-muted-foreground tabular-nums">
                {progress}%
              </span>
            </div>

            <h3 className={`font-extrabold text-2xl text-center mb-5 ${
              errorMsg
                ? 'text-red-600 dark:text-rose-300'
                : genSummary && genSummary.hardConflicts > 0
                  ? 'text-red-600 dark:text-rose-300'
                  : genSummary && genSummary.unplacedCount > 0
                    ? 'text-amber-600 dark:text-amber-300'
                    : 'bg-clip-text text-transparent bg-gradient-to-r from-brand-600 to-indigo-600'
            }`}>
              {errorMsg
                ? 'Xatolik yuz berdi'
                : currentStep >= 7 && genSummary
                  ? genSummary.hardConflicts > 0
                    ? `Jadval tayyor — ${genSummary.hardConflicts} ta konflikt bor`
                    : genSummary.unplacedCount > 0
                      ? `Jadval tayyor — ${genSummary.unplacedCount} ta dars qoldi`
                      : 'Konfliktsiz jadval tayyor!'
                  : STEPS[currentStep]}
            </h3>

            {errorMsg && (
              <div className="p-4 mb-6 bg-red-50 dark:bg-red-500/20 text-red-700 dark:text-rose-200 rounded-xl text-center font-semibold border border-red-200 dark:border-rose-400/40 text-sm">
                {errorMsg}
              </div>
            )}

            <div className="space-y-6 max-w-lg mx-auto">
              <div className="relative pt-6 pb-2">
                <div className="flex items-center justify-between text-xs font-bold uppercase tracking-wider mb-2">
                  <span className={currentStep >= 0 ? 'text-brand-600 dark:text-blue-300' : 'text-slate-400'}>Tahlil</span>
                  <span className={currentStep >= 2 ? 'text-indigo-600 dark:text-indigo-300' : 'text-slate-400'}>Joylashtirish</span>
                  <span className={currentStep >= 4 ? 'text-purple-600 dark:text-purple-300' : 'text-slate-400'}>Optimizatsiya</span>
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

            {currentStep >= 7 && genSummary && (
              <div className="pt-6 flex flex-col items-center gap-4">
                <div className={`w-14 h-14 rounded-full flex items-center justify-center border ${
                  genSummary.hardConflicts === 0 && genSummary.unplacedCount === 0
                    ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-300 border-emerald-400/40'
                    : 'bg-amber-500/15 text-amber-600 dark:text-amber-300 border-amber-400/40'
                }`}>
                  {genSummary.hardConflicts === 0 && genSummary.unplacedCount === 0 ? (
                    <CheckCircle2 className="w-7 h-7" />
                  ) : (
                    <AlertTriangle className="w-7 h-7" />
                  )}
                </div>

                {/* Exact KPI Summary Grid */}
                <div className="w-full max-w-2xl grid grid-cols-2 sm:grid-cols-5 gap-2 text-center">
                  <div className="rounded-xl border border-border/60 bg-white/40 dark:bg-white/10 p-2.5">
                    <div className="text-xl font-extrabold tabular-nums">{genSummary.entries}</div>
                    <div className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">Joylashtirilgan</div>
                  </div>
                  <div className="rounded-xl border border-border/60 bg-white/40 dark:bg-white/10 p-2.5">
                    <div className={`text-xl font-extrabold tabular-nums ${
                      genSummary.subjectsCovered === genSummary.subjectsTotal
                        ? 'text-emerald-600 dark:text-emerald-300'
                        : 'text-amber-600 dark:text-amber-300'
                    }`}>
                      {genSummary.subjectsCovered}/{genSummary.subjectsTotal}
                    </div>
                    <div className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">Fan qamrovi</div>
                  </div>
                  <div className="rounded-xl border border-border/60 bg-white/40 dark:bg-white/10 p-2.5">
                    <div className="text-xl font-extrabold tabular-nums">{genSummary.groupsCovered}</div>
                    <div className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">Guruhlar</div>
                  </div>
                  <div className="rounded-xl border border-border/60 bg-white/40 dark:bg-white/10 p-2.5">
                    <div className={`text-xl font-extrabold tabular-nums ${
                      genSummary.hardConflicts === 0 ? 'text-emerald-600 dark:text-emerald-300' : 'text-red-600 dark:text-rose-300'
                    }`}>
                      {genSummary.hardConflicts}
                    </div>
                    <div className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">Konflikt</div>
                  </div>
                  <div className="rounded-xl border border-border/60 bg-white/40 dark:bg-white/10 p-2.5">
                    <div className="text-xl font-extrabold tabular-nums text-indigo-600 dark:text-indigo-300">
                      {genSummary.fourthParaCount}
                    </div>
                    <div className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">4-para band</div>
                  </div>
                </div>

                {/* Per-group daily para balance verification */}
                {genSummary.groupBalance.length > 0 && (
                  <div className="w-full max-w-2xl rounded-xl border border-border/60 bg-white/35 dark:bg-white/5 p-3 text-left">
                    <div className="flex items-center justify-between gap-2 mb-2">
                      <span className="text-[11px] font-bold text-slate-700 dark:text-slate-200">
                        Kunlik taqsimot ({openDaysCount} ochiq kun)
                      </span>
                      <span className="text-[10px] text-muted-foreground">
                        Yumshoq ogohlantirish: {genSummary.softViolations}
                      </span>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 max-h-40 overflow-y-auto pr-1">
                      {genSummary.groupBalance.map((gb) => (
                        <div
                          key={gb.groupId}
                          className="flex items-center justify-between gap-2 px-2.5 py-1 rounded-lg bg-white/45 dark:bg-white/5 border border-border/40 text-[11px]"
                        >
                          <span className="font-semibold truncate" title={gb.groupName}>
                            {gb.groupName}
                          </span>
                          <div className="flex items-center gap-1 shrink-0 tabular-nums">
                            {gb.counts.map((c, idx) => (
                              <span
                                key={idx}
                                className={`w-4 h-4 rounded text-[10px] font-bold flex items-center justify-center ${
                                  c >= 4
                                    ? 'bg-amber-500/25 text-amber-800 dark:text-amber-200'
                                    : c === 3
                                      ? 'bg-emerald-500/20 text-emerald-800 dark:text-emerald-200'
                                      : 'bg-slate-500/15 text-slate-600 dark:text-slate-300'
                                }`}
                              >
                                {c}
                              </span>
                            ))}
                            <span className="text-[10px] font-bold text-muted-foreground ml-1">{gb.total}p</span>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {genSummary.unplacedCount > 0 && (
                  <div className="w-full max-w-2xl p-3.5 rounded-xl border border-amber-400/50 bg-amber-500/10 text-left text-xs space-y-2">
                    <div className="font-bold text-amber-800 dark:text-amber-200 flex items-center gap-1.5">
                      <AlertTriangle className="w-4 h-4 shrink-0" />
                      {genSummary.unplacedCount} ta dars {genSummary.usedStrictThree && pairCount >= 4 ? '1–3-paraga' : `kuniga ${pairCount} parali bo'sh joyga`} sig&apos;madi (qolganlari to&apos;liq joylashtirildi):
                    </div>
                    <ul className="space-y-1 text-slate-700 dark:text-slate-200 max-h-40 overflow-y-auto pl-5 list-disc">
                      {genSummary.unplacedLessons.map((u) => (
                        <li key={`${u.lessonId}-${u.groupName}-${u.subjectName}`}>
                          <strong>{u.groupName}</strong> — {u.subjectName} ({u.count} para)
                          {u.reason && <span className="text-[11px] opacity-80"> · {u.reason}</span>}
                        </li>
                      ))}
                    </ul>
                    {genSummary.usedStrictThree && pairCount >= 4 && (
                      <button
                        type="button"
                        onClick={() => void startGeneration({ forceAllowFourthPara: true, skipArchive: true })}
                        className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs transition-colors"
                      >
                        <Sparkles className="w-3.5 h-3.5" />
                        Qolgan {genSummary.unplacedCount} ta darsni 4-paraga avtomatik joylash
                      </button>
                    )}
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
                  {genSummary.unplacedCount > 0 && (
                    <button
                      onClick={() => navigate('/timetable/editor')}
                      className="flex items-center gap-2 px-4 py-2.5 bg-brand-600 hover:bg-brand-700 text-white rounded-xl font-bold text-sm"
                    >
                      Muharrirda joylash <ArrowRight className="w-4 h-4" />
                    </button>
                  )}
                  <button
                    onClick={() => navigate('/timetable/weekly')}
                    className="flex items-center gap-2 px-5 py-2.5 bg-slate-900 dark:bg-white text-white dark:text-slate-900 rounded-xl font-bold text-sm"
                  >
                    Jadvalni ko&apos;rish <ArrowRight className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setGenerating(false);
                      setGenSummary(null);
                      setCurrentStep(0);
                      setProgress(0);
                    }}
                    className="px-4 py-2.5 bg-card border border-border rounded-xl font-semibold text-sm hover:bg-muted transition-colors"
                  >
                    Sozlamalarga qaytish
                  </button>
                </div>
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
      className={`flex flex-col items-center p-2.5 rounded-xl border ${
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
            : 'text-slate-500 dark:text-slate-400'
      }`}
    >
      <div
        className={`w-5 h-5 rounded-full flex items-center justify-center shrink-0 ${
          done ? 'bg-green-100 text-green-600 dark:bg-emerald-500/25 dark:text-emerald-300' : active ? 'bg-brand-100 text-brand-600 dark:bg-blue-500/25 dark:text-blue-200' : 'bg-slate-100 dark:bg-slate-800'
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
