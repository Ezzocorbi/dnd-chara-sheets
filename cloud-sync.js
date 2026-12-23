// cloud-sync.js
window.CloudSync = {
  _token: null,

  setToken(idToken) {
    this._token = idToken || null;
  },

  clearToken() {
    this._token = null;
  },

  isAuthenticated() {
    return Boolean(this._token);
  },

  async _request(method, body = null) {
    if (!this._token) {
      throw new Error('Effettua prima il login con Google');
    }

    const res = await fetch('/api/sheet', {
      method,
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${this._token}`
      },
      body: body ? JSON.stringify(body) : undefined
    });

    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error || `Errore HTTP ${res.status}`);
    }

    return res.json();
  },

  async load() {
    const json = await this._request('GET');
    return json.data; // Restituisce lo stesso identico oggetto JSON dell'import locale
  },

  async save(jsonData) {
    await this._request('POST', { data: jsonData });
    return true;
  }
};