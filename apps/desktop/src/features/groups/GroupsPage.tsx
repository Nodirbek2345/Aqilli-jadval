import { Link } from 'react-router-dom';
import { useMemo, useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { Pencil, Trash2, Plus, CheckCircle2, X, SlidersHorizontal } from 'lucide-react';
import { useDataStore, Group } from '../../stores/useDataStore';
import { Modal } from '../../components/Modal';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { useTerminology } from '../../hooks/useTerminology';

export function GroupsPage() {
  const { groups, addGroup, updateGroup, updateGroupsBulk, deleteGroup, clearGroups } = useDataStore(
    useShallow((s) => ({
      groups: s.groups,
      addGroup: s.addGroup,
      updateGroup: s.updateGroup,
      updateGroupsBulk: s.updateGroupsBulk,
      deleteGroup: s.deleteGroup,
      clearGroups: s.clearGroups,
    }))
  );
  const { t, institutionType } = useTerminology();

  const [showModal, setShowModal] = useState(false);
  const [editItem, setEditItem] = useState<Group | null>(null);
  const [showBulkModal, setShowBulkModal] = useState(false);
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [notice, setNotice] = useState<string | null>(null);

  const [form, setForm] = useState({ name: '', studentCount: 30, shift: 1, grade: 1 });
  const [bulkForm, setBulkForm] = useState<{
    applyStudentCount: boolean;
    studentCount: number;
    applyGrade: boolean;
    grade: number;
    applyShift: boolean;
    shift: number;
  }>({
    applyStudentCount: false,
    studentCount: 30,
    applyGrade: true,
    grade: 1,
    applyShift: false,
    shift: 1,
  });

  const gradeOptions = useMemo(
    () => (institutionType === 'school' ? [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11] : [1, 2, 3, 4]),
    [institutionType]
  );
  const gradeLabel = institutionType === 'school' ? 'sinf' : 'kurs';

  const validSelectedIds = useMemo(
    () => selectedIds.filter((id) => groups.some((g) => g.id === id)),
    [selectedIds, groups]
  );
  const allSelected = groups.length > 0 && validSelectedIds.length === groups.length;

  const toggleSelectAll = () => {
    if (allSelected) setSelectedIds([]);
    else setSelectedIds(groups.map((g) => g.id));
  };

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const openAdd = () => {
    setEditItem(null);
    setForm({ name: '', studentCount: 30, shift: 1, grade: 1 });
    setShowModal(true);
  };

  const openEdit = (g: Group) => {
    setEditItem(g);
    setForm({ name: g.name, studentCount: g.studentCount, shift: g.shift, grade: g.grade });
    setShowModal(true);
  };

  const openBulkEdit = (targetIds?: string[]) => {
    const ids = targetIds && targetIds.length > 0 ? targetIds : groups.map((g) => g.id);
    setSelectedIds(ids);
    const first = groups.find((g) => ids.includes(g.id)) || groups[0];
    setBulkForm({
      applyStudentCount: false,
      studentCount: first?.studentCount ?? 30,
      applyGrade: true,
      grade: first?.grade ?? 1,
      applyShift: false,
      shift: first?.shift ?? 1,
    });
    setShowBulkModal(true);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.name.trim()) return;
    if (editItem) {
      updateGroup(editItem.id, { ...form, name: form.name.trim() });
      setNotice(`"${form.name.trim()}" muvaffaqiyatli tahrirlandi.`);
    } else {
      addGroup({ ...form, name: form.name.trim() });
      setNotice(`"${form.name.trim()}" qo'shildi.`);
    }
    setShowModal(false);
  };

  const handleBulkSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (validSelectedIds.length === 0) return;
    const patch: Partial<Pick<Group, 'studentCount' | 'grade' | 'shift'>> = {};
    if (bulkForm.applyStudentCount) patch.studentCount = bulkForm.studentCount;
    if (bulkForm.applyGrade) patch.grade = bulkForm.grade;
    if (bulkForm.applyShift) patch.shift = bulkForm.shift;
    if (Object.keys(patch).length === 0) return;

    updateGroupsBulk(validSelectedIds, patch);
    setNotice(`${validSelectedIds.length} ta ${t('group').toLowerCase()} birdaniga tahrirlandi.`);
    setShowBulkModal(false);
    setSelectedIds([]);
  };

  return (
    <div className="h-full flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-2xl font-bold">{t('groups')}</h2>
          {groups.length > 0 && (
            <p className="text-xs text-muted-foreground mt-0.5">
              Jami {groups.length} ta {t('group').toLowerCase()}
              {validSelectedIds.length > 0 ? ` · ${validSelectedIds.length} ta tanlangan` : ''}
            </p>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {groups.length > 0 && (
            <button
              onClick={() => openBulkEdit(validSelectedIds.length > 0 ? validSelectedIds : undefined)}
              className="flex items-center gap-2 px-3.5 py-2 bg-indigo-50 text-indigo-700 border border-indigo-200 rounded-md hover:bg-indigo-100 transition-colors dark:bg-indigo-900/20 dark:text-indigo-300 dark:border-indigo-800 text-sm font-medium"
            >
              <SlidersHorizontal className="w-4 h-4" />
              {validSelectedIds.length > 0
                ? `Tanlanganlarni tahrirlash (${validSelectedIds.length})`
                : 'Barchasini tahrirlash'}
            </button>
          )}
          {groups.length > 0 && (
            <button
              onClick={() => setDeleteId('ALL')}
              className="flex items-center gap-2 px-3.5 py-2 bg-red-50 text-red-600 dark:text-rose-300 rounded-md hover:bg-red-100 transition-colors dark:bg-red-900/25 dark:hover:bg-red-900/40 text-sm"
            >
              <Trash2 className="w-4 h-4" /> Barchasini o&apos;chirish
            </button>
          )}
          <button
            onClick={openAdd}
            className="flex items-center gap-2 px-4 py-2 bg-brand-600 text-white rounded-md hover:bg-brand-700 transition-colors text-sm font-medium"
          >
            <Plus className="w-4 h-4" /> Qo&apos;shish
          </button>
        </div>
      </div>

      {notice && (
        <div className="flex items-center gap-2 px-4 py-2.5 rounded-lg border bg-green-50 border-green-200 text-green-800 dark:bg-green-900/20 dark:border-green-800 dark:text-green-200 text-sm">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span className="flex-1">{notice}</span>
          <button onClick={() => setNotice(null)} className="p-0.5 opacity-70 hover:opacity-100">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {groups.length === 0 ? (
        <div className="flex-1 bg-card border rounded-lg p-8 flex items-center justify-center text-muted-foreground">
          {t('groups')} ro&apos;yxati bo&apos;sh. &quot;Qo&apos;shish&quot; tugmasini bosing.
        </div>
      ) : (
        <div className="flex-1 bg-card border rounded-lg overflow-auto">
          <table className="w-full">
            <thead className="bg-muted/50 sticky top-0">
              <tr>
                <th className="w-10 px-4 py-3 text-left">
                  <input
                    type="checkbox"
                    checked={allSelected}
                    onChange={toggleSelectAll}
                    title="Barchasini tanlash"
                    className="rounded border-gray-300 text-brand-600 focus:ring-brand-500"
                  />
                </th>
                <th className="text-left px-4 py-3 text-sm font-medium text-muted-foreground">№</th>
                <th className="text-left px-4 py-3 text-sm font-medium text-muted-foreground">{t('group')} nomi</th>
                <th className="text-left px-4 py-3 text-sm font-medium text-muted-foreground">{t('students')}</th>
                <th className="text-left px-4 py-3 text-sm font-medium text-muted-foreground">{t('grade')}</th>
                <th className="text-left px-4 py-3 text-sm font-medium text-muted-foreground">{t('shift')}</th>
                <th className="text-right px-4 py-3 text-sm font-medium text-muted-foreground">Amallar</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {groups.map((g, i) => {
                const checked = validSelectedIds.includes(g.id);
                return (
                  <tr
                    key={g.id}
                    className={`hover:bg-muted/30 transition-colors ${checked ? 'bg-brand-50/40 dark:bg-brand-900/10' : ''}`}
                  >
                    <td className="px-4 py-3">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleSelect(g.id)}
                        className="rounded border-gray-300 text-brand-600 focus:ring-brand-500"
                      />
                    </td>
                    <td className="px-4 py-3 text-sm">{i + 1}</td>
                    <td className="px-4 py-3 font-medium">{g.name}</td>
                    <td className="px-4 py-3 text-sm">{g.studentCount}</td>
                    <td className="px-4 py-3 text-sm">
                      {g.grade}-{gradeLabel}
                    </td>
                    <td className="px-4 py-3 text-sm">{g.shift}-smena</td>
                    <td className="px-4 py-3 text-right">
                      <div className="flex items-center justify-end gap-1.5">
                        <Link
                          to={`/groups/${g.id}`}
                          className="inline-flex items-center px-2.5 py-1.5 text-xs font-bold text-white bg-brand-600 hover:bg-brand-700 rounded-md"
                        >
                          Kunlar va o&apos;qituvchilar
                        </Link>
                        <button
                          onClick={() => openEdit(g)}
                          title="Tahrirlash"
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-brand-700 bg-brand-50 hover:bg-brand-100 dark:text-brand-300 dark:bg-brand-900/20 dark:hover:bg-brand-900/40 border border-brand-200/70 dark:border-brand-800 rounded-md transition-colors"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                          <span>Tahrirlash</span>
                        </button>
                        <button
                          onClick={() => setDeleteId(g.id)}
                          title="O'chirish"
                          className="p-1.5 text-muted-foreground hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-900/30 rounded-md transition-colors"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* Single Add / Edit Modal */}
      <Modal
        isOpen={showModal}
        onClose={() => setShowModal(false)}
        title={editItem ? `${t('group')}ni tahrirlash` : `Yangi ${t('group').toLowerCase()}`}
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-sm font-medium mb-1">{t('group')} nomi *</label>
            <input
              type="text"
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              className="w-full px-3 py-2 border rounded-md bg-background focus:outline-none focus:ring-2 focus:ring-brand-500"
              placeholder="Masalan: 1-26"
              autoFocus
            />
          </div>
          <div className="grid grid-cols-3 gap-4">
            <div>
              <label className="block text-sm font-medium mb-1">{t('students')} soni</label>
              <input
                type="number"
                value={form.studentCount}
                onChange={(e) => setForm({ ...form, studentCount: Number(e.target.value) })}
                className="w-full px-3 py-2 border rounded-md bg-background focus:outline-none focus:ring-2 focus:ring-brand-500"
                min={1}
                max={60}
              />
            </div>
            <div>
              <label className="block text-sm font-medium mb-1">{t('grade')}</label>
              <select
                value={form.grade}
                onChange={(e) => setForm({ ...form, grade: Number(e.target.value) })}
                className="w-full px-3 py-2 border rounded-md bg-background focus:outline-none focus:ring-2 focus:ring-brand-500"
              >
                {gradeOptions.map((g) => (
                  <option key={g} value={g}>
                    {g}-{gradeLabel}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-sm font-medium mb-1">{t('shift')}</label>
              <select
                value={form.shift}
                onChange={(e) => setForm({ ...form, shift: Number(e.target.value) })}
                className="w-full px-3 py-2 border rounded-md bg-background focus:outline-none focus:ring-2 focus:ring-brand-500"
              >
                <option value={1}>1-smena</option>
                <option value={2}>2-smena</option>
              </select>
            </div>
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
              className="px-4 py-2 bg-brand-600 text-white rounded-md hover:bg-brand-700 transition-colors"
            >
              {editItem ? 'Saqlash' : "Qo'shish"}
            </button>
          </div>
        </form>
      </Modal>

      {/* Bulk Edit Modal */}
      <Modal
        isOpen={showBulkModal}
        onClose={() => setShowBulkModal(false)}
        title={`Guruhlarni ommaviy tahrirlash (${validSelectedIds.length} ta)`}
      >
        <form onSubmit={handleBulkSubmit} className="space-y-4">
          <p className="text-xs text-muted-foreground">
            Faqat belgilangan maydonlar tanlangan <strong>{validSelectedIds.length} ta</strong>{' '}
            {t('group').toLowerCase()} uchun bir vaqtda o&apos;zgartiriladi.
          </p>

          <label className="flex items-center gap-3 p-3 border rounded-lg cursor-pointer hover:bg-muted/40">
            <input
              type="checkbox"
              checked={bulkForm.applyStudentCount}
              onChange={(e) => setBulkForm({ ...bulkForm, applyStudentCount: e.target.checked })}
              className="rounded border-gray-300 text-brand-600 focus:ring-brand-500"
            />
            <span className="text-sm font-medium flex-1">{t('students')} soni</span>
            <input
              type="number"
              min={1}
              max={60}
              disabled={!bulkForm.applyStudentCount}
              value={bulkForm.studentCount}
              onChange={(e) => setBulkForm({ ...bulkForm, studentCount: Number(e.target.value) })}
              className="w-24 px-2.5 py-1.5 border rounded-md bg-background disabled:opacity-40 text-sm"
            />
          </label>

          <label className="flex items-center gap-3 p-3 border rounded-lg cursor-pointer hover:bg-muted/40">
            <input
              type="checkbox"
              checked={bulkForm.applyGrade}
              onChange={(e) => setBulkForm({ ...bulkForm, applyGrade: e.target.checked })}
              className="rounded border-gray-300 text-brand-600 focus:ring-brand-500"
            />
            <span className="text-sm font-medium flex-1">{t('grade')}</span>
            <select
              disabled={!bulkForm.applyGrade}
              value={bulkForm.grade}
              onChange={(e) => setBulkForm({ ...bulkForm, grade: Number(e.target.value) })}
              className="w-28 px-2.5 py-1.5 border rounded-md bg-background disabled:opacity-40 text-sm"
            >
              {gradeOptions.map((g) => (
                <option key={g} value={g}>
                  {g}-{gradeLabel}
                </option>
              ))}
            </select>
          </label>

          <label className="flex items-center gap-3 p-3 border rounded-lg cursor-pointer hover:bg-muted/40">
            <input
              type="checkbox"
              checked={bulkForm.applyShift}
              onChange={(e) => setBulkForm({ ...bulkForm, applyShift: e.target.checked })}
              className="rounded border-gray-300 text-brand-600 focus:ring-brand-500"
            />
            <span className="text-sm font-medium flex-1">{t('shift')}</span>
            <select
              disabled={!bulkForm.applyShift}
              value={bulkForm.shift}
              onChange={(e) => setBulkForm({ ...bulkForm, shift: Number(e.target.value) })}
              className="w-28 px-2.5 py-1.5 border rounded-md bg-background disabled:opacity-40 text-sm"
            >
              <option value={1}>1-smena</option>
              <option value={2}>2-smena</option>
            </select>
          </label>

          <div className="flex justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={() => setShowBulkModal(false)}
              className="px-4 py-2 border rounded-md hover:bg-muted transition-colors"
            >
              Bekor qilish
            </button>
            <button
              type="submit"
              disabled={!bulkForm.applyStudentCount && !bulkForm.applyGrade && !bulkForm.applyShift}
              className="px-4 py-2 bg-brand-600 text-white rounded-md hover:bg-brand-700 transition-colors disabled:opacity-50"
            >
              {validSelectedIds.length} ta guruhga qo&apos;llash
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        isOpen={!!deleteId}
        onCancel={() => setDeleteId(null)}
        onConfirm={() => {
          if (deleteId === 'ALL') {
            clearGroups();
            setSelectedIds([]);
          } else if (deleteId) {
            deleteGroup(deleteId);
            setSelectedIds((prev) => prev.filter((id) => id !== deleteId));
          }
          setDeleteId(null);
        }}
        message={
          deleteId === 'ALL'
            ? "Barcha ma'lumotlar va ularga tegishli darslar o'chiriladi. Tasdiqlaysizmi?"
            : `Bu ${t('group').toLowerCase()} va unga tegishli darslar o'chiriladi.`
        }
      />
    </div>
  );
}
