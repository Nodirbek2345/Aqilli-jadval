import { UserCog, Users, LayoutTemplate, Network, Wand2, CalendarOff, Lock, Unlock } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { useDataStore } from '../../stores/useDataStore';
import { Plus, Trash2, ShieldAlert } from 'lucide-react';
import {
  SCHEDULE_DAY_LABELS,
  SCHEDULE_DAY_SHORT,
  countOpenSlotsForEntity,
  getNormalizedPairSlots,
  parseDayIndicesFromText,
  parseIntCsv,
  parseStrCsv,
} from '../../lib/scheduleConfig';

function GlobalClosedDaysBar({
  closedDays,
  onToggle,
}: {
  closedDays: number[];
  onToggle: (day: number) => void;
}) {
  return (
    <div className="mb-5 p-4 bg-card border rounded-xl shadow-sm flex flex-wrap items-center justify-between gap-3">
      <div className="flex items-center gap-2.5">
        <CalendarOff className="w-5 h-5 text-rose-500 shrink-0" />
        <div>
          <div className="text-sm font-bold text-slate-900 dark:text-white">
            Yopiq hafta kunlari (butun muassasa uchun)
          </div>
          <div className="text-xs text-slate-500 dark:text-slate-400">
            Bu tugmalar HAMMA guruhga ta&apos;sir qiladi. Bitta guruh yoki o&apos;qituvchi uchun pastdagi jadvaldan yoping
          </div>
        </div>
      </div>
      <div className="flex flex-wrap gap-1.5">
        {SCHEDULE_DAY_LABELS.map((label, dayIdx) => {
          const isClosed = closedDays.includes(dayIdx);
          return (
            <button
              key={label}
              type="button"
              onClick={() => onToggle(dayIdx)}
              title={`${label} — ${isClosed ? 'ochish uchun bosing' : 'yopish uchun bosing'}`}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold border transition-colors ${
                isClosed
                  ? 'bg-rose-100 border-rose-400 text-rose-700 dark:bg-rose-900/35 dark:border-rose-700 dark:text-rose-300'
                  : 'bg-emerald-50 border-emerald-300 text-emerald-700 dark:bg-emerald-900/20 dark:border-emerald-800 dark:text-emerald-300'
              }`}
            >
              {SCHEDULE_DAY_SHORT[dayIdx]} {isClosed ? '✕' : '✓'}
            </button>
          );
        })}
      </div>
    </div>
  );
}

export function TeacherConstraintsPage() {
  const {
    teachers,
    groups,
    lessons,
    constraints,
    pairSlots,
    closedDays,
    blockedTeacherDays,
    blockedTeacherPairs,
    toggleClosedDay,
    toggleTeacherBlockedDay,
    toggleTeacherBlockedPair,
    addConstraint,
    toggleConstraint,
    deleteConstraint,
  } = useDataStore(
    useShallow((s) => ({
      teachers: s.teachers,
      groups: s.groups,
      lessons: s.lessons,
      constraints: s.constraints,
      pairSlots: s.pairSlots,
      closedDays: s.closedDays,
      blockedTeacherDays: s.blockedTeacherDays,
      blockedTeacherPairs: s.blockedTeacherPairs,
      toggleClosedDay: s.toggleClosedDay,
      toggleTeacherBlockedDay: s.toggleTeacherBlockedDay,
      toggleTeacherBlockedPair: s.toggleTeacherBlockedPair,
      addConstraint: s.addConstraint,
      toggleConstraint: s.toggleConstraint,
      deleteConstraint: s.deleteConstraint,
    }))
  );

  // Matrix scope: '' = global (all groups), otherwise specific groupId (e.g. only 1-26)
  const [matrixGroupId, setMatrixGroupId] = useState<string>('');
  const [isAdding, setIsAdding] = useState(true);
  const [selectedTeacherIds, setSelectedTeacherIds] = useState<string[]>([]);
  const [teacherSearch, setTeacherSearch] = useState('');
  const [groupScope, setGroupScope] = useState<'all' | 'selected'>('selected');
  const [selectedGroupIds, setSelectedGroupIds] = useState<string[]>([]);
  const [groupSearch, setGroupSearch] = useState('');
  const [constraintType, setConstraintType] = useState<'teacher_unavailable' | 'max_hours_per_day'>('teacher_unavailable');
  const [selectedDays, setSelectedDays] = useState<number[]>([]);
  const [selectedSlots, setSelectedSlots] = useState<number[]>([]); // empty = butun kun
  const [shiftScope, setShiftScope] = useState<'both' | '1' | '2'>('both');
  const [maxPairsValue, setMaxPairsValue] = useState('3');
  const [notice, setNotice] = useState('');

  const pairCount = getNormalizedPairSlots(pairSlots).length;
  const groupNameById = useMemo(() => new Map(groups.map((g) => [g.id, g.name])), [groups]);
  const teacherNameById = useMemo(() => new Map(teachers.map((t) => [t.id, t.name])), [teachers]);

  const teacherHours = useMemo(() => {
    const map = new Map<string, number>();
    for (const l of lessons) {
      if (matrixGroupId && l.groupId !== matrixGroupId) continue;
      for (const tid of l.teacherIds) {
        map.set(tid, (map.get(tid) || 0) + l.weeklyHours);
      }
    }
    return map;
  }, [lessons, matrixGroupId]);

  const teacherConstraints = useMemo(
    () => constraints.filter((c) => c.type === 'teacher_unavailable' || c.type === 'max_hours_per_day'),
    [constraints]
  );

  // Map per-group active teacher_unavailable constraints for the selected matrixGroupId
  const groupSpecificConstraints = useMemo(() => {
    if (!matrixGroupId) return new Map<string, { fullDays: Set<number>; pairs: Set<string> }>();
    const map = new Map<string, { fullDays: Set<number>; pairs: Set<string> }>();
    for (const c of teacherConstraints) {
      if (!c.isActive || c.type !== 'teacher_unavailable' || !c.params?.teacherId) continue;
      const gids = parseStrCsv(c.params.groupIds);
      if (!gids.includes(matrixGroupId)) continue;
      const tid = c.params.teacherId;
      let entry = map.get(tid);
      if (!entry) {
        entry = { fullDays: new Set(), pairs: new Set() };
        map.set(tid, entry);
      }
      const explicitDays = parseIntCsv(c.params.days);
      const days = explicitDays.length > 0 ? explicitDays : parseDayIndicesFromText(c.params.value || '');
      const slots = parseIntCsv(c.params.slots);
      if (slots.length === 0) {
        for (const d of days) entry.fullDays.add(d);
      } else {
        for (const d of days) {
          for (const s of slots) entry.pairs.add(`${d}-${s}`);
        }
      }
    }
    return map;
  }, [teacherConstraints, matrixGroupId]);

  const filteredTeachers = useMemo(() => {
    const q = teacherSearch.trim().toLowerCase();
    if (!q) return teachers;
    return teachers.filter((t) => t.name.toLowerCase().includes(q));
  }, [teachers, teacherSearch]);

  const filteredGroups = useMemo(() => {
    const q = groupSearch.trim().toLowerCase();
    if (!q) return groups;
    return groups.filter((g) => g.name.toLowerCase().includes(q));
  }, [groups, groupSearch]);

  const toggleInList = (list: string[], id: string, setter: (v: string[]) => void) => {
    setter(list.includes(id) ? list.filter((x) => x !== id) : [...list, id]);
  };

  const toggleDayInForm = (d: number) => {
    setSelectedDays((prev) =>
      prev.includes(d) ? prev.filter((x) => x !== d) : [...prev, d].sort((a, b) => a - b)
    );
  };

  const toggleSlotInForm = (s: number) => {
    setSelectedSlots((prev) =>
      prev.includes(s) ? prev.filter((x) => x !== s) : [...prev, s].sort((a, b) => a - b)
    );
  };

  // Toggle a single teacher's day OR para strictly for matrixGroupId (without touching other groups!)
  const toggleGroupSpecificTeacherBlock = (teacherId: string, dayIdx: number, slotIdx: number | null) => {
    if (!matrixGroupId) return;
    const gName = groupNameById.get(matrixGroupId) || 'Guruh';
    const tName = teacherNameById.get(teacherId) || "O'qituvchi";

    const matching = teacherConstraints.filter((c) => {
      if (c.type !== 'teacher_unavailable' || c.params?.teacherId !== teacherId) return false;
      const gids = parseStrCsv(c.params.groupIds);
      if (gids.length !== 1 || gids[0] !== matrixGroupId) return false;
      const explicitDays = parseIntCsv(c.params.days);
      const days = explicitDays.length > 0 ? explicitDays : parseDayIndicesFromText(c.params.value || '');
      if (days.length !== 1 || days[0] !== dayIdx) return false;
      const slots = parseIntCsv(c.params.slots);
      if (slotIdx === null) return slots.length === 0;
      return slots.length === 1 && slots[0] === slotIdx;
    });

    if (matching.length > 0) {
      for (const m of matching) deleteConstraint(m.id);
      return;
    }

    const dayLabel = SCHEDULE_DAY_LABELS[dayIdx];
    const params: Record<string, string> = {
      teacherId,
      groupIds: matrixGroupId,
      days: String(dayIdx),
      value: dayLabel,
    };
    let desc = `${tName}: ${dayLabel} (butun kun) — faqat ${gName}`;
    if (slotIdx !== null) {
      params.slots = String(slotIdx);
      desc = `${tName}: ${dayLabel}, ${slotIdx + 1}-para — faqat ${gName}`;
    }
    addConstraint({
      name: `${tName} — ${dayLabel}${slotIdx !== null ? ` (${slotIdx + 1}p)` : ''} [${gName}]`,
      type: 'teacher_unavailable',
      description: desc,
      isActive: true,
      params,
    });
  };

  // Bulk-close/open a day for ALL teachers (global or ONLY for matrixGroupId)
  const bulkToggleDayAllTeachers = (dayIdx: number) => {
    if (teachers.length === 0) return;
    if (!matrixGroupId) {
      const allBlocked = teachers.every((t) => (blockedTeacherDays[t.id] || []).includes(dayIdx));
      for (const t of teachers) {
        const isBlocked = (blockedTeacherDays[t.id] || []).includes(dayIdx);
        if (allBlocked && isBlocked) toggleTeacherBlockedDay(t.id, dayIdx);
        else if (!allBlocked && !isBlocked) toggleTeacherBlockedDay(t.id, dayIdx);
      }
      return;
    }
    const allBlocked = teachers.every((t) => groupSpecificConstraints.get(t.id)?.fullDays.has(dayIdx));
    for (const t of teachers) {
      const isBlocked = Boolean(groupSpecificConstraints.get(t.id)?.fullDays.has(dayIdx));
      if (allBlocked && isBlocked) toggleGroupSpecificTeacherBlock(t.id, dayIdx, null);
      else if (!allBlocked && !isBlocked) toggleGroupSpecificTeacherBlock(t.id, dayIdx, null);
    }
  };

  const canSave =
    selectedTeacherIds.length > 0 &&
    (groupScope === 'all' || selectedGroupIds.length > 0) &&
    (constraintType === 'max_hours_per_day' ? Number(maxPairsValue) > 0 : selectedDays.length > 0);

  const handleAdd = () => {
    if (!canSave) return;
    const targetGroups = groupScope === 'selected' ? selectedGroupIds : [];
    const targetGroupNames = targetGroups.map((id) => groupNameById.get(id) || id).join(', ');
    const scopeSuffix = targetGroups.length > 0 ? ` — faqat ${targetGroupNames}` : ' — barcha guruhlar';
    const existingKeys = new Set(
      teacherConstraints.map((c) => `${c.type}|${c.params?.teacherId}|${c.params?.groupIds || ''}|${c.params?.days || ''}|${c.params?.slots || ''}|${c.params?.value || ''}`)
    );

    let added = 0;
    let skipped = 0;
    for (const tid of selectedTeacherIds) {
      const tName = teacherNameById.get(tid) || "O'qituvchi";
      if (constraintType === 'teacher_unavailable') {
        const daysLabel = selectedDays.map((d) => SCHEDULE_DAY_LABELS[d]).join(', ');
        const slotsLabel = selectedSlots.length > 0 ? `${selectedSlots.map((s) => `${s + 1}p`).join(', ')}` : 'butun kun';
        const shiftSuffix = shiftScope === '1' ? ' · 1-smena' : shiftScope === '2' ? ' · 2-smena' : '';
        const params: Record<string, string> = {
          teacherId: tid,
          days: selectedDays.join(','),
          value: daysLabel,
        };
        if (targetGroups.length > 0) params.groupIds = targetGroups.join(',');
        if (selectedSlots.length > 0) params.slots = selectedSlots.join(',');
        if (shiftScope === '1' || shiftScope === '2') params.shifts = shiftScope;

        const dupKey = `teacher_unavailable|${tid}|${params.groupIds || ''}|${params.shifts || ''}|${params.days}|${params.slots || ''}|${params.value}`;
        if (existingKeys.has(dupKey)) {
          skipped++;
          continue;
        }
        addConstraint({
          name: `${tName} — ${daysLabel}${selectedSlots.length > 0 ? ` (${slotsLabel})` : ''}${shiftSuffix}${targetGroups.length > 0 ? ` [${targetGroupNames}]` : ''}`,
          type: 'teacher_unavailable',
          description: `${tName}: ${daysLabel} (${slotsLabel})${shiftSuffix}${scopeSuffix}`,
          isActive: true,
          params,
        });
        added++;
      } else {
        const params: Record<string, string> = {
          teacherId: tid,
          value: String(maxPairsValue),
        };
        if (targetGroups.length > 0) params.groupIds = targetGroups.join(',');
        const dupKey = `max_hours_per_day|${tid}|${params.groupIds || ''}|||${params.value}`;
        if (existingKeys.has(dupKey)) {
          skipped++;
          continue;
        }
        addConstraint({
          name: `${tName} — Kunlik max ${maxPairsValue} para${targetGroups.length > 0 ? ` [${targetGroupNames}]` : ''}`,
          type: 'max_hours_per_day',
          description: `${tName}: kuniga max ${maxPairsValue} para${scopeSuffix}`,
          isActive: true,
          params,
        });
        added++;
      }
    }

    setNotice(
      added > 0
        ? `${added} ta qoida qo'shildi${skipped > 0 ? ` (${skipped} tasi allaqachon mavjud edi)` : ''}!`
        : 'Tanlangan qoida allaqachon mavjud.'
    );
    setTimeout(() => setNotice(''), 4000);
    setSelectedDays([]);
    setSelectedSlots([]);
  };

  const selectedGroupLabelList =
    groupScope === 'selected'
      ? selectedGroupIds.map((id) => groupNameById.get(id) || id)
      : [];
  const otherGroupsCount =
    groupScope === 'selected' ? Math.max(0, groups.length - selectedGroupIds.length) : 0;

  return (
    <div className="h-full flex flex-col p-4 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
        <div>
          <h2 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white flex items-center gap-2">
            <UserCog className="w-6 h-6 text-brand-500" />
            O&apos;qituvchi Qoidalari
          </h2>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
            O&apos;qituvchilarni barchasini yoki alohida tanlang, hafta kunlari va aynan qaysi guruh(lar)ga ta&apos;sir qilishini boshqaring
          </p>
        </div>
        <button
          type="button"
          onClick={() => setIsAdding((v) => !v)}
          className="px-4 py-2 bg-brand-600 hover:bg-brand-700 text-white font-medium rounded-lg transition-colors text-sm flex items-center gap-2 shadow-sm shadow-brand-500/20"
        >
          <Plus className="w-4 h-4" />
          {isAdding ? 'Panelni yashirish' : 'Yangi qoida'}
        </button>
      </div>

      <GlobalClosedDaysBar closedDays={closedDays} onToggle={toggleClosedDay} />

      {/* Smart Bulk & Per-Group Rule Builder */}
      {isAdding && (
        <div className="mb-6 p-5 bg-card border rounded-2xl shadow-sm space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/50 pb-3">
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                O&apos;qituvchi va guruh bo&apos;yicha kun/para yopish
              </h3>
              <p className="text-xs text-muted-foreground mt-0.5">
                Masalan: <strong>Rustamov R</strong> → faqat <strong>1-26</strong> guruhga → <strong>Dushanba, Seshanba</strong> yopiq (qolgan guruhlarga ta&apos;sir qilmaydi).
              </p>
            </div>
            {notice && (
              <span className="px-3 py-1 rounded-full text-xs font-bold bg-emerald-500/15 text-emerald-700 dark:text-emerald-200 border border-emerald-400/40">
                {notice}
              </span>
            )}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {/* 1. Teachers multi-select */}
            <div className="space-y-2 rounded-xl border border-border/60 bg-white/30 dark:bg-white/5 p-3">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <span className="text-xs font-bold text-slate-800 dark:text-slate-100">
                  1. O&apos;qituvchilar ({selectedTeacherIds.length}/{teachers.length})
                </span>
                <div className="flex items-center gap-2 text-xs">
                  <button
                    type="button"
                    onClick={() => setSelectedTeacherIds(teachers.map((t) => t.id))}
                    className="font-semibold text-brand-600 dark:text-blue-300 hover:underline"
                  >
                    Barchasini tanlash
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedTeacherIds([])}
                    className="font-semibold text-slate-500 hover:underline"
                  >
                    Bekor
                  </button>
                </div>
              </div>
              <input
                type="text"
                value={teacherSearch}
                onChange={(e) => setTeacherSearch(e.target.value)}
                placeholder="O'qituvchi qidirish..."
                className="w-full px-2.5 py-1.5 rounded-lg border text-xs"
              />
              <div className="max-h-40 overflow-y-auto space-y-1 pr-1">
                {filteredTeachers.map((t) => {
                  const checked = selectedTeacherIds.includes(t.id);
                  return (
                    <label
                      key={t.id}
                      className={`flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-xs cursor-pointer transition-colors ${
                        checked ? 'bg-brand-500/15 border border-brand-400/40 font-semibold' : 'hover:bg-muted/50 border border-transparent'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleInList(selectedTeacherIds, t.id, setSelectedTeacherIds)}
                        className="rounded border-slate-300 text-brand-600"
                      />
                      <span>{t.name}</span>
                    </label>
                  );
                })}
              </div>
            </div>

            {/* 2. Target Groups selector */}
            <div className="space-y-2 rounded-xl border border-border/60 bg-white/30 dark:bg-white/5 p-3">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <span className="text-xs font-bold text-slate-800 dark:text-slate-100">
                  2. Qaysi guruh(lar)ga ta&apos;sir qiladi
                </span>
                <div className="inline-flex rounded-lg border border-border/70 overflow-hidden text-[11px]">
                  <button
                    type="button"
                    onClick={() => setGroupScope('selected')}
                    className={`px-2.5 py-1 font-bold ${
                      groupScope === 'selected' ? 'bg-brand-600 text-white' : 'bg-card hover:bg-muted'
                    }`}
                  >
                    Alohida ({selectedGroupIds.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setGroupScope('all')}
                    className={`px-2.5 py-1 font-bold border-l border-border/60 ${
                      groupScope === 'all' ? 'bg-slate-800 text-white dark:bg-white dark:text-slate-900' : 'bg-card hover:bg-muted'
                    }`}
                  >
                    Barcha ({groups.length})
                  </button>
                </div>
              </div>

              {groupScope === 'all' ? (
                <div className="h-44 flex items-center justify-center text-center text-xs text-muted-foreground rounded-lg border border-dashed border-border/70 p-4">
                  Tanlangan o&apos;qituvchi(lar) barcha <strong>{groups.length}</strong> ta guruh uchun yopiladi.
                </div>
              ) : (
                <>
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      value={groupSearch}
                      onChange={(e) => setGroupSearch(e.target.value)}
                      placeholder="Guruh qidirish... (masalan: 1-26)"
                      className="flex-1 px-2.5 py-1.5 rounded-lg border text-xs"
                    />
                    <button
                      type="button"
                      onClick={() => setSelectedGroupIds(groups.map((g) => g.id))}
                      className="text-xs font-semibold text-brand-600 dark:text-blue-300 hover:underline whitespace-nowrap"
                    >
                      Barchasi
                    </button>
                    <button
                      type="button"
                      onClick={() => setSelectedGroupIds([])}
                      className="text-xs font-semibold text-slate-500 hover:underline whitespace-nowrap"
                    >
                      Tozalash
                    </button>
                  </div>
                  <div className="max-h-36 overflow-y-auto space-y-1 pr-1">
                    {filteredGroups.map((g) => {
                      const checked = selectedGroupIds.includes(g.id);
                      return (
                        <label
                          key={g.id}
                          className={`flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-xs cursor-pointer transition-colors ${
                            checked ? 'bg-sky-500/15 border border-sky-400/50 font-semibold' : 'hover:bg-muted/50 border border-transparent'
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleInList(selectedGroupIds, g.id, setSelectedGroupIds)}
                            className="rounded border-slate-300 text-sky-600"
                          />
                          <span>{g.name}</span>
                        </label>
                      );
                    })}
                  </div>
                </>
              )}
            </div>
          </div>

          {/* 3. Automatic Weekday & Para Picker */}
          <div className="rounded-xl border border-border/60 bg-white/30 dark:bg-white/5 p-3.5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-xs font-bold text-slate-800 dark:text-slate-100">3. Qoida turi:</span>
                <select
                  value={constraintType}
                  onChange={(e) => setConstraintType(e.target.value as 'teacher_unavailable' | 'max_hours_per_day')}
                  className="bg-background border border-input rounded-lg px-2.5 py-1 text-xs font-semibold"
                >
                  <option value="teacher_unavailable">Ishlamaydigan kunlar / paralar (yopish)</option>
                  <option value="max_hours_per_day">Kunlik maksimal para</option>
                </select>
              </div>
              {constraintType === 'teacher_unavailable' && (
                <div className="flex items-center gap-2 text-xs">
                  <button
                    type="button"
                    onClick={() => setSelectedDays([0, 1, 2, 3, 4, 5].filter((d) => !closedDays.includes(d)))}
                    className="font-semibold text-brand-600 dark:text-blue-300 hover:underline"
                  >
                    Hamma kunlar
                  </button>
                  <button
                    type="button"
                    onClick={() => { setSelectedDays([]); setSelectedSlots([]); }}
                    className="font-semibold text-slate-500 hover:underline"
                  >
                    Tozalash
                  </button>
                </div>
              )}
            </div>

            {constraintType === 'teacher_unavailable' ? (
              <div className="space-y-2.5">
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">
                  {SCHEDULE_DAY_LABELS.map((label, dIdx) => {
                    const isGlobalClosed = closedDays.includes(dIdx);
                    const active = selectedDays.includes(dIdx);
                    return (
                      <button
                        key={label}
                        type="button"
                        disabled={isGlobalClosed}
                        onClick={() => toggleDayInForm(dIdx)}
                        className={`px-3 py-2 rounded-xl border text-xs font-bold transition-colors ${
                          isGlobalClosed
                            ? 'opacity-40 cursor-not-allowed border-dashed border-slate-400'
                            : active
                              ? 'bg-rose-600 text-white border-rose-600 shadow-sm'
                              : 'bg-card hover:border-rose-400 text-slate-700 dark:text-slate-200 border-border'
                        }`}
                      >
                        {label}
                        {isGlobalClosed && <span className="block text-[9px] font-medium">Global yopiq</span>}
                      </button>
                    );
                  })}
                </div>

                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <span className="text-[11px] font-semibold text-muted-foreground">Paralar (ixtiyoriy):</span>
                  <button
                    type="button"
                    onClick={() => setSelectedSlots([])}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border ${
                      selectedSlots.length === 0
                        ? 'bg-rose-600 text-white border-rose-600'
                        : 'bg-card border-border text-muted-foreground hover:bg-muted'
                    }`}
                  >
                    Butun kun
                  </button>
                  {Array.from({ length: pairCount }).map((_, sIdx) => {
                    const active = selectedSlots.includes(sIdx);
                    return (
                      <button
                        key={sIdx}
                        type="button"
                        onClick={() => toggleSlotInForm(sIdx)}
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border ${
                          active
                            ? 'bg-rose-600 text-white border-rose-600'
                            : 'bg-card border-border text-slate-700 dark:text-slate-200 hover:border-rose-400'
                        }`}
                      >
                        {sIdx + 1}-para
                      </button>
                    );
                  })}
                </div>
                <div className="flex flex-wrap items-center gap-1.5 pt-1">
                  <span className="text-[11px] font-semibold text-muted-foreground mr-1">Smena:</span>
                  {([
                    { id: 'both', label: 'Ikkala smena' },
                    { id: '1', label: '1-smena' },
                    { id: '2', label: '2-smena' },
                  ] as const).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setShiftScope(opt.id)}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border ${
                        shiftScope === opt.id
                          ? 'bg-indigo-600 text-white border-indigo-600'
                          : 'bg-card border-border text-slate-700 dark:text-slate-200 hover:border-indigo-400'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              <div className="flex items-center gap-2">
                <span className="text-xs font-medium text-muted-foreground">Kunlik max para soni:</span>
                <input
                  type="number"
                  min={1}
                  max={pairCount}
                  value={maxPairsValue}
                  onChange={(e) => setMaxPairsValue(e.target.value)}
                  className="w-24 bg-background border border-input rounded-lg px-3 py-1.5 text-sm font-bold"
                />
              </div>
            )}
          </div>

          {/* Live Summary & Save */}
          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <div className="text-xs text-slate-700 dark:text-slate-200">
              {selectedTeacherIds.length === 0 ? (
                <span className="text-muted-foreground">Avval kamida 1 ta o&apos;qituvchini tanlang.</span>
              ) : groupScope === 'selected' && selectedGroupIds.length === 0 ? (
                <span className="text-amber-700 dark:text-amber-300 font-medium">Kamida 1 ta guruhni tanlang yoki &laquo;Barcha&raquo; ni bosing.</span>
              ) : constraintType === 'teacher_unavailable' && selectedDays.length === 0 ? (
                <span className="text-amber-700 dark:text-amber-300 font-medium">Yopiladigan hafta kun(lar)ini tanlang.</span>
              ) : (
                <span>
                  <strong>{selectedTeacherIds.length}</strong> ta o&apos;qituvchi →{' '}
                  <strong>
                    {groupScope === 'all'
                      ? `barcha ${groups.length} ta guruhga`
                      : `faqat ${selectedGroupLabelList.slice(0, 4).join(', ')}${selectedGroupLabelList.length > 4 ? ` va yana ${selectedGroupLabelList.length - 4} ta` : ''}`}
                  </strong>{' '}
                  ·{' '}
                  {constraintType === 'teacher_unavailable' ? (
                    <>
                      <strong>{selectedDays.map((d) => SCHEDULE_DAY_SHORT[d]).join(', ')}</strong>{' '}
                      ({selectedSlots.length > 0 ? selectedSlots.map((s) => `${s + 1}p`).join(', ') : 'butun kun'}) yopiladi
                      {otherGroupsCount > 0 && (
                        <span className="text-emerald-700 dark:text-emerald-300 font-semibold">
                          {' '}· qolgan {otherGroupsCount} ta guruhga ta&apos;sir qilmaydi!
                        </span>
                      )}
                    </>
                  ) : (
                    <>kuniga max <strong>{maxPairsValue}</strong> para</>
                  )}
                </span>
              )}
            </div>
            <button
              type="button"
              onClick={handleAdd}
              disabled={!canSave}
              className="px-6 py-2.5 bg-brand-600 hover:bg-brand-700 text-white font-bold rounded-xl transition-colors text-sm disabled:opacity-50 shadow-sm shrink-0"
            >
              Saqlash
            </button>
          </div>
        </div>
      )}

      {/* Teacher × Day / Para Lock Matrix (supports GLOBAL or single-group scope!) */}
      {teachers.length > 0 && (
        <div className="mb-6 bg-card border rounded-xl shadow-sm overflow-hidden">
          <div className="px-5 py-3.5 border-b bg-muted/40 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <Lock className="w-4 h-4 text-brand-500" />
                O&apos;qituvchi kunlari va paralarini yopish jadvali
              </h3>
              <p className="text-xs text-muted-foreground mt-0.5">
                {matrixGroupId
                  ? `Faqat «${groupNameById.get(matrixGroupId) || 'Guruh'}» uchun yopish rejimi — qolgan guruhlarga ta'sir qilmaydi!`
                  : `Umumiy rejim: barcha guruhlarga ta'sir qiladi. Bitta guruh uchun o'ngdan guruhni tanlang.`}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <label className="text-xs font-semibold text-muted-foreground">Ta&apos;sir doirasi:</label>
              <select
                value={matrixGroupId}
                onChange={(e) => setMatrixGroupId(e.target.value)}
                className="bg-background border border-input rounded-lg px-2.5 py-1.5 text-xs font-bold min-w-[200px]"
              >
                <option value="">Umumiy (barcha guruhlar)</option>
                {groups.map((g) => (
                  <option key={g.id} value={g.id}>
                    Faqat: {g.name}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs border-collapse min-w-[780px]">
              <thead>
                <tr className="bg-muted/30">
                  <th className="text-left px-4 py-2.5 font-semibold border-b border-r min-w-[180px]">O&apos;qituvchi</th>
                  <th className="text-center px-2 py-2.5 font-semibold border-b border-r w-28">
                    {matrixGroupId ? 'Shu guruh' : 'Ochiq / Yuklama'}
                  </th>
                  {SCHEDULE_DAY_LABELS.map((day, dIdx) => {
                    const globalClosed = closedDays.includes(dIdx);
                    return (
                      <th key={day} className={`text-center px-2 py-1.5 font-semibold border-b border-r ${globalClosed ? 'bg-slate-100 dark:bg-slate-800/80 text-slate-400 line-through' : ''}`}>
                        <div>{day}</div>
                        {!globalClosed && (
                          <button
                            type="button"
                            onClick={() => bulkToggleDayAllTeachers(dIdx)}
                            title={`${day} — barcha o'qituvchilar uchun yopish/ochish`}
                            className="mt-0.5 text-[9px] font-bold text-brand-600 dark:text-blue-300 hover:underline"
                          >
                            Barchasini yop/och
                          </button>
                        )}
                      </th>
                    );
                  })}
                </tr>
              </thead>
              <tbody className="divide-y">
                {teachers.map((t) => {
                  const load = teacherHours.get(t.id) || 0;
                  const openCount = countOpenSlotsForEntity({
                    entityId: t.id,
                    blockedDays: blockedTeacherDays,
                    blockedPairs: blockedTeacherPairs,
                    closedDays,
                    pairCount,
                  });
                  const overloaded = !matrixGroupId && load > openCount;
                  const dayBlocks = new Set(blockedTeacherDays[t.id] || []);
                  const pairBlocks = new Set(blockedTeacherPairs[t.id] || []);
                  const gSpec = groupSpecificConstraints.get(t.id);

                  return (
                    <tr key={t.id} className="hover:bg-muted/20">
                      <td className="px-4 py-2 font-medium border-r">{t.name}</td>
                      <td className={`px-2 py-2 text-center border-r font-bold tabular-nums ${overloaded ? 'text-red-600 bg-red-50/70 dark:bg-red-900/20' : 'text-emerald-700 dark:text-emerald-400'}`}>
                        {matrixGroupId ? `${load}p` : `${openCount}p / ${load}p`}
                        {overloaded && <div className="text-[10px] font-semibold">Yetarli emas!</div>}
                      </td>
                      {SCHEDULE_DAY_LABELS.map((day, dIdx) => {
                        const globalClosed = closedDays.includes(dIdx);
                        const globalTeacherDayClosed = dayBlocks.has(dIdx);
                        const groupDayClosed = Boolean(matrixGroupId && gSpec?.fullDays.has(dIdx));
                        const wholeClosed = globalTeacherDayClosed || groupDayClosed;
                        return (
                          <td
                            key={day}
                            className={`px-1.5 py-1.5 border-r align-middle ${globalClosed ? 'bg-slate-100/80 dark:bg-slate-800/60' : ''}`}
                          >
                            {globalClosed ? (
                              <div className="text-[10px] text-center text-slate-400 font-medium">Yopiq kun</div>
                            ) : (
                              <div className="flex flex-col gap-1">
                                <button
                                  type="button"
                                  disabled={Boolean(matrixGroupId && globalTeacherDayClosed)}
                                  onClick={() =>
                                    matrixGroupId
                                      ? toggleGroupSpecificTeacherBlock(t.id, dIdx, null)
                                      : toggleTeacherBlockedDay(t.id, dIdx)
                                  }
                                  className={`w-full py-0.5 rounded text-[10px] font-bold flex items-center justify-center gap-1 transition-colors ${
                                    groupDayClosed
                                      ? 'bg-sky-600 text-white hover:bg-sky-700'
                                      : globalTeacherDayClosed
                                        ? 'bg-rose-500 text-white hover:bg-rose-600'
                                        : 'bg-emerald-50 text-emerald-700 border border-emerald-200 hover:bg-emerald-100 dark:bg-emerald-900/20 dark:border-emerald-800 dark:text-emerald-300'
                                  } ${matrixGroupId && globalTeacherDayClosed ? 'opacity-70 cursor-not-allowed' : ''}`}
                                >
                                  {wholeClosed ? <Lock className="w-2.5 h-2.5" /> : <Unlock className="w-2.5 h-2.5" />}
                                  {groupDayClosed ? 'Guruhda yopiq' : globalTeacherDayClosed ? 'Yopiq' : 'Kun ochiq'}
                                </button>
                                <div className="grid grid-cols-4 gap-0.5">
                                  {Array.from({ length: pairCount }).map((_, sIdx) => {
                                    const gPairClosed = Boolean(matrixGroupId && gSpec?.pairs.has(`${dIdx}-${sIdx}`));
                                    const globalPairClosed = pairBlocks.has(`${dIdx}-${sIdx}`);
                                    const pBlocked = wholeClosed || globalPairClosed || gPairClosed;
                                    return (
                                      <button
                                        key={sIdx}
                                        type="button"
                                        disabled={wholeClosed || Boolean(matrixGroupId && globalPairClosed)}
                                        onClick={() =>
                                          matrixGroupId
                                            ? toggleGroupSpecificTeacherBlock(t.id, dIdx, sIdx)
                                            : toggleTeacherBlockedPair(t.id, dIdx, sIdx)
                                        }
                                        title={`${t.name} — ${day}, ${sIdx + 1}-para${matrixGroupId ? ` (faqat ${groupNameById.get(matrixGroupId)})` : ''}`}
                                        className={`py-0.5 rounded text-[9px] font-bold transition-colors ${
                                          gPairClosed
                                            ? 'bg-sky-600 text-white'
                                            : pBlocked
                                              ? 'bg-rose-500/85 text-white'
                                              : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-emerald-100'
                                        } ${wholeClosed || (matrixGroupId && globalPairClosed) ? 'opacity-60 cursor-not-allowed' : ''}`}
                                      >
                                        {sIdx + 1}p
                                      </button>
                                    );
                                  })}
                                </div>
                              </div>
                            )}
                          </td>
                        );
                      })}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <div className="flex-1 bg-card border rounded-xl shadow-sm overflow-hidden flex flex-col">
        <div className="overflow-auto flex-1 p-0">
          <table className="w-full text-left text-sm whitespace-nowrap">
            <thead className="bg-muted sticky top-0 z-10">
              <tr>
                <th className="px-6 py-3.5 font-medium text-muted-foreground w-12">Status</th>
                <th className="px-6 py-3.5 font-medium text-muted-foreground">Qoida nomi</th>
                <th className="px-6 py-3.5 font-medium text-muted-foreground">Ta&apos;sir doirasi</th>
                <th className="px-6 py-3.5 font-medium text-muted-foreground">Tavsif</th>
                <th className="px-6 py-3.5 font-medium text-muted-foreground text-right">Amallar</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {teacherConstraints.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-6 py-12 text-center text-muted-foreground">
                    <ShieldAlert className="w-12 h-12 text-slate-300 mx-auto mb-3" />
                    O&apos;qituvchilar uchun qoidalar o&apos;rnatilmagan.
                  </td>
                </tr>
              ) : (
                teacherConstraints.map((c) => {
                  const gids = parseStrCsv(c.params?.groupIds);
                  const scopeNames = gids.map((id) => groupNameById.get(id) || id);
                  return (
                    <tr key={c.id} className="hover:bg-muted/30 transition-colors group">
                      <td className="px-6 py-3.5">
                        <label className="relative inline-flex items-center cursor-pointer">
                          <input type="checkbox" checked={c.isActive} onChange={() => toggleConstraint(c.id)} className="sr-only peer" />
                          <div className="w-9 h-5 bg-slate-200 peer-focus:outline-none rounded-full peer dark:bg-slate-700 peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-brand-500"></div>
                        </label>
                      </td>
                      <td className="px-6 py-3.5">
                        <div className="font-medium text-foreground">{c.name}</div>
                        <div className="text-xs text-muted-foreground mt-0.5">{c.type === 'max_hours_per_day' ? 'Kunlik limit' : 'Vaqt cheklovi'}</div>
                      </td>
                      <td className="px-6 py-3.5">
                        {gids.length > 0 ? (
                          <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-bold bg-sky-500/15 text-sky-700 dark:text-sky-200 border border-sky-400/40">
                            Faqat: {scopeNames.join(', ')}
                          </span>
                        ) : (
                          <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold bg-slate-500/15 text-slate-600 dark:text-slate-300 border border-border/50">
                            Barcha guruhlar
                          </span>
                        )}
                      </td>
                      <td className="px-6 py-3.5 text-muted-foreground">
                        {c.description}
                      </td>
                      <td className="px-6 py-3.5 text-right">
                        <button
                          onClick={() => deleteConstraint(c.id)}
                          className="p-2 text-slate-400 hover:text-red-500 hover:bg-red-50 dark:hover:bg-red-900/20 rounded-md transition-colors"
                          title="O'chirish"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
export function GroupConstraintsPage() {
  const {
    groups, lessons, constraints, pairSlots, closedDays, blockedGroupDays, blockedGroupPairs,
    toggleClosedDay, toggleGroupBlockedDay, toggleGroupBlockedPair,
    addConstraint, toggleConstraint, deleteConstraint,
  } = useDataStore(
    useShallow((s) => ({
      groups: s.groups,
      lessons: s.lessons,
      constraints: s.constraints,
      pairSlots: s.pairSlots,
      closedDays: s.closedDays,
      blockedGroupDays: s.blockedGroupDays,
      blockedGroupPairs: s.blockedGroupPairs,
      toggleClosedDay: s.toggleClosedDay,
      toggleGroupBlockedDay: s.toggleGroupBlockedDay,
      toggleGroupBlockedPair: s.toggleGroupBlockedPair,
      addConstraint: s.addConstraint,
      toggleConstraint: s.toggleConstraint,
      deleteConstraint: s.deleteConstraint,
    }))
  );
  const pairCount = getNormalizedPairSlots(pairSlots).length;
  const [isAdding, setIsAdding] = useState(false);
  const [selectedGroup, setSelectedGroup] = useState('');
  const [constraintType, setConstraintType] = useState('no_gaps');
  const [paramValue, setParamValue] = useState('');

  const groupConstraints = constraints.filter(c => c.type === 'no_gaps' || (c.type === 'max_hours_per_day' && c.params?.groupId));

  const handleAdd = () => {
    if (!selectedGroup) return;
    
    const group = groups.find(g => g.id === selectedGroup);
    const typeLabel = constraintType === 'no_gaps' ? "Fortochka (bo'shliq) bo'lmasligi" : 'Kunlik maksimal dars';
    
    addConstraint({
      name: `${group?.name} - ${typeLabel}`,
      type: constraintType as any,
      description: `${group?.name} uchun qoida: ${typeLabel} ${paramValue ? `(${paramValue})` : ''}`,
      isActive: true,
      params: {
        groupId: selectedGroup,
        value: paramValue
      }
    });
    
    setIsAdding(false);
    setSelectedGroup('');
    setParamValue('');
  };

  return (
    <div className="h-full overflow-y-auto flex flex-col p-6 animate-in fade-in zoom-in duration-500">
      <div className="flex items-center justify-between mb-6">
        <div>
          <h2 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white flex items-center gap-2">
            <Users className="w-6 h-6 text-brand-500" />
            Guruh Qoidalari
          </h2>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
            Sinflar va guruhlar uchun oyna (fortochka) qoidalari va limitlari
          </p>
        </div>
        <button 
          onClick={() => setIsAdding(!isAdding)}
          className="px-4 py-2 bg-brand-600 hover:bg-brand-700 text-white font-medium rounded-lg transition-colors text-sm flex items-center gap-2 shadow-sm shadow-brand-500/20"
        >
          <Plus className="w-4 h-4" />
          Yangi qoida
        </button>
      </div>

      <GlobalClosedDaysBar closedDays={closedDays} onToggle={toggleClosedDay} />

      {/* Guruh × Kun / Para yopish jadvali */}
      {groups.length > 0 && (
        <div className="mb-6 bg-card border rounded-xl shadow-sm overflow-x-auto">
          <table className="w-full text-xs border-collapse min-w-[780px]">
            <thead>
              <tr className="bg-muted/30">
                <th className="text-left px-4 py-2.5 font-semibold border-b border-r min-w-[140px]">Guruh</th>
                <th className="px-2 py-2.5 font-semibold border-b border-r w-28">Ochiq / Yuklama</th>
                {SCHEDULE_DAY_LABELS.map((day, dIdx) => (
                  <th key={day} className={`px-2 py-2 font-semibold border-b border-r ${closedDays.includes(dIdx) ? 'text-slate-400 line-through' : ''}`}>
                    {day}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y">
              {groups.map((g) => {
                const load = lessons.reduce((sum, l) => sum + (l.groupId === g.id ? l.weeklyHours : 0), 0);
                const open = countOpenSlotsForEntity({
                  entityId: g.id,
                  blockedDays: blockedGroupDays,
                  blockedPairs: blockedGroupPairs,
                  closedDays,
                  pairCount,
                });
                const dayBlocks = new Set(blockedGroupDays[g.id] || []);
                const pairBlocks = new Set(blockedGroupPairs[g.id] || []);
                return (
                  <tr key={g.id}>
                    <td className="px-4 py-2 font-medium border-r">{g.name}</td>
                    <td className={`px-2 py-2 text-center border-r font-bold tabular-nums ${load > open ? 'text-red-600' : 'text-emerald-700 dark:text-emerald-400'}`}>
                      {open}p / {load}p
                      {load > open && <div className="text-[10px] font-semibold">Yetarli emas!</div>}
                    </td>
                    {SCHEDULE_DAY_LABELS.map((day, dIdx) => {
                      if (closedDays.includes(dIdx)) {
                        return <td key={day} className="border-r text-center text-[10px] text-slate-400">Yopiq kun</td>;
                      }
                      const whole = dayBlocks.has(dIdx);
                      return (
                        <td key={day} className="px-1.5 py-1.5 border-r">
                          <button
                            type="button"
                            onClick={() => toggleGroupBlockedDay(g.id, dIdx)}
                            className={`w-full mb-1 py-0.5 rounded text-[10px] font-bold ${whole ? 'bg-rose-500 text-white' : 'bg-emerald-50 text-emerald-700 border border-emerald-200 dark:bg-emerald-900/20 dark:border-emerald-800 dark:text-emerald-300'}`}
                          >
                            {whole ? 'Yopiq' : 'Kun ochiq'}
                          </button>
                          <div className="grid grid-cols-4 gap-0.5">
                            {Array.from({ length: pairCount }).map((_, sIdx) => (
                              <button
                                key={sIdx}
                                type="button"
                                disabled={whole}
                                title={`${g.name} — ${day}, ${sIdx + 1}-para`}
                                onClick={() => toggleGroupBlockedPair(g.id, dIdx, sIdx)}
                                className={`py-0.5 rounded text-[9px] font-bold ${whole || pairBlocks.has(`${dIdx}-${sIdx}`) ? 'bg-rose-500/85 text-white' : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'}`}
                              >
                                {sIdx + 1}p
                              </button>
                            ))}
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

      {isAdding && (
        <div className="mb-6 p-5 bg-card border rounded-xl shadow-sm flex flex-col md:flex-row gap-4 items-end animate-in slide-in-from-top-2">
          <div className="flex-1 w-full">
            <label className="block text-xs font-medium text-muted-foreground mb-1">Sinf / Guruh</label>
            <select 
              value={selectedGroup}
              onChange={(e) => setSelectedGroup(e.target.value)}
              className="w-full bg-background border border-input rounded-md px-3 py-2 text-sm focus:outline-none focus:ring-1 focus:ring-brand-500"
            >
              <option value="">Guruhni tanlang...</option>
              {groups.map(g => (
                <option key={g.id} value={g.id}>{g.name}</option>
              ))}
            </select>
          </div>
          <div className="flex-1 w-full">
            <label className="block text-xs font-medium text-muted-foreground mb-1">Qoida turi</label>
            <select 
              value={constraintType}
              onChange={(e) => setConstraintType(e.target.value)}
              className="w-full bg-background border border-input rounded-md px-3 py-2 text-sm focus:outline-none focus:ring-1 focus:ring-brand-500"
            >
              <option value="no_gaps">Oyna (Fortochka) bo'lmasin</option>
              <option value="max_hours_per_day">Kunlik maksimal dars</option>
            </select>
          </div>
          {constraintType === 'max_hours_per_day' && (
            <div className="flex-1 w-full animate-in fade-in">
              <label className="block text-xs font-medium text-muted-foreground mb-1">Para soni</label>
              <input 
                type="text"
                value={paramValue}
                onChange={(e) => setParamValue(e.target.value)}
                placeholder="Masalan: 4"
                className="w-full bg-background border border-input rounded-md px-3 py-2 text-sm focus:outline-none focus:ring-1 focus:ring-brand-500"
              />
            </div>
          )}
          <button 
            onClick={handleAdd}
            disabled={!selectedGroup || (constraintType === 'max_hours_per_day' && !paramValue)}
            className="px-6 py-2 bg-slate-900 dark:bg-white text-white dark:text-slate-900 font-medium rounded-lg transition-colors text-sm disabled:opacity-50 h-[38px]"
          >
            Saqlash
          </button>
        </div>
      )}

      <div className="flex-1 bg-card border rounded-xl shadow-sm overflow-hidden flex flex-col">
        <div className="overflow-auto flex-1 p-0">
          <table className="w-full text-left text-sm whitespace-nowrap">
            <thead className="bg-muted sticky top-0 z-10">
              <tr>
                <th className="px-6 py-4 font-medium text-muted-foreground w-12">Status</th>
                <th className="px-6 py-4 font-medium text-muted-foreground">Qoida nomi</th>
                <th className="px-6 py-4 font-medium text-muted-foreground">Tavsif</th>
                <th className="px-6 py-4 font-medium text-muted-foreground text-right">Amallar</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {groupConstraints.length === 0 ? (
                <tr>
                  <td colSpan={4} className="px-6 py-12 text-center text-muted-foreground">
                    <ShieldAlert className="w-12 h-12 text-slate-300 mx-auto mb-3" />
                    Guruhlar uchun qoidalar o'rnatilmagan.
                  </td>
                </tr>
              ) : (
                groupConstraints.map((c) => (
                  <tr key={c.id} className="hover:bg-muted/30 transition-colors group">
                    <td className="px-6 py-4">
                      <label className="relative inline-flex items-center cursor-pointer">
                        <input type="checkbox" checked={c.isActive} onChange={() => toggleConstraint(c.id)} className="sr-only peer" />
                        <div className="w-9 h-5 bg-slate-200 peer-focus:outline-none rounded-full peer dark:bg-slate-700 peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-brand-500"></div>
                      </label>
                    </td>
                    <td className="px-6 py-4">
                      <div className="font-medium text-foreground">{c.name}</div>
                      <div className="text-xs text-muted-foreground mt-0.5">{c.type === 'no_gaps' ? "Fortochka bo'lmasligi" : 'Kunlik limit'}</div>
                    </td>
                    <td className="px-6 py-4 text-muted-foreground">
                      {c.description}
                    </td>
                    <td className="px-6 py-4 text-right">
                      <button 
                        onClick={() => deleteConstraint(c.id)}
                        className="p-2 text-slate-400 hover:text-red-500 hover:bg-red-50 dark:hover:bg-red-900/20 rounded-md transition-colors"
                        title="O'chirish"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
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
export function RoomConstraintsPage() {
  const { rooms, subjects, constraints, addConstraint, toggleConstraint, deleteConstraint } = useDataStore(
    useShallow((s) => ({
      rooms: s.rooms,
      subjects: s.subjects,
      constraints: s.constraints,
      addConstraint: s.addConstraint,
      toggleConstraint: s.toggleConstraint,
      deleteConstraint: s.deleteConstraint,
    }))
  );
  const [isAdding, setIsAdding] = useState(false);
  const [selectedRoom, setSelectedRoom] = useState('');
  const [selectedSubject, setSelectedSubject] = useState('');

  const roomConstraints = constraints.filter(c => c.type === 'room_preference' || (c.type === 'custom' && c.params?.roomId));

  const handleAdd = () => {
    if (!selectedRoom || !selectedSubject) return;
    
    const room = rooms.find(r => r.id === selectedRoom);
    const subject = subjects.find(s => s.id === selectedSubject);
    
    addConstraint({
      name: `${subject?.name} faqat ${room?.name} da`,
      type: 'room_preference',
      description: `${subject?.name} fani darslari faqat ${room?.name} xonasida o'tilishi shart qilib belgilandi.`,
      isActive: true,
      params: {
        roomId: selectedRoom,
        subjectId: selectedSubject
      }
    });
    
    setIsAdding(false);
    setSelectedRoom('');
    setSelectedSubject('');
  };

  return (
    <div className="h-full flex flex-col p-6 animate-in fade-in zoom-in duration-500">
      <div className="flex items-center justify-between mb-6">
        <div>
          <h2 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white flex items-center gap-2">
            <LayoutTemplate className="w-6 h-6 text-brand-500" />
            Xona Cheklovlari
          </h2>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
            Darslarni o'ziga xos xonalarga biriktirish qoidalari
          </p>
        </div>
        <button 
          onClick={() => setIsAdding(!isAdding)}
          className="px-4 py-2 bg-brand-600 hover:bg-brand-700 text-white font-medium rounded-lg transition-colors text-sm flex items-center gap-2 shadow-sm shadow-brand-500/20"
        >
          <Plus className="w-4 h-4" />
          Yangi qoida
        </button>
      </div>

      {isAdding && (
        <div className="mb-6 p-5 bg-card border rounded-xl shadow-sm flex flex-col md:flex-row gap-4 items-end animate-in slide-in-from-top-2">
          <div className="flex-1 w-full">
            <label className="block text-xs font-medium text-muted-foreground mb-1">Fan</label>
            <select 
              value={selectedSubject}
              onChange={(e) => setSelectedSubject(e.target.value)}
              className="w-full bg-background border border-input rounded-md px-3 py-2 text-sm focus:outline-none focus:ring-1 focus:ring-brand-500"
            >
              <option value="">Fanni tanlang...</option>
              {subjects.map(s => (
                <option key={s.id} value={s.id}>{s.name}</option>
              ))}
            </select>
          </div>
          <div className="flex-1 w-full">
            <label className="block text-xs font-medium text-muted-foreground mb-1">Xona (qaysi xonada o'tilsin?)</label>
            <select 
              value={selectedRoom}
              onChange={(e) => setSelectedRoom(e.target.value)}
              className="w-full bg-background border border-input rounded-md px-3 py-2 text-sm focus:outline-none focus:ring-1 focus:ring-brand-500"
            >
              <option value="">Xonani tanlang...</option>
              {rooms.map(r => (
                <option key={r.id} value={r.id}>{r.name} ({r.capacity} o'rin)</option>
              ))}
            </select>
          </div>
          <button 
            onClick={handleAdd}
            disabled={!selectedRoom || !selectedSubject}
            className="px-6 py-2 bg-slate-900 dark:bg-white text-white dark:text-slate-900 font-medium rounded-lg transition-colors text-sm disabled:opacity-50 h-[38px]"
          >
            Saqlash
          </button>
        </div>
      )}

      <div className="flex-1 bg-card border rounded-xl shadow-sm overflow-hidden flex flex-col">
        <div className="overflow-auto flex-1 p-0">
          <table className="w-full text-left text-sm whitespace-nowrap">
            <thead className="bg-muted sticky top-0 z-10">
              <tr>
                <th className="px-6 py-4 font-medium text-muted-foreground w-12">Status</th>
                <th className="px-6 py-4 font-medium text-muted-foreground">Qoida nomi</th>
                <th className="px-6 py-4 font-medium text-muted-foreground">Tavsif</th>
                <th className="px-6 py-4 font-medium text-muted-foreground text-right">Amallar</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {roomConstraints.length === 0 ? (
                <tr>
                  <td colSpan={4} className="px-6 py-12 text-center text-muted-foreground">
                    <ShieldAlert className="w-12 h-12 text-slate-300 mx-auto mb-3" />
                    Xonalar bo'yicha maxsus qoidalar mavjud emas.
                  </td>
                </tr>
              ) : (
                roomConstraints.map((c) => (
                  <tr key={c.id} className="hover:bg-muted/30 transition-colors group">
                    <td className="px-6 py-4">
                      <label className="relative inline-flex items-center cursor-pointer">
                        <input type="checkbox" checked={c.isActive} onChange={() => toggleConstraint(c.id)} className="sr-only peer" />
                        <div className="w-9 h-5 bg-slate-200 peer-focus:outline-none rounded-full peer dark:bg-slate-700 peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-brand-500"></div>
                      </label>
                    </td>
                    <td className="px-6 py-4">
                      <div className="font-medium text-foreground">{c.name}</div>
                      <div className="text-xs text-muted-foreground mt-0.5">Xona biriktirish</div>
                    </td>
                    <td className="px-6 py-4 text-muted-foreground">
                      {c.description}
                    </td>
                    <td className="px-6 py-4 text-right">
                      <button 
                        onClick={() => deleteConstraint(c.id)}
                        className="p-2 text-slate-400 hover:text-red-500 hover:bg-red-50 dark:hover:bg-red-900/20 rounded-md transition-colors"
                        title="O'chirish"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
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
export function SubjectConstraintsPage() {
  const {
    subjects,
    lessons,
    constraints,
    pairSlots,
    closedDays,
    blockedSubjectDays,
    blockedSubjectPairs,
    toggleClosedDay,
    toggleSubjectBlockedDay,
    toggleSubjectBlockedPair,
    addConstraint,
    toggleConstraint,
    deleteConstraint,
  } = useDataStore(
    useShallow((s) => ({
      subjects: s.subjects,
      lessons: s.lessons,
      constraints: s.constraints,
      pairSlots: s.pairSlots,
      closedDays: s.closedDays,
      blockedSubjectDays: s.blockedSubjectDays,
      blockedSubjectPairs: s.blockedSubjectPairs,
      toggleClosedDay: s.toggleClosedDay,
      toggleSubjectBlockedDay: s.toggleSubjectBlockedDay,
      toggleSubjectBlockedPair: s.toggleSubjectBlockedPair,
      addConstraint: s.addConstraint,
      toggleConstraint: s.toggleConstraint,
      deleteConstraint: s.deleteConstraint,
    }))
  );
  const [isAdding, setIsAdding] = useState(false);
  const [selectedSubject, setSelectedSubject] = useState('');
  const [constraintType, setConstraintType] = useState('consecutive_lessons');

  const pairCount = getNormalizedPairSlots(pairSlots).length;
  const subjectMaxGroupHours = useMemo(() => {
    const byGS = new Map<string, number>();
    for (const l of lessons) {
      const k = `${l.groupId}|${l.subjectId}`;
      byGS.set(k, (byGS.get(k) || 0) + l.weeklyHours);
    }
    const maxBySubject = new Map<string, number>();
    for (const [k, h] of byGS) {
      const sid = k.split('|')[1];
      maxBySubject.set(sid, Math.max(maxBySubject.get(sid) || 0, h));
    }
    return maxBySubject;
  }, [lessons]);

  const subjectConstraints = constraints.filter(c => c.type === 'consecutive_lessons' || (c.type === 'custom' && c.params?.subjectId));

  const handleAdd = () => {
    if (!selectedSubject) return;
    
    const subject = subjects.find(s => s.id === selectedSubject);
    
    addConstraint({
      name: `${subject?.name} qatorasiga o'tilishi`,
      type: 'consecutive_lessons',
      description: `${subject?.name} fanining ikkita darsi ustma-ust (para) qilib qo'yilishi kerak.`,
      isActive: true,
      params: {
        subjectId: selectedSubject
      }
    });
    
    setIsAdding(false);
    setSelectedSubject('');
  };

  return (
    <div className="h-full flex flex-col p-6 animate-in fade-in zoom-in duration-500">
      <div className="flex items-center justify-between mb-6">
        <div>
          <h2 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white flex items-center gap-2">
            <Network className="w-6 h-6 text-brand-500" />
            Fan Bog'liqliklari
          </h2>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
            Fanlarni kerakli kun/paralarda yopish va ketma-ketlik qoidalari
          </p>
        </div>
        <button 
          onClick={() => setIsAdding(!isAdding)}
          className="px-4 py-2 bg-brand-600 hover:bg-brand-700 text-white font-medium rounded-lg transition-colors text-sm flex items-center gap-2 shadow-sm shadow-brand-500/20"
        >
          <Plus className="w-4 h-4" />
          Yangi qoida
        </button>
      </div>

      <GlobalClosedDaysBar closedDays={closedDays} onToggle={toggleClosedDay} />

      {/* Subject × Day / Para Lock Matrix */}
      {subjects.length > 0 && (
        <div className="mb-6 bg-card border rounded-xl shadow-sm overflow-hidden">
          <div className="px-5 py-3.5 border-b bg-muted/40 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <Lock className="w-4 h-4 text-brand-500" />
                Fan kunlari va paralarini yopish jadvali
              </h3>
              <p className="text-xs text-muted-foreground mt-0.5">
                Belgilangan kun yoki parada bu fan hech bir guruhga qo&apos;yilmaydi va qolgan ochiq kunlarga joylanadi.
              </p>
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs border-collapse min-w-[780px]">
              <thead>
                <tr className="bg-muted/30">
                  <th className="text-left px-4 py-2.5 font-semibold border-b border-r min-w-[180px]">Fan</th>
                  <th className="text-center px-2 py-2.5 font-semibold border-b border-r w-28">Ochiq / Max dars</th>
                  {SCHEDULE_DAY_LABELS.map((day, dIdx) => {
                    const globalClosed = closedDays.includes(dIdx);
                    return (
                      <th key={day} className={`text-center px-2 py-2 font-semibold border-b border-r ${globalClosed ? 'bg-slate-100 dark:bg-slate-800/80 text-slate-400 line-through' : ''}`}>
                        {day}
                      </th>
                    );
                  })}
                </tr>
              </thead>
              <tbody className="divide-y">
                {subjects.map((sub) => {
                  const maxLoad = subjectMaxGroupHours.get(sub.id) || 0;
                  const openCount = countOpenSlotsForEntity({
                    entityId: sub.id,
                    blockedDays: blockedSubjectDays,
                    blockedPairs: blockedSubjectPairs,
                    closedDays,
                    pairCount,
                  });
                  const overloaded = maxLoad > openCount;
                  const dayBlocks = new Set(blockedSubjectDays[sub.id] || []);
                  const pairBlocks = new Set(blockedSubjectPairs[sub.id] || []);

                  return (
                    <tr key={sub.id} className="hover:bg-muted/20">
                      <td className="px-4 py-2 font-medium border-r">
                        <span className="inline-flex items-center gap-2">
                          <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: sub.color }} />
                          <span>{sub.name}</span>
                        </span>
                      </td>
                      <td className={`px-2 py-2 text-center border-r font-bold tabular-nums ${overloaded ? 'text-red-600 bg-red-50/70 dark:bg-red-900/20' : 'text-emerald-700 dark:text-emerald-400'}`}>
                        {openCount}p / {maxLoad}p
                        {overloaded && <div className="text-[10px] font-semibold">Yetarli emas!</div>}
                      </td>
                      {SCHEDULE_DAY_LABELS.map((day, dIdx) => {
                        const globalClosed = closedDays.includes(dIdx);
                        const wholeClosed = dayBlocks.has(dIdx);
                        return (
                          <td
                            key={day}
                            className={`px-1.5 py-1.5 border-r align-middle ${globalClosed ? 'bg-slate-100/80 dark:bg-slate-800/60' : ''}`}
                          >
                            {globalClosed ? (
                              <div className="text-[10px] text-center text-slate-400 font-medium">Yopiq kun</div>
                            ) : (
                              <div className="flex flex-col gap-1">
                                <button
                                  type="button"
                                  onClick={() => toggleSubjectBlockedDay(sub.id, dIdx)}
                                  className={`w-full py-0.5 rounded text-[10px] font-bold flex items-center justify-center gap-1 transition-colors ${
                                    wholeClosed
                                      ? 'bg-rose-500 text-white hover:bg-rose-600'
                                      : 'bg-emerald-50 text-emerald-700 border border-emerald-200 hover:bg-emerald-100 dark:bg-emerald-900/20 dark:border-emerald-800 dark:text-emerald-300'
                                  }`}
                                >
                                  {wholeClosed ? <Lock className="w-2.5 h-2.5" /> : <Unlock className="w-2.5 h-2.5" />}
                                  {wholeClosed ? 'Yopiq' : 'Kun ochiq'}
                                </button>
                                <div className="grid grid-cols-4 gap-0.5">
                                  {Array.from({ length: pairCount }).map((_, sIdx) => {
                                    const pBlocked = wholeClosed || pairBlocks.has(`${dIdx}-${sIdx}`);
                                    return (
                                      <button
                                        key={sIdx}
                                        type="button"
                                        disabled={wholeClosed}
                                        onClick={() => toggleSubjectBlockedPair(sub.id, dIdx, sIdx)}
                                        title={`${sub.name} — ${day}, ${sIdx + 1}-para`}
                                        className={`py-0.5 rounded text-[9px] font-bold transition-colors ${
                                          pBlocked
                                            ? 'bg-rose-500/85 text-white'
                                            : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-emerald-100'
                                        } ${wholeClosed ? 'opacity-60 cursor-not-allowed' : ''}`}
                                      >
                                        {sIdx + 1}p
                                      </button>
                                    );
                                  })}
                                </div>
                              </div>
                            )}
                          </td>
                        );
                      })}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {isAdding && (
        <div className="mb-6 p-5 bg-card border rounded-xl shadow-sm flex flex-col md:flex-row gap-4 items-end animate-in slide-in-from-top-2">
          <div className="flex-1 w-full">
            <label className="block text-xs font-medium text-muted-foreground mb-1">Fan</label>
            <select 
              value={selectedSubject}
              onChange={(e) => setSelectedSubject(e.target.value)}
              className="w-full bg-background border border-input rounded-md px-3 py-2 text-sm focus:outline-none focus:ring-1 focus:ring-brand-500"
            >
              <option value="">Fanni tanlang...</option>
              {subjects.map(s => (
                <option key={s.id} value={s.id}>{s.name}</option>
              ))}
            </select>
          </div>
          <div className="flex-1 w-full">
            <label className="block text-xs font-medium text-muted-foreground mb-1">Qoida turi</label>
            <select 
              value={constraintType}
              onChange={(e) => setConstraintType(e.target.value)}
              className="w-full bg-background border border-input rounded-md px-3 py-2 text-sm focus:outline-none focus:ring-1 focus:ring-brand-500"
            >
              <option value="consecutive_lessons">Ikkita dars qatorasiga (Para)</option>
            </select>
          </div>
          <button 
            onClick={handleAdd}
            disabled={!selectedSubject}
            className="px-6 py-2 bg-slate-900 dark:bg-white text-white dark:text-slate-900 font-medium rounded-lg transition-colors text-sm disabled:opacity-50 h-[38px]"
          >
            Saqlash
          </button>
        </div>
      )}

      <div className="flex-1 bg-card border rounded-xl shadow-sm overflow-hidden flex flex-col">
        <div className="overflow-auto flex-1 p-0">
          <table className="w-full text-left text-sm whitespace-nowrap">
            <thead className="bg-muted sticky top-0 z-10">
              <tr>
                <th className="px-6 py-4 font-medium text-muted-foreground w-12">Status</th>
                <th className="px-6 py-4 font-medium text-muted-foreground">Qoida nomi</th>
                <th className="px-6 py-4 font-medium text-muted-foreground">Tavsif</th>
                <th className="px-6 py-4 font-medium text-muted-foreground text-right">Amallar</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {subjectConstraints.length === 0 ? (
                <tr>
                  <td colSpan={4} className="px-6 py-12 text-center text-muted-foreground">
                    <ShieldAlert className="w-12 h-12 text-slate-300 mx-auto mb-3" />
                    Fanlar uchun maxsus qoidalar kiritilmagan.
                  </td>
                </tr>
              ) : (
                subjectConstraints.map((c) => (
                  <tr key={c.id} className="hover:bg-muted/30 transition-colors group">
                    <td className="px-6 py-4">
                      <label className="relative inline-flex items-center cursor-pointer">
                        <input type="checkbox" checked={c.isActive} onChange={() => toggleConstraint(c.id)} className="sr-only peer" />
                        <div className="w-9 h-5 bg-slate-200 peer-focus:outline-none rounded-full peer dark:bg-slate-700 peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-brand-500"></div>
                      </label>
                    </td>
                    <td className="px-6 py-4">
                      <div className="font-medium text-foreground">{c.name}</div>
                      <div className="text-xs text-muted-foreground mt-0.5">Qatorasiga qo'yish</div>
                    </td>
                    <td className="px-6 py-4 text-muted-foreground">
                      {c.description}
                    </td>
                    <td className="px-6 py-4 text-right">
                      <button 
                        onClick={() => deleteConstraint(c.id)}
                        className="p-2 text-slate-400 hover:text-red-500 hover:bg-red-50 dark:hover:bg-red-900/20 rounded-md transition-colors"
                        title="O'chirish"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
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
export function AutoConstraintsPage() {
  const { autoRules, toggleAutoRule } = useDataStore(
    useShallow((s) => ({ autoRules: s.autoRules, toggleAutoRule: s.toggleAutoRule }))
  );

  return (
    <div className="h-full flex flex-col p-6 animate-in fade-in zoom-in duration-500">
      <div className="flex items-center justify-between mb-6">
        <div>
          <h2 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white flex items-center gap-2">
            <Wand2 className="w-6 h-6 text-brand-500" />
            Avtomatik AI Qoidalari
          </h2>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
            Sun'iy intellekt tomonidan barcha uchun avtomatik qo'llaniladigan global qoidalar
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {autoRules.map((rule) => (
          <div key={rule.id} className="p-5 bg-card border rounded-xl shadow-sm flex gap-4 transition-all hover:border-brand-500/30 hover:shadow-md">
            <div className="pt-1">
              <label className="relative inline-flex items-center cursor-pointer">
                <input type="checkbox" checked={rule.active} onChange={() => toggleAutoRule(rule.id)} className="sr-only peer" />
                <div className="w-11 h-6 bg-slate-200 peer-focus:outline-none rounded-full peer dark:bg-slate-700 peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-brand-500"></div>
              </label>
            </div>
            <div>
              <h3 className="font-semibold text-slate-900 dark:text-white text-base mb-1">{rule.name}</h3>
              <p className="text-sm text-slate-500 dark:text-slate-400">{rule.desc}</p>
            </div>
          </div>
        ))}
      </div>
      
      <div className="mt-8 p-6 bg-brand-50 dark:bg-brand-900/20 rounded-xl border border-brand-100 dark:border-brand-900/50">
        <div className="flex gap-4">
          <div className="w-12 h-12 bg-brand-100 dark:bg-brand-800 rounded-full flex items-center justify-center shrink-0">
            <Wand2 className="w-6 h-6 text-brand-600 dark:text-brand-400" />
          </div>
          <div>
            <h3 className="font-semibold text-brand-900 dark:text-brand-100 mb-2">Smart Generation (Aqlli Yaratish)</h3>
            <p className="text-sm text-brand-700 dark:text-brand-300">
              Ushbu qoidalar Jadvalni yaratish jarayonida AI tomonidan avtomatik hisobga olinadi. Har bir qo'shimcha qoida jadvallar kombinatsiyasini qiyinlashtirishi mumkin, shuning uchun faqat eng zarurlarini yoqish tavsiya etiladi.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}

