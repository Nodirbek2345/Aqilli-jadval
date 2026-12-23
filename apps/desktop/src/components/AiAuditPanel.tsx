import React, { useState } from 'react';
import { invoke } from '@tauri-apps/api/core';
import { AiAuditResult } from '../types/audit';
import { useDataStore } from '../stores/useDataStore';

interface AiAuditPanelProps {
  timetableId: string;
}

export const AiAuditPanel: React.FC<AiAuditPanelProps> = ({ timetableId }) => {
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<AiAuditResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  const geminiApiKey = useDataStore((s) => s.geminiApiKey);

  const runAudit = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await invoke<AiAuditResult>('run_ai_audit', { 
        timetableId,
        apiKey: geminiApiKey || null
      });
      setResult(res);
    } catch (err: any) {
      let msg = typeof err === 'string' ? err : (err?.message || JSON.stringify(err));
      setError(msg);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="bg-white dark:bg-slate-800 p-6 rounded-lg shadow-md mb-6 border border-slate-200 dark:border-slate-700">
      <div className="flex justify-between items-center mb-4">
        <h2 className="text-xl font-semibold text-slate-800 dark:text-white">Sun'iy Intellekt Tahlili (AI Audit)</h2>
        <button
          onClick={runAudit}
          disabled={loading}
          className="bg-purple-600 hover:bg-purple-700 text-white font-bold py-2 px-4 rounded disabled:opacity-50"
        >
          {loading ? 'Tahlil qilinmoqda...' : 'Tahlil qilish'}
        </button>
      </div>

      {error && (
        <div className="bg-red-100 dark:bg-red-900/30 border border-red-400 dark:border-red-800 text-red-700 dark:text-red-400 px-4 py-3 rounded mb-4">
          {error}
        </div>
      )}

      {result && (
        <div className="space-y-4">
          <div className="grid grid-cols-3 gap-4">
            <div className="bg-gray-50 dark:bg-slate-700/50 p-4 rounded text-center">
              <div className="text-sm text-gray-500 dark:text-gray-400">Sifat darajasi</div>
              <div className="text-2xl font-bold text-blue-600 dark:text-blue-400">{result.quality.toFixed(1)}%</div>
            </div>
            <div className="bg-gray-50 dark:bg-slate-700/50 p-4 rounded text-center">
              <div className="text-sm text-gray-500 dark:text-gray-400">Jiddiy xatoliklar</div>
              <div className={`text-2xl font-bold ${result.hardConflicts > 0 ? 'text-red-600 dark:text-red-400' : 'text-green-600 dark:text-green-400'}`}>
                {result.hardConflicts}
              </div>
            </div>
            <div className="bg-gray-50 dark:bg-slate-700/50 p-4 rounded text-center">
              <div className="text-sm text-gray-500 dark:text-gray-400">Kichik xatoliklar</div>
              <div className="text-2xl font-bold text-yellow-600 dark:text-yellow-500">{result.softViolations}</div>
            </div>
          </div>

          {result.summary && (
            <div className="bg-blue-50 dark:bg-blue-900/20 p-4 rounded-lg border border-blue-100 dark:border-blue-800/50 mt-4">
              <h3 className="font-semibold text-blue-800 dark:text-blue-300 mb-2">Xulosa</h3>
              <p className="text-blue-900 dark:text-blue-100">{result.summary}</p>
            </div>
          )}

          {result.keyIssues && result.keyIssues.length > 0 && (
            <div className="mt-4">
              <h3 className="font-semibold text-red-800 dark:text-red-400 mb-2">Asosiy Muammolar</h3>
              <ul className="list-disc pl-5 space-y-1 text-red-700 dark:text-red-300">
                {result.keyIssues.map((issue, idx) => (
                  <li key={idx}>{issue}</li>
                ))}
              </ul>
            </div>
          )}

          {result.positiveAspects && result.positiveAspects.length > 0 && (
            <div className="mt-4">
              <h3 className="font-semibold text-green-800 dark:text-green-400 mb-2">Yaxshi Tomonlari</h3>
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
