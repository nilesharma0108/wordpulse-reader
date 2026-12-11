import {
  BACKUP_FILENAME,
  parseBackupJson,
  serializeBackup,
  type WordPulseBackupV1,
} from './backupMerge';

const DRIVE_FILES_URL = 'https://www.googleapis.com/drive/v3/files';
const DRIVE_UPLOAD_URL = 'https://www.googleapis.com/upload/drive/v3/files';
const RESUMABLE_UPLOAD_THRESHOLD_BYTES = 4 * 1024 * 1024; // 4 MB
const CLOUD_SYNC_META_KEY = 'wordpulse_cloud_sync_meta_v1';

export class DriveAuthExpiredError extends Error {
  constructor(message = 'Your Google Drive session expired. Please sign in again to sync.') {
    super(message);
    this.name = 'DriveAuthExpiredError';
  }
}

export class DriveOfflineError extends Error {
  constructor(message = 'You are offline. Your library remains saved locally on this device.') {
    super(message);
    this.name = 'DriveOfflineError';
  }
}

export interface DriveBackupFileMeta {
  id: string;
  name: string;
  modifiedTime?: string;
  size?: number;
}

export interface CloudSyncMeta {
  autoBackupEnabled: boolean;
  lastSyncedAt: number | null;
  lastBackupSizeBytes: number | null;
}

export function loadCloudSyncMeta(): CloudSyncMeta {
  try {
    const raw = localStorage.getItem(CLOUD_SYNC_META_KEY);
    if (!raw) {
      return {
        autoBackupEnabled: false,
        lastSyncedAt: null,
        lastBackupSizeBytes: null,
      };
    }
    const parsed = JSON.parse(raw) as Partial<CloudSyncMeta>;
    return {
      autoBackupEnabled: Boolean(parsed.autoBackupEnabled),
      lastSyncedAt: typeof parsed.lastSyncedAt === 'number' ? parsed.lastSyncedAt : null,
      lastBackupSizeBytes:
        typeof parsed.lastBackupSizeBytes === 'number' ? parsed.lastBackupSizeBytes : null,
    };
  } catch {
    return {
      autoBackupEnabled: false,
      lastSyncedAt: null,
      lastBackupSizeBytes: null,
    };
  }
}

export function saveCloudSyncMeta(meta: CloudSyncMeta): void {
  try {
    localStorage.setItem(CLOUD_SYNC_META_KEY, JSON.stringify(meta));
  } catch {
    // Ignore storage errors
  }
}

function assertOnline(): void {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    throw new DriveOfflineError();
  }
}

async function handleDriveHttpErrors(response: Response, context: string): Promise<void> {
  if (response.ok) return;
  if (response.status === 401) {
    throw new DriveAuthExpiredError();
  }
  if (response.status === 403) {
    throw new DriveAuthExpiredError(
      'Google Drive permission was denied or revoked. Please sign in again and allow app backup access.',
    );
  }
  let detail = '';
  try {
    const body = (await response.json()) as { error?: { message?: string } };
    detail = body?.error?.message ? `: ${body.error.message}` : '';
  } catch {
    // Ignore non-JSON error bodies
  }
  throw new Error(`Google Drive ${context} failed (HTTP ${response.status})${detail}`);
}

/**
 * Looks up the single wordpulse-backup.json file inside the user's hidden Drive appDataFolder.
 */
export async function findBackupFile(accessToken: string): Promise<DriveBackupFileMeta | null> {
  assertOnline();

  const query = encodeURIComponent(`name='${BACKUP_FILENAME}' and trashed=false`);
  const fields = encodeURIComponent('files(id,name,modifiedTime,size)');
  const url = `${DRIVE_FILES_URL}?spaces=appDataFolder&q=${query}&fields=${fields}&orderBy=modifiedTime%20desc&pageSize=1`;

  let response: Response;
  try {
    response = await fetch(url, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        Accept: 'application/json',
      },
    });
  } catch {
    throw new DriveOfflineError('Unable to reach Google Drive. Check your network connection.');
  }

  await handleDriveHttpErrors(response, 'backup lookup');
  const data = (await response.json()) as {
    files?: Array<{ id: string; name: string; modifiedTime?: string; size?: string }>;
  };

  const file = data.files?.[0];
  if (!file?.id) return null;

  return {
    id: file.id,
    name: file.name,
    modifiedTime: file.modifiedTime,
    size: file.size ? Number(file.size) : undefined,
  };
}

