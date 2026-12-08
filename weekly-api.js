// 주간업무계획의 자료를 읽고 쓰는 곳. 화면(weekly.js)은 여기 함수만 부른다.
//   연습 모드: 이 브라우저에만 저장 (꾸며 낸 예시 업무표)
//   실제 서버: db/0011_years_weekly.sql 의 wk_… 함수
import { DEMO, rpc } from './api.js';

const KEY = 'sr_weekly';
const fail = (m) => { throw new Error(m); };
const uid = () => 'w' + Math.random().toString(36).slice(2, 9);
const pad = (n) => String(n).padStart(2, '0');
export const iso = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
// 그 날이 든 주의 월요일 (yyyy-mm-dd)
export function monday(d = new Date()) { const x = new Date(d.getFullYear(), d.getMonth(), d.getDate()); x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); return iso(x); }
export const addDays = (week, n) => { const [y, m, d] = week.split('-').map(Number); return iso(new Date(y, m - 1, d + n)); };
// 학년도: 3월 ~ 이듬해 2월
export const schoolYear = (week) => { const [y, m] = week.split('-').map(Number); return m < 3 ? y - 1 : y; };

// ───────── 연습 모드
function seed() {
  const year = schoolYear(monday()), d = (dept, title, person, sort) => ({ id: uid(), year, dept, title, person, sort });
  const duties = [d('교무기획부', '교무기획', '김하늘', 0), d('교무기획부', '수업계', '박누리', 1), d('교육정보부', '교육정보부장', '이바다', 2), d('학년부', '1학년부', '최가람, 정다온', 3)];
  return { duties, posts: [
    { id: uid(), duty: duties[0].id, week: monday(), body: '생활기록부 기재 요령을 확인해 주세요.', linkTitle: '기재 요령 (예시)', linkUrl: 'https://example.com/guide', important: true, agenda: false, author: '김하늘', user: 't2', at: '방금' },
    { id: uid(), duty: duties[1].id, week: monday(), body: '급식 순서: 1차 3학년, 2차 2학년, 3차 1학년', linkTitle: '', linkUrl: '', important: false, agenda: false, author: '박누리', user: 't3', at: '방금' },
  ] };
}
const load = () => JSON.parse(localStorage.getItem(KEY) || 'null') ?? seed();
const save = (s) => localStorage.setItem(KEY, JSON.stringify(s));
const canManage = (me) => me.role === 'admin' || (me.roles ?? []).includes('files');
const manager = (me) => { if (!canManage(me)) fail('관리자나 자료관리자만 할 수 있습니다'); };

const demo = {
  async boot(me, week) {
    if (me.kind !== 'teacher') fail('선생님만 볼 수 있습니다');
    const s = load(), year = schoolYear(week); save(s);
    return { canManage: canManage(me), week, year, prev: s.duties.some((d) => d.year === year - 1),
      duties: s.duties.filter((d) => d.year === year).sort((a, b) => a.sort - b.sort),
      // 고정한 글은 그 학년도의 모든 주에, 업무 칸 맨 위에 보인다
      posts: s.posts.filter((p) => p.week === week || (p.pinned && s.duties.some((d) => d.id === p.duty && d.year === year)))
        .map((p) => ({ ...p, pinned: !!p.pinned, mine: p.user === 'me' })).sort((a, b) => b.pinned - a.pinned) };
  },
  async saveDuties(me, year, rows) {
    manager(me); const s = load(); let base = Math.max(-1, ...s.duties.filter((d) => d.year === year).map((d) => d.sort)) + 1;
    for (const r of rows) {
      if (!r.title?.trim()) fail('담당업무 이름을 적어 주세요');
      const row = { dept: (r.dept ?? '').trim(), title: r.title.trim(), person: (r.person ?? '').trim() };
      if (r.id) Object.assign(s.duties.find((d) => d.id === r.id), row, r.sort != null ? { sort: r.sort } : {});
      else s.duties.push({ id: uid(), year, ...row, sort: r.sort ?? base++ });
    }
    save(s);
  },
  async deleteDuty(me, id) { manager(me); const s = load(); s.duties = s.duties.filter((d) => d.id !== id); s.posts = s.posts.filter((p) => p.duty !== id); save(s); },
  async copyDuties(me, from, to) { manager(me); const s = load(); s.duties.push(...s.duties.filter((d) => d.year === from).map((d) => ({ ...d, id: uid(), year: to }))); save(s); },
  async savePost(me, p) {
    const s = load(), row = { day: p.day || null, body: p.body, linkTitle: p.linkUrl ? p.linkTitle : '', linkUrl: p.linkUrl, important: !!p.important, agenda: !!p.agenda, pinned: !!p.pinned };
    if (p.id) { const old = s.posts.find((x) => x.id === p.id); if (old.user !== 'me' && !canManage(me)) fail('자기가 올린 것만 고칠 수 있습니다'); Object.assign(old, row); }
    else s.posts.push({ id: uid(), duty: p.duty, week: p.week, ...row, author: me.name, user: 'me', at: '방금' });
    save(s);
  },
  async days(me, from, to) {
    const s = load();
    return s.posts.filter((p) => p.day && p.day >= from && p.day <= to).map((p) => { const d = s.duties.find((x) => x.id === p.duty) ?? {}; return { ...p, dept: d.dept ?? '', duty: d.title ?? '' }; }).sort((a, b) => a.day.localeCompare(b.day));
  },
  async deletePost(me, id) {
    const s = load(), old = s.posts.find((x) => x.id === id);
    if (old.user !== 'me' && !canManage(me)) fail('자기가 올린 것만 지울 수 있습니다');
    s.posts = s.posts.filter((x) => x.id !== id); save(s);
  },
};

const real = {
  boot: (_, week) => rpc('wk_boot', { p_week: week }),
  saveDuties: (_, year, rows) => rpc('wk_save_duties', { p_year: year, p_rows: rows }),
  deleteDuty: (_, id) => rpc('wk_delete_duty', { p_id: id }),
  copyDuties: (_, from, to) => rpc('wk_copy_duties', { p_from: from, p_to: to }),
  savePost: (_, p) => rpc('wk_save_post', { p }),
  deletePost: (_, id) => rpc('wk_delete_post', { p_id: id }),
  days: (_, from, to) => rpc('wk_days', { p_from: from, p_to: to }),
};

export const wk = DEMO ? demo : real;
