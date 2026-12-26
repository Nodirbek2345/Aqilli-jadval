import { useState, useEffect } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { getVersion } from '@tauri-apps/api/app';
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
import { useUpdateStore } from '../../stores/useUpdateStore';
import { getLastWorkRoute } from '../../lib/persistenceBridge';

const RELEASES_URL = 'https://github.com/Nodirbek2345/Aqilli-jadval/releases/latest';

function getRouteLabel(route: string): string {
  const path = route.split('?')[0];
  const map: Record<string, string> = {
    '/': 'Dashboard',
    '/timetable/weekly': 'Haftalik umumiy jadval',
    '/timetable/editor': 'Asosiy jadval muharriri',
    '/timetable/generate': 'Avtomatik jadval (AI)',
    '/timetable/saved': 'Saqlangan jadvallar',
    '/timetable/daily': "Kunlik ko'rinish",
    '/timetable/group': "Guruh bo'yicha jadval",
    '/timetable/teacher': "O'qituvchi bo'yicha jadval",
    '/teachers': "O'qituvchilar",
    '/groups': 'Guruhlar',
    '/subjects': 'Fanlar',
    '/lessons': 'Barcha darslar',
    '/lessons/special': 'Maxsus darslar',
    '/lessons/workload': 'Dars yuklamasi',
    '/constraints/teacher': "O'qituvchi qoidalari",
    '/constraints/group': 'Guruh qoidalari',
    '/constraints/subject': "Fan bog'liqliklari",
    '/constraints/auto': 'Avtomatik qoidalar',
    '/conflicts': 'Tekshiruv (Audit)',
    '/reports': 'Hisobotlar',
    '/ai': 'AI Assistent',
    '/import': 'Import',
    '/backup': 'Backup',
    '/settings': 'Sozlamalar',
  };
  return map[path] || path;
}

export function UpdatePage() {
  const [version, setVersion] = useState<string>('Yuklanmoqda...');
  const {
    updateStatus,
    updateInfo,
    downloadProgress,
    downloadedBytes,
    errorInfo,
    manualRestartNeeded,
    isChecking,
    lastCheckedAt,
    checkForUpdates,
    downloadAndInstall,
  } = useUpdateStore(
    useShallow((s) => ({
      updateStatus: s.status,
      updateInfo: s.updateInfo,
      downloadProgress: s.downloadProgress,
      downloadedBytes: s.downloadedBytes,
      errorInfo: s.errorInfo,
      manualRestartNeeded: s.manualRestartNeeded,
      isChecking: s.isBusy,
      lastCheckedAt: s.lastCheckedAt,
      checkForUpdates: s.checkForUpdates,
      downloadAndInstall: s.downloadAndInstall,
    }))
  );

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
              Yangi versiyalar tekshirilmoqda...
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
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-red-800 dark:text-red-200 underline underline-offset-2 hover:opacity-80 ml-7"
                >
                  Yuklab olish sahifasini ochish <ExternalLink className="w-3.5 h-3.5" />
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
                <p className="text-[11px] font-medium mt-1 text-emerald-700 dark:text-emerald-300">
                  Yangilash tugagach qaytish sahifasi: {getRouteLabel(getLastWorkRoute())}
                </p>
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
            <div className="flex flex-wrap items-center justify-center gap-3">
              <button
                type="button"
                onClick={() => void downloadAndInstall()}
                disabled={isChecking}
                className="flex items-center gap-2 px-7 py-3 rounded-xl font-semibold text-sm text-white transition-colors bg-green-600 hover:bg-green-700 disabled:opacity-60"
              >
                Yangilashni boshlash <Download className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => void checkForUpdates(false, true)}
                disabled={isChecking}
                className="flex items-center gap-1.5 px-4 py-3 rounded-xl font-semibold text-sm border border-border/70 hover:bg-muted transition-colors disabled:opacity-60"
              >
                <RefreshCw className={`w-4 h-4 ${isChecking ? 'animate-spin' : ''}`} />
                Qayta tekshirish
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => void checkForUpdates(false, true)}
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

          <p className="text-[11px] text-muted-foreground mt-4 tabular-nums">
            Avto-tekshiruv faol: dasturdan chiqmasdan har 2 daqiqada va oynaga qaytganda tekshiriladi
            {lastCheckedAt ? ` · oxirgi tekshiruv: ${new Date(lastCheckedAt).toLocaleTimeString('uz-UZ')}` : ''}
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="bg-card p-5 rounded-2xl border border-slate-200 dark:border-slate-800 flex items-start gap-3.5">
          <div className="p-2.5 bg-indigo-50 dark:bg-indigo-900/20 text-indigo-600 dark:text-indigo-400 rounded-xl shrink-0">
            <Zap className="w-5 h-5" />
          </div>
          <div>
            <h4 className="font-bold text-sm mb-0.5">Ishingiz to&apos;xtagan joydan davom etadi</h4>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Yangilashdan oldin barcha ma&apos;lumotlar avtomatik zaxiralanadi va qayta ochilganda aynan oxirgi ishlagan sahifangizdan davom etadi.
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

      <div className="text-center text-xs text-muted-foreground pb-2">
        Aqlli Jadval · Dasturchi:{' '}
        <span className="font-semibold text-foreground">Bekmurodov Nodirbek</span>
      </div>
    </div>
  );
}
