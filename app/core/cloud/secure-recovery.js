// Only encrypted recovery snapshots reach IndexedDB. The random encryption key
// lives in this tab's sessionStorage, survives lock/reload, and contains no code
// or authentication credential. Call read only after server authorization.
const encoder = new TextEncoder();
const decoder = new TextDecoder();
const pendingKeys = new Map();

function toHex(bytes) {
  return Array.from(bytes, byte => byte.toString(16).padStart(2,'0')).join('');
}
function fromHex(text) {
  if (typeof text !== 'string' || !/^(?:[0-9a-f]{2})+$/.test(text)) throw Error('invalid_recovery');
  return Uint8Array.from(text.match(/../g), byte => parseInt(byte,16));
}
async function keyFor(scope) {
  if (!pendingKeys.has(scope)) pendingKeys.set(scope, (async () => {
    const name = `poster-recovery-key:${scope}`;
    let raw = sessionStorage.getItem(name);
    if (!raw) {
      raw = toHex(crypto.getRandomValues(new Uint8Array(32)));
      sessionStorage.setItem(name, raw);
    }
    return crypto.subtle.importKey('raw',fromHex(raw),'AES-GCM',false,['encrypt','decrypt']);
  })().catch(error => { pendingKeys.delete(scope); throw error; }));
  return pendingKeys.get(scope);
}
async function storage() {
  if (!globalThis.window?.posterDrafts) await import('../drafts.js');
  return window.posterDrafts;
}

export function createEncryptedRecovery(program, posterId, moduleId) {
  if (!program || !posterId || !moduleId) throw Error('invalid_recovery_scope');
  const scope = `${program}:${posterId}`;
  const id = `encrypted-recovery:${scope}:${moduleId}`;
  const additionalData = encoder.encode(id);
  return {
    async read() {
      const record = await (await storage()).read(id);
      if (!record) return null;
      if (record.version !== 1 || !sessionStorage.getItem(`poster-recovery-key:${scope}`)) {
        throw Error('recovery_key_unavailable');
      }
      const plain = await crypto.subtle.decrypt(
        {name:'AES-GCM',iv:fromHex(record.iv),additionalData},
        await keyFor(scope),fromHex(record.ciphertext));
      return JSON.parse(decoder.decode(plain));
    },
    async write(snapshot) {
      const iv = crypto.getRandomValues(new Uint8Array(12));
      const encrypted = await crypto.subtle.encrypt(
        {name:'AES-GCM',iv,additionalData},await keyFor(scope),
        encoder.encode(JSON.stringify(snapshot)));
      const saved = await (await storage()).write(id,{
        version:1,iv:toHex(iv),ciphertext:toHex(new Uint8Array(encrypted)),
      });
      if (saved === false) throw Error('local_backup_failed');
      return true;
    },
    async remove() { await (await storage()).remove(id); },
  };
}
