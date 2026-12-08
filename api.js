// 로그인 · 가입 · 승인을 맡는 곳.
// config.js 에 Supabase 값이 있으면 실제 서버(구글 로그인)를 쓰고, 없으면 연습 모드(이 브라우저에만 저장)로 동작한다.
// 두 방식 모두 같은 이름의 기능을 내놓는다:
//   whoami()                → { kind: 'none' | 'new' | 'pending' | 'rejected' | 'teacher' | 'student', name, role, email }
//   signIn(want)            → 구글 로그인 (want: 'teacher' | 'student')
//   wanted()                → 로그인할 때 고른 쪽
//   signOut()
//   applyTeacher(name, duty) · signupStudent(code, name)
//   pendingTeachers()       → [{ id, name, duty, email, at }]  (관리자만)
//   decideTeacher(id, ok)   → 승인(true) / 거절(false)       (관리자만)
//   allowedList() · allowedAdd([{ email, name, duty }]) · allowedRemove(email)
//                           → 미리 등록한 선생님 명단. 명단의 메일로 로그인하면 승인 없이 바로 선생님 (관리자만)
//   allowedGrant(email, 'admin' | 'club' | 'files' | 'cert', on) → 명단의 선생님에게 권한을 미리 준다. 아직 안 들어온 사람은 처음 로그인할 때 받는다
//   studentGroups() · studentGroupAdd(name, domain) · studentGroupRemove(name) → 학생 명단의 분류 (관리자만)
//   studentIds() · studentIdsAdd([email], grp) · studentIdsRemove(email) · studentIdsClear(grp)
//                           → 학생 명단(AIEP 아이디). 명단이 있으면 명단의 아이디만 학생으로 가입할 수 있다 (관리자만)
//   staffList() · setAdmin(id, on) → 들어와 있는 선생님 목록, 관리자 지정 · 해제 (관리자만)
import { SUPABASE_URL, SUPABASE_KEY, ALLOWED_DOMAIN } from './config.js';

// 주소 끝에 ?demo 를 붙여도 연습 모드로 열린다 (실제 자료를 건드리지 않고 화면을 둘러볼 때)
export const DEMO = !(SUPABASE_URL && SUPABASE_KEY) || new URLSearchParams(location.search).has('demo');
const WANT = 'sr_want';
export const wanted = () => localStorage.getItem(WANT) || 'teacher';

// ───────── 연습 모드 ─────────
const KEY = 'sr_demo';
const load = () => JSON.parse(localStorage.getItem(KEY) || 'null') ?? {
  me: null,
  waiting: [
    { id: 'w1', name: '김하늘', duty: '국어', email: 'sky@' + ALLOWED_DOMAIN, at: '오늘' },
    { id: 'w2', name: '박누리', duty: '보건', email: 'nuri@' + ALLOWED_DOMAIN, at: '어제' },
  ],
};
const save = (s) => localStorage.setItem(KEY, JSON.stringify(s));

// 학생 명단의 분류 (예: AIEP 아이디, 회현 아이디). domain = 그 분류의 메일 주소 뒷부분
const demoGroups = (s) => s.idGroups ?? [{ name: 'AIEP 아이디', domain: ALLOWED_DOMAIN }, { name: '회현 아이디', domain: 'hoehyun.ms.kr' }];

