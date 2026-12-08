// 달력 — 주간업무계획에 날짜를 붙여 올린 글이 그 날에 나타난다 (files.js 가 "달력 보여 주기"를 켠 묶음에 그린다)
//   날짜를 누르면 그 날의 내용이 아래에 펴지고, "이 주의 주간업무계획 보기"로 그 주로 건너간다
import { wk, iso, monday } from './weekly-api.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const DOW = '일월화수목금토';
let shown = null;   // 보고 있던 달을 기억한다 (다른 칸에 다녀와도 그대로)

export async function mountCalendar(root, me, openWeek) {
  const today = iso(new Date());
  let [y, m] = shown ?? today.split('-').map(Number), picked = null, items = [];
  const label = (p) => (p.body.split('\n')[0] || p.linkTitle || p.duty).slice(0, 30);

  function draw(err) {
    const first = new Date(y, m - 1, 1), start = new Date(y, m - 1, 1 - first.getDay()), cells = [];
    for (let i = 0; i < 42; i++) { const d = new Date(start.getFullYear(), start.getMonth(), start.getDate() + i); if (i >= 35 && d.getMonth() !== m - 1) break; cells.push(d); }
    const of = (day) => items.filter((p) => p.day === day);
    const cell = (d) => { const day = iso(d), list = of(day), out = d.getMonth() !== m - 1;
      return `<button class="cal-cell ${out ? 'out' : ''} ${day === today ? 'today' : ''} ${day === picked ? 'on' : ''}" data-cal="pick" data-id="${day}" aria-label="${d.getMonth() + 1}월 ${d.getDate()}일, 일정 ${list.length}개">
        <span class="cal-num">${d.getDate()}</span>${list.slice(0, 2).map((p) => `<span class="cal-chip ${p.important ? 'imp' : ''}">${esc(label(p))}</span>`).join('')}${list.length > 2 ? `<span class="cal-more">+${list.length - 2}</span>` : ''}</button>`; };
    const sel = picked ? of(picked) : [];
    const [, pm, pd] = (picked ?? '').split('-').map(Number);
    root.innerHTML = `<div class="card cal"><div class="cal-head"><button class="btn small ghost" data-cal="move" data-id="-1" aria-label="지난달">◀</button>
        <h3>${y}년 ${m}월</h3><button class="btn small ghost" data-cal="move" data-id="1" aria-label="다음 달">▶</button>
        <button class="btn small ghost" data-cal="now">오늘</button></div>
      <p class="muted">주간업무계획에 글을 올릴 때 날짜를 고르면 여기에 나타납니다.</p>
      ${err ? `<p class="muted">${esc(err)}</p>` : ''}
      <div class="cal-grid">${[...DOW].map((d) => `<span class="cal-dow">${d}</span>`).join('')}${cells.map(cell).join('')}</div>
      ${picked ? `<div class="cal-day"><h3>${pm}월 ${pd}일 (${DOW[new Date(y, pm - 1, pd).getDay()]})</h3>
        ${sel.map((p) => `<div class="wk-post ${p.important ? 'imp' : ''}">${p.important ? '<span class="pill st-수정">중요</span> ' : ''}<b>${esc(p.duty)}</b>${p.dept ? ` <span class="muted">${esc(p.dept)}</span>` : ''}
          ${p.body ? `<div class="wk-body">${esc(p.body)}</div>` : ''}
          ${p.linkUrl ? `<a class="btn small wk-link" href="${esc(p.linkUrl)}" target="_blank" rel="noopener noreferrer">${esc(p.linkTitle || '링크 열기')} ↗</a>` : ''}
          <div class="wk-meta muted">${esc(p.author)} <button class="link" data-cal="week" data-id="${p.week}">이 주의 주간업무계획 보기</button></div></div>`).join('') || '<p class="muted">이 날에는 올라온 내용이 없어요.</p>'}
        <div class="dy-row"><button class="btn small ghost" data-cal="week" data-id="${monday(new Date(y, pm - 1, pd))}">이 날에 일정 올리러 가기</button></div></div>` : ''}</div>`;
  }

  async function load() {
    shown = [y, m];
    const first = new Date(y, m - 1, 1), from = new Date(y, m - 1, 1 - first.getDay()), to = new Date(from.getFullYear(), from.getMonth(), from.getDate() + 41);
    try { items = await wk.days(me, iso(from), iso(to)); draw(); }
    catch (e) { items = []; draw('달력을 불러오지 못했어요. 서버에 0012_calendar.sql 을 실행했는지 확인해 주세요. (' + (e.message ?? e) + ')'); }
  }

  root.onclick = (e) => {
    const el = e.target.closest('[data-cal]'); if (!el) return;
    const act = el.dataset.cal, id = el.dataset.id;
    if (act === 'pick') { picked = picked === id ? null : id; draw(); }
    else if (act === 'move') { const d = new Date(y, m - 1 + Number(id), 1); y = d.getFullYear(); m = d.getMonth() + 1; picked = null; load(); }
    else if (act === 'now') { [y, m] = today.split('-').map(Number); picked = today; load(); }
    else if (act === 'week') openWeek(id, picked);
  };
  root.innerHTML = '<div class="card muted">달력을 불러오는 중…</div>';
  await load();
}
