import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { invoke } from '@tauri-apps/api/core';
import { useNavigate } from 'react-router-dom';
import { useShallow } from 'zustand/react/shallow';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  ChevronRight,
  Lightbulb,
  RefreshCw,
  ShieldAlert,
  Sparkles,
  X,
} from 'lucide-react';
import { AiAuditResult } from '../types/audit';
import { useDataStore } from '../stores/useDataStore';
import { buildScheduleSnapshot } from '../lib/scheduleSnapshot';

interface AiAuditPanelProps {
  timetableId: string;
}

type DrawerTab = 'all' | 'issues' | 'tips' | 'good';

export const AiAuditPanel: React.FC<AiAuditPanelProps> = ({ timetableId }) => {
  const navigate = useNavigate();
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<AiAuditResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [tab, setTab] = useState<DrawerTab>('all');

  const storeData = useDataStore(
    useShallow((s) => ({
      geminiApiKey: s.geminiApiKey,
      timetable: s.timetable,
      lessons: s.lessons,
      teachers: s.teachers,
      groups: s.groups,
      rooms: s.rooms,
      subjects: s.subjects,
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
    }))
  );

  // Close drawer with Escape so keyboard users can get straight back to the timetable
  useEffect(() => {
    if (!drawerOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setDrawerOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [drawerOpen]);

  const runAudit = async () => {
    setLoading(true);
    setError(null);
    try {
      const snapshot = buildScheduleSnapshot(storeData);
      const res = await invoke<AiAuditResult>('run_ai_audit', {
        timetableId: timetableId || null,
        apiKey: storeData.geminiApiKey || null,
        snapshot,
      });
      setResult(res);
      setTab('all');
      setDrawerOpen(true);
    } catch (err: any) {
      const msg = typeof err === 'string' ? err : err?.message || JSON.stringify(err);
      setError(msg);
    } finally {
      setLoading(false);
    }
  };

  const issues = result?.keyIssues ?? [];
  const tips = result?.recommendations ?? [];
  const goods = result?.positiveAspects ?? [];

  return (
    <>
      {/* Compact single-row bar so the timetable underneath ALWAYS stays visible */}
      <div className="glass-panel px-4 py-2.5 rounded-xl print:hidden shrink-0">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0 flex-1 flex-wrap">
            <div className="flex items-center gap-2 min-w-0">
              <div className="p-1.5 rounded-lg bg-purple-500/15 text-purple-600 dark:text-purple-300 shrink-0">
                <Sparkles className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <h2 className="text-sm font-bold text-slate-800 dark:text-white leading-tight truncate">
                  Sun&apos;iy Intellekt Tahlili (AI Audit)
                </h2>
                {!result && (
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                    Parallel to&apos;qnashuv, yopiq vaqt, 1–3-para bo&apos;shliqlari va takroriy fanlar tekshiruvi
                  </p>
                )}
              </div>
            </div>

            {result && (
              <div className="flex items-center gap-2 flex-wrap">
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold bg-blue-500/15 text-blue-700 dark:text-blue-200 border border-blue-400/35 tabular-nums">
                  Sifat: {result.quality.toFixed(1)}%
                </span>
                <span
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold tabular-nums border ${
                    result.hardConflicts > 0
                      ? 'bg-red-500/15 text-red-700 dark:text-red-300 border-red-400/45'
                      : 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-400/40'
                  }`}
                >
                  {result.hardConflicts > 0 ? (
                    <ShieldAlert className="w-3.5 h-3.5" />
                  ) : (
                    <CheckCircle2 className="w-3.5 h-3.5" />
                  )}
                  Jiddiy: {result.hardConflicts}
                </span>
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold bg-amber-500/15 text-amber-800 dark:text-amber-200 border border-amber-400/40 tabular-nums">
                  <AlertTriangle className="w-3.5 h-3.5" />
                  Kichik: {result.softViolations}
                </span>
              </div>
            )}
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {result && (
              <button
                type="button"
                onClick={() => setDrawerOpen((v) => !v)}
                className="flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-semibold bg-white/60 dark:bg-white/10 hover:bg-white/80 dark:hover:bg-white/15 border border-border/60 text-foreground transition-colors"
              >
                <span>{drawerOpen ? 'Yig‘ish' : 'Tafsilotlar'}</span>
                <ChevronRight
                  className={`w-3.5 h-3.5 transition-transform duration-150 ${
                    drawerOpen ? 'rotate-90' : ''
                  }`}
                />
              </button>
            )}
            <button
              type="button"
              onClick={() => void runAudit()}
              disabled={loading || storeData.timetable.length === 0}
              className="flex items-center gap-1.5 bg-purple-600 hover:bg-purple-700 text-white font-semibold text-xs py-1.5 px-3.5 rounded-lg disabled:opacity-50 transition-colors"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span>{loading ? 'Tahlil...' : result ? 'Qayta tahlil' : 'Tahlil qilish'}</span>
            </button>
            {result && (
              <button
                type="button"
                onClick={() => {
                  setDrawerOpen(false);
                  setResult(null);
                }}
                aria-label="Natijani yopish"
                title="Yopish"
                className="p-1.5 rounded-lg text-muted-foreground hover:text-foreground hover:bg-black/10 dark:hover:bg-white/10 transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>

        {error && (
          <div className="bg-red-100 dark:bg-red-900/30 border border-red-400 dark:border-red-800 text-red-700 dark:text-red-300 px-3 py-2 rounded-lg mt-2 text-xs">
            {error}
          </div>
        )}
      </div>

      {/* Right-side scrollable drawer via Portal — timetable on the left stays visible! */}
      {drawerOpen &&
        result &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            className="fixed inset-0 z-50 flex justify-end print:hidden"
            role="dialog"
            aria-modal="true"
            aria-label="AI Audit tafsilotlari"
          >
            {/* Subtle click-away backdrop so the timetable remains readable behind/beside it */}
            <div
              className="fixed inset-0 bg-slate-950/25 backdrop-blur-[1px]"
              onClick={() => setDrawerOpen(false)}
            />

            <aside className="relative z-10 w-full max-w-lg h-full glass-modal border-l border-border/70 shadow-2xl flex flex-col">
              {/* Sticky header */}
              <div className="px-5 py-4 border-b border-border/60 flex items-start justify-between gap-3 shrink-0">
                <div className="min-w-0">
                  <h3 className="text-base font-bold text-foreground flex items-center gap-2">
                    <Sparkles className="w-4 h-4 text-purple-600 dark:text-purple-400 shrink-0" />
                    AI Audit natijalari
                  </h3>
                  <p className="text-[11px] text-muted-foreground mt-0.5">
                    Jadvalni ko&apos;rib turib muammolarni o&apos;ng tomonda o&apos;qing (yopish: Esc)
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setDrawerOpen(false)}
                  aria-label="Panelni yopish"
                  className="p-1.5 rounded-lg text-muted-foreground hover:text-foreground hover:bg-black/10 dark:hover:bg-white/10 shrink-0"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* KPI strip */}
              <div className="px-5 pt-4 pb-3 shrink-0 space-y-3 border-b border-border/50">
                <div className="grid grid-cols-3 gap-2.5">
                  <div className="bg-white/50 dark:bg-white/10 border border-border/50 p-2.5 rounded-xl text-center">
                    <div className="text-[11px] text-muted-foreground font-medium">Sifat</div>
                    <div className="text-xl font-extrabold text-blue-600 dark:text-blue-400 tabular-nums">
                      {result.quality.toFixed(1)}%
                    </div>
                  </div>
                  <div className="bg-white/50 dark:bg-white/10 border border-border/50 p-2.5 rounded-xl text-center">
                    <div className="text-[11px] text-muted-foreground font-medium">Jiddiy</div>
                    <div
                      className={`text-xl font-extrabold tabular-nums ${
                        result.hardConflicts > 0
                          ? 'text-red-600 dark:text-red-400'
                          : 'text-emerald-600 dark:text-emerald-400'
                      }`}
                    >
                      {result.hardConflicts}
                    </div>
                  </div>
                  <div className="bg-white/50 dark:bg-white/10 border border-border/50 p-2.5 rounded-xl text-center">
                    <div className="text-[11px] text-muted-foreground font-medium">Kichik</div>
                    <div className="text-xl font-extrabold text-amber-600 dark:text-amber-400 tabular-nums">
                      {result.softViolations}
                    </div>
                  </div>
                </div>

                {/* Filter tabs */}
                <div className="flex items-center gap-1.5 flex-wrap">
                  {(
                    [
                      ['all', 'Hammasi', issues.length + tips.length + goods.length],
                      ['issues', 'Muammolar', issues.length],
                      ['tips', 'Tavsiyalar', tips.length],
                      ['good', 'Yaxshi', goods.length],
                    ] as const
                  ).map(([id, label, count]) => (
                    <button
                      key={id}
                      type="button"
                      onClick={() => setTab(id)}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-colors tabular-nums ${
                        tab === id
                          ? 'bg-purple-600 text-white'
                          : 'bg-white/40 dark:bg-white/5 text-foreground hover:bg-white/70 dark:hover:bg-white/10 border border-border/50'
                      }`}
                    >
                      {label} ({count})
                    </button>
                  ))}
                </div>
              </div>

              {/* Scrollable body */}
              <div className="flex-1 overflow-y-auto px-5 py-4 space-y-4 custom-scrollbar">
                {(tab === 'all') && result.summary && (
                  <div className="bg-blue-50/90 dark:bg-blue-900/25 p-3.5 rounded-xl border border-blue-200 dark:border-blue-800/60 text-xs leading-relaxed">
                    <h4 className="font-bold text-blue-800 dark:text-blue-300 mb-1">Xulosa</h4>
                    <p className="text-blue-950 dark:text-blue-100">{result.summary}</p>
                  </div>
                )}

                {(tab === 'all' || tab === 'issues') && issues.length > 0 && (
                  <div className="space-y-2">
                    <h4 className="text-xs font-bold text-red-700 dark:text-red-400 flex items-center gap-1.5">
                      <AlertTriangle className="w-3.5 h-3.5" />
                      Asosiy Muammolar ({issues.length})
                    </h4>
                    <ul className="space-y-1.5">
                      {issues.map((issue, idx) => (
                        <li
                          key={idx}
                          className="text-xs leading-relaxed text-red-800 dark:text-red-200 bg-red-50/80 dark:bg-red-950/35 border border-red-200/80 dark:border-red-900/50 rounded-xl px-3 py-2"
                        >
                          {issue}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                {(tab === 'all' || tab === 'tips') && tips.length > 0 && (
                  <div className="space-y-2">
                    <h4 className="text-xs font-bold text-amber-800 dark:text-amber-300 flex items-center gap-1.5">
                      <Lightbulb className="w-3.5 h-3.5" />
                      Tavsiyalar ({tips.length})
                    </h4>
                    <ul className="space-y-1.5">
                      {tips.map((rec, idx) => (
                        <li
                          key={idx}
                          className="text-xs leading-relaxed text-amber-950 dark:text-amber-100 bg-amber-50/85 dark:bg-amber-900/25 border border-amber-200/80 dark:border-amber-800/50 rounded-xl px-3 py-2"
                        >
                          {rec}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                {(tab === 'all' || tab === 'good') && goods.length > 0 && (
                  <div className="space-y-2">
                    <h4 className="text-xs font-bold text-emerald-700 dark:text-emerald-400 flex items-center gap-1.5">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      Yaxshi Tomonlari ({goods.length})
                    </h4>
                    <ul className="space-y-1.5">
                      {goods.map((aspect, idx) => (
                        <li
                          key={idx}
                          className="text-xs leading-relaxed text-emerald-900 dark:text-emerald-200 bg-emerald-50/80 dark:bg-emerald-950/30 border border-emerald-200/80 dark:border-emerald-900/50 rounded-xl px-3 py-2"
                        >
                          {aspect}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                {tab === 'issues' && issues.length === 0 && (
                  <p className="text-xs text-emerald-700 dark:text-emerald-300 text-center py-6 font-medium">
                    Hech qanday muammo aniqlanmadi!
                  </p>
                )}
              </div>

              {/* Footer actions */}
              <div className="px-5 py-3 border-t border-border/60 flex items-center justify-between gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    setDrawerOpen(false);
                    navigate('/conflicts');
                  }}
                  className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-brand-600 hover:bg-brand-700 text-white text-xs font-semibold transition-colors"
                >
                  <span>To&apos;liq Audit va tuzatish</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setDrawerOpen(false)}
                  className="px-3.5 py-2 rounded-xl border border-border/60 text-xs font-semibold hover:bg-muted transition-colors"
                >
                  Jadvalga qaytish
                </button>
              </div>
            </aside>
          </div>,
          document.body
        )}
    </>
  );
};
