import { useState } from 'react';
import { Trash2, Plus, ToggleLeft, ToggleRight } from 'lucide-react';
import { useDataStore, Constraint } from '../../stores/useDataStore';
import { Modal } from '../../components/Modal';
import { ConfirmDialog } from '../../components/ConfirmDialog';

const CONSTRAINT_TYPES: { value: Constraint['type']; label: string; desc: string }[] = [
  { value: 'max_hours_per_day', label: 'Kunlik maksimal soat', desc: "O'qituvchi kuniga necha soatdan ortiq dars o'tmasligi kerak" },
  { value: 'no_gaps', label: "Bo'sh dars yo'q", desc: "Guruh darslar orasida bo'sh soat bo'lmasligi kerak" },
  { value: 'teacher_unavailable', label: "O'qituvchi band", desc: "O'qituvchi ma'lum kunlarda dars bermaydi" },
  { value: 'room_preference', label: 'Xona afzalligi', desc: "Fan ma'lum xonada o'tilishi kerak" },
  { value: 'consecutive_lessons', label: 'Ketma-ket darslar', desc: "Ma'lum darslar ketma-ket bo'lishi kerak" },
  { value: 'custom', label: 'Maxsus qoida', desc: "Boshqa maxsus cheklov" },
];

export function ConstraintsPage() {
  const { constraints, addConstraint, toggleConstraint, deleteConstraint } = useDataStore();
  const [showModal, setShowModal] = useState(false);
  const [deleteId, setDeleteId] = useState<string | null>(null);

  const [form, setForm] = useState({ name: '', type: 'max_hours_per_day' as Constraint['type'], description: '', isActive: true, params: {} as Record<string, string> });

  const openAdd = () => {
    setForm({ name: '', type: 'max_hours_per_day', description: '', isActive: true, params: {} });
    setShowModal(true);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.name.trim()) return;
    addConstraint(form);
    setShowModal(false);
  };

  const typeInfo = (t: string) => CONSTRAINT_TYPES.find((c) => c.value === t);

  return (
    <div className="h-full flex flex-col gap-4">
      <div className="flex items-center justify-between">
        <h2 className="text-2xl font-bold">Qoidalar va Cheklovlar</h2>
        <button onClick={openAdd} className="flex items-center gap-2 px-4 py-2 bg-brand-600 text-white rounded-md hover:bg-brand-700 transition-colors"><Plus className="w-4 h-4" /> Qoida qo'shish</button>
      </div>

      {constraints.length === 0 ? (
        <div className="flex-1 bg-card border rounded-lg p-8 flex items-center justify-center text-muted-foreground">Hozircha maxsus qoidalar yo'q. "Qoida qo'shish" tugmasini bosing.</div>
      ) : (
        <div className="flex-1 overflow-auto grid grid-cols-1 md:grid-cols-2 gap-4 content-start">
          {constraints.map((c) => (
            <div key={c.id} className={`bg-card border rounded-lg p-5 flex flex-col gap-3 ${!c.isActive ? 'opacity-50' : ''}`}>
              <div className="flex items-start justify-between">
                <div>
                  <h4 className="font-semibold">{c.name}</h4>
                  <span className="text-xs px-2 py-0.5 bg-muted rounded-full">{typeInfo(c.type)?.label || c.type}</span>
                </div>
                <div className="flex items-center gap-1">
                  <button onClick={() => toggleConstraint(c.id)} className="p-1.5 text-muted-foreground hover:text-brand-600 rounded-md transition-colors" title={c.isActive ? "O'chirish" : "Yoqish"}>
                    {c.isActive ? <ToggleRight className="w-5 h-5 text-green-500" /> : <ToggleLeft className="w-5 h-5" />}
                  </button>
                  <button onClick={() => setDeleteId(c.id)} className="p-1.5 text-muted-foreground hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-900/30 rounded-md transition-colors"><Trash2 className="w-4 h-4" /></button>
                </div>
              </div>
              {c.description && <p className="text-sm text-muted-foreground">{c.description}</p>}
            </div>
          ))}
        </div>
      )}

      <Modal isOpen={showModal} onClose={() => setShowModal(false)} title="Yangi qoida">
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-sm font-medium mb-1">Qoida nomi *</label>
            <input type="text" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className="w-full px-3 py-2 border rounded-md bg-background focus:outline-none focus:ring-2 focus:ring-brand-500" placeholder="Masalan: Kuniga 6 soatdan ko'p bo'lmasin" autoFocus />
          </div>
          <div>
            <label className="block text-sm font-medium mb-1">Turi</label>
            <select value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value as Constraint['type'] })} className="w-full px-3 py-2 border rounded-md bg-background focus:outline-none focus:ring-2 focus:ring-brand-500">
              {CONSTRAINT_TYPES.map((ct) => <option key={ct.value} value={ct.value}>{ct.label}</option>)}
            </select>
            <p className="text-xs text-muted-foreground mt-1">{typeInfo(form.type)?.desc}</p>
          </div>
          <div>
            <label className="block text-sm font-medium mb-1">Tavsif</label>
            <textarea value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} className="w-full px-3 py-2 border rounded-md bg-background focus:outline-none focus:ring-2 focus:ring-brand-500 resize-none" rows={2} placeholder="Qo'shimcha izoh..." />
          </div>
          <div className="flex justify-end gap-3 pt-2">
            <button type="button" onClick={() => setShowModal(false)} className="px-4 py-2 border rounded-md hover:bg-muted transition-colors">Bekor qilish</button>
            <button type="submit" className="px-4 py-2 bg-brand-600 text-white rounded-md hover:bg-brand-700 transition-colors">Qo'shish</button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog isOpen={!!deleteId} onCancel={() => setDeleteId(null)} onConfirm={() => { if (deleteId) deleteConstraint(deleteId); setDeleteId(null); }} message="Bu qoida o'chiriladi." />
    </div>
  );
}
