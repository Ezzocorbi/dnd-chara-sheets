import {
  COOKIE_NAME,
  buildRedirectUri,
  encrypt,
  serializeCookie,
} from '../_lib/crypto.js';

export default async function handler(req, res) {
  const { code, error } = req.query;

  if (error || !code) {
    return res.status(400).send(`Errore OAuth: ${error || 'code mancante'}`);
  }

  const redirectUri = buildRedirectUri(req);
  const isProd = (req.headers['x-forwarded-proto'] || 'http') === 'https';

  try {
    const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        code: String(code),
        client_id: process.env.GOOGLE_CLIENT_ID,
        client_secret: process.env.GOOGLE_CLIENT_SECRET,
        redirect_uri: redirectUri,
        grant_type: 'authorization_code',
      }),
    });

    const data = await tokenRes.json();

    if (!tokenRes.ok || !data.refresh_token) {
      return res.status(400).json({
        error: 'Impossibile ottenere refresh_token',
        details: data,
      });
    }

    const encryptedRt = await encrypt(data.refresh_token);
    // Durata cookie: 6 mesi (in secondi)
    const maxAge = 60 * 60 * 24 * 180;

    res.setHeader(
      'Set-Cookie',
      serializeCookie(COOKIE_NAME, encryptedRt, { maxAge, isProd })
    );

    // Torna alla home dell'app
    res.writeHead(302, { Location: '/' });
    res.end();
  } catch (err) {
    console.error('Errore callback OAuth:', err);
    res.status(500).json({ error: 'Errore interno durante il login' });
  }
}