// 창체동아리 — 동아리 만들기 · 신청 · 마감 정리
//   학생      : 동아리 목록에서 한 곳에 신청 (기간 안에는 바꾸거나 취소할 수 있다), 만드는 기간에는 새 동아리를 올릴 수 있다
//   선생님    : 현황과 신청 학생 명단 보기, 만드는 기간에는 새 동아리를 올릴 수 있다
//   창체관리자: 기간 · 인원 설정, 기존 동아리 넣기, 고치기, 마감 정리(미달 폐쇄), 되살리기 · 제거, 명단 내려받기
import { cl } from './club-api.js';
import { makeXlsx, readTable } from './xlsx.js';
import { sure } from './ask.js';

const ROLE = { student: '학생', teacher: '선생님', manager: '창체관리자' };
const STATUS = { open: '모집 중', confirmed: '확정', closed: '폐쇄' };
const TABS = {
  student: [['list', '동아리 신청'], ['make', '새 동아리 만들기']],
  teacher: [['list', '동아리 현황'], ['make', '새 동아리 만들기']],
  manager: [['list', '동아리 현황'], ['make', '동아리 넣기'], ['set', '기간 · 인원 설정']],
};
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const $ = (id) => document.getElementById(id);
const val = (id) => $(id)?.value ?? '';
const md = (d) => (d ? `${Number(d.slice(5, 7))}월 ${Number(d.slice(8, 10))}일` : '');
const today = () => { const d = new Date(), p = (n) => String(n).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`; };
// 기간 한 줄: "12월 8일 ~ 12월 12일 (진행 중)"
function period(from, to) {
  if (!from || !to) return '<span class="pill gray">아직 정하지 않음</span>';
  const t = today(), state = t < from ? ['예정', 'gray'] : t > to ? ['끝남', 'gray'] : ['진행 중', 'mint'];
  return `${md(from)} ~ ${md(to)} <span class="pill ${state[1]}">${state[0]}</span>`;
}

export async function mountClub(root, me) {
  let B, tab, main;
  const toast = (m) => { const t = $('cl-toast'); if (!t) return; t.textContent = String(m?.message ?? m); t.style.display = 'block'; clearTimeout(toast.t); toast.t = setTimeout(() => (t.style.display = 'none'), 3000); };
  // 일을 하고 나면 서버에서 다시 받아 지금 탭을 다시 그린다
  const act = async (work, done, next) => { try { const r = await work(); await reload(next ?? tab); if (done) toast(typeof done === 'function' ? done(r) : done); } catch (e) { toast(e); } };

  root.innerHTML = '<div class="card">불러오는 중…</div>';
  try { B = await cl.boot(me); }
  catch (e) { root.innerHTML = `<div class="card"><h2>들어올 수 없어요</h2><p>${esc(e.message ?? e)}</p></div>`; return; }
  const role = B.me.role, tabs = TABS[role];
  root.innerHTML = `<p class="muted dy-who" id="cl-who"></p><div class="card cl-period" id="cl-period"></div>
    <nav class="dy-nav">${tabs.map((t) => `<button data-tab="${t[0]}">${t[1]}</button>`).join('')}</nav>
    <div id="cl-main"></div><div class="dy-toast" id="cl-toast" role="status"></div>`;
  main = $('cl-main');

  const views = { list, make, set };
  function go(t, arg) {
    tab = t;
    $('cl-who').textContent = `${B.settings.title} · ${B.me.name} (${ROLE[role]})`;
    $('cl-period').innerHTML = `<div><b>동아리 만드는 기간</b> ${period(B.settings.createFrom, B.settings.createTo)}</div><div><b>신청 기간</b> ${period(B.settings.applyFrom, B.settings.applyTo)}</div>`;
    root.querySelectorAll('.dy-nav button').forEach((x) => x.classList.toggle('on', x.dataset.tab === t));
    views[t](arg);
  }
  async function reload(t) { B = await cl.boot(me); go(t); }

  const club = (id) => B.clubs.find((c) => c.id === id);
  const acts = {
    apply: (id) => act(() => cl.apply(me, id), `${club(id).name}에 신청했어요`),
    cancel: () => { if (sure('신청을 취소할까요?')) act(() => cl.cancel(me), '신청을 취소했어요'); },
    edit: (id) => go('make', club(id)),
    close: (id) => { if (sure(`${club(id).name}을(를) 폐쇄할까요?\n신청 기록은 남아 있어서 나중에 되살릴 수 있습니다.`)) act(() => cl.setStatus(me, id, 'closed'), '폐쇄했어요'); },
    revive: (id) => act(() => cl.setStatus(me, id, 'open'), '되살렸어요. 다시 모집 중입니다'),
    confirm1: (id) => act(() => cl.setStatus(me, id, 'confirmed'), '확정했어요'),
    remove: (id) => { if (sure(`${club(id).name}을(를) 완전히 지울까요?\n신청 기록도 함께 지워지고 되돌릴 수 없습니다.`)) act(() => cl.remove(me, id), '지웠어요'); },
    settle: () => {
      const open = B.clubs.filter((c) => c.status === 'open'), under = open.filter((c) => c.count < c.min);
      if (!open.length) return toast('모집 중인 동아리가 없어요');
      if (sure(`마감 정리를 할까요?\n\n확정 ${open.length - under.length}개 · 폐쇄 ${under.length}개${under.length ? '\n폐쇄: ' + under.map((c) => `${c.name}(${c.count}/${c.min}명)`).join(', ') : ''}\n\n폐쇄된 동아리는 나중에 되살릴 수 있습니다.`))
        act(() => cl.settle(me), (r) => `확정 ${r.confirmed}개 · 폐쇄 ${r.closed}개로 정리했어요`);
    },
    csv, saveClub, bulk, saveSet,
    template: () => template().catch(toast), pick: () => $('c_file').click(),
  };
  root.onclick = (e) => {
    const t = e.target.closest('[data-tab]'); if (t) return go(t.dataset.tab);
    const el = e.target.closest('[data-act]'); if (el) acts[el.dataset.act](el.dataset.id, el);
  };

  // ───────── 동아리 목록
  function card(c) {
    const my = B.myClub === c.id, full = c.count >= c.max, under = c.count < c.min, live = c.status !== 'closed';
    const pills = [`<span class="pill ${c.kind === 'new' ? '' : 'gray'}">${c.kind === 'new' ? '새 동아리' : '기존 동아리'}</span>`,
      `<span class="pill ${c.status === 'closed' ? 'st-수정' : c.status === 'confirmed' ? 'mint' : 'gray'}">${STATUS[c.status]}</span>`,
      c.status === 'open' && under ? `<span class="pill st-수정">${c.min - c.count}명 더 모여야 유지</span>` : '',
      live && full ? '<span class="pill gray">정원 마감</span>' : '', my ? '<span class="pill mint">내가 신청함</span>' : ''].join(' ');
    let btn = '';
    if (role === 'student' && live && B.phase.apply) {
      btn = my ? '<button class="btn small ghost" data-act="cancel">신청 취소</button>'
        : full ? '' : `<button class="btn small" data-act="apply" data-id="${c.id}">${B.myClub ? '이 동아리로 바꾸기' : '신청하기'}</button>`;
    }
    if (role === 'manager') {
      btn = `<button class="btn small ghost" data-act="edit" data-id="${c.id}">고치기</button>` + (live
        ? (c.status === 'open' ? `<button class="btn small ghost" data-act="confirm1" data-id="${c.id}">확정</button>` : `<button class="btn small ghost" data-act="revive" data-id="${c.id}">다시 모집</button>`)
          + `<button class="btn small danger" data-act="close" data-id="${c.id}">폐쇄</button>`
        : `<button class="btn small" data-act="revive" data-id="${c.id}">되살리기</button><button class="btn small danger" data-act="remove" data-id="${c.id}">제거</button>`);
    }
    return `<div class="card"><div>${pills}</div><h3>${esc(c.name)}</h3>
      ${c.intro ? `<div class="cl-intro">${esc(c.intro)}</div>` : ''}
      <div class="muted">지도교사 ${esc(c.teacher || '미정')}${c.kind === 'new' && c.creator ? ' · 만든 사람 ' + esc(c.creator) : ''}</div>
      <div class="bar"><i style="width:${Math.min(100, Math.round(c.count / c.max * 100))}%"></i></div>
      <div class="muted">현재 <b>${c.count}명</b> · 최소 ${c.min}명 · 최대 ${c.max}명</div>
      ${c.members ? `<details><summary>신청 학생 (${c.members.length})</summary>${c.members.map((m) => `<div class="line">${esc(m.grade)} ${esc(m.cls)}반 ${esc(m.name)} <span class="muted">${esc(m.code)}</span></div>`).join('') || '<div class="muted">아직 없어요</div>'}</details>` : ''}
      ${btn ? `<div class="dy-row">${btn}</div>` : ''}</div>`;
  }
  function list() {
    const live = B.clubs.filter((c) => c.status !== 'closed'), closed = B.clubs.filter((c) => c.status === 'closed'), mine = club(B.myClub);
    live.sort((a, b) => (b.id === B.myClub) - (a.id === B.myClub));
    let top = '';
    if (role === 'student') {
      top = mine ? (mine.status === 'closed'
          ? `<div class="note warn-box"><b>${esc(mine.name)}</b>이(가) 인원 미달로 폐쇄되었습니다. ${B.phase.apply ? '다른 동아리에 다시 신청해 주세요.' : '다시 신청할 수 있는 기간을 선생님께 확인해 주세요.'}</div>`
          : `<div class="note mint">지금 <b>${esc(mine.name)}</b>에 신청되어 있습니다.${B.phase.apply ? ' 신청 기간 안에는 바꾸거나 취소할 수 있어요.' : ''}</div>`)
        : `<div class="note">${B.phase.apply ? '한 곳을 골라 신청하세요. 신청 기간 안에는 바꿀 수 있어요.' : '지금은 신청 기간이 아닙니다. 목록만 볼 수 있어요.'}</div>`;
    } else if (role === 'manager') {
      top = `<div class="dy-row cl-tools"><button class="btn small" data-act="settle">마감 정리 (미달 폐쇄)</button><button class="btn small ghost" data-act="csv">명단 내려받기</button></div>`;
    }
    const total = B.clubs.reduce((n, c) => n + (c.status === 'closed' ? 0 : c.count), 0);
    main.innerHTML = `${top}<h2>동아리 ${live.length}개 <span class="muted">· 신청 ${total}명</span></h2>
      <div class="grid">${live.map(card).join('') || '<div class="card muted">아직 등록된 동아리가 없어요</div>'}</div>
      ${closed.length ? `<details class="card cl-closed" ${role === 'manager' ? 'open' : ''}><summary>폐쇄된 동아리 (${closed.length})</summary><div class="grid">${closed.map(card).join('')}</div></details>` : ''}`;
  }

  // ───────── 새 동아리 만들기 / (창체관리자) 넣기 · 고치기
  function make(c) {
    const mgr = role === 'manager', s = B.settings;
    if (!mgr && !B.phase.create) {
      main.innerHTML = `<div class="card"><h2>지금은 동아리를 만드는 기간이 아니에요</h2><p class="muted">만드는 기간: ${period(s.createFrom, s.createTo)}</p></div>`; return;
    }
    c ??= {};
    main.innerHTML = `<div class="card"><h2>${c.id ? '동아리 고치기' : mgr ? '동아리 넣기' : '새 동아리 만들기'}</h2>
      ${mgr ? '' : `<p class="muted">올리면 목록에 바로 보입니다. 신청 기간에 최소 ${s.min}명이 모이면 새 동아리로 확정되고, 모자라면 폐쇄됩니다.${role === 'student' ? ' 만든 사람은 자동으로 신청됩니다.' : ''}</p>`}
      <label for="c_name">동아리 이름</label><input id="c_name" value="${esc(c.name)}" maxlength="30">
      <label for="c_intro">무엇을 하는 동아리인가요?</label><textarea id="c_intro" maxlength="300">${esc(c.intro)}</textarea>
      <label for="c_teacher">지도교사 ${mgr ? '' : '(정해지지 않았으면 비워 두세요)'}</label><input id="c_teacher" value="${esc(c.teacher ?? (role === 'teacher' ? B.me.name : ''))}" maxlength="20">
      ${mgr ? `<div class="row2"><div><label for="c_kind">구분</label><select id="c_kind"><option value="existing" ${c.kind !== 'new' ? 'selected' : ''}>기존 동아리</option><option value="new" ${c.kind === 'new' ? 'selected' : ''}>새 동아리</option></select></div>
        <div class="row2"><div><label for="c_min">최소 인원</label><input id="c_min" type="number" min="1" value="${c.min ?? s.min}"></div><div><label for="c_max">최대 인원</label><input id="c_max" type="number" min="1" value="${c.max ?? s.max}"></div></div></div>` : ''}
      <div class="dy-row"><button class="btn" data-act="saveClub" data-id="${c.id ?? ''}">${c.id ? '고친 내용 저장' : mgr ? '넣기' : '동아리 올리기'}</button>${c.id ? '<button class="btn ghost" data-tab="list">취소</button>' : ''}</div></div>
      ${mgr && !c.id ? `<div class="card"><h3>기존 동아리 한꺼번에 넣기</h3>
        <p class="muted"><b>엑셀로 넣기</b> — 양식을 내려받아 채운 뒤 그 파일을 올립니다. 동아리 이름만 꼭 적고, 나머지 칸은 비워도 됩니다.</p>
        <div class="dy-row cl-excel"><button class="btn ghost" data-act="template">엑셀 양식 내려받기</button><button class="btn" data-act="pick">엑셀 파일 올리기</button>
          <input type="file" id="c_file" accept=".xlsx,.csv" hidden></div>
        <p class="muted cl-or"><b>직접 적어 넣기</b> — 한 줄에 하나씩: 이름, 지도교사, 소개 (시트에서 복사해 붙여도 됩니다)</p>
        <textarea id="c_bulk" class="tall" placeholder="밴드부, 김음악, 합주와 축제 공연&#10;미술부"></textarea>
        <div class="dy-row"><button class="btn ghost" data-act="bulk">적은 내용 넣기</button></div></div>` : ''}`;
    const file = $('c_file');
    if (file) file.onchange = async () => {
      try { await upload(file.files[0]); } catch (e) { toast(e); }
      file.value = '';     // 같은 파일을 고쳐서 다시 올릴 수 있게 비운다
    };
  }
  function saveClub(id) {
    const p = { id: id || null, name: val('c_name').trim(), intro: val('c_intro'), teacher: val('c_teacher'), kind: val('c_kind') || 'new', min: val('c_min'), max: val('c_max') };
    if (!p.name) return toast('동아리 이름을 적어 주세요');
    if (role === 'manager' && !(Number(p.max) >= Number(p.min) && Number(p.min) >= 1)) return toast('최대 인원은 최소 인원보다 작을 수 없어요');
    act(() => (id ? cl.saveClub(me, p) : cl.create(me, p)), id ? '저장했어요' : role === 'student' ? '동아리를 올렸어요. 자동으로 신청되었습니다' : '동아리를 올렸어요', 'list');
  }
  // 여러 동아리를 한꺼번에 넣는다. 이미 있는 이름과 목록 안에서 겹치는 이름은 건너뛰고, 몇 개를 넣고 건너뛰었는지 알려 준다
  function addMany(items) {
    const seen = new Set(B.clubs.map((c) => c.name.toLowerCase())), fresh = [], skipped = [];
    for (const it of items) { const k = it.name.toLowerCase(); if (seen.has(k)) skipped.push(it.name); else { seen.add(k); fresh.push(it); } }
    if (!fresh.length) return toast(skipped.length ? '모두 이미 있는 동아리예요' : '넣을 동아리가 없어요');
    if (!sure(`동아리 ${fresh.length}개를 넣을까요?\n\n${fresh.map((f) => f.name).join(', ')}${skipped.length ? `\n\n이미 있어서 건너뜀: ${skipped.join(', ')}` : ''}`, () => addMany(items))) return;
    act(async () => { for (const it of fresh) await cl.create(me, { ...it, kind: 'existing' }); }, `${fresh.length}개를 넣었어요${skipped.length ? ` (${skipped.length}개는 이미 있어 건너뜀)` : ''}`, 'list');
  }
  function bulk() {
    const rows = val('c_bulk').split(/\r?\n/).map((l) => l.split(/[,\t]/).map((x) => x.trim())).filter((r) => r[0]);
    if (!rows.length) return toast('한 줄에 하나씩 적어 주세요');
    addMany(rows.map(([name, teacher = '', ...rest]) => ({ name, teacher, intro: rest.join(', ') })));
  }
  // 엑셀 양식: 첫 줄은 칸 이름, 둘째 줄은 예시 (예시 줄은 올려도 들어가지 않는다)
  const COLS = ['동아리 이름', '지도교사', '소개', '최소 인원', '최대 인원'];
  async function template() {
    const s = B.settings, blob = await makeXlsx([COLS, ['(예시) 밴드부', '홍길동', '합주와 학교 축제 공연', s.min, s.max]], [22, 12, 40, 10, 10]);
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = '창체동아리 양식.xlsx'; a.click(); URL.revokeObjectURL(a.href);
    toast('양식을 내려받았어요. 둘째 줄 예시는 지우지 않아도 됩니다');
  }
  async function upload(f) {
    if (!f) return;
    const rows = await readTable(f), s = B.settings, items = [];
    const num = (x, name, what) => { if (x === '' || x == null) return ''; const n = Number(x); if (!Number.isInteger(n) || n < 1) throw new Error(`${name}: ${what}은 1 이상의 숫자로 적어 주세요`); return n; };
    for (const [name = '', teacher = '', intro = '', mn = '', mx = ''] of rows) {
      if (!name || name === COLS[0] || name.startsWith('(예시)')) continue;      // 칸 이름 줄과 예시 줄은 건너뛴다
      const min = num(mn, name, '최소 인원'), max = num(mx, name, '최대 인원');
      if ((max || s.max) < (min || s.min)) throw new Error(`${name}: 최대 인원이 최소 인원보다 작아요`);
      items.push({ name, teacher, intro, min, max });
    }
    if (!items.length) return toast('파일에서 동아리를 찾지 못했어요. 첫 칸에 동아리 이름을 적어 주세요');
    addMany(items);
  }

  // ───────── 창체관리자: 기간 · 인원 설정
  function set() {
    const s = B.settings;
    main.innerHTML = `<div class="card"><h2>기간 · 인원 설정</h2>
      <label for="s_title">제목</label><input id="s_title" value="${esc(s.title)}" maxlength="40">
      <h3>동아리 만드는 기간</h3><p class="muted">이 기간에만 학생과 선생님이 새 동아리를 올릴 수 있습니다. 창체관리자는 언제든 넣을 수 있습니다.</p>
      <div class="row2"><div><label for="s_cf">시작일</label><input id="s_cf" type="date" value="${esc(s.createFrom)}"></div><div><label for="s_ct">마지막 날</label><input id="s_ct" type="date" value="${esc(s.createTo)}"></div></div>
      <h3>신청 기간</h3><p class="muted">이 기간에만 학생이 신청 · 변경 · 취소할 수 있습니다. 마지막 날 밤 12시까지 열려 있습니다.</p>
      <div class="row2"><div><label for="s_af">시작일</label><input id="s_af" type="date" value="${esc(s.applyFrom)}"></div><div><label for="s_at">마지막 날</label><input id="s_at" type="date" value="${esc(s.applyTo)}"></div></div>
      <h3>기본 인원</h3><p class="muted">앞으로 새로 생기는 동아리에 쓰입니다. 이미 있는 동아리의 인원은 목록의 [고치기]에서 따로 바꿉니다.</p>
      <div class="row2"><div><label for="s_min">최소 인원 (이보다 적으면 폐쇄)</label><input id="s_min" type="number" min="1" value="${s.min}"></div><div><label for="s_max">최대 인원 (정원)</label><input id="s_max" type="number" min="1" value="${s.max}"></div></div>
      <div class="dy-row"><button class="btn" data-act="saveSet">저장</button></div></div>`;
  }
  function saveSet() {
    const p = { title: val('s_title'), createFrom: val('s_cf'), createTo: val('s_ct'), applyFrom: val('s_af'), applyTo: val('s_at'), min: val('s_min'), max: val('s_max') };
    if ((p.createFrom && p.createTo && p.createTo < p.createFrom) || (p.applyFrom && p.applyTo && p.applyTo < p.applyFrom)) return toast('마지막 날이 시작일보다 앞에 있어요');
    if (!!p.createFrom !== !!p.createTo || !!p.applyFrom !== !!p.applyTo) return toast('기간은 시작일과 마지막 날을 둘 다 넣어 주세요');
    if (!(Number(p.min) >= 1 && Number(p.max) >= Number(p.min))) return toast('최대 인원은 최소 인원보다 작을 수 없어요');
    act(() => cl.saveSettings(me, p), '저장했어요');
  }

  // ───────── 창체관리자: 명단 내려받기 (엑셀에서 열리는 CSV)
  function csv() {
    const q = (x) => `"${String(x ?? '').replace(/"/g, '""')}"`;
    const rows = [['동아리', '상태', '지도교사', '학번', '학년', '반', '이름']];
    B.clubs.forEach((c) => (c.members ?? []).forEach((m) => rows.push([c.name, STATUS[c.status], c.teacher, m.code, m.grade, m.cls, m.name])));
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob(['﻿' + rows.map((r) => r.map(q).join(',')).join('\r\n')], { type: 'text/csv' }));
    a.download = `${B.settings.title} 신청 명단.csv`; a.click(); URL.revokeObjectURL(a.href);
    toast(`${rows.length - 1}명의 명단을 내려받았어요`);
  }

  go(tabs[0][0]);
}
