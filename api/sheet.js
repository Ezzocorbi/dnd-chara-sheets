import { MongoClient } from 'mongodb';
import { OAuth2Client } from 'google-auth-library';

let cachedClient = null;
const googleClient = new OAuth2Client(process.env.GOOGLE_CLIENT_ID);

async function connectToDatabase() {
  if (cachedClient) return cachedClient;
  const client = new MongoClient(process.env.MONGODB_URI);
  await client.connect();
  cachedClient = client;
  return client;
}

async function verifyGoogleToken(req) {
  const authHeader = req.headers.authorization || '';
  if (!authHeader.startsWith('Bearer ')) {
    const err = new Error('Token Google mancante o non valido');
    err.status = 401;
    throw err;
  }

  const idToken = authHeader.slice(7);
  const ticket = await googleClient.verifyIdToken({
    idToken,
    audience: process.env.GOOGLE_CLIENT_ID,
  });

  const payload = ticket.getPayload();
  if (!payload || !payload.sub) {
    const err = new Error('Token Google non valido');
    err.status = 401;
    throw err;
  }

  // Controllo whitelist opzionale (se ALLOWED_EMAILS è impostata su Vercel)
  const allowed = (process.env.ALLOWED_EMAILS || '')
    .split(',')
    .map(e => e.trim().toLowerCase())
    .filter(Boolean);

  if (allowed.length > 0) {
    if (!payload.email || !payload.email_verified) {
      const err = new Error('Email Google non verificata o mancante');
      err.status = 403;
      throw err;
    }
    if (!allowed.includes(payload.email.toLowerCase())) {
      const err = new Error('Utente non autorizzato');
      err.status = 403;
      throw err;
    }
  }

  return {
    userId: payload.sub,
    email: payload.email || null,
  };
}

export default async function handler(req, res) {
  // 1. Verifica autenticazione prima di toccare MongoDB
  let user;
  try {
    user = await verifyGoogleToken(req);
  } catch (err) {
    return res.status(err.status || 401).json({ error: err.message });
  }

  try {
    const client = await connectToDatabase();
    const db = client.db(process.env.DB_NAME || 'dnd_app');
    const collection = db.collection('users_data');

    // GET: Recupera i dati dell'utente autenticato
    if (req.method === 'GET') {
      const doc = await collection.findOne({ userId: user.userId });
      if (!doc) {
        return res.status(404).json({ error: 'Nessuna scheda trovata per questo account' });
      }

      return res.status(200).json({ data: doc.charactersData, updatedAt: doc.updatedAt });
    }

    // POST: Salva o aggiorna i dati dell'utente autenticato
    if (req.method === 'POST') {
      const { data } = req.body || {};
      if (!data || typeof data !== 'object') {
        return res.status(400).json({ error: 'Dati mancanti o in formato non valido' });
      }

      // Limite base dimensione payload (1 MB) per evitare abusi sullo storage
      if (JSON.stringify(data).length > 1024 * 1024) {
        return res.status(413).json({ error: 'Payload troppo grande (max 1 MB)' });
      }

      const updateFields = {
        charactersData: data,
        updatedAt: new Date().toISOString(),
      };
      if (user.email) {
        updateFields.email = user.email;
      }

      await collection.updateOne(
        { userId: user.userId },
        { $set: updateFields },
        { upsert: true }
      );

      return res.status(200).json({ ok: true });
    }

    return res.status(405).json({ error: 'Metodo non consentito' });
  } catch (err) {
    console.error(err);
    return res.status(500).json({ error: 'Errore interno del server' });
  }
}