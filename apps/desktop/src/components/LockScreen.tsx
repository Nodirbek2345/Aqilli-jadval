import { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Eye,
  EyeOff,
  Gem,
  HelpCircle,
  KeyRound,
  Lock,
  Moon,
  ShieldAlert,
  Sun,
  User,
} from 'lucide-react';
import { evaluatePasswordStrength } from '../lib/authCrypto';
import { useAuthStore } from '../stores/useAuthStore';
import { useDataStore } from '../stores/useDataStore';
import { useThemeStore } from '../stores/useThemeStore';
// @ts-ignore
import Logo from '../assets/logo.jpg';

export function LockScreen() {
  const config = useAuthStore((s) => s.config);
  const unlock = useAuthStore((s) => s.unlock);
  const resetWithRecoveryCode = useAuthStore((s) => s.resetWithRecoveryCode);
  const institutionName = useDataStore((s) => s.institutionName);
  const theme = useThemeStore((s) => s.theme);
  const toggleTheme = useThemeStore((s) => s.toggleTheme);

  const [mode, setMode] = useState<'login' | 'recover'>('login');
  const [username, setUsername] = useState(config?.username || '');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showHint, setShowHint] = useState(false);
  const [capsLock, setCapsLock] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [shakeKey, setShakeKey] = useState(0);

  // Recovery form state
  const [recoveryCode, setRecoveryCode] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [newHint, setNewHint] = useState(config?.hint || '');
  const [cooldownLeft, setCooldownLeft] = useState(0);

  const passwordInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (config?.username && !username) {
      setUsername(config.username);
    }
  }, [config?.username, username]);

  // Autofocus password when username is already pre-filled so entering takes only password + Enter.
  useEffect(() => {
    if (mode === 'login') {
      const t = setTimeout(() => passwordInputRef.current?.focus(), 60);
      return () => clearTimeout(t);
    }
  }, [mode]);

  // Live brute-force cooldown countdown
  useEffect(() => {
    const updateTimer = () => {
      const until = config?.lockedUntilMs || 0;
      const secs = until > Date.now() ? Math.ceil((until - Date.now()) / 1000) : 0;
      setCooldownLeft(secs);
    };
    updateTimer();
    if (!config?.lockedUntilMs || config.lockedUntilMs <= Date.now()) return;
    const id = setInterval(updateTimer, 500);
    return () => clearInterval(id);
  }, [config?.lockedUntilMs]);

  const strength = evaluatePasswordStrength(newPassword);

  const handleKeyModifiers = (e: React.KeyboardEvent) => {
    if (typeof e.getModifierState === 'function') {
      setCapsLock(e.getModifierState('CapsLock'));
    }
  };

  const triggerShake = () => setShakeKey((k) => k + 1);

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy || cooldownLeft > 0) return;
    if (!username.trim() || !password) {
      setError('Login va parolni kiriting.');
      triggerShake();
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await unlock(username, password);
      if (!res.ok) {
        setError(res.error || "Login yoki parol noto'g'ri.");
        setPassword('');
        triggerShake();
        passwordInputRef.current?.focus();
      }
    } finally {
      setBusy(false);
    }
  };

  const handleRecoverSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy || cooldownLeft > 0) return;
    if (!recoveryCode.trim()) {
      setError('Tiklash kalitini kiriting.');
      triggerShake();
      return;
    }
    if (newPassword.length < 4) {
      setError("Yangi parol kamida 4 ta belgidan iborat bo'lishi kerak.");
      triggerShake();
      return;
    }
    if (newPassword !== confirmPassword) {
      setError('Yangi parollar bir-biriga mos kelmadi.');
      triggerShake();
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await resetWithRecoveryCode(recoveryCode, newPassword, newHint);
      if (!res.ok) {
        setError(res.error || "Tiklash kaliti noto'g'ri.");
        triggerShake();
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[9990] flex flex-col items-center justify-center p-4 sm:p-6 app-glass-canvas overflow-y-auto select-none"
      role="dialog"
      aria-modal="true"
      aria-label="Aqlli Jadval — Kirish"
    >
      {/* Top-right theme switcher */}
      <button
        type="button"
        onClick={toggleTheme}
        title="Mavzuni almashtirish"
        aria-label="Mavzuni almashtirish"
        className="fixed top-4 right-4 p-2.5 rounded-xl glass-panel text-foreground hover:opacity-90 transition-opacity"
      >
        {theme === 'light' ? (
          <Sun className="w-4 h-4 text-amber-500" />
        ) : theme === 'dark' ? (
          <Moon className="w-4 h-4 text-indigo-300" />
        ) : (
          <Gem className="w-4 h-4 text-sky-700" />
        )}
      </button>

      <div
        key={shakeKey}
        className={`w-full max-w-[400px] glass-modal rounded-3xl p-7 sm:p-8 space-y-6 ${
          shakeKey > 0 ? 'auth-shake' : ''
        }`}
      >
        {/* Brand Header */}
        <div className="flex flex-col items-center text-center">
          <div className="relative mb-3">
            <img
              src={Logo}
              alt="Aqlli Jadval"
              width={56}
              height={56}
              className="w-14 h-14 rounded-2xl object-cover shadow-md border border-white/50"
            />
            <span className="absolute -bottom-1 -right-1 w-6 h-6 rounded-full bg-brand-600 text-white flex items-center justify-center shadow-sm border-2 border-white dark:border-slate-900">
              {mode === 'login' ? <Lock className="w-3 h-3" /> : <KeyRound className="w-3 h-3" />}
            </span>
          </div>
          <h1 className="text-xl font-extrabold tracking-tight text-foreground">
            {mode === 'login'
              ? config?.displayName
                ? `Xush kelibsiz, ${config.displayName}!`
                : 'Aqlli Jadval'
              : 'Parolni tiklash'}
          </h1>
          <p className="text-xs text-muted-foreground mt-1">
            {mode === 'login'
              ? institutionName || 'Davom etish uchun login va parolni kiriting'
              : 'Bir martalik tiklash kaliti orqali yangi parol o‘rnating'}
          </p>
        </div>

        {/* Error / Cooldown alert */}
        {(error || cooldownLeft > 0) && (
          <div className="rounded-xl border border-rose-400/50 bg-rose-500/10 px-3.5 py-2.5 flex items-start gap-2 text-xs text-rose-700 dark:text-rose-200">
            <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
            <span>
              {cooldownLeft > 0
                ? `Ko'p noto'g'ri urinish. Qayta urinish uchun ${cooldownLeft} soniya kuting.`
                : error}
            </span>
          </div>
        )}

        {mode === 'login' ? (
          <form onSubmit={(e) => void handleLoginSubmit(e)} className="space-y-4">
            <div className="space-y-1.5">
              <label htmlFor="auth-login-user" className="block text-xs font-bold text-foreground/85">
                Login
              </label>
              <div className="relative">
                <User className="w-4 h-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="auth-login-user"
                  type="text"
                  value={username}
                  onChange={(e) => {
                    setUsername(e.target.value);
                    if (error) setError(null);
                  }}
                  autoComplete="username"
                  placeholder="Loginni kiriting"
                  className="w-full pl-9 pr-3.5 py-2.5 rounded-xl border text-sm font-medium focus:outline-none focus:ring-2 focus:ring-brand-500/60"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="auth-login-pass" className="block text-xs font-bold text-foreground/85">
                Parol
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  ref={passwordInputRef}
                  id="auth-login-pass"
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => {
                    setPassword(e.target.value);
                    if (error) setError(null);
                  }}
                  onKeyDown={handleKeyModifiers}
                  onKeyUp={handleKeyModifiers}
                  autoComplete="current-password"
                  placeholder="Parolni kiriting"
                  className="w-full pl-9 pr-10 py-2.5 rounded-xl border text-sm font-medium focus:outline-none focus:ring-2 focus:ring-brand-500/60"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  aria-label={showPassword ? 'Parolni yashirish' : "Parolni ko'rsatish"}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded-lg text-muted-foreground hover:text-foreground"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
              {capsLock && (
                <p className="text-[11px] font-medium text-amber-600 dark:text-amber-400">
                  Caps Lock yoqilgan!
                </p>
              )}
            </div>

            <button
              type="submit"
              disabled={busy || cooldownLeft > 0}
              className="w-full py-2.5 rounded-xl font-bold text-sm text-white bg-brand-600 hover:bg-brand-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors shadow-sm"
            >
              {busy
                ? 'Tekshirilmoqda...'
                : cooldownLeft > 0
                  ? `Kuting (${cooldownLeft}s)`
                  : 'Kirish'}
            </button>

            <div className="flex items-center justify-between gap-2 pt-1 text-xs">
              {config?.hint ? (
                <button
                  type="button"
                  onClick={() => setShowHint((v) => !v)}
                  className="inline-flex items-center gap-1 text-muted-foreground hover:text-foreground font-medium"
                >
                  <HelpCircle className="w-3.5 h-3.5" />
                  Eslatma
                </button>
              ) : (
                <span />
              )}
              <button
                type="button"
                onClick={() => {
                  setMode('recover');
                  setError(null);
                  setShowHint(false);
                }}
                className="text-brand-600 dark:text-brand-400 hover:underline font-semibold"
              >
                Parolni unutdingizmi?
              </button>
            </div>

            {showHint && config?.hint && (
              <div className="rounded-xl bg-sky-500/10 border border-sky-400/30 px-3 py-2 text-xs text-sky-900 dark:text-sky-200">
                <strong>Parol eslatmasi:</strong> {config.hint}
              </div>
            )}
          </form>
        ) : (
          <form onSubmit={(e) => void handleRecoverSubmit(e)} className="space-y-4">
            <div className="space-y-1.5">
              <label htmlFor="auth-recover-code" className="block text-xs font-bold text-foreground/85">
                Tiklash kaliti
              </label>
              <input
                id="auth-recover-code"
                type="text"
                value={recoveryCode}
                onChange={(e) => {
                  setRecoveryCode(e.target.value.toUpperCase());
                  if (error) setError(null);
                }}
                placeholder="XXXX-XXXX-XXXX"
                className="w-full px-3.5 py-2.5 rounded-xl border text-sm font-mono font-bold tracking-wider text-center focus:outline-none focus:ring-2 focus:ring-brand-500/60"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="auth-recover-pass" className="block text-xs font-bold text-foreground/85">
                Yangi parol
              </label>
              <input
                id="auth-recover-pass"
                type="password"
                value={newPassword}
                onChange={(e) => {
                  setNewPassword(e.target.value);
                  if (error) setError(null);
                }}
                placeholder="Kamida 4 ta belgi"
                className="w-full px-3.5 py-2.5 rounded-xl border text-sm font-medium focus:outline-none focus:ring-2 focus:ring-brand-500/60"
              />
              {newPassword && (
                <div className="space-y-1">
                  <div className="grid grid-cols-4 gap-1">
                    {[1, 2, 3, 4].map((lvl) => (
                      <div
                        key={lvl}
                        className={`h-1 rounded-full ${
                          strength.score >= lvl ? strength.barClass : 'bg-slate-200 dark:bg-slate-700'
                        }`}
                      />
                    ))}
                  </div>
                  <p className={`text-[11px] font-medium ${strength.textClass}`}>{strength.label}</p>
                </div>
              )}
            </div>

            <div className="space-y-1.5">
              <label htmlFor="auth-recover-confirm" className="block text-xs font-bold text-foreground/85">
                Yangi parolni tasdiqlang
              </label>
              <input
                id="auth-recover-confirm"
                type="password"
                value={confirmPassword}
                onChange={(e) => {
                  setConfirmPassword(e.target.value);
                  if (error) setError(null);
                }}
                placeholder="Yangi parolni qayta kiriting"
                className="w-full px-3.5 py-2.5 rounded-xl border text-sm font-medium focus:outline-none focus:ring-2 focus:ring-brand-500/60"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="auth-recover-hint" className="block text-xs font-bold text-foreground/85">
                Yangi eslatma (ixtiyoriy)
              </label>
              <input
                id="auth-recover-hint"
                type="text"
                value={newHint}
                onChange={(e) => setNewHint(e.target.value)}
                placeholder="Parolni eslatuvchi so'z"
                className="w-full px-3.5 py-2 rounded-xl border text-xs focus:outline-none focus:ring-2 focus:ring-brand-500/60"
              />
            </div>

            <button
              type="submit"
              disabled={busy || cooldownLeft > 0}
              className="w-full py-2.5 rounded-xl font-bold text-sm text-white bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors shadow-sm"
            >
              {busy ? 'Tiklanmoqda...' : 'Parolni tiklash va kirish'}
            </button>

            <button
              type="button"
              onClick={() => {
                setMode('login');
                setError(null);
              }}
              className="w-full py-1.5 text-xs font-semibold text-muted-foreground hover:text-foreground inline-flex items-center justify-center gap-1"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              Kirish oynasiga qaytish
            </button>
          </form>
        )}

        <p className="text-[10.5px] text-center text-muted-foreground/80 pt-1 border-t border-border/40">
          Aqlli Jadval · Dasturchi: <strong className="text-foreground/85">Bekmurodov Nodirbek</strong>
        </p>
      </div>
    </div>
  );
}