async function uploadMultipart(
  accessToken: string,
  existingFileId: string | null,
  jsonString: string,
): Promise<DriveBackupFileMeta> {
  const boundary = `wordpulse_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
  const metadata = existingFileId
    ? { name: BACKUP_FILENAME, mimeType: 'application/json' }
    : { name: BACKUP_FILENAME, parents: ['appDataFolder'], mimeType: 'application/json' };

  const body =
    `--${boundary}\r\n` +
    `Content-Type: application/json; charset=UTF-8\r\n\r\n` +
    `${JSON.stringify(metadata)}\r\n` +
    `--${boundary}\r\n` +
    `Content-Type: application/json; charset=UTF-8\r\n\r\n` +
    `${jsonString}\r\n` +
    `--${boundary}--`;

  const targetUrl = existingFileId
    ? `${DRIVE_UPLOAD_URL}/${encodeURIComponent(existingFileId)}?uploadType=multipart&fields=id,name,modifiedTime,size`
    : `${DRIVE_UPLOAD_URL}?uploadType=multipart&fields=id,name,modifiedTime,size`;

  let response: Response;
  try {
    response = await fetch(targetUrl, {
      method: existingFileId ? 'PATCH' : 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': `multipart/related; boundary=${boundary}`,
      },
      body,
    });
  } catch {
    throw new DriveOfflineError('Network error while uploading backup to Google Drive.');
  }

  await handleDriveHttpErrors(response, 'backup upload');
  const uploaded = (await response.json()) as {
    id: string;
    name: string;
    modifiedTime?: string;
    size?: string;
  };
  return {
    id: uploaded.id,
    name: uploaded.name,
    modifiedTime: uploaded.modifiedTime,
    size: uploaded.size ? Number(uploaded.size) : undefined,
  };
}

/**
 * Resumable upload protocol for large libraries (>= 4 MB).
 */
async function uploadResumable(
  accessToken: string,
  existingFileId: string | null,
  payloadBlob: Blob,
): Promise<DriveBackupFileMeta> {
  const metadata = existingFileId
    ? { name: BACKUP_FILENAME, mimeType: 'application/json' }
    : { name: BACKUP_FILENAME, parents: ['appDataFolder'], mimeType: 'application/json' };

  const initUrl = existingFileId
    ? `${DRIVE_UPLOAD_URL}/${encodeURIComponent(existingFileId)}?uploadType=resumable&fields=id,name,modifiedTime,size`
    : `${DRIVE_UPLOAD_URL}?uploadType=resumable&fields=id,name,modifiedTime,size`;

  let initRes: Response;
  try {
    initRes = await fetch(initUrl, {
      method: existingFileId ? 'PATCH' : 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json; charset=UTF-8',
        'X-Upload-Content-Type': 'application/json',
        'X-Upload-Content-Length': String(payloadBlob.size),
      },
      body: JSON.stringify(metadata),
    });
  } catch {
    throw new DriveOfflineError('Network error while initiating resumable Drive upload.');
  }

  await handleDriveHttpErrors(initRes, 'resumable upload init');
  const uploadSessionUri = initRes.headers.get('Location');
  if (!uploadSessionUri) {
    throw new Error('Google Drive did not return a resumable upload URL.');
  }

  let putRes: Response;
  try {
    putRes = await fetch(uploadSessionUri, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
      },
      body: payloadBlob,
    });
  } catch {
    throw new DriveOfflineError('Network error while transferring backup to Google Drive.');
  }

  await handleDriveHttpErrors(putRes, 'resumable upload transfer');
  const uploaded = (await putRes.json()) as {
    id: string;
    name: string;
    modifiedTime?: string;
    size?: string;
  };
  return {
    id: uploaded.id,
    name: uploaded.name,
    modifiedTime: uploaded.modifiedTime,
    size: uploaded.size ? Number(uploaded.size) : payloadBlob.size,
  };
}

/**
 * Uploads or updates wordpulse-backup.json inside the user's hidden Drive appDataFolder.
 * Automatically uses resumable upload for large libraries (>= 4 MB).
 */
export async function uploadBackupToDrive(
  accessToken: string,
  backup: WordPulseBackupV1,
): Promise<{ fileId: string; syncedAt: number; sizeBytes: number }> {
  assertOnline();

  const jsonString = serializeBackup(backup);
  const payloadBlob = new Blob([jsonString], { type: 'application/json' });
  const existing = await findBackupFile(accessToken);

  const result =
    payloadBlob.size >= RESUMABLE_UPLOAD_THRESHOLD_BYTES
      ? await uploadResumable(accessToken, existing?.id ?? null, payloadBlob)
      : await uploadMultipart(accessToken, existing?.id ?? null, jsonString);

  return {
    fileId: result.id,
    syncedAt: Date.now(),
    sizeBytes: result.size ?? payloadBlob.size,
  };
}

/**
 * Downloads and validates wordpulse-backup.json from Google Drive appDataFolder.
 * Returns null if no backup exists yet.
 */
export async function downloadBackupFromDrive(
  accessToken: string,
): Promise<{ backup: WordPulseBackupV1; fileId: string; modifiedTime?: string; sizeBytes?: number } | null> {
  assertOnline();

  const existing = await findBackupFile(accessToken);
  if (!existing) {
    return null;
  }

  const downloadUrl = `${DRIVE_FILES_URL}/${encodeURIComponent(existing.id)}?alt=media`;
  let response: Response;
  try {
    response = await fetch(downloadUrl, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    });
  } catch {
    throw new DriveOfflineError('Network error while downloading backup from Google Drive.');
  }

  await handleDriveHttpErrors(response, 'backup download');
  const rawText = await response.text();
  const backup = parseBackupJson(rawText);

  return {
    backup,
    fileId: existing.id,
    modifiedTime: existing.modifiedTime,
    sizeBytes: existing.size,
  };
}
