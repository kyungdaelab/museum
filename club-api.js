// 창체동아리의 자료를 읽고 쓰는 곳. 화면(club.js)은 여기 함수만 부른다.
//   연습 모드: 이 브라우저에만 저장 (예시 동아리 · 예시 학생 포함)
//   실제 서버: db/0004_clubs.sql 의 cl_… 함수
import { DEMO, rpc } from './api.js';

const KEY = 'sr_club';
const pad = (n) => String(n).padStart(2, '0');
const day = (offset = 0) => { const d = new Date(); d.setDate(d.getDate() + offset); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
const fail = (m) => { throw new Error(m); };

function seed() {
  const club = (id, name, intro, teacher, n, kind = 'existing') => ({ id, name, intro, teacher, kind, status: 'open', min: 7, max: 20, creator: '', by: null,
    members: Array.from({ length: n }, (_, i) => ({ sid: id + '-' + i, name: '학생' + (i + 1), code: String(10101 + i * 111) })) });
  return {
    // 연습용: 만드는 기간과 신청 기간이 모두 오늘을 포함하게 잡아 둔다
    settings: { title: '2027학년도 창체동아리', createFrom: day(-2), createTo: day(3), applyFrom: day(-1), applyTo: day(5), min: 7, max: 20 },
    clubs: [
      club('c1', '밴드부', '합주와 학교 축제 공연', '김음악', 12),
      club('c2', '미술부', '벽화 · 전시 준비', '', 8),
      club('c3', '독서토론부', '한 달에 한 권 읽고 토론', '박국어', 4),
      club('c4', '축구부', '점심 리그 운영', '이체육', 20),
      club('c5', '보드게임 연구회', '전략 게임을 분석하고 직접 만들어 보기', '', 3, 'new'),
    ],
  };
}
const load = () => JSON.parse(localStorage.getItem(KEY) || 'null') ?? seed();
const save = (s) => localStorage.setItem(KEY, JSON.stringify(s));
const gradeOf = (code = '') => ({ grade: code.charAt(0) + '학년', cls: String(Number(code.slice(1, -2)) || 1) });
const inside = (from, to) => !!from && !!to && day() >= from && day() <= to;

// 연습 모드에서 지금 사람: 학생 / 창체관리자(관리자 또는 역할을 받은 선생님) / 그 밖의 선생님
function who(me) {
  if (me.kind === 'student') return { role: 'student', id: 'me', name: me.name, code: me.code };
  return { role: me.role === 'admin' || (me.roles ?? []).includes('club') ? 'manager' : 'teacher', id: 't-me', name: me.name };
}
const manager = (me) => { if (who(me).role !== 'manager') fail('창체관리자만 할 수 있습니다'); };
const find = (s, id) => s.clubs.find((c) => c.id === id) ?? fail('동아리를 찾을 수 없습니다');
const leave = (s) => s.clubs.forEach((c) => { c.members = c.members.filter((m) => m.sid !== 'me'); });

const demo = {
  async boot(me) {
    const w = who(me), s = load(), staff = w.role !== 'student';
    return {
      me: w, settings: s.settings,
      phase: { create: inside(s.settings.createFrom, s.settings.createTo), apply: inside(s.settings.applyFrom, s.settings.applyTo) },
      myClub: s.clubs.find((c) => c.members.some((m) => m.sid === 'me'))?.id ?? null,
      clubs: s.clubs.map((c) => ({ id: c.id, name: c.name, intro: c.intro, teacher: c.teacher, kind: c.kind, status: c.status, min: c.min, max: c.max, creator: c.creator,
        mine: c.by === w.id, count: c.members.length, members: staff ? c.members.map((m) => ({ name: m.name, code: m.code, ...gradeOf(m.code) })) : null })),
    };
  },
  async apply(me, id) {
    const w = who(me), s = load(); if (w.role !== 'student') fail('학생만 신청할 수 있습니다');
    if (!inside(s.settings.applyFrom, s.settings.applyTo)) fail('지금은 신청 기간이 아닙니다');
    const c = find(s, id); if (c.status === 'closed') fail('신청할 수 없는 동아리입니다');
    if (c.members.some((m) => m.sid === 'me')) return;
    if (c.members.length >= c.max) fail('정원이 다 찼습니다');
    leave(s); c.members.push({ sid: 'me', name: w.name, code: w.code }); save(s);
  },
  async cancel(me) {
    const s = load(); if (!inside(s.settings.applyFrom, s.settings.applyTo)) fail('지금은 신청 기간이 아니어서 취소할 수 없습니다');
    leave(s); save(s);
  },
  async create(me, p) {
    const w = who(me), s = load(), mgr = w.role === 'manager', name = (p.name ?? '').trim();
    if (!mgr && !inside(s.settings.createFrom, s.settings.createTo)) fail('지금은 동아리를 만드는 기간이 아닙니다');
    if (!name) fail('동아리 이름을 적어 주세요');
    if (s.clubs.some((c) => c.name.toLowerCase() === name.toLowerCase())) fail('같은 이름의 동아리가 이미 있습니다');
    if (w.role === 'student' && s.clubs.some((c) => c.by === 'me')) fail('동아리는 한 사람이 하나만 만들 수 있습니다');
    const c = { id: 'c' + Date.now() + Math.random().toString(36).slice(2, 6), name, intro: (p.intro ?? '').trim(), teacher: (p.teacher ?? '').trim(),
      kind: mgr && p.kind === 'existing' ? 'existing' : 'new', status: 'open', min: mgr && p.min ? Number(p.min) : s.settings.min, max: mgr && p.max ? Number(p.max) : s.settings.max,
      creator: w.name, by: w.id, members: [] };
    if (w.role === 'student') { leave(s); c.members.push({ sid: 'me', name: w.name, code: w.code }); }
    s.clubs.push(c); save(s);
  },
  async saveSettings(me, p) {
    manager(me); const s = load(), min = Math.max(Number(p.min) || s.settings.min, 1);
    s.settings = { ...s.settings, ...p, title: (p.title ?? '').trim() || s.settings.title, min, max: Math.max(Number(p.max) || s.settings.max, min) }; save(s);
  },
  async saveClub(me, p) {
    manager(me); const s = load(), c = find(s, p.id), name = (p.name ?? '').trim(), min = Number(p.min), max = Number(p.max);
    if (!name) fail('동아리 이름을 적어 주세요');
    if (!(min >= 1) || !(max >= min)) fail('최대 인원은 최소 인원보다 작을 수 없습니다');
    if (s.clubs.some((x) => x.id !== c.id && x.name.toLowerCase() === name.toLowerCase())) fail('같은 이름의 동아리가 이미 있습니다');
    Object.assign(c, { name, intro: (p.intro ?? '').trim(), teacher: (p.teacher ?? '').trim(), kind: p.kind === 'existing' ? 'existing' : 'new', min, max }); save(s);
  },
  async setStatus(me, id, status) { manager(me); const s = load(); find(s, id).status = status; save(s); },
  async remove(me, id) { manager(me); const s = load(); s.clubs = s.clubs.filter((c) => c.id !== id); save(s); },
  async settle(me) {
    manager(me); const s = load(), out = { confirmed: 0, closed: 0 };
    s.clubs.filter((c) => c.status === 'open').forEach((c) => { c.status = c.members.length >= c.min ? 'confirmed' : 'closed'; out[c.status]++; });
    save(s); return out;
  },
};

// 실제 서버: 누구인지는 서버가 로그인으로 판단하므로 me 는 쓰지 않는다
const real = {
  boot: () => rpc('cl_boot'),
  apply: (_, id) => rpc('cl_apply', { p_club: id }),
  cancel: () => rpc('cl_cancel'),
  create: (_, p) => rpc('cl_create', { p }),
  saveSettings: (_, p) => rpc('cl_save_settings', { p }),
  saveClub: (_, p) => rpc('cl_save_club', { p }),
  setStatus: (_, id, status) => rpc('cl_set_status', { p_club: id, p_status: status }),
  remove: (_, id) => rpc('cl_remove', { p_club: id }),
  settle: () => rpc('cl_settle'),
};

export const cl = DEMO ? demo : real;
