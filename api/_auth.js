// api/_auth.js
import { SignJWT, jwtVerify } from "jose";

const COOKIE_NAME = "grimoire_session";
const DEFAULT_MAX_AGE = 60 * 60 * 24 * 30; // 30 giorni
const parsedMaxAge = Number(process.env.SESSION_MAX_AGE_SECONDS);
const MAX_AGE_SECONDS =
  Number.isInteger(parsedMaxAge) && parsedMaxAge > 0
    ? parsedMaxAge
    : DEFAULT_MAX_AGE;

function getSecret() {
  const secret = process.env.SESSION_SECRET;
  if (!secret || secret.length < 32) {
    throw new Error("SESSION_SECRET mancante o troppo corta (min 32 caratteri)");
  }
  return new TextEncoder().encode(secret);
}

// Crea il JWT di sessione e restituisce la stringa Set-Cookie
export async function createSessionCookie(payload) {
  const token = await new SignJWT({ email: payload.email, sub: payload.sub })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime(`${MAX_AGE_SECONDS}s`)
    .sign(getSecret());

  const isProd = process.env.NODE_ENV === "production";
  const parts = [
    `${COOKIE_NAME}=${token}`,
    `Path=/`,
    `HttpOnly`,
    `SameSite=Lax`,
    `Max-Age=${MAX_AGE_SECONDS}`,
  ];
  if (isProd) parts.push("Secure");
  return parts.join("; ");
}

// Restituisce la stringa Set-Cookie per fare logout
export function clearSessionCookie() {
  const isProd = process.env.NODE_ENV === "production";
  const parts = [`${COOKIE_NAME}=`, `Path=/`, `HttpOnly`, `SameSite=Lax`, `Max-Age=0`];
  if (isProd) parts.push("Secure");
  return parts.join("; ");
}

// Legge e verifica il cookie dalla richiesta; ritorna { email, sub } o null
export async function getSession(req) {
  const cookieHeader = req.headers.cookie || "";
  const match = cookieHeader
    .split(";")
    .map((c) => c.trim())
    .find((c) => c.startsWith(`${COOKIE_NAME}=`));

  if (!match) return null;
  const token = match.slice(COOKIE_NAME.length + 1);

  try {
    const { payload } = await jwtVerify(token, getSecret());
    return { email: payload.email, sub: payload.sub };
  } catch {
    return null; // Token scaduto o non valido
  }
}