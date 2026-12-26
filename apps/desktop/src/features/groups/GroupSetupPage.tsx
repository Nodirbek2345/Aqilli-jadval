import { useEffect, useMemo, useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Plus, Trash2, Check, CheckSquare, Square, X, Clock, RotateCcw, AlertTriangle } from 'lucide-react';
import { useDataStore } from '../../stores/useDataStore';
import { PairTimesModal } from '../../components/PairTimesModal';
import {
  SCHEDULE_DAY_LABELS,
  SCHEDULE_DAY_SHORT,
  countOpenSlotsForEntity,
  getGroupPairSlots,
  getGroupPairSource,
} from '../../lib/scheduleConfig';

const card = 'glass-panel rounded-2xl p-4 sm:p-5';
const field = 'bg-background border border-input rounded-md px-2 py-1.5 text-sm';
const MULTI_TEACHER_VALUE = '__multi__';
const EDIT_MULTI_VALUE = '__edit_multi__';
const open =
  'bg-emerald-50 text-emerald-700 border border-emerald-200 dark:bg-emerald-500/15 dark:border-emerald-400/40 dark:text-emerald-200';
const partial =
  'bg-amber-50 text-amber-800 border border-amber-300 dark:bg-amber-500/20 dark:border-amber-400/50 dark:text-amber-200';
const closed = 'bg-rose-500 text-white border border-rose-500';

