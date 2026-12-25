import {
  COOKIE_NAME,
  decrypt,
  parseCookies,
  serializeCookie,
} from '../_lib/crypto.js';

export default async function handler(req, res) {
  if (req.method !== 'GET') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const cookies = parseCookies(req.headers.cookie);
  const encryptedRt = cookies[COOKIE_NAME];

  if (!encryptedRt) {
    return res.status(401).json({ error: 'Non autenticato' });
  }

  const refreshToken = await decrypt(encryptedRt);
  if (!refreshToken) {
    return res.status(401).json({ error: 'Sessione non valida' });
  }

  const isProd = (req.headers['x-forwarded-proto'] || 'http') === 'https';

  try {
    const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        client_id: process.env.GOOGLE_CLIENT_ID,
        client_secret: process.env.GOOGLE_CLIENT_SECRET,
        refresh_token: refreshToken,
        grant_type: 'refresh_token',
      }),
    });

    const data = await tokenRes.json();

    if (!tokenRes.ok || !data.access_token) {
      // Refresh token revocato o scaduto -> pulisci il cookie
      res.setHeader(
        'Set-Cookie',
        serializeCookie(COOKIE_NAME, '', { maxAge: 0, isProd })
      );
      return res.status(401).json({ error: 'Sessione scaduta' });
    }

    res.setHeader('Cache-Control', 'no-store');
    return res.status(200).json({
      access_token: data.access_token,
      expires_in: data.expires_in,
    });
  } catch (err) {
    console.error('Errore refresh token:', err);
    return res.status(500).json({ error: 'Errore nel rinnovo del token' });
  }
}