// 성적 확인 — 선생님이 성적확인서(워드 파일)를 올리면, 학생이 자기 것만 보고 휴대전화로 서명한다
//   선생님: 성적확인서 올리기 · 학생에게 보이기/숨기기 · 서명 현황 · 한 장씩 또는 모두 인쇄(PDF 저장) · 서명 지우기
//   학생  : 내 성적확인서 보기 → 서명 칸에 손가락으로 서명 → 서명이 성적표의 "학생 서명" 자리에 들어감 (학생은 인쇄 · PDF 저장을 할 수 없다)
//   성적표는 IB 점수와 한국 교육과정 점수를 한 표에 나란히 보여 준다 (칸 이름은 올린 파일을 그대로 따른다)
import { gr } from './grades-api.js';
import { unzip, readTable } from './xlsx.js';
import { sure } from './ask.js';

export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const PNG = /^data:image\/png;base64,[A-Za-z0-9+/=]+$/;
const dayOf = (at) => { const [y, m, d] = String(at).slice(0, 10).split('-').map(Number); return `${y}년 ${m}월 ${d}일`; };

// ───────── 워드 파일(.docx) 읽기
//   학생마다 [학번 · 성명 표] [점수표] [평가 이유 같은 한 칸짜리 표 …] [학생 서명 표] 가 되풀이되는 양식을 읽는다
export async function parseDocx(bytes) {
  const xml = (await unzip(bytes).catch(() => ({})))['word/document.xml'];
  if (!xml) throw new Error('워드 파일(.docx)이 아니거나 내용을 읽을 수 없어요');
  const doc = new DOMParser().parseFromString(xml, 'application/xml');
  const kids = (el, name) => [...el.children].filter((c) => c.nodeName === name);
  const paraText = (p) => { let t = ''; for (const n of p.getElementsByTagName('*')) { if (n.nodeName === 'w:t') t += n.textContent; else if (n.nodeName === 'w:tab') t += ' '; else if (n.nodeName === 'w:br' && n.getAttribute('w:type') !== 'page') t += '\n'; } return t; };
  const cellText = (tc) => [...tc.getElementsByTagName('w:p')].map(paraText).join('\n').trim();
  const body = doc.getElementsByTagName('w:body')[0];
  if (!body) throw new Error('워드 파일의 내용을 읽을 수 없어요');
  const parts = [];   // 문서를 위에서부터: 글 한 줄(문자열) 또는 표(줄의 배열)
  for (const el of body.children) {
    if (el.nodeName === 'w:p') { const t = paraText(el).trim(); if (t) parts.push(t); }
    else if (el.nodeName === 'w:tbl') parts.push(kids(el, 'w:tr').map((tr) => kids(tr, 'w:tc').map(cellText)));
  }
  const isInfo = (x) => Array.isArray(x) && x[0]?.[0]?.replace(/\s/g, '') === '학번';
  const starts = parts.map((x, i) => (isInfo(x) ? i : -1)).filter((i) => i >= 0);
  if (!starts.length) throw new Error('"학번" 으로 시작하는 표를 찾지 못했어요. 성적확인서 양식이 맞는지 확인해 주세요');
  const before = parts.slice(0, starts[0]).filter((x) => typeof x === 'string');
  const out = { title: before.at(-2) ?? before.at(-1) ?? '성적 확인서', subtitle: before.length > 1 ? before.at(-1) : '', note: '', footer: '', cols: [], rows: [] };
  starts.forEach((at, k) => {
    const block = parts.slice(at, starts[k + 1] ?? parts.length), info = {};
    for (const row of block[0]) for (let i = 0; i + 1 < row.length; i += 2) info[row[i].replace(/\s/g, '')] = row[i + 1];
    const r = { code: (info['학번'] ?? '').replace(/\D/g, ''), name: (info['성명'] ?? info['이름'] ?? '').trim(), team: '', items: [], boxes: [] };   // 모둠은 쓰지 않으므로 저장하지 않는다
    let signAt = -1;
    block.slice(1).forEach((x, i) => {
      if (typeof x === 'string') { if (k === 0 && x.startsWith('※')) out.note = [out.note, x].filter(Boolean).join('\n'); return; }
      const label = x[0]?.[0] ?? '';
      if (x[0].length >= 3 && !r.items.length) { if (k === 0) out.cols = x[0]; r.items = x.slice(1).map((row) => out.cols.map((_, j) => row[j] ?? '')); }
      else if (label.includes('서명')) signAt = i + 1;
      else if (x[0].length === 1) r.boxes.push({ title: label, body: x.slice(1).map((row) => row[0]).join('\n') });
    });
    // 맨 끝 학생의 서명 표 다음 줄이 바닥글 (예: 회현중학교 2학년 미술)
    if (k === starts.length - 1 && signAt >= 0) out.footer = block.slice(signAt + 1).find((x) => typeof x === 'string') ?? '';
    out.rows.push(r);
  });
  const bad = out.rows.find((r) => !/^\d{4,6}$/.test(r.code) || !r.name);
  if (bad) throw new Error(`학번이나 이름을 읽지 못한 학생이 있어요 (${bad.code || '학번 없음'} ${bad.name})`);
  const codes = out.rows.map((r) => r.code), twice = codes.find((c, i) => codes.indexOf(c) !== i);
  if (twice) throw new Error(`학번 ${twice} 이(가) 두 번 들어 있어요`);
  if (!out.cols.length) throw new Error('점수표를 찾지 못했어요');
  return out;
}

