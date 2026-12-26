import { invoke } from '@tauri-apps/api/core';
import { create } from 'zustand';
import {
  generateRecoveryCode,
  hashSecret,
  isValidHashedSecret,
  normalizeRecoveryCode,
  normalizeUsername,
  verifySecret,
  type HashedSecret,
} from '../lib/authCrypto';
import { isTauriRuntime } from '../lib/persistenceBridge';

const LOCAL_AUTH_KEY = 'aqilli-jadval-auth';
const MAX_FAILED_BEFORE_LOCKOUT = 5;
const BASE_LOCKOUT_MS = 30 * 1000; // 30s
const MAX_LOCKOUT_MS = 5 * 60 * 1000; // 5 daqiqa

export type AutoLockMinutes = 0 | 5 | 15 | 30 | 60;

export const AUTO_LOCK_OPTIONS: { value: AutoLockMinutes; label: string }[] = [
  { value: 0, label: "O'chirilgan" },
  { value: 5, label: '5 daqiqa' },
  { value: 15, label: '15 daqiqa' },
  { value: 30, label: '30 daqiqa' },
  { value: 60, label: '60 daqiqa' },
];

export interface AuthConfig {
  version: 1;
  enabled: boolean;
  username: string; // normalized display input trimmed
  displayName: string;
  passwordHash: HashedSecret;
  recoveryHash: HashedSecret;
  hint: string;
  autoLockMinutes: AutoLockMinutes;
  failedAttempts: number;
  lockedUntilMs: number;
  updatedAt: string;
  recoveryUsedCount: number;
}

export interface UnlockResult {
  ok: boolean;
  error?: string;
  remainingSeconds?: number;
  remainingAttempts?: number;
}

export interface SetupResult {
  ok: boolean;
  error?: string;
  recoveryCode?: string;
}

export interface ActionResult {
  ok: boolean;
  error?: string;
}

function normalizeAutoLock(val: unknown): AutoLockMinutes {
  if (val === 5 || val === 15 || val === 30 || val === 60) return val;
  return 0;
}

function parseAuthConfig(raw: string | null | undefined): AuthConfig | null {
  if (!raw) return null;
  try {
    const obj = JSON.parse(raw) as Record<string, unknown>;
    if (!obj || typeof obj !== 'object') return null;
    if (obj.enabled !== true) return null;
    if (typeof obj.username !== 'string' || !obj.username.trim()) return null;
    if (!isValidHashedSecret(obj.passwordHash) || !isValidHashedSecret(obj.recoveryHash)) {
      return null;
    }
    return {
      version: 1,
      enabled: true,
      username: obj.username.trim(),
      displayName:
        typeof obj.displayName === 'string' && obj.displayName.trim()
          ? obj.displayName.trim()
          : obj.username.trim(),
      passwordHash: obj.passwordHash,
      recoveryHash: obj.recoveryHash,
      hint: typeof obj.hint === 'string' ? obj.hint.trim().slice(0, 120) : '',
      autoLockMinutes: normalizeAutoLock(obj.autoLockMinutes),
      failedAttempts:
        typeof obj.failedAttempts === 'number' && Number.isFinite(obj.failedAttempts) && obj.failedAttempts >= 0
          ? Math.floor(obj.failedAttempts)
          : 0,
      lockedUntilMs:
        typeof obj.lockedUntilMs === 'number' && Number.isFinite(obj.lockedUntilMs) && obj.lockedUntilMs >= 0
          ? obj.lockedUntilMs
          : 0,
      updatedAt: typeof obj.updatedAt === 'string' ? obj.updatedAt : new Date().toISOString(),
      recoveryUsedCount:
        typeof obj.recoveryUsedCount === 'number' && Number.isFinite(obj.recoveryUsedCount)
          ? Math.max(0, Math.floor(obj.recoveryUsedCount))
          : 0,
    };
  } catch {
    return null;
  }
}

function readLocalAuth(): AuthConfig | null {
  if (typeof window === 'undefined') return null;
  try {
    return parseAuthConfig(localStorage.getItem(LOCAL_AUTH_KEY));
  } catch {
    return null;
  }
}

function writeLocalAuth(config: AuthConfig | null): void {
  if (typeof window === 'undefined') return;
  try {
    if (config) {
      localStorage.setItem(LOCAL_AUTH_KEY, JSON.stringify(config));
    } else {
      localStorage.removeItem(LOCAL_AUTH_KEY);
    }
  } catch {
    // Ignore storage quota issues; Tauri disk storage is primary.
  }
}

async function persistAuth(config: AuthConfig | null): Promise<void> {
  writeLocalAuth(config);
  if (!isTauriRuntime()) return;
  if (config) {
    await invoke('save_auth_config', { configJson: JSON.stringify(config) });
  } else {
    await invoke('clear_auth_config');
  }
}

