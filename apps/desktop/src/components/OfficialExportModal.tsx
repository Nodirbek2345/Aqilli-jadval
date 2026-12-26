import { useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useShallow } from 'zustand/react/shallow';
import { X, FileSpreadsheet, Printer, Image as ImageIcon, Loader2, RotateCcw } from 'lucide-react';
import { invoke } from '@tauri-apps/api/core';
import { save } from '@tauri-apps/plugin-dialog';
import { writeFile } from '@tauri-apps/plugin-fs';
import { toPng } from 'html-to-image';
import { useDataStore } from '../stores/useDataStore';
import { DEFAULT_HEADER, buildScheduleDoc, resolveExportHeader } from '../lib/scheduleDoc';
import { getNormalizedPairSlots } from '../lib/scheduleConfig';
import { ScheduleSheet } from './ScheduleSheet';

const dataUrlToBytes = (dataUrl: string): Uint8Array => {
  const base64 = dataUrl.split(',')[1] || '';
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
};

export const sheetToPng = (sheet: HTMLElement) =>
  toPng(sheet, { pixelRatio: 2, backgroundColor: '#fff', style: { margin: '0' } });

export function OfficialExportModal({
  isOpen,
  onClose,
}: {
  isOpen: boolean;
  onClose: () => void;
}) {
  const store = useDataStore(
    useShallow((s) => ({
      groups: s.groups,
      lessons: s.lessons,
      teachers: s.teachers,
      subjects: s.subjects,
      rooms: s.rooms,
      timetable: s.timetable,
      institutionType: s.institutionType,
      pairSlots: s.pairSlots,
      shiftPairSlots: s.shiftPairSlots,
      groupPairSlots: s.groupPairSlots,
      exportHeader: s.exportHeader,
      setExportHeader: s.setExportHeader,
    }))
  );

  const [scope, setScope] = useState<'ALL' | string>('ALL');
  const [busy, setBusy] = useState<string | null>(null);
  const previewRef = useRef<HTMLDivElement>(null);

  const effectiveHeader = useMemo(
    () => resolveExportHeader(store.exportHeader),
    [store.exportHeader]
  );

  const doc = useMemo(
    () =>
      buildScheduleDoc({
        groups: store.groups,
        lessons: store.lessons,
        teachers: store.teachers,
        subjects: store.subjects,
        rooms: store.rooms,
        timetable: store.timetable,
        header: effectiveHeader,
        institutionType: store.institutionType,
        targetGroupId: scope === 'ALL' ? undefined : scope,
        minPairs: getNormalizedPairSlots(store.pairSlots).length,
        pairSlots: store.pairSlots,
        shiftPairSlots: store.shiftPairSlots,
        groupPairSlots: store.groupPairSlots,
      }),
    [
      store.groups,
      store.lessons,
      store.teachers,
      store.subjects,
      store.rooms,
      store.timetable,
      effectiveHeader,
      store.institutionType,
      store.pairSlots,
      store.shiftPairSlots,
      store.groupPairSlots,
      scope,
    ]
  );

  const flatGroups = useMemo(() => doc.sheets.flatMap((s) => s.groups), [doc]);

  if (!isOpen) return null;

  const handleExportXlsx = async () => {
    setBusy('xlsx');
    try {
      const path = await save({
        defaultPath: 'jadval-namunaviy.xlsx',
        filters: [{ name: 'Excel', extensions: ['xlsx'] }],
      });
      if (!path) return;
      await invoke('export_schedule_xlsx', { doc, path });
      alert(
        `Namunaviy Excel fayl saqlandi! (${doc.sheets.length} ta kurs varag‘i, ${flatGroups.length} ta guruh beti)`
      );
    } catch (err: any) {
      alert('Excel eksportda xatolik:\n' + (err?.message || String(err)));
    } finally {
      setBusy(null);
    }
  };

  const handlePrintPdf = () => {
    document.body.classList.add('official-print-mode');
    const cleanup = () => {
      document.body.classList.remove('official-print-mode');
      window.removeEventListener('afterprint', cleanup);
    };
    window.addEventListener('afterprint', cleanup);
    setTimeout(() => {
      window.print();
      // Fallback cleanup for environments where afterprint does not fire
      setTimeout(cleanup, 1500);
    }, 60);
  };

  const handleExportPng = async () => {
    if (!previewRef.current) return;
    setBusy('png');
    try {
      const selectedGroup =
        scope !== 'ALL' ? store.groups.find((g) => g.id === scope)?.name : undefined;
      const safeGroup = selectedGroup
        ? selectedGroup.replace(/[\\/?*[\]:]/g, '-')
        : 'barcha';
      const path = await save({
        defaultPath: `jadval-${safeGroup}.png`,
        filters: [{ name: 'PNG Image', extensions: ['png'] }],
      });
      if (!path) return;

      // Capture the full .schedule-sheet block (header + table + footer) for crisp single-group Telegram PNG
      const target =
        flatGroups.length === 1
          ? (previewRef.current.querySelector('.schedule-sheet') as HTMLElement | null) ||
            previewRef.current
          : previewRef.current;

      const dataUrl = await sheetToPng(target);
      await writeFile(path, dataUrlToBytes(dataUrl));
      alert('PNG rasm muvaffaqiyatli saqlandi! (Tepa yozuvlar va imzo bilan)');
    } catch (err: any) {
      alert('PNG eksportda xatolik:\n' + (err?.message || String(err)));
    } finally {
      setBusy(null);
    }
  };

  return (
    <>
      <div
        className="fixed inset-0 bg-slate-950/55 backdrop-blur-sm z-50 flex items-center justify-center p-4 no-print"
        onClick={onClose}
      >
        <div
          className="glass-modal rounded-2xl w-full max-w-6xl h-[92vh] flex flex-col overflow-hidden"
          onClick={(e) => e.stopPropagation()}
        >
          {/* Header */}
          <div className="flex items-center justify-between px-5 py-3.5 border-b border-border/60 bg-white/15 dark:bg-white/5 shrink-0">
            <div>
              <h3 className="font-bold text-base text-slate-900 dark:text-white">
                Namunaviy Eksport (A4 portrait · Times New Roman · Telegram PNG)
              </h3>
              <p className="text-xs text-slate-500">
                Bitta ScheduleDoc modelidan Excel, PDF/Print va PNG chiziladi ({doc.sheets.length} varaq,{' '}
                {flatGroups.length} guruh)
              </p>
            </div>
            <button onClick={onClose} className="p-1.5 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg">
              <X className="w-5 h-5 text-slate-500" />
            </button>
          </div>

          <div className="flex-1 flex flex-col lg:flex-row min-h-0 overflow-hidden">
            {/* Controls sidebar */}
            <div className="w-full lg:w-80 border-b lg:border-b-0 lg:border-r border-slate-200 dark:border-slate-800 p-4 space-y-3.5 overflow-y-auto shrink-0">
              <div>
                <label className="block text-xs font-semibold mb-1">Guruhlar ko&apos;lami</label>
                <select
                  value={scope}
                  onChange={(e) => setScope(e.target.value)}
                  className="w-full px-3 py-2 text-xs border rounded-lg bg-background"
                >
                  <option value="ALL">Barcha guruhlar ({store.groups.length} ta)</option>
                  {store.groups.map((g) => (
                    <option key={g.id} value={g.id}>
                      {g.name} ({g.grade}-kurs/sinf)
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex items-center justify-between pt-1">
                <span className="text-xs font-bold text-slate-700 dark:text-slate-200">
                  Tepa yozuvlar va imzo (majburiy)
                </span>
                <button
                  type="button"
                  onClick={() => store.setExportHeader(DEFAULT_HEADER)}
                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-brand-600 hover:underline"
                >
                  <RotateCcw className="w-3 h-3" /> Standart
                </button>
              </div>

              <div>
                <label className="block text-xs font-semibold mb-1">Direktor satri</label>
                <textarea
                  rows={2}
                  value={effectiveHeader.directorLine}
                  onChange={(e) => store.setExportHeader({ directorLine: e.target.value })}
                  className="w-full px-2.5 py-1.5 text-xs border rounded-lg bg-background"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold mb-1">Sana satri</label>
                <input
                  type="text"
                  value={effectiveHeader.dateLine}
                  onChange={(e) => store.setExportHeader({ dateLine: e.target.value })}
                  className="w-full px-2.5 py-1.5 text-xs border rounded-lg bg-background"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold mb-1">Metodist / bo‘lim boshlig‘i lavozimi</label>
                <input
                  type="text"
                  value={effectiveHeader.methodistTitle}
                  onChange={(e) => store.setExportHeader({ methodistTitle: e.target.value })}
                  className="w-full px-2.5 py-1.5 text-xs border rounded-lg bg-background"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold mb-1">Metodist ismi</label>
                <input
                  type="text"
                  value={effectiveHeader.methodistName}
                  onChange={(e) => store.setExportHeader({ methodistName: e.target.value })}
                  className="w-full px-2.5 py-1.5 text-xs border rounded-lg bg-background"
                />
              </div>

              <div className="pt-2 space-y-2">
                <button
                  type="button"
                  onClick={handleExportXlsx}
                  disabled={!!busy || flatGroups.length === 0}
                  className="w-full flex items-center justify-center gap-2 px-4 py-2.5 bg-green-600 hover:bg-green-700 text-white rounded-lg text-xs font-bold disabled:opacity-50"
                >
                  {busy === 'xlsx' ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <FileSpreadsheet className="w-4 h-4" />
                  )}
                  Namunaviy Excel (.xlsx)
                </button>
                <button
                  type="button"
                  onClick={handlePrintPdf}
                  disabled={!!busy || flatGroups.length === 0}
                  className="w-full flex items-center justify-center gap-2 px-4 py-2.5 bg-brand-600 hover:bg-brand-700 text-white rounded-lg text-xs font-bold disabled:opacity-50"
                >
                  <Printer className="w-4 h-4" /> PDF / Chop etish (A4 Portrait)
                </button>
                <button
                  type="button"
                  onClick={handleExportPng}
                  disabled={!!busy || flatGroups.length === 0}
                  className="w-full flex items-center justify-center gap-2 px-4 py-2.5 bg-sky-600 hover:bg-sky-700 text-white rounded-lg text-xs font-bold disabled:opacity-50"
                >
                  {busy === 'png' ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <ImageIcon className="w-4 h-4" />
                  )}
                  Rasm (PNG — Telegram uchun)
                </button>
              </div>
            </div>

            {/* Live A4 Preview */}
            <div className="flex-1 overflow-auto bg-slate-900/15 dark:bg-slate-950/55 p-6">
              <div ref={previewRef} data-solid="true" className="flex flex-col gap-6 items-center bg-white py-4 px-2 mx-auto w-fit shadow-lg">
                {flatGroups.map((g, idx) => (
                  <div key={`${g.title}-${idx}`} className="shadow-sm border border-slate-300 bg-white p-4">
                    <ScheduleSheet group={g} header={doc.header} />
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Dedicated clean print portal (only visible when body.official-print-mode is active) */}
      {createPortal(
        <div className="official-print-portal">
          {flatGroups.map((g, idx) => (
            <ScheduleSheet key={`print-${g.title}-${idx}`} group={g} header={doc.header} />
          ))}
        </div>,
        document.body
      )}
    </>
  );
}
