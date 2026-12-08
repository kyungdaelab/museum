// 자율동아리(방과후)의 자료를 읽고 쓰는 곳. 화면(after.js, attend.js)은 여기 함수만 부른다.
//   연습 모드: 이 브라우저에만 저장 (꾸며 낸 예시 프로그램)
//   실제 서버: db/0014_afterschool.sql 의 as_… 함수. 강사용(open · save)은 로그인 없이 출석 링크의 토큰으로 부른다
import { DEMO, rpc } from './api.js';

const KEY = 'sr_after';
const fail = (m) => { throw new Error(m); };
const uid = () => 'a' + Math.random().toString(36).slice(2, 9);
const newToken = () => [...crypto.getRandomValues(new Uint8Array(32))].map((b) => (b % 16).toString(16)).join('') + 'demo';
export const schoolYear = (d = new Date()) => (d.getMonth() < 2 ? d.getFullYear() - 1 : d.getFullYear());

function seed() {
  const year = schoolYear(), p1 = { id: uid(), year, name: '축구 (예시)', place: '운동장', teacher: '홍길동', time: '16:30 ~ 18:00', hours: 2, token: newToken(), code: '1234', sort: 0 };
  const p2 = { id: uid(), year, name: '밴드 (예시)', place: '밴드실', teacher: '김하늘', time: '16:30 ~ 18:00', hours: 1, token: newToken(), code: '5678', sort: 1 };
  const st = (program, code, name) => ({ id: uid(), program, code, name });
  const students = [st(p1.id, '1219', '가나다'), st(p1.id, '1312', '라마바'), st(p1.id, '2109', '사아자'), st(p1.id, '3215', '차카타'), st(p2.id, '1110', '파하가'), st(p2.id, '2116', '나다라')];
  return { programs: [p1, p2], students, sessions: [] };   // sessions: { program, day, topic, marks: { 학생 id: mask } }
}
const load = () => JSON.parse(localStorage.getItem(KEY) || 'null') ?? seed();
const save = (s) => localStorage.setItem(KEY, JSON.stringify(s));
const manager = (me) => { if (!(me.role === 'admin' || (me.roles ?? []).includes('after'))) fail('방과후관리자만 쓸 수 있습니다. 관리자에게 "방과후관리자" 권한을 받아 주세요'); };
const pack = (s, p) => ({
  program: { id: p.id, year: p.year, name: p.name, place: p.place, teacher: p.teacher, time: p.time, hours: p.hours },
  students: s.students.filter((x) => x.program === p.id).sort((a, b) => a.code.localeCompare(b.code)).map(({ id, code, name }) => ({ id, code, name })),
  sessions: s.sessions.filter((x) => x.program === p.id).sort((a, b) => a.day.localeCompare(b.day)).map(({ day, topic, marks, hours }) => ({ day, topic, marks, hours: hours ?? p.hours })),
});
const byToken = (s, token) => s.programs.find((p) => p.token === token) ?? fail('출석 링크가 맞지 않습니다. 담당 선생님께 새 링크를 받아 주세요');

const demo = {
  async open(token) { const s = load(); save(s); return pack(s, byToken(s, token)); },
  async save(token, day, topic, marks, hours) {
    const s = load(), p = byToken(s, token);
    s.sessions = s.sessions.filter((x) => !(x.program === p.id && x.day === day));
    s.sessions.push({ program: p.id, day, topic: topic.trim(), marks, hours: hours ?? p.hours }); save(s);
  },
async publicList() { const s = load(); save(s); return s.programs.filter((p) => p.year === schoolYear()).sort((a, b) => a.sort - b.sort).map(({ id, name }) => ({ id, name })); },
  async enter(id, code) {
    const p = load().programs.find((x) => x.id === id);
    return p && (p.code ?? '0000') === code ? { ok: true, token: p.token } : { ok: false, msg: '확인 번호가 맞지 않습니다. 담당 선생님께 받은 번호 4자리를 넣어 주세요' };
  },
  async boot(me, year) {
    manager(me); const s = load(); save(s);
    return { year, programs: s.programs.filter((p) => p.year === year).sort((a, b) => a.sort - b.sort).map((p) => ({ ...p,
      students: s.students.filter((x) => x.program === p.id).length, sessions: s.sessions.filter((x) => x.program === p.id).length })) };
  },
  async detail(me, id) { manager(me); const s = load(); return pack(s, s.programs.find((p) => p.id === id) ?? fail('프로그램을 찾을 수 없습니다')); },
  async saveProgram(me, p) {
    manager(me); if (!p.name?.trim()) fail('프로그램 이름을 적어 주세요');
    const s = load(), row = { name: p.name.trim(), place: p.place ?? '', teacher: p.teacher ?? '', time: p.time ?? '', hours: p.hours ?? 2, sort: p.sort ?? 0 };
    if (p.code && !/^\d{4}$/.test(p.code)) fail('확인 번호는 숫자 4자리로 적어 주세요');
    const code = p.code || String(Math.floor(Math.random() * 10000)).padStart(4, '0');
    if (p.id) Object.assign(s.programs.find((x) => x.id === p.id), row, p.code ? { code } : {}); else s.programs.push({ id: uid(), year: p.year, token: newToken(), code, ...row });
    save(s);
  },
  async deleteProgram(me, id) {
    manager(me); const s = load();
    s.programs = s.programs.filter((p) => p.id !== id); s.students = s.students.filter((x) => x.program !== id); s.sessions = s.sessions.filter((x) => x.program !== id); save(s);
  },
  async setStudents(me, id, rows) {
    manager(me); const s = load(), old = s.students.filter((x) => x.program === id), codes = new Set(rows.map((r) => r.code));
    let added = 0; const removed = old.filter((x) => !codes.has(x.code)).length;
    s.students = s.students.filter((x) => x.program !== id || codes.has(x.code));
    for (const r of rows) { const o = s.students.find((x) => x.program === id && x.code === r.code); if (o) o.name = r.name; else { s.students.push({ id: uid(), program: id, ...r }); added++; } }
    save(s); return { added, removed };
  },
  async resetToken(me, id) { manager(me); const s = load(); s.programs.find((p) => p.id === id).token = newToken(); save(s); },
  async deleteSession(me, id, day) { manager(me); const s = load(); s.sessions = s.sessions.filter((x) => !(x.program === id && x.day === day)); save(s); },
};

const real = {
  open: (token) => rpc('as_open', { p_token: token }),
  save: (token, day, topic, marks, hours) => rpc('as_save', { p_token: token, p_day: day, p_topic: topic, p_marks: marks, p_hours: hours }),
  publicList: () => rpc('as_public_list'),
  enter: (id, code) => rpc('as_enter', { p_program: id, p_code: code }),
  boot: (_, year) => rpc('as_boot', { p_year: year }),
  detail: (_, id) => rpc('as_detail', { p_program: id }),
  saveProgram: (_, p) => rpc('as_save_program', { p }),
  deleteProgram: (_, id) => rpc('as_delete_program', { p_id: id }),
  setStudents: (_, id, rows) => rpc('as_set_students', { p_program: id, p_rows: rows }),
  resetToken: (_, id) => rpc('as_reset_token', { p_id: id }),
  deleteSession: (_, id, day) => rpc('as_delete_session', { p_program: id, p_day: day }),
};

export const aft = DEMO ? demo : real;
