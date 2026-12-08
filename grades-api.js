// 성적 확인의 자료를 읽고 쓰는 곳. 화면(grades.js)은 여기 함수만 부른다.
//   연습 모드: 이 브라우저에만 저장 (꾸며 낸 예시 성적)
//   실제 서버: db/0018_grades.sql 의 gr_… 함수
import { DEMO, rpc } from './api.js';

const KEY = 'sr_grades';
const fail = (m) => { throw new Error(m); };
const uid = () => 'g' + Math.random().toString(36).slice(2, 9);
const schoolYear = () => { const d = new Date(); return d.getMonth() < 2 ? d.getFullYear() - 1 : d.getFullYear(); };
const now = () => { const d = new Date(), p = (n) => String(n).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`; };
const same = (a, b) => JSON.stringify([a.name, a.team, a.items, a.boxes]) === JSON.stringify([b.name, b.team, b.items, b.boxes]);
const flat = (s) => String(s ?? '').replace(/\s/g, '');

// ───────── 연습 모드 (이름과 점수는 모두 꾸며 낸 것)
const COLS = ['한국 영역', 'IB 목표', 'IB 점수', '한국식 점수', '스트랜드 기준', '비고'];
function seedRow(code, name, team, a, b, c, d) {
  const kr = (n) => 10 + n * 2 - (n > 6 ? n - 6 : 0), ib = a + b + c + d, total = kr(a) + kr(b) + kr(c) + kr(d) + 18;
  return { id: uid(), code, name, team, sign: null, signedAt: null, signedEmail: null,
    items: [['체험', 'A 조사하기', a + '점', kr(a) + '점', '공간을 조사하고 그 이유를 설명했습니다.', 'IB 환산'],
      ['표현1', 'B 개발하기', b + '점', kr(b) + '점', '아이디어를 발전시키고 역할을 수행했습니다.', 'IB 환산'],
      ['표현2', 'C 창작 및 공연하기', c + '점', kr(c) + '점', '작품과 공간의 관계가 드러납니다.', 'IB 환산'],
      ['감상', 'D 평가하기', d + '점', kr(d) + '점', '활동 경험을 돌아보고 성찰했습니다.', 'IB 환산'],
      ['표현3', '프로세스 저널', '-', '18점', '프로세스 저널 작성 및 과정 기록 점수입니다.', '한국식 점수'],
      ['합계', '총점', `${ib}점 / 32점`, `${total}점 / 100점`, 'IB A·B·C·D 및 학교 영역별 점수 합계', '합계']],
    boxes: [{ title: '평가 이유', body: `A ${a}점, B ${b}점, C ${c}점, D ${d}점으로 판단했습니다. IB 총점은 ${ib}점, 학교 점수 합계는 ${total}점입니다. (연습용 예시)` },
      { title: '개별 피드백', body: '조사한 내용을 작품 방향과 연결하면 더 좋아집니다. (연습용 예시)' }] };
}
const seed = () => ({ reports: [{ id: uid(), owner: 'me', by: '', year: schoolYear(), open: true, title: '2학년 미술 수행평가 성적 확인서 (예시)', subtitle: 'IB 성적 및 한국 교육과정 환산 점수 안내',
  note: '※ 위 점수는 IB 목표 A·B·C·D를 한국 교육과정 영역 점수로 환산한 결과입니다.', footer: '회현중학교 2학년 미술', cols: COLS,
  rows: [seedRow('2201', '김하늘', '1모둠', 5, 6, 4, 3), seedRow('2202', '박누리', '1모둠', 7, 5, 6, 6), seedRow('2203', '이바다', '2모둠', 3, 4, 5, 2)] }] });
const load = () => JSON.parse(localStorage.getItem(KEY) || 'null') ?? seed();
const save = (s) => localStorage.setItem(KEY, JSON.stringify(s));
const head = ({ rows, owner, by, ...r }) => r;
const teacher = (me) => { if (me.kind !== 'teacher') fail('선생님만 할 수 있습니다'); };
const mineOf = (s, me) => s.reports.filter((p) => p.open).flatMap((p) => p.rows.filter((r) => r.code === me.code && flat(r.name) === flat(me.name)).map((r) => [p, r]));

const demo = {
  async boot(me) {
    const s = load();
    if (me.kind === 'teacher') { save(s); return { role: 'teacher', year: schoolYear(), reports: s.reports.map((p) => ({ ...head(p), by: p.by ?? '', rows: p.rows.length, signed: p.rows.filter((r) => r.sign).length })) }; }
    if (me.kind !== 'student') fail('선생님이나 학생만 볼 수 있습니다');
    // 연습 모드에서만: 내 학번 · 이름으로 된 성적이 없으면 예시 한 장을 내 것으로 만들어 준다
    if (!mineOf(s, me).length && /^\d{4,6}$/.test(me.code ?? '') && s.reports[0]) s.reports[0].rows.push({ ...seedRow(me.code, me.name, '1모둠', 5, 6, 4, 3) });
    save(s);
    // 학생에게는 학번 · 이름 · 모둠을 주지 않고, 글 속의 이름도 가린다
    return { role: 'student', mine: mineOf(s, me).map(([p, r]) => ({ id: r.id, items: r.items, sign: r.sign, signedAt: r.signedAt, boxes: r.boxes.map((b) => ({ ...b, body: b.body.split(r.name).join('○○○') })), report: head(p) })) };
  },
  async open(me, id) {
    teacher(me); const s = load(), p = s.reports.find((x) => x.id === id) ?? fail('성적확인서를 찾을 수 없습니다'), ev = (s.events ?? []).filter((e) => p.rows.some((r) => r.id === e.row));
    const count = (row, kind) => ev.filter((e) => e.row === row && e.kind === kind).length;
    return { report: head(p), rows: [...p.rows].sort((a, b) => a.code.localeCompare(b.code)).map((r) => ({ ...r, locked: (r.fail ?? 0) >= 5, log: { open: count(r.id, 'open'), key: count(r.id, 'key'), leave: count(r.id, 'leave'), pdf: count(r.id, 'pdf') } })),
      events: ev.slice(-300).reverse().map((e) => { const r = p.rows.find((x) => x.id === e.row); return { code: r.code, name: r.name, kind: e.kind, at: e.at }; }) };
  },
  async log(me, rowId, kind) { const s = load(); if (!mineOf(s, me).some(([, r]) => r.id === rowId)) return; (s.events ??= []).push({ row: rowId, kind, at: now().slice(5) + ':' + String(new Date().getSeconds()).padStart(2, '0') }); save(s); },
  async conv(me) { teacher(me); return load().conv ?? {}; },
  async setConv(me, c) { teacher(me); const s = load(); s.conv = c; save(s); },
  async setLabels(me, id, labels) { teacher(me); const s = load(), p = s.reports.find((x) => x.id === id); for (const r of p.rows) r.items.forEach((it, i) => { if (labels[i]) { it[0] = labels[i][0]; it[1] = labels[i][1]; } }); save(s); },
  async save(me, p) {
    teacher(me); const s = load(); if (!p.title?.trim()) fail('성적확인서 이름을 적어 주세요');
    let r = s.reports.find((x) => x.id === p.id);
    const meta = { year: p.year ?? schoolYear(), title: p.title.trim(), subtitle: p.subtitle ?? '', note: p.note ?? '', footer: p.footer ?? '', cols: p.cols ?? r?.cols ?? [] };
    if (r) Object.assign(r, meta); else s.reports.unshift(r = { id: uid(), owner: 'me', by: me.name, open: true, rows: [], ...meta });
    if (p.rows) r.rows = p.rows.map((x) => { const old = r.rows.find((o) => o.code === x.code), row = { name: x.name, team: x.team ?? '', items: x.items ?? [], boxes: x.boxes ?? [] };
      return old && same(old, row) ? old : { id: old?.id ?? uid(), code: x.code, ...row, sign: null, signedAt: null, signedEmail: null }; });
    save(s); return r.id;
  },
  async setOpen(me, id, on) { teacher(me); const s = load(); s.reports.find((x) => x.id === id).open = on; save(s); },
  async remove(me, id) { teacher(me); const s = load(); s.reports = s.reports.filter((x) => x.id !== id); save(s); },
  async sign(me, rowId, png) {
    const s = load(), hit = mineOf(s, me).find(([, r]) => r.id === rowId) ?? fail('내 성적확인서가 아닙니다. 학번과 이름을 담당 선생님께 확인해 주세요');
    if (hit[1].sign) fail('이미 서명했습니다. 고치려면 담당 선생님께 말씀드려 주세요');
    Object.assign(hit[1], { sign: png, signedAt: now(), signedEmail: me.email ?? '' }); save(s);
  },
  async unsign(me, rowId) { teacher(me); const s = load(); for (const p of s.reports) for (const r of p.rows) if (r.id === rowId) Object.assign(r, { sign: null, signedAt: null, signedEmail: null }); save(s); },
  // 확인번호로 받기 (로그인 없이) · 교실에서 선생님 기기로 서명받기
  async guestOn(me, id, on) { teacher(me); const s = load(), p = s.reports.find((x) => x.id === id); p.guest = !!on; if (on) for (const r of p.rows) if (!r.pass) { r.pass = newPass(); r.fail = 0; } save(s); },
  async passReset(me, rowId) { teacher(me); const s = load(); for (const p of s.reports) for (const r of p.rows) if (r.id === rowId) { r.pass = newPass(); r.fail = 0; } save(s); },
  async signFor(me, rowId, png) { teacher(me); const s = load(), r = s.reports.flatMap((p) => p.rows).find((x) => x.id === rowId) ?? fail('학생을 찾을 수 없습니다'); if (r.sign) fail('이미 서명했습니다'); Object.assign(r, { sign: png, signedAt: now(), signedEmail: '교실 서명' }); save(s); },
  async guestOpen(id, code, pass) { const s = load(), g = guestRow(s, id, code, pass); save(s); if (g.error) fail(g.error); (s.events ??= []).push({ row: g.r.id, kind: 'open', at: now().slice(5) + ':00' }); save(s);
    return { report: head(g.p), row: { id: g.r.id, items: g.r.items, sign: null, signedAt: null, boxes: g.r.boxes.map((b) => ({ ...b, body: b.body.split(g.r.name).join('○○○') })) } }; },
  async guestSign(id, code, pass, png) { const s = load(), g = guestRow(s, id, code, pass); if (g.error) { save(s); fail(g.error); } Object.assign(g.r, { sign: png, signedAt: now(), signedEmail: '확인번호' }); save(s); },
  async guestLog(id, code, pass, kind) { const s = load(), g = guestRow(s, id, code, pass); if (!g.error) { (s.events ??= []).push({ row: g.r.id, kind, at: now().slice(5) + ':00' }); save(s); } },
};
const newPass = () => String(Math.floor(Math.random() * 1000000)).padStart(6, '0');
function guestRow(s, id, code, pass) {
  const p = s.reports.find((x) => x.id === id && x.open && x.guest); if (!p) return { error: '지금은 확인번호로 열 수 없는 성적확인서입니다. 담당 선생님께 여쭤 보세요' };
  const r = p.rows.find((x) => x.code === String(code).trim()); if (!r) return { error: '학번이나 확인번호가 맞지 않습니다' };
  if ((r.fail ?? 0) >= 5) return { error: '확인번호를 여러 번 틀려 잠겼습니다. 담당 선생님께 새 번호를 받아 주세요' };
  if (!r.pass || r.pass !== String(pass).trim()) { r.fail = (r.fail ?? 0) + 1; return { error: '학번이나 확인번호가 맞지 않습니다' }; }
  if (r.sign) return { error: '이미 서명을 마친 성적확인서입니다. 확인번호는 한 번만 쓸 수 있습니다' };
  return { p, r };
}
// 서버는 틀렸을 때 { error } 를 돌려준다 (틀린 횟수를 적어 두어야 해서 오류로 끊지 않는다)
const guestRpc = async (fn, args) => { const d = await rpc(fn, args); if (d?.error) fail(d.error); return d; };

const real = {
  boot: () => rpc('gr_boot'),
  open: (_, id) => rpc('gr_open', { p_id: id }),
  save: (_, p) => rpc('gr_save', { p }),
  setOpen: (_, id, on) => rpc('gr_set_open', { p_id: id, p_on: on }),
  remove: (_, id) => rpc('gr_delete', { p_id: id }),
  sign: (_, rowId, png) => rpc('gr_sign', { p_row: rowId, p_png: png }),
  unsign: (_, rowId) => rpc('gr_unsign', { p_row: rowId }),
  log: (_, rowId, kind) => rpc('gr_log', { p_row: rowId, p_kind: kind }),
  setLabels: (_, id, labels) => rpc('gr_set_labels', { p_id: id, p_labels: labels }),
  conv: () => rpc('gr_conv_get'),
  setConv: (_, c) => rpc('gr_conv_set', { p: c }),
  guestOn: (_, id, on) => rpc('gr_guest_on', { p_id: id, p_on: on }),
  passReset: (_, rowId) => rpc('gr_pass_reset', { p_row: rowId }),
  signFor: (_, rowId, png) => rpc('gr_sign_for', { p_row: rowId, p_png: png }),
  guestOpen: (id, code, pass) => guestRpc('gr_guest_open', { p_report: id, p_code: code, p_pass: pass }),
  guestSign: (id, code, pass, png) => guestRpc('gr_guest_sign', { p_report: id, p_code: code, p_pass: pass, p_png: png }),
  guestLog: (id, code, pass, kind) => rpc('gr_guest_log', { p_report: id, p_code: code, p_pass: pass, p_kind: kind }),
};

export const gr = DEMO ? demo : real;
