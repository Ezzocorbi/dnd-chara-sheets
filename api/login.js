// api/login.js
import { OAuth2Client } from "google-auth-library";
import { createSessionCookie } from "./_auth.js";

const client = new OAuth2Client(process.env.GOOGLE_CLIENT_ID);

export default async function handler(req, res) {
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  const { idToken } = req.body || {};
  if (!idToken || typeof idToken !== "string") {
    return res.status(400).json({ error: "idToken mancante" });
  }

  try {
    const ticket = await client.verifyIdToken({
      idToken,
      audience: process.env.GOOGLE_CLIENT_ID,
    });
    const payload = ticket.getPayload();

    if (!payload?.email || !payload.email_verified) {
      return res.status(401).json({ error: "Email Google non verificata" });
    }

    // Controllo whitelist email
    const allowed = (process.env.ALLOWED_EMAILS || "")
      .split(",")
      .map((e) => e.trim().toLowerCase())
      .filter(Boolean);

    if (allowed.length > 0 && !allowed.includes(payload.email.toLowerCase())) {
      return res.status(403).json({ error: "Utente non autorizzato" });
    }

    const cookie = await createSessionCookie({
      email: payload.email,
      sub: payload.sub,
    });
    res.setHeader("Set-Cookie", cookie);
    return res.status(200).json({ ok: true, email: payload.email });
  } catch (err) {
    return res.status(401).json({ error: "Token Google non valido" });
  }
}