import { HttpClient } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';
import { API_BASE } from './api-base';

const DB_NAME = 'plentywise-offline';
const STORE = 'queue';

export interface OfflineQueuedRecord {
  type: 'attendance' | 'note';
  payload: Record<string, unknown>;
  clientRecordId: string;
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE)) {
        db.createObjectStore(STORE, { keyPath: 'clientRecordId' });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

export async function queueOfflineRecord(record: OfflineQueuedRecord): Promise<void> {
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE, 'readwrite');
    tx.objectStore(STORE).put(record);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  db.close();
}

export async function listOfflineQueue(): Promise<OfflineQueuedRecord[]> {
  const db = await openDb();
  const rows = await new Promise<OfflineQueuedRecord[]>((resolve, reject) => {
    const tx = db.transaction(STORE, 'readonly');
    const req = tx.objectStore(STORE).getAll();
    req.onsuccess = () => resolve(req.result as OfflineQueuedRecord[]);
    req.onerror = () => reject(req.error);
  });
  db.close();
  return rows;
}

export async function clearOfflineQueue(): Promise<void> {
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE, 'readwrite');
    tx.objectStore(STORE).clear();
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  db.close();
}

export async function flushOfflineQueue(
  http: HttpClient,
  deviceId: string,
): Promise<{ acceptedCount: number; rejectedCount: number }> {
  const records = await listOfflineQueue();
  if (!records.length) {
    return { acceptedCount: 0, rejectedCount: 0 };
  }
  const result = await firstValueFrom(
    http.post<{ acceptedCount: number; rejectedCount: number }>(`${API_BASE}/tenant/offline/sync`, {
      deviceId,
      records,
    }),
  );
  await clearOfflineQueue();
  return result;
}
