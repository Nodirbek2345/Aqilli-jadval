import {
  AlertTriangle,
  CheckCircle2,
  Database,
  Download,
  FileJson,
  FolderUp,
  Plus,
  RotateCcw,
  Save,
  ShieldCheck,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { useMemo, useRef, useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import {
  extractPersistableData,
  readDiskBackupSafe,
} from '../../lib/persistenceBridge';
import { useDataStore } from '../../stores/useDataStore';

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

interface ParsedPreview {
  fileName: string;
  fileSizeKb: string;
  rawJson: string;
  institutionName: string;
  exportedAt: string | null;
  teachers: number;
  groups: number;
  subjects: number;
  lessons: number;
  timetable: number;
  savedTimetables: number;
  totalItems: number;
}

function unwrapBackupPayload(parsed: any): {
  payload: Record<string, any> | null;
  exportedAt: string | null;
} {
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return { payload: null, exportedAt: null };
  }
  if (parsed.format === 'aqilli-jadval-backup' && parsed.payload && typeof parsed.payload === 'object') {
    return {
      payload: parsed.payload,
      exportedAt: typeof parsed.exportedAt === 'string' ? parsed.exportedAt : null,
    };
  }
  if (parsed.state && typeof parsed.state === 'object') {
    return { payload: parsed.state, exportedAt: null };
  }
  return { payload: parsed, exportedAt: null };
}

function makeSafeFilename(institutionName: string): string {
  const stamp = new Date();
  const datePart = [
    stamp.getFullYear(),
    String(stamp.getMonth() + 1).padStart(2, '0'),
    String(stamp.getDate()).padStart(2, '0'),
  ].join('-');
  const timePart = `${String(stamp.getHours()).padStart(2, '0')}${String(stamp.getMinutes()).padStart(2, '0')}`;
  const slug = institutionName
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/gi, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 32);
  return slug
    ? `aqilli-jadval-${slug}-${datePart}-${timePart}.json`
    : `aqilli-jadval-${datePart}-${timePart}.json`;
}

function buildPortableEnvelope(payloadObj: Record<string, any>) {
  const { geminiApiKey: _omit, ...safePayload } = payloadObj;
  return {
    format: 'aqilli-jadval-backup',
    schemaVersion: 1,
    exportedAt: new Date().toISOString(),
    institutionName: typeof safePayload.institutionName === 'string' ? safePayload.institutionName : '',
    summary: {
      teachers: Array.isArray(safePayload.teachers) ? safePayload.teachers.length : 0,
      groups: Array.isArray(safePayload.groups) ? safePayload.groups.length : 0,
      subjects: Array.isArray(safePayload.subjects) ? safePayload.subjects.length : 0,
      lessons: Array.isArray(safePayload.lessons) ? safePayload.lessons.length : 0,
      timetable: Array.isArray(safePayload.timetable) ? safePayload.timetable.length : 0,
      savedTimetables: Array.isArray(safePayload.savedTimetables) ? safePayload.savedTimetables.length : 0,
    },
    payload: safePayload,
  };
}