function validateUsername(raw: string): string | null {
  const clean = raw.trim();
  if (clean.length < 3) return "Login kamida 3 ta belgidan iborat bo'lishi kerak.";
  if (clean.length > 40) return "Login 40 ta belgidan oshmasligi kerak.";
  return null;
}

function validatePassword(raw: string): string | null {
  if (raw.length < 4) return "Parol kamida 4 ta belgidan iborat bo'lishi kerak.";
  if (raw.length > 128) return "Parol 128 ta belgidan oshmasligi kerak.";
  return null;
}

// Synchronous cache-first read prevents any flash of private schedule data before LockScreen renders.
const initialCachedConfig = readLocalAuth();

export interface RecoveryNotice {
  code: string;
  username: string;
  reason: 'setup' | 'reset' | 'regenerate';
}

interface AuthState {
  config: AuthConfig | null;
  isLocked: boolean;
  hydrated: boolean;
  pendingRecoveryNotice: RecoveryNotice | null;
  hydrate: () => Promise<void>;
  dismissRecoveryNotice: () => void;
  setupLock: (params: {
    username: string;
    displayName?: string;
    password: string;
    hint?: string;
    autoLockMinutes?: AutoLockMinutes;
  }) => Promise<SetupResult>;
  unlock: (username: string, password: string) => Promise<UnlockResult>;
  resetWithRecoveryCode: (recoveryCode: string, newPassword: string, newHint?: string) => Promise<SetupResult>;
  changePassword: (params: {
    currentPassword: string;
    newPassword: string;
    hint?: string;
  }) => Promise<ActionResult>;
  updateCredentials: (params: {
    currentPassword: string;
    username: string;
    displayName: string;
    hint: string;
  }) => Promise<ActionResult>;
  setAutoLockMinutes: (minutes: AutoLockMinutes) => Promise<void>;
  regenerateRecoveryCode: (currentPassword: string) => Promise<SetupResult>;
  disableLock: (currentPassword: string) => Promise<ActionResult>;
  lockNow: () => void;
}

