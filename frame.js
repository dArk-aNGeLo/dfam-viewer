// 분리된 틀(iframe sandbox) 안에서 도는 코드. 풀린 화면을 받아 그리며, 앱의 보관함과 인터넷에는 접근할 수 없다.
// 분리된 틀은 service worker를 거치지 않아 비행기 모드에서 파일을 못 부른다. 그래서 글자로 넣고,
// index.html의 CSP에 이 코드의 sha256을 적어 허용한다. 고치면 `node tools/check_hash.mjs`가 새 값을 알려 준다.
export const BOOT = `
addEventListener('message', e => {
  if (e.source !== parent) return;
  const { css, html, js, data } = e.data;
  document.head.append(Object.assign(document.createElement('style'), { textContent: css }));
  document.body.innerHTML = html;
  window.DFAM_DATA = data;
  const src = URL.createObjectURL(new Blob([js], { type: 'text/javascript' }));
  const script = Object.assign(document.createElement('script'), { src });
  script.onload = () => { URL.revokeObjectURL(src); parent.postMessage('ran', '*'); };
  script.onerror = () => parent.postMessage('blocked', '*');
  document.body.append(script);
}, { once: true });
for (const t of ['pointerdown', 'keydown']) addEventListener(t, () => parent.postMessage('used', '*'), true);
parent.postMessage('ready', '*');
`;
