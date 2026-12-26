import { useState, useCallback, useMemo, useEffect, useRef, memo } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { useDataStore } from '../../stores/useDataStore';
import {
  Clock,
  GripVertical,
  Plus,
  Trash2,
  X,
  Check,
  Edit3,
  AlertTriangle,
  Sparkles,
  MousePointerClick,
  Wrench,
  Wand2,
  ShieldAlert,
} from 'lucide-react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { PairTimesModal } from '../../components/PairTimesModal';
import {
  analyzeTimetableConflicts,
  autoResolveConflicts,
  findBestPlacement,
  SCHEDULE_DAYS,
  type PlacementSuggestion,
} from '../../lib/conflictResolver';
import {
  collectBlockedSubjectSlots,
  collectBlockedGroupSlots,
  collectBlockedTeacherSlots,
  collectBlockedTeacherGroupSlots,
  getGroupPairSlots,
  getMaxPairCountAcrossGroups,
  getSlotIntervalMinutes,
  getSlotLabels,
  normalizeShift,
  timeIntervalsOverlap,
} from '../../lib/scheduleConfig';

/* ───────── Smart Empty-Slot Recommendation Types ───────── */
interface SlotRecommendation {
  lesson: any;
  subject: any;
  teacherNames: string;
  placed: number;
  required: number;
  missing: number;
  sameDayCount: number;
  conflicts: string[];
  tier: 'best' | 'available' | 'blocked';
  score: number;
  reason: string;
}

