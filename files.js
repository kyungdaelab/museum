// 온라인 교무실(자료실) — 학사 · 업무 자료와 IB 자료로 가는 링크 모음 (선생님 전용)
//   선생님: 묶음을 골라 링크를 연다. "개인정보" 표시가 있는 자료는 누를 때 서버가 주소를 주고 열람 기록을 남긴다
//   관리자: "고치기"를 켜면 묶음 · 링크를 넣고 고치고 지울 수 있고, 열람 기록을 볼 수 있다
import { rs } from './files-api.js';
import { sure } from './ask.js';
import { mountCerts } from './certs.js';
import { mountWeekly } from './weekly.js';
import { mountCalendar } from './calendar.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const $ = (id) => document.getElementById(id);
const WEEK = 'week';   // 묶음 줄 끝의 "주간업무계획" 칸 (weekly.js 가 그린다)
const CERT = 'cert';   // 묶음 줄 맨 끝의 "이수증 제출" 칸 (certs.js 가 그린다)
const size = (n) => (n >= 1048576 ? (n / 1048576).toFixed(1) + 'MB' : Math.max(1, Math.round((n ?? 0) / 1024)) + 'KB');
const bySort = (a, b) => a.sort - b.sort || a.title.localeCompare(b.title, 'ko');

export async function mountFiles(root, me) {
  let B, top = null, sub = null, editing = false, form = null, year = null, goWeek = null;   // year: 고른 연도 (null = 전체), goWeek: 달력에서 고른 [주, 날짜]
    // form: 지금 열려 있는 입력 칸 { kind: 'link' | 'page', … }
  const toast = (m) => { const t = $('rs-toast'); if (!t) return; t.textContent = String(m?.message ?? m); t.style.display = 'block'; clearTimeout(toast.t); toast.t = setTimeout(() => (t.style.display = 'none'), 3000); };
  const act = async (work, done) => { try { await work(); form = null; B = await rs.boot(me); draw(); if (done) toast(done); } catch (e) { toast(e); } };

  root.innerHTML = '<div class="card">불러오는 중…</div>';
  try { B = await rs.boot(me); }
  catch (e) { root.innerHTML = `<div class="card"><h2>들어올 수 없어요</h2><p>${esc(e.message ?? e)}</p></div>`; return; }

  const kids = (id) => B.pages.filter((p) => (p.parent ?? null) === id).sort(bySort);
  const page = (id) => B.pages.find((p) => p.id === id);
  const link = (id) => B.links.find((l) => l.id === id);
  // 연도: 링크 → 작은 묶음 → 큰 묶음 순서로 따른다. 연도가 없으면 모든 연도에 보인다
  const pYear = (p) => p?.year ?? page(p?.parent)?.year ?? null;
  const lYear = (l) => l.year ?? pYear(page(l.page));
  const okY = (y) => year == null || y == null || y === year;
  const linksOf = (id) => B.links.filter((l) => l.page === id && okY(lYear(l)));
  const hasAny = (id) => B.links.some((l) => l.page === id);
  const showSub = (p) => (hasAny(p.id) ? linksOf(p.id).length > 0 : okY(pYear(p)));
  const showTop = (p) => linksOf(p.id).length > 0 || kids(p.id).some(showSub) || (!hasAny(p.id) && !kids(p.id).length && okY(p.year ?? null));
  const years = () => [...new Set([...B.pages, ...B.links].map((x) => x.year).filter((y) => y != null))].sort((a, b) => b - a);
  const saved = localStorage.getItem('rs_year');
  year = saved === 'all' ? null : years().includes(Number(saved)) ? Number(saved) : years()[0] ?? null;

  function draw() {
    const tops = kids(null).filter(showTop), ys = years();
    const yearNav = ys.length ? `<nav class="dy-nav rs-year" aria-label="연도">${ys.map((y) => `<button data-year="${y}" class="${y === year ? 'on' : ''}">${y}년</button>`).join('')}<button data-year="all" class="${year == null ? 'on' : ''}">전체</button></nav>` : '';
    if (top !== WEEK && top !== CERT && !tops.some((p) => p.id === top)) top = tops[0]?.id ?? null;
    const nav = `<nav class="dy-nav rs-top">${tops.map((p) => `<button data-top="${p.id}" class="${p.id === top ? 'on' : ''}">${esc(p.title)}</button>`).join('')}${editing ? '<button class="rs-plus" data-act="newTop">+ 큰 묶음</button>' : ''}<button data-top="${WEEK}" class="${top === WEEK ? 'on' : ''}">주간업무계획</button><button data-top="${CERT}" class="${top === CERT ? 'on' : ''}">이수증 제출</button></nav>`;
    if (top === WEEK) { $('rs-main').innerHTML = nav + '<div id="rs-week"></div>'; const [w, d] = goWeek ?? []; goWeek = null; return mountWeekly($('rs-week'), me, w, d); }
    if (top === CERT) { $('rs-main').innerHTML = nav + '<div id="rs-cert"></div>'; return mountCerts($('rs-cert'), me); }
    const subs = top ? kids(top).filter(showSub) : [];
    if (!subs.some((p) => p.id === sub)) sub = null;
    const own = top ? linksOf(top) : [];
    if (!sub && !own.length && subs.length) sub = subs[0].id;      // 맨 위 묶음에 링크가 없으면 첫 작은 묶음을 편다
    const cur = sub ?? top, links = cur ? linksOf(cur).sort(bySort) : [], calOn = !!page(top)?.calendar;

    // 같은 제목끼리 한 카드
    const groups = [];
    for (const l of links) { let g = groups.find((x) => x.h === l.heading); if (!g) groups.push(g = { h: l.heading, items: [] }); g.items.push(l); }
    const newHere = (h) => form?.kind === 'link' && !form.id && form.at === h;   // 새 링크 칸이 열려 있는 자리 (제목 카드 또는 맨 아래)
    const item = (l) => (form?.kind === 'link' && form.id === l.id ? linkForm() : `<div class="line rs-item">
        ${l.file ? `<button class="link rs-link" data-act="file" data-id="${l.id}">${esc(l.title)}</button> <span class="pill gray">파일 · ${size(l.size)}</span>${l.private ? ' <span class="pill st-수정">개인정보</span>' : ''}`
          : l.private ? `<button class="link rs-link" data-act="open" data-id="${l.id}">${esc(l.title)}</button> <span class="pill st-수정">개인정보</span>`
          : `<a class="link rs-link" href="${esc(l.url)}" target="_blank" rel="noopener noreferrer">${esc(l.title)}</a>`}
        ${editing ? `<span class="rs-tools"><button class="btn small ghost" data-act="editLink" data-id="${l.id}">고치기</button><button class="btn small danger" data-act="delLink" data-id="${l.id}">지우기</button></span>` : ''}
        ${l.embed && !l.private ? `<iframe class="rs-embed" src="${esc(l.url)}" title="${esc(l.title)}" loading="lazy" referrerpolicy="no-referrer" sandbox="allow-scripts allow-same-origin allow-popups"></iframe>` : ''}
      </div>`);
    // 고치는 중에는 카드마다, 그리고 맨 아래에 "+ 링크" 자리가 생긴다. 누르면 그 자리에 입력 칸이 열린다
    const addIn = (g, n) => (!editing ? '' : newHere(g.h) ? linkForm() : `<button class="rs-add" data-act="newLink" data-id="${n}">+ ${g.h ? `'${esc(g.h)}'에 ` : '여기에 '}자료 넣기</button>`);
    const addNew = !editing || !cur ? '' : newHere(null) ? `<div class="card">${linkForm()}</div>`
      : `<button class="rs-add big" data-act="newLink">+ '${esc(page(cur).title)}'에 자료 넣기${groups.some((g) => g.h) ? ' (새 제목으로)' : ''}</button>`;
    const body = (groups.map((g, n) => `<div class="card">${g.h ? `<h3>${esc(g.h)}</h3>` : ''}${g.items.map(item).join('')}${addIn(g, n)}</div>`).join('')
      || (editing && cur ? '' : `<div class="card muted">${top ? '이 묶음에는 아직 자료가 없어요' : '아직 자료가 없어요. 관리자가 "고치기"에서 묶음과 링크를 넣을 수 있습니다'}</div>`)) + addNew;

    const tools = B.canEdit ? `<div class="dy-row rs-admin">
        <button class="btn small ${editing ? '' : 'ghost'}" data-act="toggle">${editing ? '고치기 끝내기' : '고치기'}</button>
        ${B.canLog ?? B.canEdit ? '<button class="btn small ghost" data-act="log">열람 기록</button>' : ''}
      </div>${editing ? '<div class="note mint rs-how"><b>+</b> 표시를 누르면 그 자리에 새로 만들어집니다. 묶음 줄 끝의 <b>+ 큰 묶음 · + 작은 묶음</b>, 자료 카드의 <b>+ 자료 넣기</b>(링크 · 파일).</div>' : ''}` : '';
    // 지금 보고 있는 묶음 (고치는 중에만): 이름 · 연도 고치기와 지우기
    const curBar = editing && cur ? `<div class="rs-cur"><span class="muted">지금 묶음</span> <b>${esc(page(top).title)}${sub ? ` › ${esc(page(sub).title)}` : ''}</b>
        <span class="rs-tools"><button class="btn small ghost" data-act="editPage">이름 · 연도 고치기</button><button class="btn small danger" data-act="delPage">이 묶음 지우기</button></span></div>` : '';
    const subNav = subs.length || (editing && top) ? `<nav class="dy-nav rs-sub">${own.length && subs.length ? `<button data-sub="" class="${sub ? '' : 'on'}">전체</button>` : ''}${subs.map((p) => `<button data-sub="${p.id}" class="${p.id === sub ? 'on' : ''}">${esc(p.title)}</button>`).join('')}${editing ? '<button class="rs-plus" data-act="newSub">+ 작은 묶음</button>' : ''}</nav>` : '';

    $('rs-main').innerHTML = `
      <div class="note">선생님만 볼 수 있는 방입니다. <b>개인정보</b> 표시가 있는 자료는 열 때마다 누가 열었는지 기록됩니다. 화면을 찍거나 주소를 밖으로 옮기지 말아 주세요.</div>
      ${tools}
      ${yearNav}${nav}
      ${subNav}
      ${form?.kind === 'page' ? pageForm() : curBar}
      ${body}${calOn ? '<div id="rs-cal"></div>' : ''}`;
    $('rs_title')?.focus();
    if (calOn) mountCalendar($('rs-cal'), me, (w, d) => { goWeek = [w, d]; top = WEEK; form = null; draw(); window.scrollTo({ top: 0 }); });
  }

  // 입력 칸: 꼭 적을 것(이름 · 주소)만 먼저 보이고, 나머지는 "더 정하기"에 접어 둔다 (고칠 때는 펴 둔다)
  function pageForm() {
    return `<div class="card rs-form"><h3>${form.id ? '묶음 고치기' : form.parent ? `'${esc(page(form.parent).title)}' 안에 작은 묶음 만들기` : '큰 묶음 만들기'}</h3>
      <label for="rs_title">묶음 이름</label><input id="rs_title" maxlength="40" value="${esc(form.title)}" placeholder="${form.parent ? '예: 각종 계획서' : '예: 2027년 학사 및 업무 자료실'}">
      <details class="rs-more" ${form.id ? 'open' : ''}><summary>더 정하기 (순서 · 연도${form.parent ? '' : ' · 달력'})</summary>
        <div class="row2"><div><label for="rs_sort">순서 (작은 수가 앞)</label><input id="rs_sort" type="number" value="${form.sort ?? 0}"></div>
        <div><label for="rs_year">연도 (${form.parent ? '비우면 큰 묶음을 따름' : '비우면 모든 연도에 보임'})</label><input id="rs_year" type="number" min="2000" max="2100" value="${form.year ?? ''}" placeholder="예: 2026"></div></div>
        ${form.parent ? '' : `<div class="chk gap"><label><input type="checkbox" id="rs_cal" ${form.calendar ? 'checked' : ''}> 이 묶음에 달력 보여 주기 (주간업무계획에 날짜를 붙여 올린 내용이 나타납니다)</label></div>`}</details>
      <div class="dy-row"><button class="btn" data-act="savePage">${form.id ? '저장' : '만들기'}</button><button class="btn ghost" data-act="cancel">취소</button></div></div>`;
  }
  function linkForm() {
    const isFile = form.id ? !!form.file : form.mode === 'file';
    const mode = (m, label) => `<button type="button" data-act="mode" data-id="${m}" class="${(form.mode ?? 'link') === m ? 'on' : ''}">${label}</button>`;
    return `<div class="rs-form rs-inline"><h3>${form.id ? '자료 고치기' : '자료 넣기'}</h3>
      ${form.id ? '' : `<div class="rs-mode" role="group" aria-label="자료 종류">${mode('link', '🔗 링크 (주소)')}${mode('file', '📄 파일 올리기')}</div>`}
      ${isFile ? (form.id ? `<p class="muted">파일: ${esc(form.fileName)} (${size(form.size)}) — 파일을 바꾸려면 지우고 다시 넣어 주세요</p>`
          : `<label for="rs_file">파일 고르기 (PDF · 한글 · 엑셀 · 워드 · 파워포인트 · 사진 · zip, 20MB 까지)</label><input id="rs_file" type="file" accept=".pdf,.hwp,.hwpx,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.jpg,.jpeg,.png,.webp,.gif,.zip,.txt,.csv">`)
        : `<label for="rs_url">주소 (https:// 로 시작)${form.id && form.private ? ' — 그대로 두려면 비움' : ''}</label><input id="rs_url" maxlength="600" value="${esc(form.url)}" placeholder="https://">`}
      <label for="rs_title">이름 (화면에 보일 글)</label><input id="rs_title" maxlength="80" value="${esc(form.title)}" placeholder="예: 학사일정표">
      <div class="chk gap"><label><input type="checkbox" id="rs_private" ${form.private ? 'checked' : ''}> 개인정보가 든 자료 (열 때마다 기록)</label></div>
      <details class="rs-more" ${form.id ? 'open' : ''}><summary>더 정하기 (제목 · 순서 · 연도${isFile ? '' : ' · 화면에 끼워 보이기'})</summary>
        <div class="row2"><div><label for="rs_heading">제목 (같은 제목끼리 한 카드로 묶입니다)</label><input id="rs_heading" maxlength="60" value="${esc(form.heading)}"></div>
        <div><label for="rs_sort">순서 (작은 수가 앞)</label><input id="rs_sort" type="number" value="${form.sort ?? 0}"></div></div>
        <label for="rs_year">연도 (비우면 묶음의 연도를 따릅니다)</label><input id="rs_year" type="number" min="2000" max="2100" value="${form.year ?? ''}" placeholder="예: 2026">
        ${isFile ? '' : `<div class="chk gap"><label><input type="checkbox" id="rs_embed" ${form.embed ? 'checked' : ''}> 화면에 끼워 보여 주기 (구글 문서 · 시트)</label></div>`}</details>
      <div class="dy-row"><button class="btn" data-act="saveLink">${form.id ? '저장' : '넣기'}</button><button class="btn ghost" data-act="cancel">취소</button></div></div>`;
  }

  const acts = {
    toggle: () => { editing = !editing; form = null; draw(); },
    cancel: () => { form = null; draw(); },
    // 개인정보 링크: 창을 먼저 열어 두고(브라우저가 막지 않게) 서버가 준 주소로 보낸다
    open: async (id) => {
      const w = window.open('', '_blank');
      try { const url = await rs.open(me, id); if (w) { w.opener = null; w.location.replace(url); } else location.href = url; }
      catch (e) { w?.close(); toast(e); }
    },
    // n: 눌린 카드의 차례 (없으면 맨 아래의 "새 링크"). 카드에서 누르면 그 카드의 제목으로, 그 카드 맨 끝에 들어간다
    newLink: (n) => {
      const cur = sub ?? top; if (!cur) return toast('먼저 묶음을 만들어 주세요');
      const list = linksOf(cur).sort(bySort), hs = [...new Set(list.map((l) => l.heading))], h = n == null ? null : hs[Number(n)];
      const last = Math.max(-1, ...list.filter((l) => h == null || l.heading === h).map((l) => l.sort));
      form = { kind: 'link', page: cur, title: '', url: '', heading: h ?? '', at: h, sort: last + 1 }; draw();
    },
    editLink: (id) => { form = { kind: 'link', ...link(id), url: link(id).url ?? '' }; draw(); },
    delLink: (id) => {
      const l = link(id);
      if (sure(l.file ? `'${l.title}' 파일을 지울까요?\n올린 파일이 지워지고 되돌릴 수 없습니다.` : `'${l.title}' 링크를 지울까요?\n드라이브의 파일은 지워지지 않습니다.`))
        act(async () => { if (l.file && l.path) await rs.removeFiles(me, [l.path]); await rs.deleteLink(me, id); }, '지웠어요');
    },
    // 링크 ↔ 파일 바꾸기: 적어 둔 이름 등은 그대로 둔다
    mode: (m) => { Object.assign(form, { mode: m, title: $('rs_title').value, url: $('rs_url')?.value ?? form.url, heading: $('rs_heading').value, private: $('rs_private').checked, more: $('rs-main').querySelector('.rs-more').open }); draw(); },
    // 파일 열기: PDF · 사진은 새 창에서 보고, 나머지는 원래 이름으로 내려받는다
    file: async (id) => {
      const l = link(id), view = /\.(pdf|png|jpe?g|webp|gif)$/i.test(l.fileName ?? ''), w = view ? window.open('', '_blank') : null;
      try {
        toast('파일을 받는 중…');
        const u = URL.createObjectURL(await rs.getFile(me, l));
        if (w) { w.opener = null; w.location.replace(u); } else { const a = document.createElement('a'); a.href = u; a.download = l.fileName || l.title; a.click(); }
        setTimeout(() => URL.revokeObjectURL(u), 60000);
      } catch (e) { w?.close(); toast(e); }
    },
    saveLink: async () => {
      const p = { id: form.id, page: form.page, title: $('rs_title').value.trim(), url: $('rs_url')?.value.trim() ?? '', heading: $('rs_heading').value.trim(),
        sort: Number($('rs_sort').value) || 0, year: Number($('rs_year').value) || null, private: $('rs_private').checked, embed: $('rs_embed')?.checked ?? false };
      const isFile = form.id ? !!form.file : form.mode === 'file', file = $('rs_file')?.files[0];
      if (isFile && !form.id && !file) return toast('올릴 파일을 골라 주세요');
      if (!p.title) return toast('이름을 적어 주세요');
      if (isFile) {   // 새 파일은 먼저 올리고 나서 적는다. 적다가 실패하면 올린 파일을 도로 지운다
        if (form.id) return act(() => rs.saveLink(me, p), '저장했어요');
        toast('파일을 올리는 중…');
        return act(async () => { const up = await rs.upload(me, file); try { await rs.saveLink(me, { ...p, url: '', ...up }); } catch (e) { await rs.removeFiles(me, [up.path]).catch(() => {}); throw e; } }, '올렸어요');
      }
      try { if (!p.url && form.id && form.private) p.url = await rs.open(me, form.id); } catch (e) { return toast(e); }   // 주소를 비워 두면 전의 주소 그대로
      act(() => rs.saveLink(me, p), '저장했어요');
    },
    newTop: () => { form = { kind: 'page', parent: null, title: '', sort: kids(null).length, year }; draw(); },
    newSub: () => { form = { kind: 'page', parent: top, title: '', sort: kids(top).length }; draw(); },
    editPage: () => { form = { kind: 'page', ...page(sub ?? top) }; draw(); },
    savePage: () => { const title = $('rs_title').value.trim(); if (!title) return toast('이름을 적어 주세요'); const y = Number($('rs_year').value) || null; if (y != null && year != null) year = y;
      const f = form, p = { id: f.id, parent: f.parent, title, sort: Number($('rs_sort').value) || 0, year: y, calendar: $('rs_cal')?.checked ?? false };
      // 새로 만든 묶음은 바로 그 묶음으로 옮겨 가서, 이어서 링크를 넣을 수 있게 한다
      act(async () => { const id = await rs.savePage(me, p); if (!f.id && id) { if (f.parent) sub = id; else { top = id; sub = null; } } }, f.id ? '저장했어요' : '만들었어요. 이제 자료를 넣어 보세요');
    },
    delPage: () => {
      const p = page(sub ?? top), ids = [p.id, ...kids(p.id).map((x) => x.id)], n = B.links.filter((l) => ids.includes(l.page)).length;
      const paths = B.links.filter((l) => ids.includes(l.page) && l.file && l.path).map((l) => l.path);
      if (sure(`'${p.title}' 묶음을 지울까요?\n안에 든 자료 ${n}개도 함께 지워지고 되돌릴 수 없습니다.${paths.length ? `\n여기에 올린 파일 ${paths.length}개도 지워집니다.` : ''} (링크가 가리키는 드라이브의 파일은 지워지지 않습니다)`))
        act(async () => { await rs.removeFiles(me, paths); await rs.deletePage(me, p.id); }, '지웠어요');
    },
    log: async () => {
      try {
        const rows = await rs.logList(me);
        $('rs-main').innerHTML = `<div class="dy-row rs-admin"><button class="btn small ghost" data-act="cancel">← 온라인 교무실로</button></div>
          <div class="card"><h2>개인정보 자료 열람 기록</h2><p class="muted">최근 200건까지 보입니다.</p>
          <div class="scroll"><table><tr><th>때</th><th>누가</th><th>자료</th></tr>${rows.map((r) => `<tr><td class="nowrap">${esc(r.at)}</td><td>${esc(r.name)} <span class="muted">${esc(r.email)}</span></td><td>${esc(r.title)}</td></tr>`).join('') || '<tr><td colspan="3" class="muted">아직 기록이 없어요</td></tr>'}</table></div></div>`;
      } catch (e) { toast(e); }
    },
  };

  root.innerHTML = '<div id="rs-main"></div><div class="dy-toast" id="rs-toast" role="status"></div>';
  root.onclick = (e) => {
    const y = e.target.closest('[data-year]'); if (y) { year = y.dataset.year === 'all' ? null : Number(y.dataset.year); localStorage.setItem('rs_year', y.dataset.year); sub = null; form = null; return draw(); }
    const t = e.target.closest('[data-top]'); if (t) { top = t.dataset.top; sub = null; form = null; return draw(); }
    const s = e.target.closest('[data-sub]'); if (s) { sub = s.dataset.sub || null; form = null; return draw(); }
    const el = e.target.closest('[data-act]'); if (el) acts[el.dataset.act](el.dataset.id);
  };
  // 파일을 고르면, 이름 칸이 비어 있을 때 파일 이름(확장자 빼고)을 넣어 준다
  root.onchange = (e) => { if (e.target.id === 'rs_file' && e.target.files[0] && !$('rs_title').value.trim()) $('rs_title').value = e.target.files[0].name.replace(/\.[^.]+$/, ''); };
  draw();
}
