// 교무실 안의 방 목록. 방을 더하거나 바꿀 때는 여기 한 줄만 고치면 첫 화면 카드가 따라 바뀐다.
//   who  : 누가 들어갈 수 있는지 — 'teacher'(선생님만) 또는 'all'(선생님 · 학생)
//   state: 'link'(지금은 기존 사이트로 연결) · 'soon'(자리만 준비) · 'app'(교무실 안에 새로 만든 화면)
//   url  : 지금 쓰는 기존 사이트 주소
export const ROOMS = [
  { id: 'files', name: '온라인 교무실', who: 'teacher', state: 'app', tag: '선생님 전용', desc: '학사 · 업무 자료와 IB 자료' },
  {
    id: 'atlas', name: '회현 아틀라스', who: 'teacher', state: 'link',
    desc: '단원 계획서와 평가 달력',
    url: 'https://school-app-rose-nine.vercel.app',
    note: '내년용 새 아틀라스를 이 자리에 넣을 예정입니다. 그때까지는 지금 쓰는 사이트로 연결합니다.',
  },
  {
    id: 'dynamis', name: '회현 다이나미스', who: 'all', state: 'app', tag: '내년용 시험판',
    desc: '봉사활동(SA) 계획과 성찰',
    url: 'https://script.google.com/a/macros/ai.jbedu.kr/s/AKfycbwf87XNE4AKE6-Q4OiOCGvyUa85SpulnezaW2vB_b1Ey-negC9JBClj310kC1ey_DnY/exec',
    note: '올해 자료는 지금 쓰는 사이트에 그대로 있습니다.',
  },
  {
    id: 'atelier', name: '수업 아틀리에', who: 'all', state: 'link', tag: '수업 공간으로 연결',
    desc: '과제 · 제출 · 가상미술관',
    url: 'https://kyungdaelab.github.io/',
    note: '수업 아틀리에는 수업 공간 사이트에 있습니다. 그쪽에서 "구글 로그인"을 한 번 누르면 여기서 쓰는 것과 같은 구글 계정으로 들어갑니다.',
  },
  { id: 'notice', name: '학생 알림판', who: 'all', state: 'app', tag: '교과별 게시판', desc: '공지 · 수행평가 기간 · TSC · 선생님이 올린 자료' },
  { id: 'grades', name: '확인 · 서명', who: 'all', state: 'app', tag: '성적확인서 · 가정통신문', desc: '성적확인서와 가정통신문 · 동의서를 확인하고 서명' },
  { id: 'health', name: '보건실', who: 'teacher', state: 'soon', desc: '자료를 받는 대로 꾸밉니다' },
  { id: 'library', name: '도서실', who: 'teacher', state: 'soon', desc: '자료를 받는 대로 꾸밉니다' },
  { id: 'afterschool', name: '자율동아리', sub: '방과후', who: 'teacher', state: 'app', tag: '방과후관리자', desc: '프로그램 · 학생 명단 · 출석부' },
  { id: 'club', name: '창체동아리', who: 'all', state: 'app', tag: '동아리 신청', desc: '새 동아리 만들기와 신청' },
];
