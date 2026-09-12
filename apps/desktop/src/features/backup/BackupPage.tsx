import { Download, Trash2, RotateCcw, Plus, Database, Save } from 'lucide-react';
import { useDataStore } from '../../stores/useDataStore';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { useState } from 'react';

export function BackupPage() {
  const { backups, createBackup, restoreBackup, deleteBackup } = useDataStore();
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const [restoreId, setRestoreId] = useState<string | null>(null);

  const handleDownload = (id: string) => {
    const backup = backups.find((b) => b.id === id);
    if (!backup) return;
    const blob = new Blob([backup.data], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `aqilli-jadval-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="h-full flex flex-col gap-8 max-w-5xl mx-auto w-full animate-in fade-in duration-500 relative">
      {/* Background Decor */}
      <div className="absolute top-0 left-0 w-[400px] h-[400px] bg-blue-500/5 rounded-full blur-[100px] pointer-events-none -z-10"></div>
      
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-3xl font-bold flex items-center gap-3">
            <Database className="w-8 h-8 text-blue-600" /> Zaxira Nusxalar (Backup)
          </h2>
          <p className="text-muted-foreground mt-2 text-lg">
            Ma'lumotlaringiz xavfsizligini ta'minlash uchun zaxira nusxalarini yarating va boshqaring
          </p>
        </div>
        <button 
          onClick={createBackup} 
          className="flex items-center gap-3 px-6 py-3 bg-gradient-to-r from-blue-600 to-indigo-600 text-white font-bold rounded-2xl hover:from-blue-700 hover:to-indigo-700 transition-all shadow-[0_4px_20px_rgba(59,130,246,0.3)] hover:shadow-[0_4px_25px_rgba(59,130,246,0.4)] active:scale-[0.98]"
        >
          <Plus className="w-5 h-5" /> Yangi zaxira yaratish
        </button>
      </div>

      {backups.length === 0 ? (
        <div className="flex-1 bg-card/50 backdrop-blur-sm border border-slate-200 dark:border-slate-800 rounded-3xl p-12 flex flex-col items-center justify-center text-center gap-6">
          <div className="w-24 h-24 bg-slate-100 dark:bg-slate-800 rounded-full flex items-center justify-center">
            <Database className="w-12 h-12 text-slate-400" />
          </div>
          <div>
            <h3 className="font-bold text-2xl mb-2">Zaxira nusxalari yo'q</h3>
            <p className="text-muted-foreground max-w-md mx-auto">
              Hozircha hech qanday zaxira nusxasi yaratilmagan. Ma'lumotlaringizni yo'qotmaslik uchun hoziroq "Yangi zaxira yaratish" tugmasini bosing.
            </p>
          </div>
          <button 
            onClick={createBackup} 
            className="px-8 py-3 bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-400 font-bold rounded-xl hover:bg-blue-200 dark:hover:bg-blue-900/50 transition-colors"
          >
            Yaratish
          </button>
        </div>
      ) : (
        <div className="flex-1 overflow-y-auto pr-2 custom-scrollbar">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {backups.slice().reverse().map((b) => (
              <div key={b.id} className="bg-white/60 dark:bg-slate-800/50 backdrop-blur-sm border border-slate-200 dark:border-slate-700 rounded-3xl p-6 flex flex-col gap-5 hover:shadow-lg hover:border-blue-300 dark:hover:border-blue-900/50 transition-all duration-300 group">
                <div className="flex items-start justify-between gap-4">
                  <div className="flex items-center gap-4">
                    <div className="w-14 h-14 rounded-2xl bg-blue-50 dark:bg-blue-900/20 text-blue-600 dark:text-blue-400 flex items-center justify-center shrink-0 border border-blue-100 dark:border-blue-900/50 group-hover:scale-105 transition-transform">
                      <Save className="w-7 h-7" />
                    </div>
                    <div>
                      <h4 className="font-bold text-lg text-slate-800 dark:text-white line-clamp-1">{b.name}</h4>
                      <p className="text-sm font-medium text-muted-foreground mt-0.5">{new Date(b.createdAt).toLocaleString('uz-UZ')}</p>
                    </div>
                  </div>
                  <div className="px-3 py-1 bg-slate-100 dark:bg-slate-800 rounded-full text-xs font-bold text-slate-500 whitespace-nowrap">
                    {b.size}
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-2 pt-2 border-t border-slate-100 dark:border-slate-700/50">
                  <button 
                    onClick={() => handleDownload(b.id)} 
                    className="flex flex-col items-center justify-center gap-1.5 p-2 rounded-xl text-slate-500 hover:text-brand-600 hover:bg-brand-50 dark:hover:bg-brand-900/30 transition-all font-semibold text-xs"
                  >
                    <Download className="w-5 h-5" /> Yuklash
                  </button>
                  <button 
                    onClick={() => setRestoreId(b.id)} 
                    className="flex flex-col items-center justify-center gap-1.5 p-2 rounded-xl text-slate-500 hover:text-green-600 hover:bg-green-50 dark:hover:bg-green-900/30 transition-all font-semibold text-xs"
                  >
                    <RotateCcw className="w-5 h-5" /> Tiklash
                  </button>
                  <button 
                    onClick={() => setDeleteId(b.id)} 
                    className="flex flex-col items-center justify-center gap-1.5 p-2 rounded-xl text-slate-500 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-900/30 transition-all font-semibold text-xs"
                  >
                    <Trash2 className="w-5 h-5" /> O'chirish
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      <ConfirmDialog isOpen={!!deleteId} onCancel={() => setDeleteId(null)} onConfirm={() => { if (deleteId) deleteBackup(deleteId); setDeleteId(null); }} message="Bu zaxira nusxa butunlay o'chiriladi. Ishonchingiz komilmi?" />
      <ConfirmDialog isOpen={!!restoreId} onCancel={() => setRestoreId(null)} onConfirm={() => { if (restoreId) restoreBackup(restoreId); setRestoreId(null); }} title="Zaxirani tiklash" message="Hozirgi barcha darslar, o'qituvchilar va jadval ma'lumotlari shu zaxira bilan almashtiriladi. Davom etasizmi?" />
    </div>
  );
}
