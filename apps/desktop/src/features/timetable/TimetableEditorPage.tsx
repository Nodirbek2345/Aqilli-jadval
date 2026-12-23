import { useState, useCallback, useMemo, useEffect, useRef, memo } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { useDataStore } from '../../stores/useDataStore';
import {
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
import {
  analyzeTimetableConflicts,
  autoResolveConflicts,
  findBestPlacement,
  SCHEDULE_DAYS,
  type PlacementSuggestion,
} from '../../lib/conflictResolver';

const SLOTS = [
  '1-soat\n8:00-8:45',
  '2-soat\n8:55-9:40',
  '3-soat\n9:50-10:35',
  '4-soat\n10:50-11:35',
  '5-soat\n11:45-12:30',
  '6-soat\n12:40-13:25',
  '7-soat\n13:35-14:20',
];

/* ───────── Modal ───────── */
function CellEditModal({
  onClose,
  day,
  slot,
  lessons,
  rooms,
  subjects,
  teachers,
  groups,
  existingEntry,
  existingConflicts,
  suggestion,
  onSave,
  onDelete,
  onApplySuggestion,
}: {
  onClose: () => void;
  day: number;
  slot: number;
  lessons: any[];
  rooms: any[];
  subjects: any[];
  teachers: any[];
  groups: any[];
  existingEntry?: any;
  existingConflicts: string[];
  suggestion: PlacementSuggestion | null;
  onSave: (lessonId: string, roomId: string) => void;
  onDelete?: () => void;
  onApplySuggestion?: () => void;
}) {
  const [lessonId, setLessonId] = useState(existingEntry?.lessonId || '');
  const [roomId, setRoomId] = useState(existingEntry?.roomId || rooms[0]?.id || '');
  const [filterGroup, setFilterGroup] = useState('');

  const filtered = filterGroup ? lessons.filter((l: any) => l.groupId === filterGroup) : lessons;
  const selLesson = lessons.find((l: any) => l.id === lessonId);
  const selSubject = selLesson ? subjects.find((s: any) => s.id === selLesson.subjectId) : null;
  const getName = (list: any[], id: string) => list.find((x: any) => x.id === id)?.name || '';

  return (
    <div className="fixed inset-0 bg-black/55 flex items-center justify-center z-50" onClick={onClose}>
      <div
        className="bg-white dark:bg-slate-900 rounded-2xl shadow-xl border border-slate-200 dark:border-slate-700 w-full max-w-lg mx-4 overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between p-4 border-b border-slate-100 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50">
          <div>
            <h3 className="font-bold text-base text-slate-900 dark:text-white flex items-center gap-2">
              {existingEntry ? <Edit3 className="w-4 h-4 text-brand-500" /> : <Plus className="w-4 h-4 text-green-500" />}
              {existingEntry ? 'Darsni tahrirlash' : "Dars qo'shish"}
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              {SCHEDULE_DAYS[day]} — {SLOTS[slot].split('\n')[0]}
            </p>
          </div>
          <button onClick={onClose} className="p-1.5 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg">
            <X className="w-4 h-4 text-slate-400" />
          </button>
        </div>

        <div className="p-4 space-y-3">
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
                  Konfliktsiz joyga ko&apos;chirish ({SCHEDULE_DAYS[suggestion.day]}, {suggestion.slot + 1}-soat
                  {suggestion.roomId !== 'no-room' ? `, ${getName(rooms, suggestion.roomId)}` : ''})
                </button>
              )}
            </div>
          )}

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

          <select
            value={roomId}
            onChange={(e) => setRoomId(e.target.value)}
            className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2 text-sm"
          >
            <option value="">— Xonani tanlang —</option>
            {rooms.map((r: any) => (
              <option key={r.id} value={r.id}>
                {r.name} ({r.capacity} o&apos;rin)
              </option>
            ))}
          </select>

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

        <div className="flex items-center justify-between p-4 border-t border-slate-100 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/30">
          {existingEntry && onDelete ? (
            <button
              onClick={onDelete}
              className="flex items-center gap-1.5 px-3 py-1.5 text-red-600 hover:bg-red-50 dark:hover:bg-red-900/20 rounded-lg text-xs font-medium"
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
              onClick={() => lessonId && roomId && onSave(lessonId, roomId)}
              disabled={!lessonId || !roomId}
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
      <span
        className={`text-[9px] truncate mt-auto ${
          hasConflict ? 'text-red-600 dark:text-red-300 font-semibold' : 'text-amber-600 dark:text-amber-400'
        }`}
      >
        {room?.name || '—'}
      </span>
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
      setTimetable: s.setTimetable,
      addTimetableEntry: s.addTimetableEntry,
      updateTimetableEntry: s.updateTimetableEntry,
      deleteTimetableEntry: s.deleteTimetableEntry,
      moveTimetableEntry: s.moveTimetableEntry,
    }))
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
  const noticeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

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

  // Real-time conflict analysis across ALL rules (teacher, group w/ SplitTeaching, room, capacity)
  const analysis = useMemo(
    () =>
      analyzeTimetableConflicts(
        timetable,
        lessons,
        teachers,
        groups,
        rooms,
        subjects,
        constraints
      ),
    [timetable, lessons, teachers, groups, rooms, subjects, constraints]
  );

  const slotEntriesMap = useMemo(() => {
    const map = new Map<string, typeof timetable>();
    for (const e of timetable) {
      const k = `${e.day}-${e.slot}`;
      const list = map.get(k);
      if (list) list.push(e);
      else map.set(k, [e]);
    }
    return map;
  }, [timetable]);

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

  // Fast local conflict check after manual edit/drag (checks teacher, group w/ SplitTeaching, room, capacity)
  const checkConflicts = useCallback(
    (lessonId: string, day: number, slot: number, roomId: string, excludeIds: string[] = []) => {
      const lesson = lessonMap.get(lessonId);
      if (!lesson) return [];
      const excluded = new Set(excludeIds);
      const w: string[] = [];

      if (roomId && roomId !== 'no-room') {
        const room = roomMap.get(roomId);
        const group = groups.find((g) => g.id === lesson.groupId);
        if (room && group && group.studentCount > room.capacity) {
          w.push(`Xona sig'imi yetarli emas: ${room.name} (${room.capacity} < ${group.studentCount})`);
        }
      }

      const candidates = slotEntriesMap.get(`${day}-${slot}`) || [];
      for (const e of candidates) {
        if (excluded.has(e.id)) continue;
        if (roomId && roomId !== 'no-room' && e.roomId === roomId) {
          w.push(`Xona konflikti: "${roomMap.get(roomId)?.name}" shu vaqtda band`);
        }
        const other = lessonMap.get(e.lessonId);
        if (!other) continue;
        if (lesson.teacherIds?.some((t) => other.teacherIds?.includes(t))) {
          w.push(`O'qituvchi konflikti: shu vaqtda "${subjectMap.get(other.subjectId)?.name}" darsida band`);
        }
        const bothSplit = lesson.teachingMode === 'SplitTeaching' && other.teachingMode === 'SplitTeaching';
        if (other.groupId === lesson.groupId && !bothSplit) {
          w.push('Sinf/guruh konflikti: shu vaqtda boshqa dars bor');
        }
      }
      return w;
    },
    [lessonMap, subjectMap, roomMap, groups, slotEntriesMap]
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
    const res = autoResolveConflicts(timetable, lessons, teachers, groups, rooms, subjects, constraints);
    if (res.movedCount > 0) {
      setTimetable(res.entries);
      showNotice(
        'ok',
        `${res.movedCount} ta dars ko'chirildi. Kritik: ${res.beforeHard} → ${res.afterHard}, sifat: ${res.beforeScore}% → ${res.afterScore}%`
      );
    } else {
      showNotice('warn', "Avtomatik ko'chirish uchun bo'sh joy topilmadi — xonalar yoki dars yuklamasini tekshiring.");
    }
  }, [timetable, lessons, teachers, groups, rooms, subjects, constraints, setTimetable, showNotice]);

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
    return findBestPlacement(activeModalEntry, timetable, lessons, groups, rooms, constraints);
  }, [activeModalEntry, activeModalConflicts.length, timetable, lessons, groups, rooms, constraints]);

  const handleApplySuggestion = useCallback(() => {
    if (!activeModalEntry || !activeModalSuggestion) return;
    updateTimetableEntry(activeModalEntry.id, {
      day: activeModalSuggestion.day,
      slot: activeModalSuggestion.slot,
      roomId: activeModalSuggestion.roomId,
    });
    showNotice(
      'ok',
      `Dars ${SCHEDULE_DAYS[activeModalSuggestion.day]}, ${activeModalSuggestion.slot + 1}-soatga ko'chirildi.`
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
            className="flex items-center gap-1.5 px-3 py-1.5 border border-border bg-card hover:bg-muted rounded-lg font-medium text-xs transition-colors"
          >
            <ShieldAlert className="w-3.5 h-3.5 text-slate-500" /> Audit ({analysis.criticalConflicts.length})
          </button>
          <button
            onClick={() => setShowPanel(!showPanel)}
            className={`flex items-center gap-1.5 px-3 py-1.5 border rounded-lg font-medium text-xs transition-colors ${
              showPanel
                ? 'bg-brand-50 dark:bg-brand-900/20 border-brand-200 text-brand-700'
                : 'bg-card border-border text-slate-600 hover:bg-muted'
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

      {/* Group selector */}
      <div className="flex items-center gap-3 bg-card p-2.5 rounded-xl border shadow-sm">
        <label className="text-xs font-semibold text-slate-600 dark:text-slate-400">Sinf / Guruh:</label>
        <select
          value={selectedGroupId}
          onChange={(e) => setSelectedGroupId(e.target.value)}
          className="bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-1.5 text-xs font-medium min-w-[180px]"
        >
          {groups.map((g) => (
            <option key={g.id} value={g.id}>
              {g.name}
            </option>
          ))}
        </select>
        <span className="ml-auto text-[11px] text-slate-400 hidden sm:inline">
          Darsni sudrab ko&apos;chiring yoki katak ustiga bosing
        </span>
      </div>

      {/* Grid + Panel */}
      <div className="flex-1 flex gap-3 overflow-hidden min-h-0">
        <div className="flex-1 bg-white dark:bg-slate-900 rounded-xl border shadow-sm overflow-auto custom-scrollbar">
          <div className="min-w-[780px] p-3">
            <table className="w-full border-collapse">
              <thead>
                <tr>
                  <th className="border p-2.5 bg-slate-100 dark:bg-slate-800 font-bold text-xs text-slate-700 dark:text-slate-300 w-24">
                    Vaqt
                  </th>
                  {SCHEDULE_DAYS.map((d) => (
                    <th
                      key={d}
                      className="border p-2.5 bg-slate-50 dark:bg-slate-800/50 font-bold text-xs text-slate-700 dark:text-slate-200 w-[14%]"
                    >
                      {d}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {SLOTS.map((slotTime, si) => (
                  <tr key={si}>
                    <td className="border p-2 bg-slate-50 dark:bg-slate-800/50 text-center whitespace-pre-line">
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
                        return (
                          <td
                            key={key}
                            className={`border p-1 h-[84px] cursor-pointer group/cell ${
                              isOver
                                ? 'bg-brand-100 dark:bg-brand-900/40 ring-2 ring-brand-400 ring-inset'
                                : isHighlighted
                                  ? 'ring-2 ring-amber-500 ring-inset bg-amber-50/40'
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
                            <div className="w-full h-full flex items-center justify-center opacity-0 group-hover/cell:opacity-100">
                              <Plus className="w-4 h-4 text-slate-300 dark:text-slate-600" />
                            </div>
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

        {/* Side lesson panel */}
        {showPanel && (
          <div className="w-60 bg-white dark:bg-slate-900 rounded-xl border shadow-sm flex flex-col overflow-hidden shrink-0">
            <div className="p-2.5 border-b bg-slate-50 dark:bg-slate-800/50">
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
                        <div className="text-[10px] text-slate-400 truncate">
                          {ls.lesson.teacherIds
                            ?.map((tid) => teacherMap.get(tid)?.name?.split(' ')[0] || '')
                            .join(', ')}
                        </div>
                      </div>
                      <span
                        className={`font-bold px-1.5 py-0.5 rounded-full tabular-nums ${
                          done ? 'bg-green-100 text-green-600' : 'bg-slate-100 dark:bg-slate-700 text-slate-500'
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
          slot={editModal.slot}
          lessons={lessons}
          rooms={rooms}
          subjects={subjects}
          teachers={teachers}
          groups={groups}
          existingEntry={activeModalEntry}
          existingConflicts={activeModalConflicts}
          suggestion={activeModalSuggestion}
          onSave={handleSave}
          onDelete={editModal.entryId ? handleDelete : undefined}
          onApplySuggestion={activeModalSuggestion ? handleApplySuggestion : undefined}
        />
      )}
    </div>
  );
}
