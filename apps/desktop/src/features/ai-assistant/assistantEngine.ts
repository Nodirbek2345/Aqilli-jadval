import type {
  Constraint,
  Group,
  Lesson,
  PairSlotConfig,
  Room,
  Subject,
  Teacher,
  TimetableEntry,
} from '../../stores/useDataStore';
import {
  SCHEDULE_DAYS,
  analyzeTimetableConflicts,
  type ConflictAnalysis,
} from '../../lib/conflictResolver';
import {
  collectBlockedGroupSlots,
  collectBlockedSubjectSlots,
  collectBlockedTeacherSlots,
  collectBlockedTeacherGroupSlots,
  getMaxPairCountAcrossGroups,
  getNormalizedPairSlots,
  getOpenDayIndices,
  type ShiftPairSlots,
} from '../../lib/scheduleConfig';

export interface AssistantAction {
  label: string;
  to: string;
}

export interface AssistantReply {
  text: string;
  source: 'local-exact' | 'gemini' | 'audit-rust';
  actions?: AssistantAction[];
}

export interface AssistantDataContext {
  institutionName: string;
  academicYear: string;
  teachers: Teacher[];
  groups: Group[];
  subjects: Subject[];
  rooms: Room[];
  lessons: Lesson[];
  timetable: TimetableEntry[];
  constraints: Constraint[];
  pairSlots?: PairSlotConfig[];
  shiftPairSlots?: Partial<ShiftPairSlots>;
  groupPairSlots?: Record<string, PairSlotConfig[]>;
  closedDays: number[];
  preferEarlyDays: boolean;
  blockedTeacherDays: Record<string, number[]>;
  blockedTeacherPairs: Record<string, string[]>;
  blockedTeacherShiftDays?: Record<string, number[]>;
  blockedTeacherShiftPairs?: Record<string, string[]>;
  blockedSubjectDays: Record<string, number[]>;
  blockedSubjectPairs: Record<string, string[]>;
  blockedSubjectShiftDays?: Record<string, number[]>;
  blockedSubjectShiftPairs?: Record<string, string[]>;
  blockedGroupDays: Record<string, number[]>;
  blockedGroupPairs: Record<string, string[]>;
  savedTimetablesCount: number;
}

export const DAY_LABELS = SCHEDULE_DAYS;

