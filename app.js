// 교무실 홈페이지의 화면. 주소 끝의 #/… 에 따라 화면을 바꿔 그린다.
//   (로그인 전) 선생님 / 학생 고르기 → 구글 로그인
//   (처음 온 사람) 선생님: 신청 → 관리자 승인 대기,  학생: 학번 · 이름 적고 바로 사용
//   (로그인 후) 첫 화면(방 카드) · 방 안 · 관리자의 승인 목록
import { SITE_NAME, ALLOWED_DOMAIN } from './config.js';
import { ROOMS } from './rooms.js';
import { api, DEMO, wanted } from './api.js';
import { mountDynamis } from './dynamis.js';
import { mountClub } from './club.js';
import { readTable } from './xlsx.js';
import { mountFiles } from './files.js';
import { sure, tell } from './ask.js';
import { mountAfter } from './after.js';
import { mountAttend, mountAttendEntry } from './attend.js';
import { mountSign } from './sign-room.js';
import { mountGuest } from './guest.js';
import { mountLetters } from './letters.js';
import { mountNotice } from './notice.js';
import { newsFor, markSeen } from './news.js';

const app = document.getElementById('app');
document.title = SITE_NAME;

function h(tag, attrs, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs ?? {})) {
    if (v == null || v === false) continue;
    if (k === 'class') e.className = v;
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (k in e) e[k] = v;
    else e.setAttribute(k, v);
  }
  e.append(...kids.flat().filter((x) => x != null && x !== false));
  return e;
}
// 버튼을 누르면: 두 번 눌리지 않게 하고, 오류는 errBox 에 보여 준 뒤 화면을 다시 그린다
async function run(btn, work, errBox) {
  if (btn.disabled) return;
  btn.disabled = true;
  try { await work(); await draw(); }
  catch (e) { if (errBox) errBox.textContent = e?.message || String(e); else tell(e?.message || String(e)); }
  finally { btn.disabled = false; }
}

const kindName = (me) => (me.kind === 'student' ? '학생' : me.role === 'admin' ? '관리자' : '선생님');

function frame(me, ...body) {
  const signedIn = me.kind !== 'none';
  const title = SITE_NAME;
  document.title = title;
  return [
    DEMO && h('div', { class: 'demo' }, h('div', { class: 'wrap' }, '연습 모드입니다. 실제 구글 로그인 없이 화면만 둘러봅니다. 여기서 적은 내용은 이 컴퓨터에만 남습니다.')),
    h('div', { class: 'wrap' },
      h('header', { class: 'top' },
        h('a', { class: 'brand', href: location.hash.startsWith('#/att') ? '#/att' : '#/' }, title),
        signedIn && h('div', { class: 'who' },
          (me.kind === 'teacher' || me.kind === 'student') && h('span', { class: 'tag' }, kindName(me)),
          me.name && h('span', {}, me.name),
          h('button', { class: 'btn ghost small', onclick: (e) => run(e.target, () => api.signOut()) }, '로그아웃')),
        !signedIn && me.right),
      ...body),
  ];
}

