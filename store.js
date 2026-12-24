// 암호화된 파일 하나만 그대로 보관한다. 비밀번호와 풀린 내용은 저장하지 않는다.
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