// ───────── 수행평가 엑셀 읽기 (나이스 "수행평가 파일일괄등록" 양식. 한국식 점수만 들어 있다)
//   1줄: 과목 · 반 · 번호 · 성명 · 영역 이름…    2줄: 만점(20)…    3줄: 점수…    4줄부터 학생
//   IB 점수는 파일에 없으므로, 올리는 선생님의 환산표(conv)로 한국식 점수에서 계산한다
export function parseScoreTable(rows, fileName = '') {
  const head = rows[0] ?? [], at = (name) => head.findIndex((c) => String(c).replace(/\s/g, '') === name);
  const iCls = at('반'), iNum = at('번호'), iName = at('성명') >= 0 ? at('성명') : at('이름');
  if (iCls < 0 || iNum < 0 || iName < 0) throw new Error('첫 줄에서 "반 · 번호 · 성명" 칸을 찾지 못했어요. 나이스 수행평가 파일일괄등록 양식이 맞는지 확인해 주세요');
  const maxRow = rows.find((r, i) => i > 0 && r.some((c) => /만점/.test(c))) ?? [];
  const areas = head.map((name, j) => ({ name, j, max: Number(String(maxRow[j] ?? '').replace(/[^\d.]/g, '')) || 0 })).filter((a) => a.j > Math.max(iCls, iNum, iName) && a.name);
  if (!areas.length) throw new Error('성명 칸 오른쪽에서 평가 영역을 찾지 못했어요');
  const students = rows.filter((r) => /^\d+$/.test(r[iCls] ?? '') && /^\d+$/.test(r[iNum] ?? '') && r[iName]).map((r) => ({ cls: r[iCls], num: r[iNum], name: r[iName],
    scores: areas.map((a) => { const v = r[a.j] ?? ''; if (v === '') return null; if (!/^\d+(\.\d+)?$/.test(v)) throw new Error(`점수가 숫자가 아닌 칸이 있어요 (${r[iCls]}반 ${r[iNum]}번 ${a.name}: ${v})`); return Number(v); }) }));
  if (!students.length) throw new Error('학생 줄을 찾지 못했어요');
  if (students.every((s) => s.scores.every((v) => v == null))) throw new Error('점수가 아직 비어 있어요. 엑셀에 점수를 적은 뒤 올려 주세요');
  // 영역 이름으로 IB 목표를 짐작해 둔다 (올리기 전에 선생님이 고칠 수 있다)
  let exp = 0;
  const guess = (n) => (/체험/.test(n) ? 'A 조사하기' : /감상/.test(n) ? 'D 평가하기' : /표현/.test(n) ? ['B 개발하기', 'C 창작 및 공연하기'][exp++] ?? '' : '');
  const base = fileName.replace(/\.[^.]+$/, '').replace(/^.*파일일괄등록\s*-\s*/, '').replace(/_.*$/, '').replace(/\s*주간\s*/, ' ').trim();
  return { areas: areas.map((a) => ({ name: a.name, max: a.max, goal: guess(a.name) })), students, grade: (fileName.match(/(\d)\s*학년(?!도)/) ?? [])[1] ?? '', title: `${base || '수행평가'} 수행평가 성적 확인서` };
}
// 환산표: 만점 max 점 기준으로 "한국식 몇 점 이상이면 IB 몇 점". 만점이 다른 영역은 비율로 맞춰 본다
export const DEF_CONV = { max: 20, min: { 8: 20, 7: 18, 6: 16, 5: 14, 4: 12, 3: 10, 2: 8, 1: 5 } };
export function toIb(conv, score, max) {
  const s = max ? score * conv.max / max : score;
  for (let ib = 8; ib >= 1; ib--) if (conv.min[ib] !== '' && conv.min[ib] != null && s >= Number(conv.min[ib])) return ib;
  return 0;
}
// 엑셀에서 읽은 점수 → 학생별 성적표 (IB 목표가 적힌 영역만 IB 점수로 환산한다)
export const SCORE_COLS = ['한국 영역', 'IB 목표', 'IB 점수', '한국식 점수', '비고'];
// 영역 하나의 환산표를 처음 채울 값: 내 기본 환산표를 그 영역의 만점에 맞춰 늘이거나 줄인다 (0.5점 단위)
export const IBS = [8, 7, 6, 5, 4, 3, 2, 1];
export const scaleConv = (conv, max) => Object.fromEntries(IBS.map((n) => [n, max && conv.max ? Math.round(Number(conv.min[n]) * max / conv.max * 2) / 2 : Number(conv.min[n])]));
// tables[i] = 그 영역의 환산표 { 8: 몇 점 이상, … 1: 몇 점 이상 } (그 영역의 만점 기준 그대로)
export function scoreRows(raw, tables, goals, grade) {
  return raw.students.map((st) => {
    let ibSum = 0, ibMax = 0, sum = 0, maxSum = 0;
    const items = raw.areas.map((a, i) => {
      const s = st.scores[i], g = goals[i]; let ib = '-';
      maxSum += a.max; if (s != null) sum += s;
      if (g) { ibMax += 8; if (s != null) { const v = toIb({ max: a.max, min: tables[i] }, s, a.max); ibSum += v; ib = v + '점'; } }
      return [a.name, g || '-', ib, s == null ? '-' : s + '점', g ? 'IB 환산' : '한국식 점수'];
    });
    items.push(['합계', '총점', ibMax ? `${ibSum}점 / ${ibMax}점` : '-', `${sum}점 / ${maxSum}점`, '합계']);
    return { code: `${grade}${st.cls}${String(st.num).padStart(2, '0')}`, name: st.name, team: '', items, boxes: [] };
  });
}

// 한국 교육과정 점수만 있는 성적표 (IB 학교가 아닌 순회학교 등): IB 목표 · IB 점수 칸이 없다
export const KR_COLS = ['영역', '만점', '점수', '비고'];
export const SUB_IB = 'IB 성적 및 한국 교육과정 점수 안내', SUB_KR = '교육과정 영역별 점수 안내';
export const NOTE_IB = '※ IB 점수는 한국 교육과정 영역 점수를 담당 선생님의 환산표에 따라 환산한 결과입니다.';
export function krRows(raw, grade) {
  return raw.students.map((st) => {
    let sum = 0, maxSum = 0;
    const items = raw.areas.map((a, i) => { const s = st.scores[i]; maxSum += a.max; if (s != null) sum += s; return [a.name, a.max + '점', s == null ? '-' : s + '점', '']; });
    items.push(['합계', maxSum + '점', sum + '점', '']);
    return { code: `${grade}${st.cls}${String(st.num).padStart(2, '0')}`, name: st.name, team: '', items, boxes: [] };
  });
}
// 성적확인서가 IB 성적을 담고 있는지 (칸 이름으로 안다)
export const hasIb = (cols) => (cols ?? []).some((c) => /IB/i.test(c));

// ───────── 성적표 한 장 (화면 · 인쇄 · PDF 모두 같은 모양)
//   학생에게 주는 자료에는 학번 · 이름이 없다(서버가 뺀다). 그때는 학번 · 성명 줄을 그리지 않는다. 선생님 화면에만 나온다
export function sheet(rep, r) {
  const sign = r.sign && PNG.test(r.sign) ? `<img class="gr-sig" src="${r.sign}" alt="학생 서명">` : '<span class="gr-line">서명: ______________________________</span>';
  return `<section class="sheet gr-sheet">
    <h2 class="gr-title">${esc(rep.title)}</h2>${rep.subtitle ? `<p class="gr-sub">${esc(rep.subtitle)}</p>` : ''}
    <table class="gr-info">${r.code ? `<tr><th>학번</th><td>${esc(r.code)}</td><th>성명</th><td>${esc(r.name)}</td></tr>` : ''}
      <tr><th>확인일</th><td colspan="3">${r.signedAt ? dayOf(r.signedAt) : '년 &emsp; 월 &emsp; 일'}</td></tr></table>
    <table class="gr-score"><thead><tr>${rep.cols.map((c) => `<th>${esc(c)}</th>`).join('')}</tr></thead>
      <tbody>${r.items.map((row, i) => `<tr class="${i === r.items.length - 1 && /합계|총점/.test(row[0] + row[1]) ? 'sum' : ''}">${row.map((c, j) => `<td data-l="${esc(rep.cols[j])}">${esc(c)}</td>`).join('')}</tr>`).join('')}</tbody></table>
    ${r.boxes.map((b) => `<div class="gr-box"><h3>${esc(b.title)}</h3><p>${esc(b.body)}</p></div>`).join('')}
    ${rep.note ? `<p class="gr-note">${esc(rep.note)}</p>` : ''}
    <div class="gr-box gr-signbox"><h3>학생 서명</h3><div class="gr-sigarea">${sign}</div></div>
    ${rep.footer ? `<p class="gr-foot">${esc(rep.footer)}</p>` : ''}</section>`;
}

// 주소를 QR 그림으로 그린다 (아래에 설명 글 한 줄). 저장하면 그대로 PNG 파일이 된다
export async function drawQr(canvas, text, caption) {
  const { default: qrcode } = await import('https://cdn.jsdelivr.net/npm/qrcode-generator@1.4.4/+esm');
  const qr = qrcode(0, 'M'); qr.addData(text); qr.make();
  const n = qr.getModuleCount(), quiet = 4, cell = 8, size = (n + quiet * 2) * cell, foot = 56;
  canvas.width = size; canvas.height = size + foot;
  const g = canvas.getContext('2d');
  g.fillStyle = '#fff'; g.fillRect(0, 0, canvas.width, canvas.height);
  g.fillStyle = '#000';
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (qr.isDark(r, c)) g.fillRect((c + quiet) * cell, (r + quiet) * cell, cell, cell);
  g.font = '700 26px "Malgun Gothic", sans-serif'; g.textAlign = 'center'; g.fillText(caption, size / 2, size + 22);
}

