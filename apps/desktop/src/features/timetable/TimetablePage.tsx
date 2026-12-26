import { useState, useRef, useMemo, useEffect, useCallback, Fragment } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { useDataStore, type TimetableEntry } from '../../stores/useDataStore';
import { Calendar, Clock, Loader2, Trash2, Printer, FileText, FileSpreadsheet, Image as ImageIcon, ChevronDown, Sparkles, Filter, Users, UserCog, DoorOpen, AlertTriangle, CheckCircle2, Archive, Plus, Lock, Copy, X } from 'lucide-react';
import { invoke } from '@tauri-apps/api/core';
import { save } from '@tauri-apps/plugin-dialog';
import { writeFile } from '@tauri-apps/plugin-fs';
import { useNavigate } from 'react-router-dom';
import { AiAuditPanel } from '../../components/AiAuditPanel';
import { OfficialExportModal } from '../../components/OfficialExportModal';
import { PairTimesModal } from '../../components/PairTimesModal';
import { useTerminology } from '../../hooks/useTerminology';
import { analyzeTimetableConflicts } from '../../lib/conflictResolver';
import { buildScheduleSnapshot } from '../../lib/scheduleSnapshot';
import { buildScheduleDoc } from '../../lib/scheduleDoc';
import {
  collectBlockedSubjectSlots,
  collectBlockedGroupSlots,
  collectBlockedTeacherSlots,
  collectBlockedTeacherGroupSlots,
  getGroupPairSlots,
  getMaxPairCountAcrossGroups,
  getNormalizedPairSlots,
  getSlotLabels,
  normalizeShift,
  parseTimeToMinutes,
} from '../../lib/scheduleConfig';

const DAYS = ['Dushanba', 'Seshanba', 'Chorshanba', 'Payshanba', 'Juma', 'Shanba'];

