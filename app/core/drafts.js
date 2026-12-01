// The original key stays readable for browsers with pre-upgrade drafts.
window.posterDrafts = (() => {
  const legacySpaceTech = document.currentScript?.hasAttribute('data-spacetech-drafts');
  const databaseName = legacySpaceTech ? 'spacetech-poster-drafts' : 'taasiyeda-central-poster-pilot';
  const storeName = 'drafts';
  const legacyKey = legacySpaceTech ? 'spacetech-poster-v1' : 'local-pilot';

  function open() {
    return new Promise((resolve, reject) => {
      const request = indexedDB.open(databaseName, 1);
      request.onupgradeneeded = () => request.result.createObjectStore(storeName);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  }

  function keyFor(posterId) {
    if (posterId === null) return legacyKey;
    if (typeof posterId !== 'string' || !posterId.trim()) {
      throw new TypeError('A poster draft requires a nonempty poster ID');
    }
    return 'poster:' + posterId;
  }

  async function transact(posterId, mode, execute) {
    const key = keyFor(posterId);
    const database = await open();
    try {
      return await new Promise((resolve, reject) => {
        const transaction = database.transaction(storeName, mode);
        const request = execute(transaction.objectStore(storeName), key);
        transaction.oncomplete = () => resolve(request.result);
        transaction.onabort = () => reject(transaction.error);
      });
    } finally {
      database.close();
    }
  }

  function removeMatching(posterId, id) {
    return transact(posterId, 'readwrite', (store, key) => {
      const request = store.get(key);
      request.onsuccess = () => {
        if (request.result?.id === id) store.delete(key);
      };
      return request;
    });
  }

  async function recovery(program, posterId, secret) {
    if (typeof secret !== 'string' || !/^[a-f0-9]{64}$/.test(secret)) return null;
    const keyBytes = Uint8Array.from(secret.match(/../g), byte => parseInt(byte, 16));
    const key = await crypto.subtle.importKey('raw', keyBytes, 'AES-GCM', false, ['encrypt', 'decrypt']);
    const scope = 'recovery-v1:' + program + ':' + posterId;
    const storageId = scope + ':' + crypto.randomUUID();
    const prefix = keyFor(scope + ':');
    const encoder = new TextEncoder();
    const additionalData = encoder.encode(scope);
    return {
      async read() {
        const records = await transact(storageId, 'readonly', store =>
          store.getAll(IDBKeyRange.bound(prefix, prefix + '\uffff')));
        const record = records.sort((a, b) => b.savedAt - a.savedAt)[0];
        if (!record) return null;
        const plain = await crypto.subtle.decrypt({name:'AES-GCM', iv:record.iv, additionalData}, key, record.data);
        return {...JSON.parse(new TextDecoder().decode(plain)), id:record.id, storageId:record.storageId};
      },
      async write(record) {
        const iv = crypto.getRandomValues(new Uint8Array(12));
        const data = await crypto.subtle.encrypt(
          {name:'AES-GCM', iv, additionalData}, key, encoder.encode(JSON.stringify(record))
        );
        await transact(storageId, 'readwrite', (store, id) => store.put({id:record.id, storageId, savedAt:Date.now(), iv, data}, id));
      },
      remove: (id, savedStorageId = storageId) => removeMatching(savedStorageId, id),
    };
  }

  return {
    recovery,
    read: (posterId) => transact(posterId, 'readonly', (store, key) => store.get(key)),
    write: (posterId, draft) => transact(posterId, 'readwrite', (store, key) => store.put(draft, key)),
    remove: (posterId) => transact(posterId, 'readwrite', (store, key) => store.delete(key)),
  };
})();
