import { useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { Pencil, Trash2, Plus } from 'lucide-react';
import { useDataStore, Room } from '../../stores/useDataStore';
import { Modal } from '../../components/Modal';
import { ConfirmDialog } from '../../components/ConfirmDialog';

export function RoomsPage() {
  const { rooms, addRoom, updateRoom, deleteRoom, clearRooms } = useDataStore(
    useShallow((s) => ({
      rooms: s.rooms,
      addRoom: s.addRoom,
      updateRoom: s.updateRoom,
      deleteRoom: s.deleteRoom,
      clearRooms: s.clearRooms,
    }))
  );
  const [showModal, setShowModal] = useState(false);
  const [editItem, setEditItem] = useState<Room | null>(null);
  const [deleteId, setDeleteId] = useState<string | null>(null);

  const [form, setForm] = useState({ name: '', capacity: 30, type: 'classroom' as Room['type'], building: '' });

  const openAdd = () => { setEditItem(null); setForm({ name: '', capacity: 30, type: 'classroom', building: '' }); setShowModal(true); };
  const openEdit = (r: Room) => { setEditItem(r); setForm({ name: r.name, capacity: r.capacity, type: r.type, building: r.building }); setShowModal(true); };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.name.trim()) return;
    if (editItem) updateRoom(editItem.id, form); else addRoom(form);
    setShowModal(false);
  };

  const typeLabel = (t: string) => ({ classroom: 'Sinf xona', lab: 'Laboratoriya', gym: 'Sport zal', computer: 'Kompyuter xona', other: 'Boshqa' }[t] || t);

  return (
    <div className="h-full flex flex-col gap-4">
      <div className="flex items-center justify-between">
        <h2 className="text-2xl font-bold">Xonalar</h2>
        <div className="flex items-center gap-2">
          {rooms.length > 0 && (
            <button onClick={() => setDeleteId('ALL')} className="flex items-center gap-2 px-4 py-2 bg-red-50 text-red-600 dark:text-rose-300 rounded-md hover:bg-red-100 transition-colors dark:bg-red-900/25 dark:hover:bg-red-900/40">
              <Trash2 className="w-4 h-4" /> Barchasini o'chirish
            </button>
          )}
          <button onClick={openAdd} className="flex items-center gap-2 px-4 py-2 bg-brand-600 text-white rounded-md hover:bg-brand-700 transition-colors"><Plus className="w-4 h-4" /> Qo'shish</button>
        </div>
      </div>

      {rooms.length === 0 ? (
        <div className="flex-1 bg-card border rounded-lg p-8 flex items-center justify-center text-muted-foreground">Xonalar ro'yxati bo'sh. "Qo'shish" tugmasini bosing.</div>
      ) : (
        <div className="flex-1 bg-card border rounded-lg overflow-auto">
          <table className="w-full">
            <thead className="bg-muted/50 sticky top-0">
              <tr>
                <th className="text-left px-4 py-3 text-sm font-medium text-muted-foreground">№</th>
                <th className="text-left px-4 py-3 text-sm font-medium text-muted-foreground">Xona nomi</th>
                <th className="text-left px-4 py-3 text-sm font-medium text-muted-foreground">Sig'imi</th>
                <th className="text-left px-4 py-3 text-sm font-medium text-muted-foreground">Turi</th>
                <th className="text-left px-4 py-3 text-sm font-medium text-muted-foreground">Bino</th>
                <th className="text-right px-4 py-3 text-sm font-medium text-muted-foreground">Amallar</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {rooms.map((r, i) => (
                <tr key={r.id} className="hover:bg-muted/30 transition-colors">
                  <td className="px-4 py-3 text-sm">{i + 1}</td>
                  <td className="px-4 py-3 font-medium">{r.name}</td>
                  <td className="px-4 py-3 text-sm">{r.capacity} o'rin</td>
                  <td className="px-4 py-3 text-sm"><span className="px-2 py-0.5 bg-muted rounded-full text-xs">{typeLabel(r.type)}</span></td>
                  <td className="px-4 py-3 text-sm text-muted-foreground">{r.building || '—'}</td>
                  <td className="px-4 py-3 text-right">
                    <div className="flex items-center justify-end gap-1">
                      <button onClick={() => openEdit(r)} className="p-1.5 text-muted-foreground hover:text-brand-600 hover:bg-brand-50 dark:hover:bg-brand-900/30 rounded-md transition-colors"><Pencil className="w-4 h-4" /></button>
                      <button onClick={() => setDeleteId(r.id)} className="p-1.5 text-muted-foreground hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-900/30 rounded-md transition-colors"><Trash2 className="w-4 h-4" /></button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <Modal isOpen={showModal} onClose={() => setShowModal(false)} title={editItem ? "Xonani tahrirlash" : "Yangi xona"}>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-sm font-medium mb-1">Xona nomi *</label>
            <input type="text" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className="w-full px-3 py-2 border rounded-md bg-background focus:outline-none focus:ring-2 focus:ring-brand-500" placeholder="Masalan: 101-xona" autoFocus />
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium mb-1">Sig'imi</label>
              <input type="number" value={form.capacity} onChange={(e) => setForm({ ...form, capacity: Number(e.target.value) })} className="w-full px-3 py-2 border rounded-md bg-background focus:outline-none focus:ring-2 focus:ring-brand-500" min={1} max={200} />
            </div>
            <div>
              <label className="block text-sm font-medium mb-1">Turi</label>
              <select value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value as Room['type'] })} className="w-full px-3 py-2 border rounded-md bg-background focus:outline-none focus:ring-2 focus:ring-brand-500">
                <option value="classroom">Sinf xona</option>
                <option value="lab">Laboratoriya</option>
                <option value="gym">Sport zal</option>
                <option value="computer">Kompyuter xona</option>
                <option value="other">Boshqa</option>
              </select>
            </div>
          </div>
          <div>
            <label className="block text-sm font-medium mb-1">Bino</label>
            <input type="text" value={form.building} onChange={(e) => setForm({ ...form, building: e.target.value })} className="w-full px-3 py-2 border rounded-md bg-background focus:outline-none focus:ring-2 focus:ring-brand-500" placeholder="Masalan: Asosiy bino" />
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
          if (deleteId === 'ALL') { clearRooms(); } 
          else if (deleteId) { deleteRoom(deleteId); } 
          setDeleteId(null); 
        }} 
        message={deleteId === 'ALL' ? "Barcha xonalarni o'chirishni tasdiqlaysizmi?" : "Haqiqatan ham bu xonani o'chirmoqchimisiz?"} 
      />
    </div>
  );
}
