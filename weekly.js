// 주간업무계획 — 온라인 교무실 방의 "주간업무계획" 칸 (files.js 가 불러 쓴다)
//   선생님: 주를 골라 업무별로 올라온 글과 링크 버튼을 본다. 어느 업무에나 글 · 링크를 올릴 수 있고, 자기가 올린 것은 고치고 지운다
//   관리자 · 자료관리자: "업무 · 담당자 고치기"에서 부서 · 담당업무 · 담당자를 넣고 고치고 지운다. 남이 올린 글도 고치고 지울 수 있다
import { wk, monday, addDays, schoolYear } from './weekly-api.js';
import { sure } from './ask.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
// 글 안에 적힌 https 주소는 누를 수 있게 바꾼다
const text = (s) => esc(s).replace(/https:\/\/[^\s<]+/g, (u) => `<a class="link" href="${u}" target="_blank" rel="noopener noreferrer">${u}</a>`);
const DOW = '일월화수목금토';
const dayLabel = (iso) => { const [y, m, d] = iso.split('-').map(Number); return `${m}.${d}.(${DOW[new Date(y, m - 1, d).getDay()]})`; };
const md = (iso) => { const [, m, d] = iso.split('-').map(Number); return `${m}.${d}.`; };

// start: 처음 보여 줄 주(월요일), day: 달력에서 고르고 온 날짜 (새로 올릴 때 날짜 칸에 미리 들어간다)
export async function mountWeekly(root, me, start, day) {
  let B, week = start ?? monday(), editing = false, form = null, busy = false;
  const $ = (id) => root.querySelector('#' + id);
  const toast = (m) => { const t = $('wk-toast'); if (!t) return; t.textContent = String(m?.message ?? m); t.style.display = 'block'; clearTimeout(toast.t); toast.t = setTimeout(() => (t.style.display = 'none'), 3500); };
  const load = async () => { B = await wk.boot(me, week); };
  const act = async (work, done) => { if (busy) return; busy = true; try { await work(); form = null; await load(); draw(); if (done) toast(done); } catch (e) { toast(e); } finally { busy = false; } };

  root.innerHTML = '<div class="card">불러오는 중…</div>';
  try { await load(); }
  catch (e) { root.innerHTML = `<div class="card"><h2>주간업무계획을 열 수 없어요</h2><p>${esc(e.message ?? e)}</p><p class="muted">서버에 0011_years_weekly.sql 을 아직 실행하지 않았다면 먼저 실행해 주세요.</p></div>`; return; }

  const duty = (id) => B.duties.find((d) => d.id === id);
  const post = (id) => B.posts.find((p) => p.id === id);

  const postForm = (f) => `<div class="wk-form"><label for="wk_body">글 (비워도 됩니다)</label><textarea id="wk_body" rows="3" maxlength="2000" placeholder="이번 주 계획이나 공지를 적어 주세요">${esc(f.body)}</textarea>
      <div class="row2"><div><label for="wk_lt">링크 버튼 이름</label><input id="wk_lt" maxlength="60" value="${esc(f.linkTitle)}" placeholder="예: 생활기록부 기재 요령"></div>
      <div><label for="wk_lu">링크 주소 (https:// 로 시작)</label><input id="wk_lu" maxlength="600" value="${esc(f.linkUrl)}" placeholder="https://"></div></div>
      <label for="wk_day">날짜 (고르면 달력의 그 날에 나타납니다. 비워도 됩니다)</label><input id="wk_day" type="date" value="${esc(f.day ?? '')}">
      <div class="chk gap"><label><input type="checkbox" id="wk_imp" ${f.important ? 'checked' : ''}> 중요</label>
        <label><input type="checkbox" id="wk_agenda" ${f.agenda ? 'checked' : ''}> 교무회의에서 논의할 안건</label>
        <label><input type="checkbox" id="wk_pin" ${f.pinned ? 'checked' : ''}> 📌 매주 보이게 고정</label></div>
      <div class="dy-row"><button class="btn small" data-wk="savePost">${f.id ? '고친 내용 저장' : '올리기'}</button><button class="btn small ghost" data-wk="cancel">취소</button></div></div>`;

  const postHtml = (p) => (form?.kind === 'post' && form.id === p.id ? postForm(form) : `<div class="wk-post ${p.important ? 'imp' : ''} ${p.pinned ? 'pin' : ''}">
      ${p.pinned ? '<span class="pill wk-pin">📌 매주 고정</span> ' : ''}${p.important ? '<span class="pill st-수정">중요</span> ' : ''}${p.agenda ? '<span class="pill">회의 안건</span> ' : ''}${p.day ? `<span class="pill mint">📅 ${dayLabel(p.day)}</span> ` : ''}
      ${p.body ? `<div class="wk-body">${text(p.body)}</div>` : ''}
      ${p.linkUrl ? `<a class="btn small wk-link" href="${esc(p.linkUrl)}" target="_blank" rel="noopener noreferrer">${esc(p.linkTitle || '링크 열기')} ↗</a>` : ''}
      <div class="wk-meta muted">${esc(p.author)} · ${esc(p.at)}
        ${p.mine || B.canManage ? `<button class="link" data-wk="pin" data-id="${p.id}">${p.pinned ? '고정 풀기' : '매주 고정'}</button><button class="link" data-wk="editPost" data-id="${p.id}">고치기</button><button class="link danger" data-wk="delPost" data-id="${p.id}">지우기</button>` : ''}</div></div>`);

  const dutyHtml = (d) => {
    const posts = B.posts.filter((p) => p.duty === d.id);
    return `<div class="line wk-duty"><div class="wk-name"><b>${esc(d.title)}</b>${d.person ? ` <span class="muted">${esc(d.person)}</span>` : ''}
        <span class="rs-tools">${editing ? `<button class="btn small ghost" data-wk="editDuty" data-id="${d.id}">고치기</button><button class="btn small danger" data-wk="delDuty" data-id="${d.id}">지우기</button>`
          : `<button class="btn small ghost" data-wk="newPost" data-id="${d.id}">+ 올리기</button>`}</span></div>
      ${posts.map(postHtml).join('')}${form?.kind === 'post' && !form.id && form.duty === d.id ? postForm(form) : ''}</div>`;
  };

  function dutyForm() {
    const f = form;
    if (f?.kind === 'duty') return `<div class="card rs-form"><h3>${f.id ? '업무 고치기' : '업무 넣기'}</h3>
      <div class="row2"><div><label for="wk_dept">부서</label><input id="wk_dept" maxlength="40" value="${esc(f.dept)}" placeholder="예: 교무기획부"></div>
      <div><label for="wk_title">담당업무</label><input id="wk_title" maxlength="60" value="${esc(f.title)}" placeholder="예: 수업계"></div></div>
      <div class="row2"><div><label for="wk_person">담당자</label><input id="wk_person" maxlength="40" value="${esc(f.person)}" placeholder="예: 홍길동"></div>
      <div><label for="wk_sort">순서 (작은 수가 앞)</label><input id="wk_sort" type="number" value="${f.sort ?? 0}"></div></div>
      <div class="dy-row"><button class="btn" data-wk="saveDuty">저장</button><button class="btn ghost" data-wk="cancel">취소</button></div></div>`;
    if (f?.kind === 'bulk') return `<div class="card rs-form"><h3>여러 업무 한꺼번에 넣기</h3>
      <label for="wk_bulk">한 줄에 하나씩 "부서, 담당업무, 담당자". 기존 주간업무계획 시트에서 부서 · 담당업무 · 담당자 세 칸을 복사해 붙여도 됩니다 (부서 칸이 비어 있으면 윗줄의 부서를 따릅니다)</label>
      <textarea id="wk_bulk" rows="8" placeholder="교무기획부, 교무기획, 홍길동&#10;교무기획부, 수업계, 김하늘"></textarea>
      <div class="dy-row"><button class="btn" data-wk="saveBulk">넣기</button><button class="btn ghost" data-wk="cancel">취소</button></div></div>`;
    return '';
  }

  function draw() {
    const now = monday(), depts = [];
    for (const d of B.duties) { let g = depts.find((x) => x.name === d.dept); if (!g) depts.push(g = { name: d.dept, items: [] }); g.items.push(d); }
    const body = depts.map((g) => `<div class="card">${g.name ? `<h3>${esc(g.name)}</h3>` : ''}${g.items.map(dutyHtml).join('')}</div>`).join('')
      || `<div class="card"><p class="muted">${B.year}학년도 업무표가 아직 없어요.${B.canManage ? ' "업무 · 담당자 고치기"에서 넣을 수 있습니다.' : ''}</p>
          ${B.canManage && B.prev ? `<div class="dy-row"><button class="btn small" data-wk="copy">${B.year - 1}학년도 업무표 그대로 가져오기</button></div>` : ''}</div>`;
    root.innerHTML = `<div class="wk-head">
        <button class="btn small ghost" data-wk="go" data-id="-7" aria-label="지난 주">◀ 지난 주</button>
        <div class="wk-when"><b>${md(week)} ~ ${md(addDays(week, 4))}</b><span class="muted">${B.year}학년도${week === now ? ' · 이번 주' : ''}</span></div>
        <button class="btn small ghost" data-wk="go" data-id="7" aria-label="다음 주">다음 주 ▶</button>
        ${week === now ? '' : '<button class="btn small" data-wk="today">이번 주로</button>'}</div>
      <div class="note">업무마다 <b>+ 올리기</b>로 글이나 링크를 올릴 수 있습니다. 링크는 이름을 붙인 버튼으로 보이고, 날짜를 고르면 달력에도 나타납니다. 매주 되풀이되는 안내나 자주 쓰는 링크는 <b>매주 고정</b>해 두면 모든 주에 보입니다. 올린 사람의 이름이 함께 남습니다.</div>
      ${B.canManage ? `<div class="dy-row rs-admin"><button class="btn small ${editing ? '' : 'ghost'}" data-wk="toggle">${editing ? '업무 · 담당자 고치기 끝내기' : '업무 · 담당자 고치기'}</button>
        ${editing ? '<button class="btn small ghost" data-wk="newDuty">업무 넣기</button><button class="btn small ghost" data-wk="bulk">여러 업무 한꺼번에 넣기</button>' : ''}</div>` : ''}
      ${dutyForm()}${body}
      <div class="dy-toast" id="wk-toast" role="status"></div>`;
  }

  // 붙여 넣은 표 읽기: 부서가 비면 윗줄 부서, 부서 · 업무가 다 비고 이름만 있으면 윗줄 업무의 담당자에 덧붙인다
  function parseBulk(textValue) {
    const rows = []; let dept = '';
    for (const line of textValue.split(/\r?\n/)) {
      if (!line.trim()) continue;
      const [a = '', b = '', c = ''] = line.split(line.includes('\t') ? '\t' : ',').map((x) => x.trim());
      if (a) dept = a;
      if (!b) { if (c && !a && rows.length) { const last = rows[rows.length - 1]; last.person = [last.person, c].filter(Boolean).join(', '); continue; } if (a && !c) continue; throw new Error(`담당업무가 없는 줄이 있어요: ${line.trim()}`); }
      rows.push({ dept, title: b, person: c });
    }
    return rows;
  }

  const acts = {
    go: (n) => act(async () => { week = addDays(week, Number(n)); }),
    today: () => act(async () => { week = monday(); }),
    toggle: () => { editing = !editing; form = null; draw(); },
    cancel: () => { form = null; draw(); },
    newPost: (id) => { form = { kind: 'post', duty: id, body: '', linkTitle: '', linkUrl: '', day: day ?? '' }; draw(); $('wk_body')?.focus(); },
    editPost: (id) => { form = { kind: 'post', ...post(id) }; draw(); },
    savePost: () => {
      const p = { id: form.id, duty: form.duty, week, body: $('wk_body').value.trim(), linkTitle: $('wk_lt').value.trim(), linkUrl: $('wk_lu').value.trim(), day: $('wk_day').value || null, important: $('wk_imp').checked, agenda: $('wk_agenda').checked, pinned: $('wk_pin').checked };
      if (!p.body && !p.linkUrl) return toast('글이나 링크 가운데 하나는 적어 주세요');
      if (p.linkUrl && !/^https:\/\/\S+$/.test(p.linkUrl)) return toast('링크 주소는 https:// 로 시작해야 합니다');
      if (p.linkUrl && !p.linkTitle) return toast('링크 버튼에 보일 이름을 적어 주세요');
      act(() => wk.savePost(me, p), form.id ? '고쳤어요' : '올렸어요');
    },
    // 고정 · 풀기: 다른 내용은 그대로 두고 고정만 바꾼다
    pin: (id) => { const p = post(id); act(() => wk.savePost(me, { ...p, week, pinned: !p.pinned }), p.pinned ? '고정을 풀었어요. 처음 올린 주에만 보입니다' : '매주 보이게 고정했어요'); },
    delPost: (id) => { const p = post(id); if (sure(`${p.mine ? '올린' : p.author + ' 님이 올린'} 이 내용을 지울까요?${p.pinned ? '\n매주 고정한 내용이라 모든 주에서 사라집니다.' : ''}\n되돌릴 수 없습니다.`)) act(() => wk.deletePost(me, id), '지웠어요'); },
    newDuty: () => { form = { kind: 'duty', dept: '', title: '', person: '', sort: B.duties.length }; draw(); },
    bulk: () => { form = { kind: 'bulk' }; draw(); },
    editDuty: (id) => { form = { kind: 'duty', ...duty(id) }; draw(); window.scrollTo({ top: root.offsetTop, behavior: 'smooth' }); },
    saveDuty: () => {
      const r = { id: form.id, dept: $('wk_dept').value.trim(), title: $('wk_title').value.trim(), person: $('wk_person').value.trim(), sort: Number($('wk_sort').value) || 0 };
      if (!r.title) return toast('담당업무 이름을 적어 주세요');
      act(() => wk.saveDuties(me, B.year, [r]), '저장했어요');
    },
    saveBulk: () => {
      let rows; try { rows = parseBulk($('wk_bulk').value); } catch (e) { return toast(e); }
      if (!rows.length) return toast('한 줄에 하나씩 적어 주세요');
      act(() => wk.saveDuties(me, B.year, rows), `업무 ${rows.length}개를 넣었어요`);
    },
    delDuty: (id) => {
      const d = duty(id);
      if (sure(`'${d.title}' 업무를 ${B.year}학년도 업무표에서 지울까요?\n이 업무에 올라온 글과 링크도 (지난 주들 것까지) 모두 지워지고 되돌릴 수 없습니다.\n담당자만 바뀌었다면 지우지 말고 "고치기"를 써 주세요.`)) act(() => wk.deleteDuty(me, id), '지웠어요');
    },
    copy: () => act(() => wk.copyDuties(me, B.year - 1, B.year), '가져왔어요'),
  };

  root.onclick = (e) => { const el = e.target.closest('[data-wk]'); if (el) acts[el.dataset.wk](el.dataset.id); };
  draw();
}
