import { useState } from 'react';
import { Pencil, Trash2, Plus } from 'lucide-react';
import { useDataStore, Group } from '../../stores/useDataStore';
import { Modal } from '../../components/Modal';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { useTerminology } from '../../hooks/useTerminology';

export function GroupsPage() {
  const { groups, addGroup, updateGroup, deleteGroup, clearGroups } = useDataStore();
  const { t, institutionType } = useTerminology();
  const [showModal, setShowModal] = useState(false);
  const [editItem, setEditItem] = useState<Group | null>(null);
  const [deleteId, setDeleteId] = useState<string | null>(null);

  const [form, setForm] = useState({ name: '', studentCount: 30, shift: 1, grade: 1 });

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

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.name.trim()) return;
    if (editItem) {
      updateGroup(editItem.id, form);
    } else {
      addGroup(form);
    }
    setShowModal(false);
  };

  return (
    <div className="h-full flex flex-col gap-4">
      <div className="flex items-center justify-between">
        <h2 className="text-2xl font-bold">{t('groups')}</h2>
        <div className="flex items-center gap-2">
          {groups.length > 0 && (
            <button onClick={() => setDeleteId('ALL')} className="flex items-center gap-2 px-4 py-2 bg-red-50 text-red-600 rounded-md hover:bg-red-100 transition-colors dark:bg-red-900/20 dark:hover:bg-red-900/40">
              <Trash2 className="w-4 h-4" /> Barchasini o'chirish
            </button>
          )}
          <button onClick={openAdd} className="flex items-center gap-2 px-4 py-2 bg-brand-600 text-white rounded-md hover:bg-brand-700 transition-colors">
            <Plus className="w-4 h-4" /> Qo'shish
          </button>
        </div>
      </div>

      {groups.length === 0 ? (
        <div className="flex-1 bg-card border rounded-lg p-8 flex items-center justify-center text-muted-foreground">
          {t('groups')} ro'yxati bo'sh. "Qo'shish" tugmasini bosing.
        </div>
      ) : (
        <div className="flex-1 bg-card border rounded-lg overflow-auto">
          <table className="w-full">
            <thead className="bg-muted/50 sticky top-0">
              <tr>
                <th className="text-left px-4 py-3 text-sm font-medium text-muted-foreground">№</th>
                <th className="text-left px-4 py-3 text-sm font-medium text-muted-foreground">{t('group')} nomi</th>
                <th className="text-left px-4 py-3 text-sm font-medium text-muted-foreground">{t('students')}</th>
                <th className="text-left px-4 py-3 text-sm font-medium text-muted-foreground">{t('grade')}</th>
                <th className="text-left px-4 py-3 text-sm font-medium text-muted-foreground">{t('shift')}</th>
                <th className="text-right px-4 py-3 text-sm font-medium text-muted-foreground">Amallar</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {groups.map((g, i) => (
                <tr key={g.id} className="hover:bg-muted/30 transition-colors">
                  <td className="px-4 py-3 text-sm">{i + 1}</td>
                  <td className="px-4 py-3 font-medium">{g.name}</td>
                  <td className="px-4 py-3 text-sm">{g.studentCount}</td>
                  <td className="px-4 py-3 text-sm">{g.grade}-{institutionType === 'school' ? 'sinf' : 'kurs'}</td>
                  <td className="px-4 py-3 text-sm">{g.shift}-smena</td>
                  <td className="px-4 py-3 text-right">
                    <div className="flex items-center justify-end gap-1">
                      <button onClick={() => openEdit(g)} className="p-1.5 text-muted-foreground hover:text-brand-600 hover:bg-brand-50 dark:hover:bg-brand-900/30 rounded-md transition-colors"><Pencil className="w-4 h-4" /></button>
                      <button onClick={() => setDeleteId(g.id)} className="p-1.5 text-muted-foreground hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-900/30 rounded-md transition-colors"><Trash2 className="w-4 h-4" /></button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <Modal isOpen={showModal} onClose={() => setShowModal(false)} title={editItem ? `${t('group')}ni tahrirlash` : `Yangi ${t('group').toLowerCase()}`}>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-sm font-medium mb-1">{t('group')} nomi *</label>
            <input type="text" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className="w-full px-3 py-2 border rounded-md bg-background focus:outline-none focus:ring-2 focus:ring-brand-500" placeholder="Masalan: 5-A" autoFocus />
          </div>
          <div className="grid grid-cols-3 gap-4">
            <div>
              <label className="block text-sm font-medium mb-1">{t('students')} soni</label>
              <input type="number" value={form.studentCount} onChange={(e) => setForm({ ...form, studentCount: Number(e.target.value) })} className="w-full px-3 py-2 border rounded-md bg-background focus:outline-none focus:ring-2 focus:ring-brand-500" min={1} max={50} />
            </div>
            <div>
              <label className="block text-sm font-medium mb-1">{t('grade')}</label>
              <select value={form.grade} onChange={(e) => setForm({ ...form, grade: Number(e.target.value) })} className="w-full px-3 py-2 border rounded-md bg-background focus:outline-none focus:ring-2 focus:ring-brand-500">
                {(institutionType === 'school' ? [1,2,3,4,5,6,7,8,9,10,11] : [1,2]).map((g) => (
                  <option key={g} value={g}>{g}-{institutionType === 'school' ? 'sinf' : 'kurs'}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-sm font-medium mb-1">{t('shift')}</label>
              <select value={form.shift} onChange={(e) => setForm({ ...form, shift: Number(e.target.value) })} className="w-full px-3 py-2 border rounded-md bg-background focus:outline-none focus:ring-2 focus:ring-brand-500">
                <option value={1}>1-smena</option>
                <option value={2}>2-smena</option>
              </select>
            </div>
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
          if (deleteId === 'ALL') { clearGroups(); } 
          else if (deleteId) { deleteGroup(deleteId); } 
          setDeleteId(null); 
        }} 
        message={deleteId === 'ALL' ? "Barcha ma'lumotlar va ularga tegishli darslar o'chiriladi. Tasdiqlaysizmi?" : `Bu ${t('group').toLowerCase()} va unga tegishli darslar o'chiriladi.`} 
      />
    </div>
  );
}
