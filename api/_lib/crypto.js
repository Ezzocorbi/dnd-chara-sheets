import { EncryptJWT, jwtDecrypt } from 'jose';
import crypto from 'node:crypto';

export const COOKIE_NAME = 'dnd_rt';

// Deriva una chiave a 32 byte da SESSION_SECRET per A256GCM
function getKey() {
  const secret = process.env.SESSION_SECRET;
  if (!secret) throw new Error('SESSION_SECRET non impostata');
  return crypto.createHash('sha256').update(secret).digest();
}

export function getSessionMaxAge() {
  const parsed = Number.parseInt(process.env.SESSION_MAX_AGE_SECONDS, 10);
  // Fallback: 30 giorni se la variabile non è impostata o non è valida
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 60 * 60 * 24 * 30;
}

export async function encrypt(refreshToken) {
  const maxAge = getSessionMaxAge();
  return await new EncryptJWT({ rt: refreshToken })
    .setProtectedHeader({ alg: 'dir', enc: 'A256GCM' })
    .setIssuedAt()
    .setExpirationTime(`${maxAge}s`)
    .encrypt(getKey());
}

export async function decrypt(payload) {
  if (!payload) return null;
  try {
    const { payload: decoded } = await jwtDecrypt(payload, getKey());
    return typeof decoded.rt === 'string' ? decoded.rt : null;
  } catch {
    return null;
  }
}

export function parseCookies(cookieHeader = '') {
  const cookies = {};
  for (const pair of cookieHeader.split(';')) {
    const idx = pair.indexOf('=');
    if (idx === -1) continue;
    const key = pair.slice(0, idx).trim();
    const val = decodeURIComponent(pair.slice(idx + 1).trim());
    cookies[key] = val;
  }
  return cookies;
}

export function buildRedirectUri(req) {
  const proto = req.headers['x-forwarded-proto'] || 'http';
  const host = req.headers['x-forwarded-host'] || req.headers.host;
  return `${proto}://${host}/api/auth/callback`;
}

export function serializeCookie(name, value, { maxAge, isProd }) {
  const parts = [
    `${name}=${encodeURIComponent(value)}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    `Max-Age=${maxAge}`,
  ];
  if (isProd) parts.push('Secure');
  return parts.join('; ');
}