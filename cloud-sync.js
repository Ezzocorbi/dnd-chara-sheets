// cloud-sync.js
window.CloudSync = {
  _userEmail: null,

  // Chiamata dal callback di Google Identity Services: invia l'idToken al server
  // che lo verifica e imposta il cookie HttpOnly da 30 giorni.
  async login(idToken) {
    const res = await fetch('/api/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({ idToken }),
    });

    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error || `Errore login HTTP ${res.status}`);
    }

    const json = await res.json();
    this._userEmail = json.email || null;
    return json; // { ok: true, email: "..." }
  },

  // Cancella il cookie di sessione lato server
  async logout() {
    await fetch('/api/logout', {
      method: 'POST',
      credentials: 'include',
    });
    this._userEmail = null;
  },

  // Mantiene compatibilità se il resto del codice controlla isAuthenticated()
  isAuthenticated() {
    return Boolean(this._userEmail);
  },

  async _request(method, body = null) {
    const res = await fetch('/api/sheet', {
      method,
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include', // invia automaticamente il cookie HttpOnly
      body: body ? JSON.stringify(body) : undefined,
    });

    if (res.status === 401) {
      this._userEmail = null;
      throw new Error('Sessione scaduta o non autenticata. Effettua il login con Google.');
    }

    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error || `Errore HTTP ${res.status}`);
    }

    return res.json();
  },

  async load() {
    const json = await this._request('GET');
    return json.data;
  },

  async save(jsonData) {
    await this._request('POST', { data: jsonData });
    return true;
  },
};