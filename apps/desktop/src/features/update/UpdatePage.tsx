import { useState, useEffect } from 'react';
import { getVersion } from '@tauri-apps/api/app';
import { check } from '@tauri-apps/plugin-updater';
import { relaunch } from '@tauri-apps/plugin-process';
import {
  DownloadCloud,
  RefreshCw,
  CheckCircle,
  ArrowRight,
  ShieldCheck,
  Zap,
  Download,
  ExternalLink,
  AlertCircle,
} from 'lucide-react';

const RELEASES_URL = 'https://github.com/Nodirbek2345/Aqilli-jadval/releases/latest';

type UpdateStatus =
  | 'idle'
  | 'checking'
  | 'latest'
  | 'available'
  | 'downloading'
  | 'error'
  | 'done';

function formatError(err: unknown): string {
  if (typeof err === 'string') return err;
  if (err && typeof err === 'object' && 'message' in err) {
    return String((err as { message: unknown }).message);
  }
  try {
    return JSON.stringify(err);
  } catch {
    return String(err);
  }
}

function classifyUpdateError(err: unknown): { message: string; detail: string; showReleaseLink: boolean } {
  const raw = formatError(err);
  const lower = raw.toLowerCase();

  if (lower.includes('404') || lower.includes('not found') || lower.includes('latest.json')) {
    return {
      message:
        "GitHub'da yangilanish manifest fayli (latest.json) topilmadi (HTTP 404). Yangi relizni qo'lda yuklab olishingiz mumkin.",
      detail: raw,
      showReleaseLink: true,
    };
  }
  if (lower.includes('signature') || lower.includes('pubkey') || lower.includes('minisign') || lower.includes('verify')) {
    return {
      message: "Yangilanish imzosi tasdiqlanmadi. Yangi versiyani GitHub'dan qo'lda o'rnating.",
      detail: raw,
      showReleaseLink: true,
    };
  }
  if (lower.includes('permission') || lower.includes('not allowed')) {
    return {
      message: "Yangilanish yoki qayta ishga tushirish uchun ruxsat yetishmadi.",
      detail: raw,
      showReleaseLink: true,
    };
  }
  if (
    lower.includes('network') ||
    lower.includes('timeout') ||
    lower.includes('dns') ||
    lower.includes('failed to fetch') ||
    lower.includes('error sending request') ||
    lower.includes('connection')
  ) {
    return {
      message: "Internet aloqasi yoki GitHub'ga ulanishda muammo yuz berdi. Aloqani tekshirib qayta urinib ko'ring.",
      detail: raw,
      showReleaseLink: true,
    };
  }

  return {
    message: "Yangilanishni tekshirishda kutilmagan xatolik yuz berdi.",
    detail: raw,
    showReleaseLink: true,
  };
}

