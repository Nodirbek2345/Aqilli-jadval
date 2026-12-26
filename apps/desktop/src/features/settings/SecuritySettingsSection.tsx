import { useState } from 'react';
import {
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  ShieldCheck,
  ShieldOff,
  Timer,
  UserCog,
} from 'lucide-react';
import { evaluatePasswordStrength } from '../../lib/authCrypto';
import { preserveViewBeforeLock } from '../../lib/persistenceBridge';
import {
  AUTO_LOCK_OPTIONS,
  useAuthStore,
  type AutoLockMinutes,
} from '../../stores/useAuthStore';

type ActivePanel = 'none' | 'password' | 'profile' | 'recovery' | 'disable';

export function SecuritySettingsSection() {
  const config = useAuthStore((s) => s.config);
  const setupLock = useAuthStore((s) => s.setupLock);
  const changePassword = useAuthStore((s) => s.changePassword);
  const updateCredentials = useAuthStore((s) => s.updateCredentials);
  const setAutoLockMinutes = useAuthStore((s) => s.setAutoLockMinutes);
  const regenerateRecoveryCode = useAuthStore((s) => s.regenerateRecoveryCode);
  const disableLock = useAuthStore((s) => s.disableLock);
  const lockNow = useAuthStore((s) => s.lockNow);

  // Setup state (when disabled)
  const [setupUsername, setSetupUsername] = useState('admin');
  const [setupDisplayName, setSetupDisplayName] = useState('');
  const [setupPassword, setSetupPassword] = useState('');
  const [setupConfirm, setSetupConfirm] = useState('');
  const [setupHint, setSetupHint] = useState('');
  const [setupAutoLock, setSetupAutoLock] = useState<AutoLockMinutes>(15);
  const [showSetupPw, setShowSetupPw] = useState(false);

  // Management panel state (when enabled)
  const [activePanel, setActivePanel] = useState<ActivePanel>('none');
  const [curPassword, setCurPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');
  const [editUsername, setEditUsername] = useState(config?.username || '');
  const [editDisplayName, setEditDisplayName] = useState(config?.displayName || '');
  const [editHint, setEditHint] = useState(config?.hint || '');

  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  const setupStrength = evaluatePasswordStrength(setupPassword);
  const changeStrength = evaluatePasswordStrength(newPassword);

  const resetPanel = () => {
    setActivePanel('none');
    setCurPassword('');
    setNewPassword('');
    setConfirmNewPassword('');
  };

  const openPanel = (panel: ActivePanel) => {
    setFeedback(null);
    setCurPassword('');
    setNewPassword('');
    setConfirmNewPassword('');
    if (panel === 'profile' && config) {
      setEditUsername(config.username);
      setEditDisplayName(config.displayName);
      setEditHint(config.hint);
    }
    setActivePanel((cur) => (cur === panel ? 'none' : panel));
  };

  const handleSetup = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    if (setupPassword !== setupConfirm) {
      setFeedback({ kind: 'err', text: 'Parollar bir-biriga mos kelmadi.' });
      return;
    }
    setBusy(true);
    try {
      const res = await setupLock({
        username: setupUsername,
        displayName: setupDisplayName,
        password: setupPassword,
        hint: setupHint,
        autoLockMinutes: setupAutoLock,
      });
      if (!res.ok) {
        setFeedback({ kind: 'err', text: res.error || "Himoyani yoqib bo'lmadi." });
        return;
      }
      setSetupPassword('');
      setSetupConfirm('');
      setSetupHint('');
      setFeedback({
        kind: 'ok',
        text: "Login va parol himoyasi yoqildi! Tiklash kalitini xavfsiz joyga saqlab qo'ying.",
      });
    } finally {
      setBusy(false);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    if (newPassword !== confirmNewPassword) {
      setFeedback({ kind: 'err', text: 'Yangi parollar bir-biriga mos kelmadi.' });
      return;
    }
    setBusy(true);
    try {
      const res = await changePassword({ currentPassword: curPassword, newPassword });
      if (!res.ok) {
        setFeedback({ kind: 'err', text: res.error || "Parolni o'zgartirib bo'lmadi." });
        return;
      }
      resetPanel();
      setFeedback({ kind: 'ok', text: 'Parol muvaffaqiyatli yangilandi.' });
    } finally {
      setBusy(false);
    }
  };

  const handleUpdateProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    setBusy(true);
    try {
      const res = await updateCredentials({
        currentPassword: curPassword,
        username: editUsername,
        displayName: editDisplayName,
        hint: editHint,
      });
      if (!res.ok) {
        setFeedback({ kind: 'err', text: res.error || "Ma'lumotlarni saqlab bo'lmadi." });
        return;
      }
      resetPanel();
      setFeedback({ kind: 'ok', text: "Login va profil ma'lumotlari yangilandi." });
    } finally {
      setBusy(false);
    }
  };

  const handleRegenerateRecovery = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    setBusy(true);
    try {
      const res = await regenerateRecoveryCode(curPassword);
      if (!res.ok) {
        setFeedback({ kind: 'err', text: res.error || "Yangi kalit yaratib bo'lmadi." });
        return;
      }
      resetPanel();
      setFeedback({ kind: 'ok', text: 'Yangi tiklash kaliti yaratildi.' });
    } finally {
      setBusy(false);
    }
  };

  const handleDisable = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    setBusy(true);
    try {
      const res = await disableLock(curPassword);
      if (!res.ok) {
        setFeedback({ kind: 'err', text: res.error || "Himoyani o'chirib bo'lmadi." });
        return;
      }
      resetPanel();
      setFeedback({ kind: 'ok', text: "Login va parol himoyasi o'chirildi." });
    } finally {
      setBusy(false);
    }
  };

  const handleLockNow = async () => {
    await preserveViewBeforeLock();
    lockNow();
  };

  return (
    <section>
      <div className="flex items-start justify-between flex-wrap gap-3 mb-6">
        <div className="flex items-center gap-3">
          <div
            className={`p-2.5 rounded-xl ${
              config?.enabled
                ? 'bg-emerald-50 dark:bg-emerald-900/25 text-emerald-600 dark:text-emerald-400'
                : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
            }`}
          >
            {config?.enabled ? <ShieldCheck className="w-5 h-5" /> : <Lock className="w-5 h-5" />}
          </div>
          <div>
            <h3 className="text-xl font-bold flex items-center gap-2">
              Xavfsizlik (Login va parol)
              <span
                className={`text-[11px] font-bold px-2 py-0.5 rounded-full ${
                  config?.enabled
                    ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-400/40'
                    : 'bg-slate-200/70 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                }`}
              >
                {config?.enabled ? 'Faol' : "O'chirilgan"}
              </span>
            </h3>
            <p className="text-xs text-muted-foreground mt-0.5">
              Dasturga begona kishilar kirmasligi uchun mahalliy login va parol o&apos;rnating (ixtiyoriy).
            </p>
          </div>
        </div>

        {config?.enabled && (
          <button
            type="button"
            onClick={() => void handleLockNow()}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 hover:opacity-90 transition-opacity"
            title="Hozir qulflash (Ctrl+Shift+L)"
          >
            <Lock className="w-3.5 h-3.5" />
            Hozir qulflash
          </button>
        )}
      </div>

      {feedback && (
        <div
          className={`mb-5 px-4 py-2.5 rounded-xl border text-xs font-medium flex items-center gap-2 ${
            feedback.kind === 'ok'
              ? 'border-emerald-400/50 bg-emerald-500/10 text-emerald-800 dark:text-emerald-200'
              : 'border-rose-400/50 bg-rose-500/10 text-rose-800 dark:text-rose-200'
          }`}
        >
          {feedback.kind === 'ok' && <CheckCircle2 className="w-4 h-4 shrink-0" />}
          <span>{feedback.text}</span>
        </div>
      )}

      {!config?.enabled ? (
        <form onSubmit={(e) => void handleSetup(e)} className="space-y-4 max-w-2xl">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label htmlFor="sec-setup-user" className="block text-xs font-bold text-slate-700 dark:text-slate-300">
                Login (kamida 3 belgi)
              </label>
              <input
                id="sec-setup-user"
                type="text"
                value={setupUsername}
                onChange={(e) => setSetupUsername(e.target.value)}
                placeholder="Masalan: admin"
                className="w-full px-3.5 py-2.5 rounded-xl border text-sm font-medium focus:outline-none focus:ring-2 focus:ring-brand-500/60"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="sec-setup-name" className="block text-xs font-bold text-slate-700 dark:text-slate-300">
                Ko&apos;rinadigan ism (ixtiyoriy)
              </label>
              <input
                id="sec-setup-name"
                type="text"
                value={setupDisplayName}
                onChange={(e) => setSetupDisplayName(e.target.value)}
                placeholder="Masalan: Nodirbek"
                className="w-full px-3.5 py-2.5 rounded-xl border text-sm font-medium focus:outline-none focus:ring-2 focus:ring-brand-500/60"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="sec-setup-pw" className="block text-xs font-bold text-slate-700 dark:text-slate-300">
                Parol (kamida 4 belgi)
              </label>
              <div className="relative">
                <input
                  id="sec-setup-pw"
                  type={showSetupPw ? 'text' : 'password'}
                  value={setupPassword}
                  onChange={(e) => setSetupPassword(e.target.value)}
                  placeholder="Yangi parol"
                  className="w-full pl-3.5 pr-10 py-2.5 rounded-xl border text-sm font-medium focus:outline-none focus:ring-2 focus:ring-brand-500/60"
                />
                <button
                  type="button"
                  onClick={() => setShowSetupPw((v) => !v)}
                  aria-label={showSetupPw ? 'Parolni yashirish' : "Parolni ko'rsatish"}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-muted-foreground hover:text-foreground"
                >
                  {showSetupPw ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
              {setupPassword && (
                <div className="space-y-1 pt-0.5">
                  <div className="grid grid-cols-4 gap-1">
                    {[1, 2, 3, 4].map((lvl) => (
                      <div
                        key={lvl}
                        className={`h-1 rounded-full ${
                          setupStrength.score >= lvl
                            ? setupStrength.barClass
                            : 'bg-slate-200 dark:bg-slate-700'
                        }`}
                      />
                    ))}
                  </div>
                  <p className={`text-[11px] font-medium ${setupStrength.textClass}`}>
                    {setupStrength.label}
                  </p>
                </div>
              )}
            </div>

            <div className="space-y-1.5">
              <label htmlFor="sec-setup-confirm" className="block text-xs font-bold text-slate-700 dark:text-slate-300">
                Parolni tasdiqlang
              </label>
              <input
                id="sec-setup-confirm"
                type={showSetupPw ? 'text' : 'password'}
                value={setupConfirm}
                onChange={(e) => setSetupConfirm(e.target.value)}
                placeholder="Parolni qayta kiriting"
                className="w-full px-3.5 py-2.5 rounded-xl border text-sm font-medium focus:outline-none focus:ring-2 focus:ring-brand-500/60"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="sec-setup-hint" className="block text-xs font-bold text-slate-700 dark:text-slate-300">
                Parol eslatmasi (ixtiyoriy)
              </label>
              <input
                id="sec-setup-hint"
                type="text"
                value={setupHint}
                onChange={(e) => setSetupHint(e.target.value)}
                placeholder="O'zingizga tushunarli eslatma"
                className="w-full px-3.5 py-2.5 rounded-xl border text-sm font-medium focus:outline-none focus:ring-2 focus:ring-brand-500/60"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="sec-setup-autolock" className="block text-xs font-bold text-slate-700 dark:text-slate-300">
                Avto-qulflash (harakatsizlikda)
              </label>
              <select
                id="sec-setup-autolock"
                value={setupAutoLock}
                onChange={(e) => setSetupAutoLock(Number(e.target.value) as AutoLockMinutes)}
                className="w-full px-3.5 py-2.5 rounded-xl border text-sm font-medium focus:outline-none focus:ring-2 focus:ring-brand-500/60"
              >
                {AUTO_LOCK_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <p className="text-[11px] text-muted-foreground max-w-md">
              Parol PBKDF2-SHA256 bilan xeshlanib saqlanadi. Yoqilgach sizga bir martalik <strong>tiklash kaliti</strong> beriladi.
            </p>
            <button
              type="submit"
              disabled={busy || !setupUsername.trim() || !setupPassword}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl font-bold text-sm text-white bg-brand-600 hover:bg-brand-700 disabled:opacity-50 transition-colors shadow-sm"
            >
              <ShieldCheck className="w-4 h-4" />
              {busy ? 'Saqlanmoqda...' : 'Himoyani yoqish'}
            </button>
          </div>
        </form>
      ) : (
        <div className="space-y-5">
          {/* Active status & Auto-lock */}
          <div className="p-4 rounded-2xl border border-emerald-300/60 dark:border-emerald-700/50 bg-emerald-50/40 dark:bg-emerald-950/20 flex flex-wrap items-center justify-between gap-4">
            <div className="space-y-0.5">
              <div className="text-sm font-bold text-foreground">
                Foydalanuvchi: {config.displayName}{' '}
                <span className="font-mono text-xs text-muted-foreground">({config.username})</span>
              </div>
              <div className="text-[11px] text-muted-foreground">
                Oxirgi yangilanish: {new Date(config.updatedAt).toLocaleString('uz-UZ')} · Tezkor qulflash:{' '}
                <kbd className="px-1.5 py-0.5 rounded bg-black/5 dark:bg-white/10 font-mono text-[10px]">
                  Ctrl+Shift+L
                </kbd>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <Timer className="w-4 h-4 text-muted-foreground" />
              <label htmlFor="sec-autolock-select" className="text-xs font-semibold text-muted-foreground">
                Avto-qulflash:
              </label>
              <select
                id="sec-autolock-select"
                value={config.autoLockMinutes}
                onChange={(e) => void setAutoLockMinutes(Number(e.target.value) as AutoLockMinutes)}
                className="px-2.5 py-1.5 rounded-lg border text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-brand-500/60"
              >
                {AUTO_LOCK_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Action buttons */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
            <button
              type="button"
              onClick={() => openPanel('password')}
              className={`flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl border text-xs font-bold transition-colors ${
                activePanel === 'password'
                  ? 'border-brand-500 bg-brand-500/15 text-brand-700 dark:text-brand-200'
                  : 'border-border/70 hover:bg-muted'
              }`}
            >
              <Lock className="w-3.5 h-3.5" />
              Parolni o&apos;zgartirish
            </button>
            <button
              type="button"
              onClick={() => openPanel('profile')}
              className={`flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl border text-xs font-bold transition-colors ${
                activePanel === 'profile'
                  ? 'border-brand-500 bg-brand-500/15 text-brand-700 dark:text-brand-200'
                  : 'border-border/70 hover:bg-muted'
              }`}
            >
              <UserCog className="w-3.5 h-3.5" />
              Login va eslatma
            </button>
            <button
              type="button"
              onClick={() => openPanel('recovery')}
              className={`flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl border text-xs font-bold transition-colors ${
                activePanel === 'recovery'
                  ? 'border-amber-500 bg-amber-500/15 text-amber-700 dark:text-amber-200'
                  : 'border-border/70 hover:bg-muted'
              }`}
            >
              <KeyRound className="w-3.5 h-3.5" />
              Yangi tiklash kaliti
            </button>
            <button
              type="button"
              onClick={() => openPanel('disable')}
              className={`flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl border text-xs font-bold transition-colors ${
                activePanel === 'disable'
                  ? 'border-rose-500 bg-rose-500/15 text-rose-700 dark:text-rose-200'
                  : 'border-rose-300/60 dark:border-rose-800/60 text-rose-600 dark:text-rose-400 hover:bg-rose-500/10'
              }`}
            >
              <ShieldOff className="w-3.5 h-3.5" />
              Himoyani o&apos;chirish
            </button>
          </div>

          {/* Inline Forms */}
          {activePanel === 'password' && (
            <form
              onSubmit={(e) => void handleChangePassword(e)}
              className="p-4 rounded-2xl border border-border/70 bg-white/30 dark:bg-white/5 space-y-3 max-w-xl"
            >
              <div className="text-sm font-bold">Parolni o&apos;zgartirish</div>
              <input
                type="password"
                value={curPassword}
                onChange={(e) => setCurPassword(e.target.value)}
                placeholder="Joriy parol"
                className="w-full px-3.5 py-2 rounded-xl border text-sm"
              />
              <input
                type="password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="Yangi parol (kamida 4 belgi)"
                className="w-full px-3.5 py-2 rounded-xl border text-sm"
              />
              {newPassword && (
                <p className={`text-[11px] font-medium ${changeStrength.textClass}`}>
                  Parol kuchi: {changeStrength.label}
                </p>
              )}
              <input
                type="password"
                value={confirmNewPassword}
                onChange={(e) => setConfirmNewPassword(e.target.value)}
                placeholder="Yangi parolni tasdiqlang"
                className="w-full px-3.5 py-2 rounded-xl border text-sm"
              />
              <div className="flex items-center gap-2 pt-1">
                <button
                  type="submit"
                  disabled={busy}
                  className="px-4 py-2 rounded-xl bg-brand-600 hover:bg-brand-700 text-white text-xs font-bold disabled:opacity-50"
                >
                  {busy ? 'Saqlanmoqda...' : 'Saqlash'}
                </button>
                <button
                  type="button"
                  onClick={resetPanel}
                  className="px-4 py-2 rounded-xl border text-xs font-semibold hover:bg-muted"
                >
                  Bekor qilish
                </button>
              </div>
            </form>
          )}

          {activePanel === 'profile' && (
            <form
              onSubmit={(e) => void handleUpdateProfile(e)}
              className="p-4 rounded-2xl border border-border/70 bg-white/30 dark:bg-white/5 space-y-3 max-w-xl"
            >
              <div className="text-sm font-bold">Login, ism va eslatmani yangilash</div>
              <input
                type="text"
                value={editUsername}
                onChange={(e) => setEditUsername(e.target.value)}
                placeholder="Login"
                className="w-full px-3.5 py-2 rounded-xl border text-sm"
              />
              <input
                type="text"
                value={editDisplayName}
                onChange={(e) => setEditDisplayName(e.target.value)}
                placeholder="Ko'rinadigan ism"
                className="w-full px-3.5 py-2 rounded-xl border text-sm"
              />
              <input
                type="text"
                value={editHint}
                onChange={(e) => setEditHint(e.target.value)}
                placeholder="Parol eslatmasi (ixtiyoriy)"
                className="w-full px-3.5 py-2 rounded-xl border text-sm"
              />
              <input
                type="password"
                value={curPassword}
                onChange={(e) => setCurPassword(e.target.value)}
                placeholder="Tasdiqlash uchun joriy parol"
                className="w-full px-3.5 py-2 rounded-xl border text-sm"
              />
              <div className="flex items-center gap-2 pt-1">
                <button
                  type="submit"
                  disabled={busy}
                  className="px-4 py-2 rounded-xl bg-brand-600 hover:bg-brand-700 text-white text-xs font-bold disabled:opacity-50"
                >
                  {busy ? 'Saqlanmoqda...' : 'Yangilash'}
                </button>
                <button
                  type="button"
                  onClick={resetPanel}
                  className="px-4 py-2 rounded-xl border text-xs font-semibold hover:bg-muted"
                >
                  Bekor qilish
                </button>
              </div>
            </form>
          )}

          {activePanel === 'recovery' && (
            <form
              onSubmit={(e) => void handleRegenerateRecovery(e)}
              className="p-4 rounded-2xl border border-amber-400/40 bg-amber-500/10 space-y-3 max-w-xl"
            >
              <div className="text-sm font-bold">Yangi tiklash kaliti yaratish</div>
              <p className="text-xs text-muted-foreground">
                Eski tiklash kaliti darhol bekor qilinadi va sizga yangi bir martalik kalit beriladi.
              </p>
              <input
                type="password"
                value={curPassword}
                onChange={(e) => setCurPassword(e.target.value)}
                placeholder="Tasdiqlash uchun joriy parol"
                className="w-full px-3.5 py-2 rounded-xl border text-sm"
              />
              <div className="flex items-center gap-2 pt-1">
                <button
                  type="submit"
                  disabled={busy}
                  className="px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold disabled:opacity-50"
                >
                  {busy ? 'Yaratilmoqda...' : 'Yangi kalit yaratish'}
                </button>
                <button
                  type="button"
                  onClick={resetPanel}
                  className="px-4 py-2 rounded-xl border text-xs font-semibold hover:bg-muted"
                >
                  Bekor qilish
                </button>
              </div>
            </form>
          )}

          {activePanel === 'disable' && (
            <form
              onSubmit={(e) => void handleDisable(e)}
              className="p-4 rounded-2xl border border-rose-400/40 bg-rose-500/10 space-y-3 max-w-xl"
            >
              <div className="text-sm font-bold text-rose-700 dark:text-rose-300">
                Login va parol himoyasini o&apos;chirish
              </div>
              <p className="text-xs text-muted-foreground">
                O&apos;chirilgandan keyin dastur parol so&apos;ramasdan ochiladi.
              </p>
              <input
                type="password"
                value={curPassword}
                onChange={(e) => setCurPassword(e.target.value)}
                placeholder="Tasdiqlash uchun joriy parol"
                className="w-full px-3.5 py-2 rounded-xl border text-sm"
              />
              <div className="flex items-center gap-2 pt-1">
                <button
                  type="submit"
                  disabled={busy}
                  className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold disabled:opacity-50"
                >
                  {busy ? "O'chirilmoqda..." : "Himoyani o'chirish"}
                </button>
                <button
                  type="button"
                  onClick={resetPanel}
                  className="px-4 py-2 rounded-xl border text-xs font-semibold hover:bg-muted"
                >
                  Bekor qilish
                </button>
              </div>
            </form>
          )}
        </div>
      )}

      <p className="text-[11px] text-muted-foreground mt-4">
        Eslatma: Ushbu himoya dastur interfeysiga ruxsatsiz kirishdan himoyalaydi va zaxira (Backup) fayllariga yozilmaydi. Kompyuter diskidagi <code>state.json</code> fayli alohida shifrlanmagan.
      </p>
    </section>
  );
}
