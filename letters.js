// 가정통신문 · 동의서 — 선생님이 올린 문서 위에 서명 · 동그라미 · 글씨를 쓰고 내는 곳 ("확인 · 서명" 방의 둘째 탭)
//   선생님: PDF(또는 사진)를 올린다 → 쪽마다 그림으로 바뀌어 저장된다. 받는 사람(학생 학년 / 선생님)과 기한을 정한다
//           낸 사람 · 안 낸 사람을 보고, 낸 것을 펼쳐 인쇄(PDF 저장)한다. 낸 것을 지우면 그 사람이 다시 낼 수 있다
//   받는 사람: 문서를 열어 펜(서명 · 동그라미 · 손글씨)이나 글자 찍기("동의합니다" 등)로 표시하고 한 번만 낸다
//   한글(hwp · hwpx) 파일은 브라우저가 그릴 수 없어, 한글에서 PDF 로 저장한 뒤 올린다
import { lt, MAX_PAGES, PAGE_W, PAGE_Q } from './letters-api.js';
import { sure } from './ask.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const PNG = /^data:image\/png;base64,[A-Za-z0-9+/=]+$/;
const PDFJS = 'https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/';
const CW = 1000;   // 쓰는 칸(캔버스)의 가로 점 수. 세로는 쪽 그림의 비율을 따른다
const INK = '#0b1f8a';
const today = () => { const d = new Date(); return `${d.getFullYear()}. ${d.getMonth() + 1}. ${d.getDate()}.`; };
const toBlob = (canvas) => new Promise((ok, no) => canvas.toBlob((b) => (b ? ok(b) : no(new Error('그림으로 바꾸지 못했어요'))), 'image/jpeg', PAGE_Q));

// 고른 파일(PDF · 사진)을 쪽 그림(JPG)들로 바꾼다
export async function toPages(files, onStep = () => {}) {
  const out = [], fit = (w, h) => { const c = document.createElement('canvas'); c.width = PAGE_W; c.height = Math.round(PAGE_W * h / w); const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); return [c, g]; };
  for (const f of files) {
    if (/\.(hwp|hwpx|docx?|xlsx?|pptx?)$/i.test(f.name)) throw new Error(`'${f.name}' 은 바로 올릴 수 없어요. 한글 · 워드에서 "PDF로 저장"한 파일을 올려 주세요`);
    if (/\.pdf$/i.test(f.name) || f.type === 'application/pdf') {
      const pdfjs = await import(PDFJS + 'build/pdf.min.mjs').catch(() => { throw new Error('PDF를 읽는 도구를 불러오지 못했어요. 인터넷 연결을 확인하고 다시 해 보세요'); });
      pdfjs.GlobalWorkerOptions.workerSrc = PDFJS + 'build/pdf.worker.min.mjs';
      const pdf = await pdfjs.getDocument({ data: await f.arrayBuffer(), cMapUrl: PDFJS + 'cmaps/', cMapPacked: true, standardFontDataUrl: PDFJS + 'standard_fonts/' }).promise
        .catch(() => { throw new Error(`'${f.name}' 을 읽지 못했어요. 암호가 걸렸거나 PDF가 아닐 수 있어요`); });
      if (out.length + pdf.numPages > MAX_PAGES) throw new Error(`문서는 ${MAX_PAGES}쪽까지 올릴 수 있어요 (이 파일은 ${pdf.numPages}쪽)`);
      for (let i = 1; i <= pdf.numPages; i++) {
        onStep(`${i} / ${pdf.numPages}쪽을 그림으로 바꾸는 중…`);
        const page = await pdf.getPage(i), v0 = page.getViewport({ scale: 1 }), [c, g] = fit(v0.width, v0.height);
        await page.render({ canvasContext: g, viewport: page.getViewport({ scale: PAGE_W / v0.width }) }).promise;
        out.push(await toBlob(c));
      }
    } else if (/^image\/(png|jpeg|webp)$/.test(f.type)) {
      const bmp = await createImageBitmap(f), [c, g] = fit(bmp.width, bmp.height);
      g.drawImage(bmp, 0, 0, c.width, c.height); out.push(await toBlob(c));
    } else throw new Error(`'${f.name}' 은 올릴 수 없는 종류예요 (PDF · JPG · PNG 만 됩니다)`);
    if (out.length > MAX_PAGES) throw new Error(`문서는 ${MAX_PAGES}쪽까지 올릴 수 있어요`);
  }
  return out;
}

