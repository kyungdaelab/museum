// 학생 알림판의 자료를 읽고 쓰는 곳. 화면(notice.js)은 여기 함수만 부른다.
//   연습 모드: 이 브라우저에만 저장 (꾸며 낸 예시 알림)
//   실제 서버: db/0023_notice.sql 의 nb_… 함수와 비공개 보관함 'notice'
import { DEMO, rpc, client } from './api.js';

const KEY = 'sr_notice';
const fail = (m) => { throw new Error(m); };
const uid = () => 'n' + Math.random().toString(36).slice(2, 9);
const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export const today = () => iso(new Date());
const plus = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return iso(d); };

export const KINDS = ['공지', '수행평가', 'TSC', '자료'];
// 교과별 게시판. 알림을 올릴 때 교과를 고르면 그 교과 게시판에 모인다 (고르지 않으면 "학교 공지")
export const SUBJECTS = ['국어', '영어', '수학', '사회', '역사', '도덕', '과학', '기술·가정', '정보', '체육', '음악', '미술', '진로', '보건', '사서', '창체·동아리', '기타'];
// 올릴 수 있는 파일: 문서 · 사진 · 압축 파일, 하나에 20MB 까지, 알림 하나에 5개까지
export const MAX_SIZE = 20 * 1024 * 1024, MAX_FILES = 5;
const EXTS = ['pdf', 'hwp', 'hwpx', 'doc', 'docx', 'xls', 'xlsx', 'ppt', 'pptx', 'jpg', 'jpeg', 'png', 'webp', 'gif', 'zip', 'txt', 'csv'];
const extOf = (name) => (/\.([a-z0-9]{1,5})$/i.exec(name)?.[1] ?? '').toLowerCase();
export const checkFile = (file) => {
  if (!EXTS.includes(extOf(file.name))) fail(`'${file.name}' 은 올릴 수 없는 종류의 파일입니다 (PDF · 한글 · 엑셀 · 워드 · 파워포인트 · 사진 · zip 만 됩니다)`);
  if (file.size > MAX_SIZE) fail(`'${file.name}' 이 너무 큽니다. 파일 하나는 20MB 까지 올릴 수 있습니다`);
};
export const LINK = /^https:\/\/[^\s<>"']+$/;
const check = (p) => {
  if (!KINDS.includes(p.kind)) fail('종류를 골라 주세요');
  if (!p.title?.trim()) fail('제목을 적어 주세요');
  if (p.link && !LINK.test(p.link)) fail('링크는 https:// 로 시작하는 주소만 넣을 수 있습니다');
  if (p.starts && p.ends && p.ends < p.starts) fail('끝나는 날이 시작하는 날보다 앞입니다');
};

// ───────── 연습 모드 (모두 꾸며 낸 예시)
const seed = () => ({ posts: [
  { id: uid(), owner: 'other', by: '김하늘', kind: '공지', subject: '', title: '학생 알림판이 열렸습니다 (예시)', body: '수행평가 기간, 과제별 평가 기준(TSC), 선생님이 올린 자료를 여기서 확인하세요.', grades: [], starts: null, ends: null, pinned: true, at: plus(-3), files: [] },
  { id: uid(), owner: 'other', by: '박누리', kind: '수행평가', subject: '미술', title: '공간 드로잉 프로젝트 (예시)', body: '준비물: 스케치북, 4B 연필\n제출: 수업 시간에 직접 제출', grades: [2], starts: plus(2), ends: plus(9), pinned: false, at: plus(-1), files: [] },
  { id: uid(), owner: 'other', by: '박누리', kind: 'TSC', subject: '미술', title: '공간 드로잉 과제별 평가 기준 (예시)', body: 'A 조사하기: 공간을 조사하고 그 이유를 설명한다.\nB 개발하기: 아이디어를 발전시킨다.\nC 창작하기: 작품과 공간의 관계가 드러난다.\nD 평가하기: 과정을 돌아보고 성찰한다.', grades: [2], starts: null, ends: null, pinned: false, at: plus(-1), files: [] },
  { id: uid(), owner: 'other', by: '이바다', kind: '수행평가', subject: '과학', title: '탐구 보고서 (예시)', body: '', grades: [1, 3], starts: plus(-10), ends: plus(-4), pinned: false, at: plus(-12), files: [] },
] });
const load = () => JSON.parse(localStorage.getItem(KEY) || 'null') ?? seed();
const save = (s) => { try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { fail('연습 모드에서는 작은 파일만 올릴 수 있어요'); } };
const teacher = (me) => { if (me.kind !== 'teacher') fail('선생님만 할 수 있습니다'); };
const can = (me, p) => me.kind === 'teacher' && (me.role === 'admin' || p.owner === 'me');
const find = (s, id) => s.posts.find((p) => p.id === id) ?? fail('알림을 찾을 수 없습니다');

const demo = {
  async boot(me) {
    const s = load(); save(s);
    if (me.kind !== 'teacher' && me.kind !== 'student') fail('선생님이나 학생만 볼 수 있습니다');
    const grade = me.kind === 'student' ? Number(String(me.code ?? '')[0]) || null : null;
    const posts = s.posts.filter((p) => me.kind === 'teacher' || !p.grades.length || p.grades.includes(grade))
      .sort((a, b) => (b.pinned - a.pinned) || b.at.localeCompare(a.at))
      .map(({ owner, ...p }) => ({ ...p, mine: can(me, { owner }), auto: false, files: p.files.map(({ data, ...f }) => f) }));
    return { role: me.kind, grade, posts };
  },
  async save(me, p) {
    teacher(me); check(p); const s = load();
    const row = { kind: p.kind, subject: (p.subject ?? '').trim(), title: p.title.trim(), body: p.body ?? '', link: (p.link ?? '').trim(), grades: [...new Set(p.grades ?? [])].sort(), starts: p.starts || null, ends: p.ends || null, pinned: !!p.pinned };
    if (p.id) { const old = find(s, p.id); if (!can(me, old)) fail('올린 선생님만 고칠 수 있습니다'); Object.assign(old, row); save(s); return p.id; }
    const id = uid(); s.posts.push({ id, owner: 'me', by: me.name, at: today(), files: [], ...row }); save(s); return id;
  },
  async remove(me, id) { const s = load(); if (!can(me, find(s, id))) fail('올린 선생님만 지울 수 있습니다'); s.posts = s.posts.filter((p) => p.id !== id); save(s); },
  async addFile(me, id, file) {
    checkFile(file); const s = load(), p = find(s, id);
    if (!can(me, p)) fail('올린 선생님만 파일을 붙일 수 있습니다');
    if (p.files.length >= MAX_FILES) fail(`파일은 알림 하나에 ${MAX_FILES}개까지 붙일 수 있습니다`);
    const data = await new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = no; r.readAsDataURL(file); });
    p.files.push({ id: uid(), path: uid(), name: file.name, size: file.size, data }); save(s);
  },
  async delFile(me, fileId) { const s = load(); for (const p of s.posts) if (p.files.some((f) => f.id === fileId)) { if (!can(me, p)) fail('올린 선생님만 파일을 뗄 수 있습니다'); p.files = p.files.filter((f) => f.id !== fileId); } save(s); },
  async getFile(me, f) { const x = load().posts.flatMap((p) => p.files).find((y) => y.id === f.id) ?? fail('파일을 찾을 수 없습니다'); return (await fetch(x.data)).blob(); },
};