// ── 바탕화면 · 휴대전화 홈 화면에 아이콘 만들기 (앱처럼 설치)
//   크롬 · 엣지 · 안드로이드는 브라우저가 설치 창을 띄워 준다. 아이폰 등 그렇지 않은 곳에서는 만드는 방법을 알려 준다
let installEvt = null;
addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); installEvt = e; });
const installed = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
async function install() {
  if (installEvt) { const e = installEvt; installEvt = null; e.prompt(); await e.userChoice.catch(() => {}); return; }
  const ua = navigator.userAgent;
  tell(/KAKAOTALK|NAVER\(inapp|Instagram|FB_IAB/i.test(ua) ? '카카오톡 같은 앱 안에서는 아이콘을 만들 수 없어요.\n오른쪽 아래(또는 위)의 ⋮ 를 눌러 "다른 브라우저로 열기"를 고른 뒤 다시 눌러 주세요.'
    : /iPhone|iPad|iPod/i.test(ua) ? '아이폰 · 아이패드: 사파리로 연 뒤\n① 아래의 공유 버튼(네모에 화살표 ↑)을 누르고\n② "홈 화면에 추가"를 고르면 아이콘이 생깁니다.'
    : /Android/i.test(ua) ? '안드로이드: 크롬 오른쪽 위의 ⋮ 를 누르고\n"홈 화면에 추가" 또는 "앱 설치"를 고르면 아이콘이 생깁니다.'
    : '컴퓨터(크롬 · 엣지):\n① 주소창 오른쪽 끝의 설치 아이콘(모니터에 ↓ 모양)을 누르거나\n② 오른쪽 위 메뉴(⋮) → "캐스트, 저장, 공유" → "페이지를 앱으로 설치"를 고르면 바탕화면에 아이콘이 생깁니다.\n(엣지: 메뉴 ⋯ → "앱" → "이 사이트를 앱으로 설치")\n이미 설치했다면 바탕화면이나 시작 메뉴에서 "회현 아고라"를 찾아 주세요.');
}
const installBox = (where = '') => !installed() && h('section', { class: 'install ' + where },
  h('img', { src: 'icon-192.png', alt: '', width: 48, height: 48 }),
  h('div', {}, h('b', {}, where === 'on-phone' ? '홈 화면에 바로가기' : '바탕화면 · 휴대전화에 아이콘 만들기'), h('p', {}, '앱처럼 아이콘을 눌러 회현 아고라를 바로 열 수 있습니다.')),
  h('button', { class: 'btn ghost small', onclick: install }, '📲 아이콘 만들기'));

// ── 로그인 전: 선생님 / 학생 고르기
//   학생 칸이 먼저(왼쪽 · 휴대전화에서는 위), 선생님 칸이 그다음
function loginView(me) {
  const choice = (want, title, text) => h('div', { class: 'choice' },
    h('h2', {}, title), h('p', {}, text),
    h('button', { class: 'btn', onclick: (e) => run(e.target, () => api.signIn(want)) }, '구글 계정으로 로그인'));
  return frame(me,
    h('section', { class: 'hero' },
      h('h1', {}, '우리 학교 일을', h('br'), '한곳에서.'),
      h('p', {}, '학생인지 선생님인지 먼저 골라 로그인해 주세요.'),
      me.note && h('p', { class: 'err', role: 'alert' }, me.note)),
    installBox('on-phone'),   // 휴대전화에서는 로그인 칸 위에 얇게 보여 한 화면에 들어오게 한다
    h('section', { class: 'choose' },
      choice('student', '학생', '학교에서 만들어 준 구글 아이디나 교육청 계정으로 로그인합니다. 처음에 학번과 이름을 적으면 바로 쓸 수 있습니다.'),
      choice('teacher', '선생님', `교육청 계정(@${ALLOWED_DOMAIN})으로 로그인합니다. 처음 로그인하면 이름과 담당을 적어 신청하고, 관리자가 승인한 뒤부터 쓸 수 있습니다.`)),
    installBox('on-pc'));
}
// ── 처음 온 사람: 선생님 신청 / 학생 가입
function joinView(me) {
  const teacher = wanted() === 'teacher';
  const a = h('input', { id: 'a', autocomplete: 'off', inputMode: teacher ? 'text' : 'numeric', placeholder: teacher ? '예: 홍길동' : '예: 20315' });
  const b = h('input', { id: 'b', autocomplete: 'off', placeholder: teacher ? '예: 미술, 2학년 3반 담임' : '예: 홍길동' });
  const err = h('p', { class: 'err', role: 'alert' });
  // 학생 명단 때문에 이쪽으로는 들어올 수 없는 계정: 적는 칸 대신 까닭을 알려 준다
  const blocked = teacher ? me.isStudent && '학생 계정은 선생님으로 신청할 수 없습니다. 학생 쪽으로 다시 로그인해 주세요.'
    : me.studentOk === false && '학생 명단에 없는 계정입니다. 우리 학교 학생이라면 담임 선생님께 알려 주세요.';
  if (blocked) return frame(me,
    h('section', { class: 'hero' }, h('h1', {}, '들어올 수 없는 계정입니다')),
    h('div', { class: 'box' },
      h('h2', {}, me.email ?? ''), h('p', {}, blocked),
      h('div', { class: 'row' }, h('button', { class: 'btn', onclick: (e) => run(e.target, () => api.signOut()) }, '다른 쪽으로 다시 로그인'))));
  const submit = (e) => {
    e.preventDefault();
    const x = a.value.trim(), y = b.value.trim();
    if (!x || !y) { err.textContent = '두 칸을 모두 적어 주세요.'; return; }
    if (!teacher && !/^\d{4,6}$/.test(x)) { err.textContent = '학번은 숫자로 적어 주세요. (예: 20315)'; return; }
    run(e.submitter, () => (teacher ? api.applyTeacher(x, y) : api.signupStudent(x, y)), err);
  };
  return frame(me,
    h('section', { class: 'hero' }, h('h1', {}, teacher ? '선생님 신청' : '학생 가입')),
    h('form', { class: 'box', onsubmit: submit },
      h('h2', {}, teacher ? '이름과 담당을 적어 주세요' : '학번과 이름을 적어 주세요'),
      h('p', {}, teacher ? '관리자가 확인하고 승인하면 선생님 화면에 들어올 수 있습니다.' : '한 번만 적으면 다음부터는 바로 들어옵니다.'),
      h('label', { htmlFor: 'a' }, teacher ? '이름' : '학번'), a,
      h('label', { htmlFor: 'b' }, teacher ? '담당 교과 · 업무' : '이름'), b,
      err,
      h('div', { class: 'row' },
        h('button', { class: 'btn', type: 'submit' }, teacher ? '신청하기' : '가입하기'),
        h('button', { class: 'link', type: 'button', onclick: (e) => run(e.target, () => api.signOut()) }, '다른 쪽으로 다시 로그인'))));
}

// ── 선생님: 승인 기다리는 중 / 거절됨
function waitView(me) {
  const rejected = me.kind === 'rejected';
  return frame(me,
    h('section', { class: 'hero' }, h('h1', {}, rejected ? '승인되지 않았습니다' : '승인을 기다리는 중입니다')),
    h('div', { class: 'box' },
      h('h2', {}, me.name ? me.name + ' 선생님' : '선생님'),
      h('p', {}, rejected ? '신청이 승인되지 않았습니다. 관리자에게 문의해 주세요.' : '관리자가 승인하면 이 화면이 선생님 첫 화면으로 바뀝니다. 승인 뒤에 다시 들어와 주세요.'),
      h('div', { class: 'row' },
        !rejected && h('button', { class: 'btn ghost', onclick: (e) => run(e.target, async () => {}) }, '다시 확인'),
        DEMO && !rejected && h('button', { class: 'btn', onclick: (e) => run(e.target, () => api.demoApprove()) }, '(연습) 승인된 것으로 보기'))));
}

// ── 관리자: 선생님 명단 (미리 넣어 두면 그 계정은 신청 · 승인 없이 바로 들어온다)
// 한 줄에 한 명 "아이디 또는 메일, 이름, 담당". 엑셀 · 시트에서 복사해 붙여도 된다(칸은 쉼표나 탭으로 구분)
// 방 관리자 역할 (총 관리자가 준다): [서버에 저장되는 이름, 화면에 보이는 이름, 할 수 있는 일]
const ROOM_ROLES = [
  ['club', '창체관리자', '창체동아리의 기간 · 인원 설정, 동아리 넣기 · 폐쇄 · 되살리기 · 제거, 명단 내려받기를 할 수 있습니다.'],
  ['files', '자료관리자', '온라인 교무실에 묶음과 자료 링크를 넣고, 고치고, 지울 수 있고, 주간업무계획의 업무 · 담당자를 정합니다. (열람 기록은 관리자만 봅니다)'],
  ['after', '방과후관리자', '자율동아리(방과후) 방에서 프로그램과 학생 명단을 넣고, 강사에게 줄 출석 링크를 만들고, 출석부를 인쇄할 수 있습니다.'],
  ['cert', '이수증관리자', '이수증은 선생님이면 누구나 넣을 수 있습니다. 이수증관리자는 다른 선생님이 넣은 이수증까지 모두 고치고, 낸 파일을 모두 보고 받고 지울 수 있습니다.'],
];
let rosterOpen = false;   // 명단을 펴 둔 채로 넣고 빼도 접히지 않게 기억한다
function parseRoster(text) {
  return text.split(/\r?\n/).map((line) => line.split(/[,\t]/).map((x) => x.trim())).filter((c) => c[0]).map(([id, name = '', duty = '']) => {
    const email = (id.includes('@') ? id : id + '@' + ALLOWED_DOMAIN).toLowerCase();
    if (!email.endsWith('@' + ALLOWED_DOMAIN) || /\s/.test(email)) throw new Error(`교육청 계정(@${ALLOWED_DOMAIN})이 아닌 줄이 있어요: ${id}`);
    return { email, name, duty };
  });
}
function rosterPanel(list) {
  const box = h('textarea', { id: 'roster', rows: 4, placeholder: `kdyok0328@${ALLOWED_DOMAIN}\nabc1234@${ALLOWED_DOMAIN}, 김하늘, 국어` });
  const err = h('p', { class: 'err', role: 'alert' });
  const add = (e) => {
    let rows;
    try { rows = parseRoster(box.value); } catch (x) { err.textContent = x.message; return; }
    if (!rows.length) { err.textContent = '한 줄에 한 명씩 적어 주세요.'; return; }
    run(e.target, () => api.allowedAdd(rows), err);
  };
  return h('details', { class: 'panel fold', open: rosterOpen, ontoggle: (e) => { rosterOpen = e.target.open; } },
    h('summary', {}, `선생님 명단 ${list.length}명`, h('span', {}, '여기 있는 계정은 승인 없이 바로 들어옵니다')),
    h('div', { class: 'pad' },
      h('label', { htmlFor: 'roster' }, '명단 넣기 — 한 줄에 메일 하나씩. 이름과 담당은 쉼표 뒤에 적어도 되고 비워도 됩니다'),
      box, err,
      h('button', { class: 'btn small', onclick: add }, '명단에 넣기')),
    list.map((a) => {
      // 권한: 아직 안 들어온 선생님은 처음 로그인할 때 받는다. 서버에 0006_roster_grants.sql 을 실행하기 전에는 값이 없어 버튼을 숨긴다
      const who = a.name || a.email.split('@')[0], when = a.joined ? '' : '\n아직 로그인하지 않아서, 처음 로그인할 때 이 권한을 가지고 들어옵니다.';
      const grant = (key, label, about) => a[key] !== undefined && h('button', { class: 'btn small ' + (a[key] ? 'danger' : 'ghost'), onclick: (e) => {
        if (sure(a[key] ? `${who} 님의 ${label} 권한을 거둘까요?` : `${who} 님에게 ${label} 권한을 줄까요?\n${about}${when}`)) run(e.target, () => api.allowedGrant(a.email, key, !a[key]), err);
      } }, a[key] ? `${label} 해제` : `${label} 지정`);
      return h('div', { class: 'item' },
        h('div', {}, h('b', {}, who), a.duty && ` · ${a.duty}`, ' ', a.admin && h('span', { class: 'tag' }, '관리자'),
          ROOM_ROLES.map(([key, label]) => a[key] && !a.admin && h('span', { class: 'tag' }, label)),
          h('span', {}, `${a.email} · ${a.joined ? '들어옴' : '아직 로그인 안 함'}`)),
        h('div', { class: 'acts' },
          ROOM_ROLES.map(([key, label, about]) => !a.admin && grant(key, label, about)),
          grant('admin', '관리자', '관리자는 선생님 승인 · 명단 · 관리자 지정과 다이나미스 코디네이터 일을 모두 할 수 있습니다.'),
          h('button', { class: 'btn small danger', onclick: (e) => { if (sure(`${a.email} 을 명단에서 뺄까요?\n이미 들어와 있는 계정은 그대로 남습니다.`)) run(e.target, () => api.allowedRemove(a.email)); } }, '빼기')));
    }));
}

// ── 관리자: 학생 명단 (AIEP 아이디). 엑셀 파일을 올리면 파일 안의 아이디만 골라 넣는다
// 명단이 있으면 명단의 아이디만 학생으로 가입할 수 있고, 그 아이디는 승인 없이 바로 들어온다
let idsOpen = false;
// 교육청 계정뿐 아니라 학교에서 만들어 준 구글 아이디(다른 메일 주소)도 넣을 수 있다
const MAIL_RE = /^[a-z0-9._+-]+@[a-z0-9-]+(\.[a-z0-9-]+)+$/;
// 표의 줄들 → [{ email, code?, name? }]. 머리 줄에 "학번"과 "이름(성명)" 칸이 있으면 그 칸을 학번 · 이름으로 읽고, 없으면 메일만 고른다
function pickIds(rows) {
  const out = new Map(); let ci = -1, ni = -1;
  for (const row of rows) {
    const cells = row.map((x) => String(x ?? '').trim()), bare = cells.map((c) => c.replace(/\s/g, ''));
    const nameAt = bare.findIndex((c) => c === '이름' || c === '성명');
    if (bare.includes('학번') && nameAt >= 0) { ci = bare.indexOf('학번'); ni = nameAt; continue; }
    const email = cells.map((c) => c.toLowerCase()).find((c) => MAIL_RE.test(c));
    if (!email) continue;
    const code = ci >= 0 ? cells[ci] : '', name = ni >= 0 ? cells[ni] : '';
    out.set(email, /^\d{4,6}$/.test(code) && name ? { email, code, name } : { email });
  }
  return [...out.values()];
}
// 적는 칸: 한 줄에 "아이디(메일)" 또는 "아이디(메일), 학번, 이름". @ 가 없으면 그 분류의 메일 주소 뒷부분을 붙인다 (없으면 교육청 계정)
const typedIds = (text, domain) => pickIds([['메일', '학번', '이름'], ...text.split(/\r?\n/).map((line) => {
  const [id = '', code = '', name = ''] = line.split(/[,\t]/).map((x) => x.trim());
  return [id && !id.includes('@') ? id + '@' + (domain || ALLOWED_DOMAIN) : id, code, name];
})]);
const idText = (s, domain = ALLOWED_DOMAIN) => (domain && s.email.endsWith('@' + domain) ? s.email.split('@')[0] : s.email) + (s.code ? ` · ${s.code} ${s.name}` : '');
// 학생 명단. groups = 분류 목록 [{ name, domain }] (예: AIEP 아이디, 회현 아이디). 분류마다 접고 펼 수 있고, 관리자가 분류를 더 만들 수 있다
//   groups 가 null 이면(서버에 0022 를 아직 실행하지 않음) 분류 없이 예전처럼 한 덩어리로 보여 준다
const idsOpenGroups = new Set();
function studentPanel(list, groups) {
  const joined = list.filter((s) => s.joined).length;
  // 분류 하나의 안쪽: 올리기 · 적어 넣기 · 목록.  g.name 이 null = 분류 기능 없음, '' = 분류 없는 아이디
  const inside = (g, items) => {
    const err = h('p', { class: 'err', role: 'alert' }), dom = g.domain || '', label = g.name || '학생 명단';
    const box = h('textarea', { rows: 3, 'aria-label': `${label}에 넣을 아이디`, placeholder: `한 줄에 한 명: 아이디(메일), 학번, 이름\n${dom ? 'abc.kim12' : 'abc.kim12@' + ALLOWED_DOMAIN}\n${dom ? 'hh2201' : 'hh2201@gmail.com'}, 2201, 홍길동` });
    const add = (btn, ids, from) => {
      err.textContent = '';
      if (!ids.length) { err.textContent = `${from}에서 학생 아이디(메일 주소)를 찾지 못했어요.`; return; }
      const named = ids.filter((s) => s.code).length, other = dom ? ids.filter((s) => !s.email.endsWith('@' + dom)).length : 0;
      if (!sure(`학생 아이디 ${ids.length}개를 찾았어요${named ? ` (학번 · 이름까지 있는 학생 ${named}명)` : ''}. ${g.name ? `'${g.name}' 분류에` : '학생 명단에'} 넣을까요?${other ? `\n이 가운데 ${other}개는 메일 주소가 @${dom} 이 아닙니다.` : ''}\n\n${ids.slice(0, 5).map((s) => idText(s, dom)).join('\n')}${ids.length > 5 ? `\n… 외 ${ids.length - 5}개` : ''}`, () => add(btn, ids, from))) return;
      run(btn, async () => {
        const r = await api.studentIdsAdd(ids, g.name || undefined);
        tell(`${r.added}개를 새로 넣었어요.` + (ids.length - r.added - r.skipped ? ` ${ids.length - r.added - r.skipped}개는 이미 명단에 있었어요.` : '') + (r.skipped ? ` ${r.skipped}개는 선생님 계정이라 넣지 않았어요.` : ''));
      }, err);
    };
    const file = h('input', { type: 'file', accept: '.xlsx,.csv', hidden: true });
    const pick = h('button', { class: 'btn small', onclick: () => file.click() }, '엑셀 파일 올리기');
    file.onchange = async () => {
      const f = file.files[0]; file.value = '';
      if (!f) return;
      try { add(pick, pickIds(await readTable(f)), '파일'); } catch (x) { err.textContent = x.message; }
    };
    return [
      h('div', { class: 'pad' },
        g.name !== '' && h('div', { class: 'acts' }, pick, file,
          items.length > 0 && h('button', { class: 'btn small danger', onclick: (e) => { if (sure(`${g.name ? `'${g.name}' 분류의 아이디` : '학생 명단'} ${items.length}명을 모두 비울까요?\n이미 가입한 학생의 계정과 자료는 그대로 남습니다.${list.length === items.length ? '\n명단이 모두 비면 교육청 계정이면 누구나 학생으로 가입할 수 있게 됩니다.' : ''}`)) run(e.target, () => api.studentIdsClear(g.name ?? undefined), err); } }, g.name ? '이 분류 비우기' : '명단 비우기'),
          g.name && items.length === 0 && h('button', { class: 'btn small danger', onclick: (e) => { if (sure(`'${g.name}' 분류를 지울까요?`)) run(e.target, () => api.studentGroupRemove(g.name), err); } }, '분류 지우기')),
        g.name === '' && h('div', { class: 'acts' }, h('button', { class: 'btn small danger', onclick: (e) => { if (sure(`분류 없는 아이디 ${items.length}명을 모두 비울까요?\n이미 가입한 학생의 계정과 자료는 그대로 남습니다.`)) run(e.target, () => api.studentIdsClear(''), err); } }, '모두 비우기')),
        g.name !== '' && box, err,
        g.name !== '' && h('button', { class: 'btn small ghost', onclick: (e) => add(e.target, typedIds(box.value, dom), '적은 내용') }, '적은 아이디 넣기')),
      h('div', { class: 'scroll' }, items.map((s) => h('div', { class: 'item' },
        h('div', {}, h('b', {}, idText(s, dom || ALLOWED_DOMAIN)), h('span', {}, s.joined ? '가입함' : '아직 로그인 안 함')),
        h('button', { class: 'btn small danger', onclick: (e) => { if (sure(`${s.email} 을 학생 명단에서 뺄까요?\n이미 가입한 학생이면 계정은 그대로 남습니다.`)) run(e.target, () => api.studentIdsRemove(s.email)); } }, '빼기')))),
    ];
  };
  const hints = [
    h('p', { class: 'hint' }, 'AIEP에서 내려받은 학생 목록 엑셀을 그대로 올리면 아이디만 골라 넣습니다. 학교에서 만들어 준 구글 아이디(다른 메일 주소)도 넣을 수 있고, 명단에 있는 아이디는 교육청 계정이 아니어도 학생으로 로그인됩니다.'),
    h('p', { class: 'hint' }, '엑셀 첫 줄에 "학번"과 "이름" 칸이 있거나 아래 칸에 "아이디, 학번, 이름"으로 적으면 학번 · 이름까지 저장합니다. 그 학생은 처음 로그인할 때 아무것도 적지 않고 바로 들어옵니다.'),
  ];
  const summary = h('summary', {}, `학생 명단 ${list.length}명`, h('span', {}, list.length ? `가입 ${joined}명 · 명단에 있는 아이디만 학생으로 들어옵니다` : '비어 있어서 지금은 교육청 계정이면 누구나 학생으로 가입할 수 있습니다'));
  const outer = { class: 'panel fold', open: idsOpen, ontoggle: (e) => { if (e.target === e.currentTarget) idsOpen = e.target.open; } };
  if (!groups) return h('details', outer, summary, h('div', { class: 'pad' }, hints), inside({ name: null, domain: '' }, list));
  const rest = list.filter((s) => !groups.some((g) => g.name === s.grp));
  const sections = [...groups.map((g) => [g, list.filter((s) => s.grp === g.name)]), ...(rest.length ? [[{ name: '', domain: '' }, rest]] : [])];
  const gErr = h('p', { class: 'err', role: 'alert' });
  const gName = h('input', { maxlength: 30, placeholder: '분류 이름 (예: 회현 아이디)', 'aria-label': '새 분류 이름' });
  const gDom = h('input', { maxlength: 60, placeholder: '메일 주소 뒷부분 (예: hoehyun.ms.kr)', 'aria-label': '새 분류의 메일 주소 뒷부분' });
  return h('details', outer, summary,
    h('div', { class: 'pad' }, hints, h('p', { class: 'hint' }, '아이디는 아래 분류를 펼쳐서 넣습니다. 분류는 보기 편하게 나누는 것이고, 어느 분류에 있든 명단에 있는 아이디는 똑같이 학생으로 로그인됩니다.')),
    sections.map(([g, items]) => h('details', { class: 'fold idgroup', open: idsOpenGroups.has(g.name), ontoggle: (e) => { if (e.target !== e.currentTarget) return; if (e.target.open) idsOpenGroups.add(g.name); else idsOpenGroups.delete(g.name); } },
      h('summary', {}, `${g.name || '분류 없음'} ${items.length}명`, h('span', {}, [g.domain && '@' + g.domain, `가입 ${items.filter((s) => s.joined).length}명`].filter(Boolean).join(' · '))),
      inside(g, items))),
    h('div', { class: 'pad idgroup-new' },
      h('label', {}, '분류 추가'),
      h('div', { class: 'acts' }, gName, gDom,
        h('button', { class: 'btn small ghost', onclick: (e) => { gErr.textContent = ''; if (!gName.value.trim()) { gErr.textContent = '분류 이름을 적어 주세요.'; return; } idsOpenGroups.add(gName.value.trim()); run(e.target, () => api.studentGroupAdd(gName.value, gDom.value), gErr); } }, '분류 만들기')),
      h('p', { class: 'hint' }, '메일 주소 뒷부분을 적어 두면, 그 분류에 아이디를 적을 때 @ 뒤를 생략할 수 있고 이미 들어 있던 같은 주소의 아이디가 그 분류로 모입니다. 비워 둬도 됩니다.'),
      gErr));
}
// ── 관리자: 들어와 있는 선생님 목록. 여기서 다른 선생님을 관리자로 지정하거나 해제한다
let staffOpen = false;
function staffPanel(list, me) {
  const admins = list.filter((t) => t.role === 'admin').length;
  return h('details', { class: 'panel fold', open: staffOpen, ontoggle: (e) => { staffOpen = e.target.open; } },
    h('summary', {}, `들어온 선생님 ${list.length}명`, h('span', {}, `관리자 ${admins}명 · 관리자 권한을 나눌 수 있습니다`)),
    list.map((t) => {
      const isAdmin = t.role === 'admin', self = t.id === 'me' || t.id === me.id;
      const ask = isAdmin ? `${t.name} 님의 관리자 권한을 해제할까요?${self ? '\n해제하면 이 화면의 관리 기능을 더는 쓸 수 없습니다.' : ''}`
        : `${t.name} 님을 관리자로 지정할까요?\n관리자는 선생님 승인 · 명단 · 관리자 지정과 다이나미스 코디네이터 일을 모두 할 수 있습니다.`;
      // 방 관리자 역할: 총 관리자가 준다. 서버에 0004_clubs.sql 을 실행하기 전에는 roles 가 없어 버튼을 숨긴다
      const has = (key) => (t.roles ?? []).includes(key);
      return h('div', { class: 'item' },
        h('div', {}, h('b', {}, t.name), t.duty && ` · ${t.duty}`, ' ', isAdmin && h('span', { class: 'tag' }, '관리자'),
          ROOM_ROLES.map(([key, label]) => has(key) && !isAdmin && h('span', { class: 'tag' }, label)),
          h('span', {}, t.email + (self ? ' · 나' : ''))),
        h('div', { class: 'acts' },
          ROOM_ROLES.map(([key, label, about]) => t.roles && !isAdmin && h('button', { class: 'btn small ' + (has(key) ? 'danger' : 'ghost'), onclick: (e) => {
            if (sure(has(key) ? `${t.name} 님의 ${label} 역할을 거둘까요?` : `${t.name} 님을 ${label}로 지정할까요?\n${about}`)) run(e.target, () => api.setRole(t.id, key, !has(key)));
          } }, has(key) ? `${label} 해제` : `${label} 지정`)),
          h('button', { class: 'btn small ' + (isAdmin ? 'danger' : 'ghost'), onclick: (e) => { if (sure(ask)) run(e.target, () => api.setAdmin(t.id, !isAdmin)); } }, isAdmin ? '관리자 해제' : '관리자로 지정')));
    }));
}

// ── 첫 화면: 방 카드
const canEnter = (room, me) => room.who === 'all' || me.kind === 'teacher';
const AIEP_URL = 'https://ai.jbedu.kr/';
let ordering = null;   // 관리자가 방 순서 · 중요 표시를 바꾸는 중이면 { order: [방 id], hot: [중요한 방 id] }
async function homeView(me) {
  const admin = me.kind === 'teacher' && me.role === 'admin';
  const waiting = admin ? await api.pendingTeachers() : [];
  // 서버에 0003_admins.sql 을 아직 실행하지 않았으면 목록을 못 받는다. 그때는 이 칸만 빼고 나머지는 그대로 보여 준다
  const staff = admin ? await api.staffList().catch(() => null) : null;
  const ids = admin ? await api.studentIds().catch(() => null) : null;   // 0005_student_ids.sql 실행 전에는 이 칸을 숨긴다
  const idGroups = ids ? await api.studentGroups().catch(() => null) : null;   // 0022_id_groups.sql 실행 전에는 분류 없이 보여 준다
  const today = new Date().toLocaleDateString('ko-KR', { year: 'numeric', month: 'long', day: 'numeric', weekday: 'long' });
  // 새 소식: 새로 올라온 알림 · 서명할 성적확인서. 누르면 그 방으로 가고 사라진다 (7일이 지나도 사라진다)
  const news = await newsFor(me).catch(() => []);
  // 방 순서와 중요 표시: 관리자가 정해 둔 대로. 순서에 없는 방은 기본 순서로 뒤에 붙는다
  const set = await api.roomOrder().catch(() => ({})), saved = Array.isArray(set?.order) ? set.order : [], hot = Array.isArray(set?.hot) ? set.hot : [];
  const sorted = (list) => { const rank = (r) => { const i = list.indexOf(r.id); return i < 0 ? 1000 + ROOMS.indexOf(r) : i; }; return [...ROOMS].sort((a, b) => rank(a) - rank(b)); };
  const move = (id, by) => { const o = ordering.order, i = o.indexOf(id), j = i + by; if (j < 0 || j >= o.length) return; [o[i], o[j]] = [o[j], o[i]]; draw(); };
  const mark = (id) => { ordering.hot = ordering.hot.includes(id) ? ordering.hot.filter((x) => x !== id) : [...ordering.hot, id]; draw(); };
  const seeNews = (x) => { markSeen(me, [x.id]); if (x.post) sessionStorage.setItem('nb_jump', x.post); if (x.tab) sessionStorage.setItem('sg_tab', x.tab); };
  return frame(me,
    h('section', { class: 'hero' },
      h('p', { class: 'date' }, today),
      h('h1', {}, me.name ? `${me.name}${me.kind === 'student' ? '' : ' 선생님'},` : '안녕하세요,', h('br'), '어디로 갈까요?'),
      h('a', { class: 'btn ghost aiep', href: AIEP_URL, target: '_blank', rel: 'noopener' }, 'AIEP 열기 ↗')),
    news.length > 0 && h('section', { class: 'news', 'aria-label': '새 소식' },
      h('div', { class: 'news-head' }, h('b', {}, `🔔 새 소식 ${news.length}건`),
        h('button', { class: 'link', onclick: () => { markSeen(me, news.map((x) => x.id)); document.querySelector('.news')?.remove(); } }, '모두 확인')),
      news.slice(0, 8).map((x) => h('a', { class: 'news-item', href: '#/room/' + x.room, onclick: () => seeNews(x) },
        h('span', { class: 'news-ico' }, x.icon), h('span', { class: 'news-txt' }, h('small', {}, x.label), h('b', {}, x.title), h('span', {}, x.sub)), h('span', { class: 'news-new' }, 'NEW'))),
      news.length > 8 && h('p', { class: 'muted' }, `외 ${news.length - 8}건은 학생 알림판에서 볼 수 있습니다.`)),
    admin && h('p', { class: 'section' }, `승인을 기다리는 선생님 ${waiting.length}명`),
    admin && h('div', { class: 'panel' },
      waiting.length === 0 ? h('div', { class: 'empty' }, '기다리는 신청이 없습니다.') : waiting.map((w) => h('div', { class: 'item' },
        h('div', {}, h('b', {}, w.name), ` · ${w.duty}`, h('span', {}, `${w.email} · ${w.at ?? ''}`)),
        h('div', { class: 'acts' },
          h('button', { class: 'btn small', onclick: (e) => run(e.target, () => api.decideTeacher(w.id, true)) }, '승인'),
          h('button', { class: 'btn small danger', onclick: (e) => { if (sure(`${w.name} 님의 신청을 거절할까요?`)) run(e.target, () => api.decideTeacher(w.id, false)); } }, '거절'))))),
    admin && rosterPanel(await api.allowedList()),
    staff && staffPanel(staff, me),
    ids && studentPanel(ids, idGroups),
    h('div', { class: 'section roomsbar' }, h('span', {}, ordering ? '방 순서 · 중요 표시 바꾸기 — 바꾼 뒤 저장해 주세요' : '방'),
      admin && (ordering
        ? h('span', { class: 'acts' },
            h('button', { class: 'btn small', onclick: (e) => run(e.target, async () => { await api.roomOrderSet(ordering); ordering = null; }) }, '저장'),
            h('button', { class: 'btn small ghost', onclick: () => { ordering = null; draw(); } }, '취소'))
        : h('button', { class: 'link', onclick: () => { ordering = { order: sorted(saved).map((r) => r.id), hot: [...hot] }; draw(); } }, '방 순서 · 중요 표시 바꾸기'))),
    ordering
      ? h('section', { class: 'rooms' }, sorted(ordering.order).map((r, i) => h('div', { class: 'room moving' + (ordering.hot.includes(r.id) ? ' hot' : '') },
          h('h3', {}, `${i + 1}. ${r.name}`, r.sub && h('small', {}, r.sub)),
          h('p', {}, r.who === 'all' ? '선생님 · 학생' : '선생님만'),
          h('div', { class: 'foot' },
            h('button', { class: 'btn small ghost', disabled: i === 0, 'aria-label': `${r.name} 앞으로`, onclick: () => move(r.id, -1) }, '← 앞'),
            h('button', { class: 'btn small ghost', disabled: i === ROOMS.length - 1, 'aria-label': `${r.name} 뒤로`, onclick: () => move(r.id, 1) }, '뒤 →'),
            h('button', { class: 'btn small ' + (ordering.hot.includes(r.id) ? '' : 'ghost'), onclick: () => mark(r.id) }, ordering.hot.includes(r.id) ? '⭐ 중요' : '☆ 중요 표시')))))
      : h('section', { class: 'rooms' }, sorted(saved).filter((r) => canEnter(r, me)).map((r) => h('a', { class: 'room' + (hot.includes(r.id) ? ' hot' : ''), href: '#/room/' + r.id },
          h('h3', {}, r.name, r.sub && h('small', {}, r.sub)),
          h('p', {}, r.desc),
          h('div', { class: 'foot' },
            hot.includes(r.id) && h('span', { class: 'tag hot' }, '⭐ 중요'),
            h('span', { class: 'tag gray' }, r.tag ?? { link: '기존 사이트로 연결', soon: '준비 중', app: '사용 가능' }[r.state]),
            me.kind === 'teacher' && r.who === 'all' && h('span', { class: 'tag gray' }, '학생도 사용'))))),
    installBox());
}

// ── 방 안 (지금은 자리만)
function roomView(me, room) {
  if (room.state === 'app') return frame(me,
    h('a', { class: 'back', href: '#/' }, '← 첫 화면'),
    h('div', { class: 'roomhead' },
      h('h1', {}, room.name),
      room.url && h('a', { class: 'link', href: room.url, target: '_blank', rel: 'noopener' }, '올해 자료가 있는 기존 사이트 열기')),
    h('div', { class: 'dy', id: 'room' }));
  return frame(me,
    h('a', { class: 'back', href: '#/' }, '← 첫 화면'),
    h('section', { class: 'hero', style: 'padding-top:24px' }, h('h1', {}, room.name, room.sub ? ` (${room.sub})` : '')),
    h('div', { class: 'place' },
      h('p', {}, room.state === 'link' ? room.note : '이 방은 자리만 준비해 두었습니다. 자료가 정해지면 여기에 화면을 넣습니다.'),
      room.state === 'link' && h('a', { class: 'btn', href: room.url, target: '_blank', rel: 'noopener' }, '지금 쓰는 사이트 열기')));
}

async function draw() {
  // 방과후 출석 링크(#/att/토큰): 강사가 로그인 없이 여는 화면
  //   강사용 페이지(#/att): 링크 하나로 들어와 프로그램을 고르고 확인 번호를 넣는다
  const att = /^#\/att(?:\/([A-Za-z0-9]{32,}))?\/?$/.exec(location.hash);
  if (att) {
    app.replaceChildren(...frame({ kind: 'none' }, h('div', { class: 'dy', id: 'room' })).filter(Boolean));
    const room = document.getElementById('room');
    return att[1] ? mountAttend(room, att[1]) : mountAttendEntry(room);
  }
  // 로그인 없이 성적확인서에 서명하는 화면(#/sign/성적확인서 id): 학번 + 개인 확인번호로 연다
  const guest = /^#\/sign\/([\w-]{6,40})\/?$/.exec(location.hash);
  if (guest && !sessionStorage.getItem('gr_kiosk')) {
    app.replaceChildren(...frame({ kind: 'none' }, h('div', { class: 'dy', id: 'room' })).filter(Boolean));
    return mountGuest(document.getElementById('room'), guest[1]);
  }
  // 교실 서명받기 중에는 다른 화면으로 가지 못하게 한다 (선생님이 정한 숫자를 넣어 끝내야 풀린다)
  if (sessionStorage.getItem('gr_kiosk') && location.hash !== '#/room/grades') { location.hash = '#/room/grades'; return; }
  // 보호자가 로그인 없이 가정통신문 · 동의서에 서명하는 화면(#/form/열쇠)
  const form = /^#\/form\/(\w{32,80})\/?$/.exec(location.hash);
  if (form && !sessionStorage.getItem('gr_kiosk')) {
    app.replaceChildren(...frame({ kind: 'none' }, h('div', { class: 'dy', id: 'room' })).filter(Boolean));
    return mountLetters(document.getElementById('room'), { kind: 'none' }, form[1]);
  }
  // 가정통신문 · 동의서 하나로 바로 가는 주소(#/letter/문서 id): 단톡방에 올린 링크. 로그인한 뒤 그 문서가 바로 열린다
  const letter = /^#\/letter\/([\w-]{6,40})\/?$/.exec(location.hash);
  if (letter) { sessionStorage.setItem('sg_tab', 'letters'); sessionStorage.setItem('lt_jump', letter[1]); location.hash = '#/room/grades'; return; }
  let me;
  try { me = await api.whoami(); } catch (e) { me = { kind: 'none' }; console.warn(e); }
  // 방 주소(예: 성적 확인 QR)로 들어왔는데 아직 로그인 전이면, 로그인을 마친 뒤 그 방으로 바로 데려간다
  const ready = me.kind === 'teacher' || me.kind === 'student', next = sessionStorage.getItem('sr_next');
  if (me.kind === 'none' && /^#\/room\/\w+$/.test(location.hash)) sessionStorage.setItem('sr_next', location.hash);
  else if (ready && next) { sessionStorage.removeItem('sr_next'); if (location.hash !== next) { location.hash = next; return; } }
  let view, room;
  if (me.kind === 'none') view = loginView(me);
  else if (me.kind === 'new') view = joinView(me);
  else if (me.kind === 'pending' || me.kind === 'rejected') view = waitView(me);
  else {
    room = ROOMS.find((r) => location.hash === '#/room/' + r.id && canEnter(r, me));
    view = room ? roomView(me, room) : await homeView(me);
  }
  app.replaceChildren(...view.filter(Boolean));
  const mount = { dynamis: mountDynamis, club: mountClub, files: mountFiles, afterschool: mountAfter, grades: mountSign, notice: mountNotice }[room?.id];
  if (mount) mount(document.getElementById('room'), me);
}
addEventListener('hashchange', () => { draw(); scrollTo(0, 0); });
draw();
