import { useState, useEffect } from 'react';
import { useDataStore } from '../stores/useDataStore';
import { School, Building2, GraduationCap, Building, Sparkles } from 'lucide-react';

export function OnboardingModal() {
  const { institutionName, institutionType, academicYear, setInstitutionName, setInstitutionType, setAcademicYear } = useDataStore();
  
  const [isOpen, setIsOpen] = useState(false);
  const [name, setName] = useState('');
  const [type, setType] = useState<'school' | 'college' | 'university'>('school');
  const [year, setYear] = useState('2024-2025');

  useEffect(() => {
    // If institution name is empty, it means first launch or not set up
    if (!institutionName || institutionName.trim() === '') {
      setIsOpen(true);
      setName('');
      setType(institutionType || 'school');
      setYear(academicYear || '2024-2025');
    } else {
      setIsOpen(false);
    }
  }, [institutionName, institutionType, academicYear]);

  if (!isOpen) return null;

  const handleSave = () => {
    if (name.trim().length < 3) return;
    
    setInstitutionName(name.trim());
    setInstitutionType(type);
    setAcademicYear(year.trim());
    setIsOpen(false);
  };

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-900/60 backdrop-blur-sm p-4 animate-in fade-in duration-300">
      <div className="bg-white dark:bg-slate-900 w-full max-w-2xl rounded-3xl shadow-2xl overflow-hidden animate-in zoom-in-95 duration-500">
        
        {/* Header */}
        <div className="bg-brand-600 p-8 text-center relative overflow-hidden">
          <div className="absolute top-0 right-0 w-64 h-64 bg-white/10 rounded-full blur-3xl -translate-y-1/2 translate-x-1/2"></div>
          <div className="absolute bottom-0 left-0 w-64 h-64 bg-brand-400/20 rounded-full blur-3xl translate-y-1/2 -translate-x-1/2"></div>
          
          <div className="relative z-10 flex flex-col items-center">
            <div className="w-16 h-16 bg-white/20 rounded-2xl backdrop-blur-md flex items-center justify-center mb-4 shadow-lg ring-1 ring-white/30">
              <Sparkles className="w-8 h-8 text-white" />
            </div>
            <h2 className="text-3xl font-bold text-white mb-2">Xush kelibsiz!</h2>
            <p className="text-brand-100 text-sm max-w-md mx-auto">
              Dasturdan foydalanishni boshlashdan oldin, muassasangiz haqidagi asosiy ma'lumotlarni kiritib oling. Bu atamalar va hisobotlarni to'g'ri shakllantirish uchun muhim!
            </p>
          </div>
        </div>

        {/* Form Body */}
        <div className="p-8 space-y-8">
          
          <div className="space-y-3">
            <label className="block text-sm font-bold text-slate-700 dark:text-slate-300 flex items-center gap-2">
              <Building className="w-4 h-4 text-brand-500" />
              Muassasa nomi
            </label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full px-4 py-3 rounded-xl border-2 border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 focus:bg-white dark:focus:bg-slate-900 focus:outline-none focus:border-brand-500 transition-all font-medium"
              placeholder="Masalan: 1-umumiy o'rta ta'lim maktabi"
              autoFocus
            />
          </div>

          <div className="space-y-3">
            <label className="block text-sm font-bold text-slate-700 dark:text-slate-300">
              Muassasa turi (Terminologiya uchun)
            </label>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <button
                onClick={() => setType('school')}
                className={`relative flex flex-col items-center justify-center p-5 rounded-2xl border-2 transition-all duration-300 ${
                  type === 'school' 
                    ? 'border-brand-500 bg-brand-50 dark:bg-brand-900/20 text-brand-700 dark:text-brand-300 shadow-md ring-4 ring-brand-500/10' 
                    : 'border-slate-200 dark:border-slate-700 hover:border-brand-300 text-slate-500 hover:bg-slate-50 dark:hover:bg-slate-800'
                }`}
              >
                <School className={`w-7 h-7 mb-2 ${type === 'school' ? 'text-brand-600' : 'text-slate-400'}`} />
                <span className="font-bold text-sm">Maktab</span>
                <span className="text-[10px] uppercase tracking-wider font-semibold opacity-70 mt-1">Sinf, O'quvchi</span>
              </button>
              
              <button
                onClick={() => setType('college')}
                className={`relative flex flex-col items-center justify-center p-5 rounded-2xl border-2 transition-all duration-300 ${
                  type === 'college' 
                    ? 'border-brand-500 bg-brand-50 dark:bg-brand-900/20 text-brand-700 dark:text-brand-300 shadow-md ring-4 ring-brand-500/10' 
                    : 'border-slate-200 dark:border-slate-700 hover:border-brand-300 text-slate-500 hover:bg-slate-50 dark:hover:bg-slate-800'
                }`}
              >
                <Building2 className={`w-7 h-7 mb-2 ${type === 'college' ? 'text-brand-600' : 'text-slate-400'}`} />
                <span className="font-bold text-sm">Texnikum</span>
                <span className="text-[10px] uppercase tracking-wider font-semibold opacity-70 mt-1">Guruh, Talaba</span>
              </button>
              
              <button
                onClick={() => setType('university')}
                className={`relative flex flex-col items-center justify-center p-5 rounded-2xl border-2 transition-all duration-300 ${
                  type === 'university' 
                    ? 'border-brand-500 bg-brand-50 dark:bg-brand-900/20 text-brand-700 dark:text-brand-300 shadow-md ring-4 ring-brand-500/10' 
                    : 'border-slate-200 dark:border-slate-700 hover:border-brand-300 text-slate-500 hover:bg-slate-50 dark:hover:bg-slate-800'
                }`}
              >
                <GraduationCap className={`w-7 h-7 mb-2 ${type === 'university' ? 'text-brand-600' : 'text-slate-400'}`} />
                <span className="font-bold text-sm">Universitet</span>
                <span className="text-[10px] uppercase tracking-wider font-semibold opacity-70 mt-1">Guruh, Professor</span>
              </button>
            </div>
          </div>
          
          <div className="space-y-3">
            <label className="block text-sm font-bold text-slate-700 dark:text-slate-300">
              O'quv yili
            </label>
            <input
              type="text"
              value={year}
              onChange={(e) => setYear(e.target.value)}
              className="w-full px-4 py-3 rounded-xl border-2 border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 focus:bg-white dark:focus:bg-slate-900 focus:outline-none focus:border-brand-500 transition-all font-medium"
              placeholder="Masalan: 2024-2025"
            />
          </div>

        </div>

        {/* Footer */}
        <div className="p-6 bg-slate-50 dark:bg-slate-900/50 border-t border-slate-100 dark:border-slate-800 flex justify-end">
          <button
            onClick={handleSave}
            disabled={name.trim().length < 3}
            className="px-8 py-3 bg-brand-600 hover:bg-brand-700 disabled:opacity-50 disabled:hover:bg-brand-600 text-white font-bold rounded-xl transition-all shadow-md hover:shadow-lg disabled:shadow-none flex items-center gap-2"
          >
            Dasturni Boshlash
          </button>
        </div>

      </div>
    </div>
  );
}
