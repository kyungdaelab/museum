// "확인 · 서명" 방 — 서명을 받는 일을 한곳에 모은다
//   성적확인서        : grades.js (성적을 보고 서명. 로그인 · 개인 확인번호 · 교실에서 선생님 기기로)
//   가정통신문 · 동의서: letters.js (선생님이 올린 문서 위에 서명 · 동그라미 · 글씨를 쓰고 낸다)
import { mountGrades } from './grades.js';
import { mountLetters } from './letters.js';

const TABS = [['grades', '성적확인서', mountGrades], ['letters', '가정통신문 · 동의서', mountLetters]];

export function mountSign(root, me) {
  // 교실 서명받기 중에는 성적확인서만 보여 준다
  let tab = sessionStorage.getItem('gr_kiosk') ? 'grades' : sessionStorage.getItem('sg_tab') || 'grades';
  root.innerHTML = `<div class="sg-tabs" role="tablist">${TABS.map(([id, name]) => `<button class="sg-tab" role="tab" data-tab="${id}">${name}</button>`).join('')}</div><div class="dy" id="sg_body"></div>`;
  const open = (id) => {
    tab = TABS.some((t) => t[0] === id) ? id : 'grades'; sessionStorage.setItem('sg_tab', tab);
    for (const b of root.querySelectorAll('.sg-tab')) { b.classList.toggle('on', b.dataset.tab === tab); b.setAttribute('aria-selected', b.dataset.tab === tab); }
    const body = document.createElement('div'); body.className = 'dy'; body.id = 'sg_body';   // 방을 바꿀 때마다 새 칸에 넣어, 앞 방의 누름 처리가 남지 않게 한다
    root.querySelector('#sg_body').replaceWith(body);
    TABS.find((t) => t[0] === tab)[2](body, me);
  };
  root.querySelector('.sg-tabs').onclick = (e) => { const b = e.target.closest('[data-tab]'); if (b && b.dataset.tab !== tab) open(b.dataset.tab); };
  open(tab);
}