const demo = {
  async whoami() { return load().me ?? { kind: 'none' }; },
  async signIn(want) {
    localStorage.setItem(WANT, want);
    const s = load(), email = 'example@' + ALLOWED_DOMAIN;
    const listed = (s.allowed ?? []).find((a) => a.email === email);   // 명단에 미리 있으면 승인 없이 바로 선생님
    const ids = s.studentIds ?? [], isStudent = ids.includes(email);
    const info = (s.studentInfo ?? {})[email];   // 학생 명단에 학번 · 이름까지 있으면 적는 화면 없이 바로 학생
    s.me = listed ? { kind: 'teacher', role: listed.admin ? 'admin' : 'teacher', roles: ['club', 'files', 'cert', 'after'].filter((r) => listed[r]), email, name: listed.name || 'example' }
      : want === 'student' && info ? { kind: 'student', email, ...info }
      : { kind: 'new', email, isStudent, studentOk: isStudent || !ids.length };
    save(s);
  },
  async studentIds() { const s = load(), gs = demoGroups(s); return (s.studentIds ?? []).map((email) => ({ email, code: '', name: '', ...(s.studentInfo ?? {})[email], joined: false,
    grp: (s.studentGrp ?? {})[email] ?? gs.find((g) => g.domain && email.endsWith('@' + g.domain))?.name ?? '' })); },
  async studentGroups() { return demoGroups(load()); },
  async roomOrder() { return load().roomSet ?? {}; },
  async roomOrderSet(p) { const s = load(); s.roomSet = p; save(s); },
  async studentGroupAdd(name, domain) {
    const s = load(), gs = demoGroups(s); name = name.trim(); domain = domain.trim().toLowerCase().replace(/^@/, '');
    if (!name || name.length > 30) throw new Error('분류 이름을 1 ~ 30자로 적어 주세요');
    if (domain && !/^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(domain)) throw new Error('메일 주소 뒷부분이 맞지 않습니다: ' + domain);
    if (gs.some((g) => g.name === name)) throw new Error('같은 이름의 분류가 이미 있습니다');
    s.idGroups = [...gs, { name, domain }]; save(s);
  },
  async studentGroupRemove(name) {
    if ((await demo.studentIds()).some((i) => i.grp === name)) throw new Error('이 분류에 아이디가 남아 있습니다. 먼저 비운 뒤 지워 주세요');
    const s = load(); s.idGroups = demoGroups(s).filter((g) => g.name !== name); save(s);
  },
  // emails: "메일" 또는 { email, code, name }
  async studentIdsAdd(emails, grp) {
    const s = load(), have = new Set(s.studentIds ?? []), staff = new Set((s.allowed ?? []).map((a) => a.email));
    let added = 0, skipped = 0; s.studentInfo ??= {};
    for (const x of emails) {
      const e = typeof x === 'string' ? x : x.email;
      if (staff.has(e)) { skipped++; continue; }
      if (!have.has(e)) { have.add(e); added++; }
      if (x.code && x.name) s.studentInfo[e] = { code: x.code, name: x.name };
      if (grp) (s.studentGrp ??= {})[e] = grp;
    }
    s.studentIds = [...have].sort(); save(s);
    return { added, skipped };
  },
  async studentIdsRemove(email) { const s = load(); s.studentIds = (s.studentIds ?? []).filter((e) => e !== email); save(s); },
  async studentIdsClear(grp) { const all = grp == null ? [] : (await demo.studentIds()).filter((i) => i.grp !== grp).map((i) => i.email); const s = load(); s.studentIds = all; save(s); },
  async allowedList() { return (load().allowed ?? []).map((a) => ({ admin: false, club: false, files: false, cert: false, after: false, ...a })); },
  async allowedGrant(email, grant, on) { const s = load(); s.allowed.find((a) => a.email === email)[grant] = on; save(s); },
  async allowedAdd(rows) {
    const s = load(); s.allowed ??= [];
    for (const r of rows) { const old = s.allowed.find((a) => a.email === r.email); s.allowed = s.allowed.filter((a) => a.email !== r.email); s.allowed.push({ ...old, ...r, joined: false }); }
    s.waiting = s.waiting.filter((w) => !rows.some((r) => r.email === w.email));
    save(s);
  },
  async allowedRemove(email) { const s = load(); s.allowed = (s.allowed ?? []).filter((a) => a.email !== email); save(s); },
  async staffList() {
    const s = load();
    s.staff ??= [{ id: 't2', name: '김국어', duty: '국어', email: 'korean@' + ALLOWED_DOMAIN, role: 'teacher' }, { id: 't3', name: '박사회', duty: '사회', email: 'social@' + ALLOWED_DOMAIN, role: 'teacher' }];
    save(s);
    return [{ id: 'me', name: s.me.name, duty: s.me.duty ?? '', email: s.me.email ?? 'example@' + ALLOWED_DOMAIN, role: s.me.role, roles: s.me.roles ?? [] },
      ...s.staff.map((t) => ({ roles: [], ...t }))];
  },
  // 방 관리자 역할 주기 · 거두기 (지금은 'club' = 창체관리자)
  async setRole(id, role, on) {
    const s = load(), t = id === 'me' ? s.me : s.staff.find((x) => x.id === id);
    t.roles = (t.roles ?? []).filter((r) => r !== role).concat(on ? [role] : []);
    save(s);
  },
  async setAdmin(id, on) {
    const s = load(), role = on ? 'admin' : 'teacher';
    if (id === 'me') { if (!on && !s.staff.some((t) => t.role === 'admin')) throw new Error('관리자가 한 명은 남아 있어야 합니다. 먼저 다른 선생님을 관리자로 지정해 주세요'); s.me.role = role; }
    else s.staff.find((t) => t.id === id).role = role;
    save(s);
  },
  async signOut() { const s = load(); s.me = null; save(s); },
  async applyTeacher(name, duty) { const s = load(); s.me = { ...s.me, kind: 'pending', name, duty }; save(s); },
  async signupStudent(code, name) { const s = load(); s.me = { ...s.me, kind: 'student', name, code }; save(s); },
  async pendingTeachers() { return load().waiting; },
  async decideTeacher(id) { const s = load(); s.waiting = s.waiting.filter((w) => w.id !== id); save(s); },
  // 연습 모드에서만: 관리자가 승인해 준 것으로 치고 관리자 화면까지 둘러본다
  async demoApprove() { const s = load(); s.me = { ...s.me, kind: 'teacher', role: 'admin' }; save(s); },
};

