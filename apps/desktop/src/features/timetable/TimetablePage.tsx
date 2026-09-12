import { useState, useRef, useMemo } from 'react';
import { useDataStore } from '../../stores/useDataStore';
import { Calendar, Loader2, Trash2, Printer, FileText, FileSpreadsheet, Image as ImageIcon, ChevronDown, Sparkles, Filter, Users, UserCog, DoorOpen } from 'lucide-react';
import { invoke } from '@tauri-apps/api/core';
import { save } from '@tauri-apps/plugin-dialog';
import html2canvas from 'html2canvas';
import { jsPDF } from 'jspdf';
import { useNavigate } from 'react-router-dom';
import { AiAuditPanel } from '../../components/AiAuditPanel';
import { useTerminology } from '../../hooks/useTerminology';

const DAYS = ['Dushanba', 'Seshanba', 'Chorshanba', 'Payshanba', 'Juma', 'Shanba'];
const SLOTS = ['1-soat\n8:00-8:45', '2-soat\n8:55-9:40', '3-soat\n9:50-10:35', '4-soat\n10:50-11:35', '5-soat\n11:45-12:30', '6-soat\n12:40-13:25', '7-soat\n13:35-14:20'];

export function TimetablePage({ viewMode = 'weekly' }: { viewMode?: 'weekly' | 'daily' | 'group' | 'teacher' | 'room' }) {
  const { lessons, timetable, timetableId, rooms, subjects, teachers, groups, clearTimetable, institutionName } = useDataStore();
  const { t } = useTerminology();
  const [generating] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [exportDropdownOpen, setExportDropdownOpen] = useState(false);
  
  const [selectedGroupId, setSelectedGroupId] = useState<string>('');
  const [selectedTeacherId, setSelectedTeacherId] = useState<string>('');
  const [selectedRoomId, setSelectedRoomId] = useState<string>('');
  const [selectedDay, setSelectedDay] = useState<number>(0);
  
  const timetableRef = useRef<HTMLDivElement>(null);
  const navigate = useNavigate();

  // Set initial selections when data loads
  useMemo(() => {
    if (groups.length > 0 && !selectedGroupId) setSelectedGroupId(groups[0].id);
    if (teachers.length > 0 && !selectedTeacherId) setSelectedTeacherId(teachers[0].id);
    if (rooms.length > 0 && !selectedRoomId) setSelectedRoomId(rooms[0].id);
  }, [groups, teachers, rooms]);

  const generate = () => {
    navigate('/timetable/generate');
  };

  const getLesson = (id: string) => lessons.find((l) => l.id === id);
  const getName = (list: { id: string; name: string }[], id: string) => list.find((x) => x.id === id)?.name || '';

  const handleExport = async (format: 'pdf' | 'png' | 'excel' | 'print') => {
    setExporting(true);
    setExportDropdownOpen(false);

    try {
      if (format === 'excel') {
        if (!timetableId) {
          alert("Timetable ID yo'q. Excelga eksport qilish uchun jadvalni AI orqali qayta yarating.");
          return;
        }
        const path = await save({
          filters: [{ name: 'Excel', extensions: ['xlsx'] }],
          defaultPath: 'jadval.xlsx'
        });
        if (path) {
          await invoke('export_excel', { id: timetableId, path });
          alert("Excel fayl muvaffaqiyatli saqlandi!");
        }
      } else if (format === 'print') {
        window.print();
      } else if (format === 'pdf' || format === 'png') {
        if (!timetableRef.current) return;
        
        // Temporarily adjust styles for full capture if needed
        const originalOverflow = timetableRef.current.style.overflow;
        timetableRef.current.style.overflow = 'visible';
        
        const isDark = document.documentElement.classList.contains('dark');
        const canvas = await html2canvas(timetableRef.current, { 
          scale: 2, 
          useCORS: true, 
          backgroundColor: isDark ? '#0f172a' : '#ffffff',
          windowWidth: timetableRef.current.scrollWidth,
          windowHeight: timetableRef.current.scrollHeight
        });
        
        timetableRef.current.style.overflow = originalOverflow;
        
        if (format === 'png') {
          const imgData = canvas.toDataURL('image/png');
          const a = document.createElement('a');
          a.href = imgData;
          a.download = 'jadval.png';
          a.click();
        } else {
          const imgData = canvas.toDataURL('image/jpeg', 0.95);
          const pdf = new jsPDF('landscape', 'mm', 'a4');
          const pdfWidth = pdf.internal.pageSize.getWidth();
          const pdfHeight = (canvas.height * pdfWidth) / canvas.width;
          pdf.addImage(imgData, 'JPEG', 0, 0, pdfWidth, pdfHeight);
          pdf.save('jadval.pdf');
        }
      }
    } catch (error: any) {
      console.error(error);
      alert("Eksport qilishda xatolik yuz berdi:\n" + (error.message || error.toString()));
    } finally {
      setExporting(false);
    }
  };

  const titles: Record<string, string> = {
    weekly: "Umumiy Haftalik Jadval",
    daily: "Kunlik Jadval",
    group: "Sinf (Guruh) kesimida",
    teacher: "O'qituvchi kesimida",
    room: "Xona kesimida",
  };

  // Helper to get entries for a specific entity
  const getEntries = (day: number, slot: number) => {
    return timetable.filter(e => {
      if (e.day !== day || e.slot !== slot) return false;
      const lesson = getLesson(e.lessonId);
      if (!lesson) return false;

      if (viewMode === 'group') return lesson.groupId === selectedGroupId;
      if (viewMode === 'teacher') return lesson.teacherIds.includes(selectedTeacherId);
      if (viewMode === 'room') return e.roomId === selectedRoomId;
      return true; // for weekly master view, we will handle it differently
    });
  };

  // Render a single cell content
  const renderCellContent = (entry: any) => {
    if (!entry) return <div className="w-full h-full text-transparent">-</div>;
    const lesson = getLesson(entry.lessonId);
    if (!lesson) return null;
    
    const subject = subjects.find(s => s.id === lesson.subjectId);
    
    return (
      <div 
        className="flex flex-col h-full justify-center p-2 rounded-lg border shadow-sm transition-transform hover:scale-105"
        style={{ 
          backgroundColor: subject ? `${subject.color}15` : '#f8fafc',
          borderColor: subject ? `${subject.color}30` : '#e2e8f0',
          borderLeftWidth: '4px',
          borderLeftColor: subject?.color || '#cbd5e1'
        }}
      >
        <div className="font-bold text-sm text-center text-slate-800 dark:text-slate-100 mb-1">
          {subject?.name}
        </div>
        <div className="flex flex-wrap justify-center gap-1 mt-auto">
          {viewMode !== 'teacher' && (
            <span className="text-[10px] px-1.5 py-0.5 bg-white/60 dark:bg-black/20 rounded font-medium text-slate-600 dark:text-slate-300">
              {lesson.teacherIds.map(id => getName(teachers, id)).join(', ')}
            </span>
          )}
          {viewMode !== 'group' && (
            <span className="text-[10px] px-1.5 py-0.5 bg-brand-100/50 dark:bg-brand-900/30 rounded font-medium text-brand-700 dark:text-brand-300">
              {getName(groups, lesson.groupId)}
            </span>
          )}
          {viewMode !== 'room' && (
            <span className="text-[10px] px-1.5 py-0.5 bg-amber-100/50 dark:bg-amber-900/30 rounded font-medium text-amber-700 dark:text-amber-300">
              {getName(rooms, entry.roomId)}
            </span>
          )}
        </div>
      </div>
    );
  };

  return (
    <div className="h-full flex flex-col gap-4 animate-in fade-in duration-500">
      <div className="flex items-center justify-between print:hidden">
        <div>
          <h2 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white flex items-center gap-2">
            <Calendar className="w-6 h-6 text-brand-500" />
            {titles[viewMode] || 'Dars Jadvali'}
          </h2>
          {timetable.length > 0 && (
            <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
              Tayyor jadvalni ko'rish, tekshirish va chop etish
            </p>
          )}
        </div>
        <div className="flex gap-2 relative">
          {timetable.length > 0 && (
            <>
              <div className="relative">
                <button 
                  onClick={() => setExportDropdownOpen(!exportDropdownOpen)}
                  disabled={exporting}
                  className="flex items-center gap-2 px-4 py-2 border border-brand-200 dark:border-brand-800 bg-brand-50 dark:bg-brand-900/20 text-brand-700 dark:text-brand-300 rounded-lg hover:bg-brand-100 dark:hover:bg-brand-900/40 transition-colors font-medium shadow-sm"
                >
                  {exporting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Printer className="w-4 h-4" />}
                  Eksport <ChevronDown className="w-3 h-3" />
                </button>
                {exportDropdownOpen && (
                  <div className="absolute right-0 mt-2 w-48 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl shadow-xl z-50 py-1 overflow-hidden">
                    <button onClick={() => handleExport('pdf')} className="flex items-center gap-3 w-full px-4 py-2.5 text-left text-sm hover:bg-slate-50 dark:hover:bg-slate-700/50 transition-colors">
                      <FileText className="w-4 h-4 text-red-500" /> PDF hujjat
                    </button>
                    <button onClick={() => handleExport('excel')} className="flex items-center gap-3 w-full px-4 py-2.5 text-left text-sm hover:bg-slate-50 dark:hover:bg-slate-700/50 transition-colors">
                      <FileSpreadsheet className="w-4 h-4 text-green-600" /> Excel fayl
                    </button>
                    <button onClick={() => handleExport('png')} className="flex items-center gap-3 w-full px-4 py-2.5 text-left text-sm hover:bg-slate-50 dark:hover:bg-slate-700/50 transition-colors">
                      <ImageIcon className="w-4 h-4 text-blue-500" /> Rasm (PNG)
                    </button>
                    <div className="h-px bg-slate-100 dark:bg-slate-700 my-1"></div>
                    <button onClick={() => handleExport('print')} className="flex items-center gap-3 w-full px-4 py-2.5 text-left text-sm hover:bg-slate-50 dark:hover:bg-slate-700/50 transition-colors text-slate-700 dark:text-slate-200 font-medium">
                      <Printer className="w-4 h-4 text-slate-500" /> Chop etish (Print)
                    </button>
                  </div>
                )}
              </div>

              <button onClick={clearTimetable} className="flex items-center gap-2 px-4 py-2 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-red-50 hover:text-red-600 hover:border-red-200 dark:hover:bg-red-900/20 dark:hover:border-red-800/50 transition-colors text-slate-600 dark:text-slate-300 font-medium shadow-sm">
                <Trash2 className="w-4 h-4" /> Tozalash
              </button>
            </>
          )}
          <button onClick={generate} disabled={generating || lessons.length === 0} className="flex items-center gap-2 px-5 py-2 bg-brand-600 text-white rounded-lg hover:bg-brand-700 transition-all shadow-sm shadow-brand-500/20 disabled:opacity-50 font-medium active:scale-95">
            {generating ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
            {generating ? 'Generatsiya...' : 'AI orqali Yaratish'}
          </button>
        </div>
      </div>

      {lessons.length > 0 && timetable.length === 0 && (
        <div className="flex-1 bg-white dark:bg-slate-800 rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 flex flex-col items-center justify-center p-8 text-center print:hidden shadow-sm mt-4">
          <div className="w-24 h-24 bg-brand-50 dark:bg-brand-900/20 text-brand-500 rounded-full flex items-center justify-center mb-6 relative">
            <Sparkles className="w-12 h-12" strokeWidth={1.5} />
            <div className="absolute -bottom-2 -right-2 w-10 h-10 bg-orange-100 dark:bg-orange-900/30 text-orange-500 rounded-full flex items-center justify-center shadow-sm">
              <Calendar className="w-5 h-5" />
            </div>
          </div>
          <h3 className="text-2xl font-bold mb-3 text-slate-900 dark:text-white">Jadval hali yaratilmagan</h3>
          <p className="text-slate-500 dark:text-slate-400 max-w-md mx-auto mb-8 text-lg">
            Barcha bazaviy ma'lumotlar kiritilgan bo'lsa, sun'iy intellekt orqali mukammal jadvalni shakllantirish uchun tugmani bosing.
          </p>
          <button 
            onClick={generate} 
            className="flex items-center gap-2 px-8 py-3.5 bg-brand-600 text-white rounded-xl hover:bg-brand-700 transition-all shadow-lg shadow-brand-500/30 hover:shadow-brand-500/40 hover:-translate-y-0.5 active:scale-95 font-semibold text-lg"
          >
            <Sparkles className="w-5 h-5" /> Jadvalni yaratishni boshlash
          </button>
        </div>
      )}

      {timetable.length > 0 && (
        <>
          {/* Controls Bar */}
          <div className="flex items-center gap-4 bg-card p-4 rounded-xl border shadow-sm print:hidden">
            <div className="flex items-center gap-2 text-slate-500 mr-2">
              <Filter className="w-4 h-4" />
              <span className="text-sm font-medium">Filtr:</span>
            </div>
            
            {viewMode === 'group' && (
              <div className="flex items-center gap-3">
                <Users className="w-5 h-5 text-brand-500" />
                <select 
                  value={selectedGroupId} 
                  onChange={(e) => setSelectedGroupId(e.target.value)}
                  className="bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg px-4 py-2 text-sm font-medium focus:ring-2 focus:ring-brand-500 min-w-[200px]"
                >
                  {groups.map(g => <option key={g.id} value={g.id}>{g.name}</option>)}
                </select>
              </div>
            )}

            {viewMode === 'teacher' && (
              <div className="flex items-center gap-3">
                <UserCog className="w-5 h-5 text-brand-500" />
                <select 
                  value={selectedTeacherId} 
                  onChange={(e) => setSelectedTeacherId(e.target.value)}
                  className="bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg px-4 py-2 text-sm font-medium focus:ring-2 focus:ring-brand-500 min-w-[250px]"
                >
                  {teachers.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
                </select>
              </div>
            )}

            {viewMode === 'room' && (
              <div className="flex items-center gap-3">
                <DoorOpen className="w-5 h-5 text-brand-500" />
                <select 
                  value={selectedRoomId} 
                  onChange={(e) => setSelectedRoomId(e.target.value)}
                  className="bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg px-4 py-2 text-sm font-medium focus:ring-2 focus:ring-brand-500 min-w-[200px]"
                >
                  {rooms.map(r => <option key={r.id} value={r.id}>{r.name} ({r.capacity} o'rin)</option>)}
                </select>
              </div>
            )}

            {viewMode === 'daily' && (
              <div className="flex items-center gap-2 overflow-x-auto custom-scrollbar pb-1">
                {DAYS.map((day, idx) => (
                  <button
                    key={idx}
                    onClick={() => setSelectedDay(idx)}
                    className={`px-4 py-2 rounded-lg text-sm font-medium transition-colors whitespace-nowrap ${selectedDay === idx ? 'bg-brand-600 text-white shadow-md shadow-brand-500/20' : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'}`}
                  >
                    {day}
                  </button>
                ))}
              </div>
            )}
            
            {viewMode === 'weekly' && (
              <p className="text-sm text-muted-foreground ml-2">
                Barcha sinflar jadvali bitta sahifada (Master Grid)
              </p>
            )}
          </div>

          <AiAuditPanel timetableId={timetableId || ''} />

          {/* Table Container */}
          <div className="flex-1 bg-white dark:bg-slate-900 rounded-xl border shadow-sm overflow-auto custom-scrollbar" ref={timetableRef}>
            <div className="min-w-[800px] p-6">
              
              {/* Print Header */}
              <div className="text-center mb-8 hidden print:block border-b-2 border-brand-500 pb-4">
                <h1 className="text-3xl font-bold text-slate-900 mb-2">{institutionName || t('institution')} Dars Jadvali</h1>
                <h2 className="text-xl font-semibold text-brand-600 mb-2">
                  {viewMode === 'group' ? `${getName(groups, selectedGroupId)} sinf jadvali` :
                   viewMode === 'teacher' ? `${getName(teachers, selectedTeacherId)} dars jadvali` :
                   viewMode === 'room' ? `${getName(rooms, selectedRoomId)} xonasi jadvali` :
                   viewMode === 'daily' ? `${DAYS[selectedDay]} kungi umumiy jadval` :
                   'Umumiy haftalik jadval'}
                </h2>
                <div className="flex justify-center gap-8 text-slate-500 text-sm mt-4">
                  <p>O'quv yili: {new Date().getFullYear()} - {new Date().getFullYear() + 1}</p>
                  <p>Sana: {new Date().toLocaleDateString('uz-UZ')}</p>
                </div>
              </div>
              
              {/* WEEKLY MASTER GRID (Rows=Groups, Cols=Days/Slots) */}
              {viewMode === 'weekly' && (
                <div className="overflow-x-auto">
                  <table className="w-full border-collapse text-sm">
                    <thead>
                      <tr>
                        <th className="border p-3 bg-slate-100 dark:bg-slate-800 font-bold text-slate-700 dark:text-slate-300 sticky left-0 z-20 min-w-[120px]">
                          Sinf / Guruh
                        </th>
                        {DAYS.map((day) => (
                          <th key={day} colSpan={SLOTS.length} className="border p-3 bg-brand-50 dark:bg-brand-900/30 font-bold text-brand-800 dark:text-brand-200 text-center">
                            {day}
                          </th>
                        ))}
                      </tr>
                      <tr>
                        <th className="border p-2 bg-slate-50 dark:bg-slate-800/50 sticky left-0 z-20"></th>
                        {DAYS.map((_day, dIndex) => (
                          SLOTS.map((slot, sIndex) => (
                            <th key={`${dIndex}-${sIndex}`} className="border p-1 bg-slate-50 dark:bg-slate-800/50 text-[10px] font-medium text-slate-500 text-center whitespace-pre-line w-20">
                              {slot.split('\n')[0]}
                            </th>
                          ))
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {groups.map(group => (
                        <tr key={group.id} className="hover:bg-slate-50/50 dark:hover:bg-slate-800/30 transition-colors">
                          <td className="border p-3 font-bold text-slate-800 dark:text-slate-200 sticky left-0 bg-white dark:bg-slate-900 z-10 shadow-[2px_0_5px_-2px_rgba(0,0,0,0.1)]">
                            {group.name}
                          </td>
                          {DAYS.map((_day, dIndex) => (
                            SLOTS.map((_slot, sIndex) => {
                              const entry = timetable.find(e => e.day === dIndex && e.slot === sIndex && getLesson(e.lessonId)?.groupId === group.id);
                              const lesson = entry ? getLesson(entry.lessonId) : null;
                              const subject = lesson ? subjects.find(s => s.id === lesson.subjectId) : null;
                              
                              return (
                                <td key={`${dIndex}-${sIndex}`} className="border p-1 h-12 text-center relative group/cell cursor-pointer hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors">
                                  {entry && lesson && subject ? (
                                    <div className="w-full h-full flex flex-col items-center justify-center p-0.5 rounded" style={{ backgroundColor: `${subject.color}20`, borderBottom: `2px solid ${subject.color}` }}>
                                      <span className="font-semibold text-[11px] leading-tight line-clamp-1 truncate w-full px-1" title={subject.name}>{subject.shortName || subject.name.substring(0, 5)}</span>
                                    </div>
                                  ) : null}
                                </td>
                              );
                            })
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              {/* DAILY VIEW (Rows=Groups, Cols=Slots) */}
              {viewMode === 'daily' && (
                <div className="overflow-x-auto">
                  <table className="w-full border-collapse text-sm">
                    <thead>
                      <tr>
                        <th className="border p-4 bg-slate-100 dark:bg-slate-800 font-bold text-slate-700 dark:text-slate-300 sticky left-0 z-20 min-w-[150px] shadow-[2px_0_5px_-2px_rgba(0,0,0,0.1)]">
                          Sinf / Guruh
                        </th>
                        {SLOTS.map((slot, sIndex) => (
                          <th key={sIndex} className="border p-3 bg-brand-50 dark:bg-brand-900/30 font-bold text-brand-800 dark:text-brand-200 text-center whitespace-pre-line min-w-[120px]">
                            {slot}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {groups.map(group => (
                        <tr key={group.id} className="hover:bg-slate-50/50 dark:hover:bg-slate-800/30 transition-colors">
                          <td className="border p-4 font-bold text-slate-800 dark:text-slate-200 sticky left-0 bg-white dark:bg-slate-900 z-10 shadow-[2px_0_5px_-2px_rgba(0,0,0,0.1)]">
                            {group.name}
                            <div className="text-xs font-normal text-muted-foreground mt-0.5">{group.studentCount} o'quvchi</div>
                          </td>
                          {SLOTS.map((_slot, sIndex) => {
                            const entry = timetable.find(e => e.day === selectedDay && e.slot === sIndex && getLesson(e.lessonId)?.groupId === group.id);
                            return (
                              <td key={sIndex} className="border p-2 align-top h-24">
                                {renderCellContent(entry)}
                              </td>
                            );
                          })}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              {/* INDIVIDUAL VIEWS (Group/Teacher/Room) -> Rows=Slots, Cols=Days */}
              {(viewMode === 'group' || viewMode === 'teacher' || viewMode === 'room') && (
                <table className="w-full border-collapse">
                  <thead>
                    <tr>
                      <th className="border p-4 bg-slate-100 dark:bg-slate-800 font-bold text-slate-700 dark:text-slate-300 w-32 shadow-sm rounded-tl-lg">
                        Vaqt
                      </th>
                      {DAYS.map((day) => (
                        <th key={day} className="border p-4 bg-slate-50 dark:bg-slate-800/50 font-bold text-slate-700 dark:text-slate-200 w-[15%]">
                          {day}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {SLOTS.map((slotTime, slotIndex) => (
                      <tr key={slotIndex} className="hover:bg-slate-50/30 dark:hover:bg-slate-800/20 transition-colors">
                        <td className="border p-3 bg-slate-50 dark:bg-slate-800/50 text-xs text-center whitespace-pre-line font-semibold text-slate-500 dark:text-slate-400">
                          <span className="block text-sm font-bold text-slate-700 dark:text-slate-300 mb-1">{slotTime.split('\n')[0]}</span>
                          {slotTime.split('\n')[1]}
                        </td>
                        {DAYS.map((_, dayIndex) => {
                          const entries = getEntries(dayIndex, slotIndex);
                          // For individual view, usually there's only 1 entry. 
                          // If there's a conflict or multiple (e.g. teacher teaches 2 groups), we show the first or stack them.
                          const entry = entries[0];
                          
                          return (
                            <td key={`${dayIndex}-${slotIndex}`} className="border p-2 h-[100px] align-top">
                              {renderCellContent(entry)}
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}

            </div>
          </div>
        </>
      )}

      <style>{`
        @media print {
          @page { size: landscape; margin: 10mm; }
          body { -webkit-print-color-adjust: exact; print-color-adjust: exact; background-color: white !important; }
          body * { visibility: hidden; }
          .print\\:hidden { display: none !important; }
          .print\\:block { display: block !important; }
          div[ref] {
            visibility: visible;
            position: absolute;
            left: 0;
            top: 0;
            width: 100%;
            height: auto;
            overflow: visible !important;
            border: none !important;
            box-shadow: none !important;
          }
          div[ref] * { visibility: visible; }
          table { width: 100% !important; border-collapse: collapse !important; }
          th, td { border: 1px solid #cbd5e1 !important; color: black !important; }
          .bg-brand-50, .bg-slate-50, .bg-slate-100 { background-color: #f1f5f9 !important; }
        }
      `}</style>
    </div>
  );
}
