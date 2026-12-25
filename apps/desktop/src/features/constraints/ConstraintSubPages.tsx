import { UserCog, Users, LayoutTemplate, Network, Wand2, CalendarOff, Lock, Unlock } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { useDataStore } from '../../stores/useDataStore';
import { Plus, Trash2, ShieldAlert } from 'lucide-react';
import {
  SCHEDULE_DAY_LABELS,
  SCHEDULE_DAY_SHORT,
  countOpenSlotsForEntity,
  getNormalizedPairSlots,
} from '../../lib/scheduleConfig';

function GlobalClosedDaysBar({
  closedDays,
  onToggle,
}: {
  closedDays: number[];
  onToggle: (day: number) => void;
}) {
  return (
    <div className="mb-5 p-4 bg-card border rounded-xl shadow-sm flex flex-wrap items-center justify-between gap-3">
      <div className="flex items-center gap-2.5">
        <CalendarOff className="w-5 h-5 text-rose-500 shrink-0" />
        <div>
          <div className="text-sm font-bold text-slate-900 dark:text-white">
            Yopiq hafta kunlari (butun muassasa uchun)
          </div>
          <div className="text-xs text-slate-500 dark:text-slate-400">
            Bu tugmalar HAMMA guruhga ta&apos;sir qiladi. Bitta guruh yoki o&apos;qituvchi uchun pastdagi jadvaldan yoping
          </div>
        </div>
      </div>
      <div className="flex flex-wrap gap-1.5">
        {SCHEDULE_DAY_LABELS.map((label, dayIdx) => {
          const isClosed = closedDays.includes(dayIdx);
          return (
            <button
              key={label}
              type="button"
              onClick={() => onToggle(dayIdx)}
              title={`${label} — ${isClosed ? 'ochish uchun bosing' : 'yopish uchun bosing'}`}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold border transition-colors ${
                isClosed
                  ? 'bg-rose-100 border-rose-400 text-rose-700 dark:bg-rose-900/35 dark:border-rose-700 dark:text-rose-300'
                  : 'bg-emerald-50 border-emerald-300 text-emerald-700 dark:bg-emerald-900/20 dark:border-emerald-800 dark:text-emerald-300'
              }`}
            >
              {SCHEDULE_DAY_SHORT[dayIdx]} {isClosed ? '✕' : '✓'}
            </button>
          );
        })}
      </div>
    </div>
  );
}

export function TeacherConstraintsPage() {
  const {
    teachers,
    lessons,
    constraints,
    pairSlots,
    closedDays,
    blockedTeacherDays,
    blockedTeacherPairs,
    toggleClosedDay,
    toggleTeacherBlockedDay,
    toggleTeacherBlockedPair,
    addConstraint,
    toggleConstraint,
    deleteConstraint,
  } = useDataStore(
    useShallow((s) => ({
      teachers: s.teachers,
      lessons: s.lessons,
      constraints: s.constraints,
      pairSlots: s.pairSlots,
      closedDays: s.closedDays,
      blockedTeacherDays: s.blockedTeacherDays,
      blockedTeacherPairs: s.blockedTeacherPairs,
      toggleClosedDay: s.toggleClosedDay,
      toggleTeacherBlockedDay: s.toggleTeacherBlockedDay,
      toggleTeacherBlockedPair: s.toggleTeacherBlockedPair,
      addConstraint: s.addConstraint,
      toggleConstraint: s.toggleConstraint,
      deleteConstraint: s.deleteConstraint,
    }))
  );
  const [isAdding, setIsAdding] = useState(false);
  const [selectedTeacher, setSelectedTeacher] = useState('');
  const [constraintType, setConstraintType] = useState('max_hours_per_day');
  const [paramValue, setParamValue] = useState('');

  const pairCount = getNormalizedPairSlots(pairSlots).length;
  const teacherHours = useMemo(() => {
    const map = new Map<string, number>();
    for (const l of lessons) {
      for (const tid of l.teacherIds) {
        map.set(tid, (map.get(tid) || 0) + l.weeklyHours);
      }
    }
    return map;
  }, [lessons]);

  const teacherConstraints = constraints.filter(c => c.type === 'teacher_unavailable' || c.type === 'max_hours_per_day');

  const handleAdd = () => {
    if (!selectedTeacher || !paramValue) return;
    
    const teacher = teachers.find(t => t.id === selectedTeacher);
    const typeLabel = constraintType === 'max_hours_per_day' ? 'Kunlik maksimal dars' : 'Ishlamaydigan kun';
    
    addConstraint({
      name: `${teacher?.name} - ${typeLabel}`,
      type: constraintType as any,
      description: `${teacher?.name} uchun ${typeLabel} o'rnatildi: ${paramValue}`,
      isActive: true,
      params: {
        teacherId: selectedTeacher,
        value: paramValue
      }
    });
    
    setIsAdding(false);
    setSelectedTeacher('');
    setParamValue('');
  };

  return (
    <div className="h-full flex flex-col p-6 animate-in fade-in zoom-in duration-500">
      <div className="flex items-center justify-between mb-6">
        <div>
          <h2 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white flex items-center gap-2">
            <UserCog className="w-6 h-6 text-brand-500" />
            O'qituvchi Qoidalari
          </h2>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
            O'qituvchilar uchun maxsus shartlar va cheklovlar
          </p>
        </div>
        <button 
          onClick={() => setIsAdding(!isAdding)}
          className="px-4 py-2 bg-brand-600 hover:bg-brand-700 text-white font-medium rounded-lg transition-colors text-sm flex items-center gap-2 shadow-sm shadow-brand-500/20"
        >
          <Plus className="w-4 h-4" />
          Yangi qoida
        </button>
      </div>

      <GlobalClosedDaysBar closedDays={closedDays} onToggle={toggleClosedDay} />

      {/* Teacher × Day / Para Lock Matrix */}
      {teachers.length > 0 && (
        <div className="mb-6 bg-card border rounded-xl shadow-sm overflow-hidden">
          <div className="px-5 py-3.5 border-b bg-muted/40 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <Lock className="w-4 h-4 text-brand-500" />
                O&apos;qituvchi kunlari va paralarini yopish jadvali
              </h3>
              <p className="text-xs text-muted-foreground mt-0.5">
                Kun nomini bossangiz butun kun yopiladi; 1..{pairCount} para tugmasini bossangiz faqat shu para yopiladi.
              </p>
            </div>
            <div className="flex items-center gap-3 text-[11px] font-medium text-muted-foreground">
              <span className="inline-flex items-center gap-1"><span className="w-2.5 h-2.5 rounded bg-emerald-500/80 inline-block" /> Ochiq</span>
              <span className="inline-flex items-center gap-1"><span className="w-2.5 h-2.5 rounded bg-rose-500/80 inline-block" /> Yopiq</span>
              <span className="inline-flex items-center gap-1"><span className="w-2.5 h-2.5 rounded bg-slate-300 dark:bg-slate-600 inline-block" /> Global yopiq kun</span>
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs border-collapse min-w-[780px]">
              <thead>
                <tr className="bg-muted/30">
                  <th className="text-left px-4 py-2.5 font-semibold border-b border-r min-w-[180px]">O&apos;qituvchi</th>
                  <th className="text-center px-2 py-2.5 font-semibold border-b border-r w-28">Ochiq / Yuklama</th>
                  {SCHEDULE_DAY_LABELS.map((day, dIdx) => {
                    const globalClosed = closedDays.includes(dIdx);
                    return (
                      <th key={day} className={`text-center px-2 py-2 font-semibold border-b border-r ${globalClosed ? 'bg-slate-100 dark:bg-slate-800/80 text-slate-400 line-through' : ''}`}>
                        {day}
                      </th>
                    );
                  })}
                </tr>
              </thead>
              <tbody className="divide-y">
                {teachers.map((t) => {
                  const load = teacherHours.get(t.id) || 0;
                  const openCount = countOpenSlotsForEntity({
                    entityId: t.id,
                    blockedDays: blockedTeacherDays,
                    blockedPairs: blockedTeacherPairs,
                    closedDays,
                    pairCount,
                  });
                  const overloaded = load > openCount;
                  const dayBlocks = new Set(blockedTeacherDays[t.id] || []);
                  const pairBlocks = new Set(blockedTeacherPairs[t.id] || []);

                  return (
                    <tr key={t.id} className="hover:bg-muted/20">
                      <td className="px-4 py-2 font-medium border-r">{t.name}</td>
                      <td className={`px-2 py-2 text-center border-r font-bold tabular-nums ${overloaded ? 'text-red-600 bg-red-50/70 dark:bg-red-900/20' : 'text-emerald-700 dark:text-emerald-400'}`}>
                        {openCount}p / {load}p
                        {overloaded && <div className="text-[10px] font-semibold">Yetarli emas!</div>}
                      </td>
                      {SCHEDULE_DAY_LABELS.map((day, dIdx) => {
                        const globalClosed = closedDays.includes(dIdx);
                        const wholeClosed = dayBlocks.has(dIdx);
                        return (
                          <td
                            key={day}
                            className={`px-1.5 py-1.5 border-r align-middle ${globalClosed ? 'bg-slate-100/80 dark:bg-slate-800/60' : ''}`}
                          >
                            {globalClosed ? (
                              <div className="text-[10px] text-center text-slate-400 font-medium">Yopiq kun</div>
                            ) : (
                              <div className="flex flex-col gap-1">
                                <button
                                  type="button"
                                  onClick={() => toggleTeacherBlockedDay(t.id, dIdx)}
                                  className={`w-full py-0.5 rounded text-[10px] font-bold flex items-center justify-center gap-1 transition-colors ${
                                    wholeClosed
                                      ? 'bg-rose-500 text-white hover:bg-rose-600'
                                      : 'bg-emerald-50 text-emerald-700 border border-emerald-200 hover:bg-emerald-100 dark:bg-emerald-900/20 dark:border-emerald-800 dark:text-emerald-300'
                                  }`}
                                >
                                  {wholeClosed ? <Lock className="w-2.5 h-2.5" /> : <Unlock className="w-2.5 h-2.5" />}
                                  {wholeClosed ? 'Yopiq' : 'Kun ochiq'}
                                </button>
                                <div className="grid grid-cols-4 gap-0.5">
                                  {Array.from({ length: pairCount }).map((_, sIdx) => {
                                    const pBlocked = wholeClosed || pairBlocks.has(`${dIdx}-${sIdx}`);
                                    return (
                                      <button
                                        key={sIdx}
                                        type="button"
                                        disabled={wholeClosed}
                                        onClick={() => toggleTeacherBlockedPair(t.id, dIdx, sIdx)}
                                        title={`${t.name} — ${day}, ${sIdx + 1}-para`}
                                        className={`py-0.5 rounded text-[9px] font-bold transition-colors ${
                                          pBlocked
                                            ? 'bg-rose-500/85 text-white'
                                            : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-emerald-100'
                                        } ${wholeClosed ? 'opacity-60 cursor-not-allowed' : ''}`}
                                      >
                                        {sIdx + 1}p
                                      </button>
                                    );
                                  })}
                                </div>
                              </div>
                            )}
                          </td>
                        );
                      })}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {isAdding && (
        <div className="mb-6 p-5 bg-card border rounded-xl shadow-sm flex flex-col md:flex-row gap-4 items-end animate-in slide-in-from-top-2">
          <div className="flex-1 w-full">
            <label className="block text-xs font-medium text-muted-foreground mb-1">O'qituvchi</label>
            <select 
              value={selectedTeacher}
              onChange={(e) => setSelectedTeacher(e.target.value)}
              className="w-full bg-background border border-input rounded-md px-3 py-2 text-sm focus:outline-none focus:ring-1 focus:ring-brand-500"
            >
              <option value="">O'qituvchini tanlang...</option>
              {teachers.map(t => (
                <option key={t.id} value={t.id}>{t.name}</option>
              ))}
            </select>
          </div>
          <div className="flex-1 w-full">
            <label className="block text-xs font-medium text-muted-foreground mb-1">Qoida turi</label>
            <select 
              value={constraintType}
              onChange={(e) => setConstraintType(e.target.value)}
              className="w-full bg-background border border-input rounded-md px-3 py-2 text-sm focus:outline-none focus:ring-1 focus:ring-brand-500"
            >
              <option value="max_hours_per_day">Kunlik maksimal para</option>
              <option value="teacher_unavailable">Ishlamaydigan kunlar</option>
            </select>
          </div>
          <div className="flex-1 w-full">
            <label className="block text-xs font-medium text-muted-foreground mb-1">
              {constraintType === 'max_hours_per_day' ? "Para soni (masalan: 4)" : "Kun (masalan: Dushanba)"}
            </label>
            <input 
              type="text"
              value={paramValue}
              onChange={(e) => setParamValue(e.target.value)}
              placeholder="Qiymatni kiriting..."
              className="w-full bg-background border border-input rounded-md px-3 py-2 text-sm focus:outline-none focus:ring-1 focus:ring-brand-500"
            />
          </div>
          <button 
            onClick={handleAdd}
            disabled={!selectedTeacher || !paramValue}
            className="px-6 py-2 bg-slate-900 dark:bg-white text-white dark:text-slate-900 font-medium rounded-lg transition-colors text-sm disabled:opacity-50 h-[38px]"
          >
            Saqlash
          </button>
        </div>
      )}

      <div className="flex-1 bg-card border rounded-xl shadow-sm overflow-hidden flex flex-col">
        <div className="overflow-auto flex-1 p-0">
          <table className="w-full text-left text-sm whitespace-nowrap">
            <thead className="bg-muted sticky top-0 z-10">
              <tr>
                <th className="px-6 py-4 font-medium text-muted-foreground w-12">Status</th>
                <th className="px-6 py-4 font-medium text-muted-foreground">Qoida nomi</th>
                <th className="px-6 py-4 font-medium text-muted-foreground">Tavsif</th>
                <th className="px-6 py-4 font-medium text-muted-foreground text-right">Amallar</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {teacherConstraints.length === 0 ? (
                <tr>
                  <td colSpan={4} className="px-6 py-12 text-center text-muted-foreground">
                    <ShieldAlert className="w-12 h-12 text-slate-300 mx-auto mb-3" />
                    O'qituvchilar uchun qoidalar o'rnatilmagan.
                  </td>
                </tr>
              ) : (
                teacherConstraints.map((c) => (
                  <tr key={c.id} className="hover:bg-muted/30 transition-colors group">
                    <td className="px-6 py-4">
                      <label className="relative inline-flex items-center cursor-pointer">
                        <input type="checkbox" checked={c.isActive} onChange={() => toggleConstraint(c.id)} className="sr-only peer" />
                        <div className="w-9 h-5 bg-slate-200 peer-focus:outline-none rounded-full peer dark:bg-slate-700 peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-brand-500"></div>
                      </label>
                    </td>
                    <td className="px-6 py-4">
                      <div className="font-medium text-foreground">{c.name}</div>
                      <div className="text-xs text-muted-foreground mt-0.5">{c.type === 'max_hours_per_day' ? 'Kunlik limit' : 'Vaqt cheklovi'}</div>
                    </td>
                    <td className="px-6 py-4 text-muted-foreground">
                      {c.description}
                    </td>
                    <td className="px-6 py-4 text-right">
                      <button 
                        onClick={() => deleteConstraint(c.id)}
                        className="p-2 text-slate-400 hover:text-red-500 hover:bg-red-50 dark:hover:bg-red-900/20 rounded-md transition-colors"
                        title="O'chirish"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
export function GroupConstraintsPage() {
  const {
    groups, lessons, constraints, pairSlots, closedDays, blockedGroupDays, blockedGroupPairs,
    toggleClosedDay, toggleGroupBlockedDay, toggleGroupBlockedPair,
    addConstraint, toggleConstraint, deleteConstraint,
  } = useDataStore(
    useShallow((s) => ({
      groups: s.groups,
      lessons: s.lessons,
      constraints: s.constraints,
      pairSlots: s.pairSlots,
      closedDays: s.closedDays,
      blockedGroupDays: s.blockedGroupDays,
      blockedGroupPairs: s.blockedGroupPairs,
      toggleClosedDay: s.toggleClosedDay,
      toggleGroupBlockedDay: s.toggleGroupBlockedDay,
      toggleGroupBlockedPair: s.toggleGroupBlockedPair,
      addConstraint: s.addConstraint,
      toggleConstraint: s.toggleConstraint,
      deleteConstraint: s.deleteConstraint,
    }))
  );
  const pairCount = getNormalizedPairSlots(pairSlots).length;
  const [isAdding, setIsAdding] = useState(false);
  const [selectedGroup, setSelectedGroup] = useState('');
  const [constraintType, setConstraintType] = useState('no_gaps');
  const [paramValue, setParamValue] = useState('');

  const groupConstraints = constraints.filter(c => c.type === 'no_gaps' || (c.type === 'max_hours_per_day' && c.params?.groupId));

  const handleAdd = () => {
    if (!selectedGroup) return;
    
    const group = groups.find(g => g.id === selectedGroup);
    const typeLabel = constraintType === 'no_gaps' ? "Fortochka (bo'shliq) bo'lmasligi" : 'Kunlik maksimal dars';
    
    addConstraint({
      name: `${group?.name} - ${typeLabel}`,
      type: constraintType as any,
      description: `${group?.name} uchun qoida: ${typeLabel} ${paramValue ? `(${paramValue})` : ''}`,
      isActive: true,
      params: {
        groupId: selectedGroup,
        value: paramValue
      }
    });
    
    setIsAdding(false);
    setSelectedGroup('');
    setParamValue('');
  };

  return (
    <div className="h-full overflow-y-auto flex flex-col p-6 animate-in fade-in zoom-in duration-500">
      <div className="flex items-center justify-between mb-6">
        <div>
          <h2 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white flex items-center gap-2">
            <Users className="w-6 h-6 text-brand-500" />
            Guruh Qoidalari
          </h2>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
            Sinflar va guruhlar uchun oyna (fortochka) qoidalari va limitlari
          </p>
        </div>
        <button 
          onClick={() => setIsAdding(!isAdding)}
          className="px-4 py-2 bg-brand-600 hover:bg-brand-700 text-white font-medium rounded-lg transition-colors text-sm flex items-center gap-2 shadow-sm shadow-brand-500/20"
        >
          <Plus className="w-4 h-4" />
          Yangi qoida
        </button>
      </div>

      <GlobalClosedDaysBar closedDays={closedDays} onToggle={toggleClosedDay} />

      {/* Guruh × Kun / Para yopish jadvali */}
      {groups.length > 0 && (
        <div className="mb-6 bg-card border rounded-xl shadow-sm overflow-x-auto">
          <table className="w-full text-xs border-collapse min-w-[780px]">
            <thead>
              <tr className="bg-muted/30">
                <th className="text-left px-4 py-2.5 font-semibold border-b border-r min-w-[140px]">Guruh</th>
                <th className="px-2 py-2.5 font-semibold border-b border-r w-28">Ochiq / Yuklama</th>
                {SCHEDULE_DAY_LABELS.map((day, dIdx) => (
                  <th key={day} className={`px-2 py-2 font-semibold border-b border-r ${closedDays.includes(dIdx) ? 'text-slate-400 line-through' : ''}`}>
                    {day}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y">
              {groups.map((g) => {
                const load = lessons.reduce((sum, l) => sum + (l.groupId === g.id ? l.weeklyHours : 0), 0);
                const open = countOpenSlotsForEntity({
                  entityId: g.id,
                  blockedDays: blockedGroupDays,
                  blockedPairs: blockedGroupPairs,
                  closedDays,
                  pairCount,
                });
                const dayBlocks = new Set(blockedGroupDays[g.id] || []);
                const pairBlocks = new Set(blockedGroupPairs[g.id] || []);
                return (
                  <tr key={g.id}>
                    <td className="px-4 py-2 font-medium border-r">{g.name}</td>
                    <td className={`px-2 py-2 text-center border-r font-bold tabular-nums ${load > open ? 'text-red-600' : 'text-emerald-700 dark:text-emerald-400'}`}>
                      {open}p / {load}p
                      {load > open && <div className="text-[10px] font-semibold">Yetarli emas!</div>}
                    </td>
                    {SCHEDULE_DAY_LABELS.map((day, dIdx) => {
                      if (closedDays.includes(dIdx)) {
                        return <td key={day} className="border-r text-center text-[10px] text-slate-400">Yopiq kun</td>;
                      }
                      const whole = dayBlocks.has(dIdx);
                      return (
                        <td key={day} className="px-1.5 py-1.5 border-r">
                          <button
                            type="button"
                            onClick={() => toggleGroupBlockedDay(g.id, dIdx)}
                            className={`w-full mb-1 py-0.5 rounded text-[10px] font-bold ${whole ? 'bg-rose-500 text-white' : 'bg-emerald-50 text-emerald-700 border border-emerald-200 dark:bg-emerald-900/20 dark:border-emerald-800 dark:text-emerald-300'}`}
                          >
                            {whole ? 'Yopiq' : 'Kun ochiq'}
                          </button>
                          <div className="grid grid-cols-4 gap-0.5">
                            {Array.from({ length: pairCount }).map((_, sIdx) => (
                              <button
                                key={sIdx}
                                type="button"
                                disabled={whole}
                                title={`${g.name} — ${day}, ${sIdx + 1}-para`}
                                onClick={() => toggleGroupBlockedPair(g.id, dIdx, sIdx)}
                                className={`py-0.5 rounded text-[9px] font-bold ${whole || pairBlocks.has(`${dIdx}-${sIdx}`) ? 'bg-rose-500/85 text-white' : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'}`}
                              >
                                {sIdx + 1}p
                              </button>
                            ))}
                          </div>
                        </td>
                      );
                    })}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {isAdding && (
        <div className="mb-6 p-5 bg-card border rounded-xl shadow-sm flex flex-col md:flex-row gap-4 items-end animate-in slide-in-from-top-2">
          <div className="flex-1 w-full">
            <label className="block text-xs font-medium text-muted-foreground mb-1">Sinf / Guruh</label>
            <select 
              value={selectedGroup}
              onChange={(e) => setSelectedGroup(e.target.value)}
              className="w-full bg-background border border-input rounded-md px-3 py-2 text-sm focus:outline-none focus:ring-1 focus:ring-brand-500"
            >
              <option value="">Guruhni tanlang...</option>
              {groups.map(g => (
                <option key={g.id} value={g.id}>{g.name}</option>
              ))}
            </select>
          </div>
          <div className="flex-1 w-full">
            <label className="block text-xs font-medium text-muted-foreground mb-1">Qoida turi</label>
            <select 
              value={constraintType}
              onChange={(e) => setConstraintType(e.target.value)}
              className="w-full bg-background border border-input rounded-md px-3 py-2 text-sm focus:outline-none focus:ring-1 focus:ring-brand-500"
            >
              <option value="no_gaps">Oyna (Fortochka) bo'lmasin</option>
              <option value="max_hours_per_day">Kunlik maksimal dars</option>
            </select>
          </div>
          {constraintType === 'max_hours_per_day' && (
            <div className="flex-1 w-full animate-in fade-in">
              <label className="block text-xs font-medium text-muted-foreground mb-1">Para soni</label>
              <input 
                type="text"
                value={paramValue}
                onChange={(e) => setParamValue(e.target.value)}
                placeholder="Masalan: 4"
                className="w-full bg-background border border-input rounded-md px-3 py-2 text-sm focus:outline-none focus:ring-1 focus:ring-brand-500"
              />
            </div>
          )}
          <button 
            onClick={handleAdd}
            disabled={!selectedGroup || (constraintType === 'max_hours_per_day' && !paramValue)}
            className="px-6 py-2 bg-slate-900 dark:bg-white text-white dark:text-slate-900 font-medium rounded-lg transition-colors text-sm disabled:opacity-50 h-[38px]"
          >
            Saqlash
          </button>
        </div>
      )}

      <div className="flex-1 bg-card border rounded-xl shadow-sm overflow-hidden flex flex-col">
        <div className="overflow-auto flex-1 p-0">
          <table className="w-full text-left text-sm whitespace-nowrap">
            <thead className="bg-muted sticky top-0 z-10">
              <tr>
                <th className="px-6 py-4 font-medium text-muted-foreground w-12">Status</th>
                <th className="px-6 py-4 font-medium text-muted-foreground">Qoida nomi</th>
                <th className="px-6 py-4 font-medium text-muted-foreground">Tavsif</th>
                <th className="px-6 py-4 font-medium text-muted-foreground text-right">Amallar</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {groupConstraints.length === 0 ? (
                <tr>
                  <td colSpan={4} className="px-6 py-12 text-center text-muted-foreground">
                    <ShieldAlert className="w-12 h-12 text-slate-300 mx-auto mb-3" />
                    Guruhlar uchun qoidalar o'rnatilmagan.
                  </td>
                </tr>
              ) : (
                groupConstraints.map((c) => (
                  <tr key={c.id} className="hover:bg-muted/30 transition-colors group">
                    <td className="px-6 py-4">
                      <label className="relative inline-flex items-center cursor-pointer">
                        <input type="checkbox" checked={c.isActive} onChange={() => toggleConstraint(c.id)} className="sr-only peer" />
                        <div className="w-9 h-5 bg-slate-200 peer-focus:outline-none rounded-full peer dark:bg-slate-700 peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-brand-500"></div>
                      </label>
                    </td>
                    <td className="px-6 py-4">
                      <div className="font-medium text-foreground">{c.name}</div>
                      <div className="text-xs text-muted-foreground mt-0.5">{c.type === 'no_gaps' ? "Fortochka bo'lmasligi" : 'Kunlik limit'}</div>
                    </td>
                    <td className="px-6 py-4 text-muted-foreground">
                      {c.description}
                    </td>
                    <td className="px-6 py-4 text-right">
                      <button 
                        onClick={() => deleteConstraint(c.id)}
                        className="p-2 text-slate-400 hover:text-red-500 hover:bg-red-50 dark:hover:bg-red-900/20 rounded-md transition-colors"
                        title="O'chirish"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
export function RoomConstraintsPage() {
  const { rooms, subjects, constraints, addConstraint, toggleConstraint, deleteConstraint } = useDataStore(
    useShallow((s) => ({
      rooms: s.rooms,
      subjects: s.subjects,
      constraints: s.constraints,
      addConstraint: s.addConstraint,
      toggleConstraint: s.toggleConstraint,
      deleteConstraint: s.deleteConstraint,
    }))
  );
  const [isAdding, setIsAdding] = useState(false);
  const [selectedRoom, setSelectedRoom] = useState('');
  const [selectedSubject, setSelectedSubject] = useState('');

  const roomConstraints = constraints.filter(c => c.type === 'room_preference' || (c.type === 'custom' && c.params?.roomId));

  const handleAdd = () => {
    if (!selectedRoom || !selectedSubject) return;
    
    const room = rooms.find(r => r.id === selectedRoom);
    const subject = subjects.find(s => s.id === selectedSubject);
    
    addConstraint({
      name: `${subject?.name} faqat ${room?.name} da`,
      type: 'room_preference',
      description: `${subject?.name} fani darslari faqat ${room?.name} xonasida o'tilishi shart qilib belgilandi.`,
      isActive: true,
      params: {
        roomId: selectedRoom,
        subjectId: selectedSubject
      }
    });
    
    setIsAdding(false);
    setSelectedRoom('');
    setSelectedSubject('');
  };

  return (
    <div className="h-full flex flex-col p-6 animate-in fade-in zoom-in duration-500">
      <div className="flex items-center justify-between mb-6">
        <div>
          <h2 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white flex items-center gap-2">
            <LayoutTemplate className="w-6 h-6 text-brand-500" />
            Xona Cheklovlari
          </h2>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
            Darslarni o'ziga xos xonalarga biriktirish qoidalari
          </p>
        </div>
        <button 
          onClick={() => setIsAdding(!isAdding)}
          className="px-4 py-2 bg-brand-600 hover:bg-brand-700 text-white font-medium rounded-lg transition-colors text-sm flex items-center gap-2 shadow-sm shadow-brand-500/20"
        >
          <Plus className="w-4 h-4" />
          Yangi qoida
        </button>
      </div>

      {isAdding && (
        <div className="mb-6 p-5 bg-card border rounded-xl shadow-sm flex flex-col md:flex-row gap-4 items-end animate-in slide-in-from-top-2">
          <div className="flex-1 w-full">
            <label className="block text-xs font-medium text-muted-foreground mb-1">Fan</label>
            <select 
              value={selectedSubject}
              onChange={(e) => setSelectedSubject(e.target.value)}
              className="w-full bg-background border border-input rounded-md px-3 py-2 text-sm focus:outline-none focus:ring-1 focus:ring-brand-500"
            >
              <option value="">Fanni tanlang...</option>
              {subjects.map(s => (
                <option key={s.id} value={s.id}>{s.name}</option>
              ))}
            </select>
          </div>
          <div className="flex-1 w-full">
            <label className="block text-xs font-medium text-muted-foreground mb-1">Xona (qaysi xonada o'tilsin?)</label>
            <select 
              value={selectedRoom}
              onChange={(e) => setSelectedRoom(e.target.value)}
              className="w-full bg-background border border-input rounded-md px-3 py-2 text-sm focus:outline-none focus:ring-1 focus:ring-brand-500"
            >
              <option value="">Xonani tanlang...</option>
              {rooms.map(r => (
                <option key={r.id} value={r.id}>{r.name} ({r.capacity} o'rin)</option>
              ))}
            </select>
          </div>
          <button 
            onClick={handleAdd}
            disabled={!selectedRoom || !selectedSubject}
            className="px-6 py-2 bg-slate-900 dark:bg-white text-white dark:text-slate-900 font-medium rounded-lg transition-colors text-sm disabled:opacity-50 h-[38px]"
          >
            Saqlash
          </button>
        </div>
      )}

      <div className="flex-1 bg-card border rounded-xl shadow-sm overflow-hidden flex flex-col">
        <div className="overflow-auto flex-1 p-0">
          <table className="w-full text-left text-sm whitespace-nowrap">
            <thead className="bg-muted sticky top-0 z-10">
              <tr>
                <th className="px-6 py-4 font-medium text-muted-foreground w-12">Status</th>
                <th className="px-6 py-4 font-medium text-muted-foreground">Qoida nomi</th>
                <th className="px-6 py-4 font-medium text-muted-foreground">Tavsif</th>
                <th className="px-6 py-4 font-medium text-muted-foreground text-right">Amallar</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {roomConstraints.length === 0 ? (
                <tr>
                  <td colSpan={4} className="px-6 py-12 text-center text-muted-foreground">
                    <ShieldAlert className="w-12 h-12 text-slate-300 mx-auto mb-3" />
                    Xonalar bo'yicha maxsus qoidalar mavjud emas.
                  </td>
                </tr>
              ) : (
                roomConstraints.map((c) => (
                  <tr key={c.id} className="hover:bg-muted/30 transition-colors group">
                    <td className="px-6 py-4">
                      <label className="relative inline-flex items-center cursor-pointer">
                        <input type="checkbox" checked={c.isActive} onChange={() => toggleConstraint(c.id)} className="sr-only peer" />
                        <div className="w-9 h-5 bg-slate-200 peer-focus:outline-none rounded-full peer dark:bg-slate-700 peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-brand-500"></div>
                      </label>
                    </td>
                    <td className="px-6 py-4">
                      <div className="font-medium text-foreground">{c.name}</div>
                      <div className="text-xs text-muted-foreground mt-0.5">Xona biriktirish</div>
                    </td>
                    <td className="px-6 py-4 text-muted-foreground">
                      {c.description}
                    </td>
                    <td className="px-6 py-4 text-right">
                      <button 
                        onClick={() => deleteConstraint(c.id)}
                        className="p-2 text-slate-400 hover:text-red-500 hover:bg-red-50 dark:hover:bg-red-900/20 rounded-md transition-colors"
                        title="O'chirish"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
export function SubjectConstraintsPage() {
  const {
    subjects,
    lessons,
    constraints,
    pairSlots,
    closedDays,
    blockedSubjectDays,
    blockedSubjectPairs,
    toggleClosedDay,
    toggleSubjectBlockedDay,
    toggleSubjectBlockedPair,
    addConstraint,
    toggleConstraint,
    deleteConstraint,
  } = useDataStore(
    useShallow((s) => ({
      subjects: s.subjects,
      lessons: s.lessons,
      constraints: s.constraints,
      pairSlots: s.pairSlots,
      closedDays: s.closedDays,
      blockedSubjectDays: s.blockedSubjectDays,
      blockedSubjectPairs: s.blockedSubjectPairs,
      toggleClosedDay: s.toggleClosedDay,
      toggleSubjectBlockedDay: s.toggleSubjectBlockedDay,
      toggleSubjectBlockedPair: s.toggleSubjectBlockedPair,
      addConstraint: s.addConstraint,
      toggleConstraint: s.toggleConstraint,
      deleteConstraint: s.deleteConstraint,
    }))
  );
  const [isAdding, setIsAdding] = useState(false);
  const [selectedSubject, setSelectedSubject] = useState('');
  const [constraintType, setConstraintType] = useState('consecutive_lessons');

  const pairCount = getNormalizedPairSlots(pairSlots).length;
  const subjectMaxGroupHours = useMemo(() => {
    const byGS = new Map<string, number>();
    for (const l of lessons) {
      const k = `${l.groupId}|${l.subjectId}`;
      byGS.set(k, (byGS.get(k) || 0) + l.weeklyHours);
    }
    const maxBySubject = new Map<string, number>();
    for (const [k, h] of byGS) {
      const sid = k.split('|')[1];
      maxBySubject.set(sid, Math.max(maxBySubject.get(sid) || 0, h));
    }
    return maxBySubject;
  }, [lessons]);

  const subjectConstraints = constraints.filter(c => c.type === 'consecutive_lessons' || (c.type === 'custom' && c.params?.subjectId));

  const handleAdd = () => {
    if (!selectedSubject) return;
    
    const subject = subjects.find(s => s.id === selectedSubject);
    
    addConstraint({
      name: `${subject?.name} qatorasiga o'tilishi`,
      type: 'consecutive_lessons',
      description: `${subject?.name} fanining ikkita darsi ustma-ust (para) qilib qo'yilishi kerak.`,
      isActive: true,
      params: {
        subjectId: selectedSubject
      }
    });
    
    setIsAdding(false);
    setSelectedSubject('');
  };

  return (
    <div className="h-full flex flex-col p-6 animate-in fade-in zoom-in duration-500">
      <div className="flex items-center justify-between mb-6">
        <div>
          <h2 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white flex items-center gap-2">
            <Network className="w-6 h-6 text-brand-500" />
            Fan Bog'liqliklari
          </h2>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
            Fanlarni kerakli kun/paralarda yopish va ketma-ketlik qoidalari
          </p>
        </div>
        <button 
          onClick={() => setIsAdding(!isAdding)}
          className="px-4 py-2 bg-brand-600 hover:bg-brand-700 text-white font-medium rounded-lg transition-colors text-sm flex items-center gap-2 shadow-sm shadow-brand-500/20"
        >
          <Plus className="w-4 h-4" />
          Yangi qoida
        </button>
      </div>

      <GlobalClosedDaysBar closedDays={closedDays} onToggle={toggleClosedDay} />

      {/* Subject × Day / Para Lock Matrix */}
      {subjects.length > 0 && (
        <div className="mb-6 bg-card border rounded-xl shadow-sm overflow-hidden">
          <div className="px-5 py-3.5 border-b bg-muted/40 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <Lock className="w-4 h-4 text-brand-500" />
                Fan kunlari va paralarini yopish jadvali
              </h3>
              <p className="text-xs text-muted-foreground mt-0.5">
                Belgilangan kun yoki parada bu fan hech bir guruhga qo&apos;yilmaydi va qolgan ochiq kunlarga joylanadi.
              </p>
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs border-collapse min-w-[780px]">
              <thead>
                <tr className="bg-muted/30">
                  <th className="text-left px-4 py-2.5 font-semibold border-b border-r min-w-[180px]">Fan</th>
                  <th className="text-center px-2 py-2.5 font-semibold border-b border-r w-28">Ochiq / Max dars</th>
                  {SCHEDULE_DAY_LABELS.map((day, dIdx) => {
                    const globalClosed = closedDays.includes(dIdx);
                    return (
                      <th key={day} className={`text-center px-2 py-2 font-semibold border-b border-r ${globalClosed ? 'bg-slate-100 dark:bg-slate-800/80 text-slate-400 line-through' : ''}`}>
                        {day}
                      </th>
                    );
                  })}
                </tr>
              </thead>
              <tbody className="divide-y">
                {subjects.map((sub) => {
                  const maxLoad = subjectMaxGroupHours.get(sub.id) || 0;
                  const openCount = countOpenSlotsForEntity({
                    entityId: sub.id,
                    blockedDays: blockedSubjectDays,
                    blockedPairs: blockedSubjectPairs,
                    closedDays,
                    pairCount,
                  });
                  const overloaded = maxLoad > openCount;
                  const dayBlocks = new Set(blockedSubjectDays[sub.id] || []);
                  const pairBlocks = new Set(blockedSubjectPairs[sub.id] || []);

                  return (
                    <tr key={sub.id} className="hover:bg-muted/20">
                      <td className="px-4 py-2 font-medium border-r">
                        <span className="inline-flex items-center gap-2">
                          <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: sub.color }} />
                          <span>{sub.name}</span>
                        </span>
                      </td>
                      <td className={`px-2 py-2 text-center border-r font-bold tabular-nums ${overloaded ? 'text-red-600 bg-red-50/70 dark:bg-red-900/20' : 'text-emerald-700 dark:text-emerald-400'}`}>
                        {openCount}p / {maxLoad}p
                        {overloaded && <div className="text-[10px] font-semibold">Yetarli emas!</div>}
                      </td>
                      {SCHEDULE_DAY_LABELS.map((day, dIdx) => {
                        const globalClosed = closedDays.includes(dIdx);
                        const wholeClosed = dayBlocks.has(dIdx);
                        return (
                          <td
                            key={day}
                            className={`px-1.5 py-1.5 border-r align-middle ${globalClosed ? 'bg-slate-100/80 dark:bg-slate-800/60' : ''}`}
                          >
                            {globalClosed ? (
                              <div className="text-[10px] text-center text-slate-400 font-medium">Yopiq kun</div>
                            ) : (
                              <div className="flex flex-col gap-1">
                                <button
                                  type="button"
                                  onClick={() => toggleSubjectBlockedDay(sub.id, dIdx)}
                                  className={`w-full py-0.5 rounded text-[10px] font-bold flex items-center justify-center gap-1 transition-colors ${
                                    wholeClosed
                                      ? 'bg-rose-500 text-white hover:bg-rose-600'
                                      : 'bg-emerald-50 text-emerald-700 border border-emerald-200 hover:bg-emerald-100 dark:bg-emerald-900/20 dark:border-emerald-800 dark:text-emerald-300'
                                  }`}
                                >
                                  {wholeClosed ? <Lock className="w-2.5 h-2.5" /> : <Unlock className="w-2.5 h-2.5" />}
                                  {wholeClosed ? 'Yopiq' : 'Kun ochiq'}
                                </button>
                                <div className="grid grid-cols-4 gap-0.5">
                                  {Array.from({ length: pairCount }).map((_, sIdx) => {
                                    const pBlocked = wholeClosed || pairBlocks.has(`${dIdx}-${sIdx}`);
                                    return (
                                      <button
                                        key={sIdx}
                                        type="button"
                                        disabled={wholeClosed}
                                        onClick={() => toggleSubjectBlockedPair(sub.id, dIdx, sIdx)}
                                        title={`${sub.name} — ${day}, ${sIdx + 1}-para`}
                                        className={`py-0.5 rounded text-[9px] font-bold transition-colors ${
                                          pBlocked
                                            ? 'bg-rose-500/85 text-white'
                                            : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-emerald-100'
                                        } ${wholeClosed ? 'opacity-60 cursor-not-allowed' : ''}`}
                                      >
                                        {sIdx + 1}p
                                      </button>
                                    );
                                  })}
                                </div>
                              </div>
                            )}
                          </td>
                        );
                      })}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {isAdding && (
        <div className="mb-6 p-5 bg-card border rounded-xl shadow-sm flex flex-col md:flex-row gap-4 items-end animate-in slide-in-from-top-2">
          <div className="flex-1 w-full">
            <label className="block text-xs font-medium text-muted-foreground mb-1">Fan</label>
            <select 
              value={selectedSubject}
              onChange={(e) => setSelectedSubject(e.target.value)}
              className="w-full bg-background border border-input rounded-md px-3 py-2 text-sm focus:outline-none focus:ring-1 focus:ring-brand-500"
            >
              <option value="">Fanni tanlang...</option>
              {subjects.map(s => (
                <option key={s.id} value={s.id}>{s.name}</option>
              ))}
            </select>
          </div>
          <div className="flex-1 w-full">
            <label className="block text-xs font-medium text-muted-foreground mb-1">Qoida turi</label>
            <select 
              value={constraintType}
              onChange={(e) => setConstraintType(e.target.value)}
              className="w-full bg-background border border-input rounded-md px-3 py-2 text-sm focus:outline-none focus:ring-1 focus:ring-brand-500"
            >
              <option value="consecutive_lessons">Ikkita dars qatorasiga (Para)</option>
            </select>
          </div>
          <button 
            onClick={handleAdd}
            disabled={!selectedSubject}
            className="px-6 py-2 bg-slate-900 dark:bg-white text-white dark:text-slate-900 font-medium rounded-lg transition-colors text-sm disabled:opacity-50 h-[38px]"
          >
            Saqlash
          </button>
        </div>
      )}

      <div className="flex-1 bg-card border rounded-xl shadow-sm overflow-hidden flex flex-col">
        <div className="overflow-auto flex-1 p-0">
          <table className="w-full text-left text-sm whitespace-nowrap">
            <thead className="bg-muted sticky top-0 z-10">
              <tr>
                <th className="px-6 py-4 font-medium text-muted-foreground w-12">Status</th>
                <th className="px-6 py-4 font-medium text-muted-foreground">Qoida nomi</th>
                <th className="px-6 py-4 font-medium text-muted-foreground">Tavsif</th>
                <th className="px-6 py-4 font-medium text-muted-foreground text-right">Amallar</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {subjectConstraints.length === 0 ? (
                <tr>
                  <td colSpan={4} className="px-6 py-12 text-center text-muted-foreground">
                    <ShieldAlert className="w-12 h-12 text-slate-300 mx-auto mb-3" />
                    Fanlar uchun maxsus qoidalar kiritilmagan.
                  </td>
                </tr>
              ) : (
                subjectConstraints.map((c) => (
                  <tr key={c.id} className="hover:bg-muted/30 transition-colors group">
                    <td className="px-6 py-4">
                      <label className="relative inline-flex items-center cursor-pointer">
                        <input type="checkbox" checked={c.isActive} onChange={() => toggleConstraint(c.id)} className="sr-only peer" />
                        <div className="w-9 h-5 bg-slate-200 peer-focus:outline-none rounded-full peer dark:bg-slate-700 peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-brand-500"></div>
                      </label>
                    </td>
                    <td className="px-6 py-4">
                      <div className="font-medium text-foreground">{c.name}</div>
                      <div className="text-xs text-muted-foreground mt-0.5">Qatorasiga qo'yish</div>
                    </td>
                    <td className="px-6 py-4 text-muted-foreground">
                      {c.description}
                    </td>
                    <td className="px-6 py-4 text-right">
                      <button 
                        onClick={() => deleteConstraint(c.id)}
                        className="p-2 text-slate-400 hover:text-red-500 hover:bg-red-50 dark:hover:bg-red-900/20 rounded-md transition-colors"
                        title="O'chirish"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
export function AutoConstraintsPage() {
  const { autoRules, toggleAutoRule } = useDataStore(
    useShallow((s) => ({ autoRules: s.autoRules, toggleAutoRule: s.toggleAutoRule }))
  );

  return (
    <div className="h-full flex flex-col p-6 animate-in fade-in zoom-in duration-500">
      <div className="flex items-center justify-between mb-6">
        <div>
          <h2 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white flex items-center gap-2">
            <Wand2 className="w-6 h-6 text-brand-500" />
            Avtomatik AI Qoidalari
          </h2>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
            Sun'iy intellekt tomonidan barcha uchun avtomatik qo'llaniladigan global qoidalar
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {autoRules.map((rule) => (
          <div key={rule.id} className="p-5 bg-card border rounded-xl shadow-sm flex gap-4 transition-all hover:border-brand-500/30 hover:shadow-md">
            <div className="pt-1">
              <label className="relative inline-flex items-center cursor-pointer">
                <input type="checkbox" checked={rule.active} onChange={() => toggleAutoRule(rule.id)} className="sr-only peer" />
                <div className="w-11 h-6 bg-slate-200 peer-focus:outline-none rounded-full peer dark:bg-slate-700 peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-brand-500"></div>
              </label>
            </div>
            <div>
              <h3 className="font-semibold text-slate-900 dark:text-white text-base mb-1">{rule.name}</h3>
              <p className="text-sm text-slate-500 dark:text-slate-400">{rule.desc}</p>
            </div>
          </div>
        ))}
      </div>
      
      <div className="mt-8 p-6 bg-brand-50 dark:bg-brand-900/20 rounded-xl border border-brand-100 dark:border-brand-900/50">
        <div className="flex gap-4">
          <div className="w-12 h-12 bg-brand-100 dark:bg-brand-800 rounded-full flex items-center justify-center shrink-0">
            <Wand2 className="w-6 h-6 text-brand-600 dark:text-brand-400" />
          </div>
          <div>
            <h3 className="font-semibold text-brand-900 dark:text-brand-100 mb-2">Smart Generation (Aqlli Yaratish)</h3>
            <p className="text-sm text-brand-700 dark:text-brand-300">
              Ushbu qoidalar Jadvalni yaratish jarayonida AI tomonidan avtomatik hisobga olinadi. Har bir qo'shimcha qoida jadvallar kombinatsiyasini qiyinlashtirishi mumkin, shuning uchun faqat eng zarurlarini yoqish tavsiya etiladi.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}

