// 학생 알림판 — 선생님이 올린 공지 · 수행평가 기간 · TSC(과제별 평가 기준 설명) · 자료를 학생이 로그인해서 보는 방
//   학생: 자기 학년에게 보이게 한 알림만 본다. 다가오는 수행평가가 맨 위에 모여 나온다. 붙은 파일을 받을 수 있다
//   교과별 게시판: 알림마다 교과를 고른다(고르지 않으면 "학교 공지"). 위쪽의 교과 단추로 그 교과의 게시판만 볼 수 있다
//   선생님: 모든 알림을 보고, 새 알림을 올린다. 자기가 올린 것은 고치고 지운다 (총 관리자는 모두)
//   나중에 회현 아틀라스에서 단원계획서 · TSC 를 자동으로 보내 주면 "아틀라스" 표시가 붙어 같은 목록에 나온다 (서버의 source 칸)
import { nb, KINDS, SUBJECTS, MAX_FILES, LINK, checkFile, today } from './notice-api.js';
import { sure } from './ask.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
// 글 안에 적힌 https 주소는 누를 수 있게 바꾼다
const text = (s) => esc(s).replace(/https:\/\/[^\s<]+/g, (u) => `<a class="link" href="${u}" target="_blank" rel="noopener noreferrer">${u}</a>`);
const DOW = '일월화수목금토';
const dayLabel = (iso) => { const [y, m, d] = iso.split('-').map(Number); return `${m}.${d}.(${DOW[new Date(y, m - 1, d).getDay()]})`; };
const days = (a, b) => Math.round((new Date(b + 'T00:00:00') - new Date(a + 'T00:00:00')) / 86400000);
const sizeText = (n) => (n >= 1048576 ? (n / 1048576).toFixed(1) + 'MB' : Math.max(1, Math.round(n / 1024)) + 'KB');
const ICON = { 공지: '📢', 수행평가: '📝', TSC: '🎯', 자료: '📁' };
// 기간이 있는 알림의 상태: 앞으로(D-n) · 진행 중 · 끝남
function when(p) {
  const s = p.starts ?? p.ends, e = p.ends ?? p.starts; if (!s) return null;
  const t = today(), label = s === e ? dayLabel(s) : `${dayLabel(s)} ~ ${dayLabel(e)}`;
  if (t < s) return { label, state: 'soon', tag: days(t, s) === 0 ? '오늘' : `D-${days(t, s)}` };
  if (t <= e) return { label, state: 'now', tag: s === e ? '오늘' : `진행 중 · ${days(t, e) === 0 ? '오늘까지' : days(t, e) + '일 남음'}` };
  return { label, state: 'done', tag: '끝남' };
}

