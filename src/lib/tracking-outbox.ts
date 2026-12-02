import { trackingSampleSchema, type TrackingSample } from './tracking-sample';
interface EncryptedRow { id: string; userId: string; capturedAt: string; iv: Uint8Array; ciphertext: ArrayBuffer }
function request<T>(value: IDBRequest<T>): Promise<T> { return new Promise((resolve, reject) => { value.onsuccess = () => resolve(value.result); value.onerror = () => reject(value.error); }); }
function completed(tx: IDBTransaction): Promise<void> { return new Promise((resolve, reject) => { tx.oncomplete = () => resolve(); tx.onerror = () => reject(tx.error); tx.onabort = () => reject(tx.error ?? new Error('Fila GPS interrompida.')); }); }
async function open(): Promise<IDBDatabase> {
  const value = indexedDB.open('infinitlog-gps-outbox', 1);
  value.onupgradeneeded = () => { value.result.createObjectStore('samples', { keyPath: 'id' }); value.result.createObjectStore('keys'); };
  return request(value);
}
async function key(db: IDBDatabase, userId: string): Promise<CryptoKey> {
  const existing = await request<CryptoKey | undefined>(db.transaction('keys').objectStore('keys').get(userId));
  if (existing) return existing;
  const generated = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  const tx = db.transaction('keys', 'readwrite'); tx.objectStore('keys').put(generated, userId); await completed(tx);
  return generated;
}
// Serialize key creation and writes so rapid callbacks cannot encrypt with different keys.
let writing: Promise<void> = Promise.resolve();
export function enqueueGps(userId: string, sample: TrackingSample): Promise<void> {
  const operation = writing.catch(() => undefined).then(async () => {
    const db = await open();
    try {
      const count = await request(db.transaction('samples').objectStore('samples').count());
      if (count >= 20000) throw new Error('Fila GPS cheia. Reconecte para preservar novas posições.');
      const iv = crypto.getRandomValues(new Uint8Array(12));
      const ciphertext = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await key(db, userId), new TextEncoder().encode(JSON.stringify(sample)));
      const tx = db.transaction('samples', 'readwrite');
      tx.objectStore('samples').put({ id: sample.sampleId, userId, capturedAt: sample.capturedAt, iv, ciphertext } satisfies EncryptedRow);
      await completed(tx);
    } finally { db.close(); }
  });
  writing = operation; return operation;
}
export async function pendingGps(userId: string): Promise<TrackingSample[]> {
  await writing.catch(() => undefined);
  const db = await open();
  try {
    const rows: EncryptedRow[] = await request(db.transaction('samples').objectStore('samples').getAll());
    const owned = rows.filter(row => row.userId === userId).sort((a, b) => a.capturedAt.localeCompare(b.capturedAt));
    if (!owned.length) return [];
    const encryptionKey = await key(db, userId);
    const batch = [...new Map([...owned.slice(0, 80), ...owned.slice(-20)].map(row => [row.id, row])).values()].sort((a, b) => a.capturedAt.localeCompare(b.capturedAt));
    return await Promise.all(batch.map(async row => {
      const bytes = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: new Uint8Array(row.iv) }, encryptionKey, row.ciphertext);
      return trackingSampleSchema.parse(JSON.parse(new TextDecoder().decode(bytes)));
    }));
  } finally { db.close(); }
}
export async function acknowledgeGps(sampleId: string): Promise<void> {
  const db = await open();
  try { const tx = db.transaction('samples', 'readwrite'); tx.objectStore('samples').delete(sampleId); await completed(tx); }
  finally { db.close(); }
}