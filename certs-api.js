// 교원 이수증 제출의 자료를 읽고 쓰는 곳. 화면(certs.js)은 여기 함수만 부른다.
//   연습 모드: 이 브라우저에만 저장 (작은 파일만 된다)
//   실제 서버: db/0010_certs.sql 의 ct_… 함수 + Supabase Storage 의 비공개 보관함 'certs'
//             + db/0016_certs_open.sql (선생님 누구나 넣기 · 낼 선생님 지정)
//             파일은 올린 본인과 그 이수증을 넣은 선생님, 총 관리자 · 이수증관리자만 열 수 있다 (서버가 검사한다)
import { DEMO, rpc, client } from './api.js';

export const MAX_SIZE = 5 * 1024 * 1024, MAX_FILES = 5;
const TYPES = { 'application/pdf': 'pdf', 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };
const KEY = 'sr_certs', BUCKET = 'certs';
const fail = (m) => { throw new Error(m); };
const uid = () => 'c' + Math.random().toString(36).slice(2, 9);
const check = (file) => {
  if (!TYPES[file.type]) fail(`'${file.name}' 은 올릴 수 없는 파일입니다. PDF 나 사진(JPG · PNG) 파일로 올려 주세요`);
  if (file.size > MAX_SIZE) fail(`'${file.name}' 이 너무 큽니다. 파일 하나는 5MB 까지 올릴 수 있습니다`);
};

// ───────── 연습 모드
const seed = () => ({
  items: [
    { id: 'i1', title: '청렴 교육 (예시)', note: '2시간 이상 이수', due: '2027-11-30', sort: 0 },
    { id: 'i2', title: '아동학대 예방 교육 (예시)', note: '', due: null, sort: 1 },
    { id: 'i3', title: '성희롱 · 성폭력 예방 교육 (예시)', note: '', due: null, sort: 2 },
  ],
  files: [],
});
const load = () => JSON.parse(localStorage.getItem(KEY) || 'null') ?? seed();
const save = (s) => { try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { fail('연습 모드에서는 작은 파일만 올릴 수 있어요'); } };
const isManager = (me) => me.role === 'admin' || (me.roles ?? []).includes('cert');
const bySort = (a, b) => a.sort - b.sort;
const strip = ({ data, ...f }) => f;

const demo = {
  // 선생님이면 누구나 이수증을 넣는다. 넣은 사람(owner)과 관리자만 그 이수증을 고치고 낸 파일을 본다. targets 가 있으면 그 선생님에게만 보인다
  async boot(me) {
    if (me.kind !== 'teacher') fail('선생님만 볼 수 있습니다');
    const s = load(), all = isManager(me), owns = (i) => all || i.owner === 'me', mineToo = (i) => !i.targets?.length || i.targets.includes('me');
    const items = s.items.filter((i) => owns(i) || mineToo(i)).sort(bySort).map((i) => ({ ...i, own: owns(i), forMe: mineToo(i), targets: owns(i) ? i.targets ?? null : null, by: i.owner === 'me' ? me.name : '' }));
    const files = s.files.map(strip);
    return { canManage: all, items, mine: files.filter((f) => f.user === 'me'), files: files.filter((f) => items.some((i) => i.own && i.id === f.item)),
      staff: [{ id: 'me', name: me.name, duty: me.duty ?? '' }, { id: 't2', name: '김국어', duty: '국어' }, { id: 't3', name: '박사회', duty: '사회' }] };
  },
  async saveItem(me, p) {
    if (!p.title?.trim()) fail('이수증 이름을 적어 주세요');
    const s = load(), row = { title: p.title.trim(), note: (p.note ?? '').trim(), due: p.due || null, sort: p.sort ?? 0, targets: p.targets?.length ? p.targets : null };
    if (p.id) { const old = s.items.find((x) => x.id === p.id); if (!(isManager(me) || old.owner === 'me')) fail('이 이수증을 넣은 선생님만 고칠 수 있습니다'); Object.assign(old, row); }
    else s.items.push({ id: uid(), owner: 'me', ...row });
    save(s);
  },
  async deleteItem(me, id) {
    const s = load(), old = s.items.find((x) => x.id === id); if (!(isManager(me) || old?.owner === 'me')) fail('이 이수증을 넣은 선생님만 지울 수 있습니다');
    s.items = s.items.filter((x) => x.id !== id); s.files = s.files.filter((f) => f.item !== id); save(s);
  },
  async upload(me, item, file) {
    check(file);
    const s = load();
    if (s.files.filter((f) => f.item === item && f.user === 'me').length >= MAX_FILES) fail('한 이수증에 파일은 5개까지 올릴 수 있습니다');
    const data = await new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = no; r.readAsDataURL(file); });
    s.files.push({ id: uid(), item, user: 'me', path: uid(), name: file.name, size: file.size, at: '방금', data });
    save(s);
  },
  async remove(me, f) { const s = load(); s.files = s.files.filter((x) => x.id !== f.id || (x.user !== 'me' && !isManager(me))); save(s); },
  async fetch(me, f) { const x = load().files.find((y) => y.id === f.id) ?? fail('파일을 찾을 수 없습니다'); return (await fetch(x.data)).blob(); },
};

// ───────── 실제 서버
const store = async () => (await client()).storage.from(BUCKET);
const real = {
  boot: () => rpc('ct_boot'),
  saveItem: (_, p) => rpc('ct_save_item', { p }),
  // 보관함의 파일을 먼저 지우고, 표의 줄을 지운 다음에 이수증을 지운다
  async deleteItem(me, id, files) {
    for (const f of files) await real.remove(me, f);
    await rpc('ct_delete_item', { p_id: id });
  },
  async upload(me, item, file) {
    check(file);
    const path = `${item}/${me.id}/${crypto.randomUUID()}.${TYPES[file.type]}`, s = await store();
    const { error } = await s.upload(path, file, { contentType: file.type });
    if (error) fail('파일을 올리지 못했어요. 잠시 뒤 다시 해 보세요 (' + error.message + ')');
    try { await rpc('ct_add_file', { p_item: item, p_path: path, p_name: file.name, p_size: file.size }); }
    catch (e) { await s.remove([path]); throw e; }
  },
  async remove(_, f) {
    const { error } = await (await store()).remove([f.path]);
    if (error) fail('파일을 지우지 못했어요. 잠시 뒤 다시 해 보세요 (' + error.message + ')');
    await rpc('ct_delete_file', { p_id: f.id });
  },
  async fetch(_, f) {
    const { data, error } = await (await store()).download(f.path);
    if (error) fail('파일을 받지 못했어요. 잠시 뒤 다시 해 보세요 (' + error.message + ')');
    return data;
  },
};

export const ct = DEMO ? demo : real;