// guestKey: 보호자가 로그인 없이 들어온 주소(#/form/열쇠)의 열쇠. 있으면 그 문서 하나만 열어 쓰고 내는 화면이 된다
export async function mountLetters(root, me, guestKey) {
  let B, view = null, form = null, busy = false, picked = [];
  // view: null(목록) | { kind: 'write', doc, urls, ops, mode } | { kind: 'mine', doc, urls, sub } | { kind: 'manage', doc, subs, missing, urls, shown }
  const urls = new Map();
  const $ = (id) => root.querySelector('#' + id);
  const toast = (m, keep) => { const t = $('lt-toast'); if (!t) return; t.textContent = String(m?.message ?? m); t.style.display = 'block'; clearTimeout(toast.t); if (!keep) toast.t = setTimeout(() => (t.style.display = 'none'), 4000); };
  const load = async () => { if (guestKey) { B = { role: 'guest', todo: [], docs: [] }; return; } B = await lt.boot(me); if (view?.kind === 'manage') { const d = await lt.open(me, view.doc.id).catch(() => null); view = d ? { ...view, ...d } : null; } };
  const act = async (work, done) => { if (busy) return; busy = true; try { await work(); await load(); draw(); if (done) toast(done); } catch (e) { toast(e); } finally { busy = false; } };
  const pageUrls = async (doc) => { const out = []; for (const p of doc.paths) { if (!urls.has(p)) urls.set(p, await lt.pageUrl(p)); out.push(urls.get(p)); } return out; };

  root.innerHTML = '<div class="card">불러오는 중…</div>';
  try { await load(); if (guestKey) { const g = await lt.guestOpen(guestKey); view = { kind: 'write', guest: true, doc: g.doc, urls: await pageUrls(g.doc), ops: [], mode: 'move' }; } }
  catch (e) { if (guestKey) { root.innerHTML = `<div class="card"><h2>문서를 열 수 없어요</h2><p>${esc(e.message ?? e)}</p></div>`; return; }
    root.innerHTML = `<div class="card"><h2>가정통신문 · 동의서를 열 수 없어요</h2><p>${esc(e.message ?? e)}</p><p class="muted">서버에 0026_letters.sql 을 아직 실행하지 않았다면 먼저 실행해 주세요.</p></div>`; return; }

  const teacher = () => B.role === 'teacher';
  const whoText = (d) => (d.target === 'teacher' ? '선생님' : d.grades.length ? d.grades.map((g) => g + '학년').join(' · ') + ' 학생' : '모든 학생');
  const linkOf = (d) => location.origin + location.pathname + location.search + '#/letter/' + d.id;
  const dueText = (d) => (d.due ? ` · ${d.due} 까지` : '');
  // 쪽들: marks 가 있으면 그 위에 쓴 것을 겹쳐 보여 주고, write 면 쓰는 칸(캔버스)을 겹친다
  const pagesHtml = (list, marks, write) => list.map((u, i) => { const m = marks?.find((x) => x.page === i);
    return `<section class="sheet lt-page" data-page="${i}"><img class="lt-img" src="${esc(u)}" alt="${i + 1}쪽" draggable="false">${write ? `<canvas class="lt-cv" data-page="${i}" width="${CW}" height="${Math.round(CW * 1.414)}"></canvas>` : m && PNG.test(m.png) ? `<img class="lt-mark" src="${m.png}" alt="">` : ''}</section>`; }).join('');

  const formHtml = (f) => `<div class="card rs-form lt-form"><h3>${f.id ? '문서 고치기' : '새 가정통신문 · 동의서'}</h3>
      <label for="lt_title">제목</label><input id="lt_title" maxlength="100" value="${esc(f.title)}" placeholder="예: 현장체험학습 참가 동의서">
      <label for="lt_body">안내 글 (비워도 됩니다)</label><textarea id="lt_body" maxlength="2000" placeholder="예: 내용을 읽고 참가 여부에 동그라미, 맨 아래에 서명해 주세요">${esc(f.body)}</textarea>
      <div class="row2"><div><label for="lt_target">받는 사람</label><select id="lt_target"><option value="student" ${f.target === 'student' ? 'selected' : ''}>학생</option><option value="teacher" ${f.target === 'teacher' ? 'selected' : ''}>선생님 (회람 · 서명)</option></select></div>
      <div><label for="lt_due">기한 (비워도 됩니다)</label><input id="lt_due" type="date" value="${esc(f.due ?? '')}"></div></div>
      <label>학생에게 보낼 때의 학년 (아무것도 고르지 않으면 모든 학년)</label>
      <div class="chk">${[1, 2, 3].map((g) => `<label><input type="checkbox" class="lt-grade" value="${g}" ${f.grades.includes(g) ? 'checked' : ''}> ${g}학년</label>`).join('')}</div>
      ${f.id ? '<p class="muted">문서 파일은 바꿀 수 없습니다. 바꾸려면 지우고 새로 올려 주세요.</p>' : `<label>문서 파일 — PDF 또는 사진(JPG · PNG), ${MAX_PAGES}쪽까지</label>
        <label class="btn small ghost nb-pick">+ 파일 고르기<input type="file" id="lt_files" accept=".pdf,image/png,image/jpeg,image/webp" multiple hidden></label>
        <div class="nb-picked muted">${picked.map((x) => esc(x.name)).join(', ')}</div>
        <p class="muted">한글(hwp · hwpx) 파일은 한글에서 <b>PDF로 저장</b>한 뒤 올려 주세요. 올리면 쪽마다 그림으로 바뀌어, 받는 사람이 그 위에 서명 · 동그라미 · 글씨를 쓸 수 있습니다.</p>`}
      <div class="dy-row"><button class="btn" data-lt="save">${f.id ? '고친 내용 저장' : '올리기'}</button><button class="btn ghost" data-lt="cancel">취소</button></div></div>`;

  const todoHtml = () => (B.todo.length ? `<div class="card"><h2>${teacher() ? '내가 받은 문서' : '받은 가정통신문 · 동의서'}</h2>${B.todo.map((d) => `<div class="line gr-item"><div><b>${esc(d.title)}</b> ${d.done ? '<span class="pill mint">냈어요</span>' : '<span class="pill st-수정">아직 안 냄</span>'}
        <div class="muted">${esc(d.by)} 선생님 · ${esc(d.at)}${dueText(d)}${d.done ? ` · 낸 때 ${esc(d.doneAt)}` : ''}</div></div>
        <button class="btn small ${d.done ? 'ghost' : ''}" data-lt="${d.done ? 'mine' : 'write'}" data-id="${d.id}">${d.done ? '낸 것 보기' : '열어서 쓰고 내기'}</button></div>`).join('')}</div>`
    : teacher() ? '' : '<div class="card"><h2>받은 가정통신문 · 동의서</h2><p class="muted">아직 받은 문서가 없어요. 선생님이 올리면 여기에 나타납니다.</p></div>');

  const listHtml = () => `${teacher() ? `<p class="note">가정통신문 · 동의서 · 회람 문서를 <b>PDF</b>로 올리면, 받는 사람이 로그인해서 그 위에 <b>서명 · 동그라미 · 글씨</b>를 쓰고 냅니다. 낸 것은 올린 선생님과 총 관리자만 보고 인쇄합니다.</p>
        ${form ? formHtml(form) : '<div class="dy-row nb-top"><button class="btn" data-lt="new">+ 새 문서 올리기</button></div>'}` : ''}
      ${todoHtml()}
      ${teacher() ? `<div class="card"><h2>내가 올린 문서</h2>${B.docs.map((d) => `<div class="line gr-item"><div><b>${esc(d.title)}</b> ${d.open ? '<span class="pill mint">받는 중</span>' : '<span class="pill">닫음</span>'}
          <div class="muted">${whoText(d)} · ${d.paths.length}쪽 · 낸 사람 ${d.subs}명${dueText(d)}${d.by ? ` · ${esc(d.by)}` : ''}</div></div>
          <button class="btn small" data-lt="manage" data-id="${d.id}">열기</button></div>`).join('') || '<p class="muted">아직 올린 문서가 없어요.</p>'}</div>` : ''}`;

  const PRESETS = ['동의합니다', '동의하지 않습니다', '참가합니다', '참가하지 않습니다', '확인했습니다', '○', '✔', '오늘 날짜', '내 이름'];
  const writeHtml = () => { const d = view.doc;
    return `${view.guest ? '' : '<button class="btn small ghost" data-lt="back">← 목록으로</button>'}
      <div class="card"><h2>${esc(d.title)}</h2><p class="muted">${esc(d.by)} 선생님${dueText(d)}</p>${d.body ? `<p class="lt-body">${esc(d.body)}</p>` : ''}
        <p class="muted">문서를 읽고 <b>펜</b>으로 서명하거나 동그라미를 그리고, <b>글자 찍기</b>로 "동의합니다" 같은 글을 넣은 뒤 맨 아래의 <b>내기</b>를 눌러 주세요. 낸 뒤에는 고칠 수 없습니다.</p></div>
      <div class="lt-tools" role="toolbar" aria-label="쓰는 도구">
        <button class="lt-tool on" data-lt="mode" data-id="move">👆 넘겨 보기</button><button class="lt-tool" data-lt="mode" data-id="pen">✍️ 펜</button><button class="lt-tool" data-lt="mode" data-id="text">🔤 글자 찍기</button>
        <span class="lt-textbox"><input id="lt_text" maxlength="40" value="동의합니다" aria-label="찍을 글자"><select id="lt_preset" aria-label="자주 쓰는 글자">${PRESETS.map((p) => `<option>${p}</option>`).join('')}</select></span>
        <button class="lt-tool" data-lt="undo">↩ 되돌리기</button><button class="lt-tool" data-lt="wipe">모두 지우기</button></div>
      <p class="muted lt-hint" id="lt_hint">지금은 넘겨 보는 중입니다. 쓰려면 위에서 펜이나 글자 찍기를 눌러 주세요.</p>
      <div class="sheets lt-pages" data-mode="move">${pagesHtml(view.urls, null, true)}</div>
      ${view.guest ? `<div class="card rs-form lt-who"><h3>누가 내는지 적어 주세요</h3>
        <div class="row2"><div><label for="lt_code">학생 학번</label><input id="lt_code" inputmode="numeric" maxlength="6" autocomplete="off" placeholder="예: 2201"></div><div><label for="lt_sname">학생 이름</label><input id="lt_sname" maxlength="20" autocomplete="off"></div></div>
        <label for="lt_gname">보호자 이름</label><input id="lt_gname" maxlength="20" autocomplete="off">
        <p class="muted">학번 하나에 한 번만 낼 수 있습니다. 낸 뒤에 고치려면 담당 선생님께 말씀해 주세요.</p></div>` : ''}
      <div class="dy-row lt-submit"><button class="btn" data-lt="submit">내기</button>${view.guest ? '' : '<button class="btn ghost" data-lt="back">나중에 하기</button>'}</div>`; };
  const doneHtml = () => '<div class="card"><h2>냈습니다</h2><p>서명한 문서가 담당 선생님께 전달되었습니다. 이 창은 닫으셔도 됩니다.</p><p class="muted">고칠 것이 있으면 담당 선생님께 말씀해 주세요.</p></div>';

  const mineHtml = () => `<button class="btn small ghost" data-lt="back">← 목록으로</button>
      <div class="card"><h2>${esc(view.doc.title)}</h2><p class="muted">${esc(view.sub.at)} 에 냈습니다. 고치려면 담당 선생님께 말씀드려 주세요.</p></div>
      <div class="sheets lt-pages">${pagesHtml(view.urls, view.sub.marks, false)}</div>`;

  const manageHtml = () => { const d = view.doc, subs = view.subs, miss = view.missing ?? [];
    return `<button class="btn small ghost" data-lt="back">← 목록으로</button>
      <div class="card"><h2>${esc(d.title)}</h2><p class="muted">${whoText(d)} · ${d.paths.length}쪽 · 낸 사람 ${subs.length}명${miss.length ? ` · 아직 ${miss.length}명` : ''}${dueText(d)} · ${d.open ? '받는 중' : '닫음'}</p>
        <div class="dy-row"><button class="btn small ghost" data-lt="toggle">${d.open ? '그만 받기 (닫기)' : '다시 받기'}</button><button class="btn small ghost" data-lt="edit">제목 · 받는 사람 고치기</button>
          <button class="btn small" data-lt="showAll">낸 것 모두 펼쳐 인쇄</button><button class="btn small ghost" data-lt="blank">빈 문서 보기</button><button class="btn small danger" data-lt="remove">지우기</button></div></div>
      <div class="card gr-share"><h3>단톡방에 올릴 주소</h3><p class="muted">이 주소를 복사해 학급 단톡방 등에 올리면, 누른 사람이 로그인한 뒤 <b>이 문서가 바로 열립니다.</b> 주소만으로는 문서가 보이지 않고, 받는 사람(${whoText(d)})만 열어서 낼 수 있습니다.</p>
        <div class="dy-row"><input id="lt_link" readonly value="${esc(linkOf(d))}" aria-label="이 문서의 주소"><button class="btn small" data-lt="copy" data-id="lt_link">주소 복사</button></div>
        ${d.target === 'student' ? `<div class="gr-way"><div><b>보호자용 — 로그인 없이 내기</b> ${d.guestKey ? '<span class="pill mint">켜짐</span>' : '<span class="pill">꺼짐</span>'}
            <p class="muted">켜면 로그인 없이 열리는 주소가 따로 만들어집니다. 학부모 단톡방에 올리면, 보호자가 문서를 읽고 <b>학생 학번 · 이름과 보호자 이름</b>을 적은 뒤 서명해서 냅니다. 학번 하나에 한 번만 낼 수 있습니다. <b>이 주소를 아는 사람은 누구나 낼 수 있으니</b> 낸 사람 목록에서 학번 · 이름을 확인해 주세요. 끄면 그 주소는 더 쓸 수 없습니다.</p></div>
          <div class="dy-row"><button class="btn small ${d.guestKey ? 'ghost' : ''}" data-lt="guest">${d.guestKey ? '로그인 없이 받기 끄기' : '로그인 없이 받기 켜기'}</button></div>
          ${d.guestKey ? `<div class="dy-row"><input id="lt_glink" readonly value="${esc(location.origin + location.pathname + location.search + '#/form/' + d.guestKey)}" aria-label="보호자용 주소"><button class="btn small" data-lt="copy" data-id="lt_glink">보호자용 주소 복사</button></div>` : ''}</div>` : ''}</div>
      ${form ? formHtml(form) : ''}
      <div class="card"><h3>낸 사람 ${subs.length}명</h3>${subs.length ? `<div class="gr-scroll"><table><thead><tr>${d.target === 'student' ? '<th>학번</th>' : ''}<th>이름</th><th>낸 때</th><th></th></tr></thead>
          <tbody>${subs.map((s) => `<tr>${d.target === 'student' ? `<td>${esc(s.code)}</td>` : ''}<td>${esc(s.name)}${s.guardian ? ` <span class="muted">(보호자 ${esc(s.guardian)})</span>` : ''}${s.guest ? ' <span class="pill">로그인 없이</span>' : ''}</td><td class="muted">${esc(s.at)}</td>
            <td class="gr-acts"><button class="link" data-lt="show" data-id="${s.id}">보기</button><button class="link danger" data-lt="unsubmit" data-id="${s.id}">낸 것 지우기</button></td></tr>`).join('')}</tbody></table></div>` : '<p class="muted">아직 낸 사람이 없어요.</p>'}
        ${miss.length ? `<details class="lt-miss" open><summary>아직 안 낸 사람 ${miss.length}명 <span class="muted">(가입한 ${d.target === 'teacher' ? '선생님' : '학생'} 기준)</span></summary><p>${miss.map((m) => esc(`${m.code} ${m.name}`.trim())).join(' · ')}</p></details>` : ''}</div>
      ${view.shown?.length ? `<div class="dy-row gr-printbar"><button class="btn" data-lt="print">${view.shown.length}명분 인쇄 · PDF로 저장</button><button class="btn ghost" data-lt="hide">접기</button></div>
        <div class="sheets lt-pages">${view.shown.map((s) => pagesHtml(view.urls, s.marks, false)).join('')}</div>` : ''}`; };

  // ── 쓰는 칸: ops = [{ page, t: 'pen', pts } | { page, t: 'text', x, y, s }] 를 다시 그리는 방식 (되돌리기가 쉽다)
  const cvOf = (page) => root.querySelector(`.lt-cv[data-page="${page}"]`);
  function redraw(page) {
    const cv = cvOf(page); if (!cv) return; const g = cv.getContext('2d');
    g.clearRect(0, 0, cv.width, cv.height); g.strokeStyle = g.fillStyle = INK; g.lineWidth = 4; g.lineCap = g.lineJoin = 'round'; g.textBaseline = 'middle'; g.font = '600 30px "Malgun Gothic", "Apple SD Gothic Neo", sans-serif';
    for (const o of view.ops) { if (o.page !== page) continue;
      if (o.t === 'text') g.fillText(o.s, o.x, o.y);
      else if (o.pts.length === 1) { g.beginPath(); g.arc(o.pts[0][0], o.pts[0][1], 2, 0, 7); g.fill(); }
      else { g.beginPath(); g.moveTo(...o.pts[0]); for (const p of o.pts.slice(1)) g.lineTo(...p); g.stroke(); } }
  }
  function wire() {
    for (const cv of root.querySelectorAll('.lt-cv')) {
      const page = Number(cv.dataset.page), img = cv.previousElementSibling;
      const size = () => { if (img.naturalWidth) { cv.height = Math.round(CW * img.naturalHeight / img.naturalWidth); redraw(page); } };
      if (img.complete) size(); else img.addEventListener('load', size, { once: true });
      const pos = (e) => { const b = cv.getBoundingClientRect(); return [Math.round((e.clientX - b.left) * cv.width / b.width), Math.round((e.clientY - b.top) * cv.height / b.height)]; };
      let stroke = null;
      cv.onpointerdown = (e) => {
        if (view.mode === 'text') { let s = $('lt_text').value.trim(); if (!s) return toast('찍을 글자를 적어 주세요'); const [x, y] = pos(e); view.ops.push({ page, t: 'text', x, y, s }); redraw(page); return; }
        if (view.mode !== 'pen') return;
        e.preventDefault(); cv.setPointerCapture?.(e.pointerId); stroke = { page, t: 'pen', pts: [pos(e)] }; view.ops.push(stroke); redraw(page);
      };
      cv.onpointermove = (e) => { if (!stroke) return; e.preventDefault(); stroke.pts.push(pos(e)); const g = cv.getContext('2d'), n = stroke.pts.length; g.beginPath(); g.moveTo(...stroke.pts[n - 2]); g.lineTo(...stroke.pts[n - 1]); g.stroke(); };
      cv.onpointerup = cv.onpointercancel = () => { stroke = null; };
    }
  }

  function draw() {
    root.innerHTML = (!view ? listHtml() : view.kind === 'write' ? writeHtml() : view.kind === 'mine' ? mineHtml() : view.kind === 'done' ? doneHtml() : manageHtml()) + '<div class="dy-toast" id="lt-toast" role="status"></div>';
    if (view?.kind === 'write') wire();
  }
  const read = () => ({ id: form.id, title: $('lt_title').value, body: $('lt_body').value, target: $('lt_target').value, due: $('lt_due').value || null, grades: [...root.querySelectorAll('.lt-grade:checked')].map((x) => Number(x.value)) });
  const openDoc = async (id, kind) => { const doc = B.todo.find((d) => d.id === id); toast('문서를 불러오는 중…', true); const list = await pageUrls(doc);
    view = kind === 'write' ? { kind, doc, urls: list, ops: [], mode: 'move' } : { kind, doc, urls: list, sub: await lt.sub(me, id) }; };

  const acts = {
    new: () => { form = { title: '', body: '', target: 'student', grades: [], due: null }; picked = []; draw(); $('lt_title').focus(); },
    cancel: () => { form = null; picked = []; draw(); },
    edit: () => { const d = view.doc; form = { id: d.id, title: d.title, body: d.body, target: d.target, grades: [...d.grades], due: d.due }; draw(); root.querySelector('.lt-form').scrollIntoView({ behavior: 'smooth' }); },
    save: () => {
      const p = read(); Object.assign(form, p);
      if (!p.title.trim()) return toast('제목을 적어 주세요');
      if (!p.id && !picked.length) return toast('문서 파일(PDF)을 골라 주세요');
      const files = picked;
      act(async () => { const blobs = p.id ? null : await toPages(files, (m) => toast(m, true)); if (blobs) toast('올리는 중…', true); await lt.save(me, p, blobs); form = null; picked = []; }, p.id ? '고쳤어요' : '올렸어요. 받는 사람의 첫 화면에 새 소식으로 나옵니다');
    },
    back: () => { if (view?.kind === 'write' && view.ops.length && !sure('쓴 내용이 지워집니다. 나갈까요?')) return; view = null; form = null; act(async () => {}); },
    write: (id) => act(() => openDoc(id, 'write')),
    mine: (id) => act(() => openDoc(id, 'mine')),
    mode: (m) => { view.mode = m; root.querySelector('.lt-pages').dataset.mode = m; for (const b of root.querySelectorAll('[data-lt="mode"]')) b.classList.toggle('on', b.dataset.id === m);
      $('lt_hint').textContent = m === 'move' ? '지금은 넘겨 보는 중입니다. 쓰려면 위에서 펜이나 글자 찍기를 눌러 주세요.' : m === 'pen' ? '펜: 문서 위에 손가락이나 마우스로 서명하거나 동그라미를 그려 주세요. 화면을 넘기려면 "넘겨 보기"를 누르세요.' : '글자 찍기: 글자를 넣을 자리를 누르면 위 칸의 글자가 찍힙니다.'; },
    undo: () => { const o = view.ops.pop(); if (o) redraw(o.page); else toast('되돌릴 것이 없어요'); },
    wipe: () => { if (!view.ops.length || !sure('쓴 것을 모두 지울까요?')) return; const pages = new Set(view.ops.map((o) => o.page)); view.ops = []; pages.forEach(redraw); },
    submit: () => {
      const pages = [...new Set(view.ops.map((o) => o.page))].sort((a, b) => a - b);
      if (!pages.length) return toast('서명이나 표시를 한 뒤에 내 주세요');
      if (!view.guest && !sure('이대로 낼까요?\n낸 뒤에는 고칠 수 없습니다.')) return;
      const marks = pages.map((page) => ({ page, png: cvOf(page).toDataURL('image/png') })), id = view.doc.id;
      if (view.guest) {
        const code = $('lt_code').value.trim(), name = $('lt_sname').value.trim(), g = $('lt_gname').value.trim();
        if (!/^\d{4,6}$/.test(code)) return toast('학생의 학번을 숫자로 적어 주세요 (예: 2201)');
        if (!name || !g) return toast('학생 이름과 보호자 이름을 적어 주세요');
        if (!sure(`${code} ${name} 학생의 보호자 ${g} 님 이름으로 낼까요?\n낸 뒤에는 고칠 수 없습니다.`)) return;
        return act(async () => { await lt.guestSubmit(guestKey, code, name, g, marks); view = { kind: 'done' }; }).then(() => scrollTo(0, 0));
      }
      act(async () => { await lt.submit(me, id, marks); view = null; }, '냈어요');
    },
    manage: (id) => act(async () => { const d = await lt.open(me, id); view = { kind: 'manage', ...d, urls: await pageUrls(d.doc), shown: [] }; form = null; }),
    toggle: () => act(() => lt.setOpen(me, view.doc.id, !view.doc.open), view.doc.open ? '닫았어요. 이제 낼 수 없습니다' : '다시 받습니다'),
    remove: () => { if (sure(`'${view.doc.title}' 을(를) 지울까요?\n낸 것 ${view.subs.length}명분도 모두 지워지고 되돌릴 수 없습니다.`)) { const id = view.doc.id; act(async () => { await lt.remove(me, id); view = null; }, '지웠어요'); } },
    show: (sid) => act(async () => { view.shown = [await lt.sub(me, view.doc.id, sid)].filter(Boolean); }).then(() => root.querySelector('.gr-printbar')?.scrollIntoView({ behavior: 'smooth' })),
    showAll: () => { if (!view.subs.length) return toast('아직 낸 사람이 없어요'); act(async () => { const out = []; for (const [i, s] of view.subs.entries()) { toast(`낸 것을 불러오는 중… ${i + 1} / ${view.subs.length}`, true); const x = await lt.sub(me, view.doc.id, s.id); if (x) out.push(x); } view.shown = out; }).then(() => root.querySelector('.gr-printbar')?.scrollIntoView({ behavior: 'smooth' })); },
    blank: () => { view.shown = [{ name: '빈 문서', marks: [] }]; draw(); root.querySelector('.gr-printbar')?.scrollIntoView({ behavior: 'smooth' }); },
    hide: () => { view.shown = []; draw(); },
    guest: () => { const on = !view.doc.guestKey; if (!on && !sure('로그인 없이 받기를 끌까요?\n단톡방에 올린 보호자용 주소는 더 쓸 수 없게 됩니다.')) return; act(() => lt.guestOn(me, view.doc.id, on), on ? '보호자용 주소를 만들었어요' : '껐어요'); },
    copy: async (id) => { try { await navigator.clipboard.writeText($(id).value); toast('주소를 복사했어요. 단톡방에 붙여 넣으세요'); } catch { $(id).select(); toast('주소를 골라 두었어요. Ctrl+C 로 복사해 주세요'); } },
    unsubmit: (sid) => { const s = view.subs.find((x) => x.id === sid); if (sure(`${s.name} 님이 낸 것을 지울까요?\n다시 낼 수 있게 됩니다.`)) act(async () => { await lt.unsubmit(me, sid); view.shown = []; }, '지웠어요'); },
    print: () => { const old = document.title; document.title = `${view.doc.title}${view.shown.length === 1 ? '_' + view.shown[0].name : ''}`; window.print(); setTimeout(() => (document.title = old), 1000); },
  };

  root.onclick = (e) => { const el = e.target.closest('[data-lt]'); if (el) acts[el.dataset.lt](el.dataset.id); };
  root.onchange = (e) => {
    if (e.target.id === 'lt_preset') { const v = e.target.value; $('lt_text').value = v === '오늘 날짜' ? today() : v === '내 이름' ? (view.guest ? $('lt_gname').value.trim() : me.name ?? '') : v; if (view.mode !== 'text') acts.mode('text'); return; }
    if (e.target.id !== 'lt_files') return;
    Object.assign(form, read()); picked = [...e.target.files]; draw();
  };
  draw();
  // 단톡방 링크로 들어왔으면 그 문서를 바로 연다
  const jump = sessionStorage.getItem('lt_jump'); sessionStorage.removeItem('lt_jump');
  if (jump) { const d = B.todo.find((x) => x.id === jump);
    if (d) acts[d.done ? 'mine' : 'write'](jump); else if (B.docs.some((x) => x.id === jump)) acts.manage(jump); else toast('내가 받은 문서가 아니거나 이미 닫힌 문서입니다'); }
}
