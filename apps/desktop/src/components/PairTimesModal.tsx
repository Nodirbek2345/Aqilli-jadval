import { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, Clock, Minus, Plus, Wand2, X, Check } from 'lucide-react';
import { useDataStore, type PairSlotConfig } from '../stores/useDataStore';
import {
  DEFAULT_PARA_SLOTS,
  MAX_PAIRS_PER_DAY,
  MIN_PAIRS_PER_DAY,
  PRESET_0830_PARA_SLOTS,
  formatMinutesToTime,
  generateSequentialPairSlots,
  getNormalizedPairSlots,
  getPairDurationMinutes,
  parseTimeToMinutes,
  validatePairSlots,
} from '../lib/scheduleConfig';

export function PairSlotsEditor({
  value,
  onChange,
  compact = false,
}: {
  value: PairSlotConfig[];
  onChange: (next: PairSlotConfig[]) => void;
  compact?: boolean;
}) {
  const [autoStart, setAutoStart] = useState(value[0]?.start || '08:00');
  const [autoDuration, setAutoDuration] = useState(80);
  const [autoBreak, setAutoBreak] = useState(10);
  const [autoCount, setAutoCount] = useState(value.length || 4);

  useEffect(() => {
    setAutoCount(value.length || 4);
  }, [value.length]);

  const errors = useMemo(() => validatePairSlots(value), [value]);

  const updatePairTime = (idx: number, field: 'start' | 'end', raw: string) => {
    onChange(value.map((p, i) => (i === idx ? { ...p, [field]: raw } : p)));
  };

  const addPairSlot = () => {
    if (value.length >= MAX_PAIRS_PER_DAY) return;
    const last = value[value.length - 1];
    const lastEnd = parseTimeToMinutes(last?.end || '13:50') ?? 13 * 60 + 50;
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
          className="px-3 py-1.5 text-xs font-semibold rounded-lg border border-indigo-200 dark:border-indigo-800 bg-indigo-50 dark:bg-indigo-900/20 text-indigo-700 dark:text-indigo-300 hover:bg-indigo-100 dark:hover:bg-indigo-900/40 transition-colors"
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
      </div>

      {/* Auto-fill generator bar */}
      <div className="p-3 rounded-xl border border-slate-200 dark:border-slate-700/80 bg-slate-50/70 dark:bg-slate-800/40">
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
                  : 'border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/40'
              }`}
            >
              <div className="flex items-center justify-between">
                <span className={`text-xs font-bold ${hasIssue ? 'text-red-600 dark:text-red-400' : 'text-indigo-600 dark:text-indigo-400'}`}>
                  {idx + 1}-para
                </span>
                <span className={`text-[10px] font-semibold px-1.5 py-0.5 rounded ${
                  hasIssue
                    ? 'bg-red-100 text-red-700 dark:bg-red-900/40 dark:text-red-300'
                    : 'bg-white dark:bg-slate-900 text-slate-500 dark:text-slate-400 border border-slate-200 dark:border-slate-700'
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
}: {
  isOpen: boolean;
  onClose: () => void;
}) {
  const pairSlots = useDataStore((s) => s.pairSlots);
  const setPairSlots = useDataStore((s) => s.setPairSlots);
  const [draft, setDraft] = useState<PairSlotConfig[]>(() =>
    getNormalizedPairSlots(pairSlots).map((s) => ({ ...s }))
  );

  useEffect(() => {
    if (isOpen) {
      setDraft(getNormalizedPairSlots(pairSlots).map((s) => ({ ...s })));
    }
  }, [isOpen, pairSlots]);

  const errors = useMemo(() => validatePairSlots(draft), [draft]);

  if (!isOpen) return null;

  const handleSave = () => {
    if (errors.length > 0) return;
    setPairSlots(draft.map((s) => ({ start: s.start.trim(), end: s.end.trim() })));
    onClose();
  };

  return (
    <div className="fixed inset-0 bg-black/55 flex items-center justify-center z-50 p-4" onClick={onClose}>
      <div
        className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-2xl shadow-2xl w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-xl bg-indigo-100 dark:bg-indigo-900/30 text-indigo-600 dark:text-indigo-400">
              <Clock className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-bold text-base text-slate-900 dark:text-white">
                Dars vaqtlari (para jadvali)
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Kuniga {draft.length} para · Barcha jadvallar va Excel eksportda shu vaqtlar qo&apos;llanadi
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

        <div className="p-5 overflow-y-auto custom-scrollbar">
          <PairSlotsEditor value={draft} onChange={setDraft} compact />
        </div>

        <div className="flex items-center justify-end gap-2 px-5 py-3.5 border-t border-slate-100 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/30">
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
            disabled={errors.length > 0}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold bg-brand-600 hover:bg-brand-700 text-white rounded-lg disabled:opacity-50 transition-colors"
          >
            <Check className="w-3.5 h-3.5" />
            Saqlash
          </button>
        </div>
      </div>
    </div>
  );
}
