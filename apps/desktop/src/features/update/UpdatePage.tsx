import { useState, useEffect } from 'react';
import { getVersion } from '@tauri-apps/api/app';
import { check } from '@tauri-apps/plugin-updater';
import { relaunch } from '@tauri-apps/plugin-process';
import { DownloadCloud, RefreshCw, CheckCircle, ArrowRight, ShieldCheck, Zap, Download } from 'lucide-react';

export function UpdatePage() {
  const [version, setVersion] = useState<string>('Yuklanmoqda...');
  const [isChecking, setIsChecking] = useState(false);
  const [updateStatus, setUpdateStatus] = useState<'idle' | 'checking' | 'latest' | 'available' | 'downloading' | 'error' | 'done'>('idle');
  const [updateInfo, setUpdateInfo] = useState<any>(null);
  const [downloadProgress, setDownloadProgress] = useState(0);

  useEffect(() => {
    async function fetchVersion() {
      try {
        const v = await getVersion();
        setVersion(v);
      } catch (err) {
        setVersion('0.1.0');
      }
    }
    fetchVersion();
  }, []);

  const checkForUpdates = async () => {
    setUpdateStatus('checking');
    setIsChecking(true);
    
    try {
      const update = await check();
      if (update) {
        setUpdateInfo(update);
        setUpdateStatus('available');
      } else {
        setUpdateStatus('latest');
      }
    } catch (e) {
      console.error(e);
      setUpdateStatus('error');
    } finally {
      setIsChecking(false);
    }
  };

  const downloadAndInstall = async () => {
    if (!updateInfo) return;
    setIsChecking(true);
    setUpdateStatus('downloading');
    try {
      let downloaded = 0;
      let contentLength = 0;
      
      await updateInfo.downloadAndInstall((event: any) => {
        switch (event.event) {
          case 'Started':
            contentLength = event.data.contentLength || 0;
            break;
          case 'Progress':
            downloaded += event.data.chunkLength;
            if (contentLength > 0) {
              setDownloadProgress(Math.round((downloaded / contentLength) * 100));
            }
            break;
          case 'Finished':
            setUpdateStatus('done');
            break;
        }
      });
      
      await relaunch();
    } catch(e) {
      console.error(e);
      setUpdateStatus('error');
    } finally {
      setIsChecking(false);
    }
  };

  return (
    <div className="h-full flex flex-col gap-8 max-w-4xl mx-auto w-full animate-in fade-in duration-500 relative">
      <div className="absolute top-0 right-0 w-[400px] h-[400px] bg-blue-500/5 dark:bg-blue-500/10 rounded-full blur-[100px] pointer-events-none -z-10"></div>
      
      <div>
        <h2 className="text-3xl font-bold flex items-center gap-3">
          <DownloadCloud className="w-8 h-8 text-blue-600 dark:text-blue-400" /> Yangilanishlar
        </h2>
        <p className="text-muted-foreground mt-2 text-lg">
          Dasturni eng so'nggi versiyaga yangilash
        </p>
      </div>

      <div className="bg-card/50 backdrop-blur-sm border border-slate-200 dark:border-slate-800 rounded-3xl p-8 shadow-sm hover:shadow-md transition-shadow duration-300">
        
        <div className="flex flex-col items-center justify-center py-10 text-center">
          <div className="relative mb-8">
            <div className="w-24 h-24 bg-blue-100 dark:bg-blue-900/30 rounded-3xl flex items-center justify-center relative z-10 border-4 border-white dark:border-slate-800 shadow-xl">
              <RefreshCw className={`w-10 h-10 text-blue-600 dark:text-blue-400 ${isChecking ? 'animate-spin' : ''}`} />
            </div>
            <div className="absolute inset-0 bg-blue-400 dark:bg-blue-600 blur-2xl opacity-20 rounded-full"></div>
          </div>

          <h3 className="text-2xl font-bold mb-2">Joriy versiya: v{version}</h3>
          
          {updateStatus === 'idle' && (
            <p className="text-slate-500 dark:text-slate-400 max-w-md mx-auto mb-8">
              Dasturning yangi versiyalari chiqqanligini tekshirishingiz va o'rnatishingiz mumkin.
            </p>
          )}

          {updateStatus === 'checking' && (
            <p className="text-blue-500 dark:text-blue-400 max-w-md mx-auto mb-8 animate-pulse font-medium">
              Yangi versiyalar qidirilmoqda... Server bilan ulanish...
            </p>
          )}

          {updateStatus === 'error' && (
            <p className="text-red-500 dark:text-red-400 max-w-md mx-auto mb-8 font-medium">
              Xatolik yuz berdi. Internet aloqasini tekshiring yoki keyinroq urinib ko'ring.
            </p>
          )}

          {updateStatus === 'latest' && (
            <div className="bg-green-50 dark:bg-green-900/20 border border-green-200 dark:border-green-800 text-green-700 dark:text-green-400 px-6 py-4 rounded-2xl max-w-md mx-auto mb-8 flex items-center gap-3">
              <CheckCircle className="w-6 h-6 flex-shrink-0" />
              <div className="text-left">
                <p className="font-bold">Sizda eng so'nggi versiya</p>
                <p className="text-sm opacity-90">Hozircha hech qanday yangilanish yo'q.</p>
              </div>
            </div>
          )}

          {updateStatus === 'available' && updateInfo && (
            <div className="bg-blue-50 dark:bg-blue-900/20 border border-blue-200 dark:border-blue-800 text-blue-700 dark:text-blue-400 px-6 py-4 rounded-2xl max-w-md mx-auto mb-8 flex items-center gap-3">
              <DownloadCloud className="w-6 h-6 flex-shrink-0" />
              <div className="text-left">
                <p className="font-bold">Yangi versiya mavjud: v{updateInfo.version}</p>
                <p className="text-sm opacity-90">{updateInfo.body || 'Dasturni yangilashingiz mumkin.'}</p>
              </div>
            </div>
          )}

          {updateStatus === 'downloading' && (
            <div className="w-full max-w-md mx-auto mb-8">
              <div className="flex justify-between text-sm mb-2 font-bold text-blue-600">
                <span>Yuklanmoqda...</span>
                <span>{downloadProgress}%</span>
              </div>
              <div className="w-full bg-slate-200 dark:bg-slate-700 rounded-full h-3">
                <div 
                  className="bg-blue-600 h-3 rounded-full transition-all duration-300"
                  style={{ width: `${downloadProgress}%` }}
                ></div>
              </div>
            </div>
          )}

          {updateStatus === 'done' && (
            <p className="text-green-500 dark:text-green-400 max-w-md mx-auto mb-8 font-bold">
              Yangilanish o'rnatildi! Dastur qayta ishga tushiriladi...
            </p>
          )}

          {updateStatus === 'available' ? (
             <button 
               onClick={downloadAndInstall}
               disabled={isChecking}
               className="flex items-center gap-2 px-8 py-4 rounded-xl font-bold text-white transition-all duration-300 shadow-lg bg-green-600 hover:bg-green-700 hover:shadow-green-600/25 hover:-translate-y-1"
             >
               Yangilashni boshlash <Download className="w-5 h-5" />
             </button>
          ) : (
            <button 
              onClick={checkForUpdates}
              disabled={isChecking || updateStatus === 'downloading' || updateStatus === 'done'}
              className={`flex items-center gap-2 px-8 py-4 rounded-xl font-bold text-white transition-all duration-300 shadow-lg ${
                isChecking || updateStatus === 'downloading' || updateStatus === 'done'
                  ? 'bg-blue-400 cursor-not-allowed' 
                  : 'bg-blue-600 hover:bg-blue-700 hover:shadow-blue-600/25 hover:-translate-y-1'
              }`}
            >
              {isChecking && updateStatus !== 'downloading' ? (
                <>Tekshirilmoqda <RefreshCw className="w-5 h-5 animate-spin" /></>
              ) : (
                <>Yangilanishni tekshirish <ArrowRight className="w-5 h-5" /></>
              )}
            </button>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mt-4">
        <div className="bg-white/50 dark:bg-slate-900/50 p-6 rounded-2xl border border-slate-200 dark:border-slate-800 flex items-start gap-4">
          <div className="p-3 bg-indigo-50 dark:bg-indigo-900/20 text-indigo-600 dark:text-indigo-400 rounded-xl">
            <Zap className="w-6 h-6" />
          </div>
          <div>
            <h4 className="font-bold mb-1">Tezkor Yangilanish</h4>
            <p className="text-sm text-slate-500 dark:text-slate-400">Yangi versiya yuklab olinganda ma'lumotlaringiz xavfsiz saqlanib qoladi. Jadval va o'qituvchilar o'chib ketmaydi.</p>
          </div>
        </div>
        
        <div className="bg-white/50 dark:bg-slate-900/50 p-6 rounded-2xl border border-slate-200 dark:border-slate-800 flex items-start gap-4">
          <div className="p-3 bg-emerald-50 dark:bg-emerald-900/20 text-emerald-600 dark:text-emerald-400 rounded-xl">
            <ShieldCheck className="w-6 h-6" />
          </div>
          <div>
            <h4 className="font-bold mb-1">Xavfsiz va ishonchli</h4>
            <p className="text-sm text-slate-500 dark:text-slate-400">Dastur doimiy ravishda avtomatik xatolar tuzatilgan holda optimallashtirilib boriladi.</p>
          </div>
        </div>
      </div>
    </div>
  );
}
