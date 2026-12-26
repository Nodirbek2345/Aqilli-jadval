import { useShallow } from 'zustand/react/shallow';
import { useThemeStore } from '../../stores/useThemeStore';
import { useDataStore } from '../../stores/useDataStore';
import {
  Building2,
  Settings,
  SunMoon,
  Sun,
  Moon,
  Gem,
  Building,
  Trash2,
  AlertTriangle,
  Clock,
  CalendarOff,
  CalendarCheck,
  Code2,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { getVersion } from '@tauri-apps/api/app';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { PairSlotsEditor } from '../../components/PairTimesModal';
import { SecuritySettingsSection } from './SecuritySettingsSection';
import {
  DEFAULT_SHIFT2_PARA_SLOTS,
  SCHEDULE_DAY_LABELS,
  getNormalizedPairSlots,
  getOpenDayIndices,
  getPairSlotsSummary,
  isShift2Configured,
  normalizeShift,
  normalizeShiftPairSlots,
  validatePairSlots,
  type ShiftNumber,
} from '../../lib/scheduleConfig';

export function SettingsPage() {
  const { theme, setTheme } = useThemeStore();
  const {
    groups,
    institutionName,
    academicYear,
    setInstitutionName,
    setAcademicYear,
    clearAllData,
    pairSlots,
    shiftPairSlots,
    closedDays,
    preferEarlyDays,
    setShiftPairSlots,
    toggleClosedDay,
    setPreferEarlyDays,
  } = useDataStore(
    useShallow((s) => ({
      groups: s.groups,
      institutionName: s.institutionName,
      academicYear: s.academicYear,
      setInstitutionName: s.setInstitutionName,
      setAcademicYear: s.setAcademicYear,
      clearAllData: s.clearAllData,
      pairSlots: s.pairSlots,
      shiftPairSlots: s.shiftPairSlots,
      closedDays: s.closedDays,
      preferEarlyDays: s.preferEarlyDays,
      setShiftPairSlots: s.setShiftPairSlots,
      toggleClosedDay: s.toggleClosedDay,
      setPreferEarlyDays: s.setPreferEarlyDays,
    }))
  );
  const [showClearConfirm, setShowClearConfirm] = useState(false);
  const [appVersion, setAppVersion] = useState('');
  const [activeShiftTab, setActiveShiftTab] = useState<ShiftNumber>(1);
  const normalizedShifts = normalizeShiftPairSlots(shiftPairSlots, pairSlots);
  const shift2Configured = isShift2Configured(normalizedShifts);
  const shift2GroupCount = groups.filter((g) => normalizeShift(g.shift) === 2).length;
  const shift1GroupCount = groups.length - shift2GroupCount;
  const activePairSlots =
    activeShiftTab === 2
      ? normalizedShifts[2].length > 0
        ? normalizedShifts[2]
        : DEFAULT_SHIFT2_PARA_SLOTS
      : getNormalizedPairSlots(normalizedShifts[1]);
  const [pairDraft, setPairDraft] = useState(activePairSlots);
  const openDaysCount = getOpenDayIndices(closedDays).length;

  useEffect(() => {
    let active = true;
    getVersion()
      .then((v) => {
        if (active) setAppVersion(v);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    const next =
      activeShiftTab === 2
        ? normalizedShifts[2].length > 0
          ? normalizedShifts[2]
          : DEFAULT_SHIFT2_PARA_SLOTS
        : getNormalizedPairSlots(normalizedShifts[1]);
    setPairDraft(next);
  }, [activeShiftTab, shiftPairSlots, pairSlots]);

  const handlePairDraftChange = (next: typeof activePairSlots) => {
    setPairDraft(next);
    if (validatePairSlots(next).length === 0) {
      setShiftPairSlots(activeShiftTab, next);
    }
  };
  return (
    <div className="h-full flex flex-col gap-6 max-w-4xl mx-auto w-full relative">
      <div>
        <h2 className="text-3xl font-bold flex items-center gap-3">
          <Settings className="w-8 h-8 text-slate-600 dark:text-slate-400" /> Sozlamalar
        </h2>
        <p className="text-muted-foreground mt-2 text-lg">
          Dastur ko'rinishi va muassasa ma'lumotlarini o'zgartirish
        </p>
      </div>

      <div className="bg-card border border-slate-200 dark:border-slate-800 rounded-2xl p-7 space-y-8 shadow-sm">
        
        {/* Theme Settings */}
        <section>
          <div className="flex items-center gap-3 mb-6">
            <div className="p-2.5 bg-brand-50 dark:bg-brand-900/20 text-brand-600 dark:text-brand-400 rounded-xl">
              <SunMoon className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-xl font-bold">Tashqi ko&apos;rinish</h3>
              <p className="text-xs text-muted-foreground mt-0.5">
                3 ta shaffof oyna dizaynidan birini tanlang — muzli yorug&apos;, tutunli qorong&apos;i yoki o&apos;ta shaffof billur oyna.
              </p>
            </div>
          </div>
          
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <button
              type="button"
              onClick={() => setTheme('light')}
              className={`flex items-center gap-3 px-5 py-4 rounded-2xl border-2 transition-[transform,border-color,background-color] duration-150 group hover:-translate-y-0.5 text-left ${
                theme === 'light'
                  ? 'border-brand-500 bg-brand-50 dark:bg-brand-900/30 text-brand-700 dark:text-brand-300 shadow-sm'
                  : 'border-slate-200 dark:border-slate-700 bg-white/50 dark:bg-slate-900/50 hover:border-brand-300 dark:hover:border-brand-700 text-slate-600 dark:text-slate-400'
              }`}
            >
              <div className={`p-2.5 rounded-xl shrink-0 transition-colors ${theme === 'light' ? 'bg-white dark:bg-slate-800 shadow-sm' : 'bg-slate-100 dark:bg-slate-800 group-hover:bg-white dark:group-hover:bg-slate-700'}`}>
                <Sun className={`w-5 h-5 ${theme === 'light' ? 'text-amber-500' : 'text-slate-400'}`} />
              </div>
              <div className="min-w-0">
                <div className="font-bold leading-tight">Shaffof yorug&apos;</div>
                <div className="text-[11px] font-medium opacity-75 mt-0.5">Muzli oq oyna</div>
              </div>
            </button>

            <button
              type="button"
              onClick={() => setTheme('dark')}
              className={`flex items-center gap-3 px-5 py-4 rounded-2xl border-2 transition-[transform,border-color,background-color] duration-150 group hover:-translate-y-0.5 text-left ${
                theme === 'dark'
                  ? 'border-brand-500 bg-brand-50 dark:bg-brand-900/30 text-brand-700 dark:text-brand-300 shadow-sm'
                  : 'border-slate-200 dark:border-slate-700 bg-white/50 dark:bg-slate-900/50 hover:border-brand-300 dark:hover:border-brand-700 text-slate-600 dark:text-slate-400'
              }`}
            >
              <div className={`p-2.5 rounded-xl shrink-0 transition-colors ${theme === 'dark' ? 'bg-white dark:bg-slate-800 shadow-sm' : 'bg-slate-100 dark:bg-slate-800 group-hover:bg-white dark:group-hover:bg-slate-700'}`}>
                <Moon className={`w-5 h-5 ${theme === 'dark' ? 'text-indigo-400' : 'text-slate-400'}`} />
              </div>
              <div className="min-w-0">
                <div className="font-bold leading-tight">Shaffof qorong&apos;i</div>
                <div className="text-[11px] font-medium opacity-75 mt-0.5">Tutunli grafit oyna</div>
              </div>
            </button>

            <button
              type="button"
              onClick={() => setTheme('crystal')}
              className={`flex items-center gap-3 px-5 py-4 rounded-2xl border-2 transition-[transform,border-color,background-color] duration-150 group hover:-translate-y-0.5 text-left ${
                theme === 'crystal'
                  ? 'crystal-theme-btn-active text-slate-900'
                  : 'border-slate-200 dark:border-slate-700 bg-white/50 dark:bg-slate-900/50 hover:border-sky-400/70 text-slate-600 dark:text-slate-400'
              }`}
            >
              <div className="crystal-preview-tile w-10 h-10 rounded-[12px] flex items-center justify-center shrink-0">
                <Gem className={`w-5 h-5 transition-transform duration-300 group-hover:scale-110 ${theme === 'crystal' ? 'text-slate-900' : 'text-slate-700'}`} />
              </div>
              <div className="min-w-0">
                <div className="font-bold leading-tight">Billur oyna</div>
                <div className="text-[11px] font-medium opacity-75 mt-0.5">O&apos;ta shaffof suyuq oyna</div>
              </div>
            </button>
          </div>
        </section>

        <hr className="border-slate-200 dark:border-slate-800" />

        {/* Schedule Time & Weekday Settings */}
        <section>
          <div className="flex items-center justify-between flex-wrap gap-3 mb-6">
            <div className="flex items-center gap-3">
              <div className="p-2.5 bg-indigo-50 dark:bg-indigo-900/20 text-indigo-600 dark:text-indigo-400 rounded-xl">
                <Clock className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-xl font-bold">Dars vaqtlari ({pairDraft.length} para · {getPairSlotsSummary(pairDraft)})</h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Kuniga {activePairSlots.length} para · {openDaysCount} ochiq kun (avval 3 paradan, sig&apos;masa 4-paraga)
                </p>
              </div>
            </div>
          </div>

          <div className="mb-4 flex flex-wrap items-center gap-2 p-1 rounded-xl bg-slate-100/80 dark:bg-slate-800/70 border border-border/60">
            <button
              type="button"
              onClick={() => setActiveShiftTab(1)}
              className={`flex-1 px-3 py-2 rounded-lg text-xs font-bold transition-all ${
                activeShiftTab === 1
                  ? 'bg-white dark:bg-slate-900 text-indigo-700 dark:text-indigo-300 shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              1-smena ({shift1GroupCount} guruh · {normalizedShifts[1][0]?.start || '08:00'})
            </button>
            <button
              type="button"
              onClick={() => setActiveShiftTab(2)}
              className={`flex-1 px-3 py-2 rounded-lg text-xs font-bold transition-all flex items-center justify-center gap-1.5 ${
                activeShiftTab === 2
                  ? 'bg-white dark:bg-slate-900 text-indigo-700 dark:text-indigo-300 shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <span>2-smena ({shift2GroupCount} guruh · {shift2Configured ? normalizedShifts[2][0]?.start : 'sozlanmagan'})</span>
              {!shift2Configured && shift2GroupCount > 0 && (
                <AlertTriangle className="w-3.5 h-3.5 text-amber-500 shrink-0" />
              )}
            </button>
          </div>

          {!shift2Configured && shift2GroupCount > 0 && (
            <div className="mb-4 p-3 rounded-xl border border-amber-300/80 dark:border-amber-700/60 bg-amber-50/90 dark:bg-amber-900/20 flex items-start gap-2 text-xs text-amber-800 dark:text-amber-200">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
              <span>
                <strong>2-smena vaqti kiritilmagan:</strong> {shift2GroupCount} ta guruh 2-smenada. Quyidagi &quot;2-smena&quot; tabida vaqtni o&apos;zgartiring yoki &quot;14:00 dan&quot; shablonini bosing.
              </span>
            </div>
          )}

          <div className="mb-6">
            <PairSlotsEditor value={pairDraft} onChange={handlePairDraftChange} shiftHint={activeShiftTab} />
          </div>

          {/* Closed Weekdays */}
          <div className="space-y-3 mb-6">
            <div className="flex items-center gap-2">
              <CalendarOff className="w-4 h-4 text-rose-500" />
              <label className="text-sm font-bold text-slate-700 dark:text-slate-300">
                Ish kunlari (kerakli hafta kunlarini yopish)
              </label>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Yopilgan kunlarga hech bir guruhga dars qo&apos;yilmaydi — AI jadval faqat ochiq kunlarga tuziladi. Kamida 1 kun ochiq qolishi kerak.
            </p>
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
              {SCHEDULE_DAY_LABELS.map((label, dayIdx) => {
                const isClosed = closedDays.includes(dayIdx);
                return (
                  <button
                    key={label}
                    type="button"
                    onClick={() => toggleClosedDay(dayIdx)}
                    className={`flex flex-col items-center justify-center p-3 rounded-xl border-2 text-xs font-bold transition-all ${
                      isClosed
                        ? 'border-rose-400 bg-rose-50 dark:bg-rose-900/25 text-rose-700 dark:text-rose-300'
                        : 'border-emerald-400/70 bg-emerald-50/70 dark:bg-emerald-900/20 text-emerald-700 dark:text-emerald-300'
                    }`}
                  >
                    <span>{label}</span>
                    <span className="text-[10px] font-medium mt-0.5 opacity-80">
                      {isClosed ? 'Yopiq' : 'Ochiq'}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Prefer Early Days Toggle */}
          <label className="flex items-start gap-3 p-4 rounded-xl border border-indigo-200 dark:border-indigo-900/50 bg-indigo-50/50 dark:bg-indigo-900/15 cursor-pointer">
            <input
              type="checkbox"
              checked={preferEarlyDays}
              onChange={(e) => setPreferEarlyDays(e.target.checked)}
              className="mt-0.5 w-4 h-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
            />
            <div>
              <div className="text-sm font-bold text-slate-800 dark:text-slate-100 flex items-center gap-1.5">
                <CalendarCheck className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
                Avval barcha ochiq kunlarga 3 paradan joylashtirish
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Dastur avval barcha ochiq kunlarga birinchi navbatda 3 paradan dars qo&apos;yadi (masalan, 18 para / 6 kun = har kuni 3 paradan). 4-para faqat barcha kunlar 3 paraga to&apos;lgandan keyin ishlatiladi.
              </p>
            </div>
          </label>
        </section>

        <hr className="border-slate-200 dark:border-slate-800" />

        {/* Institution Info */}
        <section>
          <div className="flex items-center gap-3 mb-6">
            <div className="p-2.5 bg-blue-50 dark:bg-blue-900/20 text-blue-600 dark:text-blue-400 rounded-xl">
              <Building className="w-5 h-5" />
            </div>
            <h3 className="text-xl font-bold">Muassasa ma'lumotlari</h3>
          </div>
          
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6 max-w-2xl mb-8">
            <div className="space-y-2">
              <label className="block text-sm font-bold text-slate-700 dark:text-slate-300">
                Muassasa nomi
              </label>
              <input
                type="text"
                value={institutionName}
                onChange={(e) => setInstitutionName(e.target.value)}
                className="w-full px-4 py-3 rounded-xl border-2 border-slate-200 dark:border-slate-700 bg-white/50 dark:bg-slate-900/50 focus:bg-white dark:focus:bg-slate-900 focus:outline-none focus:border-brand-500 dark:focus:border-brand-500 transition-all font-medium placeholder:text-slate-400"
                placeholder="Masalan: 1-umumiy o'rta ta'lim maktabi"
              />
            </div>
            <div className="space-y-2">
              <label className="block text-sm font-bold text-slate-700 dark:text-slate-300">
                O'quv yili
              </label>
              <input
                type="text"
                value={academicYear}
                onChange={(e) => setAcademicYear(e.target.value)}
                className="w-full px-4 py-3 rounded-xl border-2 border-slate-200 dark:border-slate-700 bg-white/50 dark:bg-slate-900/50 focus:bg-white dark:focus:bg-slate-900 focus:outline-none focus:border-brand-500 dark:focus:border-brand-500 transition-all font-medium placeholder:text-slate-400"
                placeholder="2024-2025"
              />
            </div>
          </div>
          
          <div className="mt-8">
            <label className="block text-sm font-bold text-slate-700 dark:text-slate-300 mb-4">
              Muassasa turi (Terminologiya uchun)
            </label>
            <div className="grid grid-cols-1 max-w-sm gap-5">
              <button
                type="button"
                className="relative flex flex-col items-center justify-center p-6 rounded-2xl border-2 transition-colors duration-150 border-brand-500 bg-gradient-to-br from-brand-50 to-brand-100/50 dark:from-brand-900/30 dark:to-brand-800/10 text-brand-700 dark:text-brand-300 shadow-lg shadow-brand-500/20 cursor-default"
              >
                <div className="p-4 rounded-full mb-3 transition-colors bg-white dark:bg-slate-800 shadow-sm">
                  <Building2 className="w-8 h-8 transition-transform duration-300 text-brand-600 scale-110" />
                </div>
                <span className="font-bold text-base mb-1">Texnikum</span>
                <span className="text-xs font-medium text-slate-500 dark:text-slate-400">Guruh, Talaba</span>
              </button>
            </div>
          </div>

        </section>

        {/* Security / Login & Password */}
        <div className="pt-6 border-t border-slate-200 dark:border-slate-800">
          <SecuritySettingsSection />
        </div>

        {/* About / Developer Credit */}
        <section className="pt-6 border-t border-slate-200 dark:border-slate-800">
          <div className="flex items-center gap-3 mb-4">
            <div className="p-2.5 bg-sky-50 dark:bg-sky-900/20 text-sky-600 dark:text-sky-400 rounded-xl">
              <Code2 className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-xl font-bold">Dastur haqida</h3>
              <p className="text-xs text-muted-foreground mt-0.5">
                Aqlli Jadval {appVersion ? `· v${appVersion}` : ''}
              </p>
            </div>
          </div>
          <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-700 bg-white/40 dark:bg-slate-900/40 flex flex-wrap items-center justify-between gap-2 text-sm">
            <span className="text-muted-foreground">Dasturchi</span>
            <span className="font-bold text-foreground">Bekmurodov Nodirbek</span>
          </div>
        </section>

        {/* Danger Zone */}
        <section className="pt-6 border-t border-red-200 dark:border-red-900/30">
          <div className="flex items-center gap-3 mb-6">
            <div className="p-2.5 bg-red-50 dark:bg-red-900/20 text-red-600 dark:text-red-400 rounded-xl">
              <AlertTriangle className="w-5 h-5" />
            </div>
            <h3 className="text-xl font-bold text-red-600 dark:text-red-400">Xavfli hudud</h3>
          </div>
          
          <div className="bg-red-50/50 dark:bg-red-900/10 border border-red-200 dark:border-red-900/30 rounded-2xl p-6">
            <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
              <div>
                <h4 className="font-bold text-slate-800 dark:text-slate-200 mb-1">Ma'lumotlarni tozalash</h4>
                <p className="text-sm text-slate-500 dark:text-slate-400 max-w-lg">
                  Barcha o'qituvchilar, guruhlar, xonalar, fanlar, darslar va tayyor jadvallarni butunlay o'chirib tashlaydi. Bu amalni ortga qaytarib bo'lmaydi.
                </p>
              </div>
              <button
                onClick={() => setShowClearConfirm(true)}
                className="flex items-center gap-2 px-6 py-3 bg-red-600 text-white rounded-xl hover:bg-red-700 transition-colors shadow-sm font-bold whitespace-nowrap"
              >
                <Trash2 className="w-5 h-5" /> Barcha ma'lumotlarni o'chirish
              </button>
            </div>
          </div>
        </section>

      </div>
      
      <ConfirmDialog
        isOpen={showClearConfirm}
        onCancel={() => setShowClearConfirm(false)}
        onConfirm={() => {
          clearAllData();
          setShowClearConfirm(false);
        }}
        title="Barcha ma'lumotlarni o'chirish"
        message="Haqiqatan ham hamma ma'lumotlarni (guruhlar, xonalar, fanlar, o'qituvchilar va darslar) o'chirib tashlamoqchimisiz? Bu amalni orqaga qaytarib bo'lmaydi!"
      />
    </div>
  );
}
