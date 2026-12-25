import { useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useShallow } from 'zustand/react/shallow';
import { AlertCircle, DownloadCloud, X, CheckCircle2, ShieldCheck } from 'lucide-react';
import { useUpdateStore } from '../stores/useUpdateStore';

export function UpdateToast() {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const [startedHere, setStartedHere] = useState(false);
  const {
    status,
    updateInfo,
    downloadProgress,
    downloadedBytes,
    errorInfo,
    manualRestartNeeded,
    dismissedVersion,
    downloadAndInstall,
    dismissToast,
  } = useUpdateStore(
    useShallow((s) => ({
      status: s.status,
      updateInfo: s.updateInfo,
      downloadProgress: s.downloadProgress,
      downloadedBytes: s.downloadedBytes,
      errorInfo: s.errorInfo,
      manualRestartNeeded: s.manualRestartNeeded,
      dismissedVersion: s.dismissedVersion,
      downloadAndInstall: s.downloadAndInstall,
      dismissToast: s.dismissToast,
    }))
  );

  // Never interrupt user on the Update page itself or after dismissing this version.
  if (pathname === '/update') return null;
  const showError = status === 'error' && startedHere && Boolean(errorInfo);
  if (status !== 'available' && status !== 'downloading' && status !== 'done' && !showError) {
    return null;
  }
  const ver = String(updateInfo?.version || '');
  if (status === 'available' && dismissedVersion && (dismissedVersion === ver || dismissedVersion === '__dismissed__')) {
    return null;
  }

  return (
    <div
      role="status"
      aria-live="polite"
      className={`fixed bottom-5 right-5 z-40 w-[330px] max-w-[calc(100vw-2rem)] glass-modal rounded-2xl p-4 shadow-xl border ${
        showError
          ? 'border-red-400/70 dark:border-red-700/70'
          : 'border-blue-300/60 dark:border-blue-700/60'
      }`}
    >
      <div className="flex items-start gap-3">
        <div
          className={`p-2 rounded-xl shrink-0 mt-0.5 ${
            showError
              ? 'bg-red-500/15 text-red-600 dark:text-red-400'
              : 'bg-blue-500/15 text-blue-600 dark:text-blue-300'
          }`}
        >
          {showError ? (
            <AlertCircle className="w-5 h-5" />
          ) : status === 'done' ? (
            <CheckCircle2 className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />
          ) : (
            <DownloadCloud className="w-5 h-5" />
          )}
        </div>
        <div className="min-w-0 flex-1 space-y-1.5">
          <div className="flex items-start justify-between gap-2">
            <h4 className="text-xs font-bold text-foreground leading-snug">
              {showError
                ? "Yangilanishda xatolik yuz berdi"
                : status === 'downloading'
                  ? "Yangilanish yuklanmoqda..."
                  : status === 'done'
                    ? manualRestartNeeded
                      ? "Yangilanish tayyor"
                      : "Ishingiz saqlandi, qayta ochilmoqda..."
                    : `Yangi versiya mavjud${ver ? `: v${ver}` : ''}`}
            </h4>
            {(status === 'available' || showError) && (
              <button
                type="button"
                onClick={() => {
                  if (showError) setStartedHere(false);
                  else dismissToast();
                }}
                aria-label="Keyinroq eslatish"
                className="p-0.5 rounded-md text-muted-foreground hover:text-foreground hover:bg-black/5 dark:hover:bg-white/10"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {showError && errorInfo && (
            <>
              <p className="text-[11px] text-red-700 dark:text-red-300 leading-relaxed">
                {errorInfo.message}
              </p>
              <div className="flex items-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    setStartedHere(false);
                    navigate('/update');
                  }}
                  className="flex-1 px-3 py-1.5 rounded-lg bg-red-600 hover:bg-red-700 text-white text-[11px] font-semibold transition-colors"
                >
                  Yangilanish sahifasini ochish
                </button>
                <button
                  type="button"
                  onClick={() => setStartedHere(false)}
                  className="px-3 py-1.5 rounded-lg bg-muted/70 hover:bg-muted text-foreground text-[11px] font-medium transition-colors"
                >
                  Yopish
                </button>
              </div>
            </>
          )}

          {status === 'available' && (
            <>
              <p className="text-[11px] text-muted-foreground leading-relaxed flex items-start gap-1">
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                <span>
                  Ma&apos;lumotlaringiz avtomatik zaxiralanadi va yangilangach aynan shu sahifadan davom etadi.
                </span>
              </p>
              <div className="flex items-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    setStartedHere(true);
                    void downloadAndInstall();
                  }}
                  className="flex-1 px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-[11px] font-semibold transition-colors"
                >
                  Yangilab davom etish
                </button>
                <button
                  type="button"
                  onClick={dismissToast}
                  className="px-3 py-1.5 rounded-lg bg-muted/70 hover:bg-muted text-foreground text-[11px] font-medium transition-colors"
                >
                  Keyinroq
                </button>
              </div>
            </>
          )}

          {status === 'downloading' && (
            <div className="space-y-1.5 pt-0.5">
              <p className="text-[11px] text-muted-foreground">
                Yuklanish tugagach joriy holatingiz bilan qayta ochiladi.
              </p>
              <div className="flex justify-between text-[10px] font-semibold text-blue-600 dark:text-blue-400 tabular-nums">
                <span>Jarayon</span>
                <span>
                  {downloadProgress !== null
                    ? `${downloadProgress}%`
                    : `${(downloadedBytes / (1024 * 1024)).toFixed(1)} MB`}
                </span>
              </div>
              <div className="w-full h-1.5 rounded-full bg-slate-200 dark:bg-slate-700 overflow-hidden">
                <div
                  className="h-full rounded-full bg-blue-600 transition-[width] duration-200"
                  style={{ width: `${downloadProgress !== null ? downloadProgress : 35}%` }}
                />
              </div>
            </div>
          )}

          {status === 'done' && (
            <p className="text-[11px] text-emerald-700 dark:text-emerald-300">
              {manualRestartNeeded
                ? "O'zgarishlar kuchga kirishi uchun dasturni yopib qayta oching — ishingiz o'sha joydan ochiladi."
                : "Dastur aynan to'xtagan sahifangizdan qayta ochilmoqda..."}
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
