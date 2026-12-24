// 암호화된 파일은 그대로 보관한다. 비밀번호와 풀린 내용은 저장하지 않는다.
function run(mode, action) {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open('viewer', 1);
    open.onupgradeneeded = () => open.result.createObjectStore('files');
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const db = open.result, tx = db.transaction('files', mode), req = action(tx.objectStore('files'));
      tx.oncomplete = () => { db.close(); resolve(req.result); };
      tx.onerror = tx.onabort = () => { db.close(); reject(tx.error); };
    };
  });
}
export const loadFile = () => run('readonly', s => s.get('current'));
export const saveFile = file => run('readwrite', s => s.put(file, 'current'));
export const clearFile = () => run('readwrite', s => s.delete('current'));

// 잠금 유지: 새로고침해도 다시 묻지 않도록 '꺼내 볼 수 없는 열쇠'를 잠시 둔다.
// 표(token)는 sessionStorage에만 있어 앱을 닫으면 사라진다. 표가 없거나 다르거나 시간이 지나면 열쇠를 지운다.
export const KEEP_MS = 10 * 60 * 1000;
export async function keepKey(key) {
  const token = crypto.randomUUID();
  await run('readwrite', s => s.put({ key, token, until: Date.now() + KEEP_MS }, 'key'));
  sessionStorage.setItem('token', token);
}
export async function keptKey() {
  const k = await run('readonly', s => s.get('key')), left = k ? k.until - Date.now() : 0;
  if (k && k.token === sessionStorage.getItem('token') && left > 0 && left <= KEEP_MS) return k.key;
  if (k) await dropKey();
  return null;
}
export function dropKey() {
  sessionStorage.removeItem('token');
  return run('readwrite', s => s.delete('key'));
}
