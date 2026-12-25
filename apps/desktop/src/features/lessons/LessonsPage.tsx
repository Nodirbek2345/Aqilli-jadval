import { useMemo, useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { Trash2, Plus, Copy, Edit2, AlertTriangle, CheckCircle2, X, Users } from 'lucide-react';
import { useDataStore, type Lesson } from '../../stores/useDataStore';
import { Modal } from '../../components/Modal';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import {
  getMaxWeekSlots,
  getNormalizedPairSlots,
} from '../../lib/scheduleConfig';

export function LessonsPage() {
  const {
    lessons,
    teachers,
    groups,
    subjects,
    pairSlots,
    closedDays,
    addLessonsBulk,
    updateLesson,
    copyGroupLessons,
    deleteLesson,
    clearLessons,
  } = useDataStore(
    useShallow((s) => ({
      lessons: s.lessons,
      teachers: s.teachers,
      groups: s.groups,
      subjects: s.subjects,
      pairSlots: s.pairSlots,
      closedDays: s.closedDays,
      addLessonsBulk: s.addLessonsBulk,
      updateLesson: s.updateLesson,
      copyGroupLessons: s.copyGroupLessons,
      deleteLesson: s.deleteLesson,
      clearLessons: s.clearLessons,
    }))
  );
  const pairCount = getNormalizedPairSlots(pairSlots).length;
  const maxWeekSlots = getMaxWeekSlots(closedDays, pairCount);

  const [showModal, setShowModal] = useState(false);
  const [editingLesson, setEditingLesson] = useState<Lesson | null>(null);
  const [showCopyModal, setShowCopyModal] = useState(false);
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const [filterGroupId, setFilterGroupId] = useState<string>('ALL');
  const [notice, setNotice] = useState<{ kind: 'ok' | 'warn'; text: string } | null>(null);
  const [modalGroupSearch, setModalGroupSearch] = useState('');
  const [modalTeacherSearch, setModalTeacherSearch] = useState('');

  const [form, setForm] = useState<{
    subjectId: string;
    teacherIds: string[];
    groupIds: string[];
    weeklyHours: number;
    teachingMode: 'TeamTeaching' | 'SplitTeaching';
    skipDuplicates: boolean;
  }>({
    subjectId: '',
    teacherIds: [],
    groupIds: [],
    weeklyHours: 2,
    teachingMode: 'TeamTeaching',
    skipDuplicates: true,
  });

  const [copySourceId, setCopySourceId] = useState<string>('');
  const [copyTargetIds, setCopyTargetIds] = useState<string[]>([]);
  const [copySkipExisting, setCopySkipExisting] = useState<boolean>(true);

  const subjectMap = useMemo(() => new Map(subjects.map((s) => [s.id, s])), [subjects]);
  const teacherMap = useMemo(() => new Map(teachers.map((t) => [t.id, t])), [teachers]);
  const groupMap = useMemo(() => new Map(groups.map((g) => [g.id, g])), [groups]);

  // Per-group coverage statistics
  const groupStats = useMemo(() => {
    const map = new Map<string, { count: number; hours: number }>();
    for (const g of groups) map.set(g.id, { count: 0, hours: 0 });
    for (const l of lessons) {
      const cur = map.get(l.groupId) || { count: 0, hours: 0 };
      cur.count += 1;
      cur.hours += l.weeklyHours;
      map.set(l.groupId, cur);
    }
    return map;
  }, [groups, lessons]);

  const filledGroups = useMemo(
    () => groups.filter((g) => (groupStats.get(g.id)?.count || 0) > 0),
    [groups, groupStats]
  );
  const emptyGroups = useMemo(
    () => groups.filter((g) => (groupStats.get(g.id)?.count || 0) === 0),
    [groups, groupStats]
  );

  // Best template group (most lessons)
  const defaultTemplateGroup = useMemo(() => {
    let best: (typeof groups)[number] | null = null;
    let bestCount = 0;
    for (const g of groups) {
      const c = groupStats.get(g.id)?.count || 0;
      if (c > bestCount) {
        bestCount = c;
        best = g;
      }
    }
    return best;
  }, [groups, groupStats]);

  const filteredLessons = useMemo(() => {
    if (filterGroupId === 'ALL') return lessons;
    return lessons.filter((l) => l.groupId === filterGroupId);
  }, [lessons, filterGroupId]);

  const totalWeeklyHours = useMemo(
    () => lessons.reduce((sum, l) => sum + l.weeklyHours, 0),
    [lessons]
  );

  const openAdd = () => {
    setEditingLesson(null);
    setModalGroupSearch('');
    setModalTeacherSearch('');
    setForm({
      subjectId: subjects[0]?.id || '',
      teacherIds: teachers.length > 0 ? [teachers[0].id] : [],
      groupIds: filterGroupId !== 'ALL' ? [filterGroupId] : groups.map((g) => g.id),
      weeklyHours: 2,
      teachingMode: 'TeamTeaching',
      skipDuplicates: true,
    });
    setShowModal(true);
  };

  const openEdit = (lesson: Lesson) => {
    setEditingLesson(lesson);
    setModalGroupSearch('');
    setModalTeacherSearch('');
    setForm({
      subjectId: lesson.subjectId,
      teacherIds: [...lesson.teacherIds],
      groupIds: [lesson.groupId],
      weeklyHours: lesson.weeklyHours,
      teachingMode: lesson.teachingMode === 'SplitTeaching' ? 'SplitTeaching' : 'TeamTeaching',
      skipDuplicates: true,
    });
    setShowModal(true);
  };

  const openCopyModal = (sourceId?: string) => {
    const src = sourceId || defaultTemplateGroup?.id || groups[0]?.id || '';
    setCopySourceId(src);
    const targets = groups
      .filter((g) => g.id !== src && (groupStats.get(g.id)?.count || 0) === 0)
      .map((g) => g.id);
    setCopyTargetIds(
      targets.length > 0 ? targets : groups.filter((g) => g.id !== src).map((g) => g.id)
    );
    setCopySkipExisting(true);
    setShowCopyModal(true);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.subjectId || form.teacherIds.length === 0 || form.groupIds.length === 0) return;

    const mode: 'TeamTeaching' | 'SplitTeaching' =
      form.teacherIds.length > 1 ? form.teachingMode : 'TeamTeaching';

    if (editingLesson) {
      const [primaryGroupId, ...extraGroupIds] = form.groupIds;
      updateLesson(editingLesson.id, {
        subjectId: form.subjectId,
        teacherIds: form.teacherIds,
        groupId: primaryGroupId,
        weeklyHours: form.weeklyHours,
        teachingMode: mode,
      });

      if (extraGroupIds.length > 0) {
        const existingGS = new Set(lessons.map((l) => `${l.groupId}|${l.subjectId}`));
        const extraItems: Omit<Lesson, 'id' | 'createdAt'>[] = [];
        let skipped = 0;
        for (const gId of extraGroupIds) {
          if (form.skipDuplicates && existingGS.has(`${gId}|${form.subjectId}`)) {
            skipped++;
            continue;
          }
          extraItems.push({
            subjectId: form.subjectId,
            teacherIds: [...form.teacherIds],
            groupId: gId,
            weeklyHours: form.weeklyHours,
            teachingMode: mode,
          });
        }
        const added = addLessonsBulk(extraItems);
        setNotice({
          kind: 'ok',
          text: `Dars yangilandi va qo'shimcha ${added} ta guruhga biriktirildi${skipped > 0 ? ` (${skipped} tasida mavjud edi)` : ''}.`,
        });
      } else {
        setNotice({ kind: 'ok', text: 'Dars muvaffaqiyatli yangilandi.' });
      }
      setShowModal(false);
      return;
    }

    const existingGS = new Set(lessons.map((l) => `${l.groupId}|${l.subjectId}`));
    const itemsToAdd: Omit<Lesson, 'id' | 'createdAt'>[] = [];
    let skipped = 0;

    for (const gId of form.groupIds) {
      if (form.skipDuplicates && existingGS.has(`${gId}|${form.subjectId}`)) {
        skipped++;
        continue;
      }
      itemsToAdd.push({
        subjectId: form.subjectId,
        teacherIds: [...form.teacherIds],
        groupId: gId,
        weeklyHours: form.weeklyHours,
        teachingMode: mode,
      });
    }

    const added = addLessonsBulk(itemsToAdd);
    setNotice({
      kind: added > 0 ? 'ok' : 'warn',
      text:
        added > 0
          ? `${added} ta guruhga dars qo'shildi${skipped > 0 ? ` (${skipped} ta mavjud o'tkazib yuborildi)` : ''}.`
          : `Yangi dars qo'shilmadi — tanlangan ${skipped} ta guruhda bu fan allaqachon mavjud.`,
    });
    setShowModal(false);
  };

  const handleCopySubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!copySourceId || copyTargetIds.length === 0) return;
    const res = copyGroupLessons(copySourceId, copyTargetIds, copySkipExisting);
    const srcName = groupMap.get(copySourceId)?.name || 'Guruh';
    setNotice({
      kind: res.added > 0 ? 'ok' : 'warn',
      text:
        res.added > 0
          ? `"${srcName}" darslari nusxalandi: ${res.added} ta yangi dars qo'shildi${res.skipped > 0 ? ` (${res.skipped} ta mavjud o'tkazib yuborildi)` : ''}.`
          : `"${srcName}" dan yangi dars qo'shilmadi (${res.skipped} ta allaqachon mavjud).`,
    });
    setShowCopyModal(false);
  };

  const handleQuickCopyAllEmpty = () => {
    if (!defaultTemplateGroup || emptyGroups.length === 0) return;
    const res = copyGroupLessons(
      defaultTemplateGroup.id,
      emptyGroups.map((g) => g.id),
      true
    );
    setNotice({
      kind: 'ok',
      text: `"${defaultTemplateGroup.name}" darslari ${emptyGroups.length} ta bo'sh guruhga nusxalandi: jami +${res.added} ta dars qo'shildi.`,
    });
  };

  const toggleTeacher = (id: string) => {
    setForm((prev) => ({
      ...prev,
      teacherIds: prev.teacherIds.includes(id)
        ? prev.teacherIds.filter((tId) => tId !== id)
        : [...prev.teacherIds, id],
    }));
  };

  const toggleFormGroup = (id: string) => {
    setForm((prev) => ({
      ...prev,
      groupIds: prev.groupIds.includes(id)
        ? prev.groupIds.filter((gId) => gId !== id)
        : [...prev.groupIds, id],
    }));
  };

  const toggleCopyTarget = (id: string) => {
    setCopyTargetIds((prev) =>
      prev.includes(id) ? prev.filter((gId) => gId !== id) : [...prev, id]
    );
  };

  const copyPreview = useMemo(() => {
    const srcLessons = lessons.filter((l) => l.groupId === copySourceId);
    const existingGS = new Set(lessons.map((l) => `${l.groupId}|${l.subjectId}`));
    const existingExact = new Set(
      lessons.map((l) => `${l.groupId}|${l.subjectId}|${[...l.teacherIds].sort().join(',')}`)
    );
    let added = 0;
    let skipped = 0;
    for (const targetId of copyTargetIds) {
      if (targetId === copySourceId) continue;
      for (const src of srcLessons) {
        const gsKey = `${targetId}|${src.subjectId}`;
        const exactKey = `${targetId}|${src.subjectId}|${[...src.teacherIds].sort().join(',')}`;
        if ((copySkipExisting && existingGS.has(gsKey)) || (!copySkipExisting && existingExact.has(exactKey))) {
          skipped++;
        } else {
          added++;
        }
      }
    }
    return { sourceCount: srcLessons.length, added, skipped };
  }, [lessons, copySourceId, copyTargetIds, copySkipExisting]);

  const getTeacherNames = (ids: string[]) => {
    if (!ids || ids.length === 0) return '—';
    return ids.map((id) => teacherMap.get(id)?.name || '—').join(', ');
  };

  const noData = teachers.length === 0 || groups.length === 0 || subjects.length === 0;

  return (
    <div className="h-full flex flex-col gap-3.5">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-2xl font-bold">Darslar</h2>
          <p className="text-xs text-muted-foreground mt-0.5">
            {lessons.length} ta dars · {totalWeeklyHours} para/hafta · {filledGroups.length}/{groups.length} guruhda dars bor · limit: {maxWeekSlots} para/hafta
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {filledGroups.length > 0 && groups.length > 1 && (
            <button
              onClick={() => openCopyModal()}
              className="flex items-center gap-2 px-3.5 py-2 bg-indigo-50 text-indigo-700 border border-indigo-200 rounded-md hover:bg-indigo-100 transition-colors dark:bg-indigo-900/20 dark:text-indigo-300 dark:border-indigo-800 text-sm font-medium"
            >
              <Copy className="w-4 h-4" /> Guruhlardan nusxalash
            </button>
          )}
          {lessons.length > 0 && (
            <button
              onClick={() => setDeleteId('ALL')}
              className="flex items-center gap-2 px-3.5 py-2 bg-red-50 text-red-600 dark:text-rose-300 rounded-md hover:bg-red-100 transition-colors dark:bg-red-900/25 dark:hover:bg-red-900/40 text-sm"
            >
              <Trash2 className="w-4 h-4" /> Barchasini o&apos;chirish
            </button>
          )}
          <button
            onClick={openAdd}
            disabled={noData}
            className="flex items-center gap-2 px-4 py-2 bg-brand-600 text-white rounded-md hover:bg-brand-700 transition-colors disabled:opacity-50 disabled:cursor-not-allowed text-sm font-medium"
          >
            <Plus className="w-4 h-4" /> Qo&apos;shish
          </button>
        </div>
      </div>

      {/* Action feedback notice */}
      {notice && (
        <div
          className={`flex items-center gap-2.5 px-4 py-2.5 rounded-lg border text-sm ${
            notice.kind === 'ok'
              ? 'bg-green-50 border-green-200 text-green-800 dark:bg-green-900/20 dark:border-green-800 dark:text-green-200'
              : 'bg-amber-50 border-amber-200 text-amber-800 dark:bg-amber-900/20 dark:border-amber-800 dark:text-amber-200'
          }`}
        >
          {notice.kind === 'ok' ? (
            <CheckCircle2 className="w-4 h-4 shrink-0" />
          ) : (
            <AlertTriangle className="w-4 h-4 shrink-0" />
          )}
          <span className="flex-1">{notice.text}</span>
          <button onClick={() => setNotice(null)} className="p-0.5 opacity-70 hover:opacity-100">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Missing core data */}
      {noData && (
        <div className="bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-800 rounded-lg p-4 text-amber-700 dark:text-amber-300 text-sm">
          Dars qo&apos;shish uchun avval <strong>o&apos;qituvchi</strong>, <strong>guruh</strong> va <strong>fan</strong> kiritilishi kerak.
        </div>
      )}

      {/* Smart banner: some groups still empty while a template group exists */}
      {!noData && defaultTemplateGroup && emptyGroups.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-800 rounded-xl px-4 py-3 text-sm">
          <div className="flex items-start gap-2.5 text-amber-800 dark:text-amber-200">
            <Users className="w-5 h-5 shrink-0 mt-0.5 text-amber-600" />
            <div>
              <strong>{emptyGroups.length} ta guruhda hali dars yo&apos;q:</strong>{' '}
              <span>{emptyGroups.map((g) => g.name).join(', ')}</span>
              <p className="text-xs opacity-80 mt-0.5">
                &quot;{defaultTemplateGroup.name}&quot; dagi {groupStats.get(defaultTemplateGroup.id)?.count || 0} ta darsni bir klikda barcha bo&apos;sh guruhlarga nusxalab, keyin keraklisini tahrirlashingiz mumkin.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              onClick={() => openCopyModal(defaultTemplateGroup.id)}
              className="px-3 py-1.5 bg-white dark:bg-slate-800 border border-amber-300 dark:border-amber-700 text-amber-800 dark:text-amber-200 rounded-lg text-xs font-semibold hover:bg-amber-100"
            >
              Tanlab nusxalash
            </button>
            <button
              onClick={handleQuickCopyAllEmpty}
              className="flex items-center gap-1.5 px-3.5 py-1.5 bg-amber-600 hover:bg-amber-700 text-white rounded-lg text-xs font-bold shadow-sm"
            >
              <Copy className="w-3.5 h-3.5" />
              {defaultTemplateGroup.name} → barchasiga nusxalash
            </button>
          </div>
        </div>
      )}

      {/* Group filter pills */}
      {groups.length > 0 && (
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1 custom-scrollbar">
          <button
            onClick={() => setFilterGroupId('ALL')}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap border transition-colors ${
              filterGroupId === 'ALL'
                ? 'bg-brand-600 text-white border-brand-600'
                : 'bg-card border-border text-muted-foreground hover:bg-muted'
            }`}
          >
            Barchasi ({lessons.length})
          </button>
          {groups.map((g) => {
            const st = groupStats.get(g.id) || { count: 0, hours: 0 };
            const active = filterGroupId === g.id;
            return (
              <button
                key={g.id}
                onClick={() => setFilterGroupId(g.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap border transition-colors flex items-center gap-1.5 ${
                  active
                    ? 'bg-brand-600 text-white border-brand-600'
                    : st.count === 0
                      ? 'bg-amber-50/70 dark:bg-amber-900/10 border-amber-200 dark:border-amber-800 text-amber-700 dark:text-amber-300 hover:bg-amber-100'
                      : 'bg-card border-border text-foreground hover:bg-muted'
                }`}
              >
                <span>{g.name}</span>
                <span
                  className={`px-1.5 py-0.5 rounded text-[10px] ${
                    active
                      ? 'bg-white/20 text-white'
                      : st.count === 0
                        ? 'bg-amber-200/70 dark:bg-amber-800/50'
                        : 'bg-muted text-muted-foreground'
                  }`}
                >
                  {st.hours}p
                </span>
              </button>
            );
          })}
        </div>
      )}

      {/* Table */}
      {filteredLessons.length === 0 ? (
        <div className="flex-1 bg-card border rounded-lg p-8 flex flex-col items-center justify-center text-muted-foreground gap-3">
          <p>
            {lessons.length === 0
              ? `Darslar ro'yxati bo'sh. ${noData ? "Avval o'qituvchi, guruh va fan kiriting." : '"Qo\'shish" tugmasini bosing.'}`
              : 'Bu guruhda hali darslar kiritilmagan.'}
          </p>
          {lessons.length > 0 && filterGroupId !== 'ALL' && defaultTemplateGroup && defaultTemplateGroup.id !== filterGroupId && (
            <button
              onClick={() => {
                const res = copyGroupLessons(defaultTemplateGroup.id, [filterGroupId], true);
                const targetName = groupMap.get(filterGroupId)?.name || 'Guruh';
                setNotice({
                  kind: 'ok',
                  text: `"${defaultTemplateGroup.name}" → "${targetName}": +${res.added} ta dars nusxalandi.`,
                });
              }}
              className="flex items-center gap-1.5 px-4 py-2 bg-brand-600 text-white rounded-lg text-sm font-medium hover:bg-brand-700"
            >
              <Copy className="w-4 h-4" />
              &quot;{defaultTemplateGroup.name}&quot; dan shu guruhga nusxalash
            </button>
          )}
        </div>
      ) : (
        <div className="flex-1 bg-card border rounded-lg overflow-auto">
          <table className="w-full">
            <thead className="bg-muted/50 sticky top-0">
              <tr>
                <th className="text-left px-4 py-3 text-sm font-medium text-muted-foreground">№</th>
                <th className="text-left px-4 py-3 text-sm font-medium text-muted-foreground">Fan</th>
                <th className="text-left px-4 py-3 text-sm font-medium text-muted-foreground">O&apos;qituvchi(lar)</th>
                <th className="text-left px-4 py-3 text-sm font-medium text-muted-foreground">Guruh</th>
                <th className="text-left px-4 py-3 text-sm font-medium text-muted-foreground">Haftalik para</th>
                <th className="text-right px-4 py-3 text-sm font-medium text-muted-foreground">Amallar</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {filteredLessons.map((l, i) => (
                <tr key={l.id} className="hover:bg-muted/30 transition-colors">
                  <td className="px-4 py-3 text-sm">{i + 1}</td>
                  <td className="px-4 py-3 font-medium">
                    <span className="inline-flex items-center gap-2">
                      <span
                        className="w-2.5 h-2.5 rounded-full shrink-0"
                        style={{ backgroundColor: subjectMap.get(l.subjectId)?.color || '#94a3b8' }}
                      />
                      {subjectMap.get(l.subjectId)?.name || '—'}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-sm max-w-[260px] truncate" title={getTeacherNames(l.teacherIds)}>
                    {getTeacherNames(l.teacherIds)}
                    {l.teachingMode === 'SplitTeaching' && (
                      <span className="ml-2 inline-flex items-center px-2 py-0.5 rounded text-[10px] font-bold bg-brand-100 text-brand-800 dark:bg-brand-900/30 dark:text-brand-300">
                        BO&apos;LINGAN
                      </span>
                    )}
                  </td>
                  <td className="px-4 py-3 text-sm font-medium">{groupMap.get(l.groupId)?.name || '—'}</td>
                  <td className="px-4 py-3 text-sm">{l.weeklyHours}</td>
                  <td className="px-4 py-3 text-right whitespace-nowrap">
                    <button
                      onClick={() => openEdit(l)}
                      title="Tahrirlash"
                      className="p-1.5 text-muted-foreground hover:text-brand-600 hover:bg-brand-50 dark:hover:bg-brand-900/30 rounded-md transition-colors mr-1"
                    >
                      <Edit2 className="w-4 h-4" />
                    </button>
                    <button
                      onClick={() => setDeleteId(l.id)}
                      title="O'chirish"
                      className="p-1.5 text-muted-foreground hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-900/30 rounded-md transition-colors"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Add (multi-group) / Edit Modal */}
      <Modal
        isOpen={showModal}
        onClose={() => setShowModal(false)}
        title={editingLesson ? 'Darsni tahrirlash (bir nechta guruhga qo\'llash mumkin)' : 'Yangi dars (1 yoki bir nechta guruhga)'}
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          {/* Selected summary right at the top so user ALWAYS sees full chosen names */}
          {(form.teacherIds.length > 0 || form.groupIds.length > 0) && (
            <div className="p-2.5 rounded-xl border border-blue-400/35 bg-blue-500/10 space-y-2 text-xs">
              {form.teacherIds.length > 0 && (
                <div className="flex flex-wrap items-center gap-1">
                  <span className="font-bold text-brand-700 dark:text-blue-200 mr-1">O&apos;qituvchi:</span>
                  {form.teacherIds.map((tid) => (
                    <span
                      key={tid}
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-white/70 dark:bg-white/10 border border-border/60 font-semibold"
                    >
                      <span>{teacherMap.get(tid)?.name || tid}</span>
                      <button type="button" onClick={() => toggleTeacher(tid)} className="hover:text-rose-500">
                        <X className="w-3 h-3" />
                      </button>
                    </span>
                  ))}
                </div>
              )}
              {form.groupIds.length > 0 && (
                <div className="flex flex-wrap items-center gap-1 max-h-24 overflow-y-auto custom-scrollbar">
                  <span className="font-bold text-emerald-700 dark:text-emerald-200 mr-1">
                    Tanlangan guruhlar ({form.groupIds.length}):
                  </span>
                  {form.groupIds.map((gid) => (
                    <span
                      key={gid}
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-400/40 font-semibold"
                    >
                      <span>{groupMap.get(gid)?.name || gid}</span>
                      <button type="button" onClick={() => toggleFormGroup(gid)} className="hover:text-rose-500">
                        <X className="w-3 h-3" />
                      </button>
                    </span>
                  ))}
                </div>
              )}
            </div>
          )}

          <div>
            <label className="block text-sm font-medium mb-1">Fan *</label>
            <select
              value={form.subjectId}
              onChange={(e) => setForm({ ...form, subjectId: e.target.value })}
              className="w-full px-3 py-2 border rounded-md bg-background focus:outline-none focus:ring-2 focus:ring-brand-500"
            >
              {subjects.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <div className="flex items-center justify-between gap-2 mb-1">
              <label className="text-sm font-medium">O&apos;qituvchi(lar) *</label>
              {teachers.length > 5 && (
                <input
                  type="text"
                  value={modalTeacherSearch}
                  onChange={(e) => setModalTeacherSearch(e.target.value)}
                  placeholder="O'qituvchi qidirish..."
                  className="px-2 py-1 text-xs rounded-md border w-44"
                />
              )}
            </div>
            <div className="max-h-32 overflow-y-auto border rounded-md p-2 bg-background space-y-1 custom-scrollbar">
              {teachers
                .filter(
                  (t) =>
                    !modalTeacherSearch.trim() ||
                    t.name.toLowerCase().includes(modalTeacherSearch.trim().toLowerCase())
                )
                .map((t) => (
                  <label
                    key={t.id}
                    className="flex items-center gap-2 text-sm cursor-pointer hover:bg-muted/50 p-1 rounded"
                  >
                    <input
                      type="checkbox"
                      checked={form.teacherIds.includes(t.id)}
                      onChange={() => toggleTeacher(t.id)}
                      className="rounded border-gray-300 text-brand-600 focus:ring-brand-500 shrink-0"
                    />
                    <span className="break-words">{t.name}</span>
                  </label>
                ))}
            </div>
            {form.teacherIds.length === 0 && (
              <span className="text-xs text-red-500 mt-1 block">Kamida 1 ta o&apos;qituvchi tanlanishi kerak</span>
            )}
            {form.teacherIds.length > 1 && (
              <label className="flex items-center gap-2 mt-2 text-xs text-brand-700 bg-brand-50 dark:bg-brand-900/20 dark:text-brand-300 p-2 rounded-md cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.teachingMode === 'SplitTeaching'}
                  onChange={(e) =>
                    setForm({ ...form, teachingMode: e.target.checked ? 'SplitTeaching' : 'TeamTeaching' })
                  }
                  className="rounded border-gray-300 text-brand-600 focus:ring-brand-500"
                />
                Guruhni ikkiga bo&apos;lib o&apos;tish (bir vaqtda 2 xil xona)
              </label>
            )}
          </div>

          {/* Multi-group full-width picker (WORKS FOR BOTH ADD AND EDIT!) */}
          <div>
            <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
              <label className="text-sm font-medium">
                Guruhlar * ({form.groupIds.length}/{groups.length})
              </label>
              <div className="flex items-center gap-2 text-xs">
                <button
                  type="button"
                  onClick={() => setForm({ ...form, groupIds: groups.map((g) => g.id) })}
                  className="text-brand-600 hover:underline font-medium"
                >
                  Barchasi
                </button>
                {emptyGroups.length > 0 && emptyGroups.length < groups.length && (
                  <button
                    type="button"
                    onClick={() => setForm({ ...form, groupIds: emptyGroups.map((g) => g.id) })}
                    className="text-amber-600 hover:underline font-medium"
                  >
                    Bo&apos;shlar
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setForm({ ...form, groupIds: editingLesson ? [editingLesson.groupId] : [] })}
                  className="text-muted-foreground hover:underline"
                >
                  Tozalash
                </button>
              </div>
            </div>
            {groups.length > 5 && (
              <input
                type="text"
                value={modalGroupSearch}
                onChange={(e) => setModalGroupSearch(e.target.value)}
                placeholder="Guruh nomi bo'yicha qidirish..."
                className="w-full mb-1.5 px-2.5 py-1.5 text-xs rounded-md border"
              />
            )}
            <div className="max-h-44 overflow-y-auto border rounded-md p-2 bg-background space-y-1 custom-scrollbar">
              {groups
                .filter(
                  (g) =>
                    !modalGroupSearch.trim() ||
                    g.name.toLowerCase().includes(modalGroupSearch.trim().toLowerCase())
                )
                .map((g) => {
                  const hasSubject = lessons.some((l) => l.groupId === g.id && l.subjectId === form.subjectId);
                  return (
                    <label
                      key={g.id}
                      className="flex items-center gap-2 text-sm cursor-pointer hover:bg-muted/50 px-1.5 py-1 rounded"
                    >
                      <input
                        type="checkbox"
                        checked={form.groupIds.includes(g.id)}
                        onChange={() => toggleFormGroup(g.id)}
                        className="rounded border-gray-300 text-brand-600 focus:ring-brand-500 shrink-0"
                      />
                      <span className="leading-snug">{g.name}</span>
                      {hasSubject && (
                        <span className="text-[10px] text-amber-600 dark:text-amber-300 ml-auto shrink-0 font-semibold">
                          bor
                        </span>
                      )}
                    </label>
                  );
                })}
            </div>
            <label className="flex items-center gap-2 mt-2 text-xs text-muted-foreground cursor-pointer">
              <input
                type="checkbox"
                checked={form.skipDuplicates}
                onChange={(e) => setForm({ ...form, skipDuplicates: e.target.checked })}
                className="rounded border-gray-300 text-brand-600 focus:ring-brand-500"
              />
              Bu fan allaqachon bor guruhlarni o&apos;tkazib yuborish (dublikatsiz)
            </label>
          </div>

          <div>
            <label className="block text-sm font-medium mb-1">Para soni (har bir guruhga)</label>
            <input
              type="number"
              value={form.weeklyHours}
              onChange={(e) => setForm({ ...form, weeklyHours: Number(e.target.value) })}
              className="w-full px-3 py-2 border rounded-md bg-background focus:outline-none focus:ring-2 focus:ring-brand-500"
              min={1}
              max={14}
            />
          </div>

          <div className="flex justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={() => setShowModal(false)}
              className="px-4 py-2 border rounded-md hover:bg-muted transition-colors"
            >
              Bekor qilish
            </button>
            <button
              type="submit"
              disabled={form.teacherIds.length === 0 || form.groupIds.length === 0}
              className="px-4 py-2 bg-brand-600 text-white rounded-md hover:bg-brand-700 transition-colors disabled:opacity-50"
            >
              {editingLesson
                ? form.groupIds.length > 1
                  ? `Saqlash va +${form.groupIds.length - 1} guruhga biriktirish`
                  : 'Saqlash'
                : form.groupIds.length > 1
                  ? `${form.groupIds.length} ta guruhga qo'shish`
                  : "Qo'shish"}
            </button>
          </div>
        </form>
      </Modal>

      {/* Copy Group Curriculum Modal */}
      <Modal isOpen={showCopyModal} onClose={() => setShowCopyModal(false)} title="Guruh darslarini nusxalash">
        <form onSubmit={handleCopySubmit} className="space-y-4">
          <div>
            <label className="block text-sm font-medium mb-1">Manba guruh (namuna)</label>
            <select
              value={copySourceId}
              onChange={(e) => {
                const nextSrc = e.target.value;
                setCopySourceId(nextSrc);
                setCopyTargetIds((prev) => prev.filter((id) => id !== nextSrc));
              }}
              className="w-full px-3 py-2 border rounded-md bg-background"
            >
              {filledGroups.map((g) => {
                const st = groupStats.get(g.id) || { count: 0, hours: 0 };
                return (
                  <option key={g.id} value={g.id}>
                    {g.name} ({st.count} ta dars, {st.hours} para)
                  </option>
                );
              })}
            </select>
          </div>

          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="text-sm font-medium">
                Qaysi guruhlarga nusxalash ({copyTargetIds.length})
              </label>
              <div className="flex items-center gap-2 text-xs">
                <button
                  type="button"
                  onClick={() =>
                    setCopyTargetIds(groups.filter((g) => g.id !== copySourceId).map((g) => g.id))
                  }
                  className="text-brand-600 hover:underline font-medium"
                >
                  Barchasi
                </button>
                {emptyGroups.length > 0 && (
                  <button
                    type="button"
                    onClick={() =>
                      setCopyTargetIds(
                        emptyGroups.filter((g) => g.id !== copySourceId).map((g) => g.id)
                      )
                    }
                    className="text-amber-600 hover:underline font-medium"
                  >
                    Bo&apos;shlar
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setCopyTargetIds([])}
                  className="text-muted-foreground hover:underline"
                >
                  Tozalash
                </button>
              </div>
            </div>
            <div className="max-h-40 overflow-y-auto border rounded-md p-2 bg-background grid grid-cols-2 gap-1">
              {groups
                .filter((g) => g.id !== copySourceId)
                .map((g) => {
                  const st = groupStats.get(g.id) || { count: 0, hours: 0 };
                  return (
                    <label
                      key={g.id}
                      className="flex items-center gap-2 text-sm cursor-pointer hover:bg-muted/50 p-1 rounded"
                    >
                      <input
                        type="checkbox"
                        checked={copyTargetIds.includes(g.id)}
                        onChange={() => toggleCopyTarget(g.id)}
                        className="rounded border-gray-300 text-brand-600 focus:ring-brand-500"
                      />
                      <span className="truncate">{g.name}</span>
                      <span className="text-[10px] text-muted-foreground ml-auto">{st.hours}s</span>
                    </label>
                  );
                })}
            </div>
            <label className="flex items-center gap-2 mt-2 text-xs text-muted-foreground cursor-pointer">
              <input
                type="checkbox"
                checked={copySkipExisting}
                onChange={(e) => setCopySkipExisting(e.target.checked)}
                className="rounded border-gray-300 text-brand-600 focus:ring-brand-500"
              />
              Mavjud fanlarni o&apos;tkazib yuborish (dublikat yaratmaslik)
            </label>
          </div>

          <div className="p-3 rounded-lg bg-muted/50 border text-xs text-muted-foreground">
            Manba: <strong>{copyPreview.sourceCount} ta dars</strong> · Natija:{' '}
            <strong className="text-green-600">+{copyPreview.added} ta yangi dars</strong>
            {copyPreview.skipped > 0 && ` (${copyPreview.skipped} ta o'tkazib yuboriladi)`}
          </div>

          <div className="flex justify-end gap-3 pt-1">
            <button
              type="button"
              onClick={() => setShowCopyModal(false)}
              className="px-4 py-2 border rounded-md hover:bg-muted"
            >
              Bekor qilish
            </button>
            <button
              type="submit"
              disabled={copyTargetIds.length === 0 || copyPreview.added === 0}
              className="px-4 py-2 bg-brand-600 text-white rounded-md hover:bg-brand-700 disabled:opacity-50"
            >
              Nusxalash (+{copyPreview.added})
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        isOpen={!!deleteId}
        onCancel={() => setDeleteId(null)}
        onConfirm={() => {
          if (deleteId === 'ALL') clearLessons();
          else if (deleteId) deleteLesson(deleteId);
          setDeleteId(null);
        }}
        message={
          deleteId === 'ALL' ? "Barcha darslarni o'chirishni tasdiqlaysizmi?" : "Bu dars o'chiriladi."
        }
      />
    </div>
  );
}
