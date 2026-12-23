import { useState, useEffect } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { useDataStore } from '../stores/useDataStore';
import { Building2, Building, Sparkles } from 'lucide-react';

export function OnboardingModal() {
  const { institutionName, institutionType, academicYear, setInstitutionName, setInstitutionType, setAcademicYear } = useDataStore(
    useShallow((s) => ({
      institutionName: s.institutionName,
      institutionType: s.institutionType,
      academicYear: s.academicYear,
      setInstitutionName: s.setInstitutionName,
      setInstitutionType: s.setInstitutionType,
      setAcademicYear: s.setAcademicYear,
    }))
  );
  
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
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-900/65 p-4">
      <div className="bg-white dark:bg-slate-900 w-full max-w-2xl rounded-2xl shadow-xl overflow-hidden">
        
        {/* Header */}
        <div className="bg-brand-600 p-7 text-center relative overflow-hidden">
          <div className="relative z-10 flex flex-col items-center">
            <div className="w-14 h-14 bg-white/20 rounded-2xl flex items-center justify-center mb-4 shadow-sm ring-1 ring-white/30">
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
            <div className="grid grid-cols-1 gap-4">
              <button
                type="button"
                className="relative flex flex-col items-center justify-center p-5 rounded-2xl border-2 transition-all duration-300 border-brand-500 bg-brand-50 dark:bg-brand-900/20 text-brand-700 dark:text-brand-300 shadow-md ring-4 ring-brand-500/10 cursor-default"
              >
                <Building2 className="w-7 h-7 mb-2 text-brand-600" />
                <span className="font-bold text-sm">Texnikum</span>
                <span className="text-[10px] uppercase tracking-wider font-semibold opacity-70 mt-1">Guruh, Talaba</span>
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