const store = async () => (await client()).storage.from('notice');
const real = {
  boot: () => rpc('nb_boot'),
  save: (_, p) => { check(p); return rpc('nb_save', { p: { ...p, link: (p.link ?? '').trim() } }); },
  async remove(_, id) { const paths = await rpc('nb_delete', { p_id: id }); if (paths?.length) await (await store()).remove(paths).catch(() => {}); },
  // 파일은 무작위 이름으로 올리고, 원래 이름은 표에만 적는다
  async addFile(_, id, file) {
    checkFile(file);
    const path = `${crypto.randomUUID()}.${extOf(file.name)}`, s = await store();
    const { error } = await s.upload(path, file, { contentType: file.type || 'application/octet-stream' });
    if (error) fail('파일을 올리지 못했어요. 잠시 뒤 다시 해 보세요 (' + error.message + ')');
    try { await rpc('nb_add_file', { p_post: id, p_path: path, p_name: file.name, p_size: file.size }); }
    catch (e) { await s.remove([path]).catch(() => {}); throw e; }
  },
  async delFile(_, fileId) { const path = await rpc('nb_del_file', { p_id: fileId }); if (path) await (await store()).remove([path]).catch(() => {}); },
  async getFile(_, f) {
    const { data, error } = await (await store()).download(f.path);
    if (error) fail('파일을 받지 못했어요. 잠시 뒤 다시 해 보세요 (' + error.message + ')');
    return data;
  },
};

export const nb = DEMO ? demo : real;
