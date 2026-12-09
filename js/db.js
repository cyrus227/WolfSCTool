const DB_NAME = "wolfsctool_db_v1";
const DB_VERSION = 1;

let dbPromise = null;

function openDb() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = (ev) => {
      const db = ev.target.result;
      if (!db.objectStoreNames.contains("handles")) db.createObjectStore("handles");
      if (!db.objectStoreNames.contains("fileCache")) db.createObjectStore("fileCache", { keyPath: "fileName" });
      if (!db.objectStoreNames.contains("catalogs")) db.createObjectStore("catalogs");
      if (!db.objectStoreNames.contains("meta")) db.createObjectStore("meta");
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return dbPromise;
}

function txReq(storeName, mode, fn) {
  return openDb().then(
    (db) =>
      new Promise((resolve, reject) => {
        const tx = db.transaction(storeName, mode);
        const store = tx.objectStore(storeName);
        const req = fn(store);
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      })
  );
}

export const db = {
  getHandle: () => txReq("handles", "readonly", (s) => s.get("liveDir")),
  saveHandle: (handle) => txReq("handles", "readwrite", (s) => s.put(handle, "liveDir")),

  getAllFileCache: () => txReq("fileCache", "readonly", (s) => s.getAll()),
  putFileCache: (entry) => txReq("fileCache", "readwrite", (s) => s.put(entry)),
  clearFileCache: () => txReq("fileCache", "readwrite", (s) => s.clear()),

  getCatalog: (key) => txReq("catalogs", "readonly", (s) => s.get(key)),
  saveCatalog: (key, val) => txReq("catalogs", "readwrite", (s) => s.put(val, key)),

  getMeta: (key) => txReq("meta", "readonly", (s) => s.get(key)),
  saveMeta: (key, val) => txReq("meta", "readwrite", (s) => s.put(val, key))
};