// 열람 기록의 이름과, 서명 현황표 한 칸에 적는 요약
const KIND = { open: '열어 봄', key: '캡처 · 저장 단축키', leave: '다른 화면으로 넘어감', pdf: 'PDF 저장' };
const logText = (g) => (!g || !(g.open || g.key || g.leave || g.pdf) ? '-' : [g.open && `열람 ${g.open}`, g.key && `<span class="pill st-수정">단축키 ${g.key}</span>`, g.leave && `벗어남 ${g.leave}`, g.pdf && `PDF ${g.pdf}`].filter(Boolean).join(' · '));

// 손가락 · 펜 · 마우스로 쓰는 서명 칸
export function signPad(canvas) {
  const c = canvas.getContext('2d'); let on = false, used = false, last;
  const pos = (e) => { const b = canvas.getBoundingClientRect(); return [(e.clientX - b.left) * canvas.width / b.width, (e.clientY - b.top) * canvas.height / b.height]; };
  c.lineWidth = 5; c.lineCap = 'round'; c.lineJoin = 'round'; c.strokeStyle = c.fillStyle = '#111';
  canvas.onpointerdown = (e) => { e.preventDefault(); canvas.setPointerCapture?.(e.pointerId); on = used = true; last = pos(e); c.beginPath(); c.arc(last[0], last[1], 2.5, 0, 7); c.fill(); };
  canvas.onpointermove = (e) => { if (!on) return; e.preventDefault(); const p = pos(e); c.beginPath(); c.moveTo(...last); c.lineTo(...p); c.stroke(); last = p; };
  canvas.onpointerup = canvas.onpointercancel = () => { on = false; };
  return { clear() { c.clearRect(0, 0, canvas.width, canvas.height); used = false; }, used: () => used, png: () => canvas.toDataURL('image/png') };
}

