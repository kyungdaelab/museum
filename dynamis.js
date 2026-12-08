// 회현 다이나미스 — 봉사활동(SA) 계획 · 성찰 · 확인 · 최종 인정
// 지금 쓰는 Apps Script 사이트의 화면과 흐름을 그대로 옮기고, 시트에서 하던 "교과 메뉴 관리"를 화면으로 더했다.
//   학생      : SA 메뉴 → 계획서 → (지도교사 승인) → 성찰
//   지도교사  : 계획 승인 · 성찰 확인
//   코디네이터: 현황 · 최종 인정 · 학생별 누적 · 메뉴 관리
import { dy } from './dynamis-api.js';
import { DYNAMIS_TERM } from './config.js';
import { sure } from './ask.js';

const OUT = ['① 강점과 성장할 부분 인식', '② 새로운 기술을 기르는 도전', '③ 스스로 시작한 활동을 논의·평가·계획', '④ 끈기 있게 행동하기', '⑤ 다른 사람과 협력하기', '⑥ 국제적 소양 기르기', '⑦ 행동의 윤리적 의미 생각하기'];
const GRADES = ['1학년', '2학년', '3학년'];
const TABS = {
  student: [['menu', 'SA 메뉴'], ['plan', '계획서 쓰기'], ['my', '내 SA']],
  teacher: [['tplan', '계획 승인'], ['trefl', '성찰 확인'], ['menu', 'SA 메뉴']],
  coord: [['dash', '현황'], ['final', '최종 인정'], ['acc', '학생별 누적'], ['tplan', '계획 승인'], ['trefl', '성찰 확인'], ['menu', 'SA 메뉴'], ['mng', '메뉴 관리']],
};
const ROLE = { student: '학생', teacher: '지도교사', coord: 'SA 코디네이터' };

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const $ = (id) => document.getElementById(id);
const val = (id) => $(id)?.value ?? '';
const opts = (list, cur) => list.map((x) => `<option ${cur === x ? 'selected' : ''}>${x}</option>`).join('');
const checks = (id, picked) => `<div class="chk" id="${id}">${OUT.map((o) => `<label><input type="checkbox" value="${o}" ${picked.includes(o) ? 'checked' : ''}>${o}</label>`).join('')}</div>`;
const picked = (id) => [...document.querySelectorAll(`#${CSS.escape(id)} input:checked`)].map((x) => x.value);
const stPill = (s) => `<span class="pill st-${(s || '').slice(0, 2)}">${esc(s || '-')}</span>`;
const loading = '<div class="card">불러오는 중…</div>';

