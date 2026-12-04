import crypto from 'node:crypto';
import { HttpApiError } from './errors';

export function randomId(): string {
  return crypto.randomUUID();
}

export function randomCode(bytes = 6): string {
  return crypto.randomBytes(bytes).toString('base64url');
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  const [salt, hashHex] = stored.split(':');
  if (!salt || !hashHex) return false;
  const expected = Buffer.from(hashHex, 'hex');
  const actual = crypto.scryptSync(password, salt, 64);
  if (expected.length !== actual.length) return false;
  return crypto.timingSafeEqual(expected, actual);
}

export function slugify(input: string): string {
  const base = input
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 34);
  return base.length >= 3 ? base : `kantor-${randomCode(3).toLowerCase().replace(/[^a-z0-9]/g, 'a')}`;
}

/** Tiny in-memory fixed-window rate limiter for auth & guest password endpoints. */
const buckets = new Map<string, { count: number; resetAt: number }>();

export function assertRateLimit(key: string, maxRequests: number, windowMs: number): void {
  const now = Date.now();
  const current = buckets.get(key);
  if (!current || now > current.resetAt) {
    buckets.set(key, { count: 1, resetAt: now + windowMs });
    return;
  }
  current.count += 1;
  if (current.count > maxRequests) {
    throw new HttpApiError(429, 'FORBIDDEN', 'Terlalu banyak percobaan. Coba lagi sebentar.');
  }
}

export function safeRelativeRedirect(input: string | undefined, fallback = '/dashboard'): string {
  if (!input) return fallback;
  if (!input.startsWith('/') || input.startsWith('//') || input.includes('\\')) {
    return fallback;
  }
  return input;
}
