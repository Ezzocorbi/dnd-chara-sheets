/**
 * DriveSync - Sincronizzazione manuale su Google Drive (nessun debounce)
 * Salva/carica un unico file JSON (data.json) nella cartella dedicata.
 */
const DriveSync = (() => {
  const FOLDER_NAME = "DnD Character Sheets";
  const FILE_NAME = "dnd_sheets_data.json";
  const FOLDER_KEY = "dnd_drive_folder_id";
  const META_KEY = "dnd_drive_file_meta"; // { fileId, modifiedTime }

  let accessToken = null;
  let tokenExpiresAt = 0;

  async function getAccessToken(forceRefresh = false) {
    if (!forceRefresh && accessToken && Date.now() < tokenExpiresAt - 60_000) {
      return accessToken;
    }

    const res = await fetch("/api/auth/token", { credentials: "include" });
    if (!res.ok) {
      accessToken = null;
      tokenExpiresAt = 0;
      throw new Error("Sessione scaduta. Effettua di nuovo il login.");
    }

    const data = await res.json();
    accessToken = data.access_token;
    tokenExpiresAt = Date.now() + (data.expires_in || 3599) * 1000;
    return accessToken;
  }

  async function driveFetch(url, options = {}, retried = false) {
    const token = await getAccessToken(retried);
    const headers = {
      ...(options.headers || {}),
      Authorization: `Bearer ${token}`,
    };
    const res = await fetch(url, { ...options, headers });
    if (res.status === 401 && !retried) {
      return driveFetch(url, options, true);
    }
    return res;
  }

  function getMeta() {
    try {
      const raw = localStorage.getItem(META_KEY);
      return raw ? JSON.parse(raw) : { fileId: null, modifiedTime: null };
    } catch {
      return { fileId: null, modifiedTime: null };
    }
  }

  function saveMeta(meta) {
    try {
      localStorage.setItem(META_KEY, JSON.stringify(meta));
    } catch {}
  }

  async function getOrCreateFolderId() {
    const cached = localStorage.getItem(FOLDER_KEY);
    if (cached) return cached;

    const q = encodeURIComponent(
      `name = '${FOLDER_NAME}' and mimeType = 'application/vnd.google-apps.folder' and trashed = false`
    );
    const res = await driveFetch(
      `https://www.googleapis.com/drive/v3/files?q=${q}&fields=files(id,name)`
    );
    if (!res.ok) throw new Error(`Errore ricerca cartella Drive (${res.status})`);
    const data = await res.json();

    if (data.files && data.files.length > 0) {
      localStorage.setItem(FOLDER_KEY, data.files[0].id);
      return data.files[0].id;
    }

    const createRes = await driveFetch("https://www.googleapis.com/drive/v3/files", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: FOLDER_NAME,
        mimeType: "application/vnd.google-apps.folder",
      }),
    });
    if (!createRes.ok) throw new Error(`Errore creazione cartella Drive (${createRes.status})`);
    const created = await createRes.json();
    localStorage.setItem(FOLDER_KEY, created.id);
    return created.id;
  }

  async function findDataFile() {
    const folderId = await getOrCreateFolderId();
    const q = encodeURIComponent(
      `name = '${FILE_NAME}' and '${folderId}' in parents and trashed = false`
    );
    const res = await driveFetch(
      `https://www.googleapis.com/drive/v3/files?q=${q}&fields=files(id,name,modifiedTime)`
    );
    if (!res.ok) throw new Error(`Errore ricerca file Drive (${res.status})`);
    const data = await res.json();
    return data.files && data.files.length > 0 ? data.files[0] : null;
  }

  // Legge il file da Google Drive
  async function load() {
    let meta = getMeta();
    let fileId = meta.fileId;

    if (!fileId) {
      const found = await findDataFile();
      if (!found) return null;
      fileId = found.id;
    }

    const [metaRes, fileRes] = await Promise.all([
      driveFetch(`https://www.googleapis.com/drive/v3/files/${fileId}?fields=id,modifiedTime`),
      driveFetch(`https://www.googleapis.com/drive/v3/files/${fileId}?alt=media`),
    ]);

    if (metaRes.status === 404 || fileRes.status === 404) {
      localStorage.removeItem(META_KEY);
      return null;
    }
    if (!metaRes.ok || !fileRes.ok) {
      throw new Error(`Errore lettura file Drive (${fileRes.status})`);
    }

    const remoteMeta = await metaRes.json();
    const remoteData = await fileRes.json();
    saveMeta({ fileId: remoteMeta.id, modifiedTime: remoteMeta.modifiedTime });
    return remoteData;
  }

  // Salva su Google Drive con controllo conflitti (stile Steam Cloud)
  async function save(dataObject, { forceOverwrite = false } = {}) {
    let meta = getMeta();
    const jsonBlob = new Blob([JSON.stringify(dataObject, null, 2)], {
      type: "application/json",
    });

    // Se non abbiamo un fileId locale, controlliamo se esiste già su Drive
    if (!meta.fileId) {
      const found = await findDataFile();
      if (found) {
        meta = { fileId: found.id, modifiedTime: found.modifiedTime };
        saveMeta(meta);
      }
    }

    // File esistente -> controlla conflitto e fai PATCH
    if (meta.fileId) {
      if (!forceOverwrite && meta.modifiedTime) {
        const checkRes = await driveFetch(
          `https://www.googleapis.com/drive/v3/files/${meta.fileId}?fields=modifiedTime`
        );
        if (checkRes.ok) {
          const remote = await checkRes.json();
          if (new Date(remote.modifiedTime) > new Date(meta.modifiedTime)) {
            const err = new Error("CONFLICT");
            err.remoteModifiedTime = remote.modifiedTime;
            throw err;
          }
        }
      }

      const patchRes = await driveFetch(
        `https://www.googleapis.com/upload/drive/v3/files/${meta.fileId}?uploadType=media&fields=id,modifiedTime`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: jsonBlob,
        }
      );
      if (!patchRes.ok) throw new Error(`Errore salvataggio Drive (${patchRes.status})`);
      const updated = await patchRes.json();
      saveMeta({ fileId: updated.id, modifiedTime: updated.modifiedTime });
      return updated;
    }

    // Nuovo file -> crea nella cartella dedicata
    const folderId = await getOrCreateFolderId();
    const form = new FormData();
    form.append(
      "metadata",
      new Blob(
        [JSON.stringify({ name: FILE_NAME, parents: [folderId], mimeType: "application/json" })],
        { type: "application/json" }
      )
    );
    form.append("file", jsonBlob);

    const createRes = await driveFetch(
      "https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,modifiedTime",
      { method: "POST", body: form }
    );
    if (!createRes.ok) throw new Error(`Errore creazione file Drive (${createRes.status})`);
    const created = await createRes.json();
    saveMeta({ fileId: created.id, modifiedTime: created.modifiedTime });
    return created;
  }

  async function logout() {
    accessToken = null;
    tokenExpiresAt = 0;
    await fetch("/api/auth/logout", { method: "POST", credentials: "include" });
  }

  return { getAccessToken, driveFetch, load, save, logout };
})();