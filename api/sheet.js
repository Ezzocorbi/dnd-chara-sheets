import { MongoClient } from 'mongodb';

let cachedClient = null;

async function connectToDatabase() {
  if (cachedClient) return cachedClient;
  const client = new MongoClient(process.env.MONGODB_URI);
  await client.connect();
  cachedClient = client;
  return client;
}

export default async function handler(req, res) {
  try {
    const client = await connectToDatabase();
    const db = client.db(process.env.DB_NAME || 'dnd_app');
    const collection = db.collection('users_data');

    // GET: Recupera i dati data la passphrase (?passphrase=...)
    if (req.method === 'GET') {
      const { passphrase } = req.query;
      if (!passphrase || passphrase.length < 4) {
        return res.status(400).json({ error: 'Passphrase mancante o troppo corta' });
      }

      const doc = await collection.findOne({ passphrase: passphrase.trim().toLowerCase() });
      if (!doc) {
        return res.status(404).json({ error: 'Nessuna scheda trovata per questa passphrase' });
      }

      return res.status(200).json({ data: doc.charactersData, updatedAt: doc.updatedAt });
    }

    // POST: Salva o aggiorna i dati
    if (req.method === 'POST') {
      const { passphrase, data } = req.body;
      if (!passphrase || !data) {
        return res.status(400).json({ error: 'Passphrase e dati obbligatori' });
      }

      const normalizedPass = passphrase.trim().toLowerCase();
      await collection.updateOne(
        { passphrase: normalizedPass },
        {
          $set: {
            charactersData: data,
            updatedAt: new Date().toISOString()
          }
        },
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