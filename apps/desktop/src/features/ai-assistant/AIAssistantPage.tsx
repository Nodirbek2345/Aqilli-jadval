import { useMemo, useRef, useState, useEffect, Fragment } from 'react';
import { useNavigate } from 'react-router-dom';
import { invoke } from '@tauri-apps/api/core';
import { useShallow } from 'zustand/react/shallow';
import {
  Sparkles,
  Send,
  Loader2,
  Trash2,
  ShieldCheck,
  Copy,
  Check,
  KeyRound,
  X,
  ArrowRight,
  Cpu,
  Globe,
} from 'lucide-react';
import { useDataStore } from '../../stores/useDataStore';
import { buildScheduleSnapshot } from '../../lib/scheduleSnapshot';
import type { AiAuditResult } from '../../types/audit';
import {
  answerLocally,
  askGeminiWithContext,
  type AssistantAction,
  type AssistantDataContext,
  type AssistantReply,
} from './assistantEngine';

const QUICK_PROMPTS = [
  'Umumiy holat',
  'Xato va konfliktlarni tekshir',
  'Joylashtirilmagan darslar',
  'Yopiq kun va paralar',
  "Eng band o'qituvchilar",
  'Para vaqtlari',
  'Bugungi jadval',
];

function renderInlineMarkdown(text: string) {
  const parts = text.split(/(\*\*[^*]+\*\*|\*[^*]+\*)/g);
  return parts.map((part, i) => {
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      return (
        <strong key={i} className="font-bold">
          {part.slice(2, -2)}
        </strong>
      );
    }
    if (part.startsWith('*') && part.endsWith('*') && part.length > 2) {
      return (
        <em key={i} className="italic opacity-90">
          {part.slice(1, -1)}
        </em>
      );
    }
    return <Fragment key={i}>{part}</Fragment>;
  });
}

function FormattedMessage({ content }: { content: string }) {
  const lines = content.split('\n');
  return (
    <div className="space-y-1 text-[13.5px] leading-relaxed">
      {lines.map((line, idx) => {
        const trimmed = line.trim();
        if (!trimmed) return <div key={idx} className="h-1.5" />;
        if (trimmed.startsWith('- ') || trimmed.startsWith('• ')) {
          const indent = line.startsWith('  - ');
          return (
            <div key={idx} className={`flex items-start gap-2 ${indent ? 'pl-4' : 'pl-1'}`}>
              <span className="mt-2 w-1.5 h-1.5 rounded-full bg-current opacity-60 shrink-0" />
              <span>{renderInlineMarkdown(trimmed.slice(2))}</span>
            </div>
          );
        }
        return <div key={idx}>{renderInlineMarkdown(trimmed)}</div>;
      })}
    </div>
  );
}

