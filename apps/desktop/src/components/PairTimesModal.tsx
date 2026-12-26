import { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, Clock, Minus, Plus, Wand2, X, Check, RotateCcw } from 'lucide-react';
import { useShallow } from 'zustand/react/shallow';
import { useDataStore, type PairSlotConfig } from '../stores/useDataStore';
import {
  DEFAULT_PARA_SLOTS,
  DEFAULT_SHIFT2_PARA_SLOTS,
  MAX_PAIRS_PER_DAY,
  MIN_PAIRS_PER_DAY,
  PRESET_0830_PARA_SLOTS,
  detectBreakMinutes,
  formatMinutesToTime,
  generateSequentialPairSlots,
  getGroupPairSlots,
  getNormalizedPairSlots,
  getPairDurationMinutes,
  getShiftPairSlots,
  isShift2Configured,
  normalizeShift,
  normalizeShiftPairSlots,
  parseTimeToMinutes,
  validatePairSlots,
  type ShiftNumber,
} from '../lib/scheduleConfig';

export function PairSlotsEditor({
  value,
  onChange,
  compact = false,
  shiftHint,
}: {
  value: PairSlotConfig[];
  onChange: (next: PairSlotConfig[]) => void;
  compact?: boolean;
  shiftHint?: ShiftNumber;
}) {
  const [autoStart, setAutoStart] = useState(value[0]?.start || (shiftHint === 2 ? '14:00' : '08:00'));
  const [autoDuration, setAutoDuration] = useState(
    () => (value[0] && getPairDurationMinutes(value[0])) || 80
  );
  const [autoBreak, setAutoBreak] = useState(() => detectBreakMinutes(value));
  const [autoCount, setAutoCount] = useState(value.length || 4);

  // Sync derived auto-fill defaults whenever the underlying slot list changes (e.g. tab switch or manual edit).
  useEffect(() => {
    setAutoCount(value.length || 4);
    if (value[0]?.start) setAutoStart(value[0].start);
    const d0 = value[0] ? getPairDurationMinutes(value[0]) : null;
    if (d0 !== null) setAutoDuration(d0);
    if (value.length >= 2) {
      setAutoBreak(detectBreakMinutes(value));
    }
  }, [value]);

  const errors = useMemo(() => validatePairSlots(value), [value]);

  const updatePairTime = (idx: number, field: 'start' | 'end', raw: string) => {
    onChange(value.map((p, i) => (i === idx ? { ...p, [field]: raw } : p)));
  };

  const addPairSlot = () => {
    if (value.length >= MAX_PAIRS_PER_DAY) return;
    const last = value[value.length - 1];
    const lastEnd = parseTimeToMinutes(last?.end || (shiftHint === 2 ? '19:35' : '13:50')) ?? 13 * 60 + 50;
    const startMin = Math.min(23 * 60 + 58, lastEnd + Math.max(0, autoBreak));
    const endMin = Math.min(23 * 60 + 59, startMin + Math.max(15, autoDuration));
    onChange([...value, { start: formatMinutesToTime(startMin), end: formatMinutesToTime(endMin) }]);
  };

  const removePairSlot = () => {
    if (value.length <= MIN_PAIRS_PER_DAY) return;
    onChange(value.slice(0, -1));
  };

  const applyAutoFill = () => {
    onChange(
      generateSequentialPairSlots({
        start: autoStart,
        count: autoCount,
        durationMin: autoDuration,
        breakMin: autoBreak,
      })
    );
  };

  return (
    <div className="space-y-4">
      {/* Quick 4-para presets */}
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => onChange(DEFAULT_PARA_SLOTS.map((s) => ({ ...s })))}
          className={`px-3 py-1.5 text-xs font-semibold rounded-lg border transition-colors ${
            shiftHint !== 2
              ? 'border-indigo-200 dark:border-indigo-800 bg-indigo-50 dark:bg-indigo-900/20 text-indigo-700 dark:text-indigo-300 hover:bg-indigo-100 dark:hover:bg-indigo-900/40'
              : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700'
          }`}
        >
          08:00 dan (4 para × 80 daq)
        </button>
        <button
          type="button"
          onClick={() => onChange(PRESET_0830_PARA_SLOTS.map((s) => ({ ...s })))}
          className="px-3 py-1.5 text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors"
        >
          08:30 dan (4 para × 80 daq)
        </button>
        <button
          type="button"
          onClick={() => onChange(DEFAULT_SHIFT2_PARA_SLOTS.map((s) => ({ ...s })))}
          className={`px-3 py-1.5 text-xs font-semibold rounded-lg border transition-colors ${
            shiftHint === 2
              ? 'border-indigo-200 dark:border-indigo-800 bg-indigo-50 dark:bg-indigo-900/20 text-indigo-700 dark:text-indigo-300 hover:bg-indigo-100 dark:hover:bg-indigo-900/40'
              : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700'
          }`}
        >
          14:00 dan (2-smena · 5 daq tanaffus)
        </button>
      </div>

      {/* Auto-fill generator bar */}
      <div className="p-3 rounded-xl border border-border/70 bg-white/40 dark:bg-white/5">
        <div className="text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-2 flex items-center gap-1.5">
          <Wand2 className="w-3.5 h-3.5 text-indigo-500" />
          Tezkor avtomatik to&apos;ldirish (keyin qo&apos;lda o&apos;zgartirish mumkin)
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 items-end">
          <label className="block">
            <span className="text-[10px] font-semibold text-slate-500 dark:text-slate-400">1-para boshlanishi</span>
            <input
              type="time"
              value={autoStart}
              onChange={(e) => setAutoStart(e.target.value)}
              className="mt-0.5 w-full px-2 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
            />
          </label>
          <label className="block">
            <span className="text-[10px] font-semibold text-slate-500 dark:text-slate-400">Para (daqiqa)</span>
            <input
              type="number"
              min={15}
              max={240}
              value={autoDuration}
              onChange={(e) => setAutoDuration(Number(e.target.value))}
              className="mt-0.5 w-full px-2 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
            />
          </label>
          <label className="block">
            <span className="text-[10px] font-semibold text-slate-500 dark:text-slate-400">Tanaffus (daq)</span>
            <input
              type="number"
              min={0}
              max={120}
              value={autoBreak}
              onChange={(e) => setAutoBreak(Number(e.target.value))}
              className="mt-0.5 w-full px-2 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
            />
          </label>
          <label className="block">
            <span className="text-[10px] font-semibold text-slate-500 dark:text-slate-400">Para soni</span>
            <input
              type="number"
              min={MIN_PAIRS_PER_DAY}
              max={MAX_PAIRS_PER_DAY}
              value={autoCount}
              onChange={(e) => setAutoCount(Number(e.target.value))}
              className="mt-0.5 w-full px-2 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
            />
          </label>
          <button
            type="button"
            onClick={applyAutoFill}
            className="col-span-2 sm:col-span-1 px-3 py-1.5 text-xs font-bold rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white transition-colors"
          >
            Qo&apos;llash
          </button>
        </div>
      </div>

      {/* Per-para manual inputs */}
      <div className={compact ? 'grid grid-cols-1 sm:grid-cols-2 gap-3' : 'grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3'}>
        {value.map((slot, idx) => {
          const duration = getPairDurationMinutes(slot);
          const prevEnd = idx > 0 ? parseTimeToMinutes(value[idx - 1].end) : null;
          const startMin = parseTimeToMinutes(slot.start);
          const hasOverlap = prevEnd !== null && startMin !== null && startMin < prevEnd;
          const hasIssue = duration === null || hasOverlap;

          return (
            <div
              key={idx}
              className={`p-3.5 rounded-xl border space-y-2 ${
                hasIssue
                  ? 'border-red-300 dark:border-red-800 bg-red-50/70 dark:bg-red-900/15'
                  : 'border-border/70 bg-white/40 dark:bg-white/5'
              }`}
            >
              <div className="flex items-center justify-between">
                <span className={`text-xs font-bold ${hasIssue ? 'text-red-600 dark:text-red-400' : 'text-indigo-600 dark:text-indigo-400'}`}>
                  {idx + 1}-para
                </span>
                <span className={`text-[10px] font-semibold px-1.5 py-0.5 rounded ${
                  hasIssue
                    ? 'bg-red-100 text-red-700 dark:bg-red-900/40 dark:text-red-300'
                    : 'bg-white/60 dark:bg-white/10 text-slate-600 dark:text-slate-200 border border-border/60'
                }`}>
                  {duration !== null ? `${duration} daq` : 'Xato'}
                </span>
              </div>
              <div className="flex items-center gap-2">
                <input
                  type="time"
                  value={slot.start}
                  aria-label={`${idx + 1}-para boshlanish vaqti`}
                  onChange={(e) => updatePairTime(idx, 'start', e.target.value)}
                  className="w-full px-2 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
                />
                <span className="text-xs text-slate-400">–</span>
                <input
                  type="time"
                  value={slot.end}
                  aria-label={`${idx + 1}-para tugash vaqti`}
                  onChange={(e) => updatePairTime(idx, 'end', e.target.value)}
                  className="w-full px-2 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
                />
              </div>
            </div>
          );
        })}
      </div>

      {/* Add / remove pair controls */}
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={addPairSlot}
          disabled={value.length >= MAX_PAIRS_PER_DAY}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40"
        >
          <Plus className="w-3.5 h-3.5" /> Para qo&apos;shish
        </button>
        <button
          type="button"
          onClick={removePairSlot}
          disabled={value.length <= MIN_PAIRS_PER_DAY}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40"
        >
          <Minus className="w-3.5 h-3.5" /> Oxirgisini olib tashlash
        </button>
      </div>

      {errors.length > 0 && (
        <div className="p-3 rounded-xl border border-red-200 dark:border-red-800 bg-red-50 dark:bg-red-900/20 space-y-1">
          {errors.map((err, i) => (
            <div key={i} className="text-xs text-red-700 dark:text-red-300 font-medium flex items-start gap-2">
              <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
              <span>{err}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export function PairTimesModal({
  isOpen,
  onClose,
  initialShift = 1,
  targetGroup,
}: {
  isOpen: boolean;
  onClose: () => void;
  initialShift?: ShiftNumber;
  targetGroup?: { id: string; name: string; shift?: number } | null;
}) {
  const {
    groups,
    pairSlots,
    shiftPairSlots,
    groupPairSlots,
    setShiftPairSlots,
    setGroupPairSlots,
    clearGroupPairSlots,
  } = useDataStore(
    useShallow((s) => ({
      groups: s.groups,
      pairSlots: s.pairSlots,
      shiftPairSlots: s.shiftPairSlots,
      groupPairSlots: s.groupPairSlots,
      setShiftPairSlots: s.setShiftPairSlots,
      setGroupPairSlots: s.setGroupPairSlots,
      clearGroupPairSlots: s.clearGroupPairSlots,
    }))
  );

  const normalizedShifts = useMemo(
    () => normalizeShiftPairSlots(shiftPairSlots, pairSlots),
    [shiftPairSlots, pairSlots]
  );
  const shift2Configured = isShift2Configured(normalizedShifts);
  const shift2GroupCount = useMemo(
    () => groups.filter((g) => normalizeShift(g.shift) === 2).length,
    [groups]
  );
  const shift1GroupCount = groups.length - shift2GroupCount;

  const [activeShift, setActiveShift] = useState<ShiftNumber>(initialShift);
  const [draft1, setDraft1] = useState<PairSlotConfig[]>(() =>
    getNormalizedPairSlots(normalizedShifts[1]).map((s) => ({ ...s }))
  );
  const [draft2, setDraft2] = useState<PairSlotConfig[]>(() =>
    (normalizedShifts[2].length > 0 ? normalizedShifts[2] : DEFAULT_SHIFT2_PARA_SLOTS).map((s) => ({ ...s }))
  );
  const [shift2Touched, setShift2Touched] = useState(shift2Configured);
  const [groupDraft, setGroupDraft] = useState<PairSlotConfig[]>(() =>
    targetGroup
      ? getGroupPairSlots(targetGroup, normalizedShifts, groupPairSlots, pairSlots).map((s) => ({ ...s }))
      : getNormalizedPairSlots(pairSlots).map((s) => ({ ...s }))
  );

  useEffect(() => {
    if (!isOpen) return;
    setActiveShift(initialShift);
    setDraft1(getNormalizedPairSlots(normalizedShifts[1]).map((s) => ({ ...s })));
    setDraft2(
      (normalizedShifts[2].length > 0 ? normalizedShifts[2] : DEFAULT_SHIFT2_PARA_SLOTS).map((s) => ({ ...s }))
    );
    setShift2Touched(isShift2Configured(normalizedShifts));
    if (targetGroup) {
      setGroupDraft(
        getGroupPairSlots(targetGroup, normalizedShifts, groupPairSlots, pairSlots).map((s) => ({ ...s }))
      );
    }
  }, [isOpen, initialShift, targetGroup, normalizedShifts, groupPairSlots, pairSlots]);

  const activeDraft = targetGroup ? groupDraft : activeShift === 1 ? draft1 : draft2;
  const errors1 = useMemo(() => validatePairSlots(draft1), [draft1]);
  const errors2 = useMemo(() => validatePairSlots(draft2), [draft2]);
  const groupErrors = useMemo(() => validatePairSlots(groupDraft), [groupDraft]);
  const hasErrors = targetGroup
    ? groupErrors.length > 0
    : errors1.length > 0 || ((shift2Touched || activeShift === 2) && errors2.length > 0);

  if (!isOpen) return null;

  const hasCustomGroupOverride = targetGroup
    ? Array.isArray(groupPairSlots[targetGroup.id]) && groupPairSlots[targetGroup.id].length > 0
    : false;

  const handleSave = () => {
    if (hasErrors) return;
    if (targetGroup) {
      setGroupPairSlots(
        targetGroup.id,
        groupDraft.map((s) => ({ start: s.start.trim(), end: s.end.trim() }))
      );
      onClose();
      return;
    }
    setShiftPairSlots(
      1,
      draft1.map((s) => ({ start: s.start.trim(), end: s.end.trim() }))
    );
    if (shift2Touched || activeShift === 2 || shift2Configured) {
      setShiftPairSlots(
        2,
        draft2.map((s) => ({ start: s.start.trim(), end: s.end.trim() }))
      );
    }
    onClose();
  };

  const handleResetGroupToShift = () => {
    if (!targetGroup) return;
    clearGroupPairSlots(targetGroup.id);
    const shiftSlots = getShiftPairSlots(targetGroup.shift, normalizedShifts, pairSlots);
    setGroupDraft(shiftSlots.map((s) => ({ ...s })));
  };

  return (
    <div className="fixed inset-0 bg-slate-950/45 backdrop-blur-sm flex items-center justify-center z-50 p-4" onClick={onClose}>
      <div
        className="glass-modal rounded-2xl w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-5 py-4 border-b border-border/60 bg-white/15 dark:bg-white/5">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-xl bg-indigo-100 dark:bg-indigo-900/30 text-indigo-600 dark:text-indigo-400">
              <Clock className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-bold text-base text-slate-900 dark:text-white">
                {targetGroup
                  ? `${targetGroup.name} — alohida dars vaqtlari`
                  : 'Dars vaqtlari (smenalar bo‘yicha)'}
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {targetGroup
                  ? `Kuniga ${activeDraft.length} para · Asosiy smena: ${normalizeShift(targetGroup.shift)}-smena`
                  : `Kuniga ${activeDraft.length} para · Tanlash tartibi: guruhning o‘z vaqti → smena vaqti`}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg"
          >
            <X className="w-4 h-4 text-slate-400" />
          </button>
        </div>

        <div className="p-5 overflow-y-auto custom-scrollbar space-y-4">
          {!targetGroup && (
            <>
              <div className="flex items-center gap-2 p-1 rounded-xl bg-slate-100/80 dark:bg-slate-800/70 border border-border/60">
                <button
                  type="button"
                  onClick={() => setActiveShift(1)}
                  className={`flex-1 px-3 py-2 rounded-lg text-xs font-bold transition-all ${
                    activeShift === 1
                      ? 'bg-white dark:bg-slate-900 text-indigo-700 dark:text-indigo-300 shadow-sm'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  1-smena ({shift1GroupCount} guruh · {draft1[0]?.start || '08:00'})
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setActiveShift(2);
                    setShift2Touched(true);
                  }}
                  className={`flex-1 px-3 py-2 rounded-lg text-xs font-bold transition-all flex items-center justify-center gap-1.5 ${
                    activeShift === 2
                      ? 'bg-white dark:bg-slate-900 text-indigo-700 dark:text-indigo-300 shadow-sm'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  <span>2-smena ({shift2GroupCount} guruh · {shift2Configured || shift2Touched ? (draft2[0]?.start || '14:00') : 'sozlanmagan'})</span>
                  {!shift2Configured && !shift2Touched && shift2GroupCount > 0 && (
                    <AlertTriangle className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                  )}
                </button>
              </div>

              {!shift2Configured && shift2GroupCount > 0 && (
                <div className="p-3 rounded-xl border border-amber-300/80 dark:border-amber-700/60 bg-amber-50/90 dark:bg-amber-900/20 flex items-start gap-2 text-xs text-amber-800 dark:text-amber-200">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
                  <div>
                    <strong>Diqqat:</strong> {shift2GroupCount} ta guruh 2-smenada, lekin 2-smena dars vaqtlari hali saqlanmagan!
                    {activeShift === 1
                      ? ' "2-smena" tabiga o‘tib vaqtlarni belgilang va "Saqlash" ni bosing.'
                      : ' Quyidagi 14:00 dan boshlanadigan vaqtlarni tekshirib "Saqlash" ni bosing.'}
                  </div>
                </div>
              )}
            </>
          )}

          {targetGroup && (
            <div className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-xl border border-border/60 bg-white/30 dark:bg-white/5 text-xs">
              <span className="text-slate-700 dark:text-slate-200">
                {hasCustomGroupOverride
                  ? 'Bu guruh uchun alohida dars vaqti faol (smena vaqtidan ustun).'
                  : `Hozirda ${normalizeShift(targetGroup.shift)}-smena vaqti qo‘llanmoqda. Saqlasangiz, faqat ${targetGroup.name} uchun alohida vaqt belgilanadi.`}
              </span>
              {hasCustomGroupOverride && (
                <button
                  type="button"
                  onClick={handleResetGroupToShift}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-900/30 text-amber-800 dark:text-amber-200 hover:bg-amber-100"
                >
                  <RotateCcw className="w-3 h-3" />
                  Smena vaqtiga qaytarish
                </button>
              )}
            </div>
          )}

          <PairSlotsEditor
            value={activeDraft}
            onChange={(next) => {
              if (targetGroup) setGroupDraft(next);
              else if (activeShift === 1) setDraft1(next);
              else {
                setShift2Touched(true);
                setDraft2(next);
              }
            }}
            shiftHint={targetGroup ? normalizeShift(targetGroup.shift) : activeShift}
            compact
          />
        </div>

        <div className="flex items-center justify-between gap-2 px-5 py-3.5 border-t border-border/60 bg-white/15 dark:bg-white/5">
          <div className="text-[11px] text-slate-500 dark:text-slate-400">
            {!targetGroup && activeShift === 2 && !shift2Configured
              ? '2-smena vaqtlarini saqlash uchun "Saqlash" ni bosing.'
              : ''}
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-700 rounded-lg transition-colors"
            >
              Bekor qilish
            </button>
            <button
              type="button"
              onClick={handleSave}
              disabled={hasErrors}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold bg-brand-600 hover:bg-brand-700 text-white rounded-lg disabled:opacity-50 transition-colors"
            >
              <Check className="w-3.5 h-3.5" />
              Saqlash
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
