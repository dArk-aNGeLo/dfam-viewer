// .dfam 파일 형식: "DFAM1"(5) | PBKDF2 횟수 uint32(4) | salt(16) | iv(12) | AES-256-GCM 암호문
// 앞의 37바이트(머리)는 암호화하지 않지만 AAD로 묶어 두어, 한 글자라도 바뀌면 풀리지 않는다.
const MAGIC = 'DFAM1', HEAD = 37;
export const ITERATIONS = 600000;
const MAX_ITERATIONS = 5000000; // 횟수를 부풀린 파일로 폰이 멈추는 것을 막는다

async function deriveKey(password, salt, iterations, usage) {
  const raw = new TextEncoder().encode(password.normalize('NFC')); // 한글 비밀번호가 기기마다 다르게 저장되지 않게
  const base = await crypto.subtle.importKey('raw', raw, 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations }, base,
    { name: 'AES-GCM', length: 256 }, false, [usage]);
}

// 비밀번호와 상관없이 파일 모양만 본다. 잘못된 파일이면 'format' 오류.
export function readHead(bytes) {
  if (bytes.length < HEAD + 16 || new TextDecoder().decode(bytes.subarray(0, 5)) !== MAGIC) throw new Error('format');
  const iterations = new DataView(bytes.buffer, bytes.byteOffset).getUint32(5);
  if (iterations < ITERATIONS || iterations > MAX_ITERATIONS) throw new Error('format');
  return { iterations, head: bytes.slice(0, HEAD), salt: bytes.slice(9, 25), iv: bytes.slice(25, HEAD), body: bytes.slice(HEAD) };
}

export async function encrypt(password, value) {
  const head = new Uint8Array(HEAD);
  head.set(new TextEncoder().encode(MAGIC));
  new DataView(head.buffer).setUint32(5, ITERATIONS);
  crypto.getRandomValues(head.subarray(9));
  const key = await deriveKey(password, head.slice(9, 25), ITERATIONS, 'encrypt');
  const body = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: head.slice(25), additionalData: head }, key,
    new TextEncoder().encode(JSON.stringify(value))));
  const out = new Uint8Array(HEAD + body.length);
  out.set(head);
  out.set(body, HEAD);
  return out;
}

// 파일을 여는 열쇠. 꺼내 볼 수 없는 형태라 비밀번호나 열쇠 값을 읽어 낼 수는 없다.
export function openKey(password, bytes) {
  const f = readHead(bytes);
  return deriveKey(password, f.salt, f.iterations, 'decrypt');
}

export async function decrypt(key, bytes) {
  const f = readHead(bytes);
  let plain;
  try {
    plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: f.iv, additionalData: f.head }, key, f.body);
  } catch {
    throw new Error('password'); // 비밀번호가 틀렸거나 파일이 바뀜(둘은 구별할 수 없다)
  }
  return JSON.parse(new TextDecoder().decode(plain));
}