export const useAuthStore = create<AuthState>((set, get) => ({
  config: initialCachedConfig,
  isLocked: Boolean(initialCachedConfig?.enabled),
  hydrated: !isTauriRuntime(),
  pendingRecoveryNotice: null,

  dismissRecoveryNotice: () => set({ pendingRecoveryNotice: null }),

  hydrate: async () => {
    if (!isTauriRuntime()) {
      const local = readLocalAuth();
      set({ config: local, isLocked: Boolean(local?.enabled), hydrated: true });
      return;
    }
    try {
      const rawDisk = await invoke<string | null>('load_auth_config');
      const diskCfg = parseAuthConfig(rawDisk);
      if (diskCfg) {
        writeLocalAuth(diskCfg);
        set((cur) => ({
          config: diskCfg,
          // Keep current unlock state if user already authenticated during boot; otherwise lock.
          isLocked: cur.hydrated ? cur.isLocked && diskCfg.enabled : true,
          hydrated: true,
        }));
      } else {
        const local = readLocalAuth();
        if (local) {
          // Promote existing localStorage auth config atomically to disk auth.json.
          await invoke('save_auth_config', { configJson: JSON.stringify(local) }).catch(() => {});
          set((cur) => ({
            config: local,
            isLocked: cur.hydrated ? cur.isLocked && local.enabled : true,
            hydrated: true,
          }));
        } else {
          set({ config: null, isLocked: false, hydrated: true });
        }
      }
    } catch {
      const local = readLocalAuth();
      set({ config: local, isLocked: Boolean(local?.enabled), hydrated: true });
    }
  },

  setupLock: async ({ username, displayName, password, hint = '', autoLockMinutes = 15 }) => {
    const uErr = validateUsername(username);
    if (uErr) return { ok: false, error: uErr };
    const pErr = validatePassword(password);
    if (pErr) return { ok: false, error: pErr };

    try {
      const recoveryCode = generateRecoveryCode();
      const [passwordHash, recoveryHash] = await Promise.all([
        hashSecret(password),
        hashSecret(normalizeRecoveryCode(recoveryCode)),
      ]);
      const cleanUser = username.trim();
      const cfg: AuthConfig = {
        version: 1,
        enabled: true,
        username: cleanUser,
        displayName: displayName?.trim() || cleanUser,
        passwordHash,
        recoveryHash,
        hint: hint.trim().slice(0, 120),
        autoLockMinutes: normalizeAutoLock(autoLockMinutes),
        failedAttempts: 0,
        lockedUntilMs: 0,
        updatedAt: new Date().toISOString(),
        recoveryUsedCount: 0,
      };
      await persistAuth(cfg);
      set({
        config: cfg,
        isLocked: false,
        pendingRecoveryNotice: { code: recoveryCode, username: cfg.username, reason: 'setup' },
      });
      return { ok: true, recoveryCode };
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : "Himoyani yoqishda xatolik yuz berdi.",
      };
    }
  },

  unlock: async (username, password) => {
    const cfg = get().config;
    if (!cfg || !cfg.enabled) {
      set({ isLocked: false });
      return { ok: true };
    }

    const now = Date.now();
    if (cfg.lockedUntilMs > now) {
      const remainingSeconds = Math.ceil((cfg.lockedUntilMs - now) / 1000);
      return {
        ok: false,
        error: `Ko'p noto'g'ri urinish. ${remainingSeconds} soniyadan keyin qayta urinib ko'ring.`,
        remainingSeconds,
      };
    }

    const usernameMatch = normalizeUsername(username) === normalizeUsername(cfg.username);
    const passwordMatch = await verifySecret(password, cfg.passwordHash);

    if (usernameMatch && passwordMatch) {
      const cleanCfg: AuthConfig = {
        ...cfg,
        failedAttempts: 0,
        lockedUntilMs: 0,
      };
      if (cfg.failedAttempts > 0 || cfg.lockedUntilMs > 0) {
        await persistAuth(cleanCfg).catch(() => {});
      }
      set({ config: cleanCfg, isLocked: false });
      return { ok: true };
    }

    const nextFailures = cfg.failedAttempts + 1;
    let lockedUntilMs = 0;
    let remainingSeconds: number | undefined;
    let remainingAttempts: number | undefined;
    let error = "Login yoki parol noto'g'ri.";

    if (nextFailures >= MAX_FAILED_BEFORE_LOCKOUT) {
      const tier = Math.max(0, nextFailures - MAX_FAILED_BEFORE_LOCKOUT);
      const waitMs = Math.min(MAX_LOCKOUT_MS, BASE_LOCKOUT_MS * Math.pow(2, tier));
      lockedUntilMs = now + waitMs;
      remainingSeconds = Math.ceil(waitMs / 1000);
      error = `Ko'p noto'g'ri urinish. Himoya ${remainingSeconds} soniyaga qulflandi.`;
    } else {
      remainingAttempts = MAX_FAILED_BEFORE_LOCKOUT - nextFailures;
      error = `Login yoki parol noto'g'ri. Qolgan urinishlar: ${remainingAttempts} ta.`;
    }

    const updated: AuthConfig = { ...cfg, failedAttempts: nextFailures, lockedUntilMs };
    await persistAuth(updated).catch(() => {});
    set({ config: updated });
    return { ok: false, error, remainingSeconds, remainingAttempts };
  },

  resetWithRecoveryCode: async (recoveryCode, newPassword, newHint) => {
    const cfg = get().config;
    if (!cfg || !cfg.enabled) {
      return { ok: false, error: 'Himoya faol emas.' };
    }
    const now = Date.now();
    if (cfg.lockedUntilMs > now) {
      const remainingSeconds = Math.ceil((cfg.lockedUntilMs - now) / 1000);
      return {
        ok: false,
        error: `Ko'p noto'g'ri urinish. ${remainingSeconds} soniyadan keyin qayta urinib ko'ring.`,
      };
    }
    const cleanCode = normalizeRecoveryCode(recoveryCode);
    if (cleanCode.length < 8) {
      return { ok: false, error: "Tiklash kalitini to'liq kiriting (masalan: XXXX-XXXX-XXXX)." };
    }
    const pErr = validatePassword(newPassword);
    if (pErr) return { ok: false, error: pErr };

    const valid = await verifySecret(cleanCode, cfg.recoveryHash);
    if (!valid) {
      const nextFailures = cfg.failedAttempts + 1;
      const lockedUntilMs =
        nextFailures >= MAX_FAILED_BEFORE_LOCKOUT
          ? now + Math.min(MAX_LOCKOUT_MS, BASE_LOCKOUT_MS * Math.pow(2, nextFailures - MAX_FAILED_BEFORE_LOCKOUT))
          : 0;
      const failedCfg: AuthConfig = { ...cfg, failedAttempts: nextFailures, lockedUntilMs };
      await persistAuth(failedCfg).catch(() => {});
      set({ config: failedCfg });
      return {
        ok: false,
        error:
          lockedUntilMs > now
            ? `Ko'p noto'g'ri urinish. Himoya ${Math.ceil((lockedUntilMs - now) / 1000)} soniyaga qulflandi.`
            : "Tiklash kaliti noto'g'ri.",
      };
    }

    try {
      // Rotate recovery code on every reset (single-use safety).
      const nextRecoveryCode = generateRecoveryCode();
      const [passwordHash, recoveryHash] = await Promise.all([
        hashSecret(newPassword),
        hashSecret(normalizeRecoveryCode(nextRecoveryCode)),
      ]);
      const updated: AuthConfig = {
        ...cfg,
        passwordHash,
        recoveryHash,
        hint: newHint !== undefined ? newHint.trim().slice(0, 120) : cfg.hint,
        failedAttempts: 0,
        lockedUntilMs: 0,
        updatedAt: new Date().toISOString(),
        recoveryUsedCount: cfg.recoveryUsedCount + 1,
      };
      await persistAuth(updated);
      set({
        config: updated,
        isLocked: false,
        pendingRecoveryNotice: { code: nextRecoveryCode, username: updated.username, reason: 'reset' },
      });
      return { ok: true, recoveryCode: nextRecoveryCode };
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : 'Parolni tiklashda xatolik yuz berdi.',
      };
    }
  },

  changePassword: async ({ currentPassword, newPassword, hint }) => {
    const cfg = get().config;
    if (!cfg) return { ok: false, error: 'Himoya faol emas.' };
    const pErr = validatePassword(newPassword);
    if (pErr) return { ok: false, error: pErr };
    const valid = await verifySecret(currentPassword, cfg.passwordHash);
    if (!valid) return { ok: false, error: "Joriy parol noto'g'ri." };

    try {
      const passwordHash = await hashSecret(newPassword);
      const updated: AuthConfig = {
        ...cfg,
        passwordHash,
        hint: hint !== undefined ? hint.trim().slice(0, 120) : cfg.hint,
        failedAttempts: 0,
        lockedUntilMs: 0,
        updatedAt: new Date().toISOString(),
      };
      await persistAuth(updated);
      set({ config: updated });
      return { ok: true };
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : "Parolni o'zgartirishda xatolik yuz berdi.",
      };
    }
  },

  updateCredentials: async ({ currentPassword, username, displayName, hint }) => {
    const cfg = get().config;
    if (!cfg) return { ok: false, error: 'Himoya faol emas.' };
    const uErr = validateUsername(username);
    if (uErr) return { ok: false, error: uErr };
    const valid = await verifySecret(currentPassword, cfg.passwordHash);
    if (!valid) return { ok: false, error: "Joriy parol noto'g'ri." };

    try {
      const cleanUser = username.trim();
      const updated: AuthConfig = {
        ...cfg,
        username: cleanUser,
        displayName: displayName.trim() || cleanUser,
        hint: hint.trim().slice(0, 120),
        updatedAt: new Date().toISOString(),
      };
      await persistAuth(updated);
      set({ config: updated });
      return { ok: true };
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : "Ma'lumotlarni yangilashda xatolik yuz berdi.",
      };
    }
  },

  setAutoLockMinutes: async (minutes) => {
    const cfg = get().config;
    if (!cfg) return;
    const updated: AuthConfig = {
      ...cfg,
      autoLockMinutes: normalizeAutoLock(minutes),
      updatedAt: new Date().toISOString(),
    };
    await persistAuth(updated).catch(() => {});
    set({ config: updated });
  },

  regenerateRecoveryCode: async (currentPassword) => {
    const cfg = get().config;
    if (!cfg) return { ok: false, error: 'Himoya faol emas.' };
    const valid = await verifySecret(currentPassword, cfg.passwordHash);
    if (!valid) return { ok: false, error: "Joriy parol noto'g'ri." };

    try {
      const recoveryCode = generateRecoveryCode();
      const recoveryHash = await hashSecret(normalizeRecoveryCode(recoveryCode));
      const updated: AuthConfig = {
        ...cfg,
        recoveryHash,
        updatedAt: new Date().toISOString(),
      };
      await persistAuth(updated);
      set({
        config: updated,
        pendingRecoveryNotice: { code: recoveryCode, username: updated.username, reason: 'regenerate' },
      });
      return { ok: true, recoveryCode };
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : 'Yangi kalit yaratishda xatolik yuz berdi.',
      };
    }
  },

  disableLock: async (currentPassword) => {
    const cfg = get().config;
    if (!cfg) return { ok: true };
    const valid = await verifySecret(currentPassword, cfg.passwordHash);
    if (!valid) return { ok: false, error: "Joriy parol noto'g'ri." };

    try {
      await persistAuth(null);
      set({ config: null, isLocked: false });
      return { ok: true };
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : "Himoyani o'chirishda xatolik yuz berdi.",
      };
    }
  },

  lockNow: () => {
    const cfg = get().config;
    if (!cfg || !cfg.enabled) return;
    set({ isLocked: true });
  },
}));
