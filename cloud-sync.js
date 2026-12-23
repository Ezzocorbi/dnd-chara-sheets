// cloud-sync.js
window.CloudSync = {
  async load(passphrase) {
    const res = await fetch(`/api/sheet?passphrase=${encodeURIComponent(passphrase)}`);
    if (!res.ok) throw new Error((await res.json()).error || 'Errore nel caricamento');
    const json = await res.json();
    return json.data; // Restituisce lo stesso identico oggetto JSON dell'import locale
  },

  async save(passphrase, jsonData) {
    const res = await fetch('/api/sheet', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ passphrase, data: jsonData })
    });
    if (!res.ok) throw new Error((await res.json()).error || 'Errore nel salvataggio');
    return true;
  }
};