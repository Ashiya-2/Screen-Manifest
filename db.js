// IndexedDB shared by the service worker and the offscreen document.
const open = () => new Promise((res, rej) => {
  const r = indexedDB.open('screenlog', 1);
  r.onupgradeneeded = () => r.result.createObjectStore('frames', { keyPath: 'id', autoIncrement: true });
  r.onsuccess = () => res(r.result);
  r.onerror = () => rej(r.error);
});

async function run(mode, fn) {
  const db = await open();
  try {
    return await new Promise((res, rej) => {
      const tx = db.transaction('frames', mode);
      const req = fn(tx.objectStore('frames'));
      tx.oncomplete = () => res(req?.result);
      tx.onerror = tx.onabort = () => rej(tx.error);
    });
  } finally { db.close(); }
}

export const addFrame = (frame) => run('readwrite', (s) => s.add(frame));
export const countFrames = () => run('readonly', (s) => s.count());
export const allFrames = () => run('readonly', (s) => s.getAll());
export const deleteUpTo = (maxId) => run('readwrite', (s) => s.delete(IDBKeyRange.upperBound(maxId)));