export function UpdatePage() {
  const [version, setVersion] = useState<string>('Yuklanmoqda...');
  const [isChecking, setIsChecking] = useState(false);
  const [updateStatus, setUpdateStatus] = useState<UpdateStatus>('idle');
  const [updateInfo, setUpdateInfo] = useState<any>(null);
  const [downloadProgress, setDownloadProgress] = useState<number | null>(null);
  const [downloadedBytes, setDownloadedBytes] = useState(0);
  const [errorInfo, setErrorInfo] = useState<{
    message: string;
    detail: string;
    showReleaseLink: boolean;
  } | null>(null);
  const [manualRestartNeeded, setManualRestartNeeded] = useState(false);

  useEffect(() => {
    let active = true;
    getVersion()
      .then((v) => {
        if (active) setVersion(v);
      })
      .catch(() => {
        if (active) setVersion("Noma'lum");
      });
    return () => {
      active = false;
    };
  }, []);

  const checkForUpdates = async () => {
    setUpdateStatus('checking');
    setErrorInfo(null);
    setManualRestartNeeded(false);
    setIsChecking(true);

    try {
      const update = await check();
      if (update) {
        setUpdateInfo(update);
        setUpdateStatus('available');
      } else {
        setUpdateInfo(null);
        setUpdateStatus('latest');
      }
    } catch (e) {
      console.error('Update check failed:', e);
      setErrorInfo(classifyUpdateError(e));
      setUpdateStatus('error');
    } finally {
      setIsChecking(false);
    }
  };

  const downloadAndInstall = async () => {
    if (!updateInfo) return;
    setIsChecking(true);
    setErrorInfo(null);
    setDownloadProgress(null);
    setDownloadedBytes(0);
    setUpdateStatus('downloading');

    let installed = false;
    try {
      let downloaded = 0;
      let contentLength = 0;

      await updateInfo.downloadAndInstall((event: any) => {
        switch (event.event) {
          case 'Started':
            contentLength = event.data?.contentLength || 0;
            if (contentLength > 0) setDownloadProgress(0);
            break;
          case 'Progress':
            downloaded += event.data?.chunkLength || 0;
            setDownloadedBytes(downloaded);
            if (contentLength > 0) {
              setDownloadProgress(Math.min(100, Math.round((downloaded / contentLength) * 100)));
            }
            break;
          case 'Finished':
            installed = true;
            setDownloadProgress(100);
            setUpdateStatus('done');
            break;
        }
      });

      installed = true;
      setUpdateStatus('done');

      try {
        await relaunch();
      } catch (relaunchErr) {
        console.error('Relaunch failed:', relaunchErr);
        setManualRestartNeeded(true);
      }
    } catch (e) {
      console.error('Update install failed:', e);
      if (installed) {
        setUpdateStatus('done');
        setManualRestartNeeded(true);
      } else {
        setErrorInfo(classifyUpdateError(e));
        setUpdateStatus('error');
      }
    } finally {
      setIsChecking(false);
    }
  };

  return (
    <div className="h-full flex flex-col gap-6 max-w-4xl mx-auto w-full relative">
      <div>
        <h2 className="text-2xl font-bold flex items-center gap-2.5">
          <DownloadCloud className="w-7 h-7 text-blue-600 dark:text-blue-400" /> Yangilanishlar
        </h2>
        <p className="text-muted-foreground mt-1 text-sm">
          Dasturni eng so&apos;nggi versiyaga avtomatik yangilash
        </p>
      </div>

      <div className="bg-card border border-slate-200 dark:border-slate-800 rounded-2xl p-7 shadow-sm">
        <div className="flex flex-col items-center justify-center py-6 text-center">
          <div className="w-16 h-16 bg-blue-100 dark:bg-blue-900/30 rounded-2xl flex items-center justify-center mb-5 border border-blue-200/70 dark:border-blue-800">
            <RefreshCw
              className={`w-8 h-8 text-blue-600 dark:text-blue-400 ${isChecking ? 'animate-spin' : ''}`}
            />
          </div>

          <h3 className="text-xl font-bold mb-2">Joriy versiya: v{version}</h3>

          {updateStatus === 'idle' && (
            <p className="text-sm text-slate-500 dark:text-slate-400 max-w-md mx-auto mb-6">
              Dasturning yangi versiyalari chiqqanligini tekshirishingiz va o&apos;rnatishingiz mumkin.
            </p>
          )}

          {updateStatus === 'checking' && (
            <p className="text-sm text-blue-600 dark:text-blue-400 max-w-md mx-auto mb-6 font-medium">
              Yangi versiyalar qidirilmoqda... GitHub bilan bog&apos;lanmoqda...
            </p>
          )}

          {updateStatus === 'error' && errorInfo && (
            <div className="bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 text-red-700 dark:text-red-300 px-5 py-4 rounded-xl max-w-lg mx-auto mb-6 text-left space-y-2">
              <div className="flex items-start gap-2.5">
                <AlertCircle className="w-5 h-5 shrink-0 mt-0.5 text-red-600 dark:text-red-400" />
                <div className="min-w-0 space-y-1">
                  <p className="text-sm font-semibold">{errorInfo.message}</p>
                  {errorInfo.detail && (
                    <p className="text-[11px] opacity-80 break-all font-mono">{errorInfo.detail}</p>
                  )}
                </div>
              </div>
              {errorInfo.showReleaseLink && (
                <a
                  href={RELEASES_URL}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-red-800 dark:text-red-200 underline underline-offset-2 hover:opacity-80 ml-7"
                >
                  GitHub Releases sahifasini ochish <ExternalLink className="w-3.5 h-3.5" />
                </a>
              )}
            </div>
          )}

          {updateStatus === 'latest' && (
            <div className="bg-green-50 dark:bg-green-900/20 border border-green-200 dark:border-green-800 text-green-700 dark:text-green-400 px-5 py-3.5 rounded-xl max-w-md mx-auto mb-6 flex items-center gap-3">
              <CheckCircle className="w-5 h-5 flex-shrink-0" />
              <div className="text-left">
                <p className="text-sm font-bold">Sizda eng so&apos;nggi versiya</p>
                <p className="text-xs opacity-90">Hozircha yangi yangilanish yo&apos;q.</p>
              </div>
            </div>
          )}

          {updateStatus === 'available' && updateInfo && (
            <div className="bg-blue-50 dark:bg-blue-900/20 border border-blue-200 dark:border-blue-800 text-blue-700 dark:text-blue-300 px-5 py-3.5 rounded-xl max-w-md mx-auto mb-6 flex items-center gap-3">
              <DownloadCloud className="w-5 h-5 flex-shrink-0" />
              <div className="text-left">
                <p className="text-sm font-bold">Yangi versiya mavjud: v{updateInfo.version}</p>
                <p className="text-xs opacity-90">{updateInfo.body || 'Dasturni yangilashingiz mumkin.'}</p>
              </div>
            </div>
          )}

          {updateStatus === 'downloading' && (
            <div className="w-full max-w-md mx-auto mb-6 space-y-2">
              <div className="flex justify-between text-xs font-semibold text-blue-600 dark:text-blue-400">
                <span>Yuklanmoqda...</span>
                <span className="tabular-nums">
                  {downloadProgress !== null
                    ? `${downloadProgress}%`
                    : `${(downloadedBytes / (1024 * 1024)).toFixed(1)} MB`}
                </span>
              </div>
              <div className="w-full bg-slate-200 dark:bg-slate-700 rounded-full h-2.5 overflow-hidden">
                <div
                  className="bg-blue-600 h-2.5 rounded-full transition-[width] duration-200"
                  style={{ width: `${downloadProgress !== null ? downloadProgress : 35}%` }}
                />
              </div>
            </div>
          )}

          {updateStatus === 'done' && (
            <p className="text-sm text-green-600 dark:text-green-400 max-w-md mx-auto mb-6 font-semibold">
              {manualRestartNeeded
                ? "Yangilanish o'rnatildi! O'zgarishlar kuchga kirishi uchun dasturni yopib qayta oching."
                : "Yangilanish o'rnatildi! Dastur qayta ishga tushirilmoqda..."}
            </p>
          )}

          {updateStatus === 'available' ? (
            <button
              type="button"
              onClick={downloadAndInstall}
              disabled={isChecking}
              className="flex items-center gap-2 px-7 py-3 rounded-xl font-semibold text-sm text-white transition-colors bg-green-600 hover:bg-green-700 disabled:opacity-60"
            >
              Yangilashni boshlash <Download className="w-4 h-4" />
            </button>
          ) : (
            <button
              type="button"
              onClick={checkForUpdates}
              disabled={isChecking || updateStatus === 'downloading' || updateStatus === 'done'}
              className={`flex items-center gap-2 px-7 py-3 rounded-xl font-semibold text-sm text-white transition-colors ${
                isChecking || updateStatus === 'downloading' || updateStatus === 'done'
                  ? 'bg-blue-400 cursor-not-allowed'
                  : 'bg-blue-600 hover:bg-blue-700'
              }`}
            >
              {isChecking && updateStatus !== 'downloading' ? (
                <>
                  Tekshirilmoqda <RefreshCw className="w-4 h-4 animate-spin" />
                </>
              ) : (
                <>
                  Yangilanishni tekshirish <ArrowRight className="w-4 h-4" />
                </>
              )}
            </button>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="bg-card p-5 rounded-2xl border border-slate-200 dark:border-slate-800 flex items-start gap-3.5">
          <div className="p-2.5 bg-indigo-50 dark:bg-indigo-900/20 text-indigo-600 dark:text-indigo-400 rounded-xl shrink-0">
            <Zap className="w-5 h-5" />
          </div>
          <div>
            <h4 className="font-bold text-sm mb-0.5">Tezkor yangilanish</h4>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Yangi versiya o&apos;rnatilganda saqlangan jadval va o&apos;qituvchilar ma&apos;lumotlari o&apos;chib ketmaydi.
            </p>
          </div>
        </div>

        <div className="bg-card p-5 rounded-2xl border border-slate-200 dark:border-slate-800 flex items-start gap-3.5">
          <div className="p-2.5 bg-emerald-50 dark:bg-emerald-900/20 text-emerald-600 dark:text-emerald-400 rounded-xl shrink-0">
            <ShieldCheck className="w-5 h-5" />
          </div>
          <div>
            <h4 className="font-bold text-sm mb-0.5">Imzolangan va xavfsiz</h4>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Har bir yangilanish Tauri kriptografik imzosi bilan tekshirilib keyin o&apos;rnatiladi.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