// ───────── 실제 서버 (Supabase + 구글 로그인) ─────────
let clientPromise = null;
export const client = () => (clientPromise ??= import('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.45.4/+esm')
  .then(({ createClient }) => createClient(SUPABASE_URL, SUPABASE_KEY)));
export async function rpc(name, args) {
  const { data, error } = await (await client()).rpc(name, args);
  if (error) throw new Error(error.message || '서버와 연결하지 못했어요. 잠시 뒤 다시 해 보세요');
  return data;
}

const real = {
  async whoami() {
    const c = await client();
    const { data } = await c.auth.getSession();
    if (!data.session) return { kind: 'none' };
    try { return await rpc('sr_whoami'); }
    catch (e) {
      // 들어올 수 없는 계정(교육청 계정도 아니고 학생 명단에도 없음): 로그아웃시키고 까닭을 로그인 화면에 보여 준다
      if (!/계정/.test(e.message)) throw e;
      await c.auth.signOut();
      return { kind: 'none', note: e.message };
    }
  },
  async signIn(want) {
    localStorage.setItem(WANT, want);
    const c = await client();
    // hd: 선생님 쪽은 구글 로그인 창에 교육청 계정만 보이게 한다. 학생은 학교에서 만들어 준 구글 아이디로도 들어오므로 가리지 않는다
    //     (어느 쪽이든 실제 검사는 서버가 한다: 교육청 계정이거나 학생 명단에 있는 계정만 통과)
    const { error } = await c.auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo: location.origin + location.pathname, queryParams: want === 'student' ? { prompt: 'select_account' } : { hd: ALLOWED_DOMAIN, prompt: 'select_account' } },
    });
    if (error) throw new Error('구글 로그인 화면을 열지 못했어요. 잠시 뒤 다시 해 보세요');
  },
  async signOut() { await (await client()).auth.signOut(); },
  applyTeacher: (name, duty) => rpc('sr_teacher_apply', { p_name: name, p_duty: duty }),
  signupStudent: (code, name) => rpc('sr_student_signup', { p_code: code, p_name: name }),
  pendingTeachers: () => rpc('sr_pending_teachers'),
  decideTeacher: (id, ok) => rpc('sr_decide_teacher', { p_user: id, p_ok: ok }),
  allowedList: () => rpc('sr_allowed_list'),
  allowedAdd: (rows) => rpc('sr_allowed_add', { p_rows: rows }),
  allowedRemove: (email) => rpc('sr_allowed_remove', { p_email: email }),
  allowedGrant: (email, grant, on) => rpc('sr_allowed_grant', { p_email: email, p_grant: grant, p_on: on }),
  staffList: () => rpc('sr_staff_list'),
  setAdmin: (id, on) => rpc('sr_set_admin', { p_user: id, p_on: on }),
  setRole: (id, role, on) => rpc('sr_set_role', { p_user: id, p_role: role, p_on: on }),
  studentIds: () => rpc('sr_student_ids_list'),
  // 분류(grp)는 db/0022_id_groups.sql 을 실행한 뒤에 쓴다. 그 전에는 studentGroups 가 실패하고, 화면은 분류 없이 예전처럼 동작한다
  studentGroups: () => rpc('sr_id_groups_list'),
  // 첫 화면의 방 순서 (db/0028_room_order.sql). 실행 전에는 실패하고, 화면은 기본 순서로 보여 준다
  roomOrder: () => rpc('sr_room_order'),
  roomOrderSet: (p) => rpc('sr_room_order_set', { p }),
  studentGroupAdd: (name, domain) => rpc('sr_id_group_add', { p_name: name, p_domain: domain }),
  studentGroupRemove: (name) => rpc('sr_id_group_remove', { p_name: name }),
  studentIdsAdd: (emails, grp) => (grp ? rpc('sr_ids_add', { p_emails: emails, p_grp: grp }) : rpc('sr_student_ids_add', { p_emails: emails })),
  studentIdsRemove: (email) => rpc('sr_student_ids_remove', { p_email: email }),
  studentIdsClear: (grp) => (grp == null ? rpc('sr_student_ids_clear') : rpc('sr_ids_clear', { p_grp: grp })),
};

export const api = DEMO ? demo : real;
