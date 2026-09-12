import { useThemeStore } from '../../stores/useThemeStore';
import { useDataStore } from '../../stores/useDataStore';
import { School, Building2, GraduationCap, Settings, SunMoon, Sun, Moon, Building } from 'lucide-react';

export function SettingsPage() {
  const { theme, setTheme } = useThemeStore();
  const { institutionName, institutionType, academicYear, setInstitutionName, setInstitutionType, setAcademicYear } = useDataStore();
  return (
    <div className="h-full flex flex-col gap-8 max-w-4xl mx-auto w-full animate-in fade-in duration-500 relative">
      {/* Background Decor */}
      <div className="absolute top-0 right-0 w-[400px] h-[400px] bg-slate-500/5 dark:bg-slate-500/10 rounded-full blur-[100px] pointer-events-none -z-10"></div>
      
      <div>
        <h2 className="text-3xl font-bold flex items-center gap-3">
          <Settings className="w-8 h-8 text-slate-600 dark:text-slate-400" /> Sozlamalar
        </h2>
        <p className="text-muted-foreground mt-2 text-lg">
          Dastur ko'rinishi va muassasa ma'lumotlarini o'zgartirish
        </p>
      </div>

      <div className="bg-card/50 backdrop-blur-sm border border-slate-200 dark:border-slate-800 rounded-3xl p-8 space-y-10 shadow-sm hover:shadow-md transition-shadow duration-300">
        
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
            <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
              <button
                onClick={() => setInstitutionType('school')}
                className={`relative flex flex-col items-center justify-center p-6 rounded-2xl border-2 transition-all duration-300 hover:-translate-y-1 group ${
                  institutionType === 'school' 
                    ? 'border-brand-500 bg-gradient-to-br from-brand-50 to-brand-100/50 dark:from-brand-900/30 dark:to-brand-800/10 text-brand-700 dark:text-brand-300 shadow-lg shadow-brand-500/20' 
                    : 'border-slate-200 dark:border-slate-700 bg-white/50 dark:bg-slate-900/50 hover:border-brand-300 dark:hover:border-brand-700 text-slate-600 dark:text-slate-400 hover:shadow-md'
                }`}
              >
                <div className={`p-4 rounded-full mb-3 transition-colors ${institutionType === 'school' ? 'bg-white dark:bg-slate-800 shadow-sm' : 'bg-slate-100 dark:bg-slate-800 group-hover:bg-white dark:group-hover:bg-slate-700'}`}>
                  <School className={`w-8 h-8 transition-transform duration-300 ${institutionType === 'school' ? 'text-brand-600 scale-110' : 'text-slate-400'}`} />
                </div>
                <span className="font-bold text-base mb-1">Maktab</span>
                <span className="text-xs font-medium text-slate-500 dark:text-slate-400">Sinf, O'quvchi</span>
              </button>
              
              <button
                onClick={() => setInstitutionType('college')}
                className={`relative flex flex-col items-center justify-center p-6 rounded-2xl border-2 transition-all duration-300 hover:-translate-y-1 group ${
                  institutionType === 'college' 
                    ? 'border-brand-500 bg-gradient-to-br from-brand-50 to-brand-100/50 dark:from-brand-900/30 dark:to-brand-800/10 text-brand-700 dark:text-brand-300 shadow-lg shadow-brand-500/20' 
                    : 'border-slate-200 dark:border-slate-700 bg-white/50 dark:bg-slate-900/50 hover:border-brand-300 dark:hover:border-brand-700 text-slate-600 dark:text-slate-400 hover:shadow-md'
                }`}
              >
                <div className={`p-4 rounded-full mb-3 transition-colors ${institutionType === 'college' ? 'bg-white dark:bg-slate-800 shadow-sm' : 'bg-slate-100 dark:bg-slate-800 group-hover:bg-white dark:group-hover:bg-slate-700'}`}>
                  <Building2 className={`w-8 h-8 transition-transform duration-300 ${institutionType === 'college' ? 'text-brand-600 scale-110' : 'text-slate-400'}`} />
                </div>
                <span className="font-bold text-base mb-1">Texnikum</span>
                <span className="text-xs font-medium text-slate-500 dark:text-slate-400">Guruh, Talaba</span>
              </button>
              
              <button
                onClick={() => setInstitutionType('university')}
                className={`relative flex flex-col items-center justify-center p-6 rounded-2xl border-2 transition-all duration-300 hover:-translate-y-1 group ${
                  institutionType === 'university' 
                    ? 'border-brand-500 bg-gradient-to-br from-brand-50 to-brand-100/50 dark:from-brand-900/30 dark:to-brand-800/10 text-brand-700 dark:text-brand-300 shadow-lg shadow-brand-500/20' 
                    : 'border-slate-200 dark:border-slate-700 bg-white/50 dark:bg-slate-900/50 hover:border-brand-300 dark:hover:border-brand-700 text-slate-600 dark:text-slate-400 hover:shadow-md'
                }`}
              >
                <div className={`p-4 rounded-full mb-3 transition-colors ${institutionType === 'university' ? 'bg-white dark:bg-slate-800 shadow-sm' : 'bg-slate-100 dark:bg-slate-800 group-hover:bg-white dark:group-hover:bg-slate-700'}`}>
                  <GraduationCap className={`w-8 h-8 transition-transform duration-300 ${institutionType === 'university' ? 'text-brand-600 scale-110' : 'text-slate-400'}`} />
                </div>
                <span className="font-bold text-base mb-1">Universitet</span>
                <span className="text-xs font-medium text-slate-500 dark:text-slate-400">Guruh, Professor</span>
              </button>
            </div>
          </div>

        </section>

      </div>
    </div>
  );
}
