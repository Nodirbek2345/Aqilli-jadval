/**
 * Local cryptographic helpers for Aqlli Jadval app lock.
 * Uses Web Crypto API (PBKDF2-HMAC-SHA256) with per-secret random salt.
 * Plaintext passwords and recovery codes are never stored or logged.
 */

export const DEFAULT_PBKDF2_ITERATIONS = 150_000;
const SALT_BYTE_LEN = 16;
const DERIVED_KEY_BITS = 256;
const RECOVERY_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; // Excludes 0/O/1/I/L

export interface HashedSecret {
  alg: 'PBKDF2-SHA256';
  iterations: number;
  salt: string; // hex
  hash: string; // hex
}

export interface PasswordStrength {
  score: 0 | 1 | 2 | 3 | 4;
  label: string;
  barClass: string;
  textClass: string;
}

function bytesToHex(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.length; i++) {
    out += bytes[i].toString(16).padStart(2, '0');
  }
  return out;
}

function hexToBytes(hex: string): Uint8Array<ArrayBuffer> {
  const clean = hex.trim();
  if (clean.length % 2 !== 0 || !/^[0-9a-fA-F]*$/.test(clean)) {
    throw new Error('Invalid hex string');
  }
  const buf = new ArrayBuffer(clean.length / 2);
  const out = new Uint8Array(buf);
  for (let i = 0; i < out.length; i++) {
    out[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

function constantTimeEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a[i] ^ b[i];
  }
  return diff === 0;
}

function getSubtleCrypto(): SubtleCrypto {
  if (typeof globalThis === 'undefined' || !globalThis.crypto?.subtle) {
    throw new Error("Kriptografiya moduli (Web Crypto API) ushbu muhitda mavjud emas.");
  }
  return globalThis.crypto.subtle;
}

export function normalizeUsername(username: string): string {
  return username.trim().toLowerCase();
}

export function normalizeRecoveryCode(raw: string): string {
  return raw.toUpperCase().replace(/[^A-Z0-9]/g, '');
}

export function generateRecoveryCode(): string {
  const bytes = new Uint8Array(12);
  globalThis.crypto.getRandomValues(bytes);
  let chars = '';
  for (let i = 0; i < 12; i++) {
    chars += RECOVERY_ALPHABET[bytes[i] % RECOVERY_ALPHABET.length];
  }
  return `${chars.slice(0, 4)}-${chars.slice(4, 8)}-${chars.slice(8, 12)}`;
}

export async function hashSecret(
  secret: string,
  saltHex?: string,
  iterations: number = DEFAULT_PBKDF2_ITERATIONS
): Promise<HashedSecret> {
  const subtle = getSubtleCrypto();
  const saltBytes = saltHex
    ? hexToBytes(saltHex)
    : (() => {
        const buf = new ArrayBuffer(SALT_BYTE_LEN);
        const arr = new Uint8Array(buf);
        globalThis.crypto.getRandomValues(arr);
        return arr;
      })();

  const enc = new TextEncoder();
  const keyMaterial = await subtle.importKey(
    'raw',
    enc.encode(secret),
    'PBKDF2',
    false,
    ['deriveBits']
  );

  const derived = await subtle.deriveBits(
    {
      name: 'PBKDF2',
      hash: 'SHA-256',
      salt: saltBytes,
      iterations,
    },
    keyMaterial,
    DERIVED_KEY_BITS
  );

  return {
    alg: 'PBKDF2-SHA256',
    iterations,
    salt: bytesToHex(saltBytes),
    hash: bytesToHex(new Uint8Array(derived)),
  };
}

export async function verifySecret(secret: string, record: HashedSecret): Promise<boolean> {
  if (!record || record.alg !== 'PBKDF2-SHA256' || !record.salt || !record.hash) {
    return false;
  }
  try {
    const candidate = await hashSecret(secret, record.salt, record.iterations || DEFAULT_PBKDF2_ITERATIONS);
    return constantTimeEqual(hexToBytes(candidate.hash), hexToBytes(record.hash));
  } catch {
    return false;
  }
}

export function isValidHashedSecret(value: unknown): value is HashedSecret {
  if (!value || typeof value !== 'object') return false;
  const v = value as Record<string, unknown>;
  return (
    v.alg === 'PBKDF2-SHA256' &&
    typeof v.iterations === 'number' &&
    Number.isFinite(v.iterations) &&
    v.iterations >= 10_000 &&
    typeof v.salt === 'string' &&
    /^[0-9a-f]{16,}$/i.test(v.salt) &&
    typeof v.hash === 'string' &&
    /^[0-9a-f]{32,}$/i.test(v.hash)
  );
}

export function evaluatePasswordStrength(password: string): PasswordStrength {
  if (!password) {
    return { score: 0, label: '', barClass: 'bg-slate-300', textClass: 'text-muted-foreground' };
  }
  let points = 0;
  if (password.length >= 4) points += 1;
  if (password.length >= 8) points += 1;
  if (password.length >= 12) points += 1;
  if (/[A-Z]/.test(password) && /[a-z]/.test(password)) points += 1;
  if (/\d/.test(password)) points += 1;
  if (/[^A-Za-z0-9]/.test(password)) points += 1;

  if (password.length < 4) {
    return { score: 1, label: 'Juda qisqa (kamida 4 belgi)', barClass: 'bg-red-500', textClass: 'text-red-600 dark:text-red-400' };
  }
  if (points <= 2) {
    return { score: 2, label: 'Zaif', barClass: 'bg-amber-500', textClass: 'text-amber-600 dark:text-amber-400' };
  }
  if (points <= 4) {
    return { score: 3, label: "O'rtacha", barClass: 'bg-blue-500', textClass: 'text-blue-600 dark:text-blue-400' };
  }
  return { score: 4, label: 'Kuchli', barClass: 'bg-emerald-500', textClass: 'text-emerald-600 dark:text-emerald-400' };
}
