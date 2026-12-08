// 자료실의 자료를 읽고 쓰는 곳. 화면(files.js)은 여기 함수만 부른다.
//   연습 모드: 이 브라우저에만 저장 (꾸며 낸 예시 링크만 들어 있다)
//   실제 서버: db/0007_files.sql 의 rs_… 함수. 링크 주소는 서버에만 있고 이 파일에는 하나도 없다
import { DEMO, rpc, client } from './api.js';

const KEY = 'sr_files';
const fail = (m) => { throw new Error(m); };
const uid = () => 'f' + Math.random().toString(36).slice(2, 9);

function seed() {
  const pages = [
    { id: 'p0', parent: null, title: '바로가기', sort: 0, calendar: true },
    { id: 'p1', parent: null, title: '2026년 학사 및 업무 자료실', sort: 1, year: 2026 },
    { id: 'p11', parent: 'p1', title: '업무 자료실', sort: 0 },
    { id: 'p12', parent: 'p1', title: '각종 대장', sort: 1 },
    { id: 'p2', parent: null, title: 'IB', sort: 2 },
    { id: 'p21', parent: 'p2', title: '2025학년도', sort: 0, year: 2025 }, { id: 'p22', parent: 'p2', title: '2026학년도', sort: 1, year: 2026 },
    { id: 'p3', parent: null, title: '아카이브', sort: 3 }, { id: 'p31', parent: 'p3', title: '2025학년도 새학기 맞이 주간', sort: 0, year: 2025 },
  ];
  const link = (page, heading, title, extra = {}) => ({ id: uid(), page, heading, title, url: 'https://example.com/' + encodeURIComponent(title), private: false, embed: false, sort: 0, ...extra });
  return { pages, log: [], links: [
    link('p0', '', '학교 홈페이지'), link('p0', '', '주간업무계획'),
    link('p11', '학사일정', '학사일정표 (예시)'), link('p11', '시간표', '전체 교사 시간표 (예시)'),
    link('p11', '각종 명단', '교직원 명단 (예시)', { private: true }), link('p11', '각종 명단', '학생 명렬표 (예시)', { private: true }),
    link('p12', '', '교무회의록 (예시)'), link('p12', '', '생활교육 기록 (예시)', { private: true }),
    link('p21', '교육과정 개요', '수평적 단원 개요 (예시)'), link('p22', '단원계획서', '예술 2026 (예시)'), link('p31', '', 'IB 프로그램 개요 (예시)'),
    link('p0', '', '2025학년도 학사일정 (예시)', { year: 2025 }),
  ] };
}
const load = () => JSON.parse(localStorage.getItem(KEY) || 'null') ?? seed();
const save = (s) => localStorage.setItem(KEY, JSON.stringify(s));
const isAdmin = (me) => me.role === 'admin';
const canEdit = (me) => isAdmin(me) || (me.roles ?? []).includes('files');
const admin = (me) => { if (!canEdit(me)) fail('관리자나 자료관리자만 할 수 있습니다'); };
// 올릴 수 있는 파일: 문서 · 사진 · 압축 파일, 하나에 20MB 까지
export const MAX_SIZE = 20 * 1024 * 1024;
const EXTS = ['pdf', 'hwp', 'hwpx', 'doc', 'docx', 'xls', 'xlsx', 'ppt', 'pptx', 'jpg', 'jpeg', 'png', 'webp', 'gif', 'zip', 'txt', 'csv'];
const extOf = (name) => (/\.([a-z0-9]{1,5})$/i.exec(name)?.[1] ?? '').toLowerCase();
const checkFile = (file) => {
  if (!EXTS.includes(extOf(file.name))) fail(`'${file.name}' 은 올릴 수 없는 종류의 파일입니다 (PDF · 한글 · 엑셀 · 워드 · 파워포인트 · 사진 · zip 만 됩니다)`);
  if (file.size > MAX_SIZE) fail(`'${file.name}' 이 너무 큽니다. 파일 하나는 20MB 까지 올릴 수 있습니다`);
};
const fresh = {};   // 연습 모드: 방금 올린 파일의 내용을 저장 전까지 잠깐 들고 있는다
const checkUrl = (p) => {
  if (!/^https:\/\/\S+$/.test(p.url ?? '')) fail('주소는 https:// 로 시작해야 합니다');
  if (p.embed && !p.url.startsWith('https://docs.google.com/')) fail('화면에 끼워 넣기는 구글 문서 · 시트 주소만 됩니다');
  if (p.embed && p.private) fail('개인정보 자료는 화면에 끼워 넣을 수 없습니다');
};

