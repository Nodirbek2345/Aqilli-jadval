import { useMemo, useState, useRef } from 'react';
import { useShallow } from 'zustand/react/shallow';
import {
  Upload,
  CheckCircle,
  AlertCircle,
  FileCode2,
  FileSpreadsheet,
  Download,
  Loader2,
  X,
  AlertTriangle,
  History,
  Trash2,
  Clock,
  FileJson,
} from 'lucide-react';
import { invoke } from '@tauri-apps/api/core';
import { open, save } from '@tauri-apps/plugin-dialog';
import { XMLParser } from 'fast-xml-parser';
import { useDataStore, type ImportBatch } from '../../stores/useDataStore';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import {
  parseExcelWorkbook,
  type ExcelWorkbookData,
  type ParsedExcelImport,
} from '../../lib/excelImport';

const TIME_PRESETS: { label: string; ms: number }[] = [
  { label: '1 daqiqa', ms: 60 * 1000 },
  { label: '5 daqiqa', ms: 5 * 60 * 1000 },
  { label: '15 daqiqa', ms: 15 * 60 * 1000 },
  { label: '1 soat', ms: 60 * 60 * 1000 },
  { label: '24 soat', ms: 24 * 60 * 60 * 1000 },
];

function formatRelativeUz(iso: string): string {
  const diffMs = Date.now() - new Date(iso).getTime();
  if (Number.isNaN(diffMs) || diffMs < 0) return 'Hozirgina';
  const sec = Math.floor(diffMs / 1000);
  if (sec < 60) return `${Math.max(1, sec)} soniya oldin`;
  const min = Math.floor(sec / 60);
  if (min < 60) return `${min} daqiqa oldin`;
  const hrs = Math.floor(min / 60);
  if (hrs < 24) return `${hrs} soat oldin`;
  const days = Math.floor(hrs / 24);
  return `${days} kun oldin`;
}