/** Bitta yoki bir nechta guruhni birdaniga tanlab sozlash: yopiq kun/paralar va fan/o'qituvchi biriktirish. */
export function GroupSetupPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const {
    groups,
    subjects,
    teachers,
    lessons,
    pairSlots,
    shiftPairSlots,
    groupPairSlots,
    closedDays,
    blockedGroupDays,
    blockedGroupPairs,
    blockedTeacherDays,
    toggleGroupBlockedDay,
    toggleGroupBlockedPair,
    toggleTeacherBlockedDay,
    clearGroupPairSlots,
    addLessonsBulk,
    updateLesson,
    deleteLesson,
  } = useDataStore(
    useShallow((s) => ({
      groups: s.groups,
      subjects: s.subjects,
      teachers: s.teachers,
      lessons: s.lessons,
      pairSlots: s.pairSlots,
      shiftPairSlots: s.shiftPairSlots,
      groupPairSlots: s.groupPairSlots,
      closedDays: s.closedDays,
      blockedGroupDays: s.blockedGroupDays,
      blockedGroupPairs: s.blockedGroupPairs,
      blockedTeacherDays: s.blockedTeacherDays,
      toggleGroupBlockedDay: s.toggleGroupBlockedDay,
      toggleGroupBlockedPair: s.toggleGroupBlockedPair,
      toggleTeacherBlockedDay: s.toggleTeacherBlockedDay,
      clearGroupPairSlots: s.clearGroupPairSlots,
      addLessonsBulk: s.addLessonsBulk,
      updateLesson: s.updateLesson,
      deleteLesson: s.deleteLesson,
    }))
  );

  const [subjectId, setSubjectId] = useState('');
  const [teacherId, setTeacherId] = useState('');
  const [hours, setHours] = useState(2);
  const [confirmId, setConfirmId] = useState('');
  const [multiMode, setMultiMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<string[]>(() => (id ? [id] : []));
  const [notice, setNotice] = useState<string | null>(null);
  const [showGroupTimesModal, setShowGroupTimesModal] = useState(false);

  // Keep selectedIds synced with route changes when not in multi-select mode
  useEffect(() => {
    if (!id) return;
    if (!multiMode) {
      setSelectedIds([id]);
    } else {
      setSelectedIds((prev) => (prev.length === 0 ? [id] : prev.filter((gid) => groups.some((g) => g.id === gid))));
    }
  }, [id, multiMode, groups]);

  const group = groups.find((g) => g.id === id);
  const activeGroupIds = useMemo(() => {
    const valid = selectedIds.filter((gid) => groups.some((g) => g.id === gid));
    if (valid.length > 0) return valid;
    return group ? [group.id] : [];
  }, [selectedIds, groups, group]);

  const isMultiSelected = activeGroupIds.length > 1;
  const activeSet = useMemo(() => new Set(activeGroupIds), [activeGroupIds]);

  if (!group) {
    return (
      <div className="p-6">
        Guruh topilmadi. <Link className="underline" to="/groups">Guruhlar ro&apos;yxati</Link>
      </div>
    );
  }

  const effectiveSlots = getGroupPairSlots(group, shiftPairSlots, groupPairSlots, pairSlots);
  const pairSource = getGroupPairSource(group, shiftPairSlots, groupPairSlots);
  const hasCustomTime = pairSource === 'group';
  const pairCount = effectiveSlots.length;
  const timeRangeText =
    effectiveSlots.length > 0
      ? `${effectiveSlots[0].start}–${effectiveSlots[effectiveSlots.length - 1].end}`
      : '';
  const own = lessons.filter((l) => l.groupId === group.id);
  const openSlots = countOpenSlotsForEntity({
    entityId: group.id,
    blockedDays: blockedGroupDays,
    blockedPairs: blockedGroupPairs,
    closedDays,
    pairCount,
  });

  const handleGroupPillClick = (gid: string, e: React.MouseEvent) => {
    setConfirmId('');
    setNotice(null);
    if (multiMode || e.ctrlKey || e.metaKey) {
      if (!multiMode) setMultiMode(true);
      setSelectedIds((prev) => {
        const base = prev.length > 0 ? prev : [group.id];
        if (base.includes(gid)) {
          const next = base.filter((x) => x !== gid);
          return next.length > 0 ? next : [gid];
        }
        return [...base, gid];
      });
      return;
    }
    navigate(`/groups/${gid}`);
  };

  const selectAllGroups = () => {
    setMultiMode(true);
    setSelectedIds(groups.map((g) => g.id));
    setNotice(`${groups.length} ta guruhning barchasi tanlandi.`);
  };

  const clearMultiSelection = () => {
    setMultiMode(false);
    setSelectedIds([group.id]);
    setNotice(null);
  };

  const handleBulkToggleDay = (d: number) => {
    if (closedDays.includes(d)) return;
    const allClosed = activeGroupIds.every((gid) => (blockedGroupDays[gid] || []).includes(d));
    const shouldClose = !allClosed;
    let changed = 0;
    for (const gid of activeGroupIds) {
      const has = (blockedGroupDays[gid] || []).includes(d);
      if (shouldClose && !has) {
        toggleGroupBlockedDay(gid, d);
        changed++;
      } else if (!shouldClose && has) {
        toggleGroupBlockedDay(gid, d);
        changed++;
      }
    }
    if (isMultiSelected && changed > 0) {
      setNotice(
        `${SCHEDULE_DAY_LABELS[d]} — ${activeGroupIds.length} ta guruh uchun ${shouldClose ? 'yopildi' : 'ochildi'}.`
      );
    }
  };

  const handleBulkTogglePair = (d: number, s: number) => {
    const key = `${d}-${s}`;
    const eligible = activeGroupIds.filter(
      (gid) => !closedDays.includes(d) && !(blockedGroupDays[gid] || []).includes(d)
    );
    if (eligible.length === 0) return;
    const allClosed = eligible.every((gid) => (blockedGroupPairs[gid] || []).includes(key));
    const shouldClose = !allClosed;
    for (const gid of eligible) {
      const has = (blockedGroupPairs[gid] || []).includes(key);
      if ((shouldClose && !has) || (!shouldClose && has)) {
        toggleGroupBlockedPair(gid, d, s);
      }
    }
    if (isMultiSelected) {
      setNotice(
        `${SCHEDULE_DAY_LABELS[d]}, ${s + 1}-para — ${eligible.length} ta guruh uchun ${shouldClose ? 'yopildi' : 'ochildi'}.`
      );
    }
  };

  const attach = () => {
    if (!subjectId || !teacherId) return;
    const toCreate: {
      subjectId: string;
      teacherIds: string[];
      groupId: string;
      weeklyHours: number;
      teachingMode: 'TeamTeaching';
    }[] = [];
    let skipped = 0;

    for (const gid of activeGroupIds) {
      const dup = lessons.some(
        (l) =>
          l.groupId === gid &&
          l.subjectId === subjectId &&
          l.teacherIds.length === 1 &&
          l.teacherIds[0] === teacherId
      );
      if (dup && isMultiSelected) {
        skipped++;
        continue;
      }
      toCreate.push({
        subjectId,
        teacherIds: [teacherId],
        groupId: gid,
        weeklyHours: hours,
        teachingMode: 'TeamTeaching',
      });
    }

    const added = addLessonsBulk(toCreate);
    const subjName = subjects.find((s) => s.id === subjectId)?.name || 'Fan';
    setNotice(
      isMultiSelected
        ? `"${subjName}" ${added} ta guruhga biriktirildi${skipped > 0 ? ` (${skipped} tasida allaqachon bor edi)` : ''}.`
        : `"${subjName}" ${group.name} guruhiga biriktirildi.`
    );
    setSubjectId('');
    setTeacherId('');
  };

  const clampHours = (v: string) => Math.max(1, Math.min(40, Math.round(Number(v)) || 1));

  return (
    <div className="h-full overflow-y-auto p-4 sm:p-6 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <Link to="/groups" className="p-1.5 rounded-md hover:bg-muted shrink-0" title="Orqaga">
            <ArrowLeft className="w-5 h-5" />
          </Link>
          <h2 className="text-xl sm:text-2xl font-bold truncate">
            {isMultiSelected ? `${activeGroupIds.length} ta guruh tanlangan` : group.name}
          </h2>
        </div>

        {/* Multi-select controls */}
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => {
              if (multiMode) clearMultiSelection();
              else {
                setMultiMode(true);
                setSelectedIds([group.id]);
              }
            }}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold border transition-colors ${
              multiMode
                ? 'bg-brand-600 text-white border-brand-500'
                : 'bg-card border-border hover:bg-muted'
            }`}
          >
            {multiMode ? <CheckSquare className="w-3.5 h-3.5" /> : <Square className="w-3.5 h-3.5" />}
            Bir nechta tanlash
          </button>
          <button
            type="button"
            onClick={selectAllGroups}
            className="px-2.5 py-1.5 rounded-lg text-xs font-semibold border border-border bg-card hover:bg-muted"
          >
            Barchasi ({groups.length})
          </button>
          {multiMode && (
            <button
              type="button"
              onClick={clearMultiSelection}
              className="px-2.5 py-1.5 rounded-lg text-xs font-semibold border border-rose-400/40 bg-rose-500/10 text-rose-700 dark:text-rose-200 hover:bg-rose-500/20"
            >
              Bekor
            </button>
          )}
        </div>
      </div>

      {/* Group selector pills (supports single click, multi-select mode, and Ctrl+click!) */}
      <div className="space-y-1.5">
        <div className="flex flex-wrap gap-1.5">
          {groups.map((g) => {
            const isSelected = activeSet.has(g.id);
            return (
              <button
                key={g.id}
                type="button"
                onClick={(e) => handleGroupPillClick(g.id, e)}
                title={
                  multiMode
                    ? "Tanlash / bekor qilish"
                    : "Ochish (yoki Ctrl+bosish orqali bir nechtasini tanlash)"
                }
                className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold border transition-all ${
                  isSelected
                    ? 'bg-brand-600 text-white border-blue-300/70 shadow-sm'
                    : 'bg-card/80 border-border/80 hover:border-blue-400/60 hover:bg-white/20'
                }`}
              >
                {multiMode && isSelected && <Check className="w-3 h-3 shrink-0" />}
                <span>{g.name}</span>
              </button>
            );
          })}
        </div>
        <p className="text-[11px] text-muted-foreground">
          {isMultiSelected
            ? `Tanlangan ${activeGroupIds.length} ta guruhga kun/para yopish va fan biriktirish bir vaqtda qo'llanadi.`
            : "Maslahat: bir nechta guruhni birdaniga tanlash uchun \"Bir nechta tanlash\" tugmasini bosing yoki Ctrl+bosib tanlang."}
        </p>
      </div>

      {notice && (
        <div className="glass-panel rounded-xl px-4 py-2 text-xs font-semibold flex items-center justify-between gap-2 border-emerald-400/50 text-emerald-800 dark:text-emerald-200">
          <span>{notice}</span>
          <button type="button" onClick={() => setNotice(null)} className="hover:opacity-70">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Per-group custom lesson times bar */}
      <section className={card}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="p-2 rounded-xl bg-indigo-500/15 text-indigo-600 dark:text-indigo-300 shrink-0">
              <Clock className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <div className="text-sm font-bold flex flex-wrap items-center gap-2">
                <span>Dars vaqtlari ({group.name})</span>
                <span
                  className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${
                    pairSource === 'group'
                      ? 'bg-indigo-500/15 text-indigo-700 dark:text-indigo-200 border-indigo-400/40'
                      : pairSource === 'shift2_fallback'
                        ? 'bg-amber-500/20 text-amber-800 dark:text-amber-200 border-amber-400/50'
                        : 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-200 border-emerald-400/40'
                  }`}
                >
                  {pairSource === 'group'
                    ? 'Alohida vaqt'
                    : pairSource === 'shift2'
                      ? '2-smena vaqti'
                      : pairSource === 'shift2_fallback'
                        ? '2-smena vaqti kiritilmagan!'
                        : '1-smena vaqti'}
                </span>
              </div>
              <p className="text-xs text-muted-foreground mt-0.5">
                {effectiveSlots.length} para · {timeRangeText}
                {pairSource === 'shift2_fallback' && (
                  <span className="ml-2 inline-flex items-center gap-1 text-amber-700 dark:text-amber-300 font-semibold">
                    <AlertTriangle className="w-3 h-3" /> Hozircha 1-smena vaqti ishlatilmoqda
                  </span>
                )}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setShowGroupTimesModal(true)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold bg-indigo-600 hover:bg-indigo-700 text-white transition-colors"
            >
              <Clock className="w-3.5 h-3.5" />
              Alohida vaqt
            </button>
            {hasCustomTime && (
              <button
                type="button"
                onClick={() => {
                  clearGroupPairSlots(group.id);
                  setNotice(`${group.name} guruhi smena vaqtiga qaytarildi.`);
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold border border-amber-400/50 bg-amber-500/10 text-amber-800 dark:text-amber-200 hover:bg-amber-500/20 transition-colors"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Smena vaqtiga qaytarish
              </button>
            )}
          </div>
        </div>
      </section>

      <section className={card}>
        <div className="flex flex-wrap justify-between gap-2 mb-3">
          <h3 className="font-bold">
            {isMultiSelected
              ? `Tanlangan ${activeGroupIds.length} ta guruh uchun yopiq kun va paralar`
              : 'Shu guruh uchun yopiq kun va paralar'}
          </h3>
          <span className="text-sm font-bold text-emerald-700 dark:text-emerald-300">
            {isMultiSelected ? `${activeGroupIds.length} ta guruh` : `Ochiq: ${openSlots} para`}
          </span>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">
          {SCHEDULE_DAY_LABELS.map((day, d) => {
            const global = closedDays.includes(d);
            const closedCount = activeGroupIds.filter((gid) => (blockedGroupDays[gid] || []).includes(d)).length;
            const allClosed = global || closedCount === activeGroupIds.length;
            const someClosed = !allClosed && closedCount > 0;
            const btnStyle = allClosed ? closed : someClosed ? partial : open;
            const suffix = global
              ? ' (hammaga)'
              : allClosed
                ? ' (yopiq)'
                : someClosed
                  ? ` (${closedCount}/${activeGroupIds.length})`
                  : '';

            return (
              <div key={day} className="space-y-1">
                <button
                  type="button"
                  disabled={global}
                  onClick={() => handleBulkToggleDay(d)}
                  className={`w-full py-1.5 rounded-lg text-xs font-bold transition-colors ${btnStyle} ${global ? 'opacity-50' : ''}`}
                >
                  {day}
                  {suffix}
                </button>
                <div className="grid grid-cols-4 gap-0.5">
                  {Array.from({ length: pairCount }).map((_, s) => {
                    const key = `${d}-${s}`;
                    const pClosedCnt = activeGroupIds.filter(
                      (gid) => global || (blockedGroupDays[gid] || []).includes(d) || (blockedGroupPairs[gid] || []).includes(key)
                    ).length;
                    const pAll = pClosedCnt === activeGroupIds.length;
                    const pSome = !pAll && pClosedCnt > 0;
                    return (
                      <button
                        key={s}
                        type="button"
                        disabled={allClosed}
                        onClick={() => handleBulkTogglePair(d, s)}
                        title={
                          isMultiSelected
                            ? `${day}, ${s + 1}-para (${pClosedCnt}/${activeGroupIds.length} yopiq)`
                            : `${day}, ${s + 1}-para`
                        }
                        className={`py-0.5 rounded text-[10px] font-bold transition-colors ${pAll ? closed : pSome ? partial : open}`}
                      >
                        {s + 1}
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      </section>

      <section className={card}>
        <h3 className="font-bold">Fanlar va o&apos;qituvchilar</h3>
        <p className="text-xs text-muted-foreground mb-3">
          {isMultiSelected
            ? `Pastdagi forma orqali biriktirgan fan va o'qituvchi tanlangan ${activeGroupIds.length} ta guruhning barchasiga bir vaqtda qo'shiladi. Jadvalda hozircha "${group.name}" ko'rsatilgan.`
            : "Guruhga biriktirish shu yerda. O'qituvchining yopiq kuni (qizil) uning BARCHA guruhlariga ta'sir qiladi."}
        </p>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-muted-foreground">
                <th className="py-2 pr-2">Fan</th>
                <th className="py-2 pr-2">O&apos;qituvchi</th>
                <th className="py-2 pr-2">Haftasiga</th>
                <th className="py-2 pr-2">O&apos;qituvchi kunlari</th>
                <th />
              </tr>
            </thead>
            <tbody className="divide-y">
              {own.map((l) => {
                const isMultiTeacher = l.teacherIds.length > 1;
                const multiLabel = l.teacherIds
                  .map((tid) => teachers.find((x) => x.id === tid)?.name)
                  .filter(Boolean)
                  .join(', ');
                return (
                  <tr key={l.id} className="align-middle">
                    <td className="py-2 pr-2">{subjects.find((s) => s.id === l.subjectId)?.name || '?'}</td>
                    <td className="py-2 pr-2">
                      <select
                        className={`${field} w-full max-w-[260px]`}
                        value={isMultiTeacher ? MULTI_TEACHER_VALUE : (l.teacherIds[0] || '')}
                        onChange={(e) => {
                          const val = e.target.value;
                          if (!val || val === MULTI_TEACHER_VALUE) return;
                          if (val === EDIT_MULTI_VALUE) {
                            navigate('/lessons');
                            return;
                          }
                          updateLesson(l.id, { teacherIds: [val] });
                        }}
                      >
                        {isMultiTeacher && (
                          <option value={MULTI_TEACHER_VALUE}>{multiLabel || `${l.teacherIds.length} o'qituvchi`}</option>
                        )}
                        <option value="">Tanlang...</option>
                        {teachers.map((t) => (
                          <option key={t.id} value={t.id}>{t.name}</option>
                        ))}
                        {isMultiTeacher && (
                          <option value={EDIT_MULTI_VALUE}>+ Bir nechta o&apos;qituvchini tahrirlash...</option>
                        )}
                      </select>
                    </td>
                    <td className="py-2 pr-2">
                      <input
                        type="number"
                        min={1}
                        max={40}
                        className={`${field} w-20 min-w-[68px]`}
                        value={l.weeklyHours}
                        onChange={(e) => updateLesson(l.id, { weeklyHours: clampHours(e.target.value) })}
                      />
                    </td>
                    <td className="py-2 pr-2">
                      {l.teacherIds.map((tid) => (
                        <div key={tid} className="flex gap-0.5 mb-0.5 last:mb-0">
                          {SCHEDULE_DAY_SHORT.map((day, d) => (
                            <button
                              key={day}
                              type="button"
                              disabled={closedDays.includes(d)}
                              onClick={() => toggleTeacherBlockedDay(tid, d)}
                              title={`${teachers.find((t) => t.id === tid)?.name} — ${SCHEDULE_DAY_LABELS[d]}`}
                              className={`w-7 py-0.5 rounded text-[10px] font-bold ${(blockedTeacherDays[tid] || []).includes(d) ? closed : open} disabled:opacity-40`}
                            >
                              {day}
                            </button>
                          ))}
                        </div>
                      ))}
                    </td>
                    <td className="py-2 text-right">
                      {confirmId === l.id ? (
                        <button
                          type="button"
                          onClick={() => {
                            deleteLesson(l.id);
                            setConfirmId('');
                          }}
                          className="text-xs font-bold text-red-600 dark:text-rose-300"
                        >
                          O&apos;chirilsinmi?
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmId(l.id)}
                          title="O'chirish"
                          className="p-1 hover:text-red-600"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
              {own.length === 0 && (
                <tr>
                  <td colSpan={5} className="py-6 text-center text-muted-foreground">
                    Hali o&apos;qituvchi biriktirilmagan.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        <div className="flex flex-wrap gap-2 mt-3 pt-3 border-t border-border/60">
          <select className={field} value={subjectId} onChange={(e) => setSubjectId(e.target.value)}>
            <option value="">Fan...</option>
            {subjects.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
          <select className={field} value={teacherId} onChange={(e) => setTeacherId(e.target.value)}>
            <option value="">O&apos;qituvchi...</option>
            {teachers.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
          </select>
          <input
            type="number"
            min={1}
            max={40}
            className={`${field} w-20`}
            value={hours}
            onChange={(e) => setHours(clampHours(e.target.value))}
          />
          <button
            type="button"
            onClick={attach}
            disabled={!subjectId || !teacherId}
            className="inline-flex items-center gap-1 px-3.5 py-1.5 rounded-md bg-brand-600 hover:bg-brand-700 text-white text-sm font-semibold disabled:opacity-50"
          >
            <Plus className="w-4 h-4" />
            {isMultiSelected ? `${activeGroupIds.length} ta guruhga biriktirish` : 'Biriktirish'}
          </button>
        </div>
      </section>

      <PairTimesModal
        isOpen={showGroupTimesModal}
        onClose={() => setShowGroupTimesModal(false)}
        targetGroup={group}
      />
    </div>
  );
}
