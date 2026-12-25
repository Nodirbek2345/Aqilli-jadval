import { useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { Pencil, Trash2, Plus, Search } from 'lucide-react';
import { useDataStore, Teacher } from '../../stores/useDataStore';
import { Modal } from '../../components/Modal';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { useTerminology } from '../../hooks/useTerminology';

export function TeachersPage() {
  const { teachers, addTeacher, updateTeacher, deleteTeacher, clearTeachers } = useDataStore(
    useShallow((s) => ({
      teachers: s.teachers,
      addTeacher: s.addTeacher,
      updateTeacher: s.updateTeacher,
      deleteTeacher: s.deleteTeacher,
      clearTeachers: s.clearTeachers,
    }))
  );
  const { t } = useTerminology();
  const [showModal, setShowModal] = useState(false);
  const [editItem, setEditItem] = useState<Teacher | null>(null);
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const [search, setSearch] = useState('');

  const [form, setForm] = useState({ name: '', phone: '', email: '', maxHoursPerWeek: 18 });

  const filtered = teachers.filter((t) =>
    t.name.toLowerCase().includes(search.toLowerCase())
  );

  const openAdd = () => {
    setEditItem(null);
    setForm({ name: '', phone: '', email: '', maxHoursPerWeek: 18 });
    setShowModal(true);
  };

  const openEdit = (t: Teacher) => {
    setEditItem(t);
    setForm({ name: t.name, phone: t.phone, email: t.email, maxHoursPerWeek: t.maxHoursPerWeek });
    setShowModal(true);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.name.trim()) return;
    if (editItem) {
      updateTeacher(editItem.id, form);
    } else {
      addTeacher({ ...form, subjects: [] });
    }
    setShowModal(false);
  };

  return (
    <div className="h-full flex flex-col gap-4">
      <div className="flex items-center justify-between">
        <h2 className="text-2xl font-bold">{t('teachers')}</h2>
        <div className="flex items-center gap-2">
          {teachers.length > 0 && (
            <button
              onClick={() => setDeleteId('ALL')}
              className="flex items-center gap-2 px-4 py-2 bg-red-50 text-red-600 dark:text-rose-300 rounded-md hover:bg-red-100 transition-colors dark:bg-red-900/25 dark:hover:bg-red-900/40"
            >
              <Trash2 className="w-4 h-4" />
              Barchasini o'chirish
            </button>
          )}
          <button
            onClick={openAdd}
            className="flex items-center gap-2 px-4 py-2 bg-brand-600 text-white rounded-md hover:bg-brand-700 transition-colors"
          >
            <Plus className="w-4 h-4" />
            Qo'shish
          </button>
        </div>
      </div>

      <div className="flex-1 bg-card border rounded-lg overflow-hidden flex flex-col">
        <div className="p-4 border-b">
          <div className="relative max-w-sm">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
            <input
              type="text"
              placeholder="Qidirish..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="pl-9 pr-3 py-2 border rounded-md w-full bg-background focus:outline-none focus:ring-2 focus:ring-brand-500"
            />
          </div>
        </div>

        {filtered.length === 0 ? (
          <div className="flex-1 flex items-center justify-center p-8 text-muted-foreground">
            {teachers.length === 0
              ? `${t('teachers')} ro'yxati bo'sh. "Qo'shish" tugmasini bosing.`
              : "Qidiruv natijasi topilmadi"}
          </div>
        ) : (
          <div className="overflow-auto flex-1">
            <table className="w-full">
              <thead className="bg-muted/50 sticky top-0">
                <tr>
                  <th className="text-left px-4 py-3 text-sm font-medium text-muted-foreground">№</th>
                  <th className="text-left px-4 py-3 text-sm font-medium text-muted-foreground">Ism-familiya</th>
                  <th className="text-left px-4 py-3 text-sm font-medium text-muted-foreground">Telefon</th>
                  <th className="text-left px-4 py-3 text-sm font-medium text-muted-foreground">Email</th>
                  <th className="text-left px-4 py-3 text-sm font-medium text-muted-foreground">Haftalik para</th>
                  <th className="text-right px-4 py-3 text-sm font-medium text-muted-foreground">Amallar</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {filtered.map((t, i) => (
                  <tr key={t.id} className="hover:bg-muted/30 transition-colors">
                    <td className="px-4 py-3 text-sm">{i + 1}</td>
                    <td className="px-4 py-3 font-medium">{t.name}</td>
                    <td className="px-4 py-3 text-sm text-muted-foreground">{t.phone || '—'}</td>
                    <td className="px-4 py-3 text-sm text-muted-foreground">{t.email || '—'}</td>
                    <td className="px-4 py-3 text-sm">{t.maxHoursPerWeek}</td>
                    <td className="px-4 py-3 text-right">
                      <div className="flex items-center justify-end gap-1">
                        <button onClick={() => openEdit(t)} className="p-1.5 text-muted-foreground hover:text-brand-600 hover:bg-brand-50 dark:hover:bg-brand-900/30 rounded-md transition-colors">
                          <Pencil className="w-4 h-4" />
                        </button>
                        <button onClick={() => setDeleteId(t.id)} className="p-1.5 text-muted-foreground hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-900/30 rounded-md transition-colors">
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <Modal isOpen={showModal} onClose={() => setShowModal(false)} title={editItem ? `${t('teacher')}ni tahrirlash` : `Yangi ${t('teacher').toLowerCase()}`}>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-sm font-medium mb-1">Ism-familiya *</label>
            <input type="text" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className="w-full px-3 py-2 border rounded-md bg-background focus:outline-none focus:ring-2 focus:ring-brand-500" placeholder="Masalan: Karimov Jasur" autoFocus />
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium mb-1">Telefon</label>
              <input type="text" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} className="w-full px-3 py-2 border rounded-md bg-background focus:outline-none focus:ring-2 focus:ring-brand-500" placeholder="+998 90 123 45 67" />
            </div>
            <div>
              <label className="block text-sm font-medium mb-1">Email</label>
              <input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} className="w-full px-3 py-2 border rounded-md bg-background focus:outline-none focus:ring-2 focus:ring-brand-500" placeholder="email@mail.com" />
            </div>
          </div>
          <div>
            <label className="block text-sm font-medium mb-1">Haftalik maksimal para</label>
            <input type="number" value={form.maxHoursPerWeek} onChange={(e) => setForm({ ...form, maxHoursPerWeek: Number(e.target.value) })} className="w-full px-3 py-2 border rounded-md bg-background focus:outline-none focus:ring-2 focus:ring-brand-500" min={1} max={40} />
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
          if (deleteId === 'ALL') { clearTeachers(); }
          else if (deleteId) { deleteTeacher(deleteId); } 
          setDeleteId(null); 
        }}
        message={deleteId === 'ALL' ? "Barcha ma'lumotlar va ularga tegishli darslar o'chiriladi. Tasdiqlaysizmi?" : `Bu ${t('teacher').toLowerCase()} va unga tegishli darslar o'chiriladi.`}
      />
    </div>
  );
}
