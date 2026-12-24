import { useShallow } from 'zustand/react/shallow';
import { useThemeStore } from '../../stores/useThemeStore';
import { useDataStore } from '../../stores/useDataStore';
import {
  Building2,
  Settings,
  SunMoon,
  Sun,
  Moon,
  Building,
  Trash2,
  AlertTriangle,
  Clock,
  CalendarOff,
  CalendarCheck,
  Plus,
  Minus,
} from 'lucide-react';
import { useState } from 'react';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import {
  DEFAULT_PARA_SLOTS,
  PRESET_0830_PARA_SLOTS,
  SCHEDULE_DAY_LABELS,
  getNormalizedPairSlots,
  getOpenDayIndices,
} from '../../lib/scheduleConfig';

export function SettingsPage() {
  const { theme, setTheme } = useThemeStore();
  const {
    institutionName,
    academicYear,
    setInstitutionName,
    setAcademicYear,
    clearAllData,
    pairSlots,
    closedDays,
    preferEarlyDays,
    setPairSlots,
    toggleClosedDay,
    setPreferEarlyDays,
  } = useDataStore(
    useShallow((s) => ({
      institutionName: s.institutionName,
      academicYear: s.academicYear,
      setInstitutionName: s.setInstitutionName,
      setAcademicYear: s.setAcademicYear,
      clearAllData: s.clearAllData,
      pairSlots: s.pairSlots,
      closedDays: s.closedDays,
      preferEarlyDays: s.preferEarlyDays,
      setPairSlots: s.setPairSlots,
      toggleClosedDay: s.toggleClosedDay,
      setPreferEarlyDays: s.setPreferEarlyDays,
    }))
  );
  const [showClearConfirm, setShowClearConfirm] = useState(false);
  const activePairSlots = getNormalizedPairSlots(pairSlots);
  const openDaysCount = getOpenDayIndices(closedDays).length;

  const updatePairTime = (idx: number, field: 'start' | 'end', value: string) => {
    const next = activePairSlots.map((p, i) => (i === idx ? { ...p, [field]: value } : p));
    setPairSlots(next);
  };

  const addPairSlot = () => {
    if (activePairSlots.length >= 8) return;
    const last = activePairSlots[activePairSlots.length - 1];
    const [hStr, mStr] = (last?.end || '13:50').split(':');
    const startMin = Number(hStr) * 60 + Number(mStr) + 10;
    const endMin = startMin + 80;
    const fmt = (mins: number) => {
      const clamped = Math.min(23 * 60 + 59, mins);
      return `${String(Math.floor(clamped / 60)).padStart(2, '0')}:${String(clamped % 60).padStart(2, '0')}`;
    };
    setPairSlots([...activePairSlots, { start: fmt(startMin), end: fmt(endMin) }]);
  };

  const removePairSlot = () => {
    if (activePairSlots.length <= 1) return;
    setPairSlots(activePairSlots.slice(0, -1));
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
            <h3 className="text-xl font-bold">Tashqi ko'rinish</h3>
          </div>
          
          <div className="flex flex-wrap gap-4">
            <button
              onClick={() => setTheme('light')}
              className={`flex items-center gap-3 px-6 py-4 rounded-2xl border-2 transition-all duration-300 group hover:shadow-md hover:-translate-y-0.5 ${
                theme === 'light' 
                  ? 'border-brand-500 bg-brand-50 dark:bg-brand-900/30 text-brand-700 dark:text-brand-300 shadow-sm' 
                  : 'border-slate-200 dark:border-slate-700 bg-white/50 dark:bg-slate-900/50 hover:border-brand-300 dark:hover:border-brand-700 text-slate-600 dark:text-slate-400'
              }`}
            >
              <div className={`p-2 rounded-xl transition-colors ${theme === 'light' ? 'bg-white dark:bg-slate-800 shadow-sm' : 'bg-slate-100 dark:bg-slate-800 group-hover:bg-white dark:group-hover:bg-slate-700'}`}>
                <Sun className={`w-5 h-5 ${theme === 'light' ? 'text-amber-500' : 'text-slate-400'}`} />
              </div>
              <span className="font-bold">Yorug' rejim</span>
            </button>

            <button
              onClick={() => setTheme('dark')}
              className={`flex items-center gap-3 px-6 py-4 rounded-2xl border-2 transition-all duration-300 group hover:shadow-md hover:-translate-y-0.5 ${
                theme === 'dark' 
                  ? 'border-brand-500 bg-brand-50 dark:bg-brand-900/30 text-brand-700 dark:text-brand-300 shadow-sm' 
                  : 'border-slate-200 dark:border-slate-700 bg-white/50 dark:bg-slate-900/50 hover:border-brand-300 dark:hover:border-brand-700 text-slate-600 dark:text-slate-400'
              }`}
            >
              <div className={`p-2 rounded-xl transition-colors ${theme === 'dark' ? 'bg-white dark:bg-slate-800 shadow-sm' : 'bg-slate-100 dark:bg-slate-800 group-hover:bg-white dark:group-hover:bg-slate-700'}`}>
                <Moon className={`w-5 h-5 ${theme === 'dark' ? 'text-indigo-400' : 'text-slate-400'}`} />
              </div>
              <span className="font-bold">Qorong'i rejim</span>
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
                <h3 className="text-xl font-bold">Dars vaqtlari (80 daqiqalik para)</h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Kuniga {activePairSlots.length} para · Haftasiga {openDaysCount} ochiq kun × {activePairSlots.length} para = {openDaysCount * activePairSlots.length} para
                </p>
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setPairSlots(DEFAULT_PARA_SLOTS)}
                className="px-3 py-1.5 text-xs font-semibold rounded-lg border border-indigo-200 dark:border-indigo-800 bg-indigo-50 dark:bg-indigo-900/20 text-indigo-700 dark:text-indigo-300 hover:bg-indigo-100"
              >
                08:00 dan (4 para × 80 daq)
              </button>
              <button
                type="button"
                onClick={() => setPairSlots(PRESET_0830_PARA_SLOTS)}
                className="px-3 py-1.5 text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-100"
              >
                08:30 dan (4 para × 80 daq)
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 mb-4">
            {activePairSlots.map((slot, idx) => (
              <div
                key={idx}
                className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/40 space-y-2"
              >
                <div className="text-xs font-bold text-indigo-600 dark:text-indigo-400">{idx + 1}-para</div>
                <div className="flex items-center gap-2">
                  <input
                    type="time"
                    value={slot.start}
                    onChange={(e) => updatePairTime(idx, 'start', e.target.value)}
                    className="w-full px-2 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
                  />
                  <span className="text-xs text-slate-400">–</span>
                  <input
                    type="time"
                    value={slot.end}
                    onChange={(e) => updatePairTime(idx, 'end', e.target.value)}
                    className="w-full px-2 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
                  />
                </div>
              </div>
            ))}
          </div>

          <div className="flex items-center gap-2 mb-6">
            <button
              type="button"
              onClick={addPairSlot}
              disabled={activePairSlots.length >= 8}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40"
            >
              <Plus className="w-3.5 h-3.5" /> Para qo&apos;shish
            </button>
            <button
              type="button"
              onClick={removePairSlot}
              disabled={activePairSlots.length <= 1}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40"
            >
              <Minus className="w-3.5 h-3.5" /> Oxirgisini olib tashlash
            </button>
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
                Haftaning dastlabki kunlariga joylashtirish
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Yoqilgan bo&apos;lsa, darslar avval Dushanba, Seshanba, Chorshanba... kunlariga (kuniga {activePairSlots.length} paragacha) joylanadi va haftaning oxirgi kunlari imkon qadar bo&apos;sh qoladi. Bir fan bir kunda takrorlanmasligi saqlanadi.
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
                className="relative flex flex-col items-center justify-center p-6 rounded-2xl border-2 transition-all duration-300 border-brand-500 bg-gradient-to-br from-brand-50 to-brand-100/50 dark:from-brand-900/30 dark:to-brand-800/10 text-brand-700 dark:text-brand-300 shadow-lg shadow-brand-500/20 cursor-default"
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
