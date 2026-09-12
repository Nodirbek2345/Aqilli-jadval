import { useState, useRef } from 'react';
import { Upload, CheckCircle, AlertCircle, FileCode2, ArrowRight } from 'lucide-react';
import { useDataStore } from '../../stores/useDataStore';
import { XMLParser } from 'fast-xml-parser';

const uniqueId = () => Math.random().toString(36).substring(2, 9) + Date.now().toString(36);

export function ImportPage() {
  const { importData } = useDataStore();
  const [status, setStatus] = useState<'idle' | 'success' | 'error'>('idle');
  const [message, setMessage] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);

  const handleFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    try {
      const text = await file.text();

      if (file.name.endsWith('.xml') || file.name.endsWith('.roz')) {
        let jsonObj: any = null;
        let isRozError = false;

        try {
          const parser = new XMLParser({ ignoreAttributes: false, attributeNamePrefix: "" });
          jsonObj = parser.parse(text);
          if (!jsonObj || !jsonObj.timetable) {
            isRozError = true;
          }
        } catch (e) {
          isRozError = true;
        }

        if (isRozError) {
          if (file.name.endsWith('.roz')) {
            throw new Error("Siz aSc dasturining maxsus yopiq (.roz) faylini yukladingiz. Buni to'g'ridan to'g'ri o'qish imkonsiz. Iltimos, aSc dasturida: 'Файл -> Экспорт -> aSc Timetables XML' ni bosib, chiqqan XML faylni yuklang!");
          } else {
            throw new Error("Bu aSc Timetables XML fayli emas!");
          }
        }

        const data = jsonObj.timetable;
        
        // Parsing Helpers (aSc exports arrays if multiple, objects if single, or undefined if none)
        const toArray = (obj: any) => {
          if (!obj) return [];
          return Array.isArray(obj) ? obj : [obj];
        };

        const importedSubjects: any[] = [];
        const importedTeachers: any[] = [];
        const importedGroups: any[] = [];
        const importedRooms: any[] = [];

        // 1. Subjects
        if (data.subjects && data.subjects.subject) {
          const subjects = toArray(data.subjects.subject);
          subjects.forEach((s: any) => {
            importedSubjects.push({
              id: s.id ? String(s.id) : uniqueId(),
              name: s.name || s.short || 'Noma\'lum fan',
              shortName: s.short || s.name || '',
              weeklyHours: 2,
              type: 'academic',
              color: s.color || ''
            });
          });
        }

        // 2. Teachers
        if (data.teachers && data.teachers.teacher) {
          const teachers = toArray(data.teachers.teacher);
          teachers.forEach((t: any) => {
            const firstName = t.firstname || '';
            const lastName = t.lastname || '';
            let fullName = t.name || t.short || `${firstName} ${lastName}`.trim();
            if (!fullName) fullName = 'Noma\'lum o\'qituvchi';
            
            importedTeachers.push({
              id: t.id ? String(t.id) : uniqueId(),
              name: fullName,
              phone: t.mobile || t.phone || '',
              email: t.email || '',
              subjects: [], 
              maxHoursPerWeek: 36
            });
          });
        }

        // 3. Classes (Groups)
        if (data.classes && data.classes.class) {
          const classes = toArray(data.classes.class);
          classes.forEach((c: any) => {
            importedGroups.push({
              id: c.id ? String(c.id) : uniqueId(),
              name: c.name || c.short || 'Noma\'lum sinf',
              studentCount: parseInt(c.studentcount) || 30,
              shift: 1,
              grade: 1
            });
          });
        }

        // 4. Classrooms (Rooms)
        if (data.classrooms && data.classrooms.classroom) {
          const rooms = toArray(data.classrooms.classroom);
          rooms.forEach((r: any) => {
            importedRooms.push({
              id: r.id ? String(r.id) : uniqueId(),
              name: r.name || r.short || 'Noma\'lum xona',
              capacity: parseInt(r.capacity) || 30,
              type: 'classroom',
              building: r.buildingid || ''
            });
          });
        }

        // 5. Lessons
        const importedLessons: any[] = [];
        if (data.lessons && data.lessons.lesson) {
          const lessons = toArray(data.lessons.lesson);
          lessons.forEach((l: any) => {
            const teacherIds = l.teacherids ? String(l.teacherids).split(',').map(s => s.trim()).filter(Boolean) : [];
            const groupIds = l.classids ? String(l.classids).split(',').map(s => s.trim()).filter(Boolean) : [];
            const subjectId = l.subjectid ? String(l.subjectid) : '';

            // Bitta dars bir nechta sinfga biriktirilgan bo'lishi mumkin (masalan, potok darslar)
            // Bizning tizim har bir guruh uchun alohida dars ob'ektini talab qiladi
            if (subjectId && groupIds.length > 0) {
              groupIds.forEach((gId: string) => {
                importedLessons.push({
                  id: uniqueId(), // original l.id duplicate bo'lishi mumkin
                  subjectId: subjectId,
                  teacherIds: teacherIds,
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

        importData(finalData);

        const counts = [];
        if (importedTeachers.length) counts.push(`${importedTeachers.length} o'qituvchi`);
        if (importedGroups.length) counts.push(`${importedGroups.length} guruh`);
        if (importedSubjects.length) counts.push(`${importedSubjects.length} fan`);
        if (importedRooms.length) counts.push(`${importedRooms.length} xona`);
        if (importedLessons.length) counts.push(`${importedLessons.length} ta dars`);
        
        setMessage(`aSc Timetables ma'lumotlari yuklandi: ${counts.join(', ')}`);
        setStatus('success');

      } else if (file.name.endsWith('.json')) {
        const data = JSON.parse(text);
        importData(data);
        const counts = [];
        if (data.teachers?.length) counts.push(`${data.teachers.length} o'qituvchi`);
        if (data.groups?.length) counts.push(`${data.groups.length} guruh`);
        if (data.subjects?.length) counts.push(`${data.subjects.length} fan`);
        if (data.rooms?.length) counts.push(`${data.rooms.length} xona`);
        setMessage(`Muvaffaqiyatli import qilindi: ${counts.join(', ')}`);
        setStatus('success');
      } else if (file.name.endsWith('.csv')) {
        const lines = text.trim().split('\n');
        if (lines.length < 2) throw new Error('Fayl bo\'sh');
        const headers = lines[0].split(',').map((h) => h.trim().toLowerCase());
        const items = lines.slice(1).map((line) => {
          const values = line.split(',').map((v) => v.trim());
          const obj: Record<string, string> = {};
          headers.forEach((h, i) => { obj[h] = values[i] || ''; });
          return obj;
        });

        if (headers.includes('name') && headers.includes('phone')) {
          importData({ teachers: items.map((r) => ({ name: r.name, phone: r.phone || '', email: r.email || '', subjects: [], maxHoursPerWeek: Number(r.maxhours) || 18 })) });
          setMessage(`${items.length} ta o'qituvchi import qilindi!`);
        } else if (headers.includes('name') && headers.includes('studentcount')) {
          importData({ groups: items.map((r) => ({ name: r.name, studentCount: Number(r.studentcount) || 30, shift: Number(r.shift) || 1, grade: Number(r.grade) || 1 })) });
          setMessage(`${items.length} ta guruh import qilindi!`);
        } else if (headers.includes('name') && headers.includes('weeklyhours')) {
          importData({ subjects: items.map((r) => ({ name: r.name, shortName: r.shortname || '', weeklyHours: Number(r.weeklyhours) || 2, type: (r.type as 'academic') || 'academic', color: '' })) });
          setMessage(`${items.length} ta fan import qilindi!`);
        } else if (headers.includes('name') && headers.includes('capacity')) {
          importData({ rooms: items.map((r) => ({ name: r.name, capacity: Number(r.capacity) || 30, type: (r.type as 'classroom') || 'classroom', building: r.building || '' })) });
          setMessage(`${items.length} ta xona import qilindi!`);
        } else {
          throw new Error("CSV ustunlari tanib bo'lmadi. 'name' ustuni bo'lishi kerak.");
        }
        setStatus('success');
      } else {
        throw new Error("Faqat .xml, .json yoki .csv fayllar qo'llab-quvvatlanadi");
      }
    } catch (err) {
      setMessage(err instanceof Error ? err.message : "Faylni o'qishda xatolik yuz berdi");
      setStatus('error');
    }

    if (fileRef.current) fileRef.current.value = '';
  };

  return (
    <div className="h-full flex flex-col gap-8 max-w-5xl mx-auto w-full animate-in fade-in duration-500 relative">
      {/* Background Decor */}
      <div className="absolute top-0 right-0 w-[400px] h-[400px] bg-brand-500/5 rounded-full blur-[100px] pointer-events-none -z-10"></div>
      
      <div>
        <h2 className="text-3xl font-bold flex items-center gap-3">
          <Upload className="w-8 h-8 text-brand-600" /> Ma'lumotlarni Import qilish
        </h2>
        <p className="text-muted-foreground mt-2 text-lg">
          Mavjud dars jadvali ma'lumotlarini tez va oson tizimga yuklang
        </p>
      </div>

      {status !== 'idle' && (
        <div className={`flex items-center gap-4 p-5 rounded-2xl border shadow-sm animate-in slide-in-from-top-4 ${status === 'success' ? 'bg-green-50 dark:bg-green-900/20 border-green-200 dark:border-green-800 text-green-700 dark:text-green-300' : 'bg-red-50 dark:bg-red-900/20 border-red-200 dark:border-red-800 text-red-700 dark:text-red-300'}`}>
          <div className={`p-2 rounded-xl ${status === 'success' ? 'bg-green-100 dark:bg-green-800/50' : 'bg-red-100 dark:bg-red-800/50'}`}>
            {status === 'success' ? <CheckCircle className="w-6 h-6 shrink-0 text-green-600 dark:text-green-400" /> : <AlertCircle className="w-6 h-6 shrink-0 text-red-600 dark:text-red-400" />}
          </div>
          <span className="text-base font-medium flex-1">{message}</span>
          <button onClick={() => setStatus('idle')} className="text-sm font-bold opacity-70 hover:opacity-100 uppercase tracking-wider px-3 py-1.5 hover:bg-black/5 dark:hover:bg-white/10 rounded-lg transition-colors">Yopish</button>
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
        {/* aSc Import Section */}
        <div className="bg-gradient-to-br from-brand-50 to-brand-100/30 dark:from-brand-900/20 dark:to-brand-800/10 border border-brand-200/50 dark:border-brand-800/50 rounded-3xl p-8 relative overflow-hidden group hover:shadow-xl hover:shadow-brand-500/10 transition-all duration-300">
          <div className="absolute -right-10 -top-10 w-40 h-40 bg-brand-500/10 rounded-full blur-3xl group-hover:bg-brand-500/20 transition-all duration-500" />
          
          <div className="flex items-center gap-4 mb-8 relative">
            <div className="w-16 h-16 bg-white dark:bg-slate-800 rounded-2xl shadow-md flex items-center justify-center shrink-0 border border-brand-100 dark:border-slate-700 group-hover:scale-105 transition-transform duration-300">
              <span className="font-extrabold text-brand-600 text-2xl tracking-tight">aSc</span>
            </div>
            <div>
              <h3 className="font-bold text-xl leading-tight">aSc Timetables</h3>
              <p className="text-muted-foreground mt-1">Eski jadvalingizni bir zumda ko'chiring</p>
            </div>
          </div>

          <div className="space-y-6 relative">
            <div className="flex flex-col gap-3 p-5 bg-white/60 dark:bg-slate-800/50 backdrop-blur-md rounded-2xl border border-white/40 dark:border-slate-700 shadow-sm">
              <p className="font-semibold text-brand-700 dark:text-brand-300 text-sm">Faylni qanday yuklash kerak?</p>
              <div className="flex items-center gap-2 opacity-90 overflow-x-auto pb-2">
                <span className="bg-brand-100 dark:bg-brand-900/60 px-3 py-1.5 rounded-lg text-xs font-bold shadow-sm whitespace-nowrap text-brand-800 dark:text-brand-200">Файл</span>
                <ArrowRight className="w-4 h-4 text-brand-400 shrink-0" />
                <span className="bg-brand-100 dark:bg-brand-900/60 px-3 py-1.5 rounded-lg text-xs font-bold shadow-sm whitespace-nowrap text-brand-800 dark:text-brand-200">Экспорт</span>
                <ArrowRight className="w-4 h-4 text-brand-400 shrink-0" />
                <span className="bg-brand-100 dark:bg-brand-900/60 px-3 py-1.5 rounded-lg text-xs font-bold shadow-sm whitespace-nowrap text-brand-800 dark:text-brand-200">aSc Timetables XML</span>
              </div>
              <p className="text-xs text-muted-foreground mt-1 font-medium">
                Diqqat: .roz fayli to'g'ridan-to'g'ri o'qilmaydi. Yuqoridagi ketma-ketlikda XML qilib saqlang.
              </p>
            </div>

            <button 
              onClick={(e) => { e.stopPropagation(); fileRef.current?.click(); }}
              className="w-full flex items-center justify-center gap-3 py-4 bg-gradient-to-r from-brand-600 to-indigo-600 text-white font-bold rounded-2xl hover:from-brand-700 hover:to-indigo-700 transition-all shadow-[0_4px_20px_rgba(79,70,229,0.3)] hover:shadow-[0_4px_25px_rgba(79,70,229,0.4)] active:scale-[0.98] group-hover:-translate-y-0.5"
            >
              <FileCode2 className="w-5 h-5" /> XML Faylni Tanlash
            </button>
          </div>
        </div>

        {/* Standard Import Section */}
        <div className="bg-card/50 backdrop-blur-sm border border-slate-200 dark:border-slate-800 rounded-3xl p-8 flex flex-col justify-between hover:shadow-xl transition-all duration-300 hover:border-slate-300 dark:hover:border-slate-700 group">
          <div>
            <div className="flex items-center gap-4 mb-8">
              <div className="w-16 h-16 bg-slate-100 dark:bg-slate-800/80 rounded-2xl flex items-center justify-center shrink-0 border border-slate-200 dark:border-slate-700 group-hover:scale-105 transition-transform duration-300">
                <Upload className="w-7 h-7 text-slate-500 dark:text-slate-400" />
              </div>
              <div>
                <h3 className="font-bold text-xl leading-tight">Standart Import</h3>
                <p className="text-muted-foreground mt-1">JSON yoki CSV orqali ma'lumot qoshing</p>
              </div>
            </div>

            <p className="text-slate-600 dark:text-slate-400 mb-6 leading-relaxed">
              Agar sizda oldindan tayyorlangan o'qituvchilar yoki guruhlar ro'yxati excel(csv) shaklida bo'lsa, ularni to'g'ridan-to'g'ri yuklashingiz mumkin.
            </p>
          </div>
          
          <button 
            onClick={(e) => { e.stopPropagation(); fileRef.current?.click(); }}
            className="w-full flex items-center justify-center gap-3 py-4 border-2 border-dashed border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 font-bold rounded-2xl hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-all active:scale-[0.98] hover:border-brand-400 dark:hover:border-brand-600 group-hover:-translate-y-0.5 hover:text-brand-600 dark:hover:text-brand-400"
          >
            Fayl tanlash (CSV/JSON)
          </button>
        </div>
      </div>
      <input ref={fileRef} type="file" onChange={handleFile} className="hidden" />
    </div>
  );
}
