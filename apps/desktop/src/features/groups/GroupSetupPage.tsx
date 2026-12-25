import { useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Plus, Trash2 } from 'lucide-react';
import { useDataStore } from '../../stores/useDataStore';
import {
  SCHEDULE_DAY_LABELS,
  SCHEDULE_DAY_SHORT,
  countOpenSlotsForEntity,
  getNormalizedPairSlots,
} from '../../lib/scheduleConfig';

const card = 'bg-card border rounded-xl shadow-sm p-4';
const field = 'bg-background border border-input rounded-md px-2 py-1.5 text-sm';
const open = 'bg-emerald-50 text-emerald-700 border border-emerald-200 dark:bg-emerald-900/20 dark:border-emerald-800 dark:text-emerald-300';
const closed = 'bg-rose-500 text-white border border-rose-500';

/** Bitta guruhning hamma sozlamalari: yopiq kunlar, fanlar va o'qituvchilar. */
export function GroupSetupPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const {
    groups, subjects, teachers, lessons, pairSlots, closedDays,
    blockedGroupDays, blockedGroupPairs, blockedTeacherDays,
    toggleGroupBlockedDay, toggleGroupBlockedPair, toggleTeacherBlockedDay,
    addLesson, updateLesson, deleteLesson,
  } = useDataStore(
    useShallow((s) => ({
      groups: s.groups,
      subjects: s.subjects,
      teachers: s.teachers,
      lessons: s.lessons,
      pairSlots: s.pairSlots,
      closedDays: s.closedDays,
      blockedGroupDays: s.blockedGroupDays,
      blockedGroupPairs: s.blockedGroupPairs,
      blockedTeacherDays: s.blockedTeacherDays,
      toggleGroupBlockedDay: s.toggleGroupBlockedDay,
      toggleGroupBlockedPair: s.toggleGroupBlockedPair,
      toggleTeacherBlockedDay: s.toggleTeacherBlockedDay,
      addLesson: s.addLesson,
      updateLesson: s.updateLesson,
      deleteLesson: s.deleteLesson,
    }))
  );
  const [subjectId, setSubjectId] = useState('');
  const [teacherId, setTeacherId] = useState('');
  const [hours, setHours] = useState(2);
  const [confirmId, setConfirmId] = useState('');

  const group = groups.find((g) => g.id === id);
  if (!group) {
    return (
      <div className="p-6">
        Guruh topilmadi. <Link className="underline" to="/groups">Guruhlar ro&apos;yxati</Link>
      </div>
    );
  }

  const pairCount = getNormalizedPairSlots(pairSlots).length;
  const own = lessons.filter((l) => l.groupId === group.id);
  const load = own.reduce((sum, l) => sum + l.weeklyHours, 0);
  const openSlots = countOpenSlotsForEntity({
    entityId: group.id,
    blockedDays: blockedGroupDays,
    blockedPairs: blockedGroupPairs,
    closedDays,
    pairCount,
  });
  const dayBlocks = new Set(blockedGroupDays[group.id] || []);
  const pairBlocks = new Set(blockedGroupPairs[group.id] || []);

  const attach = () => {
    if (!subjectId || !teacherId) return;
    addLesson({ subjectId, teacherIds: [teacherId], groupId: group.id, weeklyHours: hours, teachingMode: 'TeamTeaching' });
    setSubjectId('');
    setTeacherId('');
  };

  const clampHours = (v: string) => Math.max(1, Math.min(40, Math.round(Number(v)) || 1));

  return (
    <div className="h-full overflow-y-auto p-6 space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <Link to="/groups" className="p-1.5 rounded-md hover:bg-muted" title="Orqaga">
          <ArrowLeft className="w-5 h-5" />
        </Link>
        <h2 className="text-2xl font-bold mr-2">{group.name}</h2>
        {groups.map((g) => (
          <button
            key={g.id}
            type="button"
            onClick={() => { setConfirmId(''); navigate(`/groups/${g.id}`); }}
            className={`px-2.5 py-1 rounded-lg text-xs font-bold border ${g.id === group.id ? 'bg-brand-600 text-white border-brand-600' : 'border-input'}`}
          >
            {g.name}
          </button>
        ))}
      </div>

      <section className={card}>
        <div className="flex flex-wrap justify-between gap-2 mb-3">
          <h3 className="font-bold">Shu guruh uchun yopiq kun va paralar</h3>
          <span className={`text-sm font-bold ${load > openSlots ? 'text-red-600' : 'text-emerald-700 dark:text-emerald-400'}`}>
            Ochiq: {openSlots} · Yuklama: {load}
          </span>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">
          {SCHEDULE_DAY_LABELS.map((day, d) => {
            const global = closedDays.includes(d);
            const whole = global || dayBlocks.has(d);
            return (
              <div key={day} className="space-y-1">
                <button
                  type="button"
                  disabled={global}
                  onClick={() => toggleGroupBlockedDay(group.id, d)}
                  className={`w-full py-1.5 rounded-lg text-xs font-bold ${whole ? closed : open} ${global ? 'opacity-50' : ''}`}
                >
                  {day}{global ? ' (hammaga yopiq)' : whole ? ' (yopiq)' : ''}
                </button>
                <div className="grid grid-cols-4 gap-0.5">
                  {Array.from({ length: pairCount }).map((_, s) => (
                    <button
                      key={s}
                      type="button"
                      disabled={whole}
                      onClick={() => toggleGroupBlockedPair(group.id, d, s)}
                      className={`py-0.5 rounded text-[10px] font-bold ${whole || pairBlocks.has(`${d}-${s}`) ? closed : open}`}
                    >
                      {s + 1}
                    </button>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      </section>

      <section className={card}>
        <h3 className="font-bold">Fanlar va o&apos;qituvchilar</h3>
        <p className="text-xs text-muted-foreground mb-3">
          Guruhga biriktirish shu yerda. O&apos;qituvchining yopiq kuni (qizil) uning BARCHA guruhlariga ta&apos;sir qiladi.
        </p>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-muted-foreground">
                <th className="py-2 pr-2">Fan</th>
                <th className="py-2 pr-2">O&apos;qituvchi</th>
                <th className="py-2 pr-2">Haftasiga</th>
                <th className="py-2 pr-2">O&apos;qituvchi kunlari</th>
                <th />
              </tr>
            </thead>
            <tbody className="divide-y">
              {own.map((l) => (
                <tr key={l.id}>
                  <td className="py-2 pr-2">{subjects.find((s) => s.id === l.subjectId)?.name || '?'}</td>
                  <td className="py-2 pr-2">
                    {l.teacherIds.length > 1 ? (
                      <Link to="/lessons" className="underline" title="Bir nechta o'qituvchi: Darslar sahifasida tahrirlang">
                        {l.teacherIds.map((t) => teachers.find((x) => x.id === t)?.name).join(', ')}
                      </Link>
                    ) : (
                      <select
                        className={field}
                        value={l.teacherIds[0] || ''}
                        onChange={(e) => e.target.value && updateLesson(l.id, { teacherIds: [e.target.value] })}
                      >
                        <option value="">Tanlang...</option>
                        {teachers.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
                      </select>
                    )}
                  </td>
                  <td className="py-2 pr-2">
                    <input
                      type="number" min={1} max={40} className={`${field} w-20`}
                      value={l.weeklyHours}
                      onChange={(e) => updateLesson(l.id, { weeklyHours: clampHours(e.target.value) })}
                    />
                  </td>
                  <td className="py-2 pr-2">
                    {l.teacherIds.map((tid) => (
                      <div key={tid} className="flex gap-0.5 mb-0.5">
                        {SCHEDULE_DAY_SHORT.map((day, d) => (
                          <button
                            key={day}
                            type="button"
                            disabled={closedDays.includes(d)}
                            onClick={() => toggleTeacherBlockedDay(tid, d)}
                            title={`${teachers.find((t) => t.id === tid)?.name} — ${SCHEDULE_DAY_LABELS[d]}`}
                            className={`w-7 py-0.5 rounded text-[10px] font-bold ${(blockedTeacherDays[tid] || []).includes(d) ? closed : open} disabled:opacity-40`}
                          >
                            {day}
                          </button>
                        ))}
                      </div>
                    ))}
                  </td>
                  <td className="py-2 text-right">
                    {confirmId === l.id ? (
                      <button type="button" onClick={() => { deleteLesson(l.id); setConfirmId(''); }} className="text-xs font-bold text-red-600">
                        O&apos;chirilsinmi?
                      </button>
                    ) : (
                      <button type="button" onClick={() => setConfirmId(l.id)} title="O'chirish" className="p-1 hover:text-red-600">
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </td>
                </tr>
              ))}
              {own.length === 0 && (
                <tr><td colSpan={5} className="py-6 text-center text-muted-foreground">Hali o&apos;qituvchi biriktirilmagan.</td></tr>
              )}
            </tbody>
          </table>
        </div>

        <div className="flex flex-wrap gap-2 mt-3 pt-3 border-t">
          <select className={field} value={subjectId} onChange={(e) => setSubjectId(e.target.value)}>
            <option value="">Fan...</option>
            {subjects.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
          <select className={field} value={teacherId} onChange={(e) => setTeacherId(e.target.value)}>
            <option value="">O&apos;qituvchi...</option>
            {teachers.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
          </select>
          <input type="number" min={1} max={40} className={`${field} w-20`} value={hours} onChange={(e) => setHours(clampHours(e.target.value))} />
          <button
            type="button"
            onClick={attach}
            disabled={!subjectId || !teacherId}
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-md bg-brand-600 text-white text-sm font-medium disabled:opacity-50"
          >
            <Plus className="w-4 h-4" /> Biriktirish
          </button>
        </div>
      </section>
    </div>
  );
}
