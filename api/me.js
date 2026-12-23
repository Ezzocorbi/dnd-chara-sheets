import { getSession } from './_auth.js';

export default async function handler(req, res) {
  const session = await getSession(req);
  if (!session) return res.status(401).json({ error: 'Non autenticato' });
  return res.status(200).json({ email: session.email || null });
}