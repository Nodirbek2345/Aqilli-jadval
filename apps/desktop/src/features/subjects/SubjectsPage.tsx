import { useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { Pencil, Trash2, Plus } from 'lucide-react';
import { useDataStore, Subject } from '../../stores/useDataStore';
import { Modal } from '../../components/Modal';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { useTerminology } from '../../hooks/useTerminology';

export function SubjectsPage() {
  const { subjects, addSubject, updateSubject, deleteSubject, clearSubjects } = useDataStore(
    useShallow((s) => ({
      subjects: s.subjects,
      addSubject: s.addSubject,
      updateSubject: s.updateSubject,
      deleteSubject: s.deleteSubject,
      clearSubjects: s.clearSubjects,
    }))
  );
  const { t } = useTerminology();
  const [showModal, setShowModal] = useState(false);
  const [editItem, setEditItem] = useState<Subject | null>(null);
  const [deleteId, setDeleteId] = useState<string | null>(null);

  const [form, setForm] = useState({ name: '', shortName: '', weeklyHours: 2, type: 'academic' as Subject['type'], color: '' });

  const openAdd = () => {
    setEditItem(null);
    setForm({ name: '', shortName: '', weeklyHours: 2, type: 'academic', color: '' });
    setShowModal(true);
  };

  const openEdit = (s: Subject) => {
    setEditItem(s);
    setForm({ name: s.name, shortName: s.shortName, weeklyHours: s.weeklyHours, type: s.type, color: s.color });
    setShowModal(true);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.name.trim()) return;
    if (editItem) {
      updateSubject(editItem.id, form);
    } else {
      addSubject(form);
    }
    setShowModal(false);
  };

  const typeLabel = (t: string) => {
    switch (t) {
      case 'academic': return 'Asosiy';
      case 'elective': return 'Tanlov';
      case 'lab': return 'Laboratoriya';
      default: return t;
    }
  };

  return (
    <div className="h-full flex flex-col gap-4">
      <div className="flex items-center justify-between">
        <h2 className="text-2xl font-bold">{t('subjects')}</h2>
        <div className="flex items-center gap-2">
          {subjects.length > 0 && (
            <button onClick={() => setDeleteId('ALL')} className="flex items-center gap-2 px-4 py-2 bg-red-50 text-red-600 dark:text-rose-300 rounded-md hover:bg-red-100 transition-colors dark:bg-red-900/25 dark:hover:bg-red-900/40">
              <Trash2 className="w-4 h-4" /> Barchasini o'chirish
            </button>
          )}
          <button onClick={openAdd} className="flex items-center gap-2 px-4 py-2 bg-brand-600 text-white rounded-md hover:bg-brand-700 transition-colors">
            <Plus className="w-4 h-4" /> Qo'shish
          </button>
        </div>
      </div>

      {subjects.length === 0 ? (
        <div className="flex-1 bg-card border rounded-lg p-8 flex items-center justify-center text-muted-foreground">
          {t('subjects')} ro'yxati bo'sh. "Qo'shish" tugmasini bosing.
        </div>
      ) : (
        <div className="flex-1 bg-card border rounded-lg overflow-auto">
          <table className="w-full">
            <thead className="bg-muted/50 sticky top-0">
              <tr>
                <th className="text-left px-4 py-3 text-sm font-medium text-muted-foreground">№</th>
                <th className="text-left px-4 py-3 text-sm font-medium text-muted-foreground">Rang</th>
                <th className="text-left px-4 py-3 text-sm font-medium text-muted-foreground">{t('subject')} nomi</th>
                <th className="text-left px-4 py-3 text-sm font-medium text-muted-foreground">Qisqa nom</th>
                <th className="text-left px-4 py-3 text-sm font-medium text-muted-foreground">Haftalik para</th>
                <th className="text-left px-4 py-3 text-sm font-medium text-muted-foreground">Turi</th>
                <th className="text-right px-4 py-3 text-sm font-medium text-muted-foreground">Amallar</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {subjects.map((s, i) => (
                <tr key={s.id} className="hover:bg-muted/30 transition-colors">
                  <td className="px-4 py-3 text-sm">{i + 1}</td>
                  <td className="px-4 py-3"><div className="w-4 h-4 rounded-full" style={{ backgroundColor: s.color }} /></td>
                  <td className="px-4 py-3 font-medium">{s.name}</td>
                  <td className="px-4 py-3 text-sm text-muted-foreground">{s.shortName || '—'}</td>
                  <td className="px-4 py-3 text-sm">{s.weeklyHours}</td>
                  <td className="px-4 py-3 text-sm"><span className="px-2 py-0.5 bg-muted rounded-full text-xs">{typeLabel(s.type)}</span></td>
                  <td className="px-4 py-3 text-right">
                    <div className="flex items-center justify-end gap-1">
                      <button onClick={() => openEdit(s)} className="p-1.5 text-muted-foreground hover:text-brand-600 hover:bg-brand-50 dark:hover:bg-brand-900/30 rounded-md transition-colors"><Pencil className="w-4 h-4" /></button>
                      <button onClick={() => setDeleteId(s.id)} className="p-1.5 text-muted-foreground hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-900/30 rounded-md transition-colors"><Trash2 className="w-4 h-4" /></button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <Modal isOpen={showModal} onClose={() => setShowModal(false)} title={editItem ? `${t('subject')}ni tahrirlash` : `Yangi ${t('subject').toLowerCase()}`}>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-sm font-medium mb-1">{t('subject')} nomi *</label>
            <input type="text" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className="w-full px-3 py-2 border rounded-md bg-background focus:outline-none focus:ring-2 focus:ring-brand-500" placeholder={`Masalan: ${t('subject') === 'Modul / Fan' ? 'Dasturlash' : 'Matematika'}`} autoFocus />
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium mb-1">Qisqa nomi</label>
              <input type="text" value={form.shortName} onChange={(e) => setForm({ ...form, shortName: e.target.value })} className="w-full px-3 py-2 border rounded-md bg-background focus:outline-none focus:ring-2 focus:ring-brand-500" placeholder="Masalan: Mat" />
            </div>
            <div>
              <label className="block text-sm font-medium mb-1">Haftalik para</label>
              <input type="number" value={form.weeklyHours} onChange={(e) => setForm({ ...form, weeklyHours: Number(e.target.value) })} className="w-full px-3 py-2 border rounded-md bg-background focus:outline-none focus:ring-2 focus:ring-brand-500" min={1} max={10} />
            </div>
          </div>
          <div>
            <label className="block text-sm font-medium mb-1">Turi</label>
            <select value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value as Subject['type'] })} className="w-full px-3 py-2 border rounded-md bg-background focus:outline-none focus:ring-2 focus:ring-brand-500">
              <option value="academic">Asosiy</option>
              <option value="elective">Tanlov</option>
              <option value="lab">Laboratoriya</option>
            </select>
          </div>
          <div className="flex justify-end gap-3 pt-2">
            <button type="button" onClick={() => setShowModal(false)} className="px-4 py-2 border rounded-md hover:bg-muted transition-colors">Bekor qilish</button>
            <button type="submit" className="px-4 py-2 bg-brand-600 text-white rounded-md hover:bg-brand-700 transition-colors">{editItem ? 'Saqlash' : "Qo'shish"}</button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog 
        isOpen={!!deleteId} 
        onCancel={() => setDeleteId(null)} 
        onConfirm={() => { 
          if (deleteId === 'ALL') { clearSubjects(); } 
          else if (deleteId) { deleteSubject(deleteId); } 
          setDeleteId(null); 
        }} 
        message={deleteId === 'ALL' ? "Barcha ma'lumotlar va ularga tegishli darslar o'chiriladi. Tasdiqlaysizmi?" : `Bu ${t('subject').toLowerCase()} va unga tegishli darslar o'chiriladi.`} 
      />
    </div>
  );
}