const demo = {
  async boot(me) {
    if (me.kind !== 'teacher') fail('선생님만 볼 수 있습니다');
    const s = load(); save(s);      // 예시 자료의 id 가 다시 열 때마다 바뀌지 않게 처음에 한 번 저장한다
    return { canEdit: canEdit(me), canLog: isAdmin(me), pages: s.pages, links: s.links.map(({ data, ...l }) => (l.private ? { ...l, url: null } : l)) };
  },
  async open(me, id) {
    const s = load(), l = s.links.find((x) => x.id === id) ?? fail('자료를 찾을 수 없습니다');
    if (l.private) { s.log.unshift({ name: me.name, email: me.email ?? '', title: l.title, at: new Date().toLocaleString('ko-KR', { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false }) }); save(s); }
    return l.url;
  },
  async logList(me) { if (!isAdmin(me)) fail('관리자만 볼 수 있습니다'); return load().log; },
  async savePage(me, p) {
    admin(me); if (!p.title?.trim()) fail('이름을 적어 주세요');
    const s = load();
    if (p.id) Object.assign(s.pages.find((x) => x.id === p.id), { title: p.title.trim(), sort: p.sort ?? 0, year: p.year ?? null, calendar: !!p.calendar });
    else { p = { ...p, id: uid() }; s.pages.push({ id: p.id, parent: p.parent || null, title: p.title.trim(), sort: p.sort ?? 0, year: p.year ?? null, calendar: !!p.calendar && !p.parent }); }
    save(s); return p.id;
  },
  async deletePage(me, id) {
    admin(me); const s = load(), gone = new Set([id, ...s.pages.filter((x) => x.parent === id).map((x) => x.id)]);
    s.pages = s.pages.filter((x) => !gone.has(x.id)); s.links = s.links.filter((l) => !gone.has(l.page)); save(s);
  },
  async saveLink(me, p) {
    admin(me); if (!p.title?.trim()) fail('이름을 적어 주세요');
    const s = load(), old = p.id ? s.links.find((x) => x.id === p.id) : null, file = old ? !!old.file : !!p.path;
    if (!file) checkUrl(p);
    const row = { page: p.page, heading: (p.heading ?? '').trim(), title: p.title.trim(), url: file ? null : p.url, private: !!p.private, embed: !file && !!p.embed, sort: p.sort ?? 0, year: p.year ?? null };
    if (old) Object.assign(old, row);
    else s.links.push({ id: uid(), ...row, ...(file ? { file: true, fileName: p.fileName, size: p.size, path: p.path, data: fresh[p.path] } : {}) });
    try { save(s); } catch { fail('연습 모드에서는 작은 파일만 올릴 수 있어요'); }
  },
  async deleteLink(me, id) { admin(me); const s = load(); s.links = s.links.filter((l) => l.id !== id); save(s); },
  async upload(me, file) {
    admin(me); checkFile(file);
    const path = uid(); fresh[path] = await new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = no; r.readAsDataURL(file); });
    return { path, fileName: file.name, size: file.size };
  },
  async getFile(me, l) { const s = load(), x = s.links.find((y) => y.id === l.id) ?? fail('자료를 찾을 수 없습니다'); if (x.private) await demo.open(me, l.id); return (await fetch(x.data)).blob(); },
  async removeFiles() {},
};

const real = {
  boot: () => rpc('rs_boot'),
  open: (_, id) => rpc('rs_open', { p_link: id }),
  logList: () => rpc('rs_log_list'),
  savePage: (_, p) => rpc('rs_save_page', { p }),
  deletePage: (_, id) => rpc('rs_delete_page', { p_id: id }),
  saveLink: (_, p) => rpc('rs_save_link', { p }),
  deleteLink: (_, id) => rpc('rs_delete_link', { p_id: id }),
  // 파일: 비공개 보관함 'files' 에 무작위 이름으로 올린다 (원래 이름은 표에만 적는다)
  async upload(_, file) {
    checkFile(file);
    const path = `${crypto.randomUUID()}.${extOf(file.name)}`;
    const { error } = await (await client()).storage.from('files').upload(path, file, { contentType: file.type || 'application/octet-stream' });
    if (error) fail('파일을 올리지 못했어요. 잠시 뒤 다시 해 보세요 (' + error.message + ')');
    return { path, fileName: file.name, size: file.size };
  },
  // 개인정보 파일은 언제나 서버에 물어서(열람 기록이 남는다) 위치를 받는다
  async getFile(_, l) {
    const path = l.private || !l.path ? await rpc('rs_open', { p_link: l.id }) : l.path;
    const { data, error } = await (await client()).storage.from('files').download(path);
    if (error) fail('파일을 받지 못했어요. 잠시 뒤 다시 해 보세요 (' + error.message + ')');
    return data;
  },
  async removeFiles(_, paths) {
    if (!paths.length) return;
    const { error } = await (await client()).storage.from('files').remove(paths);
    if (error) fail('파일을 지우지 못했어요. 잠시 뒤 다시 해 보세요 (' + error.message + ')');
  },
};

export const rs = DEMO ? demo : real;
