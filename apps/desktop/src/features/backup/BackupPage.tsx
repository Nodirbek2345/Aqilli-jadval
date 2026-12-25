import { Download, Trash2, RotateCcw, Plus, Database, Save } from 'lucide-react';
import { useShallow } from 'zustand/react/shallow';
import { useDataStore } from '../../stores/useDataStore';
import { readDiskBackupSafe } from '../../lib/persistenceBridge';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { useState } from 'react';

const KIND_LABELS: Record<string, { label: string; cls: string }> = {
  auto: {
    label: 'Avto',
    cls: 'bg-indigo-500/15 text-indigo-700 dark:text-indigo-200 border border-indigo-400/40',
  },
  safety: {
    label: 'Xavfsizlik',
    cls: 'bg-amber-500/15 text-amber-800 dark:text-amber-200 border border-amber-400/40',
  },
  manual: {
    label: "Qo'lda",
    cls: 'bg-emerald-500/15 text-emerald-800 dark:text-emerald-200 border border-emerald-400/40',
  },
};

export function BackupPage() {
  const { backups, createBackup, restoreBackup, deleteBackup } = useDataStore(
    useShallow((s) => ({
      backups: s.backups,
      createBackup: s.createBackup,
      restoreBackup: s.restoreBackup,
      deleteBackup: s.deleteBackup,
    }))
  );
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const [restoreId, setRestoreId] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const handleDownload = async (id: string) => {
    const backup = backups.find((b) => b.id === id);
    if (!backup) return;
    let raw = backup.data;
    if (!raw && backup.diskBacked) {
      raw = (await readDiskBackupSafe(id)) || '';
    }
    if (!raw) {
      setNotice("Zaxira faylini o'qib bo'lmadi.");
      return;
    }
    const blob = new Blob([raw], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `aqilli-jadval-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleConfirmRestore = async () => {
    if (!restoreId) return;
    const ok = await restoreBackup(restoreId);
    setNotice(
      ok
        ? "Zaxira muvaffaqiyatli tiklandi! Oldingi holat xavfsizlik nusxasida saqlandi."
        : "Zaxirani tiklashda xatolik yuz berdi (fayl shikastlangan bo'lishi mumkin)."
    );
    setRestoreId(null);
  };

  return (
    <div className="h-full flex flex-col gap-6 max-w-5xl mx-auto w-full relative">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-3xl font-bold flex items-center gap-3">
            <Database className="w-8 h-8 text-blue-600 dark:text-blue-400" /> Zaxira Nusxalar (Backup)
          </h2>
          <p className="text-muted-foreground mt-2 text-sm sm:text-base">
            Zaxiralar diskda atomik tarzda saqlanadi — elektr o&apos;chsa ham ma&apos;lumotlar yo&apos;qolmaydi.
          </p>
        </div>
        <button
          onClick={createBackup}
          className="flex items-center gap-3 px-6 py-3 bg-gradient-to-r from-blue-600 to-indigo-600 text-white font-bold rounded-2xl hover:from-blue-700 hover:to-indigo-700 transition-all shadow-md active:scale-[0.98]"
        >
          <Plus className="w-5 h-5" /> Yangi zaxira yaratish
        </button>
      </div>

      {notice && (
        <div className="glass-panel rounded-xl px-4 py-2.5 text-xs font-semibold flex items-center justify-between">
          <span>{notice}</span>
          <button type="button" onClick={() => setNotice(null)} className="text-muted-foreground hover:text-foreground">
            Yopish
          </button>
        </div>
      )}

      {backups.length === 0 ? (
        <div className="flex-1 glass-panel rounded-2xl p-12 flex flex-col items-center justify-center text-center gap-6">
          <div className="w-24 h-24 bg-slate-100/70 dark:bg-white/10 rounded-full flex items-center justify-center">
            <Database className="w-12 h-12 text-slate-400" />
          </div>
          <div>
            <h3 className="font-bold text-2xl mb-2">Zaxira nusxalari yo&apos;q</h3>
            <p className="text-muted-foreground max-w-md mx-auto">
              Hozircha qo&apos;lda zaxira yaratilmagan. Ma&apos;lumotlaringiz har 10 daqiqada o&apos;zgarish bo&apos;lsa avtomatik diskka yozib boriladi.
            </p>
          </div>
          <button
            onClick={createBackup}
            className="px-8 py-3 bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-300 font-bold rounded-xl hover:bg-blue-200 dark:hover:bg-blue-900/50 transition-colors"
          >
            Yaratish
          </button>
        </div>
      ) : (
        <div className="flex-1 overflow-y-auto pr-2 custom-scrollbar">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {backups.slice().reverse().map((b) => {
              const badge = KIND_LABELS[b.kind || 'manual'] || KIND_LABELS.manual;
              return (
                <div
                  key={b.id}
                  className="glass-panel rounded-2xl p-5 flex flex-col gap-4 hover:shadow-md hover:border-blue-400/60 transition-colors group"
                >
                  <div className="flex items-start justify-between gap-4">
                    <div className="flex items-center gap-4 min-w-0">
                      <div className="w-14 h-14 rounded-2xl bg-blue-500/15 text-blue-600 dark:text-blue-300 flex items-center justify-center shrink-0 border border-blue-400/30">
                        <Save className="w-7 h-7" />
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <h4 className="font-bold text-base text-slate-800 dark:text-white line-clamp-1">
                            {b.name}
                          </h4>
                          <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${badge.cls}`}>
                            {badge.label}
                          </span>
                        </div>
                        <p className="text-xs font-medium text-muted-foreground mt-0.5">
                          {new Date(b.createdAt).toLocaleString('uz-UZ')}
                        </p>
                      </div>
                    </div>
                    <div className="px-3 py-1 bg-white/50 dark:bg-white/10 rounded-full text-xs font-bold text-slate-600 dark:text-slate-200 whitespace-nowrap">
                      {b.size}
                    </div>
                  </div>

                  <div className="grid grid-cols-3 gap-2 pt-2 border-t border-border/50">
                    <button
                      onClick={() => void handleDownload(b.id)}
                      className="flex flex-col items-center justify-center gap-1.5 p-2 rounded-xl text-slate-600 dark:text-slate-200 hover:text-brand-600 hover:bg-brand-500/10 transition-colors font-semibold text-xs"
                    >
                      <Download className="w-5 h-5" /> Yuklash
                    </button>
                    <button
                      onClick={() => setRestoreId(b.id)}
                      className="flex flex-col items-center justify-center gap-1.5 p-2 rounded-xl text-slate-600 dark:text-slate-200 hover:text-green-600 hover:bg-green-500/10 transition-colors font-semibold text-xs"
                    >
                      <RotateCcw className="w-5 h-5" /> Tiklash
                    </button>
                    <button
                      onClick={() => setDeleteId(b.id)}
                      className="flex flex-col items-center justify-center gap-1.5 p-2 rounded-xl text-slate-600 dark:text-slate-200 hover:text-red-600 hover:bg-red-500/10 transition-colors font-semibold text-xs"
                    >
                      <Trash2 className="w-5 h-5" /> O&apos;chirish
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      <ConfirmDialog
        isOpen={!!deleteId}
        onCancel={() => setDeleteId(null)}
        onConfirm={() => {
          if (deleteId) deleteBackup(deleteId);
          setDeleteId(null);
        }}
        message="Bu zaxira nusxa butunlay o'chiriladi. Ishonchingiz komilmi?"
      />
      <ConfirmDialog
        isOpen={!!restoreId}
        onCancel={() => setRestoreId(null)}
        onConfirm={() => void handleConfirmRestore()}
        title="Zaxirani tiklash"
        message="Hozirgi barcha darslar, o'qituvchilar va jadval ma'lumotlari shu zaxira bilan almashtiriladi (oldingi holat avtomatik xavfsizlik nusxasida saqlanadi). Davom etasizmi?"
      />
    </div>
  );
}