function toLocalDatetimeValue(ms: number): string {
  const d = new Date(ms);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

const uniqueId = () => Math.random().toString(36).substring(2, 9) + Date.now().toString(36);

const EXCEL_EXTENSIONS = ['.xlsx', '.xls', '.xlsm', '.xlsb', '.ods'];
const isExcelFile = (name: string) =>
  EXCEL_EXTENSIONS.some((ext) => name.toLowerCase().endsWith(ext));

export function ImportPage() {
  const {
    teachers,
    groups,
    subjects,
    rooms,
    lessons,
    importHistory,
    importData,
    applyExcelImport,
    removeImportBatch,
    removeAddedSince,
  } = useDataStore(
    useShallow((s) => ({
      teachers: s.teachers,
      groups: s.groups,
      subjects: s.subjects,
      rooms: s.rooms,
      lessons: s.lessons,
      importHistory: s.importHistory,
      importData: s.importData,
      applyExcelImport: s.applyExcelImport,
      removeImportBatch: s.removeImportBatch,
      removeAddedSince: s.removeAddedSince,
    }))
  );
  const [status, setStatus] = useState<'idle' | 'success' | 'error'>('idle');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [excelPreview, setExcelPreview] = useState<ParsedExcelImport | null>(null);
  const [replaceTimetable, setReplaceTimetable] = useState(true);
  const [pendingRemoveBatch, setPendingRemoveBatch] = useState<ImportBatch | null>(null);
  const [selectedCutoffIso, setSelectedCutoffIso] = useState<string>('');
  const [customDatetime, setCustomDatetime] = useState<string>(() =>
    toLocalDatetimeValue(Date.now() - 60 * 60 * 1000)
  );
  const [confirmTimeRemove, setConfirmTimeRemove] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const timePreview = useMemo(() => {
    if (!selectedCutoffIso) return null;
    const cutoffMs = new Date(selectedCutoffIso).getTime();
    if (Number.isNaN(cutoffMs)) return null;
    const isAfter = (iso?: string) => {
      if (!iso) return false;
      const ms = new Date(iso).getTime();
      return !Number.isNaN(ms) && ms >= cutoffMs;
    };
    const batches = importHistory.filter((b) => isAfter(b.importedAt));
    const tIds = new Set(teachers.filter((x) => isAfter(x.createdAt)).map((x) => x.id));
    const gIds = new Set(groups.filter((x) => isAfter(x.createdAt)).map((x) => x.id));
    const sIds = new Set(subjects.filter((x) => isAfter(x.createdAt)).map((x) => x.id));
    const rIds = new Set(rooms.filter((x) => isAfter(x.createdAt)).map((x) => x.id));
    const lIds = new Set(lessons.filter((x) => isAfter(x.createdAt)).map((x) => x.id));
    let ttCount = 0;
    for (const b of batches) {
      b.teacherIds.forEach((id) => tIds.add(id));
      b.groupIds.forEach((id) => gIds.add(id));
      b.subjectIds.forEach((id) => sIds.add(id));
      b.roomIds.forEach((id) => rIds.add(id));
      b.lessonIds.forEach((id) => lIds.add(id));
      ttCount += b.timetableIds.length;
    }
    const total = batches.length + tIds.size + gIds.size + sIds.size + rIds.size + lIds.size + ttCount;
    return {
      batches: batches.length,
      teachers: tIds.size,
      groups: gIds.size,
      subjects: sIds.size,
      rooms: rIds.size,
      lessons: lIds.size,
      timetable: ttCount,
      total,
    };
  }, [selectedCutoffIso, importHistory, teachers, groups, subjects, rooms, lessons]);

  const openExcelPreview = (wb: ExcelWorkbookData) => {
    const state = useDataStore.getState();
    const parsed = parseExcelWorkbook(wb, {
      teachers: state.teachers,
      groups: state.groups,
      subjects: state.subjects,
      rooms: state.rooms,
      lessons: state.lessons,
    });

    const totalFound =
      parsed.teachers.length +
      parsed.groups.length +
      parsed.subjects.length +
      parsed.rooms.length +
      parsed.lessons.length +
      parsed.timetable.length;

    if (totalFound === 0) {
      const warnText =
        parsed.warnings.length > 0
          ? parsed.warnings.join(' ')
          : "Excel faylidan mos ma'lumot topilmadi. Shablon (.xlsx) dan foydalanib ko'ring.";
      setMessage(warnText);
      setStatus('error');
      return;
    }

    setReplaceTimetable(parsed.hasSchedule);
    setExcelPreview(parsed);
    setStatus('idle');
  };

  const handleExcelNativePick = async () => {
    setBusy(true);
    try {
      const selected = await open({
        multiple: false,
        filters: [
          {
            name: 'Excel / Jadval',
            extensions: ['xlsx', 'xls', 'xlsm', 'xlsb', 'ods'],
          },
        ],
      });
      if (!selected || Array.isArray(selected)) return;
      const wb = await invoke<ExcelWorkbookData>('parse_excel_file', { path: selected });
      openExcelPreview(wb);
    } catch (err) {
      // Fallback to standard file input when running outside Tauri dialog context
      const errMsg = typeof err === 'string' ? err : err instanceof Error ? err.message : '';
      if (errMsg.toLowerCase().includes('not allowed') || errMsg.toLowerCase().includes('__tauri')) {
        fileRef.current?.setAttribute('accept', EXCEL_EXTENSIONS.join(','));
        fileRef.current?.click();
      } else {
        setMessage(errMsg || "Excel faylini o'qishda xatolik yuz berdi");
        setStatus('error');
      }
    } finally {
      setBusy(false);
    }
  };

  const handleDownloadTemplate = async () => {
    setBusy(true);
    try {
      const path = await save({
        defaultPath: 'aqlli-jadval-shablon.xlsx',
        filters: [{ name: 'Excel', extensions: ['xlsx'] }],
      });
      if (!path) return;
      await invoke('export_excel_template', { path });
      setMessage("Excel shabloni muvaffaqiyatli saqlandi! Uni to'ldirib shu yerdan yuklang.");
      setStatus('success');
    } catch (err) {
      const msg = typeof err === 'string' ? err : err instanceof Error ? err.message : "Shablon yaratib bo'lmadi";
      setMessage(msg);
      setStatus('error');
    } finally {
      setBusy(false);
    }
  };

  const confirmExcelImport = () => {
    if (!excelPreview) return;
    applyExcelImport(
      {
        teachers: excelPreview.teachers,
        groups: excelPreview.groups,
        subjects: excelPreview.subjects,
        rooms: excelPreview.rooms,
        lessons: excelPreview.lessons,
        timetable: excelPreview.timetable,
        replaceTimetable,
      },
      { fileName: excelPreview.fileName, source: 'excel' }
    );

    const parts: string[] = [];
    if (excelPreview.teachers.length) parts.push(`${excelPreview.teachers.length} o'qituvchi`);
    if (excelPreview.groups.length) parts.push(`${excelPreview.groups.length} guruh`);
    if (excelPreview.subjects.length) parts.push(`${excelPreview.subjects.length} fan`);
    if (excelPreview.rooms.length) parts.push(`${excelPreview.rooms.length} xona`);
    if (excelPreview.lessons.length) parts.push(`${excelPreview.lessons.length} ta dars`);
    if (excelPreview.timetable.length) parts.push(`${excelPreview.timetable.length} ta jadval katagi`);

    setMessage(`Excel (${excelPreview.fileName}) muvaffaqiyatli yuklandi: ${parts.join(', ')}`);
    setStatus('success');
    setExcelPreview(null);
  };

  const handleFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const lowerName = file.name.toLowerCase();

    try {
      const buffer = await file.arrayBuffer();
      const rawBytes = new Uint8Array(buffer);

      if (isExcelFile(lowerName)) {
        setBusy(true);
        try {
          const wb = await invoke<ExcelWorkbookData>('parse_excel_bytes', {
            fileName: file.name,
            bytes: Array.from(rawBytes),
          });
          openExcelPreview(wb);
        } finally {
          setBusy(false);
        }
        if (fileRef.current) fileRef.current.value = '';
        return;
      }

      // Detect encoding from raw bytes BEFORE decoding
      let peekStr = '';
      for (let i = 0; i < Math.min(rawBytes.length, 500); i++) {
        peekStr += String.fromCharCode(rawBytes[i]);
      }

      let encoding = 'utf-8';
      if (rawBytes[0] === 0xFF && rawBytes[1] === 0xFE) {
        encoding = 'utf-16le';
      } else if (rawBytes[0] === 0xFE && rawBytes[1] === 0xFF) {
        encoding = 'utf-16be';
      } else if (rawBytes[0] === 0xEF && rawBytes[1] === 0xBB && rawBytes[2] === 0xBF) {
        encoding = 'utf-8';
      } else {
        const encodingMatch = peekStr.match(/encoding\s*=\s*["']([^"']+)["']/i);
        if (encodingMatch) {
          const declaredEncoding = encodingMatch[1].toLowerCase();
          const encodingMap: Record<string, string> = {
            'windows-1251': 'windows-1251',
            'cp1251': 'windows-1251',
            'win-1251': 'windows-1251',
            'iso-8859-5': 'iso-8859-5',
            'koi8-r': 'koi8-r',
            'koi8-u': 'koi8-u',
            'utf-8': 'utf-8',
          };
          encoding = encodingMap[declaredEncoding] || declaredEncoding;
        } else {
          let cyrillicCount = 0;
          let invalidUtf8 = false;
          for (let i = 0; i < Math.min(rawBytes.length, 2000); i++) {
            const b = rawBytes[i];
            if (b >= 0xC0 && b <= 0xFF) cyrillicCount++;
            if (b > 0x7F && b < 0xC0 && (i === 0 || rawBytes[i - 1] < 0xC0)) invalidUtf8 = true;
          }
          if (cyrillicCount > 10 && invalidUtf8) {
            encoding = 'windows-1251';
          }
        }
      }

      const text = new TextDecoder(encoding).decode(buffer);

      if (lowerName.endsWith('.xml') || lowerName.endsWith('.roz')) {
        let jsonObj: any = null;
        let isRozError = false;

        try {
          const parser = new XMLParser({ ignoreAttributes: false, attributeNamePrefix: '' });
          jsonObj = parser.parse(text);
          if (!jsonObj || !jsonObj.timetable) {
            isRozError = true;
          }
        } catch {
          isRozError = true;
        }

        if (isRozError) {
          if (lowerName.endsWith('.roz')) {
            throw new Error(
              "Siz aSc dasturining maxsus yopiq (.roz) faylini yukladingiz. Buni to'g'ridan to'g'ri o'qish imkonsiz. Iltimos, aSc dasturida: 'Файл -> Экспорт -> aSc Timetables XML' ni bosib, chiqqan XML faylni yuklang!"
            );
          } else {
            throw new Error('Bu aSc Timetables XML fayli emas!');
          }
        }

        const data = jsonObj.timetable;
        const toArray = (obj: any) => {
          if (!obj) return [];
          return Array.isArray(obj) ? obj : [obj];
        };

        const importedSubjects: any[] = [];
        const importedTeachers: any[] = [];
        const importedGroups: any[] = [];
        const importedRooms: any[] = [];

        if (data.subjects?.subject) {
          toArray(data.subjects.subject).forEach((s: any) => {
            importedSubjects.push({
              id: s.id ? String(s.id) : uniqueId(),
              name: s.name || s.short || "Noma'lum fan",
              shortName: s.short || s.name || '',
              weeklyHours: 2,
              type: 'academic',
              color: s.color || '',
            });
          });
        }

        if (data.teachers?.teacher) {
          toArray(data.teachers.teacher).forEach((t: any) => {
            const firstName = t.firstname || '';
            const lastName = t.lastname || '';
            let fullName = t.name || t.short || `${firstName} ${lastName}`.trim();
            if (!fullName) fullName = "Noma'lum o'qituvchi";

            importedTeachers.push({
              id: t.id ? String(t.id) : uniqueId(),
              name: fullName,
              phone: t.mobile || t.phone || '',
              email: t.email || '',
              subjects: [],
              maxHoursPerWeek: 36,
            });
          });
        }

        if (data.classes?.class) {
          toArray(data.classes.class).forEach((c: any) => {
            importedGroups.push({
              id: c.id ? String(c.id) : uniqueId(),
              name: c.name || c.short || "Noma'lum sinf",
              studentCount: parseInt(c.studentcount) || 30,
              shift: 1,
              grade: 1,
            });
          });
        }

        if (data.classrooms?.classroom) {
          toArray(data.classrooms.classroom).forEach((r: any) => {
            importedRooms.push({
              id: r.id ? String(r.id) : uniqueId(),
              name: r.name || r.short || "Noma'lum xona",
              capacity: parseInt(r.capacity) || 30,
              type: 'classroom',
              building: r.buildingid || '',
            });
          });
        }

        const importedLessons: any[] = [];
        if (data.lessons?.lesson) {
          toArray(data.lessons.lesson).forEach((l: any) => {
            const teacherIds = l.teacherids
              ? String(l.teacherids)
                  .split(',')
                  .map((s) => s.trim())
                  .filter(Boolean)
              : [];
            const groupIds = l.classids
              ? String(l.classids)
                  .split(',')
                  .map((s) => s.trim())
                  .filter(Boolean)
              : [];
            const subjectId = l.subjectid ? String(l.subjectid) : '';

            if (subjectId && groupIds.length > 0) {
              groupIds.forEach((gId: string) => {
                importedLessons.push({
                  id: uniqueId(),
                  subjectId,
                  teacherIds,
                  groupId: gId,
                  weeklyHours: parseInt(l.periodsperweek) || 2,
                });
              });
            }
          });
        }

        const finalData: any = {};
        if (importedSubjects.length > 0) finalData.subjects = importedSubjects;
        if (importedTeachers.length > 0) finalData.teachers = importedTeachers;
        if (importedGroups.length > 0) finalData.groups = importedGroups;
        if (importedRooms.length > 0) finalData.rooms = importedRooms;
        if (importedLessons.length > 0) finalData.lessons = importedLessons;

        importData(finalData, { fileName: file.name, source: 'xml' });

        const counts = [];
        if (importedTeachers.length) counts.push(`${importedTeachers.length} o'qituvchi`);
        if (importedGroups.length) counts.push(`${importedGroups.length} guruh`);
        if (importedSubjects.length) counts.push(`${importedSubjects.length} fan`);
        if (importedRooms.length) counts.push(`${importedRooms.length} xona`);
        if (importedLessons.length) counts.push(`${importedLessons.length} ta dars`);

        setMessage(`aSc Timetables ma'lumotlari yuklandi: ${counts.join(', ')}`);
        setStatus('success');
      } else if (lowerName.endsWith('.json')) {
        const data = JSON.parse(text);
        importData(data, { fileName: file.name, source: 'json' });
        const counts = [];
        if (data.teachers?.length) counts.push(`${data.teachers.length} o'qituvchi`);
        if (data.groups?.length) counts.push(`${data.groups.length} guruh`);
        if (data.subjects?.length) counts.push(`${data.subjects.length} fan`);
        if (data.rooms?.length) counts.push(`${data.rooms.length} xona`);
        setMessage(`Muvaffaqiyatli import qilindi: ${counts.join(', ')}`);
        setStatus('success');
      } else if (lowerName.endsWith('.csv')) {
        const lines = text.trim().split('\n');
        if (lines.length < 2) throw new Error("Fayl bo'sh");
        const headers = lines[0].split(',').map((h) => h.trim().toLowerCase());
        const items = lines.slice(1).map((line) => {
          const values = line.split(',').map((v) => v.trim());
          const obj: Record<string, string> = {};
          headers.forEach((h, i) => {
            obj[h] = values[i] || '';
          });
          return obj;
        });

        if (headers.includes('name') && headers.includes('phone')) {
          importData(
            {
              teachers: items.map((r) => ({
                name: r.name,
                phone: r.phone || '',
                email: r.email || '',
                subjects: [],
                maxHoursPerWeek: Number(r.maxhours) || 18,
              })),
            },
            { fileName: file.name, source: 'csv' }
          );
          setMessage(`${items.length} ta o'qituvchi import qilindi!`);
        } else if (headers.includes('name') && headers.includes('studentcount')) {
          importData(
            {
              groups: items.map((r) => ({
                name: r.name,
                studentCount: Number(r.studentcount) || 30,
                shift: Number(r.shift) || 1,
                grade: Number(r.grade) || 1,
              })),
            },
            { fileName: file.name, source: 'csv' }
          );
          setMessage(`${items.length} ta guruh import qilindi!`);
        } else if (headers.includes('name') && headers.includes('weeklyhours')) {
          importData(
            {
              subjects: items.map((r) => ({
                name: r.name,
                shortName: r.shortname || '',
                weeklyHours: Number(r.weeklyhours) || 2,
                type: (r.type as 'academic') || 'academic',
                color: '',
              })),
            },
            { fileName: file.name, source: 'csv' }
          );
          setMessage(`${items.length} ta fan import qilindi!`);
        } else if (headers.includes('name') && headers.includes('capacity')) {
          importData(
            {
              rooms: items.map((r) => ({
                name: r.name,
                capacity: Number(r.capacity) || 30,
                type: (r.type as 'classroom') || 'classroom',
                building: r.building || '',
              })),
            },
            { fileName: file.name, source: 'csv' }
          );
          setMessage(`${items.length} ta xona import qilindi!`);
        } else {
          throw new Error("CSV ustunlari tanib bo'lmadi. 'name' ustuni bo'lishi kerak.");
        }
        setStatus('success');
      } else if (lowerName.endsWith('.doc') || lowerName.endsWith('.docx')) {
        throw new Error(
          "Word fayli muvaffaqiyatli qabul qilindi. Ammo Word formatida maxsus standart yo'qligi sababli, jadvalni Excel (.xlsx) ga ko'chirib shu yerdagi Excel bo'limi orqali yuklang."
        );
      } else {
        throw new Error(
          "Faqat .xlsx, .xls, .xlsm, .xlsb, .ods, .xml, .json, .csv, yoki Word fayllar qo'llab-quvvatlanadi"
        );
      }
    } catch (err) {
      setMessage(
        typeof err === 'string'
          ? err
          : err instanceof Error
            ? err.message
            : "Faylni o'qishda xatolik yuz berdi"
      );
      setStatus('error');
    }

    if (fileRef.current) fileRef.current.value = '';
  };

  return (
    <div className="h-full flex flex-col gap-6 max-w-6xl mx-auto w-full relative">
      <div>
        <h2 className="text-3xl font-bold flex items-center gap-3">
          <Upload className="w-8 h-8 text-brand-600" /> Ma&apos;lumotlarni Import qilish
        </h2>
        <p className="text-muted-foreground mt-2 text-lg">
          Mavjud dars jadvali ma&apos;lumotlarini Excel, aSc XML, JSON yoki CSV orqali tez yuklang
        </p>
      </div>

      {status !== 'idle' && (
        <div
          className={`flex items-center gap-4 p-5 rounded-2xl border shadow-sm animate-in slide-in-from-top-4 ${
            status === 'success'
              ? 'bg-green-50 dark:bg-green-900/20 border-green-200 dark:border-green-800 text-green-700 dark:text-green-300'
              : 'bg-red-50 dark:bg-red-900/20 border-red-200 dark:border-red-800 text-red-700 dark:text-red-300'
          }`}
        >
          <div
            className={`p-2 rounded-xl ${
              status === 'success'
                ? 'bg-green-100 dark:bg-green-800/50'
                : 'bg-red-100 dark:bg-red-800/50'
            }`}
          >
            {status === 'success' ? (
              <CheckCircle className="w-6 h-6 shrink-0 text-green-600 dark:text-green-400" />
            ) : (
              <AlertCircle className="w-6 h-6 shrink-0 text-red-600 dark:text-red-400" />
            )}
          </div>
          <span className="text-sm sm:text-base font-medium flex-1">{message}</span>
          <button
            onClick={() => setStatus('idle')}
            className="text-sm font-bold opacity-70 hover:opacity-100 uppercase tracking-wider px-3 py-1.5 hover:bg-black/5 dark:hover:bg-white/10 rounded-lg transition-colors"
          >
            Yopish
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-5">
        {/* Excel Import Section */}
        <div className="bg-gradient-to-br from-emerald-50 to-green-100/40 dark:from-emerald-950/30 dark:to-green-900/10 border border-emerald-200/80 dark:border-emerald-800/60 rounded-2xl p-6 flex flex-col justify-between hover:shadow-md transition-shadow group">
          <div>
            <div className="flex items-center gap-3.5 mb-5">
              <div className="w-14 h-14 bg-white dark:bg-slate-800 rounded-2xl shadow-sm flex items-center justify-center shrink-0 border border-emerald-200 dark:border-emerald-700 group-hover:scale-105 transition-transform duration-300">
                <FileSpreadsheet className="w-7 h-7 text-emerald-600 dark:text-emerald-400" />
              </div>
              <div>
                <h3 className="font-bold text-lg leading-tight text-emerald-950 dark:text-emerald-100">
                  Excel
                </h3>
                <p className="text-emerald-700/80 dark:text-emerald-300/80 mt-0.5 text-xs">
                  .xlsx, .xls, .xlsm, .ods
                </p>
              </div>
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-400 mb-4 leading-relaxed">
              Namunaviy jadval, umumiy jadval yoki o&apos;qituvchi/guruh/fan/xona/dars jadvallarini avtomatik o&apos;qiydi.
            </p>
          </div>

          <div className="space-y-2">
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleExcelNativePick()}
              className="w-full flex items-center justify-center gap-2 py-3 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-xl transition-all shadow-sm disabled:opacity-60 text-sm"
            >
              {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <FileSpreadsheet className="w-4 h-4" />}
              Excel fayl tanlash
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleDownloadTemplate()}
              className="w-full flex items-center justify-center gap-1.5 py-2 border border-emerald-300 dark:border-emerald-700 text-emerald-800 dark:text-emerald-200 bg-white/70 dark:bg-slate-900/50 hover:bg-emerald-100/70 dark:hover:bg-emerald-900/30 font-semibold rounded-xl text-xs transition-colors disabled:opacity-60"
            >
              <Download className="w-3.5 h-3.5" />
              Shablon yuklab olish (.xlsx)
            </button>
          </div>
        </div>

        {/* aSc Import Section */}
        <div className="bg-gradient-to-br from-brand-50 to-brand-100/40 dark:from-brand-900/20 dark:to-brand-800/10 border border-brand-200/60 dark:border-brand-800/50 rounded-2xl p-6 flex flex-col justify-between group hover:shadow-md transition-shadow">
          <div>
            <div className="flex items-center gap-3.5 mb-5">
              <div className="w-14 h-14 bg-white dark:bg-slate-800 rounded-2xl shadow-sm flex items-center justify-center shrink-0 border border-brand-100 dark:border-slate-700 group-hover:scale-105 transition-transform duration-300">
                <span className="font-extrabold text-brand-600 text-xl tracking-tight">aSc</span>
              </div>
              <div>
                <h3 className="font-bold text-lg leading-tight">aSc Timetables</h3>
                <p className="text-muted-foreground mt-0.5 text-xs">XML formatida eksport qiling</p>
              </div>
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-400 mb-4 leading-relaxed">
              aSc Timetables dasturidan eksport qilingan `.xml` faylni UTF-8/CP1251 da o&apos;qiydi.
            </p>
          </div>

          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              fileRef.current?.setAttribute('accept', '.xml,.roz');
              fileRef.current?.click();
            }}
            className="w-full flex items-center justify-center gap-2 py-3 bg-gradient-to-r from-brand-600 to-indigo-600 text-white font-bold rounded-xl hover:from-brand-700 hover:to-indigo-700 transition-all shadow-sm text-sm"
          >
            <FileCode2 className="w-4 h-4" /> XML Tanlash
          </button>
        </div>

        {/* Standard Import Section */}
        <div className="bg-card border border-slate-200 dark:border-slate-800 rounded-2xl p-6 flex flex-col justify-between hover:shadow-md transition-shadow group">
          <div>
            <div className="flex items-center gap-3.5 mb-5">
              <div className="w-14 h-14 bg-slate-100 dark:bg-slate-800/80 rounded-2xl flex items-center justify-center shrink-0 border border-slate-200 dark:border-slate-700 group-hover:scale-105 transition-transform duration-300">
                <Upload className="w-6 h-6 text-slate-500 dark:text-slate-400" />
              </div>
              <div>
                <h3 className="font-bold text-lg leading-tight">Standart Import</h3>
                <p className="text-muted-foreground mt-0.5 text-xs">JSON / CSV fayl yuklang</p>
              </div>
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-400 mb-4 leading-relaxed">
              Zaxira `.json` yoki ustunli `.csv` jadvallarni to&apos;g&apos;ridan-to&apos;g&apos;ri yuklash.
            </p>
          </div>

          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              fileRef.current?.setAttribute('accept', '.json,.csv');
              fileRef.current?.click();
            }}
            className="w-full flex items-center justify-center gap-2 py-3 border-2 border-dashed border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 font-bold rounded-xl hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-all text-sm"
          >
            Fayl tanlash
          </button>
        </div>

        {/* Word Import Section */}
        <div className="bg-blue-50/50 dark:bg-blue-900/10 border border-blue-200/60 dark:border-blue-800/50 rounded-2xl p-6 flex flex-col justify-between hover:shadow-md transition-shadow group">
          <div>
            <div className="flex items-center gap-3.5 mb-5">
              <div className="w-14 h-14 bg-blue-100 dark:bg-blue-800/80 rounded-2xl flex items-center justify-center shrink-0 border border-blue-200 dark:border-blue-700 group-hover:scale-105 transition-transform duration-300">
                <div className="font-extrabold text-blue-600 dark:text-blue-200 text-2xl tracking-tight">
                  W
                </div>
              </div>
              <div>
                <h3 className="font-bold text-lg leading-tight text-blue-900 dark:text-blue-100">
                  Word orqali
                </h3>
                <p className="text-blue-600/70 dark:text-blue-400/70 mt-0.5 text-xs">
                  DOC, DOCX jadvallari
                </p>
              </div>
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-400 mb-4 leading-relaxed">
              Word jadvallarini Excel (.xlsx) ga nusxalab yuklash tavsiya etiladi.
            </p>
          </div>

          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              fileRef.current?.setAttribute('accept', '.doc,.docx');
              fileRef.current?.click();
            }}
            className="w-full flex items-center justify-center gap-2 py-3 bg-white dark:bg-slate-800 border-2 border-blue-200 dark:border-blue-800 text-blue-700 dark:text-blue-300 font-bold rounded-xl hover:bg-blue-50 dark:hover:bg-blue-900/20 transition-all text-sm"
          >
            Word fayl tanlash
          </button>
        </div>
      </div>

      {/* Excel Preview & Confirm Modal */}
      {excelPreview && (
        <div
          className="fixed inset-0 bg-slate-950/50 backdrop-blur-sm z-50 flex items-center justify-center p-4"
          onClick={() => setExcelPreview(null)}
        >
          <div
            className="glass-modal rounded-2xl w-full max-w-xl max-h-[88vh] flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-5 py-4 border-b border-border/60 bg-emerald-500/10">
              <div className="flex items-center gap-2.5 min-w-0">
                <FileSpreadsheet className="w-5 h-5 text-emerald-600 shrink-0" />
                <div className="min-w-0">
                  <h3 className="font-bold text-base text-slate-900 dark:text-white truncate">
                    Excel importni tasdiqlash
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                    {excelPreview.fileName}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setExcelPreview(null)}
                className="p-1.5 hover:bg-black/5 dark:hover:bg-white/10 rounded-lg"
              >
                <X className="w-4 h-4 text-slate-500" />
              </button>
            </div>

            <div className="p-5 space-y-4 overflow-y-auto custom-scrollbar">
              <div className="grid grid-cols-3 sm:grid-cols-6 gap-2 text-center">
                {[
                  { label: "O'qituvchi", val: excelPreview.teachers.length },
                  { label: 'Guruh', val: excelPreview.groups.length },
                  { label: 'Fan', val: excelPreview.subjects.length },
                  { label: 'Xona', val: excelPreview.rooms.length },
                  { label: 'Dars', val: excelPreview.lessons.length },
                  { label: 'Katak', val: excelPreview.timetable.length },
                ].map((c) => (
                  <div
                    key={c.label}
                    className="p-2.5 rounded-xl border border-border/60 bg-white/50 dark:bg-white/10"
                  >
                    <div className="text-xl font-extrabold text-emerald-700 dark:text-emerald-400 tabular-nums">
                      {c.val}
                    </div>
                    <div className="text-[10px] font-semibold text-slate-500">{c.label}</div>
                  </div>
                ))}
              </div>

              {excelPreview.detectedSheets.length > 0 && (
                <div className="space-y-1.5">
                  <div className="text-xs font-bold text-slate-600 dark:text-slate-300">
                    Aniqlangan varaqlar:
                  </div>
                  <div className="border border-slate-200 dark:border-slate-700 rounded-xl divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                    {excelPreview.detectedSheets.map((s) => (
                      <div key={`${s.name}-${s.kind}`} className="flex items-center justify-between px-3 py-2 gap-2">
                        <span className="font-semibold text-slate-800 dark:text-slate-100 truncate">
                          {s.name}
                        </span>
                        <span className="text-slate-500 shrink-0">
                          {s.kind} · <strong>{s.detail}</strong>
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {excelPreview.hasSchedule && (
                <label className="flex items-start gap-2.5 p-3 rounded-xl border border-amber-200 dark:border-amber-800 bg-amber-50/70 dark:bg-amber-900/20 text-xs cursor-pointer">
                  <input
                    type="checkbox"
                    checked={replaceTimetable}
                    onChange={(e) => setReplaceTimetable(e.target.checked)}
                    className="mt-0.5 rounded border-amber-400 text-emerald-600 focus:ring-emerald-500"
                  />
                  <span className="text-amber-900 dark:text-amber-200">
                    <strong>Mavjud dars jadvalini almashtirish</strong> (o&apos;chirilgan bo&apos;lsa, yangi kataklar mavjudiga qo&apos;shiladi). O&apos;qituvchi, guruh, fan va xonalar esa dublikatsiz birlashtiriladi.
                  </span>
                </label>
              )}

              {excelPreview.warnings.length > 0 && (
                <div className="p-3 rounded-xl border border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-900/20 space-y-1">
                  {excelPreview.warnings.map((w, i) => (
                    <div key={i} className="text-xs text-amber-800 dark:text-amber-200 flex items-start gap-2">
                      <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                      <span>{w}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="flex items-center justify-end gap-2 px-5 py-3.5 border-t border-border/60 bg-white/15 dark:bg-white/5">
              <button
                type="button"
                onClick={() => setExcelPreview(null)}
                className="px-4 py-2 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-700 rounded-lg"
              >
                Bekor qilish
              </button>
              <button
                type="button"
                onClick={confirmExcelImport}
                className="inline-flex items-center gap-1.5 px-5 py-2 text-xs font-bold bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg"
              >
                <CheckCircle className="w-4 h-4" /> Importni tasdiqlash
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Smart Import Removal: Time-based + Per-file Rollback */}
      <section className="glass-panel rounded-2xl p-5 sm:p-6 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-border/60 pb-4">
          <div>
            <h3 className="text-lg font-bold flex items-center gap-2">
              <History className="w-5 h-5 text-rose-500 dark:text-rose-300" />
              Import qilingan faylni olib tashlash va vaqt bo&apos;yicha tozalash
            </h3>
            <p className="text-xs text-muted-foreground mt-1">
              Har bir o&apos;chirishdan oldin diskda avtomatik <strong>xavfsizlik nusxasi</strong> saqlanadi — xato bo&apos;lsa Backup bo&apos;limidan tiklash mumkin.
            </p>
          </div>
          <span className="px-2.5 py-1 rounded-full text-[11px] font-bold bg-white/15 dark:bg-white/10 border border-border/60">
            {importHistory.length} ta yozuv
          </span>
        </div>

        {/* Time-based Removal Bar */}
        <div className="rounded-xl border border-border/60 bg-white/30 dark:bg-white/5 p-4 space-y-3">
          <div className="flex items-center gap-1.5 text-xs font-bold">
            <Clock className="w-4 h-4 text-amber-600 dark:text-amber-300" />
            Vaqt bo&apos;yicha o&apos;chirish (eski importlarga ham ishlaydi)
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {TIME_PRESETS.map((p) => {
              const handleSelect = () => {
                const iso = new Date(Date.now() - p.ms).toISOString();
                setSelectedCutoffIso(iso);
                setCustomDatetime(toLocalDatetimeValue(Date.now() - p.ms));
              };
              return (
                <button
                  key={p.label}
                  type="button"
                  onClick={handleSelect}
                  className="px-3 py-1.5 rounded-lg border border-border/70 bg-card hover:bg-rose-500/15 hover:border-rose-400/50 text-xs font-semibold transition-colors"
                >
                  Oxirgi {p.label}
                </button>
              );
            })}
            <div className="flex items-center gap-2 ml-auto flex-wrap">
              <input
                type="datetime-local"
                value={customDatetime}
                onChange={(e) => {
                  setCustomDatetime(e.target.value);
                  if (e.target.value) {
                    setSelectedCutoffIso(new Date(e.target.value).toISOString());
                  }
                }}
                className="px-2.5 py-1.5 rounded-lg border text-xs"
              />
              <button
                type="button"
                onClick={() => {
                  if (customDatetime) setSelectedCutoffIso(new Date(customDatetime).toISOString());
                }}
                className="px-3 py-1.5 rounded-lg border border-brand-400/40 bg-brand-500/15 text-brand-700 dark:text-blue-200 text-xs font-bold"
              >
                Tekshirish
              </button>
            </div>
          </div>

          {selectedCutoffIso && timePreview && (
            <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-border/50 text-xs">
              {timePreview.total > 0 ? (
                <>
                  <div className="text-slate-700 dark:text-slate-200">
                    <strong>{new Date(selectedCutoffIso).toLocaleString('uz-UZ')}</strong> dan keyin qo&apos;shilgan:{' '}
                    <span className="font-bold text-rose-600 dark:text-rose-300">
                      {[
                        timePreview.batches ? `${timePreview.batches} ta fayl` : '',
                        timePreview.teachers ? `${timePreview.teachers} o'qituvchi` : '',
                        timePreview.groups ? `${timePreview.groups} guruh` : '',
                        timePreview.subjects ? `${timePreview.subjects} fan` : '',
                        timePreview.rooms ? `${timePreview.rooms} xona` : '',
                        timePreview.lessons ? `${timePreview.lessons} dars` : '',
                        timePreview.timetable ? `${timePreview.timetable} katak` : '',
                      ]
                        .filter(Boolean)
                        .join(', ')}
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setSelectedCutoffIso('')}
                      className="px-3 py-1.5 rounded-lg border border-border/60 text-xs font-medium"
                    >
                      Bekor
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmTimeRemove(true)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white font-bold text-xs"
                    >
                      <Trash2 className="w-3.5 h-3.5" /> Shu ma&apos;lumotlarni o&apos;chirish
                    </button>
                  </div>
                </>
              ) : (
                <div className="flex items-center justify-between w-full text-muted-foreground">
                  <span>{new Date(selectedCutoffIso).toLocaleString('uz-UZ')} dan keyin hech narsa qo&apos;shilmagan.</span>
                  <button
                    type="button"
                    onClick={() => setSelectedCutoffIso('')}
                    className="text-xs underline"
                  >
                    Yopish
                  </button>
                </div>
              )}
            </div>
          )}
        </div>

        {/* File-by-file Import History List */}
        {importHistory.length === 0 ? (
          <div className="p-6 text-center text-xs text-muted-foreground border border-dashed border-border/60 rounded-xl">
            Hali import fayllari tarixi qayd etilmagan. Yangi fayl yuklasangiz shu yerda ko&apos;rinadi — eski ma&apos;lumotlarni esa yuqoridagi <strong>vaqt bo&apos;yicha o&apos;chirish</strong> orqali olib tashlashingiz mumkin.
          </div>
        ) : (
          <div className="divide-y divide-border/50 border border-border/60 rounded-xl overflow-hidden">
            {importHistory
              .slice()
              .reverse()
              .map((b) => {
                const Icon =
                  b.source === 'excel'
                    ? FileSpreadsheet
                    : b.source === 'xml'
                      ? FileCode2
                      : b.source === 'json'
                        ? FileJson
                        : Upload;
                const chips = [
                  b.counts.teachers ? `${b.counts.teachers} o'qit.` : '',
                  b.counts.groups ? `${b.counts.groups} guruh` : '',
                  b.counts.subjects ? `${b.counts.subjects} fan` : '',
                  b.counts.rooms ? `${b.counts.rooms} xona` : '',
                  b.counts.lessons ? `${b.counts.lessons} dars` : '',
                  b.counts.timetable ? `${b.counts.timetable} katak` : '',
                ].filter(Boolean);

                return (
                  <div
                    key={b.id}
                    className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 bg-white/25 dark:bg-white/[0.03] hover:bg-white/40 dark:hover:bg-white/[0.07] transition-colors"
                  >
                    <div className="flex items-center gap-3 min-w-0 flex-1">
                      <div className="w-9 h-9 rounded-xl bg-brand-500/15 border border-border/60 flex items-center justify-center shrink-0">
                        <Icon className="w-4 h-4 text-brand-600 dark:text-blue-300" />
                      </div>
                      <div className="min-w-0">
                        <div className="font-bold text-sm truncate">{b.fileName}</div>
                        <div className="text-[11px] text-muted-foreground flex flex-wrap items-center gap-1.5 mt-0.5">
                          <span className="uppercase font-semibold">{b.source}</span>
                          <span>·</span>
                          <span>{formatRelativeUz(b.importedAt)}</span>
                          <span>·</span>
                          <span>{new Date(b.importedAt).toLocaleString('uz-UZ')}</span>
                        </div>
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <div className="flex flex-wrap gap-1">
                        {chips.map((c) => (
                          <span
                            key={c}
                            className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-slate-500/15 text-slate-700 dark:text-slate-200 border border-border/50"
                          >
                            +{c}
                          </span>
                        ))}
                      </div>
                      <button
                        type="button"
                        onClick={() => setPendingRemoveBatch(b)}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-rose-400/40 bg-rose-500/15 hover:bg-rose-500/25 text-rose-700 dark:text-rose-200 text-xs font-bold"
                      >
                        <Trash2 className="w-3.5 h-3.5" /> Olib tashlash
                      </button>
                    </div>
                  </div>
                );
              })}
          </div>
        )}
      </section>

      <ConfirmDialog
        isOpen={!!pendingRemoveBatch}
        onCancel={() => setPendingRemoveBatch(null)}
        onConfirm={() => {
          if (pendingRemoveBatch) {
            const res = removeImportBatch(pendingRemoveBatch.id);
            setMessage(
              `"${pendingRemoveBatch.fileName}" olib tashlandi (${res.teachers} o'qituvchi, ${res.groups} guruh, ${res.subjects} fan, ${res.rooms} xona, ${res.lessons} dars, ${res.timetable} katak). Oldingi holat xavfsizlik nusxasida saqlandi.`
            );
            setStatus('success');
          }
          setPendingRemoveBatch(null);
        }}
        title="Import faylini olib tashlash"
        message={
          pendingRemoveBatch
            ? `"${pendingRemoveBatch.fileName}" fayli orqali qo'shilgan barcha ma'lumotlar va ularga bog'liq darslar olib tashlanadi. Avtomatik xavfsizlik nusxasi saqlanadi.`
            : ''
        }
      />

      <ConfirmDialog
        isOpen={confirmTimeRemove}
        onCancel={() => setConfirmTimeRemove(false)}
        onConfirm={() => {
          if (selectedCutoffIso) {
            const res = removeAddedSince(selectedCutoffIso);
            setMessage(
              `Vaqt bo'yicha olib tashlandi: ${res.batches} ta fayl, ${res.teachers} o'qituvchi, ${res.groups} guruh, ${res.subjects} fan, ${res.rooms} xona, ${res.lessons} dars, ${res.timetable} katak. Oldingi holat xavfsizlik nusxasida saqlandi.`
            );
            setStatus('success');
            setSelectedCutoffIso('');
          }
          setConfirmTimeRemove(false);
        }}
        title="Vaqt bo'yicha o'chirishni tasdiqlash"
        message={
          selectedCutoffIso
            ? `${new Date(selectedCutoffIso).toLocaleString('uz-UZ')} dan keyin qo'shilgan barcha ma'lumotlar va bog'liq darslar o'chiriladi. Avtomatik xavfsizlik nusxasi saqlanadi.`
            : ''
        }
      />

      <input ref={fileRef} type="file" onChange={handleFile} className="hidden" />
    </div>
  );
}