export function TimetablePage({ viewMode = 'weekly' }: { viewMode?: 'weekly' | 'daily' | 'group' | 'teacher' | 'room' }) {
  const {
    lessons,
    timetable,
    timetableId,
    rooms,
    subjects,
    teachers,
    groups,
    constraints,
    exportHeader,
    institutionType,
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
    clearTimetableForGroups,
    institutionName,
    savedTimetables,
    activeSavedId,
    activeSavedLocked,
    startNewTimetable,
    openSavedTimetable,
  } = useDataStore(
    useShallow((s) => ({
      lessons: s.lessons,
      timetable: s.timetable,
      timetableId: s.timetableId,
      rooms: s.rooms,
      subjects: s.subjects,
      teachers: s.teachers,
      groups: s.groups,
      constraints: s.constraints,
      exportHeader: s.exportHeader,
      institutionType: s.institutionType,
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
      clearTimetableForGroups: s.clearTimetableForGroups,
      institutionName: s.institutionName,
      savedTimetables: s.savedTimetables,
      activeSavedId: s.activeSavedId,
      activeSavedLocked: s.activeSavedLocked,
      startNewTimetable: s.startNewTimetable,
      openSavedTimetable: s.openSavedTimetable,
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
  const groupClosedSet = useMemo(
    () => new Set(scheduleOpts.blockedGroupSlots.map((b) => `${b.id}|${b.day}|${b.slot}`)),
    [scheduleOpts.blockedGroupSlots]
  );
  const { t } = useTerminology();
  const [exporting, setExporting] = useState(false);
  const [exportDropdownOpen, setExportDropdownOpen] = useState(false);
  const [showOfficialExport, setShowOfficialExport] = useState(false);
  const [showPairTimes, setShowPairTimes] = useState(false);
  const [showClearModal, setShowClearModal] = useState(false);
  const [clearSelectedGroupIds, setClearSelectedGroupIds] = useState<string[]>([]);
  const [clearGroupSearch, setClearGroupSearch] = useState('');
  const [clearNotice, setClearNotice] = useState('');

  const [selectedGroupId, setSelectedGroupId] = useState<string>('');
  const [selectedTeacherId, setSelectedTeacherId] = useState<string>('');
  const [selectedRoomId, setSelectedRoomId] = useState<string>('');
  const [selectedDay, setSelectedDay] = useState<number>(0);

  const selectedGroupObj = useMemo(
    () => groups.find((g) => g.id === selectedGroupId) || null,
    [groups, selectedGroupId]
  );
  const SLOTS = useMemo(
    () =>
      viewMode === 'group' && selectedGroupObj
        ? getSlotLabels(getGroupPairSlots(selectedGroupObj, shiftPairSlots, groupPairSlots, pairSlots))
        : getSlotLabels(getNormalizedPairSlots(shiftPairSlots?.[1] ?? pairSlots)),
    [viewMode, selectedGroupObj, shiftPairSlots, groupPairSlots, pairSlots]
  );
  const maxGridPairs = scheduleOpts.pairCount || SLOTS.length;

  const hiddenSlotEntriesCount = useMemo(
    () => timetable.filter((e) => e.slot >= maxGridPairs).length,
    [timetable, maxGridPairs]
  );

  // Separate groups by shift for weekly & daily views
  const shiftSections = useMemo(() => {
    const s1 = groups.filter((g) => normalizeShift(g.shift) === 1);
    const s2 = groups.filter((g) => normalizeShift(g.shift) === 2);
    const sections: { shift: 1 | 2; label: string; timeHint: string; items: typeof groups }[] = [];
    if (s1.length > 0) {
      const slots1 = getNormalizedPairSlots(shiftPairSlots?.[1] ?? pairSlots);
      sections.push({
        shift: 1,
        label: '1-smena',
        timeHint: slots1.length ? `${slots1[0].start}–${slots1[slots1.length - 1].end}` : '',
        items: s1,
      });
    }
    if (s2.length > 0) {
      const slots2 = shiftPairSlots?.[2]?.length
        ? shiftPairSlots[2]
        : getNormalizedPairSlots(shiftPairSlots?.[1] ?? pairSlots);
      sections.push({
        shift: 2,
        label: '2-smena',
        timeHint: shiftPairSlots?.[2]?.length
          ? `${slots2[0].start}–${slots2[slots2.length - 1].end}`
          : '2-smena vaqti kiritilmagan',
        items: s2,
      });
    }
    return sections;
  }, [groups, shiftPairSlots, pairSlots]);
  
  const timetableRef = useRef<HTMLDivElement>(null);
  const navigate = useNavigate();

  // Keep initial/valid selections when entity lists change (useEffect, not useMemo)
  useEffect(() => {
    if (groups.length > 0 && (!selectedGroupId || !groups.some((g) => g.id === selectedGroupId))) {
      setSelectedGroupId(groups[0].id);
    }
    if (teachers.length > 0 && (!selectedTeacherId || !teachers.some((x) => x.id === selectedTeacherId))) {
      setSelectedTeacherId(teachers[0].id);
    }
    if (rooms.length > 0 && (!selectedRoomId || !rooms.some((r) => r.id === selectedRoomId))) {
      setSelectedRoomId(rooms[0].id);
    }
  }, [groups, teachers, rooms, selectedGroupId, selectedTeacherId, selectedRoomId]);

  // Pre-build O(1) lookup maps to eliminate repeated linear scans in large grids
  const lessonMap = useMemo(() => new Map(lessons.map((l) => [l.id, l])), [lessons]);
  const subjectMap = useMemo(() => new Map(subjects.map((s) => [s.id, s])), [subjects]);
  const teacherMap = useMemo(() => new Map(teachers.map((x) => [x.id, x])), [teachers]);
  const groupMap = useMemo(() => new Map(groups.map((g) => [g.id, g])), [groups]);
  const roomMap = useMemo(() => new Map(rooms.map((r) => [r.id, r])), [rooms]);

  const entriesByGroupDaySlot = useMemo(() => {
    const map = new Map<string, TimetableEntry[]>();
    for (const e of timetable) {
      const lesson = lessonMap.get(e.lessonId);
      if (!lesson) continue;
      const key = `${lesson.groupId}|${e.day}|${e.slot}`;
      const list = map.get(key);
      if (list) list.push(e);
      else map.set(key, [e]);
    }
    return map;
  }, [timetable, lessonMap]);

  const entriesByTeacherDaySlot = useMemo(() => {
    const map = new Map<string, TimetableEntry[]>();
    for (const e of timetable) {
      const lesson = lessonMap.get(e.lessonId);
      if (!lesson) continue;
      for (const tid of lesson.teacherIds) {
        const key = `${tid}|${e.day}|${e.slot}`;
        const list = map.get(key);
        if (list) list.push(e);
        else map.set(key, [e]);
      }
    }
    return map;
  }, [timetable, lessonMap]);

  const entriesByRoomDaySlot = useMemo(() => {
    const map = new Map<string, TimetableEntry[]>();
    for (const e of timetable) {
      const key = `${e.roomId}|${e.day}|${e.slot}`;
      const list = map.get(key);
      if (list) list.push(e);
      else map.set(key, [e]);
    }
    return map;
  }, [timetable]);

  const groupEntryCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const e of timetable) {
      const lesson = lessonMap.get(e.lessonId);
      if (!lesson) continue;
      counts.set(lesson.groupId, (counts.get(lesson.groupId) || 0) + 1);
    }
    return counts;
  }, [timetable, lessonMap]);

  const groupsWithEntries = useMemo(
    () => groups.filter((g) => (groupEntryCounts.get(g.id) || 0) > 0),
    [groups, groupEntryCounts]
  );

  const openClearModal = useCallback(() => {
    setClearGroupSearch('');
    // In single-group view, pre-select only the currently opened group for fast 1-click clearing.
    if (viewMode === 'group' && selectedGroupId && (groupEntryCounts.get(selectedGroupId) || 0) > 0) {
      setClearSelectedGroupIds([selectedGroupId]);
    } else {
      setClearSelectedGroupIds([]);
    }
    setShowClearModal(true);
  }, [viewMode, selectedGroupId, groupEntryCounts]);

  const handleConfirmClearGroups = useCallback(() => {
    if (clearSelectedGroupIds.length === 0) return;
    const totalWithEntries = groupsWithEntries.length;
    const removedCount = clearTimetableForGroups(clearSelectedGroupIds);
    const untouchedCount = Math.max(0, totalWithEntries - clearSelectedGroupIds.length);
    const clearedNames = clearSelectedGroupIds
      .map((id) => groupMap.get(id)?.name || 'Guruh')
      .slice(0, 3)
      .join(', ');
    const more = clearSelectedGroupIds.length > 3 ? ` va yana ${clearSelectedGroupIds.length - 3} ta` : '';
    setShowClearModal(false);
    setClearSelectedGroupIds([]);
    if (removedCount > 0) {
      setClearNotice(
        `${clearedNames}${more} jadvali tozalandi (${removedCount} para).${
          untouchedCount > 0 ? ` Qolgan ${untouchedCount} ta guruh o'zgarmadi.` : ''
        }`
      );
      setTimeout(() => setClearNotice(''), 5000);
    }
  }, [clearSelectedGroupIds, groupsWithEntries.length, clearTimetableForGroups, groupMap]);

  const filteredClearGroups = useMemo(() => {
    const q = clearGroupSearch.trim().toLowerCase();
    if (!q) return groupsWithEntries;
    return groupsWithEntries.filter((g) => g.name.toLowerCase().includes(q));
  }, [groupsWithEntries, clearGroupSearch]);

  const clearSelectedParaTotal = useMemo(
    () => clearSelectedGroupIds.reduce((sum, gid) => sum + (groupEntryCounts.get(gid) || 0), 0),
    [clearSelectedGroupIds, groupEntryCounts]
  );

  const conflictAnalysis = useMemo(
    () => analyzeTimetableConflicts(timetable, lessons, teachers, groups, rooms, subjects, constraints, scheduleOpts),
    [timetable, lessons, teachers, groups, rooms, subjects, constraints, scheduleOpts]
  );

  const emptyGroupNames = useMemo(() => {
    const withLessons = new Set(lessons.map((l) => l.groupId));
    return groups.filter((g) => !withLessons.has(g.id)).map((g) => g.name);
  }, [groups, lessons]);

  const scheduledGroupCount = useMemo(() => {
    const ids = new Set<string>();
    for (const e of timetable) {
      const l = lessonMap.get(e.lessonId);
      if (l) ids.add(l.groupId);
    }
    return ids.size;
  }, [timetable, lessonMap]);

  const generate = useCallback(() => {
    navigate('/timetable/generate');
  }, [navigate]);

  const getLesson = useCallback((id: string) => lessonMap.get(id), [lessonMap]);
  const getGroupName = useCallback((id: string) => groupMap.get(id)?.name || '', [groupMap]);
  const getTeacherName = useCallback((id: string) => teacherMap.get(id)?.name || '', [teacherMap]);
  const getRoomName = useCallback((id: string) => roomMap.get(id)?.name || '', [roomMap]);

  const handleExport = async (format: 'pdf' | 'png' | 'excel' | 'official_excel' | 'official_preview' | 'print') => {
    setExporting(true);
    setExportDropdownOpen(false);

    try {
      if (format === 'official_preview') {
        setShowOfficialExport(true);
        return;
      } else if (format === 'official_excel') {
        if (timetable.length === 0) {
          alert("Eksport qilish uchun avval jadval yarating.");
          return;
        }
        const path = await save({
          filters: [{ name: 'Excel', extensions: ['xlsx'] }],
          defaultPath: 'jadval-namunaviy.xlsx'
        });
        if (path) {
          const doc = buildScheduleDoc({
            groups,
            lessons,
            teachers,
            subjects,
            rooms,
            timetable,
            header: exportHeader,
            institutionType,
            minPairs: SLOTS.length,
          });
          await invoke('export_schedule_xlsx', { doc, path });
          alert("Namunaviy Excel fayl saqlandi! (Har bir kurs alohida varaq, har bir guruh alohida A4 bet)");
        }
      } else if (format === 'excel') {
        if (timetable.length === 0) {
          alert("Eksport qilish uchun avval jadval yarating.");
          return;
        }
        const path = await save({
          filters: [{ name: 'Excel', extensions: ['xlsx'] }],
          defaultPath: 'jadval.xlsx'
        });
        if (path) {
          const snapshot = buildScheduleSnapshot({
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
          });
          await invoke('export_excel', { id: timetableId || null, path, snapshot });
          alert("Excel fayl muvaffaqiyatli saqlandi! (Umumiy jadval + O'qituvchilar + har bir guruh alohida varaqda)");
        }
      } else if (format === 'print') {
        window.print();
      } else if (format === 'pdf' || format === 'png') {
        if (!timetableRef.current) return;
        
        // Temporarily adjust styles for full capture
        const originalOverflow = timetableRef.current.style.overflow;
        timetableRef.current.style.overflow = 'visible';
        
        const [{ default: html2canvas }] = await Promise.all([import('html2canvas')]);
        const isDark = document.documentElement.classList.contains('dark');
        const canvas = await html2canvas(timetableRef.current, { 
          scale: 2, 
          useCORS: true, 
          backgroundColor: isDark ? '#0f172a' : '#ffffff',
          windowWidth: timetableRef.current.scrollWidth,
          windowHeight: timetableRef.current.scrollHeight
        });
        
        timetableRef.current.style.overflow = originalOverflow;
        
        if (format === 'png') {
          const path = await save({
            filters: [{ name: 'PNG Image', extensions: ['png'] }],
            defaultPath: 'jadval.png'
          });
          if (path) {
            const blob = await new Promise<Blob>((resolve, reject) =>
              canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('PNG yaratib bo‘lmadi'))), 'image/png')
            );
            const arrayBuf = await blob.arrayBuffer();
            await writeFile(path, new Uint8Array(arrayBuf));
            alert("PNG rasm muvaffaqiyatli saqlandi!");
          }
        } else {
          const path = await save({
            filters: [{ name: 'PDF Document', extensions: ['pdf'] }],
            defaultPath: 'jadval.pdf'
          });
          if (path) {
            const jspdfMod = (await import('jspdf')) as unknown as {
              jsPDF?: typeof import('jspdf').default;
              default: typeof import('jspdf').default;
            };
            const JsPDF = typeof jspdfMod.jsPDF === 'function' ? jspdfMod.jsPDF : jspdfMod.default;
            const imgData = canvas.toDataURL('image/jpeg', 0.95);
            const pdf = new JsPDF('landscape', 'mm', 'a4');
            const pdfWidth = pdf.internal.pageSize.getWidth();
            const pdfHeight = (canvas.height * pdfWidth) / canvas.width;
            pdf.addImage(imgData, 'JPEG', 0, 0, pdfWidth, pdfHeight);
            const pdfOutput = pdf.output('arraybuffer');
            await writeFile(path, new Uint8Array(pdfOutput));
            alert("PDF hujjat muvaffaqiyatli saqlandi!");
          }
        }
      }
    } catch (error: any) {
      console.error(error);
      alert("Eksport qilishda xatolik yuz berdi:\n" + (error.message || error.toString()));
    } finally {
      setExporting(false);
    }
  };

  const titles: Record<string, string> = {
    weekly: "Umumiy Haftalik Jadval",
    daily: "Kunlik Jadval",
    group: "Sinf (Guruh) kesimida",
    teacher: "O'qituvchi kesimida",
    room: "Xona kesimida",
  };

  // O(1) entry lookup for individual views (supports SplitTeaching multi-entry cells)
  const isSelectedGroupClosed = (day: number, slot: number) =>
    viewMode === 'group' && groupClosedSet.has(`${selectedGroupId}|${day}|${slot}`);

  const getEntries = (day: number, slot: number): TimetableEntry[] => {
    if (viewMode === 'group') return entriesByGroupDaySlot.get(`${selectedGroupId}|${day}|${slot}`) || [];
    if (viewMode === 'teacher') return entriesByTeacherDaySlot.get(`${selectedTeacherId}|${day}|${slot}`) || [];
    if (viewMode === 'room') return entriesByRoomDaySlot.get(`${selectedRoomId}|${day}|${slot}`) || [];
    return [];
  };

  // Render single or split-teaching cell content
  const renderCellContent = (entries: TimetableEntry[]) => {
    if (!entries || entries.length === 0) return <div className="w-full h-full text-transparent">-</div>;

    return (
      <div className="flex flex-col h-full gap-1">
        {entries.map((entry) => {
          const lesson = getLesson(entry.lessonId);
          if (!lesson) return null;
          const subject = subjectMap.get(lesson.subjectId);
          const cellIssues = conflictAnalysis.cellConflicts.get(entry.id);
          const hasConflict = !!cellIssues && cellIssues.length > 0;

          return (
            <div
              key={entry.id}
              title={hasConflict ? cellIssues!.join('\n') : undefined}
              className={`flex flex-col flex-1 justify-center p-1.5 rounded-lg border shadow-sm transition-transform hover:scale-[1.02] ${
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
              <div className="font-bold text-xs text-center text-slate-800 dark:text-slate-100 leading-tight">
                {subject?.name}
              </div>
              <div className="flex flex-wrap justify-center gap-1 mt-1">
                {viewMode !== 'teacher' && (
                  <span className="text-[10px] px-1.5 py-0.5 bg-white/60 dark:bg-black/20 rounded font-medium text-slate-600 dark:text-slate-300">
                    {lesson.teacherIds.map((id) => getTeacherName(id)).join(', ')}
                  </span>
                )}
                  {viewMode !== 'group' && (
                  <span className="text-[10px] px-1.5 py-0.5 bg-brand-100/50 dark:bg-brand-900/30 rounded font-medium text-brand-700 dark:text-brand-300">
                    {getGroupName(lesson.groupId)}
                  </span>
                )}
                {viewMode === 'teacher' && (() => {
                  const gObj = groupMap.get(lesson.groupId) || null;
                  const gSlots = getGroupPairSlots(gObj, shiftPairSlots, groupPairSlots, pairSlots);
                  const st = gSlots[entry.slot];
                  return st ? (
                    <span className="text-[10px] px-1.5 py-0.5 bg-indigo-100/60 dark:bg-indigo-900/35 rounded font-semibold text-indigo-700 dark:text-indigo-200">
                      {st.start}–{st.end}
                    </span>
                  ) : null;
                })()}
                {viewMode !== 'room' && getRoomName(entry.roomId) && getRoomName(entry.roomId) !== 'Biriktirilmagan' && (
                  <span className="text-[10px] px-1.5 py-0.5 bg-amber-100/50 dark:bg-amber-900/30 rounded font-medium text-amber-700 dark:text-amber-300">
                    {getRoomName(entry.roomId)}
                  </span>
                )}
              </div>
            </div>
          );
        })}
      </div>
    );
  };

  return (
    <div className="h-full flex flex-col gap-4 animate-in fade-in duration-500">
      <div className="flex items-center justify-between print:hidden">
        <div>
          <h2 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white flex items-center gap-2">
            <Calendar className="w-6 h-6 text-brand-500" />
            {titles[viewMode] || 'Dars Jadvali'}
          </h2>
          {timetable.length > 0 && (
            <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
              Tayyor jadvalni ko'rish, tekshirish va chop etish
            </p>
          )}
        </div>
        <div className="flex flex-wrap gap-2 relative">
          <button
            type="button"
            onClick={() => navigate('/timetable/saved')}
            className="flex items-center gap-1.5 px-3.5 py-2 bg-card border border-border rounded-lg hover:bg-muted transition-colors font-medium text-sm"
            title="Saqlangan eski jadvallarni ko'rish va boshqarish"
          >
            <Archive className="w-4 h-4 text-brand-600 dark:text-blue-300" />
            Saqlanganlar{savedTimetables.length > 0 ? ` (${savedTimetables.length})` : ''}
          </button>
          {timetable.length > 0 && (
            <button
              type="button"
              onClick={() => {
                startNewTimetable(undefined, true);
                navigate('/timetable/generate');
              }}
              className="flex items-center gap-1.5 px-3.5 py-2 bg-emerald-500/15 border border-emerald-400/40 text-emerald-700 dark:text-emerald-200 rounded-lg hover:bg-emerald-500/25 transition-colors font-semibold text-sm"
              title="Oldingi jadvalni o'chirmasdan saqlab qolib, yangi jadval boshlash"
            >
              <Plus className="w-4 h-4" /> Yangi jadval
            </button>
          )}
          <button
            type="button"
            onClick={() => setShowPairTimes(true)}
            className="flex items-center gap-2 px-3.5 py-2 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-indigo-50 hover:text-indigo-700 hover:border-indigo-200 dark:hover:bg-indigo-900/20 dark:hover:border-indigo-800 transition-colors text-slate-700 dark:text-slate-200 font-medium shadow-sm"
            title="Para soni va dars vaqtlarini qo'lda kiritish"
          >
            <Clock className="w-4 h-4 text-indigo-500" /> Dars vaqtlari ({SLOTS.length} para)
          </button>
          {timetable.length > 0 && (
            <>
              <div className="relative">
                <button 
                  onClick={() => setExportDropdownOpen(!exportDropdownOpen)}
                  disabled={exporting}
                  className="flex items-center gap-2 px-4 py-2 border border-brand-200 dark:border-brand-800 bg-brand-50 dark:bg-brand-900/20 text-brand-700 dark:text-brand-300 rounded-lg hover:bg-brand-100 dark:hover:bg-brand-900/40 transition-colors font-medium shadow-sm"
                >
                  {exporting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Printer className="w-4 h-4" />}
                  Eksport <ChevronDown className="w-3 h-3" />
                </button>
                {exportDropdownOpen && (
                  <div className="absolute right-0 mt-2 w-60 glass-modal rounded-xl z-50 py-1 overflow-hidden">
                    <button onClick={() => handleExport('official_preview')} className="flex items-center gap-3 w-full px-4 py-2.5 text-left text-sm hover:bg-brand-50 dark:hover:bg-brand-900/20 transition-colors font-semibold text-brand-700 dark:text-brand-300">
                      <FileText className="w-4 h-4 text-brand-600" /> Namunaviy A4 (PDF/PNG/Excel)
                    </button>
                    <button onClick={() => handleExport('official_excel')} className="flex items-center gap-3 w-full px-4 py-2.5 text-left text-sm hover:bg-slate-50 dark:hover:bg-slate-700/50 transition-colors">
                      <FileSpreadsheet className="w-4 h-4 text-emerald-600" /> Namunaviy Excel (.xlsx)
                    </button>
                    <div className="h-px bg-slate-100 dark:bg-slate-700 my-1"></div>
                    <button onClick={() => handleExport('excel')} className="flex items-center gap-3 w-full px-4 py-2.5 text-left text-sm hover:bg-slate-50 dark:hover:bg-slate-700/50 transition-colors">
                      <FileSpreadsheet className="w-4 h-4 text-green-600" /> Umumiy Master Excel (.xlsx)
                    </button>
                    <button onClick={() => handleExport('pdf')} className="flex items-center gap-3 w-full px-4 py-2.5 text-left text-sm hover:bg-slate-50 dark:hover:bg-slate-700/50 transition-colors">
                      <FileText className="w-4 h-4 text-red-500" /> PDF hujjat (Master Grid)
                    </button>
                    <button onClick={() => handleExport('png')} className="flex items-center gap-3 w-full px-4 py-2.5 text-left text-sm hover:bg-slate-50 dark:hover:bg-slate-700/50 transition-colors">
                      <ImageIcon className="w-4 h-4 text-blue-500" /> Rasm (PNG)
                    </button>
                    <div className="h-px bg-slate-100 dark:bg-slate-700 my-1"></div>
                    <button onClick={() => handleExport('print')} className="flex items-center gap-3 w-full px-4 py-2.5 text-left text-sm hover:bg-slate-50 dark:hover:bg-slate-700/50 transition-colors text-slate-700 dark:text-slate-200 font-medium">
                      <Printer className="w-4 h-4 text-slate-500" /> Chop etish (Print)
                    </button>
                  </div>
                )}
              </div>

              <button
                type="button"
                onClick={openClearModal}
                className="flex items-center gap-2 px-4 py-2 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-red-50 hover:text-red-600 hover:border-red-200 dark:hover:bg-red-900/20 dark:hover:border-red-800/50 transition-colors text-slate-600 dark:text-slate-300 font-medium shadow-sm"
                title="Tanlangan guruhlarning jadvalini tozalash"
              >
                <Trash2 className="w-4 h-4" /> Tozalash
              </button>
            </>
          )}
          <button onClick={generate} disabled={lessons.length === 0} className="flex items-center gap-2 px-5 py-2 bg-brand-600 text-white rounded-lg hover:bg-brand-700 transition-all shadow-sm shadow-brand-500/20 disabled:opacity-50 font-medium active:scale-95">
            <Sparkles className="w-4 h-4" />
            AI orqali Yaratish
          </button>
        </div>
      </div>

      {clearNotice && (
        <div className="print:hidden glass-panel rounded-xl px-4 py-2.5 border-emerald-400/50 flex items-center justify-between gap-2 text-xs font-semibold text-emerald-800 dark:text-emerald-200">
          <span className="inline-flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
            {clearNotice}
          </span>
          <button
            type="button"
            onClick={() => setClearNotice('')}
            aria-label="Yopish"
            className="p-1 rounded-lg hover:bg-black/10 dark:hover:bg-white/10"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {activeSavedLocked && timetable.length > 0 && (
        <div className="print:hidden glass-panel rounded-xl px-4 py-2.5 border-amber-400/50 flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="inline-flex items-center gap-2 font-semibold text-amber-800 dark:text-amber-200">
            <Lock className="w-4 h-4 shrink-0" />
            Himoyalangan arxiv jadval ochiq — oldingi nusxa o&apos;zgartirilmaydi.
          </span>
          {activeSavedId && (
            <button
              type="button"
              onClick={() => openSavedTimetable(activeSavedId, 'clone')}
              className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold"
            >
              <Copy className="w-3.5 h-3.5" /> Nusxa olib tahrirlash
            </button>
          )}
        </div>
      )}

      {lessons.length > 0 && timetable.length === 0 && (
        <div className="flex-1 bg-white dark:bg-slate-800 rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 flex flex-col items-center justify-center p-8 text-center print:hidden shadow-sm mt-4">
          <div className="w-24 h-24 bg-brand-50 dark:bg-brand-900/20 text-brand-500 rounded-full flex items-center justify-center mb-6 relative">
            <Sparkles className="w-12 h-12" strokeWidth={1.5} />
            <div className="absolute -bottom-2 -right-2 w-10 h-10 bg-orange-100 dark:bg-orange-900/30 text-orange-500 rounded-full flex items-center justify-center shadow-sm">
              <Calendar className="w-5 h-5" />
            </div>
          </div>
          <h3 className="text-2xl font-bold mb-3 text-slate-900 dark:text-white">Jadval hali yaratilmagan</h3>
          <p className="text-slate-500 dark:text-slate-400 max-w-md mx-auto mb-8 text-lg">
            AI orqali avtomatik jadval yarating yoki qo'lda tahrirlash rejimida darslarni joylashtiring.
          </p>
          <div className="flex flex-col sm:flex-row gap-4">
            <button 
              onClick={generate} 
              className="flex items-center gap-2 px-8 py-3.5 bg-brand-600 text-white rounded-xl hover:bg-brand-700 transition-all shadow-lg shadow-brand-500/30 hover:shadow-brand-500/40 hover:-translate-y-0.5 active:scale-95 font-semibold text-lg"
            >
              <Sparkles className="w-5 h-5" /> AI orqali yaratish
            </button>
            <button 
              onClick={() => navigate('/timetable/editor')} 
              className="flex items-center gap-2 px-8 py-3.5 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-2 border-slate-200 dark:border-slate-600 rounded-xl hover:border-brand-400 hover:text-brand-700 dark:hover:text-brand-400 transition-all shadow-sm hover:-translate-y-0.5 active:scale-95 font-semibold text-lg"
            >
              <Calendar className="w-5 h-5" /> Qo'lda joylashtirish
            </button>
          </div>
        </div>
      )}

      {timetable.length > 0 && (
        <>
          {/* Controls Bar */}
          <div className="flex items-center gap-4 bg-card p-4 rounded-xl border shadow-sm print:hidden">
            <div className="flex items-center gap-2 text-slate-500 mr-2">
              <Filter className="w-4 h-4" />
              <span className="text-sm font-medium">Filtr:</span>
            </div>
            
            {viewMode === 'group' && (
              <div className="flex items-center gap-3">
                <Users className="w-5 h-5 text-brand-500" />
                <select 
                  value={selectedGroupId} 
                  onChange={(e) => setSelectedGroupId(e.target.value)}
                  className="bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg px-4 py-2 text-sm font-medium focus:ring-2 focus:ring-brand-500 min-w-[200px]"
                >
                  {groups.map(g => <option key={g.id} value={g.id}>{g.name}</option>)}
                </select>
              </div>
            )}

            {viewMode === 'teacher' && (
              <div className="flex items-center gap-3">
                <UserCog className="w-5 h-5 text-brand-500" />
                <select 
                  value={selectedTeacherId} 
                  onChange={(e) => setSelectedTeacherId(e.target.value)}
                  className="bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg px-4 py-2 text-sm font-medium focus:ring-2 focus:ring-brand-500 min-w-[250px]"
                >
                  {teachers.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
                </select>
              </div>
            )}

            {viewMode === 'room' && (
              <div className="flex items-center gap-3">
                <DoorOpen className="w-5 h-5 text-brand-500" />
                <select 
                  value={selectedRoomId} 
                  onChange={(e) => setSelectedRoomId(e.target.value)}
                  className="bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg px-4 py-2 text-sm font-medium focus:ring-2 focus:ring-brand-500 min-w-[200px]"
                >
                  {rooms.map(r => <option key={r.id} value={r.id}>{r.name} ({r.capacity} o'rin)</option>)}
                </select>
              </div>
            )}

            {viewMode === 'daily' && (
              <div className="flex items-center gap-2 overflow-x-auto custom-scrollbar pb-1">
                {DAYS.map((day, idx) => (
                  <button
                    key={idx}
                    onClick={() => setSelectedDay(idx)}
                    className={`px-4 py-2 rounded-lg text-sm font-medium transition-colors whitespace-nowrap ${selectedDay === idx ? 'bg-brand-600 text-white shadow-md shadow-brand-500/20' : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'}`}
                  >
                    {day}
                  </button>
                ))}
              </div>
            )}
            
            {viewMode === 'weekly' && (
              <div className="flex flex-wrap items-center gap-3 ml-1 flex-1">
                <span className="text-xs font-semibold text-muted-foreground">
                  {scheduledGroupCount}/{groups.length} guruhda jadval bor
                </span>
                {conflictAnalysis.criticalConflicts.length === 0 ? (
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-green-100 dark:bg-green-900/30 text-green-700 dark:text-green-300 text-xs font-semibold">
                    <CheckCircle2 className="w-3.5 h-3.5" /> 0 parallel to&apos;qnashuv
                  </span>
                ) : (
                  <button
                    type="button"
                    onClick={() => navigate('/conflicts')}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-red-100 dark:bg-red-900/30 text-red-700 dark:text-red-300 text-xs font-bold hover:bg-red-200"
                  >
                    <AlertTriangle className="w-3.5 h-3.5" /> {conflictAnalysis.criticalConflicts.length} ta to&apos;qnashuv — Tuzatish
                  </button>
                )}
                {emptyGroupNames.length > 0 && (
                  <button
                    type="button"
                    onClick={() => navigate('/lessons')}
                    className="ml-auto inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-amber-100 dark:bg-amber-900/30 text-amber-800 dark:text-amber-200 text-xs font-semibold hover:bg-amber-200"
                  >
                    <AlertTriangle className="w-3.5 h-3.5" />
                    {emptyGroupNames.length} ta guruh bo&apos;sh — Darslarni nusxalash
                  </button>
                )}
              </div>
            )}
          </div>

          {hiddenSlotEntriesCount > 0 && (
            <div className="print:hidden flex flex-wrap items-center justify-between gap-3 p-3.5 rounded-xl border border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-900/20 text-xs text-amber-800 dark:text-amber-200">
              <div className="flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600" />
                <span>
                  Eski jadvalda {SLOTS.length} paraga sig&apos;maydigan <strong>{hiddenSlotEntriesCount} ta dars</strong> ({SLOTS.length + 1}+ qatorda) bor. Para sonini oshiring yoki jadvalni {SLOTS.length} para sifatida qayta tuzing.
                </span>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setShowPairTimes(true)}
                  className="px-3 py-1.5 rounded-lg border border-amber-300 dark:border-amber-700 bg-white dark:bg-slate-800 font-semibold hover:bg-amber-100"
                >
                  Dars vaqtlari
                </button>
                <button
                  type="button"
                  onClick={generate}
                  className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white font-semibold"
                >
                  {SLOTS.length} para qilib qayta tuzish
                </button>
              </div>
            </div>
          )}

          <AiAuditPanel timetableId={timetableId || ''} />

          {/* Table Container */}
          <div className="timetable-print-area flex-1 glass-panel rounded-xl overflow-auto custom-scrollbar" ref={timetableRef}>
            <div className="min-w-[800px] p-6">
              
              {/* Print Header */}
              <div className="text-center mb-8 hidden print:block border-b-2 border-brand-500 pb-4">
                <h1 className="text-3xl font-bold text-slate-900 mb-2">{institutionName || t('institution')} Dars Jadvali</h1>
                <h2 className="text-xl font-semibold text-brand-600 mb-2">
                  {viewMode === 'group' ? `${getGroupName(selectedGroupId)} sinf jadvali` :
                   viewMode === 'teacher' ? `${getTeacherName(selectedTeacherId)} dars jadvali` :
                   viewMode === 'room' ? `${getRoomName(selectedRoomId)} xonasi jadvali` :
                   viewMode === 'daily' ? `${DAYS[selectedDay]} kungi umumiy jadval` :
                   'Umumiy haftalik jadval'}
                </h2>
                <div className="flex justify-center gap-8 text-slate-500 text-sm mt-4">
                  <p>O'quv yili: {new Date().getFullYear()} - {new Date().getFullYear() + 1}</p>
                  <p>Sana: {new Date().toLocaleDateString('uz-UZ')}</p>
                </div>
              </div>
              
              {/* WEEKLY MASTER GRID (Rows=Groups, Cols=Days/Slots) */}
              {viewMode === 'weekly' && (
                <div className="overflow-x-auto">
                  <table className="w-full table-fixed border-collapse text-sm min-w-[1160px]">
                    <thead>
                      <tr>
                        <th className="border p-2.5 glass-sticky font-bold text-slate-800 dark:text-slate-100 sticky left-0 z-20 w-[104px]">
                          Sinf / Guruh
                        </th>
                        {DAYS.map((day, dIdx) => (
                          <th
                            key={day}
                            colSpan={SLOTS.length}
                            onClick={() => navigate('/timetable/generate')}
                            title={
                              closedDaySet.has(dIdx)
                                ? `${day} butun muassasa uchun yopiq — o'zgartirish uchun bosing`
                                : `${day} — guruh/o'qituvchi kunlarini sozlash uchun bosing`
                            }
                            className={`border p-2.5 font-bold text-center cursor-pointer transition-colors ${
                              closedDaySet.has(dIdx)
                                ? 'bg-rose-100/80 dark:bg-rose-950/35 text-rose-700 dark:text-rose-300 line-through hover:bg-rose-200/70'
                                : 'bg-brand-50 dark:bg-brand-900/30 text-brand-800 dark:text-brand-200 hover:bg-brand-100/70'
                            }`}
                          >
                            <span className="whitespace-nowrap">
                              {day}{closedDaySet.has(dIdx) ? ' (Yopiq)' : ''}
                            </span>
                          </th>
                        ))}
                      </tr>
                      <tr>
                        <th className="border p-1.5 glass-sticky sticky left-0 z-20"></th>
                        {DAYS.map((_day, dIndex) => (
                          SLOTS.map((slot, sIndex) => (
                            <th
                              key={`${dIndex}-${sIndex}`}
                              title={`${slot.replace('\n', ' (')}) — vaqtni tahrirlash uchun bosing`}
                              onClick={() => setShowPairTimes(true)}
                              className="border p-1 bg-slate-50 dark:bg-slate-800/50 text-[10px] font-semibold text-slate-500 text-center whitespace-nowrap w-[44px] cursor-pointer hover:bg-indigo-50 dark:hover:bg-indigo-900/20 hover:text-indigo-700"
                            >
                              {sIndex + 1}-p
                            </th>
                          ))
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {shiftSections.map((sec) => (
                        <Fragment key={`weekly-shift-${sec.shift}`}>
                          {shiftSections.length > 1 && (
                            <tr>
                              <td
                                colSpan={1 + DAYS.length * maxGridPairs}
                                className="border px-3 py-1.5 bg-indigo-50/80 dark:bg-indigo-950/40 text-xs font-extrabold text-indigo-800 dark:text-indigo-200 sticky left-0 z-10"
                              >
                                {sec.label} ({sec.items.length} guruh{sec.timeHint ? ` · ${sec.timeHint}` : ''})
                              </td>
                            </tr>
                          )}
                          {sec.items.map(group => (
                        <tr key={group.id} className="hover:bg-slate-50/50 dark:hover:bg-slate-800/30 transition-colors">
                          <td
                            onClick={() => navigate(`/groups/${group.id}`)}
                            title={`${group.name} — guruh kunlari va o'qituvchilarini sozlash`}
                            className="border px-2.5 py-2 font-bold text-slate-800 dark:text-slate-100 sticky left-0 glass-sticky z-10 shadow-[2px_0_5px_-2px_rgba(0,0,0,0.12)] cursor-pointer hover:text-brand-600 dark:hover:text-brand-400 truncate"
                          >
                            {group.name}
                          </td>
                          {DAYS.map((_day, dIndex) => (
                            SLOTS.map((_slot, sIndex) => {
                              const cellEntries = entriesByGroupDaySlot.get(`${group.id}|${dIndex}|${sIndex}`) || [];
                              const hasConflict = cellEntries.some((ce) => (conflictAnalysis.cellConflicts.get(ce.id)?.length || 0) > 0);
                              const tooltip = cellEntries
                                .map((ce) => {
                                  const l = lessonMap.get(ce.lessonId);
                                  if (!l) return '';
                                  const s = subjectMap.get(l.subjectId);
                                  const ts = l.teacherIds.map((id) => getTeacherName(id)).join(', ');
                                  const rm = getRoomName(ce.roomId);
                                  const issues = conflictAnalysis.cellConflicts.get(ce.id);
                                  const base = `${s?.name || '?'} — ${ts}${rm ? ` (${rm})` : ''}`;
                                  return issues && issues.length > 0 ? `⚠ ${base}\n${issues.join('\n')}` : base;
                                })
                                .filter(Boolean)
                                .join('\n────────\n');

                              const isClosed = closedDaySet.has(dIndex) || groupClosedSet.has(`${group.id}|${dIndex}|${sIndex}`);

                              return (
                                <td
                                  key={`${dIndex}-${sIndex}`}
                                  title={tooltip || `${group.name} — ${DAYS[dIndex]}, ${sIndex + 1}-para${isClosed ? ' (Yopiq)' : ' (tahrirlash uchun bosing)'}`}
                                  onClick={() => navigate(`/timetable/editor?group=${group.id}&day=${dIndex}&slot=${sIndex}`)}
                                  className={`border p-0.5 h-12 text-center relative group/cell cursor-pointer transition-colors ${
                                    hasConflict
                                      ? 'bg-red-50 dark:bg-red-900/30 ring-2 ring-inset ring-red-500'
                                      : isClosed
                                        ? 'bg-slate-200 dark:bg-slate-700/80'
                                        : 'hover:bg-slate-100 dark:hover:bg-slate-800'
                                  }`}
                                >
                                  {cellEntries.length > 0 ? (
                                    <div className="w-full h-full flex flex-col justify-center gap-0.5 overflow-hidden">
                                      {cellEntries.map((ce) => {
                                        const lesson = lessonMap.get(ce.lessonId);
                                        const subject = lesson ? subjectMap.get(lesson.subjectId) : null;
                                        if (!lesson || !subject) return null;
                                        return (
                                          <div
                                            key={ce.id}
                                            className="w-full flex-1 flex flex-col items-center justify-center p-0.5 rounded overflow-hidden"
                                            style={{ backgroundColor: `${subject.color}20`, borderBottom: `2px solid ${subject.color}` }}
                                          >
                                            <span className="font-semibold text-[10px] leading-tight truncate w-full px-0.5">
                                              {subject.shortName || subject.name.substring(0, 5)}
                                            </span>
                                          </div>
                                        );
                                      })}
                                    </div>
                                  ) : isClosed && !closedDaySet.has(dIndex) ? (
                                    <span className="text-[9px] font-semibold text-slate-600 dark:text-slate-300">
                                      Yopiq
                                    </span>
                                  ) : null}
                                </td>
                              );
                            })
                          ))}
                        </tr>
                      ))}
                        </Fragment>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              {/* DAILY VIEW (Rows=Groups, Cols=Slots) */}
              {viewMode === 'daily' && (
                <div className="overflow-x-auto">
                  <table className="w-full border-collapse text-sm">
                    <thead>
                      <tr>
                        <th className="border p-4 glass-sticky font-bold text-slate-800 dark:text-slate-100 sticky left-0 z-20 min-w-[150px] shadow-[2px_0_5px_-2px_rgba(0,0,0,0.12)]">
                          Sinf / Guruh
                        </th>
                        {SLOTS.map((slot, sIndex) => (
                          <th
                            key={sIndex}
                            onClick={() => setShowPairTimes(true)}
                            title="Dars vaqtlarini o'zgartirish uchun bosing"
                            className="border p-3 bg-brand-50 dark:bg-brand-900/30 font-bold text-brand-800 dark:text-brand-200 text-center whitespace-pre-line min-w-[120px] cursor-pointer hover:bg-brand-100/70 dark:hover:bg-brand-900/50 transition-colors"
                          >
                            {slot}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {shiftSections.map((sec) => (
                        <Fragment key={`daily-shift-${sec.shift}`}>
                          {shiftSections.length > 1 && (
                            <tr>
                              <td
                                colSpan={1 + SLOTS.length}
                                className="border px-3 py-1.5 bg-indigo-50/80 dark:bg-indigo-950/40 text-xs font-extrabold text-indigo-800 dark:text-indigo-200 sticky left-0 z-10"
                              >
                                {sec.label} ({sec.items.length} guruh{sec.timeHint ? ` · ${sec.timeHint}` : ''})
                              </td>
                            </tr>
                          )}
                          {sec.items.map(group => (
                            <tr key={group.id} className="hover:bg-slate-50/50 dark:hover:bg-slate-800/30 transition-colors">
                              <td className="border p-4 font-bold text-slate-800 dark:text-slate-100 sticky left-0 glass-sticky z-10 shadow-[2px_0_5px_-2px_rgba(0,0,0,0.12)]">
                                {group.name}
                                <div className="text-xs font-normal text-muted-foreground mt-0.5">{group.studentCount} o'quvchi</div>
                              </td>
                              {SLOTS.map((_slot, sIndex) => {
                                const cellEntries = entriesByGroupDaySlot.get(`${group.id}|${selectedDay}|${sIndex}`) || [];
                                return (
                                  <td key={sIndex} className="border p-2 align-top h-24">
                                    {renderCellContent(cellEntries)}
                                  </td>
                                );
                              })}
                            </tr>
                          ))}
                        </Fragment>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              {/* INDIVIDUAL VIEWS (Group/Teacher/Room) -> Rows=Slots, Cols=Days */}
              {(viewMode === 'group' || viewMode === 'teacher' || viewMode === 'room') && (
                <table className="w-full border-collapse">
                  <thead>
                    <tr>
                      <th
                        onClick={() => setShowPairTimes(true)}
                        title="Dars vaqtlarini qo'lda kiritish uchun bosing"
                        className="border p-4 bg-slate-100 dark:bg-slate-800 font-bold text-slate-700 dark:text-slate-300 w-32 shadow-sm rounded-tl-lg cursor-pointer hover:bg-indigo-50 dark:hover:bg-indigo-900/25 hover:text-indigo-700 dark:hover:text-indigo-300 transition-colors"
                      >
                        <span className="inline-flex items-center justify-center gap-1.5">
                          <Clock className="w-3.5 h-3.5 text-indigo-500 print:hidden" />
                          Vaqt
                        </span>
                      </th>
                      {DAYS.map((day, dIdx) => (
                        <th
                          key={day}
                          className={`border p-4 font-bold w-[15%] ${
                            closedDaySet.has(dIdx)
                              ? 'bg-slate-200 dark:bg-slate-800 text-slate-500'
                              : 'bg-slate-50 dark:bg-slate-800/50 text-slate-700 dark:text-slate-200'
                          }`}
                        >
                          {day}{closedDaySet.has(dIdx) ? ' (Yopiq)' : ''}
                        </th>
                      ))}
                    </tr>
                  </thead>
                    <tbody>
                      {viewMode === 'teacher' ? (
                        <tr>
                          <td className="border p-3 bg-slate-50 dark:bg-slate-800/50 text-xs text-center font-semibold text-slate-500 dark:text-slate-400">
                            <span className="block text-sm font-bold text-slate-700 dark:text-slate-300 mb-1">Vaqt tartibi</span>
                            Haqiqiy soat bo&apos;yicha
                          </td>
                          {DAYS.map((_, dayIndex) => {
                            const dayItems = timetable
                              .filter((e) => {
                                if (e.day !== dayIndex) return false;
                                const l = lessonMap.get(e.lessonId);
                                return Boolean(l && l.teacherIds.includes(selectedTeacherId));
                              })
                              .map((e) => {
                                const l = lessonMap.get(e.lessonId)!;
                                const gObj = groupMap.get(l.groupId) || null;
                                const gSlots = getGroupPairSlots(gObj, shiftPairSlots, groupPairSlots, pairSlots);
                                const startMin = parseTimeToMinutes(gSlots[e.slot]?.start || '') ?? e.slot * 90;
                                return { entry: e, startMin };
                              })
                              .sort((a, b) => a.startMin - b.startMin || a.entry.slot - b.entry.slot)
                              .map((x) => x.entry);
                            return (
                              <td
                                key={`teacher-day-${dayIndex}`}
                                className={`border p-2 align-top min-h-[140px] ${
                                  closedDaySet.has(dayIndex) ? 'bg-slate-100/80 dark:bg-slate-800/60' : ''
                                }`}
                              >
                                {dayItems.length > 0 ? (
                                  renderCellContent(dayItems)
                                ) : (
                                  <div className="text-[11px] text-center text-slate-400 py-6">—</div>
                                )}
                              </td>
                            );
                          })}
                        </tr>
                      ) : (
                        SLOTS.map((slotTime, slotIndex) => (
                          <tr key={slotIndex} className="hover:bg-slate-50/30 dark:hover:bg-slate-800/20 transition-colors">
                            <td
                              onClick={() => setShowPairTimes(true)}
                              title="Dars vaqtlarini o'zgartirish uchun bosing"
                              className="border p-3 bg-slate-50 dark:bg-slate-800/50 text-xs text-center whitespace-pre-line font-semibold text-slate-500 dark:text-slate-400 cursor-pointer hover:bg-indigo-50 dark:hover:bg-indigo-900/25 hover:text-indigo-700 dark:hover:text-indigo-300 transition-colors"
                            >
                              <span className="block text-sm font-bold text-slate-700 dark:text-slate-300 mb-1">{slotTime.split('\n')[0]}</span>
                              {slotTime.split('\n')[1]}
                            </td>
                            {DAYS.map((_, dayIndex) => {
                              const cellEntries = getEntries(dayIndex, slotIndex);
                              return (
                                <td
                                  key={`${dayIndex}-${slotIndex}`}
                                  className={`border p-2 h-[100px] align-top ${
                                    closedDaySet.has(dayIndex) || isSelectedGroupClosed(dayIndex, slotIndex) ? 'bg-slate-100/80 dark:bg-slate-800/60' : ''
                                  }`}
                                >
                                  {cellEntries.length === 0 && (closedDaySet.has(dayIndex) || isSelectedGroupClosed(dayIndex, slotIndex)) ? (
                                    <div className="w-full h-full flex items-center justify-center text-[10px] font-semibold text-slate-600 dark:text-slate-300">
                                      Yopiq
                                    </div>
                                  ) : (
                                    renderCellContent(cellEntries)
                                  )}
                                </td>
                              );
                            })}
                          </tr>
                        ))
                      )}
                    </tbody>
                </table>
              )}

            </div>
          </div>
        </>
      )}

      {/* Selective Group Timetable Clear Modal */}
      {showClearModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/45 backdrop-blur-sm p-4 print:hidden"
          onClick={() => setShowClearModal(false)}
        >
          <div
            className="glass-modal rounded-2xl w-full max-w-lg max-h-[85vh] flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3 p-4 border-b border-border/60 bg-white/20 dark:bg-white/5 shrink-0">
              <div>
                <h3 className="font-bold text-base text-slate-900 dark:text-white flex items-center gap-2">
                  <Trash2 className="w-4 h-4 text-red-600 dark:text-rose-400" />
                  Qaysi guruhlar jadvali tozalansin?
                </h3>
                <p className="text-xs text-muted-foreground mt-0.5">
                  Faqat tanlangan guruhlarning darslari o&apos;chiriladi — qolgan guruhlarniki o&apos;zgarmaydi.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowClearModal(false)}
                aria-label="Yopish"
                className="p-1.5 rounded-lg hover:bg-black/10 dark:hover:bg-white/10 text-muted-foreground"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 space-y-3 overflow-y-auto flex-1">
              {activeSavedLocked && (
                <div className="p-2.5 rounded-xl bg-amber-500/15 border border-amber-400/40 text-[11px] font-medium text-amber-800 dark:text-amber-200 flex items-start gap-2">
                  <Lock className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                  <span>
                    Arxivdagi asl nusxa himoyalangan — faqat joriy ko&apos;rinishdagi tanlangan guruhlar tozalanadi.
                  </span>
                </div>
              )}

              <div className="flex items-center justify-between gap-2 flex-wrap">
                <input
                  type="text"
                  value={clearGroupSearch}
                  onChange={(e) => setClearGroupSearch(e.target.value)}
                  placeholder="Guruh qidirish... (masalan: 1-26)"
                  className="flex-1 min-w-[180px] px-3 py-1.5 rounded-lg border text-xs"
                />
                <div className="flex items-center gap-2 text-xs">
                  <button
                    type="button"
                    onClick={() => setClearSelectedGroupIds(groupsWithEntries.map((g) => g.id))}
                    className="font-semibold text-red-600 dark:text-rose-300 hover:underline whitespace-nowrap"
                  >
                    Barchasi ({groupsWithEntries.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setClearSelectedGroupIds([])}
                    className="font-semibold text-slate-500 hover:underline whitespace-nowrap"
                  >
                    Bekor
                  </button>
                </div>
              </div>

              <div className="space-y-1.5 max-h-64 overflow-y-auto pr-1">
                {filteredClearGroups.length === 0 ? (
                  <div className="text-center text-xs text-muted-foreground py-6">
                    Mos guruh topilmadi.
                  </div>
                ) : (
                  filteredClearGroups.map((g) => {
                    const checked = clearSelectedGroupIds.includes(g.id);
                    const count = groupEntryCounts.get(g.id) || 0;
                    return (
                      <label
                        key={g.id}
                        className={`flex items-center justify-between gap-2 px-3 py-2 rounded-xl border text-xs cursor-pointer transition-colors ${
                          checked
                            ? 'bg-red-500/15 border-red-400/60 font-semibold text-red-900 dark:text-rose-100'
                            : 'bg-white/35 dark:bg-white/5 border-border/50 hover:bg-muted/40'
                        }`}
                      >
                        <span className="flex items-center gap-2.5 min-w-0">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() =>
                              setClearSelectedGroupIds((prev) =>
                                prev.includes(g.id) ? prev.filter((x) => x !== g.id) : [...prev, g.id]
                              )
                            }
                            className="rounded border-slate-300 text-red-600 focus:ring-red-500 shrink-0"
                          />
                          <span>{g.name}</span>
                        </span>
                        <span className="text-[11px] font-bold tabular-nums px-2 py-0.5 rounded-full bg-black/5 dark:bg-white/10 shrink-0">
                          {count} para
                        </span>
                      </label>
                    );
                  })
                )}
              </div>

              <div className="text-[11px] px-3 py-2 rounded-lg bg-white/30 dark:bg-white/5 border border-border/40 text-slate-700 dark:text-slate-200">
                {clearSelectedGroupIds.length === 0 ? (
                  <span>Tozalanadigan guruh(lar)ni belgilang.</span>
                ) : (
                  <span>
                    <strong>{clearSelectedGroupIds.length}</strong> ta guruh (<strong>{clearSelectedParaTotal}</strong> para) tozalanadi
                    {groupsWithEntries.length - clearSelectedGroupIds.length > 0 ? (
                      <span className="text-emerald-700 dark:text-emerald-300 font-semibold">
                        {' '}· qolgan {groupsWithEntries.length - clearSelectedGroupIds.length} ta guruh o&apos;zgarmaydi!
                      </span>
                    ) : (
                      <span className="text-red-700 dark:text-rose-300 font-semibold">
                        {' '}· barcha guruhlar tozalanadi!
                      </span>
                    )}
                    <span className="block text-[10px] text-muted-foreground mt-0.5">
                      Tozalashdan oldin avtomatik xavfsizlik zaxirasi (safety backup) saqlanadi.
                    </span>
                  </span>
                )}
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 p-4 border-t border-border/60 bg-white/15 dark:bg-white/5 shrink-0">
              <button
                type="button"
                onClick={() => setShowClearModal(false)}
                className="px-4 py-2 rounded-xl border border-border/70 bg-card text-xs font-semibold hover:bg-muted transition-colors"
              >
                Bekor qilish
              </button>
              <button
                type="button"
                disabled={clearSelectedGroupIds.length === 0}
                onClick={handleConfirmClearGroups}
                className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-bold disabled:opacity-45 transition-colors"
              >
                <Trash2 className="w-3.5 h-3.5" />
                {clearSelectedGroupIds.length === 0
                  ? 'Guruh tanlang'
                  : clearSelectedGroupIds.length === groupsWithEntries.length
                    ? `Barchasini tozalash (${clearSelectedParaTotal}p)`
                    : `Tanlangan ${clearSelectedGroupIds.length} ta guruhni tozalash`}
              </button>
            </div>
          </div>
        </div>
      )}

      <OfficialExportModal isOpen={showOfficialExport} onClose={() => setShowOfficialExport(false)} />
      <PairTimesModal isOpen={showPairTimes} onClose={() => setShowPairTimes(false)} />
      <style>{`
        @media print {
          @page { size: landscape; margin: 10mm; }
          body { -webkit-print-color-adjust: exact; print-color-adjust: exact; background-color: white !important; }
          body * { visibility: hidden; }
          .print\\:hidden { display: none !important; }
          .print\\:block { display: block !important; }
          .timetable-print-area {
            visibility: visible;
            position: absolute;
            left: 0;
            top: 0;
            width: 100%;
            height: auto;
            overflow: visible !important;
            border: none !important;
            box-shadow: none !important;
          }
          .timetable-print-area * { visibility: visible; }
          table { width: 100% !important; border-collapse: collapse !important; }
          th, td { border: 1px solid #cbd5e1 !important; color: black !important; }
          .bg-brand-50, .bg-slate-50, .bg-slate-100 { background-color: #f1f5f9 !important; }
        }
      `}</style>
    </div>
  );
}
