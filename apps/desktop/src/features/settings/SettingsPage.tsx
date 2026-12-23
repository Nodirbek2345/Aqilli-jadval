import { useShallow } from 'zustand/react/shallow';
import { useThemeStore } from '../../stores/useThemeStore';
import { useDataStore } from '../../stores/useDataStore';
import { Building2, Settings, SunMoon, Sun, Moon, Building, Trash2, AlertTriangle } from 'lucide-react';
import { useState } from 'react';
import { ConfirmDialog } from '../../components/ConfirmDialog';

export function SettingsPage() {
  const { theme, setTheme } = useThemeStore();
  const { institutionName, academicYear, setInstitutionName, setAcademicYear, clearAllData } = useDataStore(
    useShallow((s) => ({
      institutionName: s.institutionName,
      academicYear: s.academicYear,
      setInstitutionName: s.setInstitutionName,
      setAcademicYear: s.setAcademicYear,
      clearAllData: s.clearAllData,
    }))
  );
  const [showClearConfirm, setShowClearConfirm] = useState(false);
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