export function AIAssistantPage() {
  const navigate = useNavigate();
  const data = useDataStore(
    useShallow((s) => ({
      chatMessages: s.chatMessages,
      addChatMessage: s.addChatMessage,
      clearChat: s.clearChat,
      geminiApiKey: s.geminiApiKey,
      setGeminiApiKey: s.setGeminiApiKey,
      institutionName: s.institutionName,
      academicYear: s.academicYear,
      teachers: s.teachers,
      groups: s.groups,
      subjects: s.subjects,
      rooms: s.rooms,
      lessons: s.lessons,
      timetable: s.timetable,
      constraints: s.constraints,
      pairSlots: s.pairSlots,
      shiftPairSlots: s.shiftPairSlots,
      groupPairSlots: s.groupPairSlots,
      closedDays: s.closedDays,
      preferEarlyDays: s.preferEarlyDays,
      blockedTeacherDays: s.blockedTeacherDays,
      blockedTeacherPairs: s.blockedTeacherPairs,
      blockedTeacherShiftDays: s.blockedTeacherShiftDays,
      blockedTeacherShiftPairs: s.blockedTeacherShiftPairs,
      blockedSubjectDays: s.blockedSubjectDays,
      blockedSubjectPairs: s.blockedSubjectPairs,
      blockedSubjectShiftDays: s.blockedSubjectShiftDays,
      blockedSubjectShiftPairs: s.blockedSubjectShiftPairs,
      blockedGroupDays: s.blockedGroupDays,
      blockedGroupPairs: s.blockedGroupPairs,
      savedTimetablesCount: s.savedTimetables.length,
    }))
  );

  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [auditRunning, setAuditRunning] = useState(false);
  const [showKeyPanel, setShowKeyPanel] = useState(false);
  const [useOnlineGemini, setUseOnlineGemini] = useState(true);
  const [keyDraft, setKeyDraft] = useState(data.geminiApiKey || '');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [metaByIndex, setMetaByIndex] = useState<
    Record<number, { source: AssistantReply['source']; actions?: AssistantAction[] }>
  >({});

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const hasGeminiKey = Boolean(data.geminiApiKey?.trim());

  useEffect(() => {
    setKeyDraft(data.geminiApiKey || '');
  }, [data.geminiApiKey]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'auto' });
  }, [data.chatMessages.length, loading]);

  const assistantCtx: AssistantDataContext = useMemo(
    () => ({
      institutionName: data.institutionName,
      academicYear: data.academicYear,
      teachers: data.teachers,
      groups: data.groups,
      subjects: data.subjects,
      rooms: data.rooms,
      lessons: data.lessons,
      timetable: data.timetable,
      constraints: data.constraints,
      pairSlots: data.pairSlots,
      closedDays: data.closedDays,
      preferEarlyDays: data.preferEarlyDays,
      blockedTeacherDays: data.blockedTeacherDays,
      blockedTeacherPairs: data.blockedTeacherPairs,
      blockedSubjectDays: data.blockedSubjectDays,
      blockedSubjectPairs: data.blockedSubjectPairs,
      blockedGroupDays: data.blockedGroupDays,
      blockedGroupPairs: data.blockedGroupPairs,
      savedTimetablesCount: data.savedTimetablesCount,
    }),
    [data]
  );

  const stats = useMemo(() => {
    const requiredParas = data.lessons.reduce((sum, l) => sum + Math.max(0, l.weeklyHours), 0);
    const placedParas = data.timetable.length;
    const unplaced = Math.max(0, requiredParas - placedParas);
    return { requiredParas, placedParas, unplaced };
  }, [data.lessons, data.timetable]);

  const appendAssistantReply = (reply: AssistantReply) => {
    const nextIdx = useDataStore.getState().chatMessages.length;
    data.addChatMessage({ role: 'assistant', content: reply.text });
    setMetaByIndex((prev) => ({
      ...prev,
      [nextIdx]: { source: reply.source, actions: reply.actions },
    }));
  };

  const sendMessage = async (overrideText?: string) => {
    const text = (overrideText ?? input).trim();
    if (!text || loading) return;
    if (overrideText === undefined) {
      setInput('');
      if (textareaRef.current) textareaRef.current.style.height = 'auto';
    }

    const historySnapshot = data.chatMessages.map((m) => ({
      role: m.role,
      content: m.content,
    }));
    data.addChatMessage({ role: 'user', content: text });

    // 1. Always evaluate exact live-data engine first (0ms latency, 100% deterministic accuracy!)
    const local = answerLocally(text, assistantCtx);
    if (local.matchedSpecific || !hasGeminiKey || !useOnlineGemini) {
      appendAssistantReply(local.reply);
      return;
    }

    // 2. For open-ended questions when Gemini API key is configured, query Gemini 2.5 Flash
    setLoading(true);
    try {
      const online = await askGeminiWithContext({
        apiKey: data.geminiApiKey,
        query: text,
        history: historySnapshot,
        ctx: assistantCtx,
      });
      appendAssistantReply(online);
    } catch (err) {
      const reason = err instanceof Error ? err.message : 'ulanish xatosi';
      appendAssistantReply({
        ...local.reply,
        text: `*(Onlayn Gemini javob bermadi: ${reason}. Aniq oflayn javob:)*\n\n${local.reply.text}`,
      });
    } finally {
      setLoading(false);
    }
  };

  const runStrictRustAudit = async () => {
    if (auditRunning || data.timetable.length === 0) return;
    setAuditRunning(true);
    data.addChatMessage({ role: 'user', content: 'Jadvalni chuqur AI Audit bilan tekshir' });
    try {
      const snapshot = buildScheduleSnapshot(data);
      const res = await invoke<AiAuditResult>('run_ai_audit', {
        timetableId: null,
        apiKey: data.geminiApiKey || null,
        snapshot,
      });
      const lines = [
        `**Chuqur Audit (Rust) — Sifat: ${res.quality.toFixed(1)}%**`,
        `- Jiddiy xatolar: **${res.hardConflicts}** ta`,
        `- Kichik ogohlantirishlar: **${res.softViolations}** ta`,
      ];
      if (res.summary) lines.push(`\n${res.summary}`);
      if (res.keyIssues.length > 0) {
        lines.push(`\n**Topilgan asosiy muammolar:**`);
        for (const item of res.keyIssues.slice(0, 12)) lines.push(`- ${item}`);
        if (res.keyIssues.length > 12) lines.push(`- ...va yana ${res.keyIssues.length - 12} ta`);
      }
      if (res.recommendations && res.recommendations.length > 0) {
        lines.push(`\n**Tavsiyalar:**`);
        for (const rec of res.recommendations.slice(0, 5)) lines.push(`- ${rec}`);
      }
      if (res.positiveAspects.length > 0) {
        lines.push(`\n**Yaxshi tomonlari:**`);
        for (const ok of res.positiveAspects) lines.push(`- ${ok}`);
      }
      appendAssistantReply({
        source: 'audit-rust',
        text: lines.join('\n'),
        actions: [
          { label: 'Tekshiruv (Audit)', to: '/conflicts' },
          { label: 'Muharrirda tuzatish', to: '/timetable/editor' },
        ],
      });
    } catch (err) {
      appendAssistantReply({
        source: 'audit-rust',
        text: `Audit bajarishda xatolik: ${err instanceof Error ? err.message : String(err)}`,
      });
    } finally {
      setAuditRunning(false);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      void sendMessage();
    }
  };

  const handleCopy = (id: string, text: string) => {
    void navigator.clipboard?.writeText(text).then(() => {
      setCopiedId(id);
      setTimeout(() => setCopiedId((cur) => (cur === id ? null : cur)), 1500);
    });
  };

  const handleSaveKey = () => {
    data.setGeminiApiKey(keyDraft.trim());
    setShowKeyPanel(false);
  };

  return (
    <div className="h-full flex flex-col gap-3 max-w-5xl mx-auto w-full min-h-0">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="p-2 rounded-xl bg-indigo-500/15 dark:bg-indigo-400/20 text-indigo-700 dark:text-indigo-200 border border-indigo-400/30">
            <Sparkles className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="text-xl sm:text-2xl font-bold leading-tight">AI Assistent</h2>
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-500/15 text-emerald-700 dark:text-emerald-200 border border-emerald-400/30">
                {hasGeminiKey && useOnlineGemini ? (
                  <>
                    <Globe className="w-3 h-3" /> Aniq tahlil + Gemini
                  </>
                ) : (
                  <>
                    <Cpu className="w-3 h-3" /> 100% Aniq oflayn tahlil
                  </>
                )}
              </span>
            </div>
            <p className="text-xs text-muted-foreground mt-0.5">
              Jonli jadval, guruh, o&apos;qituvchi, yopiq kunlar va konfliktlarga tayanib tezkor va aniq javob beradi
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            onClick={() => void runStrictRustAudit()}
            disabled={auditRunning || data.timetable.length === 0}
            className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white disabled:opacity-50 transition-colors"
            title="Rust dvigatelida qo'shma o'qituvchilar kesimida chuqur audit"
          >
            {auditRunning ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <ShieldCheck className="w-3.5 h-3.5" />}
            Chuqur Audit
          </button>

          <button
            type="button"
            onClick={() => setShowKeyPanel((v) => !v)}
            className={`flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border transition-colors ${
              hasGeminiKey
                ? 'border-emerald-400/50 bg-emerald-500/10 text-emerald-700 dark:text-emerald-200'
                : 'border-border bg-card text-foreground hover:bg-muted/60'
            }`}
          >
            <KeyRound className="w-3.5 h-3.5" />
            {hasGeminiKey ? 'Gemini ulandi' : 'Gemini kaliti'}
          </button>

          {data.chatMessages.length > 0 && (
            <button
              type="button"
              onClick={() => {
                data.clearChat();
                setMetaByIndex({});
              }}
              className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-muted-foreground hover:text-red-600 hover:bg-red-500/10 rounded-lg transition-colors"
            >
              <Trash2 className="w-3.5 h-3.5" /> Tozalash
            </button>
          )}
        </div>
      </div>

      {/* Optional Gemini API key panel */}
      {showKeyPanel && (
        <div className="bg-card border rounded-xl p-4 flex flex-col gap-3">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold">Ixtiyoriy Onlayn AI (Gemini 2.5 Flash)</h3>
              <p className="text-xs text-muted-foreground mt-0.5">
                Kalit kiritmasangiz ham assistent barcha guruh, o&apos;qituvchi, jadval, konflikt va yopiq kunlarni 100% aniq oflayn tahlil qiladi.
                Kalit kiritilsa, erkin savollarga Gemini ham qo&apos;shiladi (kalit zaxira fayllariga yozilmaydi).
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowKeyPanel(false)}
              className="p-1 rounded-lg hover:bg-muted text-muted-foreground"
              aria-label="Yopish"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="password"
              value={keyDraft}
              onChange={(e) => setKeyDraft(e.target.value)}
              placeholder="AIza... (Gemini API kaliti)"
              className="flex-1 min-w-[220px] px-3 py-2 rounded-lg border text-xs"
            />
            <label className="flex items-center gap-1.5 text-xs font-medium cursor-pointer select-none px-2">
              <input
                type="checkbox"
                checked={useOnlineGemini}
                onChange={(e) => setUseOnlineGemini(e.target.checked)}
                className="rounded"
              />
              Erkin savolda yoqish
            </label>
            <button
              type="button"
              onClick={handleSaveKey}
              className="px-4 py-2 rounded-lg bg-brand-600 hover:bg-brand-700 text-white text-xs font-semibold"
            >
              Saqlash
            </button>
            {hasGeminiKey && (
              <button
                type="button"
                onClick={() => {
                  setKeyDraft('');
                  data.setGeminiApiKey('');
                }}
                className="px-3 py-2 rounded-lg border border-red-400/50 text-red-600 dark:text-red-300 text-xs font-semibold hover:bg-red-500/10"
              >
                O&apos;chirish
              </button>
            )}
          </div>
        </div>
      )}

      {/* Live Mini KPI Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
        <button
          type="button"
          onClick={() => void sendMessage("o'qituvchilar ro'yxati")}
          className="bg-card border rounded-xl px-3.5 py-2 text-left hover:border-brand-400/60 transition-colors"
        >
          <div className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">O&apos;qituvchilar</div>
          <div className="text-lg font-bold tabular-nums leading-snug">{data.teachers.length}</div>
        </button>
        <button
          type="button"
          onClick={() => void sendMessage("guruhlar ro'yxati")}
          className="bg-card border rounded-xl px-3.5 py-2 text-left hover:border-brand-400/60 transition-colors"
        >
          <div className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">Guruhlar</div>
          <div className="text-lg font-bold tabular-nums leading-snug">{data.groups.length}</div>
        </button>
        <button
          type="button"
          onClick={() => void sendMessage('Umumiy holat')}
          className="bg-card border rounded-xl px-3.5 py-2 text-left hover:border-brand-400/60 transition-colors"
        >
          <div className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">Joylashtirilgan</div>
          <div className="text-lg font-bold tabular-nums leading-snug">
            {stats.placedParas}
            <span className="text-xs font-medium text-muted-foreground">/{stats.requiredParas}</span>
          </div>
        </button>
        <button
          type="button"
          onClick={() => void sendMessage(stats.unplaced > 0 ? 'Joylashtirilmagan darslar' : 'Xato va konfliktlarni tekshir')}
          className="bg-card border rounded-xl px-3.5 py-2 text-left hover:border-amber-400/60 transition-colors"
        >
          <div className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">Qolgan para</div>
          <div
            className={`text-lg font-bold tabular-nums leading-snug ${
              stats.unplaced > 0 ? 'text-amber-600 dark:text-amber-300' : 'text-emerald-600 dark:text-emerald-300'
            }`}
          >
            {stats.unplaced}
          </div>
        </button>
      </div>

      {/* Chat Panel */}
      <div className="flex-1 bg-card border rounded-2xl flex flex-col overflow-hidden min-h-0">
        <div className="flex-1 p-4 sm:p-5 overflow-y-auto flex flex-col gap-3">
          {/* Welcome message */}
          <div className="bg-white/45 dark:bg-white/10 border border-border/50 p-4 rounded-2xl rounded-tl-sm max-w-[90%] self-start">
            <FormattedMessage
              content={[
                "**Salom! Men Aqlli Jadval pro-assistentiman.**",
                "Real ma'lumotlaringiz asosida hech narsani to'qib chiqarmasdan aniq javob beraman. Masalan, so'rang:",
                "- *\"6-26 jadvali\"* yoki *\"6-26 dushanba\"* — aniq guruh jadvali",
                "- *\"Ro'ziqulov bo'sh vaqtlari\"* — o'qituvchi bandligi va yopiq paralari",
                "- *\"Xato va konfliktlarni tekshir\"* — sifat va to'qnashuvlar tahlili",
                "- *\"Joylashtirilmagan darslar\"* — qolib ketgan paralar ro'yxati",
              ].join('\n')}
            />
          </div>

          {data.chatMessages.map((msg, i) => {
            const meta = metaByIndex[i];
            const isUser = msg.role === 'user';
            return (
              <div
                key={msg.id}
                className={`max-w-[90%] sm:max-w-[82%] flex flex-col gap-1 ${isUser ? 'self-end items-end' : 'self-start items-start'}`}
              >
                <div
                  className={`p-3.5 sm:p-4 rounded-2xl ${
                    isUser
                      ? 'bg-brand-600 text-white rounded-br-sm shadow-sm'
                      : 'bg-white/50 dark:bg-white/10 border border-border/50 text-foreground rounded-tl-sm'
                  }`}
                >
                  <FormattedMessage content={msg.content} />

                  {!isUser && meta?.actions && meta.actions.length > 0 && (
                    <div className="flex flex-wrap gap-2 mt-3 pt-2.5 border-t border-border/40">
                      {meta.actions.map((act) => (
                        <button
                          key={act.to + act.label}
                          type="button"
                          onClick={() => navigate(act.to)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-brand-600/15 hover:bg-brand-600/25 text-brand-700 dark:text-blue-200 border border-brand-400/35 transition-colors"
                        >
                          {act.label} <ArrowRight className="w-3 h-3" />
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                <div className="flex items-center gap-2 px-1 text-[10px] text-muted-foreground">
                  {!isUser && meta?.source && (
                    <span className="font-semibold opacity-80">
                      {meta.source === 'gemini'
                        ? 'Gemini AI'
                        : meta.source === 'audit-rust'
                          ? 'Rust Audit'
                          : 'Aniq ma’lumot'}
                    </span>
                  )}
                  <span>
                    {new Date(msg.timestamp).toLocaleTimeString('uz-UZ', {
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </span>
                  {!isUser && (
                    <button
                      type="button"
                      onClick={() => handleCopy(msg.id, msg.content)}
                      className="inline-flex items-center gap-0.5 hover:text-foreground transition-colors"
                      title="Nusxa olish"
                    >
                      {copiedId === msg.id ? <Check className="w-3 h-3 text-emerald-500" /> : <Copy className="w-3 h-3" />}
                      {copiedId === msg.id ? 'Nusxalandi' : 'Nusxa'}
                    </button>
                  )}
                </div>
              </div>
            );
          })}

          {loading && (
            <div className="self-start bg-white/50 dark:bg-white/10 border border-border/50 px-4 py-3 rounded-2xl rounded-tl-sm flex items-center gap-2 text-xs text-muted-foreground">
              <Loader2 className="w-4 h-4 animate-spin" /> Gemini AI javob tayyorlamoqda...
            </div>
          )}
          <div ref={messagesEndRef} />
        </div>

        {/* Quick prompts strip */}
        <div className="px-3 py-2 border-t border-border/50 flex items-center gap-1.5 overflow-x-auto no-select">
          {QUICK_PROMPTS.map((prompt) => (
            <button
              key={prompt}
              type="button"
              disabled={loading}
              onClick={() => void sendMessage(prompt)}
              className="px-2.5 py-1 rounded-full text-[11px] font-semibold whitespace-nowrap bg-white/40 dark:bg-white/10 hover:bg-brand-600/15 hover:text-brand-700 dark:hover:text-blue-200 border border-border/50 transition-colors disabled:opacity-50"
            >
              {prompt}
            </button>
          ))}
        </div>

        {/* Composer */}
        <div className="p-3 border-t border-border/50">
          <div className="relative flex items-end gap-2">
            <textarea
              ref={textareaRef}
              rows={1}
              value={input}
              onChange={(e) => {
                setInput(e.target.value);
                e.target.style.height = 'auto';
                e.target.style.height = `${Math.min(120, e.target.scrollHeight)}px`;
              }}
              onKeyDown={handleKeyDown}
              placeholder="Savol yozing... (masalan: 6-26 dushanba, o'qituvchi ismi, konflikt, yopiq kunlar)"
              className="flex-1 pl-3.5 pr-3 py-2.5 rounded-xl border text-sm resize-none focus:outline-none focus:ring-2 focus:ring-brand-500 max-h-[120px]"
              disabled={loading}
            />
            <button
              type="button"
              onClick={() => void sendMessage()}
              disabled={loading || !input.trim()}
              aria-label="Yuborish"
              className="p-2.5 rounded-xl bg-brand-600 hover:bg-brand-700 text-white disabled:opacity-50 transition-colors shrink-0"
            >
              <Send className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
