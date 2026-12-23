import { useState } from 'react';
import { Trash2, Plus } from 'lucide-react';
import { useDataStore } from '../../stores/useDataStore';
import { Modal } from '../../components/Modal';
import { ConfirmDialog } from '../../components/ConfirmDialog';

export function LessonsPage() {
  const { lessons, teachers, groups, subjects, addLesson, deleteLesson, clearLessons } = useDataStore();
  const [showModal, setShowModal] = useState(false);
  const [deleteId, setDeleteId] = useState<string | null>(null);

  const [form, setForm] = useState<{ subjectId: string; teacherIds: string[]; groupId: string; weeklyHours: number; teachingMode?: 'TeamTeaching' | 'SplitTeaching' }>({ subjectId: '', teacherIds: [], groupId: '', weeklyHours: 2, teachingMode: 'TeamTeaching' });

  const openAdd = () => {
    setForm({
      subjectId: subjects[0]?.id || '',
      teacherIds: teachers.length > 0 ? [teachers[0].id] : [],
      groupId: groups[0]?.id || '',
      weeklyHours: 2,
      teachingMode: 'TeamTeaching',
    });
    setShowModal(true);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.subjectId || form.teacherIds.length === 0 || !form.groupId) return;
    addLesson(form);
    setShowModal(false);
  };

  const getName = (list: { id: string; name: string }[], id: string) => list.find((x) => x.id === id)?.name || '—';
  
  const getTeacherNames = (ids: string[]) => {
    if (!ids || ids.length === 0) return '—';
    return ids.map(id => getName(teachers, id)).join(', ');
  };

  const noData = teachers.length === 0 || groups.length === 0 || subjects.length === 0;

  const toggleTeacher = (id: string) => {
    setForm(prev => {
      const current = prev.teacherIds;
      if (current.includes(id)) {
        return { ...prev, teacherIds: current.filter(tId => tId !== id) };
      } else {
        return { ...prev, teacherIds: [...current, id] };
      }
    });
  };

  return (
    <div className="h-full flex flex-col gap-4">
      <div className="flex items-center justify-between">
        <h2 className="text-2xl font-bold">Darslar (Yuklamalar)</h2>
        <div className="flex items-center gap-2">
          {lessons.length > 0 && (
            <button
              onClick={() => setDeleteId('ALL')}
              className="flex items-center gap-2 px-4 py-2 bg-red-50 text-red-600 rounded-md hover:bg-red-100 transition-colors dark:bg-red-900/20 dark:hover:bg-red-900/40"
            >
              <Trash2 className="w-4 h-4" /> Barchasini o'chirish
            </button>
          )}
          <button onClick={openAdd} disabled={noData} className="flex items-center gap-2 px-4 py-2 bg-brand-600 text-white rounded-md hover:bg-brand-700 transition-colors disabled:opacity-50 disabled:cursor-not-allowed">
            <Plus className="w-4 h-4" /> Qo'shish
          </button>
        </div>
      </div>

      {noData && (
        <div className="bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-800 rounded-lg p-4 text-amber-700 dark:text-amber-300 text-sm">
          ⚠️ Dars qo'shish uchun avval <strong>o'qituvchi</strong>, <strong>guruh</strong> va <strong>fan</strong> kiritilishi kerak.
        </div>
      )}

      {lessons.length === 0 ? (
        <div className="flex-1 bg-card border rounded-lg p-8 flex items-center justify-center text-muted-foreground">
          Darslar ro'yxati bo'sh. {noData ? "Avval o'qituvchi, guruh va fan kiriting." : '"Qo\'shish" tugmasini bosing.'}
        </div>
      ) : (
        <div className="flex-1 bg-card border rounded-lg overflow-auto">
          <table className="w-full">
            <thead className="bg-muted/50 sticky top-0">
              <tr>
                <th className="text-left px-4 py-3 text-sm font-medium text-muted-foreground">№</th>
                <th className="text-left px-4 py-3 text-sm font-medium text-muted-foreground">Fan</th>
                <th className="text-left px-4 py-3 text-sm font-medium text-muted-foreground">O'qituvchi(lar)</th>
                <th className="text-left px-4 py-3 text-sm font-medium text-muted-foreground">Guruh</th>
                <th className="text-left px-4 py-3 text-sm font-medium text-muted-foreground">Haftalik soat</th>
                <th className="text-right px-4 py-3 text-sm font-medium text-muted-foreground">Amallar</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {lessons.map((l, i) => (
                <tr key={l.id} className="hover:bg-muted/30 transition-colors">
                  <td className="px-4 py-3 text-sm">{i + 1}</td>
                  <td className="px-4 py-3 font-medium">{getName(subjects, l.subjectId)}</td>
                  <td className="px-4 py-3 text-sm max-w-[200px] truncate" title={getTeacherNames(l.teacherIds)}>
                    {getTeacherNames(l.teacherIds)}
                    {l.teachingMode === 'SplitTeaching' && (
                      <span className="ml-2 inline-flex items-center px-2 py-0.5 rounded text-[10px] font-bold bg-brand-100 text-brand-800 dark:bg-brand-900/30 dark:text-brand-300">
                        BO'LINGAN
                      </span>
                    )}
                  </td>
                  <td className="px-4 py-3 text-sm">{getName(groups, l.groupId)}</td>
                  <td className="px-4 py-3 text-sm">{l.weeklyHours}</td>
                  <td className="px-4 py-3 text-right">
                    <button onClick={() => setDeleteId(l.id)} className="p-1.5 text-muted-foreground hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-900/30 rounded-md transition-colors"><Trash2 className="w-4 h-4" /></button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <Modal isOpen={showModal} onClose={() => setShowModal(false)} title="Yangi dars">
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-sm font-medium mb-1">Fan *</label>
            <select value={form.subjectId} onChange={(e) => setForm({ ...form, subjectId: e.target.value })} className="w-full px-3 py-2 border rounded-md bg-background focus:outline-none focus:ring-2 focus:ring-brand-500">
              {subjects.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
          </div>
          <div>
            <label className="block text-sm font-medium mb-1">O'qituvchi(lar) *</label>
            <div className="max-h-32 overflow-y-auto border rounded-md p-2 bg-background space-y-1">
              {teachers.map((t) => (
                <label key={t.id} className="flex items-center gap-2 text-sm cursor-pointer hover:bg-muted/50 p-1 rounded">
                  <input 
                    type="checkbox" 
                    checked={form.teacherIds.includes(t.id)} 
                    onChange={() => toggleTeacher(t.id)}
                    className="rounded border-gray-300 text-brand-600 focus:ring-brand-500"
                  />
                  {t.name}
                </label>
              ))}
            </div>
            {form.teacherIds.length === 0 && (
              <span className="text-xs text-red-500 mt-1">Kamida 1 ta o'qituvchi tanlanishi kerak</span>
            )}
            {form.teacherIds.length > 1 && (
              <label className="flex items-center gap-2 mt-2 text-sm text-brand-700 bg-brand-50 p-2 rounded-md">
                <input
                  type="checkbox"
                  checked={form.teachingMode === 'SplitTeaching'}
                  onChange={(e) => setForm({ ...form, teachingMode: e.target.checked ? 'SplitTeaching' : 'TeamTeaching' })}
                  className="rounded border-gray-300 text-brand-600 focus:ring-brand-500"
                />
                Guruhni ikkiga bo'lib o'tish (Har bir o'qituvchiga alohida xona)
              </label>
            )}
          </div>
          <div>
            <label className="block text-sm font-medium mb-1">Guruh *</label>
            <select value={form.groupId} onChange={(e) => setForm({ ...form, groupId: e.target.value })} className="w-full px-3 py-2 border rounded-md bg-background focus:outline-none focus:ring-2 focus:ring-brand-500">
              {groups.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
            </select>
          </div>
          <div>
            <label className="block text-sm font-medium mb-1">Haftalik soat</label>
            <input type="number" value={form.weeklyHours} onChange={(e) => setForm({ ...form, weeklyHours: Number(e.target.value) })} className="w-full px-3 py-2 border rounded-md bg-background focus:outline-none focus:ring-2 focus:ring-brand-500" min={1} max={10} />
          </div>
          <div className="flex justify-end gap-3 pt-2">
            <button type="button" onClick={() => setShowModal(false)} className="px-4 py-2 border rounded-md hover:bg-muted transition-colors">Bekor qilish</button>
            <button type="submit" className="px-4 py-2 bg-brand-600 text-white rounded-md hover:bg-brand-700 transition-colors">Qo'shish</button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog 
        isOpen={!!deleteId} 
        onCancel={() => setDeleteId(null)} 
        onConfirm={() => { 
          if (deleteId === 'ALL') { clearLessons(); }
          else if (deleteId) { deleteLesson(deleteId); } 
          setDeleteId(null); 
        }} 
        message={deleteId === 'ALL' ? "Barcha darslarni o'chirishni tasdiqlaysizmi?" : "Bu dars o'chiriladi."} 
      />
    </div>
  );
}