export async function mountNotice(root, me) {
  let B, board = '전체', filter = '전체', form = null, busy = false, picked = [];
  const $ = (id) => root.querySelector('#' + id);
  const toast = (m, keep) => { const t = $('nb-toast'); if (!t) return; t.textContent = String(m?.message ?? m); t.style.display = 'block'; clearTimeout(toast.t); if (!keep) toast.t = setTimeout(() => (t.style.display = 'none'), 3500); };
  const load = async () => { B = await nb.boot(me); };
  const act = async (work, done) => { if (busy) return; busy = true; try { await work(); form = null; picked = []; await load(); draw(); if (done) toast(done); } catch (e) { toast(e); } finally { busy = false; } };

  root.innerHTML = '<div class="card">불러오는 중…</div>';
  try { await load(); }
  catch (e) { root.innerHTML = `<div class="card"><h2>학생 알림판을 열 수 없어요</h2><p>${esc(e.message ?? e)}</p><p class="muted">서버에 0023_notice.sql 을 아직 실행하지 않았다면 먼저 실행해 주세요.</p></div>`; return; }

  const teacher = () => B.role === 'teacher';
  const post = (id) => B.posts.find((p) => p.id === id);
  const SCHOOL = '학교 공지';   // 교과를 고르지 않은 알림이 모이는 게시판
  const boardOf = (p) => p.subject || SCHOOL;
  const gradeText = (g) => (g.length ? g.map((n) => n + '학년').join(' · ') : '모든 학년');

  const filesHtml = (p, edit) => (p.files.length ? `<div class="nb-files">${p.files.map((f) => `<span class="nb-file"><button class="btn small ghost" data-nb="file" data-id="${f.id}">📎 ${esc(f.name)} <span class="muted">${sizeText(f.size)}</span></button>${edit ? `<button class="link danger" data-nb="delFile" data-id="${f.id}">떼기</button>` : ''}</span>`).join('')}</div>` : '');

  const postHtml = (p) => {
    const w = when(p);
    return `<article data-post="${p.id}" class="card nb-post k-${esc(p.kind)} ${p.pinned ? 'pin' : ''} ${w?.state === 'done' ? 'done' : ''}">
      <div class="nb-tags"><span class="pill nb-kind">${ICON[p.kind] ?? ''} ${esc(p.kind)}</span> <span class="pill mint">${esc(boardOf(p))}</span>${p.pinned ? ' <span class="pill">📌 고정</span>' : ''}${p.auto ? ' <span class="pill">아틀라스</span>' : ''}${teacher() ? ` <span class="muted">${gradeText(p.grades)}</span>` : ''}</div>
      <h3>${esc(p.title)}</h3>
      ${w ? `<p class="nb-when ${w.state}">📅 ${w.label} <b>${w.tag}</b></p>` : ''}
      ${p.body ? `<div class="nb-body">${text(p.body)}</div>` : ''}
      ${p.link && LINK.test(p.link) ? `<div class="nb-files"><a class="btn small ghost nb-link" href="${esc(p.link)}" target="_blank" rel="noopener noreferrer">🔗 링크 열기 <span class="muted">${esc(new URL(p.link).host)}</span></a></div>` : ''}
      ${filesHtml(p, false)}
      <div class="nb-meta muted">${esc(p.by)} 선생님 · ${esc(p.at)}${p.mine ? ` <button class="link" data-nb="edit" data-id="${p.id}">고치기</button><button class="link danger" data-nb="remove" data-id="${p.id}">지우기</button>` : ''}</div></article>`;
  };

  const formHtml = (f) => `<div class="card rs-form nb-form"><h3>${f.id ? '알림 고치기' : '새 알림 올리기'}</h3>
      <div class="row2"><div><label for="nb_kind">종류</label><select id="nb_kind">${KINDS.map((k) => `<option ${k === f.kind ? 'selected' : ''}>${k}</option>`).join('')}</select></div>
      <div><label for="nb_subject">교과 게시판</label><select id="nb_subject"><option value="">${SCHOOL} (교과 없음)</option>${[...new Set([...SUBJECTS, ...(f.subject ? [f.subject] : [])])].map((s) => `<option ${s === f.subject ? 'selected' : ''}>${esc(s)}</option>`).join('')}</select></div></div>
      <label for="nb_title">제목</label><input id="nb_title" maxlength="100" value="${esc(f.title)}" placeholder="예: 공간 드로잉 프로젝트 수행평가">
      <label for="nb_body">내용 (https:// 주소를 적으면 누를 수 있는 링크가 됩니다)</label><textarea id="nb_body" class="tall" maxlength="6000" placeholder="준비물, 제출 방법, 평가 기준 설명 등을 적어 주세요">${esc(f.body)}</textarea>
      <div class="row2"><div><label for="nb_starts">기간 시작 (수행평가 기간 등, 비워도 됩니다)</label><input id="nb_starts" type="date" value="${esc(f.starts ?? '')}"></div>
      <div><label for="nb_ends">기간 끝</label><input id="nb_ends" type="date" value="${esc(f.ends ?? '')}"></div></div>
      <label>보여 줄 학년 (아무것도 고르지 않으면 모든 학년)</label>
      <div class="chk">${[1, 2, 3].map((g) => `<label><input type="checkbox" class="nb-grade" value="${g}" ${f.grades.includes(g) ? 'checked' : ''}> ${g}학년</label>`).join('')}
        <label><input type="checkbox" id="nb_pin" ${f.pinned ? 'checked' : ''}> 📌 맨 위에 고정</label></div>
      <label for="nb_link">링크 붙이기 (구글 드라이브 · 문서 · 영상 주소 등, 비워도 됩니다)</label><input id="nb_link" type="url" maxlength="500" value="${esc(f.link ?? '')}" placeholder="https://">
      <label>파일 붙이기 — PDF · 한글(hwp, hwpx) · 사진 등 (알림 하나에 ${MAX_FILES}개까지, 파일 하나 20MB까지)</label>
      ${f.id ? filesHtml(post(f.id), true) : ''}
      <label class="btn small ghost nb-pick">+ 파일 고르기<input type="file" id="nb_files" multiple hidden></label>
      <div class="nb-picked muted">${picked.length ? picked.map((x) => `${esc(x.name)} (${sizeText(x.size)})`).join(', ') : ''}</div>
      <p class="muted">학생에게 나눠 주는 자료만 올려 주세요. 성적이나 개인정보가 든 파일은 올리지 않습니다.</p>
      <div class="dy-row"><button class="btn" data-nb="save">${f.id ? '고친 내용 저장' : '올리기'}</button><button class="btn ghost" data-nb="cancel">취소</button></div></div>`;

  function draw() {
    const t = today();
    const coming = B.posts.filter((p) => p.kind === '수행평가' && (p.ends ?? p.starts) && (p.ends ?? p.starts) >= t).sort((a, b) => (a.starts ?? a.ends).localeCompare(b.starts ?? b.ends));
    // 교과 게시판: 알림이 있는 교과만 단추로 나온다 (정해 둔 교과 순서대로)
    const boards = [SCHOOL, ...SUBJECTS, ...new Set(B.posts.map(boardOf).filter((b) => b !== SCHOOL && !SUBJECTS.includes(b)))].filter((b) => B.posts.some((p) => boardOf(p) === b));
    if (board !== '전체' && !boards.includes(board)) board = '전체';
    const inBoard = B.posts.filter((p) => board === '전체' || boardOf(p) === board);
    const list = inBoard.filter((p) => filter === '전체' || p.kind === filter);
    const count = (k) => (k === '전체' ? inBoard.length : inBoard.filter((p) => p.kind === k).length);
    root.innerHTML = `
      <p class="note">${teacher() ? '학생에게 알릴 <b>공지 · 수행평가 기간 · TSC(과제별 평가 기준 설명) · 자료</b>를 올리는 곳입니다. 학생은 로그인하면 자기 학년의 알림을 봅니다.'
        : `${B.grade ? `<b>${B.grade}학년</b>에게 온 ` : ''}공지와 수행평가 기간, 과제별 평가 기준(TSC), 선생님이 올린 자료를 확인하는 곳입니다.`}</p>
      ${teacher() ? (form ? formHtml(form) : '<div class="dy-row nb-top"><button class="btn" data-nb="new">+ 새 알림 올리기</button></div><p class="muted">회현 아틀라스에서 단원계획서와 TSC를 쓰면 여기에 자동으로 나오게 하는 연결은 다음 단계에서 붙입니다. 지금은 직접 올려 주세요.</p>') : ''}
      ${coming.length ? `<div class="card nb-coming"><h2>다가오는 수행평가</h2>${coming.map((p) => { const w = when(p); return `<a class="nb-line" href="#" data-nb="jump" data-id="${p.id}"><span class="nb-d ${w.state}">${w.tag}</span><span><b>${p.subject ? esc(p.subject) + ' · ' : ''}${esc(p.title)}</b><span class="muted">${w.label}${teacher() ? ' · ' + gradeText(p.grades) : ''}</span></span></a>`; }).join('')}</div>` : ''}
      <div class="nb-boards" role="tablist" aria-label="교과 게시판">${['전체', ...boards].map((b) => `<button class="nb-board ${b === board ? 'on' : ''}" data-nb="board" data-id="${esc(b)}" role="tab" aria-selected="${b === board}">${esc(b)} <span>${b === '전체' ? B.posts.length : B.posts.filter((p) => boardOf(p) === b).length}</span></button>`).join('')}</div>
      <div class="nb-chips" role="tablist" aria-label="종류">${['전체', ...KINDS].map((k) => `<button class="nb-chip ${k === filter ? 'on' : ''}" data-nb="filter" data-id="${k}" role="tab" aria-selected="${k === filter}">${ICON[k] ? ICON[k] + ' ' : ''}${k} <span>${count(k)}</span></button>`).join('')}</div>
      ${list.length ? list.map(postHtml).join('') : `<div class="card muted">${board === '전체' && filter === '전체' ? '아직 올라온 알림이 없습니다.' : '여기에 해당하는 알림이 없습니다.'}</div>`}
      <div id="nb-toast" class="toast" role="status" style="display:none"></div>`;
  }

  const read = () => ({ id: form.id, kind: $('nb_kind').value, subject: $('nb_subject').value, title: $('nb_title').value, body: $('nb_body').value, link: $('nb_link').value.trim(), starts: $('nb_starts').value || null, ends: $('nb_ends').value || null,
    grades: [...root.querySelectorAll('.nb-grade:checked')].map((x) => Number(x.value)), pinned: $('nb_pin').checked });

  const acts = {
    new: () => { form = { kind: '공지', subject: board === '전체' || board === SCHOOL ? '' : board, title: '', body: '', link: '', grades: [], starts: null, ends: null, pinned: false }; picked = []; draw(); $('nb_title').focus(); },
    edit: (id) => { const p = post(id); form = { id, kind: p.kind, subject: p.subject, title: p.title, body: p.body, link: p.link ?? '', grades: [...p.grades], starts: p.starts, ends: p.ends, pinned: p.pinned }; picked = []; draw(); root.querySelector('.nb-form').scrollIntoView({ behavior: 'smooth', block: 'start' }); },
    cancel: () => { form = null; picked = []; draw(); },
    filter: (k) => { filter = k; if (form) Object.assign(form, read()); draw(); },
    board: (b) => { board = b; filter = '전체'; if (form) Object.assign(form, read()); draw(); },
    jump: (id) => { board = '전체'; filter = '전체'; if (form) Object.assign(form, read()); draw(); root.querySelector(`[data-post="${id}"]`)?.scrollIntoView({ behavior: 'smooth', block: 'center' }); },
    save: () => {
      const p = read(); Object.assign(form, p);
      if (!p.title.trim()) return toast('제목을 적어 주세요');
      if (p.link && !LINK.test(p.link)) return toast('링크는 https:// 로 시작하는 주소만 넣을 수 있습니다');
      const have = p.id ? post(p.id).files.length : 0;
      if (have + picked.length > MAX_FILES) return toast(`파일은 알림 하나에 ${MAX_FILES}개까지 붙일 수 있습니다`);
      const files = picked;
      act(async () => { const id = await nb.save(me, p); for (const [n, f] of files.entries()) { toast(`파일 올리는 중… ${n + 1} / ${files.length}`, true); await nb.addFile(me, id, f); } }, p.id ? '고쳤어요' : '올렸어요');
    },
    remove: (id) => { const p = post(id); if (sure(`'${p.title}' 알림을 지울까요?\n붙은 파일 ${p.files.length}개도 함께 지워지고 되돌릴 수 없습니다.`)) act(() => nb.remove(me, id), '지웠어요'); },
    delFile: (fid) => { const keep = { ...form, ...read() }, f = B.posts.flatMap((p) => p.files).find((x) => x.id === fid); if (!sure(`'${f.name}' 파일을 뗄까요?`)) return; const kept = picked; act(async () => { await nb.delFile(me, fid); }, '파일을 뗐어요').then(() => { form = keep; picked = kept; draw(); }); },
    // 파일 열기: PDF · 사진은 새 창에서 보고, 나머지는 원래 이름으로 내려받는다
    file: async (fid) => {
      const f = B.posts.flatMap((p) => p.files).find((x) => x.id === fid), view = /\.(pdf|png|jpe?g|webp|gif)$/i.test(f.name), w = view ? window.open('', '_blank') : null;
      try {
        toast('파일을 받는 중…');
        const u = URL.createObjectURL(await nb.getFile(me, f));
        if (w) { w.opener = null; w.location.replace(u); } else { const a = document.createElement('a'); a.href = u; a.download = f.name; a.click(); }
        setTimeout(() => URL.revokeObjectURL(u), 60000);
      } catch (e) { w?.close(); toast(e); }
    },
  };

  root.onclick = (e) => { const el = e.target.closest('[data-nb]'); if (!el) return; if (el.tagName === 'A') e.preventDefault(); acts[el.dataset.nb](el.dataset.id); };
  root.onchange = (e) => {
    if (e.target.id !== 'nb_files') return;
    try { const list = [...e.target.files]; list.forEach(checkFile); Object.assign(form, read()); picked = [...picked, ...list].slice(0, MAX_FILES); draw(); }
    catch (err) { e.target.value = ''; toast(err); }
  };
  draw();
  const jump = sessionStorage.getItem('nb_jump'); sessionStorage.removeItem('nb_jump');
  if (jump && post(jump)) { const el = root.querySelector(`[data-post="${jump}"]`); el?.classList.add('nb-hit'); el?.scrollIntoView({ block: 'center' }); }
}