export async function mountGrades(root, me) {
  let B, cur = null, draft = null, show = null, pad = null, busy = false, labels = false;
  const shareUrl = location.origin + location.pathname + '#/room/grades';   // 학생에게 알릴 주소 (QR 도 이 주소)   // cur: 연 성적확인서 { report, rows }, draft: 읽어 둔 워드 파일, show: 아래에 펼친 성적표
  const $ = (id) => root.querySelector('#' + id);
  const toast = (m) => { const t = $('gr-toast'); if (!t) return; t.textContent = String(m?.message ?? m); t.style.display = 'block'; clearTimeout(toast.t); toast.t = setTimeout(() => (t.style.display = 'none'), 4000); };
  let convOpen = false, conv = { ...DEF_CONV, goals: {}, areas: {} };   // 내 IB 환산표 (선생님마다 따로 저장) + 지난번에 영역마다 적은 IB 목표
  // 교실에서 선생님 기기로 서명받기 (kiosk): 학생이 자기 이름을 눌러 한 명씩 서명한다. 끝낼 때는 시작할 때 정한 숫자를 넣어야 한다
  //   새로 고쳐도 이 모드가 풀리지 않게 이 탭에만 적어 둔다 (app.js 가 다른 화면으로 못 가게 막는다)
  const KK = 'gr_kiosk', guestUrl = (id) => location.origin + location.pathname + location.search + '#/sign/' + id;
  let kiosk = null;
  const kSaved = me.kind === 'teacher' ? JSON.parse(sessionStorage.getItem(KK) || 'null') : null;
  if (kSaved) { cur = { report: { id: kSaved.id } }; kiosk = { pin: kSaved.pin, row: null }; }
  const kEnd = () => { kiosk = null; sessionStorage.removeItem(KK); document.body.classList.remove('kiosk'); };
  const load = async () => {
    B = await gr.boot(me); if (cur) cur = await gr.open(me, cur.report.id).catch(() => null);
    if (B.role === 'teacher') { const c = await gr.conv(me).catch(() => ({})); conv = { max: Number(c.max) || DEF_CONV.max, min: { ...DEF_CONV.min, ...c.min }, goals: c.goals ?? {}, areas: c.areas ?? {} }; }
  };
  const act = async (work, done) => { if (busy) return; busy = true; try { await work(); await load(); draw(); if (done) toast(done); } catch (e) { toast(e); } finally { busy = false; } };
  const print = (name) => { const old = document.title; document.title = name; window.print(); setTimeout(() => (document.title = old), 1000); };
  // 학생 화면: 연 성적표(openId)는 OPEN_SECONDS 초 뒤에 다시 잠근다. 서명을 쓰는 동안에는 시간을 다시 채운다. 학생은 인쇄 · PDF 저장을 할 수 없다 (올린 선생님과 총 관리자만)
  const OPEN_SECONDS = 60;
  let openId = null, left = 0, timer = null;
  const lock = (why) => { clearInterval(timer); timer = null; openId = null; if (root.isConnected) { draw(); if (why) toast(why); } };
  // 열람 기록 (선생님이 본다): open 열어 봄 · key 캡처 단축키 · leave 열어 둔 채 다른 화면으로 (pdf 는 예전 기록에만 남아 있다)
  const note = (kind) => { if (openId) gr.log(me, openId, kind).catch(() => {}); };
  const unlock = (id) => {
    openId = id; left = OPEN_SECONDS; clearInterval(timer); note('open');
    timer = setInterval(() => {
      if (!root.isConnected) return lock();
      if (--left <= 0) return lock('1분이 지나 성적확인서를 다시 잠갔어요');
      const el = $('gr_left'); if (el) el.textContent = left;
    }, 1000);
  };
  const more = () => { if (openId || kiosk?.row) { left = OPEN_SECONDS; const el = $('gr_left'); if (el) el.textContent = left; } };
  // 열어 둔 동안의 지킴이. 웹사이트가 화면 캡처 자체를 막을 수는 없어서, 할 수 있는 것만 한다:
  //   · 컴퓨터 자판의 캡처 · 저장 · 인쇄 단축키가 눌리면 바로 잠그고 기록한다 (휴대전화의 캡처 버튼은 알 수 없다)
  //   · 다른 창 · 앱으로 넘어가면 잠그고 기록한다   · 성적표 위에서 마우스 오른쪽 단추 · 복사 · 끌기를 막는다
  const caught = (e) => {
    if (!openId || !root.isConnected) return;
    const k = (e.key ?? '').toLowerCase(), mod = e.ctrlKey || e.metaKey;
    if (!(k === 'printscreen' || (e.metaKey && e.shiftKey && ['3', '4', '5', 's'].includes(k)) || (mod && ['p', 's'].includes(k)))) return;
    e.preventDefault();
    navigator.clipboard?.writeText('').catch(() => {});   // PrintScreen 으로 복사된 화면을 비운다 (되는 브라우저에서만)
    note('key'); lock('화면 캡처 · 저장 단축키가 눌려 성적확인서를 잠갔어요. 누른 기록이 선생님께 남았습니다');
  };
  const away = () => { if (openId && root.isConnected && (document.hidden || !document.hasFocus())) { note('leave'); lock('다른 화면으로 넘어가서 성적확인서를 잠갔어요'); } };
  const block = (e) => { if (openId && e.target.closest?.('.gr-guard')) e.preventDefault(); };
  const guard = () => {
    for (const t of ['keydown', 'keyup']) document.addEventListener(t, caught, true);
    document.addEventListener('visibilitychange', away); window.addEventListener('blur', away);
    for (const t of ['contextmenu', 'copy', 'dragstart']) document.addEventListener(t, block, true);
  };

  root.innerHTML = '<div class="card">불러오는 중…</div>';
  try { await load(); }
  catch (e) { root.innerHTML = `<div class="card"><h2>성적 확인을 열 수 없어요</h2><p>${esc(e.message ?? e)}</p><p class="muted">서버에 0018_grades.sql 을 아직 실행하지 않았다면 먼저 실행해 주세요.</p></div>`; return; }

  // ── 학생
  function studentHtml() {
    if (!B.mine.length) return `<div class="card"><h2>내 성적확인서</h2><p class="muted">아직 올라온 성적확인서가 없어요. 선생님이 올리면 여기에 나타납니다.</p>
      <p class="muted">올라왔다고 들었는데 보이지 않으면, 가입할 때 적은 학번과 이름이 성적확인서와 같은지 담당 선생님께 확인해 주세요.</p></div>`;
    // 성적표는 잠겨 있다가, 열면 1분 동안만 보이고 다시 잠긴다 (남이 보지 않도록)
    const r = B.mine.find((x) => x.id === openId);
    if (!r) return `<div class="card"><h2>내 성적확인서</h2><p class="muted">🔒 성적확인서는 잠겨 있습니다. 열면 <b>1분 뒤에 자동으로 다시 잠기니</b>, 다른 사람이 보지 않는 곳에서 열어 주세요. 잠긴 뒤에도 다시 열 수 있습니다.</p>
      <p class="note gr-warn">⚠️ 성적확인서를 <b>캡처하거나 사진으로 찍거나 다른 사람에게 보내면 안 됩니다.</b> 열어 본 시각과 횟수, 캡처 단축키를 누른 기록, 열어 둔 채 다른 화면으로 넘어간 기록이 남고 선생님이 확인합니다.</p>
      ${B.mine.map((x) => `<div class="line gr-item"><div><b>${esc(x.report.title)}</b><div class="muted">${x.sign ? `서명함 · ${esc(x.signedAt)}` : '아직 서명하지 않았어요'}</div></div>
      <button class="btn small" data-gr="view" data-id="${x.id}">${x.sign ? '열어 보기' : '열어서 확인하고 서명하기'}</button></div>`).join('')}</div>`;
    return `<div class="gr-timer"><span>🔓 <b id="gr_left">${left}</b>초 뒤에 다시 잠깁니다</span><button class="btn small ghost" data-gr="lock">지금 잠그기</button></div>
      <p class="note gr-warn">⚠️ 캡처 · 촬영 금지. 지금 열어 본 기록이 남았고, 캡처 단축키를 누르거나 다른 화면으로 넘어가면 바로 잠기며 그 기록도 선생님께 남습니다.</p>
      <div class="gr-guard"><div class="sheets gr-sheets">${sheet(r.report, r)}</div>
        <div class="gr-mark" aria-hidden="true">${`<span>본인 확인용 · ${new Date().toLocaleString('ko-KR', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' })}</span>`.repeat(40)}</div></div>
      ${r.sign ? `<div class="card"><h3>서명을 마쳤어요</h3><p class="muted">서명한 성적확인서가 저장되었습니다. 인쇄와 보관은 <b>담당 선생님</b>이 합니다. 학생은 저장하거나 인쇄할 수 없습니다.</p></div>`
        : `<div class="card gr-pad"><h3>학생 서명</h3><p class="muted">성적과 평가 내용을 모두 읽었으면 아래 칸에 손가락으로 서명해 주세요. 저장한 뒤에는 고칠 수 없습니다.</p>
          <canvas id="gr_canvas" width="900" height="450" aria-label="서명하는 칸"></canvas>
          <div class="dy-row"><button class="btn ghost" data-gr="clear">다시 쓰기</button><button class="btn" data-gr="sign" data-id="${r.id}">서명 저장</button></div></div>`}`;
  }

  // ── 선생님
  const draftHtml = () => `<div class="card rs-form"><h3>${draft.id ? '성적 다시 올리기' : '새 성적확인서'}</h3>
      <p class="muted">파일에서 학생 <b>${draft.rows.length}명</b>을 읽었습니다. 점수표 칸: ${draft.cols.map(esc).join(' · ')}</p>
      ${draft.raw ? `<label for="gr_mode">성적 종류</label><select id="gr_mode"><option value="ib" ${draft.mode === 'kr' ? '' : 'selected'}>IB 성적 + 한국 교육과정 점수 (IB 학교)</option><option value="kr" ${draft.mode === 'kr' ? 'selected' : ''}>한국 교육과정 점수만 (IB 학교가 아닌 순회학교 등)</option></select>
        ${draft.mode === 'kr' ? '<p class="note mint">엑셀의 <b>영역별 점수와 합계만</b> 성적표에 나옵니다. IB 목표와 IB 점수 칸은 만들지 않습니다.</p>' : ''}
        <p class="note mint" ${draft.mode === 'kr' ? 'hidden' : ''}>한국식 점수만 든 엑셀입니다. <b>IB 목표를 적은 영역</b>은 아래 표에 따라 IB 점수로 바꿔 넣습니다. <b>영역마다 만점이 달라도 되도록 환산 점수를 영역별로 고칠 수 있습니다.</b> 처음에는 내 IB 환산표를 그 영역의 만점에 맞춰 채워 두었고, 여기서 고친 값은 다음에 같은 영역을 올릴 때 다시 나옵니다. IB 목표를 비워 둔 영역은 한국식 점수만 나옵니다.</p>
        <div class="row2"><div><label for="gr_grade">학년 (학번 앞자리)</label><input id="gr_grade" type="number" min="1" max="6" value="${esc(draft.grade)}"></div><div></div></div>
        <div ${draft.mode === 'kr' ? 'hidden' : ''}><label>영역마다 IB 목표와 환산 점수 <span class="muted">(한국식 점수가 몇 점 이상이면 IB 몇 점인지)</span></label>
        <div class="gr-ctwrap"><table class="gr-ctable"><thead><tr><th>영역</th><th>IB 목표</th>${IBS.map((n) => `<th>IB ${n}</th>`).join('')}</tr></thead><tbody>${draft.raw.areas.map((a, i) => `<tr>
          <th class="gr-area">${esc(a.name)} <span class="muted">만점 ${a.max}</span></th>
          <td><input class="gr-goal" maxlength="40" placeholder="비우면 한국식 점수만" aria-label="${esc(a.name)} 의 IB 목표" value="${esc(draft.goals[i])}"></td>
          ${IBS.map((n) => `<td><input class="gr-amin" data-a="${i}" data-ib="${n}" type="number" min="0" max="${a.max}" step="0.5" aria-label="${esc(a.name)} IB ${n}점: 몇 점 이상" value="${draft.tables[i][n]}"></td>`).join('')}</tr>`).join('')}</tbody></table></div>
        <p class="muted">칸의 숫자는 "이 점수 이상이면 그 IB 점수"라는 뜻입니다. 가장 낮은 칸(IB 1)보다 점수가 낮으면 IB 0점입니다.</p></div>` : ''}
      <label for="gr_title">성적확인서 이름 (학생에게 보이는 제목)</label><input id="gr_title" maxlength="100" value="${esc(draft.title)}">
      <label for="gr_sub">작은 제목</label><input id="gr_sub" maxlength="200" value="${esc(draft.subtitle)}">
      <div class="row2"><div><label for="gr_year">학년도</label><input id="gr_year" type="number" value="${draft.year}"></div>
      <div><label for="gr_foot">맨 아래 글</label><input id="gr_foot" maxlength="200" value="${esc(draft.footer)}"></div></div>
      ${draft.id ? '<p class="note">성적이나 글이 바뀐 학생은 서명이 지워져 다시 서명해야 합니다. 바뀌지 않은 학생의 서명은 그대로 남습니다. 파일에 없는 학번은 지워집니다.</p>' : ''}
      <div class="dy-row"><button class="btn" data-gr="saveDraft">${draft.id ? '바꿔 올리기' : '올리기'}</button><button class="btn ghost" data-gr="cancel">취소</button></div></div>`;
  const pick = (label, id = '') => `<label class="btn small ${id ? 'ghost' : ''} gr-file">${label}<input type="file" accept=".docx,.xlsx" data-gr-file="${id}" hidden></label>`;
  // 내 IB 환산표: 한국식 점수 몇 점 이상이면 IB 몇 점인지. 수행평가 엑셀을 올릴 때 쓴다
  const convHtml = () => `<details class="card gr-conv" ${convOpen ? 'open' : ''}><summary>내 IB 환산표 <span class="muted">만점 ${conv.max}점 기준 · ${[8, 6, 4, 2].map((n) => `${conv.min[n]}점↑ = IB ${n}`).join(' · ')} …</span></summary>
      <p class="muted">수행평가 엑셀(한국식 점수)을 올릴 때, 한국식 점수를 이 표에 따라 IB 점수(0 ~ 8점)로 바꿉니다. 선생님마다 따로 저장됩니다. 이 표는 <b>기본값</b>입니다. 엑셀을 올리면 영역마다 그 영역의 만점에 맞춰 이 표가 채워지고, 그 자리에서 영역별로 고칠 수 있습니다. 표를 바꿔도 이미 올린 성적확인서는 바뀌지 않으니, 바꾼 뒤에는 엑셀을 다시 올려 주세요.</p>
      <div class="row2"><div><label for="gr_cmax">기준 만점</label><input id="gr_cmax" type="number" min="1" value="${conv.max}"></div><div></div></div>
      <div class="gr-convgrid">${[8, 7, 6, 5, 4, 3, 2, 1].map((n) => `<label>IB ${n}점<input class="gr-cmin" data-ib="${n}" type="number" min="0" step="0.5" value="${conv.min[n]}"><span class="muted">점 이상</span></label>`).join('')}</div>
      <p class="muted">가장 낮은 칸보다 점수가 낮으면 IB 0점입니다.</p>
      <div class="dy-row"><button class="btn small" data-gr="saveConv">환산표 저장</button></div></details>`;

  function listHtml() {
    return `<div class="note">성적확인서 워드 파일(.docx)이나 나이스 수행평가 엑셀(.xlsx)을 올리면 학생마다 한 장씩 만들어집니다. 학생은 로그인해서 <b>자기 것만</b> 보고 휴대전화로 서명합니다. 올린 선생님과 총 관리자만 열 수 있습니다.</div>
      <div class="dy-row rs-admin">${pick('+ 성적 올리기 (워드 .docx · 엑셀 .xlsx)')}</div>
      ${draft && !draft.id ? draftHtml() : ''}
      ${convHtml()}
      <div class="card gr-share"><h3>학생에게 알릴 주소 · QR</h3><p class="muted">학생이 이 주소나 QR로 들어와 로그인하면 바로 성적 확인 화면이 열립니다. 주소만으로는 아무 성적도 보이지 않고, 로그인한 학생 본인 것만 보입니다.</p>
        <div class="gr-qr"><canvas id="gr_qr" width="10" height="10" aria-label="성적 확인 QR"></canvas>
          <div><input id="gr_link" readonly value="${esc(shareUrl)}" aria-label="성적 확인 주소">
            <div class="dy-row"><button class="btn small" data-gr="copyLink">주소 복사</button><button class="btn small ghost" data-gr="saveQr">QR 그림 저장</button></div></div></div></div>
      <div class="card"><h2>내가 올린 성적확인서</h2>${B.reports.map((p) => `<div class="line gr-item"><div><b>${esc(p.title)}</b> ${p.open ? '<span class="pill mint">학생에게 보임</span>' : '<span class="pill">숨김</span>'}
          <span class="pill">${hasIb(p.cols) ? 'IB + 한국 교육과정' : '한국 교육과정'}</span><div class="muted">${p.year}학년도 · 학생 ${p.rows}명 · 서명 ${p.signed}명${p.by ? ` · ${esc(p.by)}` : ''}</div></div>
          <button class="btn small" data-gr="open" data-id="${p.id}">열기</button></div>`).join('') || '<p class="muted">아직 올린 성적확인서가 없어요.</p>'}</div>`;
  }

  // 영역 · 목표 고치기: 점수표의 줄마다 앞의 두 칸(한국 영역, IB 목표)에 적힌 글과 그 칸의 이름을 모든 학생에게 똑같이 바꾼다
  function labelsHtml() {
    const p = cur.report, items = cur.rows[0].items;
    return `<div class="card rs-form"><h3>영역 · 목표 고치기</h3><p class="muted">점수표 앞의 두 칸입니다. 여기서 고치면 이 성적확인서의 <b>모든 학생</b>에게 똑같이 바뀝니다. 점수와 평가 글은 그대로이고, 학생의 서명도 지워지지 않습니다.</p>
      <div class="gr-labels"><div class="row2"><div><label for="gr_c0">첫째 칸 이름</label><input id="gr_c0" maxlength="20" value="${esc(p.cols[0] ?? '')}"></div><div><label for="gr_c1">둘째 칸 이름</label><input id="gr_c1" maxlength="20" value="${esc(p.cols[1] ?? '')}"></div></div>
      ${items.map((it, i) => `<div class="row2"><div><input class="gr-l0" maxlength="40" aria-label="${i + 1}째 줄 ${esc(p.cols[0] ?? '')}" value="${esc(it[0] ?? '')}"></div><div><input class="gr-l1" maxlength="40" aria-label="${i + 1}째 줄 ${esc(p.cols[1] ?? '')}" value="${esc(it[1] ?? '')}"></div></div>`).join('')}</div>
      <div class="dy-row"><button class="btn" data-gr="saveLabels">저장</button><button class="btn ghost" data-gr="labels">취소</button></div></div>`;
  }

  function reportHtml() {
    const p = cur.report, rows = cur.rows, signed = rows.filter((r) => r.sign);
    const shown = show === 'all' ? rows : show === 'signed' ? signed : rows.filter((r) => r.id === show);
    return `<button class="btn small ghost" data-gr="back">← 목록으로</button>
      <div class="card"><h2>${esc(p.title)}</h2><p class="muted">${hasIb(p.cols) ? 'IB + 한국 교육과정' : '한국 교육과정'} · ${p.year}학년도 · 학생 ${rows.length}명 · 서명 ${signed.length}명 · ${p.open ? '학생에게 보이는 중' : '학생에게 숨김'}</p>
        <div class="dy-row"><button class="btn small ghost" data-gr="toggle">${p.open ? '학생에게 숨기기' : '학생에게 보이기'}</button>
          <button class="btn small ghost" data-gr="show" data-id="all">모두 펼쳐 보기</button>
          <button class="btn small ghost" data-gr="show" data-id="signed">서명한 학생만 보기</button>
          <button class="btn small ghost" data-gr="labels">영역 · 목표 고치기</button>
          ${pick('성적 다시 올리기 (.docx)', p.id)}
          <button class="btn small danger" data-gr="remove">지우기</button></div></div>
      ${draft?.id === p.id ? draftHtml() : ''}${labels && rows.length ? labelsHtml() : ''}
      <div class="card gr-ways"><h3>로그인 없이 서명받기</h3>
        <p class="muted">구글 계정이 없는 학생(순회학교 등)이나 한 번만 확인받을 때 씁니다. 로그인하는 학생은 지금처럼 그대로 서명할 수 있습니다.</p>
        <div class="gr-way"><div><b>① 개인 확인번호</b> ${p.guest ? '<span class="pill mint">켜짐</span>' : '<span class="pill">꺼짐</span>'}
            <p class="muted">학생마다 6자리 번호가 만들어집니다. 쪽지를 인쇄해 나눠 주면, 학생이 QR로 들어와 <b>학번 + 확인번호</b>로 자기 성적만 보고 서명합니다. 서명하면 그 번호는 다시 쓸 수 없고, 5번 틀리면 잠깁니다.</p></div>
          <div class="dy-row"><button class="btn small ${p.guest ? 'ghost' : ''}" data-gr="guest">${p.guest ? '확인번호로 받기 끄기' : '확인번호로 받기 켜기'}</button>
            ${p.guest ? '<button class="btn small" data-gr="show" data-id="slips">확인번호 쪽지 인쇄</button>' : ''}</div>
          ${p.guest ? `<div class="gr-qr"><canvas id="gr_gqr" width="10" height="10" aria-label="확인번호로 들어오는 QR"></canvas><div><input id="gr_glink" readonly value="${esc(guestUrl(p.id))}" aria-label="확인번호로 들어오는 주소"><p class="muted">이 QR을 화면에 띄우거나 쪽지에 인쇄된 QR을 쓰면 됩니다. 주소만으로는 아무 성적도 보이지 않습니다.</p></div></div>` : ''}</div>
        <div class="gr-way"><div><b>② 교실에서 이 기기로</b>
            <p class="muted">이 기기(태블릿 · 노트북)를 돌려 가며 학생이 자기 이름을 눌러 성적을 보고 서명합니다. 번호를 나눠 줄 필요는 없지만, <b>다른 학생 이름을 누르면 그 성적이 보이므로 선생님이 지켜보는 자리에서만</b> 써 주세요. 끝낼 때는 아래에 정한 숫자를 넣어야 선생님 화면으로 돌아옵니다.</p></div>
          <div class="dy-row"><input id="gr_kset" type="password" inputmode="numeric" maxlength="8" autocomplete="off" placeholder="끝낼 때 쓸 숫자 (4자리 이상)" aria-label="끝낼 때 쓸 숫자"><button class="btn small" data-gr="kStart">교실 서명받기 시작</button></div></div></div>
      <div class="card"><h3>서명 현황</h3><div class="gr-scroll"><table><thead><tr><th>학번</th><th>이름</th><th>서명</th><th>서명한 계정</th>${p.guest ? '<th>확인번호</th>' : ''}<th>열람 기록</th><th></th></tr></thead>
        <tbody>${rows.map((r) => `<tr><td>${esc(r.code)}</td><td>${esc(r.name)}</td>
          <td>${r.sign ? `<span class="pill mint">서명함</span> <span class="muted">${esc(r.signedAt)}</span>` : '<span class="pill">아직</span>'}</td><td class="muted">${esc((r.signedEmail ?? '').split('@')[0])}</td>${p.guest ? `<td class="gr-pass">${r.sign ? '<span class="muted">씀</span>' : `<b>${esc(r.pass ?? '-')}</b>${r.locked ? ' <span class="pill st-수정">잠김</span>' : ''} <button class="link" data-gr="passReset" data-id="${r.id}">새 번호</button>`}</td>` : ''}<td class="muted">${logText(r.log)}</td>
          <td class="gr-acts"><button class="link" data-gr="show" data-id="${r.id}">보기</button>${r.sign ? `<button class="link danger" data-gr="unsign" data-id="${r.id}">서명 지우기</button>` : ''}</td></tr>`).join('')}</tbody></table></div>
        <p class="muted gr-logn">열람 기록: 학생이 연 횟수, 열어 둔 동안 <b>캡처 · 저장 단축키</b>를 누른 횟수(컴퓨터 자판만 알 수 있습니다), 열어 둔 채 다른 화면으로 넘어간 횟수입니다. 인쇄와 PDF 저장은 이 성적확인서를 올린 선생님만 할 수 있고, 학생 화면에는 그 버튼이 없습니다. 휴대전화의 캡처 버튼은 웹사이트가 알 수 없어 기록되지 않습니다.</p></div>
      ${cur.events?.length ? `<details class="card gr-events"><summary>최근 열람 기록 ${cur.events.length}줄</summary><div class="gr-scroll"><table><tbody>${cur.events.map((e) => `<tr><td class="muted">${esc(e.at)}</td><td>${esc(e.code)} ${esc(e.name)}</td>
          <td>${e.kind === 'key' ? '<span class="pill st-수정">캡처 · 저장 단축키</span>' : esc(KIND[e.kind] ?? e.kind)}</td></tr>`).join('')}</tbody></table></div></details>` : ''}
      ${show === 'slips' ? `<div class="dy-row gr-printbar"><button class="btn" data-gr="print">확인번호 쪽지 인쇄</button><button class="btn ghost" data-gr="show" data-id="">접기</button></div>
        <p class="muted">아직 서명하지 않은 학생 ${rows.filter((r) => !r.sign && r.pass).length}명의 쪽지입니다. 잘라서 본인에게만 나눠 주세요.</p>
        <div class="sheets gr-sheets"><section class="sheet gr-slips">${rows.filter((r) => !r.sign && r.pass).map((r) => `<div class="gr-slip"><img class="gr-slipqr" alt="QR"><div><small>${esc(p.title)}</small><b>${esc(r.code)} ${esc(r.name)}</b><span>확인번호 <strong>${esc(r.pass)}</strong></span><small>QR로 들어가 학번과 확인번호를 넣으세요. 한 번만 쓸 수 있습니다.</small></div></div>`).join('')}</section></div>` : ''}
      ${shown.length ? `<div class="dy-row gr-printbar"><button class="btn" data-gr="print">${shown.length}장 인쇄 · PDF로 저장</button><button class="btn ghost" data-gr="show" data-id="">접기</button></div>
        <div class="sheets gr-sheets">${shown.map((r) => sheet(p, r)).join('')}</div>` : show ? '<div class="card"><p class="muted">보여 줄 성적확인서가 없어요.</p></div>' : ''}`;
  }

  function kioskHtml() {
    const p = cur.report, r = cur.rows.find((x) => x.id === kiosk.row);
    if (!r) return `<div class="card"><h2>${esc(p.title)}</h2><p class="note gr-warn">자기 이름을 눌러 성적을 확인하고 서명해 주세요. <b>다른 사람의 이름은 누르지 않습니다.</b></p>
        <div class="gr-klist">${cur.rows.map((x) => (x.sign ? `<span class="gr-kname done">${esc(x.code)} ${esc(x.name)} ✔</span>` : `<button class="gr-kname" data-gr="kPick" data-id="${x.id}">${esc(x.code)} ${esc(x.name)}</button>`)).join('')}</div>
        <p class="muted">서명 ${cur.rows.filter((x) => x.sign).length}명 / 모두 ${cur.rows.length}명</p></div>
      <div class="card gr-kexit"><label for="gr_kpin">선생님만 — 끝낼 때 쓸 숫자</label><div class="dy-row"><input id="gr_kpin" type="password" inputmode="numeric" maxlength="8" autocomplete="off"><button class="btn small ghost" data-gr="kExit">서명받기 끝내기</button></div></div>`;
    return `<div class="gr-timer"><span>🔓 <b id="gr_left">${left}</b>초 뒤에 닫힙니다</span><button class="btn small ghost" data-gr="kBack">내 것이 아니에요 · 닫기</button></div>
      <div class="gr-guard"><div class="sheets gr-sheets">${sheet(p, r)}</div></div>
      <div class="card gr-pad"><h3>학생 서명</h3><p class="muted"><b>${esc(r.name)}</b> 학생 본인이 성적과 평가 내용을 모두 읽었으면 아래 칸에 서명해 주세요. 저장한 뒤에는 고칠 수 없습니다.</p>
        <canvas id="gr_canvas" width="900" height="450" aria-label="서명하는 칸"></canvas>
        <div class="dy-row"><button class="btn ghost" data-gr="clear">다시 쓰기</button><button class="btn" data-gr="kSign" data-id="${r.id}">서명 저장</button></div></div>`;
  }
  const kClose = (why) => { clearInterval(timer); timer = null; if (kiosk) kiosk.row = null; if (root.isConnected) { draw(); if (why) toast(why); } };

  function draw() {
    if (kiosk && !cur) kEnd();
    document.body.classList.toggle('kiosk', !!kiosk);
    root.innerHTML = (B.role === 'student' ? studentHtml() : kiosk ? kioskHtml() : cur ? reportHtml() : listHtml()) + '<div class="dy-toast" id="gr-toast" role="status"></div>';
    const cv = $('gr_canvas'); pad = cv ? signPad(cv) : null;
    cv?.addEventListener('pointerdown', more);   // 서명을 쓰는 동안에는 잠기지 않게
    const gq = $('gr_gqr'); if (gq) drawQr(gq, guestUrl(cur.report.id), '학번 + 확인번호').then(() => { for (const im of root.querySelectorAll('.gr-slipqr')) im.src = gq.toDataURL('image/png'); }).catch(() => { gq.replaceWith('QR을 만들지 못했어요. 주소를 알려 주세요.'); });
    const q = $('gr_qr'); if (q) drawQr(q, shareUrl, '회현중 성적 확인').catch(() => { q.replaceWith('QR을 만들지 못했어요. 주소를 복사해 주세요.'); });
  }

  const acts = {
    view: (id) => { unlock(id); draw(); scrollTo(0, 0); },
    lock: () => lock('성적확인서를 잠갔어요'),
    clear: () => { pad?.clear(); more(); },
    guest: () => { const on = !cur.report.guest; act(() => gr.guestOn(me, cur.report.id, on), on ? '확인번호를 만들었어요. 쪽지를 인쇄해 나눠 주세요' : '확인번호로 받기를 껐어요'); },
    passReset: (id) => { const r = cur.rows.find((x) => x.id === id); if (sure(`${r.name} 학생에게 새 확인번호를 내줄까요?\n전에 나눠 준 번호는 쓸 수 없게 됩니다.`)) act(() => gr.passReset(me, id), '새 확인번호를 만들었어요'); },
    kStart: () => {
      const pin = $('gr_kset').value.trim();
      if (!/^\d{4,8}$/.test(pin)) return toast('끝낼 때 쓸 숫자를 4자리 이상 적어 주세요 (학생이 모르는 숫자)');
      kiosk = { pin, row: null }; show = null; draft = null; labels = false; sessionStorage.setItem(KK, JSON.stringify({ id: cur.report.id, pin })); draw(); scrollTo(0, 0);
    },
    kExit: () => { if ($('gr_kpin').value.trim() !== kiosk.pin) return toast('숫자가 맞지 않습니다. 선생님께 말씀드려 주세요'); kEnd(); act(async () => {}, '교실 서명받기를 끝냈어요'); },
    kPick: (id) => {
      const r = cur.rows.find((x) => x.id === id);
      if (!sure(`${r.code} ${r.name} 학생 본인이 맞나요?\n다른 사람의 성적은 열면 안 됩니다.`)) return;
      kiosk.row = id; left = 90; clearInterval(timer);
      timer = setInterval(() => { if (!root.isConnected) return clearInterval(timer); if (--left <= 0) return kClose('시간이 지나 닫았어요'); const el = $('gr_left'); if (el) el.textContent = left; }, 1000);
      draw(); scrollTo(0, 0);
    },
    kBack: () => kClose(),
    kSign: (id) => {
      if (!pad?.used()) return toast('서명 칸에 먼저 서명해 주세요');
      if (!sure('이 서명을 저장할까요?\n저장한 뒤에는 고칠 수 없습니다.')) return;
      const png = pad.png(); clearInterval(timer); timer = null; kiosk.row = null;
      act(() => gr.signFor(me, id, png), '서명을 저장했어요. 다음 학생에게 넘겨 주세요').then(() => scrollTo(0, 0));
    },
    sign: (id) => {
      if (!pad?.used()) return toast('서명 칸에 먼저 서명해 주세요');
      if (!sure('이 서명을 저장할까요?\n저장한 뒤에는 고칠 수 없습니다.')) return;
      const png = pad.png(); more();
      act(() => gr.sign(me, id, png), '서명을 저장했어요');
    },
    open: (id) => act(async () => { cur = { report: { id } }; show = null; draft = null; }),
    back: () => { cur = null; show = null; draft = null; labels = false; draw(); },
    copyLink: async () => { try { await navigator.clipboard.writeText(shareUrl); toast('주소를 복사했어요'); } catch { $('gr_link').select(); toast('주소를 골라 두었어요. Ctrl+C 로 복사해 주세요'); } },
    saveQr: () => $('gr_qr')?.toBlob((blob) => { if (!blob) return toast('QR을 아직 만들지 못했어요'); const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = '성적확인_QR.png'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); }),
    labels: () => { labels = !labels; draft = null; draw(); if (labels) root.querySelector('.rs-form')?.scrollIntoView({ behavior: 'smooth' }); },
    saveLabels: () => {
      const a = [...root.querySelectorAll('.gr-l0')].map((x) => x.value.trim()), b = [...root.querySelectorAll('.gr-l1')].map((x) => x.value.trim());
      const cols = [...cur.report.cols]; cols[0] = $('gr_c0').value.trim(); cols[1] = $('gr_c1').value.trim();
      if (!cols[0] || !cols[1]) return toast('칸 이름을 적어 주세요');
      const id = cur.report.id, rep = cur.report;
      act(async () => { await gr.save(me, { id, year: rep.year, title: rep.title, subtitle: rep.subtitle, note: rep.note, footer: rep.footer, cols }); await gr.setLabels(me, id, a.map((x, i) => [x, b[i]])); labels = false; }, '영역 · 목표를 고쳤어요');
    },
    cancel: () => { draft = null; draw(); },
    show: (id) => { show = id || null; draw(); if (show) root.querySelector('.gr-printbar')?.scrollIntoView({ behavior: 'smooth' }); },
    print: () => print(`${cur.report.title}${show === 'all' ? '' : show === 'slips' ? '_확인번호 쪽지' : show === 'signed' ? '_서명한 학생' : '_' + (cur.rows.find((r) => r.id === show)?.name ?? '')}`),
    toggle: () => act(() => gr.setOpen(me, cur.report.id, !cur.report.open), cur.report.open ? '학생에게 숨겼어요' : '학생에게 보이게 했어요'),
    unsign: (id) => { const r = cur.rows.find((x) => x.id === id); if (sure(`${r.name} 학생의 서명을 지울까요?\n학생이 다시 서명할 수 있게 됩니다.`)) act(() => gr.unsign(me, id), '서명을 지웠어요'); },
    remove: () => { if (sure(`'${cur.report.title}' 을(를) 지울까요?\n학생 ${cur.rows.length}명의 성적과 서명이 모두 지워지고 되돌릴 수 없습니다.`)) { const id = cur.report.id; act(async () => { await gr.remove(me, id); cur = null; show = null; }, '지웠어요'); } },
    saveDraft: () => {
      const { raw, goals: _g, grade: _y, ...rest } = draft;
      const p = { ...rest, title: $('gr_title').value.trim(), subtitle: $('gr_sub').value.trim(), footer: $('gr_foot').value.trim(), year: Number($('gr_year').value) || B.year };
      if (!p.title) return toast('성적확인서 이름을 적어 주세요');
      let keep = null;
      if (raw && draft.mode === 'kr') {   // 한국 교육과정 점수만
        const grade = $('gr_grade').value.trim();
        if (!/^[1-6]$/.test(grade)) return toast('학년을 숫자로 적어 주세요 (학번의 앞자리가 됩니다)');
        delete p.mode; delete p.tables; p.cols = KR_COLS; p.note = ''; p.rows = krRows(raw, grade);
      } else if (raw) {   // 엑셀: 지금 적은 학년 · IB 목표와 내 환산표로 학생별 성적표를 만든다
        delete p.mode; p.cols = SCORE_COLS; p.note = NOTE_IB;
        const grade = $('gr_grade').value.trim(), goals = [...root.querySelectorAll('.gr-goal')].map((x) => x.value.trim());
        if (!/^[1-6]$/.test(grade)) return toast('학년을 숫자로 적어 주세요 (학번의 앞자리가 됩니다)');
        const tables = raw.areas.map((a, i) => Object.fromEntries(IBS.map((n) => [n, Number(root.querySelector(`.gr-amin[data-a="${i}"][data-ib="${n}"]`).value)])));
        draft.goals = goals; draft.tables = tables;   // 잘못 적어 되돌아와도 적던 값이 남게
        for (const [i, a] of raw.areas.entries()) if (goals[i]) for (const n of IBS) {
          const v = tables[i][n];
          if (!(v >= 0) || (a.max && v > a.max)) return toast(`${a.name}: IB ${n}점의 점수를 0 ~ ${a.max}점 사이로 적어 주세요`);
          if (n < 8 && v > tables[i][n + 1]) return toast(`${a.name}: IB ${n}점의 점수가 IB ${n + 1}점보다 높아요. 왼쪽에서 오른쪽으로 갈수록 낮아지게 적어 주세요`);
        }
        p.rows = scoreRows(raw, tables, goals, grade);
        // 영역마다 적은 IB 목표와 환산 점수를 다음에도 쓰게 기억한다 (최근 것 12개까지)
        const last = (o, n) => Object.fromEntries(Object.entries(o).slice(-n));
        const areas = { ...conv.areas }; for (const [i, a] of raw.areas.entries()) { delete areas[a.name]; if (goals[i]) areas[a.name] = { max: a.max, min: tables[i] }; }
        keep = { goals: last({ ...conv.goals, ...Object.fromEntries(raw.areas.map((a, i) => [a.name, goals[i]])) }, 20), areas: last(areas, 12) };
      }
      act(async () => { const id = await gr.save(me, p); if (cur?.report?.guest) await gr.guestOn(me, id, true).catch(() => {}); if (keep) await gr.setConv(me, { max: conv.max, min: conv.min, ...keep }).catch(() => {}); draft = null; cur = { report: { id } }; show = null; }, `학생 ${p.rows.length}명의 성적을 올렸어요`);
    },
    saveConv: () => {
      const max = Number($('gr_cmax').value), min = Object.fromEntries([...root.querySelectorAll('.gr-cmin')].map((x) => [x.dataset.ib, Number(x.value)]));
      if (!(max > 0)) return toast('기준 만점을 적어 주세요');
      for (let n = 8; n >= 1; n--) { if (!(min[n] >= 0) || min[n] > max) return toast(`IB ${n}점의 점수를 0 ~ ${max} 사이로 적어 주세요`); if (n < 8 && min[n] > min[n + 1]) return toast(`IB ${n}점의 점수가 IB ${n + 1}점보다 높아요. 위에서 아래로 갈수록 낮아지게 적어 주세요`); }
      convOpen = true;
      act(() => gr.setConv(me, { max, min, goals: conv.goals, areas: conv.areas }), '환산표를 저장했어요');
    },
  };

  if (B.role === 'student') guard();
  root.onclick = (e) => { const el = e.target.closest('[data-gr]'); if (el) acts[el.dataset.gr](el.dataset.id); };
  root.onchange = async (e) => {
    if (e.target.id === 'gr_mode' && draft) {   // 성적 종류를 바꾸면 적던 제목 · 학년은 그대로 두고 화면만 다시 그린다
      const sub = $('gr_sub').value.trim();
      Object.assign(draft, { mode: e.target.value, title: $('gr_title').value, footer: $('gr_foot').value, year: Number($('gr_year').value) || draft.year, grade: $('gr_grade').value,
        subtitle: sub === SUB_IB || sub === SUB_KR || !sub ? (e.target.value === 'kr' ? SUB_KR : SUB_IB) : sub });
      localStorage.setItem('gr_mode', draft.mode); draw(); return;
    }
    const input = e.target.closest('[data-gr-file]'); if (!input?.files?.[0]) return;
    try {
      const file = input.files[0];
      let parsed;
      if (/\.docx$/i.test(file.name)) parsed = await parseDocx(new Uint8Array(await file.arrayBuffer()));
      else {   // 수행평가 엑셀: 학생별 성적표는 올리기 직전에 만든다 (학년 · IB 목표를 고칠 수 있게)
        const raw = parseScoreTable(await readTable(file), file.name);
        const mode = localStorage.getItem('gr_mode') === 'kr' ? 'kr' : 'ib';
        parsed = { raw, mode, title: raw.title, subtitle: mode === 'kr' ? SUB_KR : SUB_IB, footer: '', cols: SCORE_COLS, rows: raw.students, grade: raw.grade, goals: raw.areas.map((a) => conv.goals[a.name] ?? a.goal),
          tables: raw.areas.map((a) => { const old = conv.areas[a.name]; return old && Number(old.max) === a.max ? { ...scaleConv(conv, a.max), ...old.min } : scaleConv(conv, a.max); }),   // 지난번에 이 영역에 적은 환산 점수(만점이 같을 때) 또는 내 기본 환산표
          note: NOTE_IB };
      }
      // 다시 올릴 때는 지금 제목 · 학년도를 그대로 두고 학생별 성적만 바꾼다
      draft = input.dataset.grFile ? { ...parsed, id: cur.report.id, title: cur.report.title, subtitle: cur.report.subtitle, footer: cur.report.footer, year: cur.report.year } : { ...parsed, year: B.year };
      draw(); root.querySelector('.rs-form')?.scrollIntoView({ behavior: 'smooth' });
    } catch (err) { input.value = ''; toast(err); }
  };
  draw();
}
