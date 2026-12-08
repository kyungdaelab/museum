// 가정통신문 · 동의서의 자료를 읽고 쓰는 곳. 화면(letters.js)은 여기 함수만 부른다.
//   연습 모드: 이 브라우저에만 저장 (쪽 그림을 작게 줄여 넣는다)
//   실제 서버: db/0026_letters.sql 의 lt_… 함수와 비공개 보관함 'letters'
import { DEMO, rpc, client } from './api.js';

const KEY = 'sr_letters';
const fail = (m) => { throw new Error(m); };
const uid = () => 'l' + Math.random().toString(36).slice(2, 9);
const now = () => { const d = new Date(), p = (n) => String(n).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`; };
export const MAX_PAGES = DEMO ? 3 : 12;
// 쪽 그림의 크기: 실제 서버는 가로 1240점(A4 150dpi), 연습 모드는 브라우저 저장 칸이 작아 절반
export const PAGE_W = DEMO ? 620 : 1240, PAGE_Q = DEMO ? 0.5 : 0.82;
const check = (p) => { if (!p.title?.trim()) fail('제목을 적어 주세요'); if (!['student', 'teacher'].includes(p.target)) fail('받는 사람을 골라 주세요'); };

// ───────── 연습 모드
const load = () => JSON.parse(localStorage.getItem(KEY) || 'null') ?? { docs: [], subs: [], pages: {} };
const save = (s) => { try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { fail('연습 모드에서는 저장할 자리가 모자라요. 쪽 수가 적은 문서로 해 보세요'); } };
const who = (me) => me.email ?? me.name;
const teacher = (me) => { if (me.kind !== 'teacher') fail('선생님만 할 수 있습니다'); };
const can = (me, d) => me.kind === 'teacher' && (me.role === 'admin' || d.owner === who(me));
const forMe = (me, d) => d.open && (d.target === 'teacher' ? me.kind === 'teacher' : me.kind === 'student' && (!d.grades.length || d.grades.includes(Number(String(me.code ?? '')[0]))));
const pub = ({ owner, ...d }) => d;
const blobToData = (b) => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = no; r.readAsDataURL(b); });

const demo = {
  async boot(me) {
    if (me.kind !== 'teacher' && me.kind !== 'student') fail('선생님이나 학생만 볼 수 있습니다');
    const s = load(), mine = (d) => s.subs.find((x) => x.doc === d.id && x.user === who(me));
    return { role: me.kind, todo: s.docs.filter((d) => forMe(me, d)).map((d) => ({ ...pub(d), done: !!mine(d), doneAt: mine(d)?.at ?? null })),
      docs: me.kind === 'teacher' ? s.docs.filter((d) => can(me, d)).map((d) => ({ ...pub(d), subs: s.subs.filter((x) => x.doc === d.id).length })) : [] };
  },
  // blobs: 쪽 그림(JPG)들. 새로 올릴 때만 준다
  async save(me, p, blobs) {
    teacher(me); check(p); const s = load();
    const meta = { title: p.title.trim(), body: p.body ?? '', target: p.target, grades: [...new Set(p.grades ?? [])].sort(), due: p.due || null };
    if (p.id) { const d = s.docs.find((x) => x.id === p.id); if (!can(me, d)) fail('올린 선생님만 고칠 수 있습니다'); Object.assign(d, meta); save(s); return p.id; }
    if (!blobs?.length) fail('문서 파일을 골라 주세요');
    const id = uid(), paths = [];
    for (const b of blobs) { const path = uid(); s.pages[path] = await blobToData(b); paths.push(path); }
    s.docs.unshift({ id, owner: who(me), by: me.name, at: now().slice(0, 10), open: true, paths, ...meta }); save(s); return id;
  },
  async setOpen(me, id, on) { const s = load(), d = s.docs.find((x) => x.id === id); if (!can(me, d)) fail('올린 선생님만 할 수 있습니다'); d.open = on; save(s); },
  async remove(me, id) { const s = load(), d = s.docs.find((x) => x.id === id); if (!can(me, d)) fail('올린 선생님만 지울 수 있습니다'); for (const p of d.paths) delete s.pages[p]; s.docs = s.docs.filter((x) => x.id !== id); s.subs = s.subs.filter((x) => x.doc !== id); save(s); },
  async open(me, id) {
    const s = load(), d = s.docs.find((x) => x.id === id); if (!d || !can(me, d)) fail('이 문서를 올린 선생님만 열 수 있습니다');
    return { doc: pub(d), subs: s.subs.filter((x) => x.doc === id).map(({ id: sid, code, name, at, guardian, guest }) => ({ id: sid, code, name, at, guardian: guardian ?? '', guest: !!guest })).sort((a, b) => (a.code + a.name).localeCompare(b.code + b.name)), missing: [] };
  },
  async sub(me, docId, subId) {
    const s = load(), x = subId ? s.subs.find((y) => y.id === subId && y.doc === docId) : s.subs.find((y) => y.doc === docId && y.user === who(me));
    if (subId && !can(me, s.docs.find((d) => d.id === docId))) fail('이 문서를 올린 선생님만 볼 수 있습니다');
    return x ? { id: x.id, code: x.code, name: x.name, marks: x.marks, at: x.at } : null;
  },
  async submit(me, docId, marks) {
    const s = load(), d = s.docs.find((x) => x.id === docId); if (!d || !forMe(me, d)) fail('내가 받은 문서가 아닙니다');
    if (s.subs.some((x) => x.doc === docId && x.user === who(me))) fail('이미 냈습니다. 고치려면 담당 선생님께 말씀드려 주세요');
    if (!marks.length) fail('서명이나 표시를 한 뒤에 내 주세요');
    s.subs.push({ id: uid(), doc: docId, user: who(me), code: me.kind === 'student' ? me.code ?? '' : '', name: me.name, marks, at: now() }); save(s);
  },
  async unsubmit(me, subId) { teacher(me); const s = load(); s.subs = s.subs.filter((x) => x.id !== subId); save(s); },
  async pageUrl(path) { return load().pages[path] ?? fail('쪽 그림을 찾을 수 없습니다'); },
  // 보호자가 로그인 없이 내기 (주소에 든 열쇠로 연다)
  async guestOn(me, id, on) { const s = load(), d = s.docs.find((x) => x.id === id); if (!can(me, d)) fail('올린 선생님만 할 수 있습니다'); if (d.target !== 'student') fail('학생 · 보호자에게 보내는 문서만 로그인 없이 받을 수 있습니다'); d.guestKey = on ? d.guestKey ?? uid() + uid() + uid() + uid() + uid() : null; save(s); },
  async guestOpen(key) { const d = load().docs.find((x) => x.guestKey && x.guestKey === key && x.open) ?? fail('지금은 받지 않는 문서입니다. 담당 선생님께 여쭤 보세요'); const { guestKey, ...doc } = pub(d); return { doc }; },
  async guestSubmit(key, code, name, guardian, marks) {
    const s = load(), d = s.docs.find((x) => x.guestKey && x.guestKey === key && x.open) ?? fail('지금은 받지 않는 문서입니다. 담당 선생님께 여쭤 보세요');
    if (d.grades.length && !d.grades.includes(Number(code[0]))) fail('이 문서를 받는 학년의 학번이 아닙니다. 학번을 확인해 주세요');
    if (s.subs.some((x) => x.doc === d.id && x.code === code)) fail('이 학번으로 이미 냈습니다. 고치려면 담당 선생님께 말씀해 주세요');
    s.subs.push({ id: uid(), doc: d.id, user: null, code, name, guardian, guest: true, marks, at: now() }); save(s);
  },
};

const store = async () => (await client()).storage.from('letters');
const real = {
  boot: () => rpc('lt_boot'),
  async save(_, p, blobs) {
    check(p);
    if (p.id) return rpc('lt_save', { p });
    if (!blobs?.length) fail('문서 파일을 골라 주세요');
    const s = await store(), paths = [];
    try {
      for (const b of blobs) { const path = `${crypto.randomUUID()}.jpg`; const { error } = await s.upload(path, b, { contentType: 'image/jpeg' }); if (error) fail('문서를 올리지 못했어요. 잠시 뒤 다시 해 보세요 (' + error.message + ')'); paths.push(path); }
      return await rpc('lt_save', { p: { ...p, paths } });
    } catch (e) { if (paths.length) await s.remove(paths).catch(() => {}); throw e; }
  },
  setOpen: (_, id, on) => rpc('lt_set_open', { p_id: id, p_on: on }),
  async remove(_, id) { const paths = await rpc('lt_delete', { p_id: id }); if (paths?.length) await (await store()).remove(paths).catch(() => {}); },
  open: (_, id) => rpc('lt_open', { p_id: id }),
  sub: (_, docId, subId) => rpc('lt_sub', { p_doc: docId, p_sub: subId ?? null }),
  submit: (_, docId, marks) => rpc('lt_submit', { p_doc: docId, p_marks: marks }),
  unsubmit: (_, subId) => rpc('lt_unsubmit', { p_sub: subId }),
  async pageUrl(path) {
    const { data, error } = await (await store()).download(path);
    if (error) fail('문서를 불러오지 못했어요. 잠시 뒤 다시 해 보세요 (' + error.message + ')');
    return URL.createObjectURL(data);
  },
  guestOn: (_, id, on) => rpc('lt_guest_on', { p_id: id, p_on: on }),
  guestOpen: (key) => guestRpc('lt_guest_open', { p_key: key }),
  guestSubmit: (key, code, name, guardian, marks) => guestRpc('lt_guest_submit', { p_key: key, p_code: code, p_name: name, p_guardian: guardian, p_marks: marks }),
};
// 서버는 받을 수 없을 때 { error } 를 돌려준다
const guestRpc = async (fn, args) => { const d = await rpc(fn, args); if (d?.error) fail(d.error); return d; };

export const lt = DEMO ? demo : real;