export function normalizeUz(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/[\u2018\u2019\u02BB\u02BC`´]/g, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function hasWord(haystack: string, needle: string): boolean {
  if (!needle) return false;
  const re = new RegExp(`(^|[^a-z0-9'\\-])${escapeRegExp(needle)}([^a-z0-9'\\-]|$)`, 'i');
  return re.test(haystack);
}

function splitTeacherParts(raw: string): string[] {
  return raw
    .split(/[,;\n]/)
    .map((p) => p.trim())
    .filter((p) => p && normalizeUz(p) !== 'vakant');
}

function buildIndexes(ctx: AssistantDataContext) {
  const slotConfigs = getNormalizedPairSlots(ctx.shiftPairSlots?.[1] ?? ctx.pairSlots);
  const pairCount = getMaxPairCountAcrossGroups(ctx.groups, ctx.shiftPairSlots, ctx.groupPairSlots, ctx.pairSlots);
  const openDays = getOpenDayIndices(ctx.closedDays);
  const closedDaySet = new Set(ctx.closedDays);

  const teacherMap = new Map(ctx.teachers.map((t) => [t.id, t]));
  const groupMap = new Map(ctx.groups.map((g) => [g.id, g]));
  const subjectMap = new Map(ctx.subjects.map((s) => [s.id, s]));
  const roomMap = new Map(ctx.rooms.map((r) => [r.id, r]));
  const lessonMap = new Map(ctx.lessons.map((l) => [l.id, l]));

  const blockedTeacherSlots = collectBlockedTeacherSlots({
    blockedTeacherDays: ctx.blockedTeacherDays,
    blockedTeacherPairs: ctx.blockedTeacherPairs,
    blockedTeacherShiftDays: ctx.blockedTeacherShiftDays,
    blockedTeacherShiftPairs: ctx.blockedTeacherShiftPairs,
    constraints: ctx.constraints,
    pairCount,
  });
  const blockedTeacherGroupSlots = collectBlockedTeacherGroupSlots({
    constraints: ctx.constraints,
    pairCount,
  });
  const blockedSubjectSlots = collectBlockedSubjectSlots({
    blockedSubjectDays: ctx.blockedSubjectDays,
    blockedSubjectPairs: ctx.blockedSubjectPairs,
    blockedSubjectShiftDays: ctx.blockedSubjectShiftDays,
    blockedSubjectShiftPairs: ctx.blockedSubjectShiftPairs,
    pairCount,
  });
  const blockedGroupSlots = collectBlockedGroupSlots({
    blockedGroupDays: ctx.blockedGroupDays,
    blockedGroupPairs: ctx.blockedGroupPairs,
    pairCount,
  });

  const teacherBlockedMap = new Map<string, Set<string>>();
  for (const b of blockedTeacherSlots) {
    if (!teacherBlockedMap.has(b.id)) teacherBlockedMap.set(b.id, new Set());
    teacherBlockedMap.get(b.id)!.add(`${b.day}|${b.slot}`);
  }
  const groupBlockedMap = new Map<string, Set<string>>();
  for (const b of blockedGroupSlots) {
    if (!groupBlockedMap.has(b.id)) groupBlockedMap.set(b.id, new Set());
    groupBlockedMap.get(b.id)!.add(`${b.day}|${b.slot}`);
  }
  const subjectBlockedMap = new Map<string, Set<string>>();
  for (const b of blockedSubjectSlots) {
    if (!subjectBlockedMap.has(b.id)) subjectBlockedMap.set(b.id, new Set());
    subjectBlockedMap.get(b.id)!.add(`${b.day}|${b.slot}`);
  }

  // Placed counts per lesson
  const placedByLesson = new Map<string, number>();
  for (const e of ctx.timetable) {
    placedByLesson.set(e.lessonId, (placedByLesson.get(e.lessonId) || 0) + 1);
  }

  const unplacedLessons = ctx.lessons
    .map((l) => {
      const placed = placedByLesson.get(l.id) || 0;
      const missing = Math.max(0, l.weeklyHours - placed);
      return { lesson: l, placed, missing };
    })
    .filter((x) => x.missing > 0);

  const totalRequiredParas = ctx.lessons.reduce((sum, l) => sum + Math.max(0, l.weeklyHours), 0);

  return {
    slotConfigs,
    pairCount,
    openDays,
    closedDaySet,
    teacherMap,
    groupMap,
    subjectMap,
    roomMap,
    lessonMap,
    blockedTeacherSlots,
    blockedSubjectSlots,
    blockedGroupSlots,
    teacherBlockedMap,
    groupBlockedMap,
    subjectBlockedMap,
    placedByLesson,
    unplacedLessons,
    totalRequiredParas,
    scheduleOpts: {
      pairCount,
      closedDays: ctx.closedDays,
      shiftPairSlots: ctx.shiftPairSlots,
      groupPairSlots: ctx.groupPairSlots,
      legacyPairSlots: ctx.pairSlots,
      blockedTeacherSlots,
      blockedTeacherGroupSlots,
      blockedSubjectSlots,
      blockedGroupSlots,
      preferEarlyDays: ctx.preferEarlyDays,
    },
  };
}

function getConflictAnalysis(ctx: AssistantDataContext, idx: ReturnType<typeof buildIndexes>): ConflictAnalysis {
  return analyzeTimetableConflicts(
    ctx.timetable,
    ctx.lessons,
    ctx.teachers,
    ctx.groups,
    ctx.rooms,
    ctx.subjects,
    ctx.constraints,
    idx.scheduleOpts
  );
}

function detectDayIndex(q: string): number | null {
  const dayNames: [string, number][] = [
    ['dushanba', 0],
    ['seshanba', 1],
    ['chorshanba', 2],
    ['payshanba', 3],
    ['juma', 4],
    ['shanba', 5],
  ];
  for (const [word, dayIdx] of dayNames) {
    if (q.includes(word)) return dayIdx;
  }
  if (hasWord(q, 'bugun') || q.includes('bugungi')) {
    const js = new Date().getDay(); // 0 Sun, 1 Mon..6 Sat
    return js === 0 ? -1 : js - 1;
  }
  if (hasWord(q, 'ertaga') || q.includes('ertangi')) {
    const js = (new Date().getDay() + 1) % 7;
    return js === 0 ? -1 : js - 1;
  }
  return null;
}

function detectParaIndex(q: string, pairCount: number): number | null {
  const m = q.match(/([1-8])\s*[- ]?\s*para/);
  if (!m) return null;
  const num = parseInt(m[1], 10);
  if (num >= 1 && num <= Math.max(pairCount, 4)) return num - 1;
  return null;
}

function matchGroup(q: string, groups: Group[]): Group | null {
  // 1. Exact full-name substring (longest first)
  const byLen = [...groups].sort((a, b) => b.name.length - a.name.length);
  for (const g of byLen) {
    const gn = normalizeUz(g.name);
    if (gn && q.includes(gn)) return g;
  }
  // 2. Short numeric code like "6-26", "12-26", "1-25"
  for (const g of byLen) {
    const gn = normalizeUz(g.name);
    const codeMatch = gn.match(/(\d{1,2}\s*-\s*\d{2})/);
    if (codeMatch) {
      const code = codeMatch[1].replace(/\s+/g, '');
      const qNoSpace = q.replace(/\s*-\s*/g, '-');
      if (hasWord(qNoSpace, code)) return g;
    }
  }
  return null;
}

function matchTeachers(q: string, teachers: Teacher[]): Teacher[] {
  const hits: Teacher[] = [];
  const seen = new Set<string>();
  const add = (t: Teacher) => {
    if (!seen.has(t.id)) {
      seen.add(t.id);
      hits.push(t);
    }
  };

  const sorted = [...teachers].sort((a, b) => b.name.length - a.name.length);
  // 1. Full teacher row name
  for (const t of sorted) {
    const tn = normalizeUz(t.name);
    if (tn.length >= 3 && q.includes(tn)) add(t);
  }
  if (hits.length > 0) return hits;

  // 2. Individual surname/part inside composite teacher rows ("Yusupova S, Xalikova M")
  for (const t of sorted) {
    for (const part of splitTeacherParts(t.name)) {
      const pn = normalizeUz(part);
      if (pn.length >= 3 && q.includes(pn)) {
        add(t);
        break;
      }
      const surname = pn.split(' ')[0];
      if (surname && surname.length >= 4 && hasWord(q, surname)) {
        add(t);
        break;
      }
    }
  }
  return hits;
}

function matchSubject(q: string, subjects: Subject[]): Subject | null {
  const sorted = [...subjects].sort((a, b) => b.name.length - a.name.length);
  for (const s of sorted) {
    const sn = normalizeUz(s.name);
    if (sn.length >= 3 && q.includes(sn)) return s;
  }
  for (const s of sorted) {
    const short = normalizeUz(s.shortName || '');
    if (short.length >= 2 && hasWord(q, short)) return s;
  }
  // Distinctive keyword match (skip generic words)
  const generic = new Set(['soati', 'fani', 'dars', 'asos', 'asoslari', 'tili', 'amaliy', 'nazariy', 'ish', 'guruh', 'o\'quv']);
  for (const s of sorted) {
    const words = normalizeUz(s.name)
      .split(/[^a-z0-9']+/)
      .filter((w) => w.length >= 5 && !generic.has(w));
    if (words.some((w) => q.includes(w))) return s;
  }
  return null;
}

function matchRoom(q: string, rooms: Room[]): Room | null {
  const sorted = [...rooms].sort((a, b) => b.name.length - a.name.length);
  for (const r of sorted) {
    const rn = normalizeUz(r.name);
    if (rn && hasWord(q, rn)) return r;
    const numMatch = rn.match(/\b(\d{2,4})\b/);
    if (numMatch && hasWord(q, numMatch[1]) && (q.includes('xona') || q.includes('kabinet') || q.includes('auditoriya'))) {
      return r;
    }
  }
  return null;
}

function formatBlockedDaysSummary(
  blockedSet: Set<string> | undefined,
  pairCount: number
): string {
  if (!blockedSet || blockedSet.size === 0) return 'Yo‘q (hamma kun/para ochiq)';
  const fullDays: string[] = [];
  const partial: string[] = [];
  for (let d = 0; d < DAY_LABELS.length; d++) {
    const blockedParas: number[] = [];
    for (let s = 0; s < pairCount; s++) {
      if (blockedSet.has(`${d}|${s}`)) blockedParas.push(s + 1);
    }
    if (blockedParas.length === pairCount && pairCount > 0) {
      fullDays.push(DAY_LABELS[d]);
    } else if (blockedParas.length > 0) {
      partial.push(`${DAY_LABELS[d]} (${blockedParas.join(', ')}-para)`);
    }
  }
  const parts: string[] = [];
  if (fullDays.length > 0) parts.push(`To‘liq yopiq: ${fullDays.join(', ')}`);
  if (partial.length > 0) parts.push(`Qisman yopiq: ${partial.join('; ')}`);
  return parts.join(' | ');
}

function countGaps(slots: number[]): number {
  if (slots.length < 2) return 0;
  const uniq = Array.from(new Set(slots)).sort((a, b) => a - b);
  return uniq[uniq.length - 1] - uniq[0] + 1 - uniq.length;
}

export function answerLocally(rawQuery: string, ctx: AssistantDataContext): { reply: AssistantReply; matchedSpecific: boolean } {
  const q = normalizeUz(rawQuery);
  const idx = buildIndexes(ctx);
  const dayFilter = detectDayIndex(q);
  const paraFilter = detectParaIndex(q, idx.pairCount);

  const teacherLabel = (ids: string[]) =>
    ids.map((id) => idx.teacherMap.get(id)?.name).filter(Boolean).join(', ') || '—';

  const groupMatched = matchGroup(q, ctx.groups);
  const teacherMatches = matchTeachers(q, ctx.teachers);
  const subjectMatched = matchSubject(q, ctx.subjects);
  const roomMatched = matchRoom(q, ctx.rooms);

  // ── 1. Greetings / Thanks ──
  if (
    !groupMatched &&
    teacherMatches.length === 0 &&
    !subjectMatched &&
    !roomMatched &&
    (q === 'salom' || q.startsWith('assalomu') || q.startsWith('salom '))
  ) {
    return {
      matchedSpecific: true,
      reply: {
        source: 'local-exact',
        text: `Assalomu alaykum! Men **Aqlli Jadval** assistentiman.\n\nHozir tizimda **${ctx.teachers.length}** o'qituvchi, **${ctx.groups.length}** guruh, **${ctx.lessons.length}** dars va **${ctx.timetable.length}** joylashtirilgan para mavjud.\n\nIstalgan **guruh** (masalan, *"6-26 jadvali"*), **o'qituvchi** (*"Ro'ziqulov bo'sh vaqtlari"*), **kun**, **konfliktlar**, **yopiq kun/paralar** yoki **joylashtirilmagan darslar** haqida aniq so'rang!`,
      },
    };
  }
  if ((q.includes('rahmat') || q.includes('tashakkur') || q.includes('barakalla')) && q.length < 40) {
    return {
      matchedSpecific: true,
      reply: {
        source: 'local-exact',
        text: "Marhamat! Yana aniq ma'lumot, konflikt tekshiruvi yoki dars jadvali tahlili kerak bo'lsa, bemalol so'rang.",
      },
    };
  }

  // ── 2. Specific Group query ──
  if (groupMatched) {
    const g = groupMatched;
    const gLessons = ctx.lessons.filter((l) => l.groupId === g.id);
    const gEntries = ctx.timetable
      .filter((e) => {
        const l = idx.lessonMap.get(e.lessonId);
        return l && l.groupId === g.id;
      })
      .sort((a, b) => a.day - b.day || a.slot - b.slot);

    const lines: string[] = [];
    lines.push(`**${g.name}** (${g.studentCount} o'quvchi)`);
    lines.push(`- Biriktirilgan darslar: **${gLessons.length}** ta | Jadvalga qo'yilgan: **${gEntries.length}** / **${gLessons.reduce((s, l) => s + l.weeklyHours, 0)}** para`);
    lines.push(`- Yopiq vaqtlar: ${formatBlockedDaysSummary(idx.groupBlockedMap.get(g.id), idx.pairCount)}`);

    const missing = idx.unplacedLessons.filter((u) => u.lesson.groupId === g.id);
    if (missing.length > 0) {
      lines.push(`\n**Joylashtirilmagan darslar (${missing.reduce((s, m) => s + m.missing, 0)} para):**`);
      for (const m of missing) {
        const sName = idx.subjectMap.get(m.lesson.subjectId)?.name || 'Fan';
        lines.push(`- ${sName} (${teacherLabel(m.lesson.teacherIds)}) — **${m.missing} para** yetishmayapti`);
      }
    }

    if (gEntries.length === 0) {
      lines.push('\nBu guruh uchun hali jadval yaratilmagan.');
    } else if (dayFilter === -1) {
      lines.push('\nYakshanba — dam olish kuni.');
    } else {
      const daysToShow = dayFilter !== null ? [dayFilter] : [0, 1, 2, 3, 4, 5];
      lines.push('');
      for (const d of daysToShow) {
        if (idx.closedDaySet.has(d)) {
          lines.push(`**${DAY_LABELS[d]}:** Yopiq kun`);
          continue;
        }
        const dayItems = gEntries.filter((e) => e.day === d && (paraFilter === null || e.slot === paraFilter));
        if (dayItems.length === 0) {
          if (dayFilter !== null) lines.push(`**${DAY_LABELS[d]}:** Dars qo'yilmagan (bo'sh)`);
          continue;
        }
        lines.push(`**${DAY_LABELS[d]} (${dayItems.length} para):**`);
        for (const e of dayItems) {
          const l = idx.lessonMap.get(e.lessonId)!;
          const sName = idx.subjectMap.get(l.subjectId)?.name || 'Fan';
          const rName = idx.roomMap.get(e.roomId)?.name;
          const tTime = idx.slotConfigs[e.slot];
          const timeStr = tTime ? ` (${tTime.start}–${tTime.end})` : '';
          lines.push(`- ${e.slot + 1}-para${timeStr}: **${sName}** — ${teacherLabel(l.teacherIds)}${rName ? ` · ${rName}` : ''}`);
        }
      }
      if (dayFilter === null) {
        const balance = idx.openDays.map((d) => `${DAY_LABELS[d].slice(0, 2)}: ${gEntries.filter((e) => e.day === d).length}`).join(' | ');
        lines.push(`\nKunlik taqsimot: ${balance}`);
      }
    }

    return {
      matchedSpecific: true,
      reply: {
        source: 'local-exact',
        text: lines.join('\n'),
        actions: [
          { label: 'Guruhni sozlash', to: `/groups/${g.id}` },
          { label: 'Muharrirda ochish', to: `/timetable/editor?group=${encodeURIComponent(g.id)}` },
        ],
      },
    };
  }

  // ── 3. Specific Teacher query ──
  if (teacherMatches.length > 0 && !q.includes('barcha o\'qituvchi')) {
    const tIds = new Set(teacherMatches.map((t) => t.id));
    const displayName = teacherMatches.length === 1 ? teacherMatches[0].name : teacherMatches.map((t) => t.name).join(' / ');
    const tLessons = ctx.lessons.filter((l) => l.teacherIds.some((id) => tIds.has(id)));
    const tEntries = ctx.timetable
      .filter((e) => {
        const l = idx.lessonMap.get(e.lessonId);
        return l && l.teacherIds.some((id) => tIds.has(id));
      })
      .sort((a, b) => a.day - b.day || a.slot - b.slot);

    const lines: string[] = [];
    lines.push(`**O'qituvchi: ${displayName}**`);
    const groupNames = Array.from(new Set(tLessons.map((l) => idx.groupMap.get(l.groupId)?.name).filter(Boolean)));
    const subjectNames = Array.from(new Set(tLessons.map((l) => idx.subjectMap.get(l.subjectId)?.name).filter(Boolean)));
    lines.push(`- Fanlar: ${subjectNames.length > 0 ? subjectNames.join(', ') : '—'}`);
    lines.push(`- Guruhlar (${groupNames.length}): ${groupNames.length > 0 ? groupNames.join(', ') : '—'}`);
    lines.push(`- Darslar: **${tEntries.length}** / **${tLessons.reduce((s, l) => s + l.weeklyHours, 0)}** para joylashtirilgan`);

    const blockedSet = new Set<string>();
    for (const id of tIds) {
      idx.teacherBlockedMap.get(id)?.forEach((k) => blockedSet.add(k));
    }
    lines.push(`- Yopiq vaqtlar: ${formatBlockedDaysSummary(blockedSet, idx.pairCount)}`);

    const wantsFree = q.includes("bo'sh") || q.includes('qachon');
    if (dayFilter === -1) {
      lines.push('\nYakshanba — dam olish kuni.');
    } else if (wantsFree) {
      const daysToShow = dayFilter !== null ? [dayFilter] : idx.openDays;
      lines.push(`\n**Bo'sh paralar:**`);
      for (const d of daysToShow) {
        if (idx.closedDaySet.has(d)) continue;
        const busy = new Set(tEntries.filter((e) => e.day === d).map((e) => e.slot));
        const free: string[] = [];
        for (let s = 0; s < idx.pairCount; s++) {
          if (!busy.has(s) && !blockedSet.has(`${d}|${s}`)) free.push(`${s + 1}-para`);
        }
        lines.push(`- **${DAY_LABELS[d]}:** ${free.length > 0 ? free.join(', ') : 'Bo‘sh para yo‘q'}`);
      }
    } else {
      const daysToShow = dayFilter !== null ? [dayFilter] : [0, 1, 2, 3, 4, 5];
      let totalGaps = 0;
      if (tEntries.length === 0) {
        lines.push('\nHozircha jadvalda bu o‘qituvchining darsi qo‘yilmagan.');
      } else {
        lines.push('');
        for (const d of daysToShow) {
          const dayItems = tEntries.filter((e) => e.day === d && (paraFilter === null || e.slot === paraFilter));
          if (dayItems.length === 0) {
            if (dayFilter !== null) lines.push(`**${DAY_LABELS[d]}:** Dars yo'q (bo'sh)`);
            continue;
          }
          totalGaps += countGaps(dayItems.map((e) => e.slot));
          lines.push(`**${DAY_LABELS[d]} (${dayItems.length} para):**`);
          for (const e of dayItems) {
            const l = idx.lessonMap.get(e.lessonId)!;
            const gName = idx.groupMap.get(l.groupId)?.name || 'Guruh';
            const sName = idx.subjectMap.get(l.subjectId)?.name || 'Fan';
            const rName = idx.roomMap.get(e.roomId)?.name;
            lines.push(`- ${e.slot + 1}-para: **${gName}** — ${sName}${rName ? ` · ${rName}` : ''}`);
          }
        }
        if (dayFilter === null && totalGaps > 0) {
          lines.push(`\nO‘qituvchi oynalari (fortochka): **${totalGaps} para**`);
        }
      }
    }

    return {
      matchedSpecific: true,
      reply: {
        source: 'local-exact',
        text: lines.join('\n'),
        actions: [
          { label: "O'qituvchi bo'yicha jadval", to: '/timetable/teacher' },
          { label: "Bloklash / Sozlash", to: '/timetable/generate' },
        ],
      },
    };
  }

  // ── 4. Specific Subject query ──
  if (subjectMatched && !q.includes('barcha fan') && q !== 'fanlar') {
    const s = subjectMatched;
    const sLessons = ctx.lessons.filter((l) => l.subjectId === s.id);
    const sEntries = ctx.timetable
      .filter((e) => idx.lessonMap.get(e.lessonId)?.subjectId === s.id)
      .sort((a, b) => a.day - b.day || a.slot - b.slot);
    const lines: string[] = [];
    lines.push(`**Fan: ${s.name}**`);
    lines.push(`- Biriktirilgan guruhlar: **${sLessons.length}** ta | Joylashtirilgan: **${sEntries.length}** / **${sLessons.reduce((sum, l) => sum + l.weeklyHours, 0)}** para`);
    lines.push(`- Yopiq vaqtlar: ${formatBlockedDaysSummary(idx.subjectBlockedMap.get(s.id), idx.pairCount)}`);

    const missing = idx.unplacedLessons.filter((u) => u.lesson.subjectId === s.id);
    if (missing.length > 0) {
      lines.push(`\n**Joylashtirilmagan:**`);
      for (const m of missing) {
        lines.push(`- ${idx.groupMap.get(m.lesson.groupId)?.name || 'Guruh'} (${teacherLabel(m.lesson.teacherIds)}) — **${m.missing} para**`);
      }
    }
    if (sLessons.length > 0) {
      lines.push(`\n**O'qituvchi va guruhlar (dastlabki 15 ta):**`);
      for (const l of sLessons.slice(0, 15)) {
        const gName = idx.groupMap.get(l.groupId)?.name || 'Guruh';
        const placed = idx.placedByLesson.get(l.id) || 0;
        lines.push(`- **${gName}** — ${teacherLabel(l.teacherIds)} (${placed}/${l.weeklyHours} para)`);
      }
      if (sLessons.length > 15) lines.push(`- ...va yana ${sLessons.length - 15} ta guruh`);
    }
    return {
      matchedSpecific: true,
      reply: {
        source: 'local-exact',
        text: lines.join('\n'),
        actions: [{ label: 'Modullar / Fanlar', to: '/subjects' }],
      },
    };
  }

  // ── 5. Free Rooms or Specific Room query ──
  if (roomMatched || (q.includes('xona') && q.includes("bo'sh"))) {
    if (roomMatched) {
      const rEntries = ctx.timetable
        .filter((e) => e.roomId === roomMatched.id && (dayFilter === null || e.day === dayFilter) && (paraFilter === null || e.slot === paraFilter))
        .sort((a, b) => a.day - b.day || a.slot - b.slot);
      const lines = [`**Xona: ${roomMatched.name}** (sig'imi: ${roomMatched.capacity})`];
      if (rEntries.length === 0) {
        lines.push('Tanlangan vaqtda bu xona bo‘sh.');
      } else {
        for (const e of rEntries.slice(0, 24)) {
          const l = idx.lessonMap.get(e.lessonId);
          lines.push(`- ${DAY_LABELS[e.day]}, ${e.slot + 1}-para: **${l ? idx.groupMap.get(l.groupId)?.name || 'Guruh' : '—'}** — ${l ? idx.subjectMap.get(l.subjectId)?.name || 'Fan' : '—'}`);
        }
      }
      return {
        matchedSpecific: true,
        reply: { source: 'local-exact', text: lines.join('\n'), actions: [{ label: "Xona bo'yicha jadval", to: '/timetable/room' }] },
      };
    }

    if (dayFilter !== null && dayFilter >= 0 && paraFilter !== null) {
      const busyRoomIds = new Set(ctx.timetable.filter((e) => e.day === dayFilter && e.slot === paraFilter).map((e) => e.roomId));
      const freeRooms = ctx.rooms.filter((r) => !busyRoomIds.has(r.id));
      return {
        matchedSpecific: true,
        reply: {
          source: 'local-exact',
          text: `**${DAY_LABELS[dayFilter]}, ${paraFilter + 1}-para bo'sh xonalar (${freeRooms.length}/${ctx.rooms.length}):**\n${freeRooms.length > 0 ? freeRooms.map((r) => `- ${r.name} (sig'imi: ${r.capacity})`).join('\n') : "Barcha xonalar band."}`,
          actions: [{ label: "Xona bo'yicha jadval", to: '/timetable/room' }],
        },
      };
    }
  }

  // ── 6. Conflicts / Audit / Gaps check ──
  if (
    q.includes('konflikt') ||
    q.includes('xato') ||
    q.includes('muammo') ||
    q.includes('audit') ||
    q.includes('tekshir') ||
    q.includes("to'qnashuv") ||
    q.includes('oyna') ||
    q.includes('fortochka') ||
    q.includes('sifat')
  ) {
    if (ctx.timetable.length === 0) {
      return {
        matchedSpecific: true,
        reply: {
          source: 'local-exact',
          text: "Hozircha jadval yaratilmagan, shuning uchun tekshirish uchun dars yozuvlari yo'q. Avval **Avtomatik (AI)** bo'limidan jadval yarating.",
          actions: [{ label: 'AI Jadval yaratish', to: '/timetable/generate' }],
        },
      };
    }
    const analysis = getConflictAnalysis(ctx, idx);
    const lines: string[] = [];
    lines.push(`**Tekshiruv natijasi — Sifat: ${analysis.qualityScore.toFixed(1)}%**`);
    lines.push(`- Jiddiy konfliktlar (parallel / yopiq vaqt): **${analysis.criticalConflicts.length}** ta`);
    lines.push(`- Yumshoq ogohlantirishlar: **${analysis.softConflicts.length}** ta (o'qituvchi oynasi: ${analysis.teacherGapCount}, guruh bo'shliq: ${analysis.groupGapCount}, takroriy fan: ${analysis.sameDayDuplicateCount})`);
    lines.push(`- Joylashtirilmagan darslar: **${idx.unplacedLessons.reduce((s, u) => s + u.missing, 0)}** para`);

    if (analysis.criticalConflicts.length > 0) {
      lines.push(`\n**Asosiy jiddiy xatolar (dastlabki 10 ta):**`);
      for (const c of analysis.criticalConflicts.slice(0, 10)) {
        lines.push(`- ${c.description}`);
      }
      if (analysis.criticalConflicts.length > 10) {
        lines.push(`- ...va yana ${analysis.criticalConflicts.length - 10} ta xato`);
      }
    } else if (analysis.softConflicts.length > 0) {
      lines.push(`\n**Kichik kamchiliklar (dastlabki 8 ta):**`);
      for (const s of analysis.softConflicts.slice(0, 8)) {
        lines.push(`- ${s.description}`);
      }
    } else {
      lines.push(`\nAjoyib! Jadvalda birorta ham jiddiy yoki yumshoq xato aniqlanmadi.`);
    }

    if (analysis.recommendations.length > 0) {
      lines.push(`\n**Tavsiyalar:**`);
      for (const r of analysis.recommendations.slice(0, 4)) lines.push(`- ${r}`);
    }

    return {
      matchedSpecific: true,
      reply: {
        source: 'local-exact',
        text: lines.join('\n'),
        actions: [
          { label: 'Tekshiruv (Audit)', to: '/conflicts' },
          { label: 'Muharrirda tuzatish', to: '/timetable/editor' },
        ],
      },
    };
  }

  // ── 7. Unplaced / Missing lessons ──
  if (
    q.includes('joylashtirilma') ||
    q.includes("sig'ma") ||
    q.includes('qolib ket') ||
    q.includes('yetishma') ||
    q.includes('kamchilik') ||
    q.includes('qolgan dars')
  ) {
    if (ctx.lessons.length === 0) {
      return {
        matchedSpecific: true,
        reply: {
          source: 'local-exact',
          text: "Hozircha darslar kiritilmagan. Avval **Import** yoki **Darslar** bo'limidan ma'lumot kiriting.",
          actions: [{ label: 'Import', to: '/import' }],
        },
      };
    }
    const missingTotal = idx.unplacedLessons.reduce((s, u) => s + u.missing, 0);
    if (missingTotal === 0) {
      return {
        matchedSpecific: true,
        reply: {
          source: 'local-exact',
          text: `**Zo'r!** Barcha **${idx.totalRequiredParas}** para dars jadvalga to'liq joylashtirilgan — joylashtirilmagan dars yo'q.`,
          actions: [{ label: 'Haftalik jadval', to: '/timetable/weekly' }],
        },
      };
    }
    const lines: string[] = [`**Joylashtirilmagan darslar: ${missingTotal} para (${idx.unplacedLessons.length} ta dars)**`];
    for (const u of idx.unplacedLessons.slice(0, 20)) {
      const gName = idx.groupMap.get(u.lesson.groupId)?.name || 'Guruh';
      const sName = idx.subjectMap.get(u.lesson.subjectId)?.name || 'Fan';
      lines.push(`- **${gName}** — ${sName} (${teacherLabel(u.lesson.teacherIds)}): **${u.missing} para** qolgan (${u.placed}/${u.lesson.weeklyHours})`);
    }
    if (idx.unplacedLessons.length > 20) lines.push(`- ...va yana ${idx.unplacedLessons.length - 20} ta`);
    return {
      matchedSpecific: true,
      reply: {
        source: 'local-exact',
        text: lines.join('\n'),
        actions: [
          { label: 'Muharrirda joylashtirish', to: '/timetable/editor' },
          { label: 'AI Qayta yaratish', to: '/timetable/generate' },
        ],
      },
    };
  }

  // ── 8. Blocked / Closed days & pairs ──
  if (q.includes('yopiq') || q.includes('blok') || q.includes('dam olish') || q.includes('cheklov')) {
    const lines: string[] = ['**Yopiq kun va paralar holati:**'];
    lines.push(`- Umumiy yopiq hafta kunlari: ${ctx.closedDays.length > 0 ? ctx.closedDays.map((d) => DAY_LABELS[d]).join(', ') : 'Yo‘q (6 kun ochiq)'}`);

    const blockedGroups = Array.from(idx.groupBlockedMap.entries());
    lines.push(`- Yopilgan guruhlar: **${blockedGroups.length}** ta`);
    for (const [gid, set] of blockedGroups.slice(0, 10)) {
      lines.push(`  - ${idx.groupMap.get(gid)?.name || 'Guruh'}: ${formatBlockedDaysSummary(set, idx.pairCount)}`);
    }

    const blockedTeachers = Array.from(idx.teacherBlockedMap.entries());
    lines.push(`- Yopilgan o'qituvchilar: **${blockedTeachers.length}** ta`);
    for (const [tid, set] of blockedTeachers.slice(0, 10)) {
      lines.push(`  - ${idx.teacherMap.get(tid)?.name || "O'qituvchi"}: ${formatBlockedDaysSummary(set, idx.pairCount)}`);
    }

    const blockedSubjects = Array.from(idx.subjectBlockedMap.entries());
    lines.push(`- Yopilgan fanlar: **${blockedSubjects.length}** ta`);
    for (const [sid, set] of blockedSubjects.slice(0, 10)) {
      lines.push(`  - ${idx.subjectMap.get(sid)?.name || 'Fan'}: ${formatBlockedDaysSummary(set, idx.pairCount)}`);
    }

    return {
      matchedSpecific: true,
      reply: {
        source: 'local-exact',
        text: lines.join('\n'),
        actions: [{ label: 'Bloklash matritsasini ochish', to: '/timetable/generate' }],
      },
    };
  }

  // ── 9. Busiest teachers / Workload ranking ──
  if (q.includes('eng band') || q.includes("eng ko'p") || q.includes('reyting') || q.includes('top') || q.includes('yuklama')) {
    const tLoad = new Map<string, number>();
    for (const l of ctx.lessons) {
      for (const tid of l.teacherIds) {
        tLoad.set(tid, (tLoad.get(tid) || 0) + l.weeklyHours);
      }
    }
    const ranked = Array.from(tLoad.entries())
      .map(([id, hours]) => ({ name: idx.teacherMap.get(id)?.name || "O'qituvchi", hours }))
      .sort((a, b) => b.hours - a.hours)
      .slice(0, 10);

    if (ranked.length === 0) {
      return {
        matchedSpecific: true,
        reply: { source: 'local-exact', text: "Hozircha o'qituvchilarga dars yuklamasi biriktirilmagan." },
      };
    }
    return {
      matchedSpecific: true,
      reply: {
        source: 'local-exact',
        text: `**Eng ko'p darsga ega o'qituvchilar (Top ${ranked.length}):**\n${ranked.map((r, i) => `${i + 1}. **${r.name}** — ${r.hours} para`).join('\n')}`,
        actions: [{ label: 'Hisobotlar', to: '/reports' }],
      },
    };
  }

  // ── 10. Pair times / bell schedule ──
  if (q.includes('vaqt') || q.includes('qo\'ng\'iroq') || q.includes('boshlanadi') || q.includes('tanaffus') || q.includes('necha daqiqa')) {
    const lines = [`**Dars vaqtlari (${idx.slotConfigs.length} para):**`];
    idx.slotConfigs.forEach((s, i) => {
      lines.push(`- **${i + 1}-para:** ${s.start} – ${s.end}`);
    });
    return {
      matchedSpecific: true,
      reply: {
        source: 'local-exact',
        text: lines.join('\n'),
        actions: [{ label: 'Vaqtlarni sozlash', to: '/settings' }],
      },
    };
  }

  // ── 11. Specific Day overview ──
  if (dayFilter !== null) {
    if (dayFilter === -1) {
      return {
        matchedSpecific: true,
        reply: { source: 'local-exact', text: 'Yakshanba — dam olish kuni, darslar qo‘yilmagan.' },
      };
    }
    if (idx.closedDaySet.has(dayFilter)) {
      return {
        matchedSpecific: true,
        reply: {
          source: 'local-exact',
          text: `**${DAY_LABELS[dayFilter]}** umumiy yopiq kun sifatida belgilangan.`,
          actions: [{ label: 'Ish kunlarini sozlash', to: '/settings' }],
        },
      };
    }
    const dEntries = ctx.timetable.filter((e) => e.day === dayFilter && (paraFilter === null || e.slot === paraFilter));
    if (dEntries.length === 0) {
      return {
        matchedSpecific: true,
        reply: {
          source: 'local-exact',
          text: `**${DAY_LABELS[dayFilter]}**${paraFilter !== null ? ` (${paraFilter + 1}-para)` : ''} uchun jadvalda dars topilmadi.`,
          actions: [{ label: "Kunlik ko'rinish", to: '/timetable/daily' }],
        },
      };
    }
    const byGroup = new Map<string, number>();
    for (const e of dEntries) {
      const gid = idx.lessonMap.get(e.lessonId)?.groupId;
      if (gid) byGroup.set(gid, (byGroup.get(gid) || 0) + 1);
    }
    const lines = [`**${DAY_LABELS[dayFilter]}**${paraFilter !== null ? ` · ${paraFilter + 1}-para` : ''} — jami **${dEntries.length}** ta dars (**${byGroup.size}** guruh):`];
    const items = Array.from(byGroup.entries()).sort((a, b) => (idx.groupMap.get(a[0])?.name || '').localeCompare(idx.groupMap.get(b[0])?.name || ''));
    for (const [gid, count] of items.slice(0, 16)) {
      lines.push(`- **${idx.groupMap.get(gid)?.name || 'Guruh'}**: ${count} para`);
    }
    lines.push(`\nAniq bir guruhni ko'rish uchun masalan *"${ctx.groups[0]?.name || '6-26'} ${DAY_LABELS[dayFilter].toLowerCase()}"* deb yozing.`);
    return {
      matchedSpecific: true,
      reply: { source: 'local-exact', text: lines.join('\n'), actions: [{ label: "Kunlik ko'rinish", to: '/timetable/daily' }] },
    };
  }

  // ── 12. Statistics / Overall Status ──
  if (q.includes('statistika') || q.includes('holat') || q.includes('qancha') || q.includes('nechta') || q.includes('umumiy')) {
    const analysis = ctx.timetable.length > 0 ? getConflictAnalysis(ctx, idx) : null;
    const missingTotal = idx.unplacedLessons.reduce((s, u) => s + u.missing, 0);
    const lines = [
      `**Tizim holati (${ctx.institutionName || 'Muassasa'} · ${ctx.academicYear || ''}):**`,
      `- O'qituvchilar: **${ctx.teachers.length}** ta`,
      `- Guruhlar: **${ctx.groups.length}** ta`,
      `- Fanlar / Modullar: **${ctx.subjects.length}** ta`,
      `- Xonalar: **${ctx.rooms.length}** ta`,
      `- Biriktirilgan darslar: **${ctx.lessons.length}** ta (**${idx.totalRequiredParas}** para)`,
      `- Joylashtirilgan jadval: **${ctx.timetable.length}** para (qolgan: **${missingTotal}** para)`,
      `- Saqlangan arxiv jadvallar: **${ctx.savedTimetablesCount}** ta`,
      `- Ochiq kunlar: **${idx.openDays.length}/6** · Kuniga **${idx.pairCount}** para`,
    ];
    if (analysis) {
      lines.push(`- Sifat: **${analysis.qualityScore.toFixed(1)}%** · Jiddiy konflikt: **${analysis.criticalConflicts.length}** · Ogohlantirish: **${analysis.softConflicts.length}**`);
    }
    return {
      matchedSpecific: true,
      reply: {
        source: 'local-exact',
        text: lines.join('\n'),
        actions: analysis && analysis.criticalConflicts.length > 0
          ? [{ label: 'Konfliktlarni ko‘rish', to: '/conflicts' }, { label: 'Haftalik jadval', to: '/timetable/weekly' }]
          : [{ label: 'AI Jadval yaratish', to: '/timetable/generate' }, { label: 'Haftalik jadval', to: '/timetable/weekly' }],
      },
    };
  }

  // ── 13. Directory lists ──
  if (q.includes("o'qituvchi")) {
    return {
      matchedSpecific: true,
      reply: {
        source: 'local-exact',
        text: ctx.teachers.length === 0
          ? "Hozircha o'qituvchilar kiritilmagan."
          : `**O'qituvchilar (${ctx.teachers.length} ta):**\n${ctx.teachers.map((t, i) => `${i + 1}. ${t.name}`).join('\n')}`,
        actions: [{ label: "O'qituvchilar bo'limi", to: '/teachers' }],
      },
    };
  }
  if (q.includes('guruh') || q.includes('sinf')) {
    return {
      matchedSpecific: true,
      reply: {
        source: 'local-exact',
        text: ctx.groups.length === 0
          ? "Hozircha guruhlar kiritilmagan."
          : `**Guruhlar (${ctx.groups.length} ta):**\n${ctx.groups.map((g, i) => `${i + 1}. ${g.name} (${g.studentCount} o'quvchi)`).join('\n')}`,
        actions: [{ label: 'Guruhlar bo‘limi', to: '/groups' }],
      },
    };
  }
  if (q.includes('fan') || q.includes('modul')) {
    return {
      matchedSpecific: true,
      reply: {
        source: 'local-exact',
        text: ctx.subjects.length === 0
          ? "Hozircha fanlar kiritilmagan."
          : `**Fanlar / Modullar (${ctx.subjects.length} ta):**\n${ctx.subjects.slice(0, 40).map((s, i) => `${i + 1}. ${s.name}`).join('\n')}${ctx.subjects.length > 40 ? `\n...va yana ${ctx.subjects.length - 40} ta` : ''}`,
        actions: [{ label: 'Modullar / Fanlar', to: '/subjects' }],
      },
    };
  }
  if (q.includes('xona')) {
    return {
      matchedSpecific: true,
      reply: {
        source: 'local-exact',
        text: ctx.rooms.length === 0
          ? "Hozircha xonalar kiritilmagan."
          : `**Xonalar (${ctx.rooms.length} ta):**\n${ctx.rooms.map((r, i) => `${i + 1}. ${r.name} (sig'imi: ${r.capacity})`).join('\n')}`,
        actions: [{ label: 'Xonalar bo‘limi', to: '/rooms' }],
      },
    };
  }

  // ── 14. App guide / Help ──
  if (q.includes('qanday') || q.includes('yordam') || q.includes("qo'llanma") || q.includes('import') || q.includes('backup') || q.includes('arxiv') || q.includes('dizayn')) {
    return {
      matchedSpecific: true,
      reply: {
        source: 'local-exact',
        text: [
          '**Aqlli Jadval bilan ishlash qo‘llanmasi:**',
          '1. **Import:** Excel (.xlsx) yoki aSc XML faylni yuklang — vaqt/fayl bo‘yicha qaytarib o‘chirish ham mavjud.',
          '2. **Guruhlar / Darslar:** Bir o‘qituvchini bir nechta guruhga birdaniga biriktirishingiz va kerakli guruh/o‘qituvchi/fan kunlarini yopishingiz mumkin.',
          '3. **Avtomatik (AI):** Avval har kunga **3 paradan** joylashtiriladi, sig‘masa **4-paraga** o‘tadi va **swap-repair** bloklangan o‘qituvchilarni avtomatik joylaydi. Oldingi jadvalni saqlab qolish tugmasi bilan arxivga yoziladi.',
          '4. **Muharrir & Audit:** Qo‘lda o‘zgartirish va konfliktlarni tekshirish.',
          '5. **Sozlamalar:** 3 ta shaffof dizayn (**Shaffof yorug‘**, **Shaffof qorong‘i**, **Billur oyna**) va dars vaqtlari.',
        ].join('\n'),
        actions: [
          { label: 'AI Jadval yaratish', to: '/timetable/generate' },
          { label: 'Sozlamalar', to: '/settings' },
        ],
      },
    };
  }

  // Fallback guide (unmatched open-ended question — eligible for Gemini online if key is set)
  return {
    matchedSpecific: false,
    reply: {
      source: 'local-exact',
      text: [
        "Bu savol bo'yicha aniq mos ma'lumot topilmadi. Quyidagi ko'rinishda so'rashingiz mumkin:",
        '- *"6-26 jadvali"* yoki *"6-26 dushanba"* — aniq guruh jadvali',
        '- *"Ro‘ziqulov bo‘sh vaqtlari"* — o‘qituvchi bandligi va bo‘sh paralari',
        '- *"xato va konfliktlarni tekshir"* — jonli audit natijalari',
        '- *"joylashtirilmagan darslar"* — qolib ketgan paralar ro‘yxati',
        '- *"yopiq kun va paralar"* — barcha cheklovlar',
        '- *"eng band o‘qituvchilar"* — yuklama reytingi',
        '- *"dushanba 2-para bo‘sh xonalar"* — bo‘sh xonalar',
      ].join('\n'),
    },
  };
}

function buildCompactContextForGemini(ctx: AssistantDataContext): string {
  const idx = buildIndexes(ctx);
  const analysis = ctx.timetable.length > 0 ? getConflictAnalysis(ctx, idx) : null;
  const payload = {
    institution: ctx.institutionName,
    year: ctx.academicYear,
    counts: {
      teachers: ctx.teachers.length,
      groups: ctx.groups.length,
      subjects: ctx.subjects.length,
      rooms: ctx.rooms.length,
      lessons: ctx.lessons.length,
      totalRequiredParas: idx.totalRequiredParas,
      placedParas: ctx.timetable.length,
      unplacedParas: idx.unplacedLessons.reduce((s, u) => s + u.missing, 0),
    },
    pairSlots: idx.slotConfigs,
    closedDays: ctx.closedDays.map((d) => DAY_LABELS[d]),
    blockedCounts: {
      teachers: idx.teacherBlockedMap.size,
      groups: idx.groupBlockedMap.size,
      subjects: idx.subjectBlockedMap.size,
    },
    quality: analysis ? {
      score: Number(analysis.qualityScore.toFixed(1)),
      hardConflicts: analysis.criticalConflicts.slice(0, 15).map((c) => c.description),
      softCount: analysis.softConflicts.length,
      recommendations: analysis.recommendations.slice(0, 5),
    } : null,
    unplacedSample: idx.unplacedLessons.slice(0, 20).map((u) => ({
      group: idx.groupMap.get(u.lesson.groupId)?.name,
      subject: idx.subjectMap.get(u.lesson.subjectId)?.name,
      teachers: u.lesson.teacherIds.map((id) => idx.teacherMap.get(id)?.name).filter(Boolean),
      missing: u.missing,
    })),
    groups: ctx.groups.slice(0, 40).map((g) => g.name),
    teachers: ctx.teachers.slice(0, 60).map((t) => t.name),
  };
  return JSON.stringify(payload);
}

export async function askGeminiWithContext(opts: {
  apiKey: string;
  query: string;
  history: { role: 'user' | 'assistant'; content: string }[];
  ctx: AssistantDataContext;
}): Promise<AssistantReply> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15000);
  try {
    const systemText = [
      "Sen 'Aqlli Jadval' (texnikum dars jadvali boshqaruv tizimi) uchun professional o'zbekcha AI assistentsan.",
      "QAT'IY QOIDALAR:",
      "1. Faqat berilgan JSON ma'lumotlariga tayan. Hech qanday raqam, ism, guruh yoki darsni to'qib chiqarma!",
      "2. Agar aniq ma'lumot JSONda bo'lmasa, ochiq ayt: \"Bu ma'lumot hozirgi jadvalda yo'q\" va qayerdan tekshirishni ko'rsat.",
      "3. Javobni o'zbek tilida (lotin), lo'nda, tushunarli ro'yxatlar bilan yoz.",
    ].join('\n');

    const contents = [
      ...opts.history.slice(-6).map((m) => ({
        role: m.role === 'assistant' ? 'model' : 'user',
        parts: [{ text: m.content.slice(0, 1200) }],
      })),
      {
        role: 'user',
        parts: [{ text: `JONLI MA'LUMOTLAR (JSON):\n${buildCompactContextForGemini(opts.ctx)}\n\nSAVOL: ${opts.query}` }],
      },
    ];

    const res = await fetch(
      'https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent',
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': opts.apiKey.trim(),
        },
        body: JSON.stringify({
          system_instruction: { parts: [{ text: systemText }] },
          contents,
          generationConfig: { temperature: 0.2, maxOutputTokens: 1024 },
        }),
        signal: controller.signal,
      }
    );

    if (!res.ok) {
      throw new Error(`HTTP ${res.status}`);
    }
    const json = await res.json();
    const text = json?.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!text || typeof text !== 'string') {
      throw new Error("Bo'sh javob");
    }
    return { text: text.trim(), source: 'gemini' };
  } finally {
    clearTimeout(timer);
  }
}
