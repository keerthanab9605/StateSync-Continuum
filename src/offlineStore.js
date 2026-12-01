
const DB_NAME = 'continuum-offline'
const STORE_NAME = 'workspace'
const DB_VERSION = 1

function openDB() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION)

    request.onupgradeneeded = () => {
      const db = request.result

      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME)
      }
    }

    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
}

export async function saveOffline(key, value) {
  const db = await openDB()

  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite')

    tx.objectStore(STORE_NAME).put(value, key)

    tx.oncomplete = () => {
      db.close()
      resolve(true)
    }

    tx.onabort = tx.onerror = () => {
      db.close()
      reject(tx.error)
    }
  })
}

export async function loadOffline(key) {
  const db = await openDB()

  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readonly')
    const request = tx.objectStore(STORE_NAME).get(key)

    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)

    tx.oncomplete = () => db.close()
    tx.onabort = () => db.close()
  })
}
