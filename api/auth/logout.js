import {
  COOKIE_NAME,
  decrypt,
  parseCookies,
  serializeCookie,
} from '../_lib/crypto.js';

export default async function handler(req, res) {
  const cookies = parseCookies(req.headers.cookie);
  const encryptedRt = cookies[COOKIE_NAME];
  const isProd = (req.headers['x-forwarded-proto'] || 'http') === 'https';

  if (encryptedRt) {
    try {
      const refreshToken = await decrypt(encryptedRt);
      if (refreshToken) {
        // Best-effort revoke su Google
        await fetch('https://oauth2.googleapis.com/revoke', {
          method: 'POST',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
          body: new URLSearchParams({ token: refreshToken }),
        });
      }
    } catch {
      // Ignora errori in logout
    }
  }

  res.setHeader(
    'Set-Cookie',
    serializeCookie(COOKIE_NAME, '', { maxAge: 0, isProd })
  );
  return res.status(200).json({ ok: true });
}