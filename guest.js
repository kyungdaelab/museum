// 로그인 없이 성적확인서를 보고 서명하는 화면 (#/sign/<성적확인서 id>)
//   순회학교 학생처럼 구글 계정이 없는 학생, 한 번만 확인받는 경우에 쓴다
//   학번 + 선생님이 나눠 준 개인 확인번호(6자리)로 자기 성적만 연다. 서명하면 그 번호는 다시 쓸 수 없다
//   열어 둔 화면은 1분 뒤에 닫히고, 캡처 단축키 · 다른 화면으로 넘어감은 기록된다 (로그인한 학생 화면과 같다)
import { gr } from './grades-api.js';
import { sheet, signPad, esc } from './grades.js';
import { sure } from './ask.js';

const OPEN_SECONDS = 60;

export async function mountGuest(root, id) {
  let code = '', pass = '', data = null, done = false, left = 0, timer = null, pad = null, busy = false;
  const $ = (x) => root.querySelector('#' + x);
  const toast = (m) => { const t = $('gg-toast'); if (!t) return; t.textContent = String(m?.message ?? m); t.style.display = 'block'; clearTimeout(toast.t); toast.t = setTimeout(() => (t.style.display = 'none'), 5000); };
  const close = (why) => { clearInterval(timer); timer = null; data = null; pass = ''; if (root.isConnected) { draw(); if (why) toast(why); } };
  const more = () => { if (data) { left = OPEN_SECONDS; const el = $('gr_left'); if (el) el.textContent = left; } };
  const note = (kind) => { if (data) gr.guestLog(id, code, pass, kind).catch(() => {}); };

  function draw() {
    root.innerHTML = (done ? `<div class="card"><h2>서명을 마쳤어요</h2><p>서명한 성적확인서가 저장되었습니다. 인쇄와 보관은 담당 선생님이 합니다.</p><p class="muted">확인번호는 한 번만 쓸 수 있어 이제 다시 열 수 없습니다. 이 창은 닫아 주세요.</p></div>`
      : !data ? `<div class="card rs-form gg-form"><h2>성적 확인 · 서명</h2>
          <p class="muted">선생님께 받은 쪽지의 <b>학번</b>과 <b>확인번호</b>를 넣어 주세요. 내 성적만 열리고, 1분 뒤에 자동으로 닫힙니다.</p>
          <p class="note gr-warn">⚠️ 성적확인서를 <b>캡처하거나 사진으로 찍거나 다른 사람에게 보내면 안 됩니다.</b> 다른 사람의 번호를 넣어도 안 됩니다. 5번 틀리면 잠깁니다.</p>
          <label for="gg_code">학번</label><input id="gg_code" inputmode="numeric" maxlength="6" autocomplete="off" value="${esc(code)}" placeholder="예: 2201">
          <label for="gg_pass">확인번호 (6자리)</label><input id="gg_pass" type="password" inputmode="numeric" maxlength="6" autocomplete="off">
          <div class="dy-row"><button class="btn" data-gg="open">내 성적확인서 열기</button></div></div>`
      : `<div class="gr-timer"><span>🔓 <b id="gr_left">${left}</b>초 뒤에 닫힙니다</span><button class="btn small ghost" data-gg="close">지금 닫기</button></div>
        <p class="note gr-warn">⚠️ 캡처 · 촬영 금지. 열어 본 기록이 남았고, 캡처 단축키를 누르거나 다른 화면으로 넘어가면 바로 닫히며 그 기록도 선생님께 남습니다.</p>
        <div class="gr-guard"><div class="sheets gr-sheets">${sheet(data.report, data.row)}</div>
          <div class="gr-mark" aria-hidden="true">${`<span>본인 확인용 · ${new Date().toLocaleString('ko-KR', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' })}</span>`.repeat(40)}</div></div>
        <div class="card gr-pad"><h3>학생 서명</h3><p class="muted">성적과 평가 내용을 모두 읽었으면 아래 칸에 손가락으로 서명해 주세요. 저장한 뒤에는 고칠 수 없고, 다시 열 수도 없습니다.</p>
          <canvas id="gr_canvas" width="900" height="450" aria-label="서명하는 칸"></canvas>
          <div class="dy-row"><button class="btn ghost" data-gg="clear">다시 쓰기</button><button class="btn" data-gg="sign">서명 저장</button></div></div>`)
      + '<div class="dy-toast" id="gg-toast" role="status"></div>';
    const cv = $('gr_canvas'); pad = cv ? signPad(cv) : null; cv?.addEventListener('pointerdown', more);
  }

  const acts = {
    open: async () => {
      code = $('gg_code').value.trim(); const p = $('gg_pass').value.trim();
      if (!/^\d{4,6}$/.test(code) || !/^\d{6}$/.test(p)) return toast('학번과 확인번호 6자리를 숫자로 넣어 주세요');
      if (busy) return; busy = true;
      try {
        data = await gr.guestOpen(id, code, p); pass = p; left = OPEN_SECONDS;
        timer = setInterval(() => { if (!root.isConnected) return clearInterval(timer); if (--left <= 0) return close('1분이 지나 닫았어요. 다시 보려면 번호를 한 번 더 넣어 주세요'); const el = $('gr_left'); if (el) el.textContent = left; }, 1000);
        draw(); scrollTo(0, 0);
      } catch (e) { toast(e); } finally { busy = false; }
    },
    close: () => close('성적확인서를 닫았어요'),
    clear: () => { pad?.clear(); more(); },
    sign: async () => {
      if (!pad?.used()) return toast('서명 칸에 먼저 서명해 주세요');
      if (!sure('이 서명을 저장할까요?\n저장한 뒤에는 고칠 수 없고, 다시 열 수도 없습니다.')) return;
      if (busy) return; busy = true;
      try { await gr.guestSign(id, code, pass, pad.png()); clearInterval(timer); data = null; pass = ''; done = true; draw(); scrollTo(0, 0); }
      catch (e) { toast(e); } finally { busy = false; }
    },
  };
  root.onclick = (e) => { const el = e.target.closest('[data-gg]'); if (el) acts[el.dataset.gg](); };
  root.onkeydown = (e) => { if (e.key === 'Enter' && e.target.closest('.gg-form')) acts.open(); };

  // 열어 둔 동안의 지킴이 (grades.js 의 학생 화면과 같은 규칙)
  const caught = (e) => {
    if (!data || !root.isConnected) return;
    const k = (e.key ?? '').toLowerCase(), mod = e.ctrlKey || e.metaKey;
    if (!(k === 'printscreen' || (e.metaKey && e.shiftKey && ['3', '4', '5', 's'].includes(k)) || (mod && ['p', 's'].includes(k)))) return;
    e.preventDefault(); navigator.clipboard?.writeText('').catch(() => {});
    note('key'); close('화면 캡처 · 저장 단축키가 눌려 닫았어요. 누른 기록이 선생님께 남았습니다');
  };
  const away = () => { if (data && root.isConnected && (document.hidden || !document.hasFocus())) { note('leave'); close('다른 화면으로 넘어가서 닫았어요'); } };
  const block = (e) => { if (data && e.target.closest?.('.gr-guard')) e.preventDefault(); };
  for (const t of ['keydown', 'keyup']) document.addEventListener(t, caught, true);
  document.addEventListener('visibilitychange', away); window.addEventListener('blur', away);
  for (const t of ['contextmenu', 'copy', 'dragstart']) document.addEventListener(t, block, true);
  draw();
}
