import { useState } from 'react';
import { Check, Copy, Download, KeyRound, ShieldAlert } from 'lucide-react';
import { useAuthStore } from '../stores/useAuthStore';

export function RecoveryCodeModal() {
  const notice = useAuthStore((s) => s.pendingRecoveryNotice);
  const dismiss = useAuthStore((s) => s.dismissRecoveryNotice);
  const [copied, setCopied] = useState(false);
  const [confirmed, setConfirmed] = useState(false);
  const [downloaded, setDownloaded] = useState(false);

  if (!notice) return null;

  const title =
    notice.reason === 'setup'
      ? 'Tiklash kalitingiz tayyor!'
      : notice.reason === 'reset'
        ? 'Yangi tiklash kaliti berildi'
        : 'Tiklash kaliti yangilandi';

  const subtitle =
    notice.reason === 'reset'
      ? "Parolingiz muvaffaqiyatli tiklandi. Eski kalit bekor qilindi — quyidagi yangi bir martalik kalitni albatta saqlab qo'ying."
      : "Agar kelajakda parolingizni unutib qo'ysangiz, ushbu bir martalik kalit orqali dasturga qayta kira olasiz. Bu kalit faqat hozir bir marta ko'rsatiladi.";

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(notice.code);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard may be unavailable; user can select or download.
    }
  };

  const handleDownload = () => {
    const content = [
      'Aqlli Jadval — Tiklash kaliti (Recovery Code)',
      '--------------------------------------------',
      `Login: ${notice.username}`,
      `Tiklash kaliti: ${notice.code}`,
      `Yaratilgan sana: ${new Date().toLocaleString('uz-UZ')}`,
      '',
      "Muhim: Bu kalit faqat bir marta ishlaydi va parolni unutganingizda",
      "yangi parol o'rnatish uchun kerak bo'ladi. Uni xavfsiz joyda saqlang.",
    ].join('\n');
    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `aqlli-jadval-tiklash-kaliti-${notice.username}.txt`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    setDownloaded(true);
  };

  const handleClose = () => {
    if (!confirmed) return;
    setCopied(false);
    setDownloaded(false);
    setConfirmed(false);
    dismiss();
  };

  return (
    <div
      className="fixed inset-0 z-[9995] flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="recovery-modal-title"
    >
      <div className="w-full max-w-md glass-modal rounded-2xl p-6 space-y-5 text-foreground">
        <div className="flex items-start gap-3">
          <div className="p-2.5 rounded-xl bg-amber-500/15 text-amber-600 dark:text-amber-400 shrink-0">
            <KeyRound className="w-5 h-5" />
          </div>
          <div>
            <h3 id="recovery-modal-title" className="text-lg font-bold leading-tight">
              {title}
            </h3>
            <p className="text-xs text-muted-foreground mt-1 leading-relaxed">
              {subtitle}
            </p>
          </div>
        </div>

        <div className="rounded-xl border-2 border-dashed border-amber-400/70 bg-amber-50/70 dark:bg-amber-950/30 p-4 text-center">
          <div className="text-[10px] font-bold uppercase tracking-widest text-amber-700 dark:text-amber-300 mb-1.5">
            Bir martalik tiklash kaliti
          </div>
          <div className="font-mono text-2xl font-extrabold tracking-[0.14em] text-slate-900 dark:text-amber-100 select-all">
            {notice.code}
          </div>
          <div className="text-[11px] text-muted-foreground mt-1.5">
            Login: <strong className="text-foreground">{notice.username}</strong>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2.5">
          <button
            type="button"
            onClick={() => void handleCopy()}
            className="flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl border border-border/70 bg-white/50 dark:bg-white/5 hover:bg-white/80 dark:hover:bg-white/10 text-xs font-semibold transition-colors"
          >
            {copied ? (
              <>
                <Check className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                Nusxa olindi
              </>
            ) : (
              <>
                <Copy className="w-4 h-4" />
                Nusxa olish
              </>
            )}
          </button>
          <button
            type="button"
            onClick={handleDownload}
            className="flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl border border-border/70 bg-white/50 dark:bg-white/5 hover:bg-white/80 dark:hover:bg-white/10 text-xs font-semibold transition-colors"
          >
            {downloaded ? (
              <>
                <Check className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                Saqlandi (.txt)
              </>
            ) : (
              <>
                <Download className="w-4 h-4" />
                Faylga saqlash
              </>
            )}
          </button>
        </div>

        <div className="rounded-xl bg-rose-500/10 border border-rose-400/30 p-3 flex items-start gap-2 text-[11px] text-rose-800 dark:text-rose-200">
          <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
          <span>
            Ushbu kalit dasturda ochiq holda saqlanmaydi. Agar uni yo&apos;qotsangiz, unutgan parolni tiklab bo&apos;lmaydi.
          </span>
        </div>

        <label className="flex items-center gap-2.5 text-xs font-medium cursor-pointer select-none">
          <input
            type="checkbox"
            checked={confirmed}
            onChange={(e) => setConfirmed(e.target.checked)}
            className="w-4 h-4 rounded border-slate-300 text-brand-600 focus:ring-brand-500"
          />
          <span>Men tiklash kalitini xavfsiz joyga saqlab qo&apos;ydim</span>
        </label>

        <button
          type="button"
          onClick={handleClose}
          disabled={!confirmed}
          className="w-full py-2.5 rounded-xl font-bold text-sm text-white bg-brand-600 hover:bg-brand-700 disabled:opacity-45 disabled:cursor-not-allowed transition-colors"
        >
          Tushundim, davom etish
        </button>
      </div>
    </div>
  );
}