/* ───────── Modal ───────── */
function CellEditModal({
  onClose,
  day,
  slotLabel,
  lessons,
  rooms,
  subjects,
  teachers,
  groups,
  defaultGroupId,
  existingEntry,
  existingConflicts,
  suggestion,
  recommendations,
  onSave,
  onDelete,
  onApplySuggestion,
}: {
  onClose: () => void;
  day: number;
  slotLabel: string;
  lessons: any[];
  rooms: any[];
  subjects: any[];
  teachers: any[];
  groups: any[];
  defaultGroupId?: string;
  existingEntry?: any;
  existingConflicts: string[];
  suggestion: PlacementSuggestion | null;
  recommendations: SlotRecommendation[];
  onSave: (lessonId: string, roomId: string) => void;
  onDelete?: () => void;
  onApplySuggestion?: () => void;
}) {
  const [lessonId, setLessonId] = useState(existingEntry?.lessonId || '');
  const [roomId] = useState(existingEntry?.roomId || 'no-room');
  const [filterGroup, setFilterGroup] = useState(defaultGroupId || '');
  const [showBlocked, setShowBlocked] = useState(false);

  const filtered = filterGroup ? lessons.filter((l: any) => l.groupId === filterGroup) : lessons;
  const selLesson = lessons.find((l: any) => l.id === lessonId);
  const selSubject = selLesson ? subjects.find((s: any) => s.id === selLesson.subjectId) : null;
  const getName = (list: any[], id: string) => list.find((x: any) => x.id === id)?.name || '';

  const goodRecs = recommendations.filter((r) => r.tier !== 'blocked');
  const blockedRecs = recommendations.filter((r) => r.tier === 'blocked');

  return (
    <div className="fixed inset-0 bg-slate-950/45 backdrop-blur-sm flex items-center justify-center z-50 p-3" onClick={onClose}>
      <div
        className="glass-modal rounded-2xl w-full max-w-xl max-h-[90vh] flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between p-4 border-b border-border/60 bg-white/20 dark:bg-white/5 shrink-0">
          <div>
            <h3 className="font-bold text-base text-slate-900 dark:text-white flex items-center gap-2">
              {existingEntry ? <Edit3 className="w-4 h-4 text-brand-500" /> : <Plus className="w-4 h-4 text-emerald-500" />}
              {existingEntry ? 'Darsni tahrirlash' : "Dars qo'shish"}
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              {SCHEDULE_DAYS[day]} — {slotLabel}
              {defaultGroupId ? ` · ${getName(groups, defaultGroupId)}` : ''}
            </p>
          </div>
          <button onClick={onClose} className="p-1.5 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg">
            <X className="w-4 h-4 text-slate-400" />
          </button>
        </div>

        <div className="p-4 space-y-3 overflow-y-auto flex-1">
          {existingConflicts.length > 0 && (
            <div className="p-3 rounded-xl bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 space-y-2">
              <div className="flex items-start gap-2 text-xs text-red-700 dark:text-red-300 font-medium">
                <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
                <div className="space-y-0.5">
                  {existingConflicts.map((msg, i) => (
                    <div key={i}>{msg}</div>
                  ))}
                </div>
              </div>
              {suggestion && onApplySuggestion && (
                <button
                  type="button"
                  onClick={onApplySuggestion}
                  className="w-full flex items-center justify-center gap-1.5 px-3 py-1.5 bg-red-600 hover:bg-red-700 text-white rounded-lg text-xs font-semibold transition-colors"
                >
                  <Wand2 className="w-3.5 h-3.5" />
                  Konfliktsiz joyga ko&apos;chirish ({SCHEDULE_DAYS[suggestion.day]}, {suggestion.slot + 1}-para)
                </button>
              )}
            </div>
          )}

          {/* Smart Recommendations for Empty/Current Slot */}
          {!existingEntry && recommendations.length > 0 && (
            <div className="rounded-xl border border-emerald-400/45 bg-emerald-500/10 p-3 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-emerald-800 dark:text-emerald-200 flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5" />
                  Aqilli tavsiyalar ({goodRecs.length} ta konfliktsiz)
                </span>
                {blockedRecs.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setShowBlocked((v) => !v)}
                    className="text-[11px] font-semibold text-slate-600 dark:text-slate-300 hover:underline"
                  >
                    {showBlocked ? 'Bandlarini yashirish' : `Band / yopiq (${blockedRecs.length})`}
                  </button>
                )}
              </div>

              {goodRecs.length > 0 ? (
                <div className="space-y-1.5 max-h-52 overflow-y-auto pr-0.5">
                  {goodRecs.map((rec) => {
                    const isBest = rec.tier === 'best';
                    return (
                      <div
                        key={rec.lesson.id}
                        className={`flex items-center justify-between gap-2 p-2 rounded-lg border text-xs transition-colors ${
                          isBest
                            ? 'bg-white/75 dark:bg-white/10 border-emerald-400/60'
                            : 'bg-white/45 dark:bg-white/5 border-border/50'
                        }`}
                      >
                        <div className="flex items-start gap-2 min-w-0 flex-1">
                          <div
                            className="w-2.5 h-2.5 rounded-full shrink-0 mt-1"
                            style={{ backgroundColor: rec.subject?.color || '#3b82f6' }}
                          />
                          <div className="min-w-0 flex-1">
                            <div className="font-bold text-slate-900 dark:text-white leading-tight truncate">
                              {rec.subject?.name || 'Fan'}
                            </div>
                            <div className="text-[10px] text-slate-600 dark:text-slate-300 truncate">
                              {rec.teacherNames || '—'}
                            </div>
                            <div className="flex flex-wrap items-center gap-1 mt-1">
                              <span
                                className={`px-1.5 py-0.5 rounded text-[9px] font-bold tabular-nums ${
                                  rec.placed === 0
                                    ? 'bg-amber-500/25 text-amber-800 dark:text-amber-200'
                                    : rec.missing > 0
                                      ? 'bg-emerald-500/20 text-emerald-800 dark:text-emerald-200'
                                      : 'bg-slate-500/15 text-slate-600 dark:text-slate-300'
                                }`}
                              >
                                {rec.placed}/{rec.required} para
                              </span>
                              <span className="text-[9px] font-medium text-slate-600 dark:text-slate-300">
                                {rec.reason}
                              </span>
                            </div>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => onSave(rec.lesson.id, roomId || 'no-room')}
                          className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold shrink-0 transition-colors ${
                            isBest
                              ? 'bg-emerald-600 hover:bg-emerald-700 text-white'
                              : 'bg-brand-600 hover:bg-brand-700 text-white'
                          }`}
                        >
                          Qo&apos;yish
                        </button>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <div className="text-xs text-amber-800 dark:text-amber-200 font-medium py-1">
                  Bu joyga konfliktsiz qo&apos;ysa bo&apos;ladigan fan topilmadi — pastda «Band / yopiq» tugmasi orqali sababini ko&apos;ring.
                </div>
              )}

              {showBlocked && blockedRecs.length > 0 && (
                <div className="pt-2 border-t border-border/40 space-y-1 max-h-36 overflow-y-auto pr-0.5">
                  <div className="text-[10px] font-bold uppercase tracking-wide text-slate-500 dark:text-slate-300">
                    Nega qo&apos;yib bo&apos;lmaydi:
                  </div>
                  {blockedRecs.map((rec) => (
                    <div
                      key={rec.lesson.id}
                      className="flex items-start justify-between gap-2 px-2 py-1.5 rounded-lg bg-red-500/10 border border-red-400/30 text-[11px]"
                    >
                      <div className="min-w-0">
                        <span className="font-semibold text-slate-800 dark:text-slate-100">
                          {rec.subject?.name || 'Fan'}
                        </span>
                        <span className="text-slate-500 dark:text-slate-300"> ({rec.teacherNames})</span>
                        <div className="text-[10px] text-red-700 dark:text-rose-200 mt-0.5">
                          {rec.conflicts[0]}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          <div className="pt-1 border-t border-border/40 space-y-2">
            <div className="text-[10px] font-bold uppercase tracking-wide text-muted-foreground">
              Qo&apos;lda tanlash
            </div>
            <select
              value={filterGroup}
              onChange={(e) => {
                setFilterGroup(e.target.value);
                setLessonId('');
              }}
              className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2 text-sm"
            >
              <option value="">Barcha sinflar / guruhlar</option>
              {groups.map((g: any) => (
                <option key={g.id} value={g.id}>
                  {g.name}
                </option>
              ))}
            </select>

            <select
              value={lessonId}
              onChange={(e) => setLessonId(e.target.value)}
              className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2 text-sm"
            >
              <option value="">— Darsni tanlang —</option>
              {filtered.map((l: any) => (
                <option key={l.id} value={l.id}>
                  {getName(subjects, l.subjectId)} — {getName(groups, l.groupId)} (
                  {l.teacherIds?.map((t: string) => getName(teachers, t)).join(', ')})
                </option>
              ))}
            </select>
          </div>

          {rooms.length > 0 && roomId !== 'no-room' && (
            <div className="text-[11px] text-slate-500">
              Eski xona: {getName(rooms, roomId) || '—'}
            </div>
          )}

          {selLesson && selSubject && (
            <div className="p-2.5 rounded-lg border bg-slate-50 dark:bg-slate-800/50 border-slate-200 dark:border-slate-700 flex items-center gap-2.5 text-xs">
              <div className="w-3 h-3 rounded-full shrink-0" style={{ backgroundColor: selSubject.color }} />
              <span className="font-bold">{selSubject.name}</span>
              <span className="text-slate-400">
                {getName(groups, selLesson.groupId)} ·{' '}
                {selLesson.teacherIds?.map((t: string) => getName(teachers, t)).join(', ')}
              </span>
            </div>
          )}
        </div>

        <div className="flex items-center justify-between p-4 border-t border-border/60 bg-white/15 dark:bg-white/5 shrink-0">
          {existingEntry && onDelete ? (
            <button
              onClick={onDelete}
              className="flex items-center gap-1.5 px-3 py-1.5 text-red-600 dark:text-rose-300 hover:bg-red-50 dark:hover:bg-red-900/25 rounded-lg text-xs font-medium"
            >
              <Trash2 className="w-3.5 h-3.5" /> O&apos;chirish
            </button>
          ) : (
            <div />
          )}
          <div className="flex gap-2">
            <button
              onClick={onClose}
              className="px-4 py-2 text-slate-600 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg text-xs font-medium"
            >
              Bekor qilish
            </button>
            <button
              onClick={() => lessonId && onSave(lessonId, roomId || 'no-room')}
              disabled={!lessonId}
              className="flex items-center gap-1.5 px-4 py-2 bg-brand-600 text-white rounded-lg hover:bg-brand-700 text-xs font-semibold disabled:opacity-50"
            >
              <Check className="w-3.5 h-3.5" />
              {existingEntry ? 'Saqlash' : "Qo'shish"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

/* ───────── Jadval katak kartochkasi ───────── */
const LessonCard = memo(function LessonCard({
  subject,
  room,
  teacherNames,
  conflicts,
  onDragStart,
  onDragEnd,
  onClick,
}: {
  subject: any;
  room: any;
  teacherNames: string;
  conflicts?: string[];
  onDragStart: (e: React.DragEvent) => void;
  onDragEnd: (e: React.DragEvent) => void;
  onClick: () => void;
}) {
  const hasConflict = !!conflicts && conflicts.length > 0;
  return (
    <div
      draggable
      onDragStart={onDragStart}
      onDragEnd={onDragEnd}
      onClick={onClick}
      title={hasConflict ? conflicts!.join('\n') : undefined}
      className={`w-full h-full flex flex-col p-1.5 rounded-lg border cursor-grab active:cursor-grabbing group/card relative ${
        hasConflict ? 'ring-2 ring-red-500 bg-red-50 dark:bg-red-900/30 border-red-400' : ''
      }`}
      style={
        hasConflict
          ? undefined
          : {
              backgroundColor: subject ? `${subject.color}15` : '#f8fafc',
              borderColor: subject ? `${subject.color}30` : '#e2e8f0',
              borderLeftWidth: '4px',
              borderLeftColor: subject?.color || '#cbd5e1',
            }
      }
    >
      <div className="absolute top-1 right-1 flex items-center gap-0.5">
        {hasConflict ? (
          <AlertTriangle className="w-3.5 h-3.5 text-red-600 dark:text-red-400" />
        ) : (
          <GripVertical className="w-3.5 h-3.5 text-slate-400 opacity-0 group-hover/card:opacity-100" />
        )}
      </div>
      <span className="font-bold text-[11px] text-slate-800 dark:text-slate-100 truncate pr-4">
        {subject?.shortName || subject?.name?.substring(0, 6) || '?'}
      </span>
      <span className="text-[9px] text-slate-500 dark:text-slate-400 truncate mt-0.5">{teacherNames}</span>
      {room?.name && room.name !== 'Biriktirilmagan' && (
        <span
          className={`text-[9px] truncate mt-auto ${
            hasConflict ? 'text-red-600 dark:text-red-300 font-semibold' : 'text-amber-600 dark:text-amber-400'
          }`}
        >
          {room.name}
        </span>
      )}
    </div>
  );
});

/* ───────── Asosiy sahifa ───────── */
export function TimetableEditorPage() {
  const {
    lessons,
    timetable,
    rooms,
    subjects,
    teachers,
    groups,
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
    addTimetableEntry,
    updateTimetableEntry,
    deleteTimetableEntry,
    moveTimetableEntry,
  } = useDataStore(
    useShallow((s) => ({
      lessons: s.lessons,
      timetable: s.timetable,
      rooms: s.rooms,
      subjects: s.subjects,
      teachers: s.teachers,
      groups: s.groups,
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
      addTimetableEntry: s.addTimetableEntry,
      updateTimetableEntry: s.updateTimetableEntry,
      deleteTimetableEntry: s.deleteTimetableEntry,
      moveTimetableEntry: s.moveTimetableEntry,
    }))
  );
  const closedDaySet = useMemo(() => new Set(closedDays), [closedDays]);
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
  const blockedTeacherSet = useMemo(
    () =>
      new Set(
        scheduleOpts.blockedTeacherSlots.map((b) =>
          b.shift ? `${b.id}|s${b.shift}|${b.day}|${b.slot}` : `${b.id}|${b.day}|${b.slot}`
        )
      ),
    [scheduleOpts.blockedTeacherSlots]
  );
  const blockedTeacherGroupSet = useMemo(
    () => new Set(scheduleOpts.blockedTeacherGroupSlots.map((b) => `${b.teacherId}|${b.groupId}|${b.day}|${b.slot}`)),
    [scheduleOpts.blockedTeacherGroupSlots]
  );
  const groupClosedSet = useMemo(
    () => new Set(scheduleOpts.blockedGroupSlots.map((b) => `${b.id}|${b.day}|${b.slot}`)),
    [scheduleOpts.blockedGroupSlots]
  );
  const blockedSubjectSet = useMemo(
    () =>
      new Set(
        scheduleOpts.blockedSubjectSlots.map((b) =>
          b.shift ? `${b.id}|s${b.shift}|${b.day}|${b.slot}` : `${b.id}|${b.day}|${b.slot}`
        )
      ),
    [scheduleOpts.blockedSubjectSlots]
  );

  const navigate = useNavigate();
  const [searchParams] = useSearchParams();

  const [selectedGroupId, setSelectedGroupId] = useState<string>(
    () => searchParams.get('group') || groups[0]?.id || ''
  );
  const [highlightedCell, setHighlightedCell] = useState<string | null>(() => {
    const d = searchParams.get('day');
    const s = searchParams.get('slot');
    return d !== null && s !== null ? `${d}-${s}` : null;
  });
  const [editModal, setEditModal] = useState<{ day: number; slot: number; entryId?: string } | null>(null);
  const [dragOverCell, setDragOverCell] = useState<string | null>(null);
  const [dragEntryId, setDragEntryId] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ kind: 'warn' | 'ok'; text: string } | null>(null);
  const [showPanel, setShowPanel] = useState(true);
  const [panelFilter, setPanelFilter] = useState('');
  const [editorView, setEditorView] = useState<'single' | 'selected' | 'all'>('single');
  const [selectedMultiGroupIds, setSelectedMultiGroupIds] = useState<string[]>(() =>
    groups.length > 0 ? [groups[0].id] : []
  );
  const [showPairTimes, setShowPairTimes] = useState(false);
  const noticeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const selectedGroupObj = useMemo(
    () => groups.find((g) => g.id === selectedGroupId) || null,
    [groups, selectedGroupId]
  );
  const SLOTS = useMemo(
    () =>
      getSlotLabels(
        getGroupPairSlots(selectedGroupObj, shiftPairSlots, groupPairSlots, pairSlots)
      ),
    [selectedGroupObj, shiftPairSlots, groupPairSlots, pairSlots]
  );

  const hiddenSlotEntriesCount = useMemo(
    () => timetable.filter((e) => e.slot >= (scheduleOpts.pairCount || SLOTS.length)).length,
    [timetable, scheduleOpts.pairCount, SLOTS.length]
  );

  // Sync deep-link query params from ConflictsPage
  useEffect(() => {
    const g = searchParams.get('group');
    const d = searchParams.get('day');
    const s = searchParams.get('slot');
    if (g && groups.some((x) => x.id === g)) setSelectedGroupId(g);
    if (d !== null && s !== null) {
      setHighlightedCell(`${d}-${s}`);
      const timer = setTimeout(() => setHighlightedCell(null), 4000);
      return () => clearTimeout(timer);
    }
  }, [searchParams, groups]);

  useEffect(() => {
    if (groups.length > 0 && (!selectedGroupId || !groups.some((g) => g.id === selectedGroupId))) {
      setSelectedGroupId(groups[0].id);
    }
  }, [groups, selectedGroupId]);

  useEffect(() => {
    return () => {
      if (noticeTimerRef.current) clearTimeout(noticeTimerRef.current);
    };
  }, []);

  const showNotice = useCallback((kind: 'warn' | 'ok', text: string) => {
    if (noticeTimerRef.current) clearTimeout(noticeTimerRef.current);
    setNotice({ kind, text });
    noticeTimerRef.current = setTimeout(() => setNotice(null), 5000);
  }, []);

  // O(1) lookup maps
  const lessonMap = useMemo(() => new Map(lessons.map((l) => [l.id, l])), [lessons]);
  const subjectMap = useMemo(() => new Map(subjects.map((s) => [s.id, s])), [subjects]);
  const teacherMap = useMemo(() => new Map(teachers.map((t) => [t.id, t])), [teachers]);
  const roomMap = useMemo(() => new Map(rooms.map((r) => [r.id, r])), [rooms]);
  const entryById = useMemo(() => new Map(timetable.map((e) => [e.id, e])), [timetable]);

  // Real-time conflict analysis across ALL rules (teacher, group w/ SplitTeaching, room, capacity, blocked days/slots)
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

  const lessonPlacedCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const e of timetable) {
      counts.set(e.lessonId, (counts.get(e.lessonId) || 0) + 1);
    }
    return counts;
  }, [timetable]);

  const groupEntryMap = useMemo(() => {
    const map = new Map<string, (typeof timetable)[number]>();
    for (const e of timetable) {
      if (lessonMap.get(e.lessonId)?.groupId === selectedGroupId) {
        map.set(`${e.day}-${e.slot}`, e);
      }
    }
    return map;
  }, [timetable, lessonMap, selectedGroupId]);

  const entryAt = useCallback((day: number, slot: number) => groupEntryMap.get(`${day}-${slot}`), [groupEntryMap]);

  // Fast local conflict check after manual edit/drag (teacher incl. composite names, group w/ SplitTeaching, blocked slots)
  const checkConflicts = useCallback(
    (lessonId: string, day: number, slot: number, _roomId: string, excludeIds: string[] = []) => {
      const lesson = lessonMap.get(lessonId);
      if (!lesson) return [];
      const excluded = new Set(excludeIds);
      const w: string[] = [];

      const gShift = normalizeShift(groups.find((g) => g.id === lesson.groupId)?.shift);
      if (closedDaySet.has(day)) {
        w.push(`${SCHEDULE_DAYS[day]} kuni yopiq qilib belgilangan`);
      }
      if (
        blockedSubjectSet.has(`${lesson.subjectId}|${day}|${slot}`) ||
        blockedSubjectSet.has(`${lesson.subjectId}|s${gShift}|${day}|${slot}`)
      ) {
        w.push(`"${subjectMap.get(lesson.subjectId)?.name || 'Fan'}" fani ${SCHEDULE_DAYS[day]}, ${slot + 1}-parada yopilgan`);
      }
      if (groupClosedSet.has(`${lesson.groupId}|${day}|${slot}`)) {
        w.push(`Bu guruh uchun ${SCHEDULE_DAYS[day]}, ${slot + 1}-para yopilgan`);
      }
      for (const tid of lesson.teacherIds || []) {
        if (
          blockedTeacherSet.has(`${tid}|${day}|${slot}`) ||
          blockedTeacherSet.has(`${tid}|s${gShift}|${day}|${slot}`)
        ) {
          w.push(`${teacherMap.get(tid)?.name || "O'qituvchi"} ${SCHEDULE_DAYS[day]}, ${slot + 1}-parada yopilgan`);
        } else if (blockedTeacherGroupSet.has(`${tid}|${lesson.groupId}|${day}|${slot}`)) {
          w.push(`${teacherMap.get(tid)?.name || "O'qituvchi"} bu guruh uchun ${SCHEDULE_DAYS[day]}, ${slot + 1}-parada yopilgan`);
        }
      }

      const splitNames = (raw: string) =>
        raw
          .split(/[,;\n]/)
          .map((p) => p.trim().replace(/\s+/g, ' ').toLowerCase())
          .filter((p) => p && p !== 'vakant');
      const myPersons = new Set<string>();
      for (const tid of lesson.teacherIds || []) {
        for (const p of splitNames(teacherMap.get(tid)?.name || '')) myPersons.add(p);
      }

      const myGroupObj = groups.find((g) => g.id === lesson.groupId) || null;
      const myIv = getSlotIntervalMinutes(
        getGroupPairSlots(myGroupObj, shiftPairSlots, groupPairSlots, pairSlots),
        slot
      );

      // Check all entries on the same day so teacher overlaps across DIFFERENT para numbers are caught!
      for (const e of timetable) {
        if (e.day !== day || excluded.has(e.id)) continue;
        const other = lessonMap.get(e.lessonId);
        if (!other) continue;
        const sameSplitSelf =
          other.id === lesson.id && lesson.teachingMode === 'SplitTeaching';
        const bothSplit =
          lesson.teachingMode === 'SplitTeaching' &&
          other.teachingMode === 'SplitTeaching' &&
          lesson.subjectId === other.subjectId;
        if (e.slot === slot && other.groupId === lesson.groupId && !bothSplit) {
          w.push('Sinf/guruh konflikti: shu vaqtda boshqa dars bor');
        }
        if (sameSplitSelf) continue;
        const otherGroupObj = groups.find((g) => g.id === other.groupId) || null;
        const otherIv = getSlotIntervalMinutes(
          getGroupPairSlots(otherGroupObj, shiftPairSlots, groupPairSlots, pairSlots),
          e.slot
        );
        const overlapsTime = myIv && otherIv ? timeIntervalsOverlap(myIv, otherIv) : e.slot === slot;
        if (!overlapsTime) continue;

        const sharedId = lesson.teacherIds?.some(
          (t) =>
            (teacherMap.get(t)?.name || '').trim().toLowerCase() !== 'vakant' &&
            other.teacherIds?.includes(t)
        );
        const sharedPerson = other.teacherIds?.some((t) =>
          splitNames(teacherMap.get(t)?.name || '').some((p) => myPersons.has(p))
        );
        if (sharedId || sharedPerson) {
          const otherTime = otherIv
            ? `${String(Math.floor(otherIv.start / 60)).padStart(2, '0')}:${String(otherIv.start % 60).padStart(2, '0')}–${String(Math.floor(otherIv.end / 60)).padStart(2, '0')}:${String(otherIv.end % 60).padStart(2, '0')}`
            : `${e.slot + 1}-para`;
          w.push(`O'qituvchi vaqt to'qnashuvi: shu vaqtda "${subjectMap.get(other.subjectId)?.name}" (${otherTime}) darsida band`);
        }
      }
      return w;
    },
    [timetable, groups, shiftPairSlots, groupPairSlots, pairSlots, lessonMap, subjectMap, teacherMap, closedDaySet, groupClosedSet, blockedSubjectSet, blockedTeacherSet, blockedTeacherGroupSet]
  );

  // Drag & Drop
  const onDragStart = useCallback((e: React.DragEvent, entry: any) => {
    setDragEntryId(entry.id);
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', entry.id);
    (e.currentTarget as HTMLElement).style.opacity = '0.4';
  }, []);

  const onDragEnd = useCallback((e: React.DragEvent) => {
    setDragEntryId(null);
    setDragOverCell(null);
    (e.currentTarget as HTMLElement).style.opacity = '1';
  }, []);

  const onDrop = useCallback(
    (e: React.DragEvent, day: number, slot: number) => {
      e.preventDefault();
      setDragOverCell(null);
      const entryId = e.dataTransfer.getData('text/plain');
      if (!entryId) return;

      const srcEntry = entryById.get(entryId);
      if (!srcEntry || (srcEntry.day === day && srcEntry.slot === slot)) {
        setDragEntryId(null);
        return;
      }

      const target = entryAt(day, slot);
      let w: string[];
      if (target) {
        moveTimetableEntry(entryId, day, slot);
        moveTimetableEntry(target.id, srcEntry.day, srcEntry.slot);
        w = checkConflicts(srcEntry.lessonId, day, slot, srcEntry.roomId, [entryId, target.id]);
      } else {
        moveTimetableEntry(entryId, day, slot);
        w = checkConflicts(srcEntry.lessonId, day, slot, srcEntry.roomId, [entryId]);
      }
      if (w.length > 0) showNotice('warn', w.join(' • '));
      setDragEntryId(null);
    },
    [entryById, entryAt, moveTimetableEntry, checkConflicts, showNotice]
  );

  // Auto-resolve all conflicts
  const handleAutoFixAll = useCallback(() => {
    const res = autoResolveConflicts(timetable, lessons, teachers, groups, rooms, subjects, constraints, scheduleOpts);
    if (res.movedCount > 0) {
      setTimetable(res.entries);
      showNotice(
        'ok',
        `${res.movedCount} ta dars ko'chirildi. Kritik: ${res.beforeHard} → ${res.afterHard}, sifat: ${res.beforeScore}% → ${res.afterScore}%`
      );
    } else {
      showNotice('warn', "Avtomatik ko'chirish uchun bo'sh joy topilmadi — yopiq kun/paralarni yoki o'qituvchi bandligini tekshiring.");
    }
  }, [timetable, lessons, teachers, groups, rooms, subjects, constraints, scheduleOpts, setTimetable, showNotice]);

  // Modal handlers
  const openModal = useCallback(
    (day: number, slot: number) => {
      const entry = entryAt(day, slot);
      setEditModal({ day, slot, entryId: entry?.id });
    },
    [entryAt]
  );

  const activeModalEntry = editModal?.entryId ? entryById.get(editModal.entryId) : undefined;
  const activeModalConflicts = activeModalEntry ? analysis.cellConflicts.get(activeModalEntry.id) || [] : [];
  const activeModalSuggestion = useMemo(() => {
    if (!activeModalEntry || activeModalConflicts.length === 0) return null;
    return findBestPlacement(activeModalEntry, timetable, lessons, groups, rooms, constraints, teachers, scheduleOpts);
  }, [activeModalEntry, activeModalConflicts.length, timetable, lessons, groups, rooms, constraints, teachers, scheduleOpts]);

  const computeRecommendationsForSlot = useCallback(
    (groupId: string, day: number, slot: number): SlotRecommendation[] => {
      if (!groupId) return [];
      const groupLessons = lessons.filter((l) => l.groupId === groupId);
      const daySubjectCounts = new Map<string, number>();
      for (const e of timetable) {
        if (e.day !== day) continue;
        const l = lessonMap.get(e.lessonId);
        if (!l || l.groupId !== groupId) continue;
        daySubjectCounts.set(l.subjectId, (daySubjectCounts.get(l.subjectId) || 0) + 1);
      }

      const recs: SlotRecommendation[] = groupLessons.map((l) => {
        const subject = subjectMap.get(l.subjectId);
        const teacherNames = (l.teacherIds || [])
          .map((tid) => teacherMap.get(tid)?.name || '')
          .filter(Boolean)
          .join(', ');
        const placed = lessonPlacedCounts.get(l.id) || 0;
        const required = l.weeklyHours;
        const missing = Math.max(0, required - placed);
        const sameDayCount = daySubjectCounts.get(l.subjectId) || 0;
        const conflicts = checkConflicts(l.id, day, slot, 'no-room', []);

        let tier: SlotRecommendation['tier'];
        let score = 0;
        let reason = '';

        if (conflicts.length > 0) {
          tier = 'blocked';
          score = -1000;
          reason = conflicts[0];
        } else if (missing > 0 && sameDayCount === 0) {
          tier = 'best';
          score = (placed === 0 ? 500 : 250) + missing * 40;
          reason = placed === 0 ? 'Jadvalda yo‘q · konfliktsiz' : `${missing} para yetishmayapti · bu kunda yo‘q`;
        } else if (missing > 0) {
          tier = 'available';
          score = (placed === 0 ? 180 : 120) + missing * 15;
          reason = `${missing} para qolgan (bu kunda ${sameDayCount} marta bor)`;
        } else if (sameDayCount === 0) {
          tier = 'available';
          score = 60;
          reason = 'Konfliktsiz (reja to‘lgan)';
        } else {
          tier = 'available';
          score = 10;
          reason = `Reja to‘lgan · bu kunda ${sameDayCount} marta bor`;
        }

        return {
          lesson: l,
          subject,
          teacherNames,
          placed,
          required,
          missing,
          sameDayCount,
          conflicts,
          tier,
          score,
          reason,
        };
      });

      recs.sort((a, b) => b.score - a.score || (a.subject?.name || '').localeCompare(b.subject?.name || ''));
      return recs;
    },
    [lessons, timetable, lessonMap, subjectMap, teacherMap, lessonPlacedCounts, checkConflicts]
  );

  const activeModalRecommendations = useMemo(() => {
    if (!editModal || activeModalEntry || !selectedGroupId) return [];
    return computeRecommendationsForSlot(selectedGroupId, editModal.day, editModal.slot);
  }, [editModal, activeModalEntry, selectedGroupId, computeRecommendationsForSlot]);

  const handleApplySuggestion = useCallback(() => {
    if (!activeModalEntry || !activeModalSuggestion) return;
    updateTimetableEntry(activeModalEntry.id, {
      day: activeModalSuggestion.day,
      slot: activeModalSuggestion.slot,
      roomId: activeModalSuggestion.roomId,
    });
    showNotice(
      'ok',
      `Dars ${SCHEDULE_DAYS[activeModalSuggestion.day]}, ${activeModalSuggestion.slot + 1}-paraga ko'chirildi.`
    );
    setEditModal(null);
  }, [activeModalEntry, activeModalSuggestion, updateTimetableEntry, showNotice]);

  const handleSave = useCallback(
    (lessonId: string, roomId: string) => {
      if (!editModal) return;
      const { day, slot, entryId } = editModal;
      if (entryId) updateTimetableEntry(entryId, { lessonId, roomId });
      else addTimetableEntry({ day, slot, lessonId, roomId });
      const w = checkConflicts(lessonId, day, slot, roomId, entryId ? [entryId] : []);
      if (w.length > 0) showNotice('warn', w.join(' • '));
      setEditModal(null);
    },
    [editModal, updateTimetableEntry, addTimetableEntry, checkConflicts, showNotice]
  );

  const handleDelete = useCallback(() => {
    if (editModal?.entryId) deleteTimetableEntry(editModal.entryId);
    setEditModal(null);
  }, [editModal, deleteTimetableEntry]);

  const lessonStats = useMemo(() => {
    if (!selectedGroupId) return [];
    return lessons
      .filter((l) => l.groupId === selectedGroupId)
      .map((l) => ({
        lesson: l,
        subject: subjectMap.get(l.subjectId),
        placed: lessonPlacedCounts.get(l.id) || 0,
        required: l.weeklyHours,
      }));
  }, [selectedGroupId, lessons, subjectMap, lessonPlacedCounts]);

  const groupPlacedSummary = useMemo(() => {
    const req = new Map<string, number>();
    const plc = new Map<string, number>();
    for (const g of groups) {
      req.set(g.id, 0);
      plc.set(g.id, 0);
    }
    for (const l of lessons) {
      req.set(l.groupId, (req.get(l.groupId) || 0) + l.weeklyHours);
      plc.set(l.groupId, (plc.get(l.groupId) || 0) + (lessonPlacedCounts.get(l.id) || 0));
    }
    return { req, plc };
  }, [groups, lessons, lessonPlacedCounts]);

  const allGroupsCellMap = useMemo(() => {
    const map = new Map<string, (typeof timetable)>();
    for (const e of timetable) {
      const l = lessonMap.get(e.lessonId);
      if (!l) continue;
      const k = `${l.groupId}|${e.day}|${e.slot}`;
      const list = map.get(k);
      if (list) list.push(e);
      else map.set(k, [e]);
    }
    return map;
  }, [timetable, lessonMap]);

  const cellKey = (d: number, s: number) => `${d}-${s}`;

  return (
    <div className="h-full flex flex-col gap-3.5">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-xl font-bold tracking-tight text-slate-900 dark:text-white flex items-center gap-2">
            <Edit3 className="w-5 h-5 text-brand-500" />
            Qo&apos;lda tahrirlash va joylashtirish
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Konfliktli kataklar qizil ramka bilan ko&apos;rsatiladi — ustiga bosib bir klikda hal qiling
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {analysis.criticalConflicts.length > 0 && (
            <button
              onClick={handleAutoFixAll}
              className="flex items-center gap-1.5 px-3 py-1.5 bg-red-600 hover:bg-red-700 text-white rounded-lg font-semibold text-xs transition-colors"
            >
              <Wrench className="w-3.5 h-3.5" />
              {analysis.criticalConflicts.length} konflikt — Avto-tuzatish
            </button>
          )}
          <button
            onClick={() => navigate('/conflicts')}
            className="flex items-center gap-1.5 px-3 py-1.5 border border-border bg-card hover:bg-muted text-slate-800 dark:text-slate-100 rounded-lg font-medium text-xs transition-colors"
          >
            <ShieldAlert className="w-3.5 h-3.5 text-slate-500 dark:text-slate-300" /> Audit ({analysis.criticalConflicts.length})
          </button>
          <button
            type="button"
            onClick={() => setShowPairTimes(true)}
            className="flex items-center gap-1.5 px-3 py-1.5 border border-border bg-card hover:bg-indigo-50 hover:text-indigo-700 hover:border-indigo-200 dark:hover:bg-indigo-500/20 dark:hover:text-indigo-200 dark:hover:border-indigo-400/40 text-slate-800 dark:text-slate-100 rounded-lg font-medium text-xs transition-colors"
            title="Para soni va dars vaqtlarini qo'lda kiritish"
          >
            <Clock className="w-3.5 h-3.5 text-indigo-500 dark:text-indigo-300" /> Dars vaqtlari ({SLOTS.length}p)
          </button>
          <button
            onClick={() => setShowPanel(!showPanel)}
            className={`flex items-center gap-1.5 px-3 py-1.5 border rounded-lg font-semibold text-xs transition-colors ${
              showPanel
                ? 'bg-brand-50 dark:bg-blue-500/20 border-brand-300 dark:border-blue-300/60 text-brand-700 dark:!text-blue-100 shadow-sm'
                : 'bg-card border-border text-slate-700 dark:text-slate-100 hover:bg-muted'
            }`}
          >
            <MousePointerClick className="w-3.5 h-3.5" /> Darslar paneli
          </button>
          <button
            onClick={() => navigate('/timetable/generate')}
            className="flex items-center gap-1.5 px-3.5 py-1.5 bg-brand-600 text-white rounded-lg hover:bg-brand-700 font-medium text-xs transition-colors"
          >
            <Sparkles className="w-3.5 h-3.5" /> AI Yaratish
          </button>
        </div>
      </div>

      {/* Hidden legacy slot warning */}
      {hiddenSlotEntriesCount > 0 && (
        <div className="rounded-xl px-3.5 py-2.5 border border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-900/20 flex flex-wrap items-center justify-between gap-2 text-xs text-amber-800 dark:text-amber-200">
          <div className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0 text-amber-600" />
            <span>
              Eski jadvalda {SLOTS.length} paraga sig&apos;maydigan <strong>{hiddenSlotEntriesCount} ta dars</strong> ({SLOTS.length + 1}+ qatorda) bor.
            </span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setShowPairTimes(true)}
              className="px-2.5 py-1 rounded-md border border-amber-300 dark:border-amber-700 bg-white dark:bg-slate-800 font-semibold hover:bg-amber-100"
            >
              Para qo&apos;shish
            </button>
            <button
              type="button"
              onClick={() => navigate('/timetable/generate')}
              className="px-2.5 py-1 rounded-md bg-amber-600 hover:bg-amber-700 text-white font-semibold"
            >
              Qayta tuzish
            </button>
          </div>
        </div>
      )}

      {/* Notice */}
      {notice && (
        <div
          className={`rounded-xl px-3.5 py-2.5 border flex items-center gap-2 text-xs font-medium ${
            notice.kind === 'ok'
              ? 'bg-green-50 dark:bg-green-900/20 border-green-200 dark:border-green-800 text-green-700 dark:text-green-300'
              : 'bg-amber-50 dark:bg-amber-900/20 border-amber-200 dark:border-amber-800 text-amber-700 dark:text-amber-300'
          }`}
        >
          {notice.kind === 'ok' ? (
            <Check className="w-4 h-4 shrink-0" />
          ) : (
            <AlertTriangle className="w-4 h-4 shrink-0" />
          )}
          <div className="flex-1">{notice.text}</div>
          <button onClick={() => setNotice(null)} className="p-0.5 hover:opacity-70">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Group selector + view toggle + coverage pills */}
      <div className="flex flex-wrap items-center gap-2 bg-card p-2.5 rounded-xl border shadow-sm">
        <div className="flex items-center rounded-lg border border-border overflow-hidden shrink-0">
          <button
            type="button"
            onClick={() => setEditorView('single')}
            className={`px-3 py-1.5 text-xs font-semibold transition-colors ${
              editorView === 'single'
                ? 'bg-brand-600 text-white'
                : 'bg-background text-muted-foreground hover:bg-muted'
            }`}
          >
            Bitta guruh
          </button>
          <button
            type="button"
            onClick={() => {
              setEditorView('selected');
              if (selectedMultiGroupIds.length === 0 && groups.length > 0) {
                setSelectedMultiGroupIds([selectedGroupId || groups[0].id]);
              }
            }}
            className={`px-3 py-1.5 text-xs font-semibold transition-colors ${
              editorView === 'selected'
                ? 'bg-brand-600 text-white'
                : 'bg-background text-muted-foreground hover:bg-muted'
            }`}
          >
            Tanlangan ({selectedMultiGroupIds.length})
          </button>
          <button
            type="button"
            onClick={() => setEditorView('all')}
            className={`px-3 py-1.5 text-xs font-semibold transition-colors ${
              editorView === 'all'
                ? 'bg-brand-600 text-white'
                : 'bg-background text-muted-foreground hover:bg-muted'
            }`}
          >
            Barcha guruhlar ({groups.length})
          </button>
        </div>

        {editorView === 'single' && (
          <div className="flex items-center gap-1.5 overflow-x-auto flex-1 min-w-0 custom-scrollbar">
            {groups.map((g) => {
              const req = groupPlacedSummary.req.get(g.id) || 0;
              const active = g.id === selectedGroupId;
              const done = req > 0 && (groupPlacedSummary.plc.get(g.id) || 0) >= req;
              return (
                <button
                  key={g.id}
                  type="button"
                  onClick={() => setSelectedGroupId(g.id)}
                  className={`px-2.5 py-1 rounded-lg text-xs font-semibold border whitespace-nowrap transition-colors ${
                    active
                      ? 'bg-brand-600 text-white border-brand-600'
                      : done
                        ? 'bg-green-50 dark:bg-green-900/15 border-green-200 dark:border-green-800 text-green-700 dark:text-green-300'
                        : req === 0
                          ? 'bg-amber-50 dark:bg-amber-900/15 border-amber-200 dark:border-amber-800 text-amber-700 dark:text-amber-300'
                          : 'bg-background border-border text-foreground hover:bg-muted'
                  }`}
                >
                  {g.name}
                </button>
              );
            })}
          </div>
        )}

        {editorView === 'selected' && (
          <div className="w-full space-y-2 pt-2 border-t border-border/50">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-semibold text-muted-foreground">
                Ko&apos;rish/tahrirlash uchun bir nechta guruhni tanlang (barcha nomlar to&apos;liq ko&apos;rsatiladi):
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setSelectedMultiGroupIds(groups.map((g) => g.id))}
                  className="text-brand-600 dark:text-blue-300 font-semibold hover:underline"
                >
                  Barchasi
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedMultiGroupIds([])}
                  className="text-muted-foreground hover:underline"
                >
                  Tozalash
                </button>
              </div>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {groups.map((g) => {
                const checked = selectedMultiGroupIds.includes(g.id);
                return (
                  <button
                    key={g.id}
                    type="button"
                    onClick={() =>
                      setSelectedMultiGroupIds((prev) =>
                        prev.includes(g.id) ? prev.filter((x) => x !== g.id) : [...prev, g.id]
                      )
                    }
                    className={`px-2.5 py-1 rounded-full text-xs font-semibold border transition-colors ${
                      checked
                        ? 'bg-brand-600 text-white border-blue-300/70'
                        : 'bg-background/50 border-border text-foreground hover:bg-muted'
                    }`}
                  >
                    {checked ? '✓ ' : ''}
                    {g.name}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {editorView === 'all' && (
          <span className="text-xs text-muted-foreground">
            Istalgan katakka bosib shu guruh va parani darhol tahrirlang
          </span>
        )}
      </div>

      {/* Grid + Panel */}
      <div className="flex-1 flex gap-3 overflow-hidden min-h-0">
        {editorView === 'all' || editorView === 'selected' ? (
          <div className="flex-1 glass-panel rounded-xl overflow-auto custom-scrollbar">
            <div className="min-w-[920px] p-3">
              <table className="w-full border-collapse text-xs">
                <thead>
                  <tr>
                    <th className="border p-2 glass-sticky font-bold sticky left-0 z-20 min-w-[96px]">
                      Guruh
                    </th>
                    {SCHEDULE_DAYS.map((day, dIdx) => (
                      <th
                        key={day}
                        colSpan={SLOTS.length}
                        className={`border p-1.5 font-bold text-center ${
                          closedDaySet.has(dIdx)
                            ? 'bg-slate-200 dark:bg-slate-800 text-slate-500 line-through'
                            : 'bg-brand-50 dark:bg-brand-900/30 text-brand-800 dark:text-brand-200'
                        }`}
                      >
                        {day}{closedDaySet.has(dIdx) ? ' (Yopiq)' : ''}
                      </th>
                    ))}
                  </tr>
                  <tr>
                    <th className="border p-1 glass-sticky sticky left-0 z-20 text-[10px] text-slate-600 dark:text-slate-300">
                      Para
                    </th>
                    {SCHEDULE_DAYS.map((_d, di) =>
                      SLOTS.map((_s, si) => (
                        <th
                          key={`${di}-${si}`}
                          className="border p-0.5 bg-slate-50 dark:bg-slate-800/50 text-[9px] text-slate-500 text-center w-14"
                        >
                          {si + 1}
                        </th>
                      ))
                    )}
                  </tr>
                </thead>
                <tbody>
                  {(editorView === 'selected'
                    ? groups.filter((g) => selectedMultiGroupIds.includes(g.id))
                    : groups
                  ).map((g) => (
                    <tr key={g.id}>
                      <td className="border p-2 font-bold sticky left-0 glass-sticky z-10 whitespace-nowrap shadow-[2px_0_5px_-2px_rgba(0,0,0,0.12)]">
                        <div>{g.name}</div>
                        <div className="text-[9px] font-medium text-muted-foreground">
                          {normalizeShift(g.shift)}-smena
                        </div>
                      </td>
                      {SCHEDULE_DAYS.map((_d, di) =>
                        SLOTS.map((_s, si) => {
                          const cellEntries = allGroupsCellMap.get(`${g.id}|${di}|${si}`) || [];
                          const hasConflict = cellEntries.some(
                            (ce) => (analysis.cellConflicts.get(ce.id)?.length || 0) > 0
                          );
                          return (
                            <td
                              key={`${di}-${si}`}
                              onClick={() => {
                                setSelectedGroupId(g.id);
                                setEditorView('single');
                                setEditModal({ day: di, slot: si, entryId: cellEntries[0]?.id });
                              }}
                              title={`${g.name} — ${SCHEDULE_DAYS[di]}, ${si + 1}-para${closedDaySet.has(di) || groupClosedSet.has(`${g.id}|${di}|${si}`) ? ' (Yopiq)' : ' (tahrirlash)'}`}
                              className={`border p-0.5 h-11 text-center cursor-pointer transition-colors ${
                                hasConflict
                                  ? 'bg-red-50 dark:bg-red-900/30 ring-2 ring-inset ring-red-500'
                                  : closedDaySet.has(di) || groupClosedSet.has(`${g.id}|${di}|${si}`)
                                    ? 'bg-slate-200 dark:bg-slate-800/70'
                                    : 'hover:bg-brand-50/50 dark:hover:bg-slate-800'
                              }`}
                            >
                              {cellEntries.length > 0 && (
                                <div className="flex flex-col gap-0.5 h-full justify-center">
                                  {cellEntries.map((ce) => {
                                    const l = lessonMap.get(ce.lessonId);
                                    const sub = l ? subjectMap.get(l.subjectId) : null;
                                    if (!sub) return null;
                                    return (
                                      <div
                                        key={ce.id}
                                        className="rounded px-0.5 text-[9px] font-bold truncate"
                                        style={{
                                          backgroundColor: `${sub.color}22`,
                                          borderBottom: `2px solid ${sub.color}`,
                                        }}
                                      >
                                        {sub.shortName || sub.name.substring(0, 4)}
                                      </div>
                                    );
                                  })}
                                </div>
                              )}
                            </td>
                          );
                        })
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        ) : (
        <div className="flex-1 glass-panel rounded-xl overflow-auto custom-scrollbar">
          <div className="min-w-[780px] p-3">
            <table className="w-full border-collapse">
              <thead>
                <tr>
                  <th
                    onClick={() => setShowPairTimes(true)}
                    title="Dars vaqtlarini qo'lda kiritish uchun bosing"
                    className="border p-2.5 bg-slate-100 dark:bg-slate-800 font-bold text-xs text-slate-700 dark:text-slate-300 w-24 cursor-pointer hover:bg-indigo-50 dark:hover:bg-indigo-900/25 hover:text-indigo-700 dark:hover:text-indigo-300 transition-colors"
                  >
                    <span className="inline-flex items-center justify-center gap-1">
                      <Clock className="w-3 h-3 text-indigo-500" />
                      Vaqt
                    </span>
                  </th>
                  {SCHEDULE_DAYS.map((d, dIdx) => (
                    <th
                      key={d}
                      className={`border p-2.5 font-bold text-xs w-[14%] ${
                        closedDaySet.has(dIdx)
                          ? 'bg-slate-200 dark:bg-slate-800 text-slate-500 line-through'
                          : 'bg-slate-50 dark:bg-slate-800/50 text-slate-700 dark:text-slate-200'
                      }`}
                    >
                      {d}{closedDaySet.has(dIdx) ? ' (Yopiq)' : ''}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {SLOTS.map((slotTime, si) => (
                  <tr key={si}>
                    <td
                      onClick={() => setShowPairTimes(true)}
                      title="Dars vaqtlarini o'zgartirish uchun bosing"
                      className="border p-2 bg-slate-50 dark:bg-slate-800/50 text-center whitespace-pre-line cursor-pointer hover:bg-indigo-50 dark:hover:bg-indigo-900/25 transition-colors"
                    >
                      <span className="block text-xs font-bold text-slate-700 dark:text-slate-300">
                        {slotTime.split('\n')[0]}
                      </span>
                      <span className="text-[10px] text-slate-500">{slotTime.split('\n')[1]}</span>
                    </td>
                    {SCHEDULE_DAYS.map((_, di) => {
                      const entry = entryAt(di, si);
                      const key = cellKey(di, si);
                      const isOver = dragOverCell === key;
                      const isHighlighted = highlightedCell === key;
                      const isDragSrc = dragEntryId && entry?.id === dragEntryId;

                      if (!entry) {
                        const isDayClosed = closedDaySet.has(di) || groupClosedSet.has(`${selectedGroupId}|${di}|${si}`);
                        return (
                          <td
                            key={key}
                            className={`border p-1 h-[84px] cursor-pointer group/cell ${
                              isOver
                                ? 'bg-brand-100 dark:bg-brand-900/40 ring-2 ring-brand-400 ring-inset'
                                : isHighlighted
                                  ? 'ring-2 ring-amber-500 ring-inset bg-amber-50/40 dark:bg-amber-500/15'
                                  : isDayClosed
                                    ? 'bg-slate-100/90 dark:bg-slate-800/70'
                                    : 'hover:bg-slate-50 dark:hover:bg-slate-800/50'
                            }`}
                            onClick={() => openModal(di, si)}
                            onDragOver={(e) => {
                              e.preventDefault();
                              setDragOverCell(key);
                            }}
                            onDragLeave={() => setDragOverCell(null)}
                            onDrop={(e) => onDrop(e, di, si)}
                          >
                            {isDayClosed ? (
                              <div className="w-full h-full flex items-center justify-center text-[10px] font-semibold text-slate-400">
                                Yopiq
                              </div>
                            ) : (
                              <div
                                className="w-full h-full flex flex-col items-center justify-center gap-0.5 opacity-0 group-hover/cell:opacity-100 transition-opacity"
                                title="Bo‘sh joyga tavsiya qilinadigan fanlarni ko‘rish uchun bosing"
                              >
                                <Plus className="w-4 h-4 text-emerald-600 dark:text-emerald-300" />
                                <span className="text-[9px] font-semibold text-emerald-700 dark:text-emerald-300">
                                  {si >= 3 ? "4-p tavsiya" : "Tavsiya"}
                                </span>
                              </div>
                            )}
                          </td>
                        );
                      }

                      const lesson = lessonMap.get(entry.lessonId);
                      const subject = lesson ? subjectMap.get(lesson.subjectId) : null;
                      const room = roomMap.get(entry.roomId);
                      const tNames =
                        lesson?.teacherIds?.map((tid) => teacherMap.get(tid)?.name || '').join(', ') || '';
                      const cellIssues = analysis.cellConflicts.get(entry.id);

                      return (
                        <td
                          key={key}
                          className={`border p-1 h-[84px] ${isDragSrc ? 'opacity-40' : ''} ${
                            isOver
                              ? 'bg-brand-100 dark:bg-brand-900/40 ring-2 ring-brand-400 ring-inset'
                              : isHighlighted
                                ? 'ring-2 ring-amber-500 ring-inset'
                                : ''
                          }`}
                          onDragOver={(e) => {
                            e.preventDefault();
                            setDragOverCell(key);
                          }}
                          onDragLeave={() => setDragOverCell(null)}
                          onDrop={(e) => onDrop(e, di, si)}
                        >
                          <LessonCard
                            subject={subject}
                            room={room}
                            teacherNames={tNames}
                            conflicts={cellIssues}
                            onDragStart={(e) => onDragStart(e, entry)}
                            onDragEnd={onDragEnd}
                            onClick={() => openModal(di, si)}
                          />
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
        )}

        {/* Side lesson panel */}
        {showPanel && editorView === 'single' && (
          <div className="w-60 glass-panel rounded-xl flex flex-col overflow-hidden shrink-0">
            <div className="p-2.5 border-b border-border/60 bg-white/25 dark:bg-white/5">
              <h3 className="font-bold text-xs text-slate-700 dark:text-slate-300 mb-1.5">Darslar ro&apos;yxati</h3>
              <input
                type="text"
                placeholder="Qidirish..."
                value={panelFilter}
                onChange={(e) => setPanelFilter(e.target.value)}
                className="w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg px-2.5 py-1 text-xs"
              />
            </div>
            <div className="flex-1 overflow-y-auto p-2 space-y-1 custom-scrollbar">
              {lessonStats
                .filter(
                  (ls) => !panelFilter || ls.subject?.name?.toLowerCase().includes(panelFilter.toLowerCase())
                )
                .map((ls) => {
                  const done = ls.placed >= ls.required;
                  return (
                    <div
                      key={ls.lesson.id}
                      className={`flex items-center gap-2 p-2 rounded-lg border text-xs ${
                        done
                          ? 'bg-green-50 dark:bg-green-900/10 border-green-200 opacity-65'
                          : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700'
                      }`}
                    >
                      <div
                        className="w-2.5 h-2.5 rounded-full shrink-0"
                        style={{ backgroundColor: ls.subject?.color || '#94a3b8' }}
                      />
                      <div className="flex-1 min-w-0">
                        <div className="font-bold text-slate-800 dark:text-slate-200 truncate">
                          {ls.subject?.shortName || ls.subject?.name || '?'}
                        </div>
                        <div className="text-[10px] text-slate-500 dark:text-slate-300 truncate">
                          {ls.lesson.teacherIds
                            ?.map((tid) => teacherMap.get(tid)?.name?.split(' ')[0] || '')
                            .join(', ')}
                        </div>
                      </div>
                      <span
                        className={`font-bold px-1.5 py-0.5 rounded-full tabular-nums ${
                          done ? 'bg-green-100 text-green-700 dark:bg-emerald-500/25 dark:text-emerald-200' : 'bg-slate-100 dark:bg-slate-700 text-slate-600 dark:text-slate-200'
                        }`}
                      >
                        {ls.placed}/{ls.required}
                      </span>
                    </div>
                  );
                })}
            </div>
          </div>
        )}
      </div>

      {/* Modal */}
      {editModal && (
        <CellEditModal
          onClose={() => setEditModal(null)}
          day={editModal.day}
          slotLabel={(SLOTS[editModal.slot] || `${editModal.slot + 1}-para`).split('\n')[0]}
          lessons={lessons}
          rooms={rooms}
          subjects={subjects}
          teachers={teachers}
          groups={groups}
          defaultGroupId={selectedGroupId || undefined}
          existingEntry={activeModalEntry}
          existingConflicts={activeModalConflicts}
          suggestion={activeModalSuggestion}
          recommendations={activeModalRecommendations}
          onSave={handleSave}
          onDelete={editModal.entryId ? handleDelete : undefined}
          onApplySuggestion={activeModalSuggestion ? handleApplySuggestion : undefined}
        />
      )}
      <PairTimesModal isOpen={showPairTimes} onClose={() => setShowPairTimes(false)} />
    </div>
  );
}
