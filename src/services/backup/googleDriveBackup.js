const GOOGLE_IDENTITY_SCRIPT = 'https://accounts.google.com/gsi/client';
const DRIVE_SCOPE = 'https://www.googleapis.com/auth/drive.file';

function loadGoogleIdentityScript() {
  if (window.google?.accounts?.oauth2) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const existing = document.querySelector(`script[src="${GOOGLE_IDENTITY_SCRIPT}"]`);
    if (existing) {
      existing.addEventListener('load', resolve, { once: true });
      existing.addEventListener('error', () => reject(new Error('Unable to load Google OAuth.')), { once: true });
      return;
    }
    const script = document.createElement('script');
    script.src = GOOGLE_IDENTITY_SCRIPT;
    script.async = true;
    script.defer = true;
    script.onload = resolve;
    script.onerror = () => reject(new Error('Unable to load Google OAuth.'));
    document.head.appendChild(script);
  });
}

export async function requestGoogleAccessToken() {
  const clientId = import.meta.env.VITE_GOOGLE_CLIENT_ID;
  if (!clientId) {
    throw new Error('Google OAuth is not configured. Set VITE_GOOGLE_CLIENT_ID.');
  }
  await loadGoogleIdentityScript();
  return new Promise((resolve, reject) => {
    const tokenClient = window.google.accounts.oauth2.initTokenClient({
      client_id: clientId,
      scope: DRIVE_SCOPE,
      callback: (response) => {
        if (response.error) reject(new Error(response.error_description || response.error));
        else resolve(response.access_token);
      },
      error_callback: () => reject(new Error('Google OAuth authorization failed.')),
    });
    tokenClient.requestAccessToken({ prompt: 'consent' });
  });
}

async function driveFetch(accessToken, url, options = {}) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 20000);
  try {
    const response = await fetch(url, {
      ...options,
      signal: controller.signal,
      headers: {
        Authorization: `Bearer ${accessToken}`,
        ...(options.headers || {}),
      },
    });
    if (!response.ok) {
      throw new Error(`Google Drive request failed (${response.status}).`);
    }
    return response;
  } catch (error) {
    if (error?.name === 'AbortError') {
      throw new Error('Google Drive request timed out.');
    }
    throw error;
  } finally {
    clearTimeout(timeout);
  }
}

export async function uploadEncryptedBackupToDrive(accessToken, encryptedJson, fileName) {
  const metadata = {
    name: fileName,
    mimeType: 'application/json',
  };
  const boundary = `koshak-${Date.now()}-${Math.random().toString(16).slice(2)}`;
  const body =
    `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n` +
    `${JSON.stringify(metadata)}\r\n` +
    `--${boundary}\r\nContent-Type: application/json\r\n\r\n` +
    `${encryptedJson}\r\n` +
    `--${boundary}--`;
  const response = await driveFetch(
    accessToken,
    'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart',
    {
      method: 'POST',
      headers: { 'Content-Type': `multipart/related; boundary=${boundary}` },
      body,
    }
  );
  return response.json();
}

export async function listDriveBackups(accessToken) {
  const query = encodeURIComponent("name contains 'koshak-backup-' and trashed=false");
  const response = await driveFetch(
    accessToken,
    `https://www.googleapis.com/drive/v3/files?q=${query}&fields=files(id,name,modifiedTime,size)&orderBy=modifiedTime desc&pageSize=20`
  );
  const data = await response.json();
  return Array.isArray(data.files) ? data.files : [];
}

export async function downloadDriveBackup(accessToken, fileId) {
  const response = await driveFetch(
    accessToken,
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?alt=media`
  );
  return response.text();
}
