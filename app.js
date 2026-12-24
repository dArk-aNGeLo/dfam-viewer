import { decrypt, openKey, readHead } from './crypto.js';
import { BOOT } from './frame.js';
import { KEEP_MS, clearFile, dropKey, keepKey, keptKey, loadFile, saveFile } from './store.js';

const $ = id => document.getElementById(id);
const MAX_BYTES = 60 * 1024 * 1024;
let current = null; // { name, savedAt, bytes }
let key = null, used = 0, kept = 0; // 열려 있는 동안만 있는 열쇠, 마지막으로 쓴 시각, 열쇠를 마지막으로 남긴 시각

const say = (text, bad) => { $('msg').textContent = text; $('msg').className = bad ? 'bad' : ''; };
const stamp = iso => {
  const d = new Date(iso);
  return `${d.getMonth() + 1}월 ${d.getDate()}일 ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
};

// 잠그기: 화면의 내용과 남겨 둔 열쇠를 함께 없앤다.
function lock(text = '') {
  key = null;
  dropKey().catch(() => {});
  showLock();
  say(text);
}

function showLock() {
  $('view').hidden = true;
  $('frame').replaceChildren(); // 풀린 내용을 화면에서 없앤다
  $('lock').hidden = false;
  $('unlock').hidden = !current;
  $('pick').className = current ? 'btn line' : 'btn main';
  $('pick').firstChild.textContent = current ? '새 파일 열기' : '파일 열기';
  $('kept').textContent = current ? `보관 중: ${current.name} (${stamp(current.savedAt)}에 가져옴)` : '';
  $('intro').textContent = current ? '비밀번호를 입력하면 마지막으로 가져온 자료가 열립니다.'
    : '구글 드라이브에서 .dfam 파일을 선택하세요.';
}

$('file').addEventListener('change', async e => {
  const file = e.target.files[0];
  e.target.value = ''; // 같은 파일을 다시 골라도 동작하게
  if (!file) return;
  try {
    if (file.size > MAX_BYTES) throw new Error('format');
    const bytes = new Uint8Array(await file.arrayBuffer());
    readHead(bytes);
    current = { name: file.name, savedAt: new Date().toISOString(), bytes };
  } catch (err) {
    return say(err.message === 'format' ? '이 앱에서 만든 .dfam 파일이 아닙니다.' : '파일을 읽지 못했습니다. 드라이브 앱에서 파일을 내려받은 뒤 다시 선택하세요.', true);
  }
  say('');
  try {
    await saveFile(current);
    navigator.storage?.persist?.();
  } catch {
    say('폰에 보관하지 못했습니다. 이번에는 열 수 있지만 다음에 파일을 다시 선택해야 합니다.', true);
  }
  showLock();
  $('pw').focus();
});

$('unlock').addEventListener('submit', async e => {
  e.preventDefault();
  const password = $('pw').value;
  if (!password) return say('비밀번호를 입력하세요.', true);
  $('open').disabled = true;
  say('여는 중입니다.');
  try {
    const opened = await openKey(password, current.bytes), content = await decrypt(opened, current.bytes);
    $('pw').value = '';
    key = opened;
    used = Date.now();
    await keepKey(key).catch(() => {}); // 남기지 못하면 새로고침할 때 다시 묻는다
    show(content);
    say('');
  } catch (err) {
    say(err.message === 'password' ? '비밀번호가 틀렸거나 파일이 손상되었습니다.' : '파일을 열지 못했습니다.', true);
  } finally {
    $('open').disabled = false;
  }
});

$('clear').addEventListener('click', async () => {
  if (!$('clear').dataset.sure) {
    $('clear').dataset.sure = '1';
    $('clear').textContent = '한 번 더 누르면 삭제';
    setTimeout(() => { delete $('clear').dataset.sure; $('clear').textContent = '보관 삭제'; }, 4000);
    return;
  }
  try {
    await clearFile();
  } catch {
    return say('보관 자료를 삭제하지 못했습니다.', true);
  }
  current = null;
  $('pw').value = '';
  lock('보관 자료를 삭제했습니다.');
});

$('close').addEventListener('click', () => lock());

// 10분 동안 쓰지 않으면 잠근다. 자료 화면은 분리된 틀이라, 누를 때마다 틀이 'used'를 보내 준다.
function touch() {
  if (!key || Date.now() - used > KEEP_MS) return check(); // 이미 시간이 지났으면 늘려 주지 않고 잠근다
  used = Date.now();
  if (used - kept > 30000) { kept = used; keepKey(key).catch(() => {}); }
}
for (const t of ['pointerdown', 'keydown']) addEventListener(t, touch);
addEventListener('message', e => { if (e.data === 'used' && e.source === $('frame').firstChild?.contentWindow) touch(); });
function check() {
  if (!key) return;
  if (Date.now() - used > KEEP_MS) lock('10분 동안 쓰지 않아 잠갔습니다.');
}
setInterval(check, 15000);
document.addEventListener('visibilitychange', check);

function show(content) {
  const frame = document.createElement('iframe');
  frame.setAttribute('sandbox', 'allow-scripts'); // allow-same-origin 없음: 보관함 접근 차단
  frame.title = '자료 화면';
  frame.srcdoc = `<!DOCTYPE html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>html,body{overscroll-behavior:none}</style></head><body><script>${BOOT}</script></body></html>`;
  const listen = e => {
    if (!frame.isConnected) return removeEventListener('message', listen);
    if (e.source !== frame.contentWindow) return;
    if (e.data === 'ready') frame.contentWindow.postMessage(content, '*');
    if (e.data === 'ran' || e.data === 'blocked') {
      removeEventListener('message', listen);
      $('ran').textContent = e.data === 'ran' ? '' : '화면 코드를 실행하지 못했습니다.';
    }
  };
  addEventListener('message', listen);
  $('asof').textContent = `${stamp(content.created)} 기준 · 보기 전용`;
  $('ran').textContent = '';
  $('frame').replaceChildren(frame);
  $('lock').hidden = true;
  $('view').hidden = false;
}

const installed = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const apple = /iPhone|iPad|Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1;
$('install').textContent = installed ? '' : apple ? '설치: Safari의 공유 단추 → 홈 화면에 추가' : '설치: Chrome 메뉴(⋮) → 앱 설치';

navigator.serviceWorker?.register('./sw.js').catch(() => say('비행기 모드 준비에 실패했습니다. 페이지를 새로 고치세요.', true));

async function start() {
  try {
    current = await loadFile() || null;
  } catch {
    say('보관 자료를 읽지 못했습니다.', true);
  }
  try {
    const saved = current && await keptKey();
    if (saved) {
      const content = await decrypt(saved, current.bytes);
      key = saved;
      used = Date.now();
      return show(content);
    }
  } catch {
    dropKey().catch(() => {}); // 새 비밀번호로 만든 파일이면 남은 열쇠로 열리지 않는다
  }
  showLock();
}
start();
