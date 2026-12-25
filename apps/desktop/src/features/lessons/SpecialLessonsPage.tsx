import { useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { Plus, Trash2, Edit2, Calendar } from 'lucide-react';
import { useDataStore, SpecialLesson } from '../../stores/useDataStore';
import { Modal } from '../../components/Modal';
import { ConfirmDialog } from '../../components/ConfirmDialog';

export function SpecialLessonsPage() {
  const { specialLessons, teachers, rooms, groups, addSpecialLesson, updateSpecialLesson, deleteSpecialLesson } = useDataStore(
    useShallow((s) => ({
      specialLessons: s.specialLessons,
      teachers: s.teachers,
      rooms: s.rooms,
      groups: s.groups,
      addSpecialLesson: s.addSpecialLesson,
      updateSpecialLesson: s.updateSpecialLesson,
      deleteSpecialLesson: s.deleteSpecialLesson,
    }))
  );
  const [showModal, setShowModal] = useState(false);
  const [editItem, setEditItem] = useState<SpecialLesson | null>(null);
  const [deleteId, setDeleteId] = useState<string | null>(null);

  const [form, setForm] = useState<{
    name: string;
    teacherIds: string[];
    groupId: string;
    roomId: string;
    durationHours: number;
    frequency: SpecialLesson['frequency'];
  }>({
    name: '',
    teacherIds: [],
    groupId: '',
    roomId: '',
    durationHours: 2,
    frequency: 'once'
  });

  const openAdd = () => {
    setForm({ name: '', teacherIds: [], groupId: '', roomId: '', durationHours: 2, frequency: 'once' });
    setEditItem(null);
    setShowModal(true);
  };

  const openEdit = (lesson: SpecialLesson) => {
    setForm({
      name: lesson.name,
      teacherIds: lesson.teacherIds || [],
      groupId: lesson.groupId || '',
      roomId: lesson.roomId || '',
      durationHours: lesson.durationHours,
      frequency: lesson.frequency
    });
    setEditItem(lesson);
    setShowModal(true);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.name.trim() || form.teacherIds.length === 0) return;

    if (editItem) {
      updateSpecialLesson(editItem.id, form);
    } else {
      addSpecialLesson(form);
    }
    setShowModal(false);
  };

  const getName = (list: { id: string; name: string }[], id?: string) => list.find((x) => x.id === id)?.name || '—';
  const getTeacherNames = (ids?: string[]) => {
    if (!ids || ids.length === 0) return '—';
    return ids.map(id => getName(teachers, id)).join(', ');
  };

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
        <h2 className="text-2xl font-bold flex items-center gap-2">
          <Calendar className="w-6 h-6 text-brand-600" /> Maxsus Darslar va Tadbirlar
        </h2>
        <button onClick={openAdd} className="flex items-center gap-2 px-4 py-2 bg-brand-600 text-white rounded-md hover:bg-brand-700 transition-colors">
          <Plus className="w-4 h-4" /> Tadbir qo'shish
        </button>
      </div>

      {specialLessons.length === 0 ? (
        <div className="flex-1 bg-card border rounded-lg p-8 flex items-center justify-center text-muted-foreground">
          Ro'yxat bo'sh. "Tadbir qo'shish" tugmasini bosing.
        </div>
      ) : (
        <div className="flex-1 overflow-auto bg-card border rounded-lg">
          <table className="w-full text-sm text-left">
            <thead className="text-xs text-muted-foreground bg-muted/50 uppercase border-b">
              <tr>
                <th className="px-4 py-3">Tadbir nomi</th>
                <th className="px-4 py-3">Mas'ul O'qituvchi(lar)</th>
                <th className="px-4 py-3">Guruh</th>
                <th className="px-4 py-3">Xona</th>
                <th className="px-4 py-3">Davomiyligi</th>
                <th className="px-4 py-3">Takrorlanishi</th>
                <th className="px-4 py-3 text-right">Amallar</th>
              </tr>
            </thead>
            <tbody>
              {specialLessons.map((l) => (
                <tr key={l.id} className="border-b last:border-0 hover:bg-muted/30">
                  <td className="px-4 py-3 font-medium">{l.name}</td>
                  <td className="px-4 py-3 max-w-[200px] truncate" title={getTeacherNames(l.teacherIds)}>{getTeacherNames(l.teacherIds)}</td>
                  <td className="px-4 py-3">{l.groupId ? getName(groups, l.groupId) : <span className="text-muted-foreground italic">Barcha guruhlar</span>}</td>
                  <td className="px-4 py-3">{getName(rooms, l.roomId)}</td>
                  <td className="px-4 py-3">{l.durationHours} para</td>
                  <td className="px-4 py-3">
                    <span className="px-2 py-1 bg-slate-100 dark:bg-slate-800 rounded-md text-xs">
                      {l.frequency === 'once' ? 'Bir marta' : l.frequency === 'weekly' ? 'Har hafta' : 'Har oy'}
                    </span>
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex items-center justify-end gap-2">
                      <button onClick={() => openEdit(l)} className="p-1.5 text-muted-foreground hover:text-brand-600 rounded-md transition-colors"><Edit2 className="w-4 h-4" /></button>
                      <button onClick={() => setDeleteId(l.id)} className="p-1.5 text-muted-foreground hover:text-red-600 rounded-md transition-colors"><Trash2 className="w-4 h-4" /></button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <Modal isOpen={showModal} onClose={() => setShowModal(false)} title={editItem ? "Tadbirni tahrirlash" : "Yangi tadbir"}>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-sm font-medium mb-1">Tadbir nomi *</label>
            <input type="text" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className="w-full px-3 py-2 border rounded-md bg-background focus:outline-none focus:ring-2 focus:ring-brand-500" placeholder="Masalan: Olimpiada" autoFocus />
          </div>
          <div>
            <label className="block text-sm font-medium mb-1">Mas'ul o'qituvchi(lar) *</label>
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
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium mb-1">Guruh (Majburiy emas)</label>
              <select value={form.groupId} onChange={(e) => setForm({ ...form, groupId: e.target.value })} className="w-full px-3 py-2 border rounded-md bg-background focus:outline-none focus:ring-2 focus:ring-brand-500">
                <option value="">Barchasi</option>
                {groups.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-sm font-medium mb-1">Xona (Majburiy emas)</label>
              <select value={form.roomId} onChange={(e) => setForm({ ...form, roomId: e.target.value })} className="w-full px-3 py-2 border rounded-md bg-background focus:outline-none focus:ring-2 focus:ring-brand-500">
                <option value="">Tanlang...</option>
                {rooms.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
              </select>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium mb-1">Davomiyligi (para)</label>
              <input type="number" value={form.durationHours} onChange={(e) => setForm({ ...form, durationHours: Number(e.target.value) })} className="w-full px-3 py-2 border rounded-md bg-background focus:outline-none focus:ring-2 focus:ring-brand-500" min={1} max={10} />
            </div>
            <div>
              <label className="block text-sm font-medium mb-1">Takrorlanishi</label>
              <select value={form.frequency} onChange={(e) => setForm({ ...form, frequency: e.target.value as SpecialLesson['frequency'] })} className="w-full px-3 py-2 border rounded-md bg-background focus:outline-none focus:ring-2 focus:ring-brand-500">
                <option value="once">Bir marta</option>
                <option value="weekly">Har hafta</option>
                <option value="monthly">Har oy</option>
              </select>
            </div>
          </div>
          <div className="flex justify-end gap-3 pt-2">
            <button type="button" onClick={() => setShowModal(false)} className="px-4 py-2 border rounded-md hover:bg-muted transition-colors">Bekor qilish</button>
            <button type="submit" className="px-4 py-2 bg-brand-600 text-white rounded-md hover:bg-brand-700 transition-colors">{editItem ? 'Saqlash' : "Qo'shish"}</button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog isOpen={!!deleteId} onCancel={() => setDeleteId(null)} onConfirm={() => { if (deleteId) deleteSpecialLesson(deleteId); setDeleteId(null); }} />
    </div>
  );
}
