/* IndexedDB 読み書き層(記録と全国図鑑★お気に入り)。
   既存のWeb版V2利用者のデータをそのまま引き継ぐため、
   DB名・バージョン・ストア名・keyPath・索引名は一切変更しない。 */
(function () {
  "use strict";

  const SL = (window.SakeLog = window.SakeLog || {});

  const DB_NAME = "sakelog-web-v2";
  const DB_VERSION = 1;
  const STORE = "records";

  const FAV_DB_NAME = "sakelog-web-v2-favorites";
  const FAV_DB_VERSION = 1;
  const FAV_STORE = "nationalFavorites";

  let dbPromise = null;
  let favDbPromise = null;

  function openDb() {
    if (dbPromise) return dbPromise;
    dbPromise = new Promise((resolve, reject) => {
      try {
        const req = indexedDB.open(DB_NAME, DB_VERSION);
        req.onupgradeneeded = (e) => {
          const db = e.target.result;
          if (!db.objectStoreNames.contains(STORE)) {
            const os = db.createObjectStore(STORE, { keyPath: "id" });
            os.createIndex("tastedDate", "tastedDate");
          }
        };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      } catch (err) {
        reject(err);
      }
    });
    return dbPromise;
  }

  async function dbGetAll() {
    const db = await openDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, "readonly");
      const req = tx.objectStore(STORE).getAll();
      req.onsuccess = () => resolve(req.result || []);
      req.onerror = () => reject(req.error);
    });
  }

  async function dbPut(record) {
    const db = await openDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, "readwrite");
      tx.objectStore(STORE).put(record);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  }

  async function dbDelete(id) {
    const db = await openDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, "readwrite");
      tx.objectStore(STORE).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  }

  function openFavDb() {
    if (favDbPromise) return favDbPromise;
    favDbPromise = new Promise((resolve, reject) => {
      try {
        const req = indexedDB.open(FAV_DB_NAME, FAV_DB_VERSION);
        req.onupgradeneeded = (e) => {
          const db = e.target.result;
          if (!db.objectStoreNames.contains(FAV_STORE)) {
            db.createObjectStore(FAV_STORE, { keyPath: "brandId" });
          }
        };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      } catch (err) {
        reject(err);
      }
    });
    return favDbPromise;
  }

  async function favGetAll() {
    const db = await openFavDb();
    return new Promise((resolve, reject) => {
      const req = db.transaction(FAV_STORE, "readonly").objectStore(FAV_STORE).getAll();
      req.onsuccess = () => resolve(req.result || []);
      req.onerror = () => reject(req.error);
    });
  }

  async function favWrite(brandId, on, addedAt) {
    const db = await openFavDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(FAV_STORE, "readwrite");
      const os = tx.objectStore(FAV_STORE);
      if (on) os.put({ brandId, addedAt: addedAt || Date.now() });
      else os.delete(brandId);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  }

  function requestPersistence() {
    try {
      if (navigator.storage && typeof navigator.storage.persist === "function") {
        navigator.storage.persist().catch(() => {});
      }
    } catch (_) { /* 非対応環境では無視 */ }
  }

  SL.db = {
    DB_NAME,
    DB_VERSION,
    STORE,
    FAV_DB_NAME,
    FAV_STORE,
    openDb,
    dbGetAll,
    dbPut,
    dbDelete,
    openFavDb,
    favGetAll,
    favWrite,
    requestPersistence,
  };
})();