function triggerJsonDownload(filename: string, data: unknown) {
  const text = JSON.stringify(data, null, 2);
  const blob = new Blob([text], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export function BackupPage() {
  const {
    backups,
    createBackup,
    restoreBackup,
    importBackupPayload,
    deleteBackup,
    institutionName,
    teachersCount,
    groupsCount,
    subjectsCount,
    lessonsCount,
    timetableCount,
    savedTimetablesCount,
  } = useDataStore(
    useShallow((s) => ({
      backups: s.backups,
      createBackup: s.createBackup,
      restoreBackup: s.restoreBackup,
      importBackupPayload: s.importBackupPayload,
      deleteBackup: s.deleteBackup,
      institutionName: s.institutionName,
      teachersCount: s.teachers.length,
      groupsCount: s.groups.length,
      subjectsCount: s.subjects.length,
      lessonsCount: s.lessons.length,
      timetableCount: s.timetable.length,
      savedTimetablesCount: s.savedTimetables.length,
    }))
  );

  const liveStats = useMemo(
    () => ({
      teachers: teachersCount,
      groups: groupsCount,
      subjects: subjectsCount,
      lessons: lessonsCount,
      timetable: timetableCount,
      savedTimetables: savedTimetablesCount,
      totalItems: teachersCount + groupsCount + subjectsCount + lessonsCount + timetableCount,
    }),
    [teachersCount, groupsCount, subjectsCount, lessonsCount, timetableCount, savedTimetablesCount]
  );

  const fileInputRef = useRef<HTMLInputElement>(null);
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const [restoreId, setRestoreId] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [dragging, setDragging] = useState(false);
  const [preview, setPreview] = useState<ParsedPreview | null>(null);
  const [importing, setImporting] = useState(false);

  const handleInstantExport = () => {
    const rawState = extractPersistableData(useDataStore.getState());
    const envelope = buildPortableEnvelope(rawState);
    const filename = makeSafeFilename(institutionName);
    triggerJsonDownload(filename, envelope);
    createBackup();
    setNotice({
      type: 'ok',
      text: `Eksport tayyor (${filename})! Bu faylni Telegram yoki fleshka orqali boshqa kompyuterga o'tkazib, «Fayldan tiklash» tugmasini bosing. (API kalit xavfsizlik uchun qo'shilmadi.)`,
    });
  };

  const handleDownload = async (id: string) => {
    const backup = backups.find((b) => b.id === id);
    if (!backup) return;
    let raw = backup.data;
    if (!raw && backup.diskBacked) {
      raw = (await readDiskBackupSafe(id)) || '';
    }
    if (!raw) {
      setNotice({ type: 'err', text: "Zaxira faylini o'qib bo'lmadi." });
      return;
    }
    try {
      const parsed = JSON.parse(raw);
      const { payload } = unwrapBackupPayload(parsed);
      const envelope = buildPortableEnvelope(payload || parsed);
      const filename = makeSafeFilename(envelope.institutionName || institutionName);
      triggerJsonDownload(filename, envelope);
      setNotice({ type: 'ok', text: `Zaxira fayli yuklandi: ${filename}` });
    } catch {
      const blob = new Blob([raw], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = makeSafeFilename(institutionName);
      a.click();
      URL.revokeObjectURL(url);
    }
  };

  const handleFileSelected = async (file: File | null | undefined) => {
    if (!file) return;
    if (!file.name.toLowerCase().endsWith('.json')) {
      setNotice({ type: 'err', text: "Faqat .json formatidagi zaxira fayllari qabul qilinadi." });
      return;
    }
    if (file.size > 25 * 1024 * 1024) {
      setNotice({ type: 'err', text: "Fayl hajmi juda katta (maksimal 25 MB)." });
      return;
    }
    try {
      const rawJson = await file.text();
      const parsed = JSON.parse(rawJson);
      const { payload, exportedAt } = unwrapBackupPayload(parsed);
      if (!payload) {
        setNotice({ type: 'err', text: "Noto'g'ri zaxira fayl formati." });
        return;
      }
      const hasKnown = ['teachers', 'groups', 'subjects', 'lessons', 'timetable', 'savedTimetables'].some(
        (k) => Array.isArray(payload[k])
      );
      if (!hasKnown) {
        setNotice({ type: 'err', text: "Bu fayl Aqlli Jadval zaxira nusxasiga o'xshamaydi." });
        return;
      }
      const teachers = Array.isArray(payload.teachers) ? payload.teachers.length : 0;
      const groups = Array.isArray(payload.groups) ? payload.groups.length : 0;
      const subjects = Array.isArray(payload.subjects) ? payload.subjects.length : 0;
      const lessons = Array.isArray(payload.lessons) ? payload.lessons.length : 0;
      const timetable = Array.isArray(payload.timetable) ? payload.timetable.length : 0;
      const savedTimetables = Array.isArray(payload.savedTimetables)
        ? payload.savedTimetables.length
        : 0;
      setPreview({
        fileName: file.name,
        fileSizeKb: (file.size / 1024).toFixed(1),
        rawJson,
        institutionName: typeof payload.institutionName === 'string' ? payload.institutionName : '',
        exportedAt,
        teachers,
        groups,
        subjects,
        lessons,
        timetable,
        savedTimetables,
        totalItems: teachers + groups + subjects + lessons + timetable,
      });
    } catch {
      setNotice({ type: 'err', text: "JSON faylni o'qib bo'lmadi — fayl shikastlangan bo'lishi mumkin." });
    }
  };

  const handleConfirmImport = async () => {
    if (!preview || importing) return;
    setImporting(true);
    const res = await importBackupPayload(preview.rawJson, preview.fileName.replace(/\.json$/i, ''));
    setImporting(false);
    if (res.ok) {
      setNotice({
        type: 'ok',
        text: `«${preview.fileName}» muvaffaqiyatli tiklandi! (${preview.groups} guruh, ${preview.teachers} o'qituvchi, ${preview.lessons} dars, ${preview.timetable} jadval elementi). Oldingi holat Xavfsizlik zaxirasida saqlandi.`,
      });
      setPreview(null);
    } else {
      setNotice({ type: 'err', text: res.error || 'Import qilishda xatolik yuz berdi.' });
    }
  };

  const handleConfirmRestore = async () => {
    if (!restoreId) return;
    const ok = await restoreBackup(restoreId);
    setNotice(
      ok
        ? {
            type: 'ok',
            text: "Zaxira muvaffaqiyatli tiklandi! Oldingi holat xavfsizlik nusxasida saqlandi.",
          }
        : {
            type: 'err',
            text: "Zaxirani tiklashda xatolik yuz berdi (fayl shikastlangan bo'lishi mumkin).",
          }
    );
    setRestoreId(null);
  };

  const previewHasFewerData =
    preview !== null && liveStats.totalItems > 0 && preview.totalItems < liveStats.totalItems;

  return (
    <div
      className="h-full flex flex-col gap-5 max-w-5xl mx-auto w-full relative"
      onDragOver={(e) => {
        e.preventDefault();
        if (!dragging) setDragging(true);
      }}
      onDragLeave={(e) => {
        if (e.currentTarget === e.target) setDragging(false);
      }}
      onDrop={(e) => {
        e.preventDefault();
        setDragging(false);
        void handleFileSelected(e.dataTransfer.files?.[0]);
      }}
    >
      <input
        ref={fileInputRef}
        type="file"
        accept=".json,application/json"
        className="hidden"
        onChange={(e) => {
          void handleFileSelected(e.target.files?.[0]);
          e.target.value = '';
        }}
      />

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-3xl font-bold flex items-center gap-3">
            <Database className="w-8 h-8 text-blue-600 dark:text-blue-400" /> Zaxira Nusxalar (Backup)
          </h2>
          <p className="text-muted-foreground mt-1.5 text-sm">
            Ishxona va uy kompyuterlari o&apos;rtasida ma&apos;lumotlarni 1 klikda xavfsiz ko&apos;chiring.
          </p>
        </div>
        <button
          type="button"
          onClick={createBackup}
          className="flex items-center justify-center gap-2 px-5 py-2.5 bg-gradient-to-r from-blue-600 to-indigo-600 text-white font-bold rounded-xl hover:from-blue-700 hover:to-indigo-700 transition-colors shadow-sm text-sm shrink-0"
        >
          <Plus className="w-4 h-4" /> Yangi zaxira yaratish
        </button>
      </div>

      {/* Smart Portable Transfer Card (Office <-> Home) */}
      <div
        className={`glass-panel rounded-2xl p-5 border-2 transition-colors ${
          dragging
            ? 'border-blue-500 bg-blue-500/10'
            : 'border-dashed border-blue-300/70 dark:border-blue-700/60'
        }`}
      >
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-start gap-3.5 min-w-0">
            <div className="p-3 rounded-2xl bg-blue-500/15 text-blue-600 dark:text-blue-300 shrink-0">
              <FileJson className="w-6 h-6" />
            </div>
            <div className="min-w-0">
              <h3 className="font-bold text-base text-slate-900 dark:text-white">
                Ishxona ↔ Uy: ko&apos;chma zaxira almashish
              </h3>
              <p className="text-xs text-muted-foreground mt-1 leading-relaxed">
                Hozirgi kompyuterda: <span className="font-semibold text-foreground">{liveStats.groups} guruh</span>,{' '}
                <span className="font-semibold text-foreground">{liveStats.teachers} o&apos;qituvchi</span>,{' '}
                <span className="font-semibold text-foreground">{liveStats.lessons} dars</span>,{' '}
                <span className="font-semibold text-foreground">{liveStats.timetable} jadval</span>.
                Faylni shu yerga sudrab tashlashingiz ham mumkin.
              </p>
              <p className="text-[11px] text-emerald-700 dark:text-emerald-300 mt-1 flex items-center gap-1 font-medium">
                <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                API kalit faylga yozilmaydi, importdan oldin esa eski holat avtomatik zaxiralanadi.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={handleInstantExport}
              className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-semibold text-xs transition-colors shadow-sm"
            >
              <Download className="w-4 h-4" /> Hozirgi holatni eksport
            </button>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-xs transition-colors shadow-sm"
            >
              <FolderUp className="w-4 h-4" /> Fayldan tiklash (Import)
            </button>
          </div>
        </div>
      </div>

      {notice && (
        <div
          className={`glass-panel rounded-xl px-4 py-2.5 text-xs font-medium flex items-center justify-between gap-3 ${
            notice.type === 'ok'
              ? 'border-emerald-400/60 text-emerald-900 dark:text-emerald-200'
              : 'border-red-400/60 text-red-800 dark:text-red-200'
          }`}
        >
          <div className="flex items-center gap-2 min-w-0">
            {notice.type === 'ok' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
            ) : (
              <AlertTriangle className="w-4 h-4 shrink-0 text-red-600 dark:text-red-400" />
            )}
            <span>{notice.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setNotice(null)}
            className="text-muted-foreground hover:text-foreground shrink-0"
          >
            Yopish
          </button>
        </div>
      )}

      {backups.length === 0 ? (
        <div className="flex-1 glass-panel rounded-2xl p-10 flex flex-col items-center justify-center text-center gap-4">
          <div className="w-20 h-20 bg-slate-100/70 dark:bg-white/10 rounded-full flex items-center justify-center">
            <Database className="w-10 h-10 text-slate-400" />
          </div>
          <div>
            <h3 className="font-bold text-xl mb-1.5">Lokal zaxira nusxalari yo&apos;q</h3>
            <p className="text-sm text-muted-foreground max-w-md mx-auto">
              Ma&apos;lumotlaringiz har 10 daqiqada o&apos;zgarish bo&apos;lsa avtomatik diskka yozib boriladi.
            </p>
          </div>
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={createBackup}
              className="px-6 py-2.5 bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-300 font-bold rounded-xl hover:bg-blue-200 dark:hover:bg-blue-900/50 transition-colors text-xs"
            >
              Zaxira yaratish
            </button>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="px-6 py-2.5 bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-300 font-bold rounded-xl hover:bg-emerald-200 dark:hover:bg-emerald-900/50 transition-colors text-xs flex items-center gap-1.5"
            >
              <Upload className="w-3.5 h-3.5" /> Fayldan yuklash
            </button>
          </div>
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
                      type="button"
                      onClick={() => void handleDownload(b.id)}
                      className="flex flex-col items-center justify-center gap-1.5 p-2 rounded-xl text-slate-600 dark:text-slate-200 hover:text-brand-600 hover:bg-brand-500/10 transition-colors font-semibold text-xs"
                    >
                      <Download className="w-5 h-5" /> Yuklash
                    </button>
                    <button
                      type="button"
                      onClick={() => setRestoreId(b.id)}
                      className="flex flex-col items-center justify-center gap-1.5 p-2 rounded-xl text-slate-600 dark:text-slate-200 hover:text-green-600 hover:bg-green-500/10 transition-colors font-semibold text-xs"
                    >
                      <RotateCcw className="w-5 h-5" /> Tiklash
                    </button>
                    <button
                      type="button"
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

      {/* Smart Import Preview Modal */}
      {preview && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => !importing && setPreview(null)}
        >
          <div
            className="glass-modal rounded-2xl w-full max-w-lg overflow-hidden shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-5 py-4 border-b border-border/60">
              <div className="min-w-0">
                <h3 className="font-bold text-base text-foreground flex items-center gap-2">
                  <FolderUp className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                  Zaxira faylini tekshirish va tiklash
                </h3>
                <p className="text-[11px] text-muted-foreground truncate mt-0.5">
                  {preview.fileName} · {preview.fileSizeKb} KB
                  {preview.exportedAt ? ` · ${new Date(preview.exportedAt).toLocaleString('uz-UZ')}` : ''}
                </p>
              </div>
              <button
                type="button"
                disabled={importing}
                onClick={() => setPreview(null)}
                aria-label="Yopish"
                className="p-1.5 rounded-lg hover:bg-black/10 dark:hover:bg-white/10"
              >
                <X className="w-4 h-4 text-muted-foreground" />
              </button>
            </div>

            <div className="p-5 space-y-4">
              {preview.institutionName && (
                <div className="text-xs bg-white/40 dark:bg-white/5 border border-border/50 rounded-xl px-3.5 py-2">
                  <span className="text-muted-foreground">Muassasa: </span>
                  <span className="font-bold text-foreground">{preview.institutionName}</span>
                </div>
              )}

              <div className="rounded-xl border border-border/60 overflow-hidden text-xs">
                <div className="grid grid-cols-3 bg-muted/60 px-3.5 py-2 font-bold text-muted-foreground">
                  <span>Bo&apos;lim</span>
                  <span className="text-center">Hozirgi</span>
                  <span className="text-center text-emerald-700 dark:text-emerald-300">Yangi fayl</span>
                </div>
                {[
                  ["O'qituvchilar", liveStats.teachers, preview.teachers],
                  ['Guruhlar', liveStats.groups, preview.groups],
                  ['Fanlar / Modullar', liveStats.subjects, preview.subjects],
                  ['Darslar', liveStats.lessons, preview.lessons],
                  ['Jadval yozuvlari', liveStats.timetable, preview.timetable],
                  ['Saqlangan jadvallar', liveStats.savedTimetables, preview.savedTimetables],
                ].map(([label, cur, nxt]) => (
                  <div
                    key={String(label)}
                    className="grid grid-cols-3 px-3.5 py-2 border-t border-border/40 items-center"
                  >
                    <span className="text-foreground font-medium">{label}</span>
                    <span className="text-center tabular-nums text-muted-foreground">{cur}</span>
                    <span className="text-center tabular-nums font-bold text-emerald-700 dark:text-emerald-300">
                      {nxt}
                    </span>
                  </div>
                ))}
              </div>

              {previewHasFewerData && (
                <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-900/25 border border-amber-300 dark:border-amber-700 text-xs text-amber-900 dark:text-amber-200 flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
                  <span>
                    Diqqat: tanlangan faylda hozirgi kompyuterga qaraganda kamroq ma&apos;lumot bor! Davom etsangiz ham oldingi holat Xavfsizlik zaxirasida saqlanib qoladi.
                  </span>
                </div>
              )}

              <p className="text-[11px] text-muted-foreground flex items-center gap-1.5">
                <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                Hozirgi ma&apos;lumotlaringiz avtomatik Xavfsizlik zaxirasida saqlanadi — xohlagan payt ortga qaytishingiz mumkin.
              </p>

              <div className="flex items-center justify-end gap-2.5 pt-1">
                <button
                  type="button"
                  disabled={importing}
                  onClick={() => setPreview(null)}
                  className="px-4 py-2 rounded-xl border border-border/60 text-xs font-semibold hover:bg-muted transition-colors"
                >
                  Bekor qilish
                </button>
                <button
                  type="button"
                  disabled={importing}
                  onClick={() => void handleConfirmImport()}
                  className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold transition-colors disabled:opacity-60"
                >
                  {importing ? 'Tiklanmoqda...' : 'Tasdiqlash va tiklash'}
                </button>
              </div>
            </div>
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
        message="Hozirgi barcha darslar, o'qituvchilar, saqlangan jadvallar va asosiy jadval shu zaxira bilan almashtiriladi (oldingi holat avtomatik xavfsizlik nusxasida saqlanadi). Davom etasizmi?"
      />
    </div>
  );
}
