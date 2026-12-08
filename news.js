// 첫 화면의 "새 소식" — 로그인하면 새로 올라온 알림과 서명할 성적확인서를 맨 위에 알려 준다
//   · 학생 알림판: 올라온 지 7일이 안 된 알림 (내가 올린 것은 빼고)
//   · 확인 · 서명: 아직 서명하지 않은 성적확인서 (학생만), 아직 내지 않은 가정통신문 · 동의서
//   누르면 그 방으로 가고 그 소식은 사라진다. "확인한 소식"은 이 기기(브라우저)에만 적어 둔다 — 서버에는 아무것도 남기지 않는다
import { nb, today } from './notice-api.js';
import { gr } from './grades-api.js';
import { lt } from './letters-api.js';

const DAYS = 7;
const key = (me) => 'sr_seen:' + (me.email ?? '');
const seenOf = (me) => { try { return JSON.parse(localStorage.getItem(key(me)) || '[]'); } catch { return []; } };
export const markSeen = (me, ids) => { try { localStorage.setItem(key(me), JSON.stringify([...new Set([...seenOf(me), ...ids])].slice(-400))); } catch { /* 저장하지 못해도 그냥 둔다 */ } };
const ago = (iso) => Math.round((new Date(today() + 'T00:00:00') - new Date(iso + 'T00:00:00')) / 86400000);

// 돌려주는 값: [{ id, room, icon, label, title, sub, post? }]
export async function newsFor(me) {
  const seen = new Set(seenOf(me)), out = [];
  if (me.kind === 'student') {
    const g = await gr.boot(me).catch(() => null);
    for (const r of g?.mine ?? []) if (!r.sign) out.push({ id: 'g:' + r.id, room: 'grades', tab: 'grades', icon: '✍️', label: '성적 확인', title: r.report.title, sub: '확인하고 서명해 주세요' });
  }
  const l = await lt.boot(me).catch(() => null);
  for (const d of l?.todo ?? []) if (!d.done) out.push({ id: 'l:' + d.id, room: 'grades', tab: 'letters', icon: '📄', label: '가정통신문 · 동의서', title: d.title, sub: d.due ? `${d.due} 까지 내 주세요` : '읽고 서명해 주세요' });
  const n = await nb.boot(me).catch(() => null);
  for (const p of n?.posts ?? []) {
    if (p.mine && me.role !== 'admin' || ago(p.at) > DAYS) continue;
    out.push({ id: 'n:' + p.id, room: 'notice', post: p.id, icon: { 공지: '📢', 수행평가: '📝', TSC: '🎯', 자료: '📁' }[p.kind] ?? '📢', label: `${p.subject || '학교 공지'} · ${p.kind}`, title: p.title, sub: `${p.by} 선생님 · ${ago(p.at) <= 0 ? '오늘' : ago(p.at) + '일 전'}` });
  }
  return out.filter((x) => !seen.has(x.id));
}
