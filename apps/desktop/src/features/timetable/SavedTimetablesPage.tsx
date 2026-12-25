import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useShallow } from 'zustand/react/shallow';
import {
  Archive,
  Plus,
  Sparkles,
  Eye,
  Copy,
  Lock,
  Unlock,
  Pencil,
  Trash2,
  Check,
  X,
  CalendarDays,
  ShieldCheck,
} from 'lucide-react';
import { useDataStore } from '../../stores/useDataStore';
import { ConfirmDialog } from '../../components/ConfirmDialog';

export function SavedTimetablesPage() {
  const navigate = useNavigate();
  const {
    timetable,
    savedTimetables,
    activeSavedId,
    activeSavedLocked,
    archiveCurrentTimetable,
    startNewTimetable,
    openSavedTimetable,
    renameSavedTimetable,
    toggleLockSavedTimetable,
    deleteSavedTimetable,
  } = useDataStore(
    useShallow((s) => ({
      timetable: s.timetable,
      savedTimetables: s.savedTimetables,
      activeSavedId: s.activeSavedId,
      activeSavedLocked: s.activeSavedLocked,
      archiveCurrentTimetable: s.archiveCurrentTimetable,
      startNewTimetable: s.startNewTimetable,
      openSavedTimetable: s.openSavedTimetable,
      renameSavedTimetable: s.renameSavedTimetable,
      toggleLockSavedTimetable: s.toggleLockSavedTimetable,
      deleteSavedTimetable: s.deleteSavedTimetable,
    }))
  );

  const [newArchiveName, setNewArchiveName] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingName, setEditingName] = useState('');
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const handleSaveCurrent = () => {
    const saved = archiveCurrentTimetable(newArchiveName.trim() || undefined);
    if (saved) {
      setNewArchiveName('');
      setNotice(`"${saved.name}" himoyalangan arxiv sifatida saqlandi (o'zgartirilmaydi).`);
    }
  };

  const handleStartNew = (goGenerate: boolean) => {
    const archived = startNewTimetable(newArchiveName.trim() || undefined, true);
    setNewArchiveName('');
    if (archived) {
      setNotice(`Oldingi jadval "${archived.name}" nomi bilan saqlandi — endi yangi jadval tuzishingiz mumkin.`);
    }
    navigate(goGenerate ? '/timetable/generate' : '/timetable/editor');
  };

  const handleOpen = (id: string, mode: 'view' | 'clone') => {
    const ok = openSavedTimetable(id, mode);
    if (ok) {
      navigate('/timetable/weekly');
    }
  };

  const startRename = (id: string, current: string) => {
    setEditingId(id);
    setEditingName(current);
  };

  const commitRename = () => {
    if (editingId && editingName.trim()) {
      renameSavedTimetable(editingId, editingName.trim());
    }
    setEditingId(null);
    setEditingName('');
  };

  return (
    <div className="h-full flex flex-col gap-5 max-w-5xl mx-auto w-full">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-2xl sm:text-3xl font-bold flex items-center gap-2.5">
            <Archive className="w-7 h-7 text-brand-600 dark:text-blue-300" />
            Saqlangan jadvallar
          </h2>
          <p className="text-xs sm:text-sm text-muted-foreground mt-1">
            Oldingi jadvallar himoyalangan holda saqlanadi — yangi jadval tuzsangiz ham eski variantlar o&apos;chmaydi va o&apos;zgarmaydi.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => handleStartNew(false)}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-border bg-card hover:bg-muted text-xs font-semibold"
          >
            <Plus className="w-4 h-4" /> Bo&apos;sh yangi jadval
          </button>
          <button
            type="button"
            onClick={() => handleStartNew(true)}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-brand-600 hover:bg-brand-700 text-white text-xs font-bold shadow-sm"
          >
            <Sparkles className="w-4 h-4" /> Yangi AI jadval tuzish
          </button>
        </div>
      </div>

      {notice && (
        <div className="glass-panel rounded-xl px-4 py-2.5 border-emerald-400/50 text-xs font-semibold text-emerald-800 dark:text-emerald-200 flex items-center justify-between gap-2">
          <span className="flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 shrink-0" /> {notice}
          </span>
          <button type="button" onClick={() => setNotice(null)} className="hover:opacity-75">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Save Current Active Timetable */}
      {timetable.length > 0 && (
        <div className="glass-panel rounded-2xl p-4 sm:p-5 flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-[220px]">
            <div className="flex items-center gap-2">
              <CalendarDays className="w-4 h-4 text-emerald-600 dark:text-emerald-300" />
              <span className="text-sm font-bold">
                Joriy ochiq jadval ({timetable.length} ta para)
              </span>
              {activeSavedLocked && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-500/20 text-amber-800 dark:text-amber-200 border border-amber-400/40">
                  <Lock className="w-2.5 h-2.5" /> Himoyalangan
                </span>
              )}
            </div>
            <p className="text-xs text-muted-foreground mt-0.5">
              Variantga nom berib arxivga saqlang — keyin istalgan payt ko&apos;rish yoki nusxa olish mumkin.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 flex-1 sm:flex-initial justify-end">
            <input
              type="text"
              value={newArchiveName}
              onChange={(e) => setNewArchiveName(e.target.value)}
              placeholder="Masalan: 1-semestr (asosiy)"
              className="px-3 py-2 rounded-xl border text-xs w-56"
            />
            <button
              type="button"
              onClick={handleSaveCurrent}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold"
            >
              <Lock className="w-3.5 h-3.5" /> Arxivga saqlash
            </button>
          </div>
        </div>
      )}

      {/* Saved List */}
      {savedTimetables.length === 0 ? (
        <div className="flex-1 glass-panel rounded-2xl p-10 flex flex-col items-center justify-center text-center gap-3">
          <div className="w-16 h-16 rounded-2xl bg-brand-500/15 text-brand-600 dark:text-blue-300 flex items-center justify-center border border-blue-400/30">
            <Archive className="w-8 h-8" />
          </div>
          <h3 className="text-lg font-bold">Hali saqlangan jadvallar yo&apos;q</h3>
          <p className="text-xs text-muted-foreground max-w-md">
            &quot;Yangi AI jadval tuzish&quot; tugmasini bosganingizda yoki yuqorida &quot;Arxivga saqlash&quot; ni tanlaganingizda, oldingi jadval shu yerda himoyalangan holda saqlanadi.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 overflow-y-auto pr-1 custom-scrollbar pb-4">
          {savedTimetables
            .slice()
            .reverse()
            .map((st) => {
              const isActive = st.id === activeSavedId;
              const isEditing = editingId === st.id;
              return (
                <div
                  key={st.id}
                  className={`glass-panel rounded-2xl p-5 flex flex-col gap-3.5 border ${
                    isActive ? 'border-brand-400/80' : 'border-border/70'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      {isEditing ? (
                        <div className="flex items-center gap-1.5">
                          <input
                            type="text"
                            value={editingName}
                            onChange={(e) => setEditingName(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') commitRename();
                              if (e.key === 'Escape') setEditingId(null);
                            }}
                            className="px-2.5 py-1 rounded-lg border text-sm font-bold flex-1 min-w-0"
                            autoFocus
                          />
                          <button
                            type="button"
                            onClick={commitRename}
                            className="p-1.5 rounded-lg bg-emerald-600 text-white"
                          >
                            <Check className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingId(null)}
                            className="p-1.5 rounded-lg border"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ) : (
                        <div className="flex items-center gap-2 flex-wrap">
                          <h4 className="font-bold text-base truncate">{st.name}</h4>
                          {isActive && (
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-brand-500/20 text-brand-700 dark:text-blue-200 border border-blue-400/40">
                              Ochiq
                            </span>
                          )}
                        </div>
                      )}
                      <p className="text-[11px] text-muted-foreground mt-0.5">
                        {new Date(st.createdAt).toLocaleString('uz-UZ')} · {st.groupCount} guruh · {st.entryCount} para
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => toggleLockSavedTimetable(st.id)}
                      title={st.locked ? "Himoyani ochish" : "Qulflab himoyalash"}
                      className={`inline-flex items-center gap-1 px-2 py-1 rounded-full text-[10px] font-bold border shrink-0 ${
                        st.locked
                          ? 'bg-amber-500/15 text-amber-800 dark:text-amber-200 border-amber-400/40'
                          : 'bg-slate-500/15 text-slate-600 dark:text-slate-200 border-border/60'
                      }`}
                    >
                      {st.locked ? <Lock className="w-3 h-3" /> : <Unlock className="w-3 h-3" />}
                      {st.locked ? 'Himoyalangan' : 'Ochiq'}
                    </button>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-border/50">
                    <button
                      type="button"
                      onClick={() => handleOpen(st.id, 'view')}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-brand-500/15 hover:bg-brand-500/25 border border-blue-400/40 text-brand-700 dark:text-blue-200 text-xs font-semibold"
                    >
                      <Eye className="w-3.5 h-3.5" /> Ko&apos;rish
                    </button>
                    <button
                      type="button"
                      onClick={() => handleOpen(st.id, 'clone')}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-400/40 text-emerald-700 dark:text-emerald-200 text-xs font-semibold"
                    >
                      <Copy className="w-3.5 h-3.5" /> Nusxa olib tahrirlash
                    </button>
                    <button
                      type="button"
                      onClick={() => startRename(st.id, st.name)}
                      title="Nomini o'zgartirish"
                      className="p-1.5 rounded-lg border border-border/60 hover:bg-white/20 text-slate-600 dark:text-slate-200 ml-auto"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeleteId(st.id)}
                      title="O'chirish"
                      className="p-1.5 rounded-lg border border-rose-400/30 hover:bg-rose-500/20 text-red-600 dark:text-rose-300"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
        </div>
      )}

      <ConfirmDialog
        isOpen={!!deleteId}
        onCancel={() => setDeleteId(null)}
        onConfirm={() => {
          if (deleteId) deleteSavedTimetable(deleteId);
          setDeleteId(null);
        }}
        title="Saqlangan jadvalni o'chirish"
        message="Bu arxiv jadval ro'yxatdan o'chiriladi (diskda avtomatik xavfsizlik nusxasi saqlanadi). Davom etasizmi?"
      />
    </div>
  );
}
