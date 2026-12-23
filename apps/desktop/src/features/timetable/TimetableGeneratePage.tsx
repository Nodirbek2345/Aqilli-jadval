import { useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { Sparkles, CheckCircle2, Loader2, ArrowRight, BrainCircuit, ShieldCheck, Zap } from 'lucide-react';
import { useDataStore } from '../../stores/useDataStore';
import { useNavigate } from 'react-router-dom';

const STEPS = [
  'Ma\'lumotlar tahlil qilinmoqda...',
  'Ma\'lumotlar bazasi optimallashtirildi',
  'AI modeli qurilmoqda...',
  'Generatsiya va Backtracking',
  'Jadvalni optimallashtirish...',
  'Konfliktlarni hisoblash',
  'Yakuniy tekshiruv va Saqlash',
  'Mukammal jadval tayyor!'
];

import { useTerminology } from '../../hooks/useTerminology';

export function TimetableGeneratePage() {
  const { teachers, groups, subjects, rooms, lessons, constraints, setTimetable, setTimetableId } = useDataStore(
    useShallow((s) => ({
      teachers: s.teachers,
      groups: s.groups,
      subjects: s.subjects,
      rooms: s.rooms,
      lessons: s.lessons,
      constraints: s.constraints,
      setTimetable: s.setTimetable,
      setTimetableId: s.setTimetableId,
    }))
  );
  const { t } = useTerminology();
  const navigate = useNavigate();

  const [generating, setGenerating] = useState(false);
  const [currentStep, setCurrentStep] = useState(0);
  const [progress, setProgress] = useState(0);
  const [errorMsg, setErrorMsg] = useState('');

  const stats = {
    teachers: teachers.length,
    groups: groups.length,
    subjects: subjects.length,
    rooms: rooms.length,
    lessons: lessons.length,
  };

  const isReady = stats.teachers > 0 && stats.groups > 0 && stats.subjects > 0 && stats.lessons > 0;

  const startGeneration = async () => {
    if (!isReady) return;
    setGenerating(true);
    setCurrentStep(0);
    setProgress(0);
    setErrorMsg('');

    let unlisten: any;
    
    try {
      const { invoke } = await import('@tauri-apps/api/core');
      const { listen } = await import('@tauri-apps/api/event');

      unlisten = await listen<string>('generate-progress', (event) => {
        const p = event.payload;
        if (p === 'VALIDATING_DATA') { setCurrentStep(0); setProgress(5); }
        else if (p === 'BUILDING_CONSTRAINT_MODEL') { setCurrentStep(2); setProgress(15); }
        else if (p === 'GENERATING_CANDIDATE') { setCurrentStep(3); setProgress(30); }
        else if (p === 'BACKTRACKING') { setCurrentStep(3); setProgress(45); }
        else if (p === 'OPTIMIZING') { setCurrentStep(4); setProgress(60); }
        else if (p === 'CHECKING_CONFLICTS') { setCurrentStep(5); setProgress(75); }
        else if (p === 'CALCULATING_SCORE') { setCurrentStep(5); setProgress(80); }
        else if (p === 'FINAL_VALIDATION') { setCurrentStep(6); setProgress(85); }
        else if (p === 'SAVING') { setCurrentStep(6); setProgress(95); }
        else if (p === 'COMPLETED') { setCurrentStep(7); setProgress(100); }
        else if (p === 'UNFEASIBLE') { 
          setErrorMsg("Jadval tuzish imkonsiz (Unfeasible). Qoidalarni biroz yumshatib ko'ring yoki xonalar sonini ko'paytiring.");
          setGenerating(false);
        }
      });

      // Send ALL frontend data to backend for generation
      const result: any = await invoke('generate_timetable', { 
        request: { 
          institutionId: "00000000-0000-0000-0000-000000000000", 
          seed: Math.floor(Math.random() * 1000000),
          lessons: lessons.map(l => ({
            id: l.id,
            subjectId: l.subjectId,
            teacherIds: l.teacherIds,
            groupId: l.groupId,
            weeklyHours: l.weeklyHours,
            isSplit: l.teachingMode === 'SplitTeaching',
          })),
          rooms: rooms.map(r => ({
            id: r.id,
            name: r.name,
            capacity: r.capacity,
            type: r.type,
          })),
          groups: groups.map(g => ({
            id: g.id,
            name: g.name,
            studentCount: g.studentCount,
          })),
          subjects: subjects.map(s => ({
            id: s.id,
            name: s.name,
            shortName: s.shortName,
            weeklyHours: s.weeklyHours,
            type: s.type,
          })),
          consecutiveSubjectIds: constraints
            .filter(c => c.isActive && c.type === 'consecutive_lessons' && c.params?.subjectId)
            .map(c => c.params.subjectId),
        } 
      });
      console.log("Timetable Generation Result:", result);
      
      // Use entries returned directly from backend
      const entries = result.entries || [];
      
      // Update global store
      setTimetable(entries);
      setTimetableId(result.timetableId);
      
      setTimeout(() => {
        navigate('/timetable/weekly');
      }, 1500);
    } catch (e: any) {
      console.error(e);
      const errorStr = typeof e === 'string' ? e : (e?.message || JSON.stringify(e));
      if (errorStr.includes('sabablar:') || errorStr.includes('bo\'sh joy topilmadi')) {
        setErrorMsg(errorStr);
      } else if (errorStr.includes('Unfeasible') || errorStr.includes('imkonsiz')) {
        setErrorMsg("Jadval tuzish imkonsiz. Sabab: xonalar yetarli emas yoki qoidalar juda qattiq. Xonalar qo'shing yoki ba'zi qoidalarni o'chiring.");
      } else {
        setErrorMsg("Xatolik yuz berdi: " + errorStr);
      }
      setGenerating(false);
    } finally {
      if (unlisten) unlisten();
    }
  };

  return (
    <div className="h-full flex flex-col items-center justify-center p-6 bg-slate-50 dark:bg-slate-900 relative overflow-hidden">
      <div className="max-w-3xl w-full flex flex-col items-center text-center space-y-8 relative z-10">
        
        {/* Header */}
        <div className="space-y-4">
          <div className="w-20 h-20 bg-gradient-to-br from-brand-100 to-indigo-100 dark:from-brand-900/40 dark:to-indigo-900/40 text-brand-600 rounded-2xl flex items-center justify-center mx-auto relative shadow-md border border-brand-200 dark:border-brand-800">
            <BrainCircuit className="w-10 h-10" />
          </div>
          <div>
            <h1 className="text-4xl md:text-5xl font-extrabold tracking-tight mb-4 bg-clip-text text-transparent bg-gradient-to-r from-slate-900 to-slate-600 dark:from-white dark:to-slate-400">
              AI Jadval Yaratish
            </h1>
            <p className="text-lg text-slate-600 dark:text-slate-400 max-w-xl mx-auto font-medium">
              EduFlow 2.0 sun'iy intellekt modeli millionlab kombinatsiyalarni hisoblab, siz uchun eng optimal dars jadvalini shakllantiradi.
            </p>
          </div>
        </div>

        {/* Status / Main Action */}
        {!generating ? (
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-8 w-full shadow-md">
            <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-5 mb-6">
              <h3 className="font-bold text-lg flex items-center gap-2">
                <ShieldCheck className="w-5 h-5 text-green-500" /> Tizim tayyorgarligi
              </h3>
              <span className="text-xs font-semibold px-3 py-1 bg-slate-100 dark:bg-slate-800 rounded-full">
                Pre-check
              </span>
            </div>
            
            <div className="grid grid-cols-2 md:grid-cols-3 gap-4 md:gap-6 mb-8">
              <StatusItem label={t('teachers')} count={stats.teachers} />
              <StatusItem label={t('groups')} count={stats.groups} />
              <StatusItem label={t('subjects')} count={stats.subjects} />
              <StatusItem label={t('rooms')} count={stats.rooms} forceReady />
              <StatusItem label={t('lessons')} count={stats.lessons} />
              <StatusItem label="Qoidalar" count={1} forceReady hideZero />
            </div>

            <div>
              {isReady ? (
                <button
                  onClick={startGeneration}
                  className="w-full relative overflow-hidden group flex items-center justify-center gap-3 bg-gradient-to-r from-brand-600 via-indigo-600 to-brand-700 text-white p-5 rounded-2xl text-lg font-bold transition-all hover:shadow-[0_0_40px_rgba(79,70,229,0.4)] hover:-translate-y-1"
                >
                  <div className="absolute inset-0 bg-white/20 translate-y-[-100%] group-hover:translate-y-[100%] transition-transform duration-500"></div>
                  <Sparkles className="w-6 h-6" />
                  <span>JADVALNI GENERATSIYA QILISH</span>
                  <Zap className="w-5 h-5 ml-2" />
                </button>
              ) : (
                <div className="p-5 bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-900/50 text-amber-800 dark:text-amber-300 rounded-2xl text-sm font-medium flex items-start gap-3 text-left">
                  <div className="w-2 h-2 rounded-full bg-amber-500 mt-1.5 shrink-0"></div>
                  <p>AI jadval yaratishi uchun barcha ma'lumotlarni (darslar, o'qituvchilar, guruhlar) to'ldirishingiz yoki Excel orqali import qilishingiz kerak.</p>
                </div>
              )}
            </div>
          </div>
        ) : (
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-8 w-full shadow-lg relative overflow-hidden">
            <div className="absolute top-0 left-0 w-full h-1 bg-slate-100 dark:bg-slate-800">
              <div 
                className="h-full bg-gradient-to-r from-brand-500 to-indigo-500 transition-all duration-300 ease-out"
                style={{ width: `${progress}%` }}
              ></div>
            </div>

            <h3 className="font-extrabold text-2xl md:text-3xl text-center bg-clip-text text-transparent bg-gradient-to-r from-brand-600 to-indigo-600 mb-8">
              {errorMsg ? "Xatolik yuz berdi" : STEPS[currentStep]}
            </h3>
            
            {errorMsg && (
              <div className="p-4 mb-6 bg-red-50 text-red-600 rounded-xl text-center font-bold border border-red-200">
                {errorMsg}
              </div>
            )}
            
            {/* Progress Visualization */}
            <div className="space-y-8 max-w-lg mx-auto">
              
              <div className="relative pt-8 pb-4">
                <div className="flex items-center justify-between text-xs font-bold uppercase tracking-wider mb-3">
                  <span className={currentStep >= 0 ? 'text-brand-600' : 'text-slate-400'}>Tahlil</span>
                  <span className={currentStep >= 1 ? 'text-indigo-600' : 'text-slate-400'}>AI Engine</span>
                  <span className={currentStep >= 4 ? 'text-purple-600' : 'text-slate-400'}>Natija</span>
                </div>
                
                <div className="h-4 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden relative shadow-inner">
                  <div 
                    className="absolute left-0 top-0 h-full bg-gradient-to-r from-brand-500 via-indigo-500 to-purple-500 transition-[width] duration-300 ease-out"
                    style={{ width: `${Math.max(5, progress)}%` }}
                  />
                </div>
                <div className="absolute top-0 left-1/2 -translate-x-1/2 font-bold text-3xl text-slate-800 dark:text-white mt-1 opacity-10">
                  {progress}%
                </div>
              </div>

              <div className="bg-slate-50 dark:bg-slate-800/50 p-6 rounded-2xl border border-slate-100 dark:border-slate-700/50 space-y-4">
                <StepRow label="Ma'lumotlar bazasi tekshirilmoqda" done={currentStep >= 1} active={currentStep === 0} />
                <StepRow label="Vaqt taqsimoti va dars slotlari joylanishi" done={currentStep >= 2} active={currentStep === 1} />
                <StepRow label="Cheklovlarni minimallashtirish algoritmi" done={currentStep >= 3} active={currentStep === 2} />
                <StepRow label="O'qituvchi va xonalar konfliktini yechish" done={currentStep >= 4} active={currentStep === 3} />
              </div>
            </div>

            {currentStep >= 7 && (
              <div className="pt-8 flex flex-col items-center animate-in zoom-in duration-500">
                <div className="w-20 h-20 bg-green-100 dark:bg-green-900/30 text-green-500 rounded-full flex items-center justify-center mb-6 shadow-lg shadow-green-500/20 border border-green-200 dark:border-green-800">
                  <CheckCircle2 className="w-10 h-10" />
                </div>
                <p className="text-lg font-bold text-green-600 mb-4">Jadval muvaffaqiyatli yaratildi!</p>
                <button
                  onClick={() => navigate('/timetable/weekly')}
                  className="flex items-center gap-3 px-8 py-4 bg-slate-900 dark:bg-white text-white dark:text-slate-900 hover:scale-105 rounded-2xl font-bold text-lg transition-all shadow-xl"
                >
                  Jadvalni ko'rish <ArrowRight className="w-5 h-5" />
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

function StatusItem({ label, count, forceReady, hideZero = false }: { label: string, count: number, forceReady?: boolean, hideZero?: boolean }) {
  const ready = forceReady || count > 0;
  return (
    <div className={`flex flex-col items-center p-4 rounded-2xl border transition-all duration-300 ${ready ? 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 shadow-sm hover:shadow-md' : 'bg-slate-50 dark:bg-slate-900/50 border-dashed border-slate-300 dark:border-slate-700 opacity-70'}`}>
      <span className={`text-3xl font-extrabold mb-1 ${ready ? 'text-slate-800 dark:text-white' : 'text-slate-400'}`}>
        {count > 0 ? count : (hideZero && forceReady ? '✓' : '0')}
      </span>
      <div className="flex items-center gap-1.5 mt-1">
        {ready ? <div className="w-2 h-2 rounded-full bg-green-500 shadow-[0_0_5px_rgba(34,197,94,0.5)]" /> : <div className="w-2 h-2 rounded-full bg-slate-300 dark:bg-slate-600" />}
        <span className="font-semibold text-xs text-slate-500 dark:text-slate-400 uppercase tracking-wide">{label}</span>
      </div>
    </div>
  );
}

function StepRow({ label, done, active }: { label: string, done: boolean, active: boolean }) {
  return (
    <div className={`flex items-center gap-4 text-sm transition-all duration-300 ${done ? 'text-slate-700 dark:text-slate-300' : active ? 'text-brand-600 dark:text-brand-400 font-bold scale-[1.02] transform origin-left' : 'text-slate-400 dark:text-slate-600'}`}>
      <div className={`w-6 h-6 rounded-full flex items-center justify-center shrink-0 transition-colors duration-300 ${done ? 'bg-green-100 text-green-500' : active ? 'bg-brand-100 text-brand-600' : 'bg-slate-100 dark:bg-slate-800'}`}>
        {done ? (
          <CheckCircle2 className="w-4 h-4" />
        ) : active ? (
          <Loader2 className="w-4 h-4 animate-spin" />
        ) : (
          <div className="w-2 h-2 rounded-full bg-slate-300 dark:bg-slate-600" />
        )}
      </div>
      <span>{label}</span>
    </div>
  );
}