export async function mountDynamis(root, me) {
  let S = {}, main;
  const toast = (m) => { const t = $('dy-toast'); t.textContent = String(m?.message ?? m); t.style.display = 'block'; clearTimeout(toast.t); toast.t = setTimeout(() => (t.style.display = 'none'), 2800); };
  const act = async (work, done, next) => { try { await work(); if (done) toast(done); if (next) await go(next); } catch (e) { toast(e); } };

  root.innerHTML = loading;
  try { S.boot = await dy.boot(me); }
  catch (e) { root.innerHTML = `<div class="card"><h2>들어올 수 없어요</h2><p>${esc(e.message ?? e)}</p></div>`; return; }
  const b = S.boot, tabs = TABS[b.me.role];
  root.innerHTML = `<p class="muted dy-who">${esc(DYNAMIS_TERM)} · ${esc(b.me.name)} (${ROLE[b.me.role]})</p>
    <nav class="dy-nav">${tabs.map((t) => `<button data-tab="${t[0]}">${t[1]}</button>`).join('')}</nav>
    <div id="dy-main"></div><div class="dy-toast" id="dy-toast" role="status"></div>`;
  main = $('dy-main');

  const views = { menu, plan, my, tplan, trefl, dash, final, acc, mng };
  async function go(t, arg) {
    root.querySelectorAll('.dy-nav button').forEach((x) => x.classList.toggle('on', x.dataset.tab === t));
    try { await views[t](arg); } catch (e) { main.innerHTML = `<div class="card">${esc(e.message ?? e)}</div>`; }
  }

  // 누르기 · 바꾸기는 한곳에서 받는다 (data-act="이름" data-id="…")
  const acts = {
    editPlan: (id) => go('plan', S.my.plans.find((p) => p.id === id)),
    refl: (id) => refl(id),
    submitPlan, submitRefl,
    rev: (id, el) => act(() => dy.reviewPlan(me, id, el.dataset.st, val('c_' + id)), el.dataset.st + ' 처리했어요', 'tplan'),
    rrev: (id) => act(() => dy.reviewRefl(me, id, {
      '확인 학습 성과(교사)': picked('o_' + id).join(', '), '관찰 방식': val('m_' + id), '인정 시간': val('h_' + id), '교사 코멘트': val('f_' + id),
      '면담 3회': $('i_' + id).checked ? '예' : '', '서명 양식': $('s_' + id).checked ? '예' : '' }), '저장했어요', 'trefl'),
    editMenu: (id) => mng(S.boot.menu.find((m) => m.id === id)),
    saveMenu, delMenu: (id) => { if (sure('이 단원을 메뉴에서 지울까요?')) act(async () => { await dy.deleteMenu(me, id); S.boot = await dy.boot(me); }, '지웠어요', 'mng'); },
  };
  root.onclick = (e) => {
    const tab = e.target.closest('[data-tab]'); if (tab) return go(tab.dataset.tab);
    const el = e.target.closest('[data-act]'); if (el && el.type !== 'checkbox') acts[el.dataset.act](el.dataset.id, el);
  };
  root.onchange = (e) => { if (e.target.dataset.act === 'fin') act(() => dy.finalize(me, e.target.dataset.id, e.target.checked), e.target.checked ? '최종 인정했어요' : '인정을 취소했어요'); };

  // ───────── 함께 보는 화면: SA 메뉴
  function menu() {
    const gs = b.me.role === 'student' ? [b.me.grade] : GRADES;
    main.innerHTML = gs.map((g) => `<h2>${g} 교과 SA 메뉴 ${g === '3학년' ? '<span class="pill">공동체 프로젝트 연계</span>' : ''}</h2><div class="grid">` +
      (S.boot.menu.filter((m) => m.grade === g).map((m) => `<div class="card"><span class="pill">${esc(m.subject)}</span> <span class="pill mint">${esc(m.type)}</span>
        <h3>${esc(m.unit)}</h3><div class="muted">${esc(m.desc)}</div><div class="muted">수업 시기 ${esc(m.when)} · 지도교사 ${esc(m.teacher || '미정')}</div></div>`).join('') || '<div class="card muted">아직 등록된 단원이 없어요</div>') + '</div>').join('')
      + (b.me.role === 'student' ? '<p class="muted">1·2학년은 선택한 교과의 수업 활동 자체가 SA예요. 3학년은 공동체 프로젝트와 연계할 수 있어요.</p>' : '');
  }

  // ───────── 학생: 계획서
  function plan(p = {}) {
    const ms = S.boot.menu.filter((m) => m.grade === b.me.grade), sel = (p['목표 학습 성과'] || '').split(', ');
    if (!ms.length) { main.innerHTML = '<div class="card"><h2>아직 고를 단원이 없어요</h2><p class="muted">선생님이 SA 메뉴를 올리면 계획서를 쓸 수 있어요.</p></div>'; return; }
    main.innerHTML = `<div class="card"><h2>${p.id ? '계획서 수정' : 'SA 활동 계획서'}</h2><p class="muted">활동을 시작하기 <b>전에</b> 제출하고, 지도교사 승인 후 시작해요.</p>
      <label>선택 단원 (${esc(b.me.grade)})</label><select id="menuId">${ms.map((m) => `<option value="${m.id}" ${p['메뉴id'] === m.id ? 'selected' : ''}>${esc(m.subject)} | ${esc(m.unit)} (${esc(m.when)})</option>`).join('')}</select>
      ${b.me.grade === '3학년' ? `<div class="row2"><div><label>공동체 프로젝트와 연계하나요?</label><select id="cp">${opts(['아니오', '예'], p['공동체 연계'])}</select></div><div><label>공동체 프로젝트 주제</label><input id="cpTopic" value="${esc(p['공동체 주제'])}"></div></div>` : ''}
      <label>활동명</label><input id="title" value="${esc(p['활동명'])}">
      <div class="row2"><div><label>활동 형태</label><select id="form">${opts(['개인', '짝', '모둠'], p['활동 형태'])}</select></div>
      <div><label>함께하는 친구</label><input id="friends" value="${esc(p['함께하는 친구'])}"></div></div>
      <div class="row2"><div><label>봉사 유형</label><select id="type">${opts(['직접 봉사', '간접 봉사', '옹호 활동', '연구'], p['봉사 유형'])}</select></div>
      <div><label>예정 시간(시간)</label><input id="hours" type="number" min="0" value="${esc(p['예정 시간'])}"></div></div>
      <div class="row2"><div><label>예정 시작일</label><input id="start" type="date" value="${esc(p['예정 시작일'])}"></div><div><label>예정 종료일</label><input id="end" type="date" value="${esc(p['예정 종료일'])}"></div></div>
      <label>어떤 필요를 발견했나요? (누가, 왜 도움이 필요한가요?)</label><textarea id="need">${esc(p['발견한 필요'])}</textarea>
      <label>무엇을 어떻게 할 계획인가요? (단계별로)</label><textarea id="plan">${esc(p['활동 계획'])}</textarea>
      <label>목표 학습 성과 (1개 이상)</label>${checks('outs', sel)}
      <label>고른 학습 성과를 어떻게 달성할 계획인가요?</label><textarea id="outPlan">${esc(p['성과 달성 계획'])}</textarea>
      <div class="dy-row"><button class="btn" data-act="submitPlan" data-id="${p.id ?? ''}">${p.id ? '수정 제출' : '제출하기'}</button></div></div>`;
  }
  function submitPlan(id) {
    const data = { '공동체 연계': val('cp'), '공동체 주제': val('cpTopic'), '활동명': val('title').trim(), '활동 형태': val('form'), '함께하는 친구': val('friends'), '봉사 유형': val('type'),
      '예정 시작일': val('start'), '예정 종료일': val('end'), '예정 시간': val('hours'), '발견한 필요': val('need').trim(), '활동 계획': val('plan').trim(),
      '목표 학습 성과': picked('outs').join(', '), '성과 달성 계획': val('outPlan') };
    if (!data['활동명'] || !data['예정 시작일'] || !data['발견한 필요'] || !data['활동 계획'] || !data['목표 학습 성과']) return toast('활동명, 시작일, 필요, 계획, 학습 성과는 꼭 써 주세요');
    act(() => dy.submitPlan(me, { id: id || null, menuId: val('menuId'), data }), '제출했어요! 지도교사 승인을 기다려 주세요', 'my');
  }

  // ───────── 학생: 내 SA · 성찰
  async function my() {
    main.innerHTML = loading; const d = S.my = await dy.my(me);
    if (!d.plans.length) { main.innerHTML = '<div class="card"><h2>아직 계획서가 없어요</h2><p class="muted">[SA 메뉴]에서 단원을 고르고 [계획서 쓰기]로 시작하세요.</p></div>'; return; }
    main.innerHTML = '<h2>내 SA</h2>' + d.plans.map((p) => {
      const r = d.refl.find((x) => x['계획id'] === p.id);
      const step = r ? (r['최종 인정'] === '예' ? '최종 인정 완료' : r['교사 확인일'] ? '지도교사 확인 완료 · 최종 인정 대기' : '성찰 제출 · 지도교사 확인 대기')
        : p['상태'] === '승인' ? '승인됨 · 활동 후 성찰을 제출하세요' : p['상태'] === '수정 요청' ? '수정 요청 · 계획서를 고쳐 다시 내세요' : '지도교사 승인 대기';
      return `<div class="card"><div>${stPill(p['상태'])} <b>${esc(p['선택 단원'])}</b></div><h3>${esc(p['활동명'])}</h3>
        <div class="muted">${esc(p['예정 시작일'])} ~ ${esc(p['예정 종료일'])} · ${esc(step)}</div>
        ${p['교사 코멘트'] ? `<div class="note"><b>선생님 코멘트</b> ${esc(p['교사 코멘트'])}</div>` : ''}
        ${r && r['교사 코멘트'] ? `<div class="note mint"><b>성찰 피드백</b> ${esc(r['교사 코멘트'])} ${r['확인 학습 성과(교사)'] ? '<br>확인된 성과: ' + esc(r['확인 학습 성과(교사)']) : ''}</div>` : ''}
        <div class="dy-row">${p['상태'] !== '승인' ? `<button class="btn ghost small" data-act="editPlan" data-id="${p.id}">계획서 수정</button>` : ''}
        ${p['상태'] === '승인' && !(r && r['최종 인정'] === '예') ? `<button class="btn small" data-act="refl" data-id="${p.id}">${r ? '성찰 수정' : '성찰 쓰기'}</button>` : ''}</div></div>`;
    }).join('') + '<p class="muted">※ 면담 기록·정직성 서약서는 종이 양식으로 지도교사와 함께 서명해요.</p>';
  }
  function refl(pid) {
    const p = S.my.plans.find((x) => x.id === pid), r = S.my.refl.find((x) => x['계획id'] === pid) || {}, sel = (r['달성 학습 성과(학생)'] || '').split(', ');
    main.innerHTML = `<div class="card"><h2>SA 성찰지</h2><div class="muted">${esc(p['선택 단원'])} · ${esc(p['활동명'])}</div>
      <label>실제 활동 시간(시간)</label><input id="hours" type="number" min="0" value="${esc(r['실제 시간'])}">
      <label>무엇을 했나요? (활동 요약)</label><textarea id="summary">${esc(r['활동 요약'])}</textarea>
      <label>달성했다고 생각하는 학습 성과</label>${checks('outs', sel)}
      <label>학습 성과별 성찰 (번호를 붙여 "무엇을 했고, 어떻게 달성했는지")</label><textarea id="byOutcome" class="tall">${esc(r['성과별 성찰'])}</textarea>
      <label>계획했지만 달성하지 못한 성과와 이유</label><textarea id="missed">${esc(r['미달성 성과'])}</textarea>
      <label>어떤 어려움이 있었고 어떻게 해결했나요?</label><textarea id="hard">${esc(r['어려움과 해결'])}</textarea>
      <label>누구에게 어떤 도움이 되었나요? 윤리적으로 잘한 점과 아쉬운 점은?</label><textarea id="ethic">${esc(r['도움과 윤리'])}</textarea>
      <label>다시 한다면 무엇을 바꾸겠나요?</label><textarea id="again">${esc(r['다시 한다면'])}</textarea>
      <label>증빙 자료 링크 (구글 드라이브 공유 링크)</label><input id="link" value="${esc(r['증빙 링크'])}">
      <label>생성형 AI 사용 기록 (안 썼으면 "없음")</label><input id="ai" value="${esc(r['AI 사용 기록'])}">
      <div class="dy-row"><button class="btn" data-act="submitRefl" data-id="${pid}">제출하기</button></div></div>`;
  }
  function submitRefl(pid) {
    const data = { '실제 시간': val('hours'), '활동 요약': val('summary').trim(), '달성 학습 성과(학생)': picked('outs').join(', '), '성과별 성찰': val('byOutcome').trim(), '미달성 성과': val('missed'),
      '어려움과 해결': val('hard'), '도움과 윤리': val('ethic'), '다시 한다면': val('again'), '증빙 링크': val('link').trim(), 'AI 사용 기록': val('ai').trim() };
    if (!data['활동 요약'] || !data['성과별 성찰'] || !data['달성 학습 성과(학생)'] || !data['AI 사용 기록']) return toast('활동 요약, 성과별 성찰, 학습 성과, AI 사용 기록은 꼭 써 주세요');
    act(() => dy.submitRefl(me, { planId: pid, data }), '성찰을 제출했어요!', 'my');
  }

  // ───────── 지도교사: 계획 승인 · 성찰 확인
  async function tplan() {
    main.innerHTML = loading; const d = S.t = await dy.teacher(me);
    const pend = d.plans.filter((p) => p['상태'] !== '승인'), done = d.plans.filter((p) => p['상태'] === '승인');
    const card = (p) => `<div class="card"><div>${stPill(p['상태'])} <b>${esc(p['이름'])}</b> <span class="muted">${esc(p['학년'])} ${esc(p['반'])}반 · ${esc(p['선택 단원'])}</span>
      ${p['공동체 연계'] === '예' ? '<span class="pill mint">공동체 프로젝트</span>' : ''}</div>
      <h3>${esc(p['활동명'])}</h3><div class="muted">${esc(p['예정 시작일'])}~${esc(p['예정 종료일'])} · ${esc(p['봉사 유형'])} · ${esc(p['활동 형태'])} · 제출 ${esc(p['제출일시'])}
      ${p['예정 시작일'] && String(p['제출일시']).slice(0, 10) > p['예정 시작일'] ? ' <b class="warn">⚠ 시작일 이후 제출</b>' : ''}</div>
      <details><summary>계획서 보기</summary><p><b>발견한 필요</b><br>${esc(p['발견한 필요'])}</p><p><b>활동 계획</b><br>${esc(p['활동 계획'])}</p><p><b>목표 학습 성과</b><br>${esc(p['목표 학습 성과'])}</p><p><b>달성 계획</b><br>${esc(p['성과 달성 계획'])}</p></details>
      <label>코멘트</label><input id="c_${p.id}" value="${esc(p['교사 코멘트'])}">
      <div class="dy-row"><button class="btn small" data-act="rev" data-st="승인" data-id="${p.id}">승인</button><button class="btn small danger" data-act="rev" data-st="수정 요청" data-id="${p.id}">수정 요청</button></div></div>`;
    main.innerHTML = `<h2>계획 승인 대기 (${pend.length})</h2>${pend.map(card).join('') || '<div class="card muted">대기 중인 계획서가 없어요</div>'}
      <details class="card"><summary>승인한 계획서 (${done.length})</summary>${done.map((p) => `<div class="line">${esc(p['이름'])} · ${esc(p['선택 단원'])} · ${esc(p['활동명'])} <span class="muted">${esc(p['확인일'])}</span></div>`).join('')}</details>`;
  }
  async function trefl() {
    main.innerHTML = loading; const d = S.t = await dy.teacher(me);
    const list = d.refl.map((r) => {
      const p = d.plans.find((x) => x.id === r['계획id']) || {}, chk = (r['확인 학습 성과(교사)'] || '').split(', ');
      const link = /^https?:\/\//.test(r['증빙 링크'] || '') ? `<a href="${esc(r['증빙 링크'])}" target="_blank" rel="noopener">링크 열기</a>` : esc(r['증빙 링크'] || '-');
      return `<div class="card"><div>${r['교사 확인일'] ? '<span class="pill st-승인">확인 완료</span>' : '<span class="pill">확인 대기</span>'} <b>${esc(r['이름'])}</b> <span class="muted">${esc(r['학년'])} · ${esc(p['선택 단원'])} · ${esc(p['활동명'])}</span></div>
        <details><summary>성찰 보기</summary><p><b>활동 요약</b><br>${esc(r['활동 요약'])}</p><p><b>학생이 고른 성과</b><br>${esc(r['달성 학습 성과(학생)'])}</p><p><b>성과별 성찰</b><br>${esc(r['성과별 성찰'])}</p>
        <p><b>어려움</b><br>${esc(r['어려움과 해결'])}</p><p><b>도움과 윤리</b><br>${esc(r['도움과 윤리'])}</p><p><b>증빙</b> ${link} · <b>AI</b> ${esc(r['AI 사용 기록'])}</p></details>
        <label>근거가 확인된 학습 성과만 체크</label>${checks('o_' + r.id, chk)}
        <div class="row2"><div><label>관찰 방식</label><select id="m_${r.id}">${opts(['직접 관찰', '사진·영상 확인', '결과물 확인', '학생 면담'], r['관찰 방식'])}</select></div>
        <div><label>인정 시간</label><input id="h_${r.id}" type="number" min="0" value="${esc(r['인정 시간'] || r['실제 시간'])}"></div></div>
        <label>피드백 (잘한 점 1 + 다음에 해 볼 것 1)</label><input id="f_${r.id}" value="${esc(r['교사 코멘트'])}">
        <div class="chk gap"><label><input type="checkbox" id="i_${r.id}" ${r['면담 3회'] === '예' ? 'checked' : ''}>면담 3회 완료</label><label><input type="checkbox" id="s_${r.id}" ${r['서명 양식'] === '예' ? 'checked' : ''}>정직성 서약서 서명 제출</label></div>
        <div class="dy-row"><button class="btn small" data-act="rrev" data-id="${r.id}">확인 저장</button></div></div>`;
    }).join('');
    main.innerHTML = `<h2>성찰 확인 (${d.refl.length})</h2>${list || '<div class="card muted">제출된 성찰이 없어요</div>'}`;
  }

  // ───────── 코디네이터: 현황 · 최종 인정 · 누적 (서버에서 받은 목록을 여기서 센다)
  async function summary() {
    const { students: st, plans: pl, refl: rf } = await dy.dashboard(me), mn = S.boot.menu;
    const fin = (r) => r['최종 인정'] === '예';
    return {
      byGrade: GRADES.map((g) => ({ grade: g, total: st.filter((s) => s.grade === g).length, plan: pl.filter((p) => p['학년'] === g).length,
        approved: pl.filter((p) => p['학년'] === g && p['상태'] === '승인').length, refl: rf.filter((r) => r['학년'] === g).length, final: rf.filter((r) => r['학년'] === g && fin(r)).length })),
      menu: mn.map((m) => ({ grade: m.grade, label: m.subject + ' | ' + m.unit, teacher: m.teacher, applied: pl.filter((p) => p['메뉴id'] === m.id).length, approved: pl.filter((p) => p['메뉴id'] === m.id && p['상태'] === '승인').length })),
      noPlan: st.filter((s) => !pl.some((p) => p.sid === s.id)),
      noRefl: pl.filter((p) => p['상태'] === '승인' && !rf.some((r) => r['계획id'] === p.id)),
      ready: rf.map((r) => ({ r, unit: (pl.find((p) => p.id === r['계획id']) || {})['선택 단원'] || '' })),
      acc: st.map((s) => { const mine = rf.filter((r) => r.sid === s.id && fin(r)), outs = new Set(); let hours = 0;
        mine.forEach((r) => { (r['확인 학습 성과(교사)'] || '').split(',').forEach((o) => { o = o.trim(); if (o) outs.add(o.charAt(0)); }); hours += Number(r['인정 시간']) || 0; });
        return { ...s, count: mine.length, hours, outs: [...outs] }; }),
    };
  }
  async function dash() {
    main.innerHTML = loading; const d = await summary(), pct = (a, n) => (n ? Math.round(a / n * 100) : 0);
    main.innerHTML = `<h2>학년별 현황</h2><div class="kpi">${d.byGrade.map((g) => `<div class="card"><h3>${g.grade}</h3><div class="big">${g.final}<span class="muted"> / ${g.total}명 최종 인정</span></div>
      <div class="muted">계획 ${g.plan} · 승인 ${g.approved} · 성찰 ${g.refl}</div><div class="bar"><i style="width:${pct(g.final, g.total)}%"></i></div></div>`).join('')}</div>
      <div class="card"><h3>단원별 신청 현황</h3><div class="scroll"><table><tr><th>학년</th><th>단원</th><th>지도교사</th><th>신청</th><th>승인</th></tr>${d.menu.map((m) => `<tr><td>${m.grade}</td><td>${esc(m.label)}</td><td>${esc(m.teacher || '미정')}</td><td>${m.applied}</td><td>${m.approved}</td></tr>`).join('')}</table></div></div>
      <div class="row2"><div class="card"><h3>계획서 미제출 (${d.noPlan.length})</h3>${d.noPlan.map((s) => `<div class="muted">${s.grade} ${s.cls}반 ${esc(s.name)}</div>`).join('') || '<div class="muted">없음</div>'}</div>
      <div class="card"><h3>승인 후 성찰 미제출 (${d.noRefl.length})</h3>${d.noRefl.map((p) => `<div class="muted">${p['학년']} ${esc(p['이름'])} · ${esc(p['선택 단원'])}</div>`).join('') || '<div class="muted">없음</div>'}</div></div>
      <p class="muted">학생 수는 회현 아고라에 가입한 학생을 기준으로 셉니다.</p>`;
  }
  async function final() {
    main.innerHTML = loading; const d = await summary();
    main.innerHTML = `<h2>최종 인정</h2><div class="card"><p class="muted">지도교사 확인·면담 3회·서명 제출이 모두 된 성찰만 인정하세요.</p><div class="scroll"><table><tr><th>학생</th><th>단원</th><th>확인 성과</th><th>시간</th><th>교사확인</th><th>면담</th><th>서명</th><th>최종 인정</th></tr>
      ${d.ready.map(({ r, unit }) => `<tr><td>${r['학년']} ${esc(r['이름'])}</td><td>${esc(unit)}</td><td>${esc((r['확인 학습 성과(교사)'] || '').split(', ').map((o) => o.charAt(0)).join(' '))}</td><td>${esc(r['인정 시간'])}</td>
        <td>${r['교사 확인일'] ? '✔' : ''}</td><td>${r['면담 3회'] ? '✔' : ''}</td><td>${r['서명 양식'] ? '✔' : ''}</td>
        <td><input type="checkbox" aria-label="최종 인정" data-act="fin" data-id="${r.id}" ${r['최종 인정'] === '예' ? 'checked' : ''} ${r['교사 확인일'] ? '' : 'disabled'}></td></tr>`).join('') || '<tr><td colspan="8" class="muted">제출된 성찰이 없어요</td></tr>'}</table></div></div>`;
  }
  async function acc() {
    main.innerHTML = loading; const d = await summary(), nums = '①②③④⑤⑥⑦'.split('');
    main.innerHTML = `<h2>학생별 누적</h2><div class="card"><div class="scroll"><table><tr><th>학생</th><th>인정 활동</th><th>시간</th>${nums.map((x) => `<th>${x}</th>`).join('')}<th>달성</th></tr>
      ${d.acc.map((s) => `<tr><td>${s.grade} ${s.cls}반 ${esc(s.name)}</td><td>${s.count}</td><td>${s.hours}</td>${nums.map((x) => `<td>${s.outs.includes(x) ? '✔' : ''}</td>`).join('')}<td><b>${s.outs.length}</b>/7</td></tr>`).join('') || '<tr><td colspan="11" class="muted">가입한 학생이 없어요</td></tr>'}</table></div></div>`;
  }

  // ───────── 코디네이터: 메뉴 관리 (원본에서는 시트의 [교과메뉴] 탭에서 하던 일)
  function mng(m = {}) {
    main.innerHTML = `<h2>메뉴 관리</h2>
      <div class="card"><h3>${m.id ? '단원 고치기' : '단원 더하기'}</h3>
      <div class="row2"><div><label>학년</label><select id="g_grade">${opts(GRADES, m.grade)}</select></div><div><label>교과</label><input id="g_subject" value="${esc(m.subject)}"></div></div>
      <label>단원명</label><input id="g_unit" value="${esc(m.unit)}">
      <div class="row2"><div><label>봉사 유형</label><input id="g_type" value="${esc(m.type)}" placeholder="예: 옹호"></div><div><label>수업 시기</label><input id="g_when" value="${esc(m.when)}" placeholder="예: 4월 1주~5월 2주"></div></div>
      <label>활동 내용</label><input id="g_desc" value="${esc(m.desc)}">
      <label>지도교사</label><select id="g_teacher"><option value="">미정</option>${S.boot.teachers.map((t) => `<option value="${t.id}" ${m.teacherId === t.id ? 'selected' : ''}>${esc(t.name)}</option>`).join('')}</select>
      <div class="dy-row"><button class="btn" data-act="saveMenu" data-id="${m.id ?? ''}">${m.id ? '고친 내용 저장' : '더하기'}</button>${m.id ? '<button class="btn ghost" data-tab="mng">취소</button>' : ''}</div></div>
      <div class="card"><div class="scroll"><table><tr><th>학년</th><th>교과</th><th>단원</th><th>수업 시기</th><th>지도교사</th><th></th></tr>
      ${S.boot.menu.map((x) => `<tr><td>${x.grade}</td><td>${esc(x.subject)}</td><td>${esc(x.unit)}</td><td>${esc(x.when)}</td><td>${esc(x.teacher || '미정')}</td>
        <td class="nowrap"><button class="link" data-act="editMenu" data-id="${x.id}">고치기</button> <button class="link" data-act="delMenu" data-id="${x.id}">지우기</button></td></tr>`).join('') || '<tr><td colspan="6" class="muted">아직 등록된 단원이 없어요</td></tr>'}</table></div></div>`;
  }
  function saveMenu(id) {
    const item = { id: id || null, grade: val('g_grade'), subject: val('g_subject').trim(), unit: val('g_unit').trim(), type: val('g_type').trim(), when: val('g_when').trim(), desc: val('g_desc').trim(), teacherId: val('g_teacher') || null };
    if (!item.subject || !item.unit) return toast('교과와 단원명은 꼭 써 주세요');
    act(async () => { await dy.saveMenu(me, item); S.boot = await dy.boot(me); }, '저장했어요', 'mng');
  }

  go(tabs[0][0]);
}
