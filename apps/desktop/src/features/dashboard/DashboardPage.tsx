import { Users, GraduationCap, BookOpen, DoorOpen, Sparkles, Upload, Calendar, ArrowRight, ShieldCheck, Activity, BrainCircuit } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useDataStore } from '../../stores/useDataStore';
import { useTerminology } from '../../hooks/useTerminology';

export function DashboardPage() {
  const navigate = useNavigate();
  const { teachers, groups, subjects, rooms, lessons, timetable, institutionName } = useDataStore();
  const { t } = useTerminology();

  const stats = [
    { label: t('teachers'), count: teachers.length, icon: Users, color: 'text-blue-500', bg: 'bg-blue-500/10 dark:bg-blue-500/20', to: '/teachers', border: 'border-blue-200 dark:border-blue-900/50' },
    { label: t('groups'), count: groups.length, icon: GraduationCap, color: 'text-emerald-500', bg: 'bg-emerald-500/10 dark:bg-emerald-500/20', to: '/groups', border: 'border-emerald-200 dark:border-emerald-900/50' },
    { label: t('subjects'), count: subjects.length, icon: BookOpen, color: 'text-amber-500', bg: 'bg-amber-500/10 dark:bg-amber-500/20', to: '/subjects', border: 'border-amber-200 dark:border-amber-900/50' },
    { label: 'Xonalar', count: rooms.length, icon: DoorOpen, color: 'text-purple-500', bg: 'bg-purple-500/10 dark:bg-purple-500/20', to: '/rooms', border: 'border-purple-200 dark:border-purple-900/50' },
  ];

  const totalLessons = lessons.length;
  const totalHours = lessons.reduce((sum, l) => sum + l.weeklyHours, 0);
  const progress = timetable.length > 0 ? Math.min(100, Math.round((timetable.length / Math.max(1, totalHours)) * 100)) : 0;

  return (
    <div className="space-y-8 max-w-7xl mx-auto h-full flex flex-col animate-in fade-in zoom-in-95 duration-500">
      {/* Premium Header */}
      <div className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-brand-600 via-indigo-700 to-purple-800 p-8 text-white shadow-lg shadow-brand-500/20 border border-brand-500/30">
        <div className="absolute top-0 right-0 -mt-16 -mr-16 w-64 h-64 bg-white opacity-10 rounded-full blur-3xl pointer-events-none"></div>
        <div className="absolute bottom-0 left-0 -mb-16 -ml-16 w-64 h-64 bg-brand-400 opacity-20 rounded-full blur-3xl pointer-events-none"></div>
        
        <div className="relative z-10 flex flex-col md:flex-row md:items-center justify-between gap-6">
          <div>
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/10 backdrop-blur-md border border-white/20 text-xs font-medium text-brand-100 mb-4">
              <Sparkles className="w-3.5 h-3.5" /> EduFlow AI Version 2.0
            </div>
            <h2 className="text-3xl md:text-4xl font-bold tracking-tight mb-2">Aqlli jadvalga xush kelibsiz!</h2>
            <p className="text-brand-100 max-w-xl text-lg font-medium opacity-90">
              {institutionName ? `${institutionName}ning ` : `${t('institution')}ingiz `} 
              dars jadvalini AI yordamida tez, qulay va xatosiz tuzing.
            </p>
          </div>
          <div className="flex-shrink-0">
            <button 
              onClick={() => navigate('/timetable/generate')}
              className="group relative flex items-center gap-3 bg-white text-brand-900 px-6 py-3.5 rounded-xl font-bold transition-all shadow-[0_0_20px_rgba(255,255,255,0.3)] hover:shadow-[0_0_30px_rgba(255,255,255,0.5)] hover:-translate-y-1"
            >
              <BrainCircuit className="w-5 h-5 text-brand-600 group-hover:animate-pulse" />
              <span>AI Yaratish</span>
              <ArrowRight className="w-4 h-4 ml-1 transition-transform group-hover:translate-x-1" />
            </button>
          </div>
        </div>
      </div>

      {/* Stats Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-5">
        {stats.map((stat) => (
          <div 
            key={stat.label} 
            onClick={() => navigate(stat.to)} 
            className={`group relative bg-card/60 backdrop-blur-xl border rounded-2xl p-6 flex flex-col gap-3 cursor-pointer hover:shadow-xl hover:shadow-${stat.color.split('-')[1]}-500/10 transition-all duration-300 hover:-translate-y-1 overflow-hidden ${stat.border}`}
          >
            <div className={`absolute -right-4 -top-4 w-24 h-24 rounded-full opacity-10 transition-transform duration-500 group-hover:scale-150 ${stat.bg.split(' ')[0]}`}></div>
            <div className="flex items-center justify-between relative z-10">
              <span className="text-sm font-semibold text-muted-foreground uppercase tracking-wider">{stat.label}</span>
              <div className={`p-2.5 rounded-xl ${stat.bg} shadow-sm`}>
                <stat.icon className={`w-5 h-5 ${stat.color}`} />
              </div>
            </div>
            <div className="text-4xl font-extrabold tracking-tight relative z-10 text-slate-800 dark:text-white">
              {stat.count}
            </div>
            <div className="flex items-center gap-1 text-xs font-medium text-muted-foreground mt-1 opacity-0 transform translate-y-2 transition-all duration-300 group-hover:opacity-100 group-hover:translate-y-0">
              Boshqarish <ArrowRight className="w-3 h-3" />
            </div>
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 flex-1">
        
        {/* Main Status Card */}
        <div className="lg:col-span-2 flex flex-col">
          <div className="bg-card border border-slate-200 dark:border-slate-800 rounded-2xl p-8 shadow-sm flex-1 flex flex-col relative overflow-hidden">
            <div className="flex items-center justify-between mb-8 z-10 relative">
              <h3 className="text-xl font-bold flex items-center gap-2">
                <Activity className="w-5 h-5 text-brand-500" /> Jadval Holati
              </h3>
              <div className="px-3 py-1 rounded-full bg-slate-100 dark:bg-slate-800 text-xs font-medium text-slate-600 dark:text-slate-300">
                Jonli statistika
              </div>
            </div>

            {timetable.length > 0 ? (
              <div className="flex flex-col md:flex-row items-center justify-center gap-12 flex-1 z-10 relative">
                <div className="relative w-40 h-40 flex-shrink-0">
                  <div className="absolute inset-0 bg-brand-500/10 rounded-full blur-2xl animate-pulse"></div>
                  <svg className="w-40 h-40 -rotate-90 relative z-10" viewBox="0 0 100 100">
                    <circle className="text-slate-100 dark:text-slate-800 stroke-current" strokeWidth="8" fill="none" r="42" cx="50" cy="50" />
                    <circle 
                      className="text-brand-500 stroke-current transition-all duration-1000 ease-out drop-shadow-md" 
                      strokeWidth="8" fill="none" r="42" cx="50" cy="50" 
                      strokeDasharray={`${progress * 2.64} 264`} strokeLinecap="round" 
                    />
                  </svg>
                  <div className="absolute inset-0 flex flex-col items-center justify-center z-20">
                    <span className="text-3xl font-extrabold text-slate-800 dark:text-white">{progress}%</span>
                    <span className="text-[10px] uppercase font-bold tracking-wider text-brand-600 dark:text-brand-400 mt-1">Tayyor</span>
                  </div>
                </div>
                
                <div className="text-center md:text-left space-y-4">
                  <div>
                    <h4 className="text-2xl font-bold text-slate-800 dark:text-white flex items-center justify-center md:justify-start gap-2">
                      Jadval Yaratildi! <ShieldCheck className="w-6 h-6 text-green-500" />
                    </h4>
                    <p className="text-muted-foreground mt-2 max-w-sm">
                      <span className="font-semibold text-foreground">{timetable.length}</span> ta dars soati muvaffaqiyatli joylashtirildi. 
                      Konfliktlarsiz, barcha qoidalarga javob beradigan mukammal jadval.
                    </p>
                  </div>
                  <div className="flex items-center justify-center md:justify-start gap-3 pt-2">
                    <button 
                      onClick={() => navigate('/timetable/weekly')} 
                      className="px-6 py-2.5 bg-slate-900 dark:bg-white text-white dark:text-slate-900 rounded-xl hover:opacity-90 transition-opacity font-semibold shadow-md"
                    >
                      Jadvalni ko'rish
                    </button>
                    <button 
                      onClick={() => navigate('/conflicts')} 
                      className="px-6 py-2.5 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 rounded-xl hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors font-semibold"
                    >
                      AI Audit
                    </button>
                  </div>
                </div>
              </div>
            ) : (
              <div className="flex flex-col items-center justify-center flex-1 text-center z-10 relative">
                <div className="w-24 h-24 rounded-full border-4 border-dashed border-slate-200 dark:border-slate-700 flex items-center justify-center mb-6 bg-slate-50 dark:bg-slate-800/50">
                  <Calendar className="w-10 h-10 text-slate-400" />
                </div>
                <h4 className="text-xl font-bold text-slate-800 dark:text-white mb-2">Hali jadval yaratilmagan</h4>
                <p className="text-muted-foreground max-w-md mx-auto mb-8">
                  {totalLessons > 0
                    ? `Sizda ${totalLessons} ta dars bazaga kiritilgan. Endi AI yordamida jadval yaratishingiz mumkin.`
                    : "Jadval tuzishni boshlash uchun dastlabki ma'lumotlarni kiriting yoki tayyor Excel shablonidan import qiling."}
                </p>
                {totalLessons > 0 ? (
                  <button onClick={() => navigate('/timetable/generate')} className="px-8 py-3 bg-brand-600 text-white rounded-xl hover:bg-brand-700 transition-all font-semibold shadow-md shadow-brand-500/20 hover:-translate-y-0.5">
                    Hoziroq yaratish
                  </button>
                ) : (
                  <button onClick={() => navigate('/import')} className="px-8 py-3 bg-brand-100 text-brand-700 dark:bg-brand-900/30 dark:text-brand-300 rounded-xl hover:bg-brand-200 dark:hover:bg-brand-900/50 transition-all font-semibold">
                    Ma'lumotlarni import qilish
                  </button>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Quick Actions Card */}
        <div className="bg-card border border-slate-200 dark:border-slate-800 rounded-2xl p-6 shadow-sm flex flex-col">
          <h3 className="text-lg font-bold mb-6">Tezkor amallar</h3>
          <div className="flex flex-col gap-4 flex-1">
            <button
              onClick={() => navigate('/timetable/generate')}
              className="group flex items-center p-4 rounded-xl border border-transparent bg-slate-50 hover:bg-white hover:border-brand-200 hover:shadow-md dark:bg-slate-800/50 dark:hover:bg-slate-800 dark:hover:border-brand-800 transition-all text-left"
            >
              <div className="w-12 h-12 rounded-full bg-brand-100 dark:bg-brand-900/40 text-brand-600 flex items-center justify-center shrink-0 mr-4 group-hover:scale-110 transition-transform">
                <Calendar className="w-6 h-6" />
              </div>
              <div>
                <h4 className="font-semibold text-sm text-slate-800 dark:text-slate-200">Jadval Yaratish</h4>
                <p className="text-xs text-muted-foreground mt-0.5">AI orqali yangi dars jadvalini shakllantirish</p>
              </div>
            </button>
            
            <button
              onClick={() => navigate('/import')}
              className="group flex items-center p-4 rounded-xl border border-transparent bg-slate-50 hover:bg-white hover:border-emerald-200 hover:shadow-md dark:bg-slate-800/50 dark:hover:bg-slate-800 dark:hover:border-emerald-800 transition-all text-left"
            >
              <div className="w-12 h-12 rounded-full bg-emerald-100 dark:bg-emerald-900/40 text-emerald-600 flex items-center justify-center shrink-0 mr-4 group-hover:scale-110 transition-transform">
                <Upload className="w-6 h-6" />
              </div>
              <div>
                <h4 className="font-semibold text-sm text-slate-800 dark:text-slate-200">Ma'lumotlarni Import</h4>
                <p className="text-xs text-muted-foreground mt-0.5">Excel orqali o'qituvchi va darslarni yuklash</p>
              </div>
            </button>
            
            <button
              onClick={() => navigate('/ai')}
              className="group flex items-center p-4 rounded-xl border border-transparent bg-slate-900 hover:bg-black hover:shadow-lg dark:bg-slate-100 dark:hover:bg-white transition-all text-left mt-auto"
            >
              <div className="w-12 h-12 rounded-full bg-white/10 dark:bg-black/10 flex items-center justify-center shrink-0 mr-4 group-hover:rotate-12 transition-transform">
                <Sparkles className="w-6 h-6 text-white dark:text-slate-900" />
              </div>
              <div>
                <h4 className="font-semibold text-sm text-white dark:text-slate-900">AI Assistent</h4>
                <p className="text-xs text-slate-300 dark:text-slate-600 mt-0.5">Savol bering va maslahat oling</p>
              </div>
            </button>
          </div>
        </div>
        
      </div>
    </div>
  );
}
