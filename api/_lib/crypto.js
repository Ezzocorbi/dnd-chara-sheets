import { EncryptJWT, jwtDecrypt } from 'jose';
import crypto from 'node:crypto';

export const COOKIE_NAME = 'dnd_rt';

// Deriva una chiave a 32 byte da SESSION_SECRET per A256GCM
function getKey() {
  const secret = process.env.SESSION_SECRET;
  if (!secret) throw new Error('SESSION_SECRET non impostata');
  return crypto.createHash('sha256').update(secret).digest();
}

export async function encrypt(refreshToken) {
  return await new EncryptJWT({ rt: refreshToken })
    .setProtectedHeader({ alg: 'dir', enc: 'A256GCM' })
    .setIssuedAt()
    .setExpirationTime('180d')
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