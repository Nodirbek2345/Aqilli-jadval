import React, { useState } from 'react';
import { invoke } from '@tauri-apps/api/core';
import { useShallow } from 'zustand/react/shallow';
import { AiAuditResult } from '../types/audit';
import { useDataStore } from '../stores/useDataStore';
import { buildScheduleSnapshot } from '../lib/scheduleSnapshot';

interface AiAuditPanelProps {
  timetableId: string;
}

export const AiAuditPanel: React.FC<AiAuditPanelProps> = ({ timetableId }) => {
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<AiAuditResult | null>(null);
  const [error, setError] = useState<string | null>(null);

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
    } catch (err: any) {
      const msg = typeof err === 'string' ? err : err?.message || JSON.stringify(err);
      setError(msg);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="glass-panel p-5 rounded-xl print:hidden">
      <div className="flex justify-between items-center gap-4">
        <div>
          <h2 className="text-lg font-semibold text-slate-800 dark:text-white">
            Sun&apos;iy Intellekt Tahlili (AI Audit)
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            O&apos;qituvchi (qo&apos;shma ismlar kesimida ham), guruh, yopiq kun/para, 1–3-para bo&apos;shliqlari va takroriy fanlar bo&apos;yicha qat&apos;iy o&apos;zbekcha tekshiruv
          </p>
        </div>
        <button
          onClick={runAudit}
          disabled={loading || storeData.timetable.length === 0}
          className="bg-purple-600 hover:bg-purple-700 text-white font-semibold text-sm py-2 px-4 rounded-lg disabled:opacity-50 shrink-0"
        >
          {loading ? 'Tahlil qilinmoqda...' : 'Tahlil qilish'}
        </button>
      </div>

      {error && (
        <div className="bg-red-100 dark:bg-red-900/30 border border-red-400 dark:border-red-800 text-red-700 dark:text-red-400 px-4 py-3 rounded-lg mt-4 text-sm">
          {error}
        </div>
      )}

      {result && (
        <div className="space-y-4 mt-4">
          <div className="grid grid-cols-3 gap-4">
            <div className="bg-white/50 dark:bg-white/10 border border-border/50 p-3.5 rounded-lg text-center">
              <div className="text-xs text-slate-600 dark:text-slate-200 font-medium">Sifat darajasi</div>
              <div className="text-2xl font-bold text-blue-600 dark:text-blue-400">
                {result.quality.toFixed(1)}%
              </div>
            </div>
            <div className="bg-white/50 dark:bg-white/10 border border-border/50 p-3.5 rounded-lg text-center">
              <div className="text-xs text-slate-600 dark:text-slate-200 font-medium">Jiddiy xatoliklar</div>
              <div
                className={`text-2xl font-bold ${
                  result.hardConflicts > 0
                    ? 'text-red-600 dark:text-red-400'
                    : 'text-green-600 dark:text-green-400'
                }`}
              >
                {result.hardConflicts}
              </div>
            </div>
            <div className="bg-white/50 dark:bg-white/10 border border-border/50 p-3.5 rounded-lg text-center">
              <div className="text-xs text-slate-600 dark:text-slate-200 font-medium">Kichik xatoliklar</div>
              <div className="text-2xl font-bold text-yellow-600 dark:text-yellow-500">
                {result.softViolations}
              </div>
            </div>
          </div>

          {result.summary && (
            <div className="bg-blue-50 dark:bg-blue-900/20 p-3.5 rounded-lg border border-blue-100 dark:border-blue-800/50 text-sm">
              <h3 className="font-semibold text-blue-800 dark:text-blue-300 mb-1">Xulosa</h3>
              <p className="text-blue-900 dark:text-blue-100">{result.summary}</p>
            </div>
          )}

          {result.keyIssues && result.keyIssues.length > 0 && (
            <div className="text-sm">
              <h3 className="font-semibold text-red-800 dark:text-red-400 mb-1.5">Asosiy Muammolar</h3>
              <ul className="list-disc pl-5 space-y-1 text-red-700 dark:text-red-300 max-h-40 overflow-y-auto">
                {result.keyIssues.map((issue, idx) => (
                  <li key={idx}>{issue}</li>
                ))}
              </ul>
            </div>
          )}

          {result.recommendations && result.recommendations.length > 0 && (
            <div className="bg-amber-50 dark:bg-amber-900/20 p-3.5 rounded-lg border border-amber-200 dark:border-amber-800/50 text-sm">
              <h3 className="font-semibold text-amber-800 dark:text-amber-300 mb-1.5">Tavsiyalar</h3>
              <ul className="list-disc pl-5 space-y-1 text-amber-900 dark:text-amber-100">
                {result.recommendations.map((rec, idx) => (
                  <li key={idx}>{rec}</li>
                ))}
              </ul>
            </div>
          )}

          {result.positiveAspects && result.positiveAspects.length > 0 && (
            <div className="text-sm">
              <h3 className="font-semibold text-green-800 dark:text-green-400 mb-1.5">Yaxshi Tomonlari</h3>
              <ul className="list-disc pl-5 space-y-1 text-green-700 dark:text-green-300">
                {result.positiveAspects.map((aspect, idx) => (
                  <li key={idx}>{aspect}</li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
