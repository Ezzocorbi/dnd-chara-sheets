import { MongoClient } from 'mongodb';
import { getSession } from './_auth.js';

let cachedClient = null;

async function connectToDatabase() {
  if (cachedClient) return cachedClient;
  const client = new MongoClient(process.env.MONGODB_URI);
  await client.connect();
  cachedClient = client;
  return client;
}

export default async function handler(req, res) {
  // 1. Verifica il cookie di sessione HttpOnly prima di toccare MongoDB
  const session = await getSession(req);
  if (!session || !session.sub) {
    return res.status(401).json({ error: 'Non autenticato o sessione scaduta' });
  }

  const user = {
    userId: session.sub,
    email: session.email || null,
  };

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