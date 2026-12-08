// 화면 안에서 묻고 알리는 창. 브라우저의 confirm · alert 창은 일부 환경(앱 안의 브라우저 등)에서 뜨지 않아 "취소"로 처리되므로 쓰지 않는다.
//   sure(물음)        → 버튼을 누른 자리에서 `if (sure('지울까요?')) 지우기();` 처럼 쓴다.
//                        처음에는 창을 띄우고 false 를 돌려준다. 창에서 "확인"을 누르면 같은 버튼을 한 번 더 눌러 주고, 그때 true 를 돌려준다.
//   sure(물음, again) → 버튼을 누른 바로 그 자리가 아닐 때(파일을 읽은 뒤 등): "확인"을 누르면 again() 을 부른다.
//   tell(알림)        → 알림만 보여 준다.
let pass = false, last = null;
document.addEventListener('click', (e) => { if (!e.target.closest?.('dialog.ask')) last =e.target.closest?.('button, a, [data-act]') ?? e.target; }, true);

function show(message, onOk) {
  const d = document.createElement('dialog');
  d.className = 'ask';
  const p = document.createElement('p'); p.textContent = message;
  const row = document.createElement('div'); row.className = 'ask-row';
  const btn = (text, cls, fn) => { const b = document.createElement('button'); b.type = 'button'; b.className = 'btn ' + cls; b.textContent = text; b.onclick = () => { d.close(); d.remove(); fn?.(); }; row.append(b); return b; };
  if (onOk) btn('취소', 'ghost');
  const ok = btn('확인', '', onOk);
  d.append(p, row);
  d.addEventListener('cancel', () => d.remove());      // Esc
  document.body.append(d);
  d.showModal(); ok.focus();
}

export function sure(message, again) {
  if (pass) { pass = false; return true; }
  const el = last;
  show(message, () => {
    pass = true;
    try { if (again) again(); else el?.click(); } finally { pass = false; }
  });
  return false;
}
export const tell = (message) => show(String(message));
