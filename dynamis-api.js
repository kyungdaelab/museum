// 다이나미스의 자료를 읽고 쓰는 곳. 화면(dynamis.js)은 여기 함수만 부른다.
//   연습 모드: 이 브라우저에만 저장 (예시 단원 · 예시 학생 포함)
//   실제 서버: db/0002_dynamis.sql 의 dy_… 함수
// 계획서 · 성찰은 원본 시트와 같은 한글 항목 이름을 그대로 쓴다 (나중에 올해 자료를 옮기기 쉽도록).
import { DEMO, rpc } from './api.js';

const KEY = 'sr_dynamis';
// 올해(2026학년도 2학기) 교과 메뉴를 예시로 넣어 둔다. 지도교사는 비워 둠
const SEED = [
  ['1학년', '국어', '지구를 지켜라', '옹호', '10월 1주~11월 2주', '멸종위기종 해결 방안 주장하는 글 · 캠페인송 가사'],
  ['1학년', '영어', 'Only One Earth', '옹호', '9월 4주~10월 4주', '멸종위기종 주장 말하기 · 세계 친구 대상 온라인 캠페인'],
  ['1학년', '사회', '함께 사는 공간, 함께 지는 책임', '옹호·직접', '9월 2주~10월 3주', '학교 공적 공간 문제 분석 · 캠페인 기획·실행'],
  ['1학년', '도덕', '옳고 그름의 분별', '옹호', '9월 3주~10월 2주', '학교생활 속 옳고 그름의 기준 세우기'],
  ['1학년', '수학', '자료의 정리와 해석', '연구', '10월 3주~10월 4주', '공공 공간을 돌아보는 통계 포스터'],
  ['1학년', '과학', '생물 다양성', '옹호', '9월 2주~9월 4주', '멸종위기종 도감 · 캠페인 포스터·홍보물'],
  ['1학년', '음악', '캠페인 송 창작', '옹호', '10월 1주~10월 4주', '개사·모둠 연주 · 환경 캠페인에서 부르기'],
  ['1학년', '음악', '책임 있는 행동 캠페인 영상', '옹호', '11월 1주~12월 4주', '우리의 문제를 극으로 만든 캠페인 영상'],
  ['2학년', '국어', '학문적 정직성이란?', '간접', '11월 3주~12월 4주', 'AI 활용·출처 표기 가이드 글 쓰기'],
  ['2학년', '국어', '지구를 지키는 윤리적 소비', '옹호', '10월 1주~11월 2주', '윤리적 소비 공익 광고 만들기'],
  ['2학년', '영어', 'We Look Funny but Taste Great!', '옹호', '9월 1주~10월 2주', '못난이 농산물 홍보 인포그래픽'],
  ['2학년', '수학', '사각형의 성질', '간접', '10월 1주~10월 4주', '주변 사각형을 찾아 더 나은 형태로 디자인'],
  ['2학년', '역사', '조선사회의 변동', '간접', '10월 1주~11월 2주', '사회·문화 변화 조사 · 역스타그램'],
  ['2학년', '과학', '식물과 에너지', '옹호', '9월 3주~10월 3주', '광합성 실험 · 기후 캠페인 자료'],
  ['2학년', '음악', '1.5℃ 캠페인', '옹호', '8월 3주~12월 4주', 'AI와 함께 환경 캠페인송·뮤직비디오'],
  ['2학년', '기술·가정', '지구를 지키는 나의 소비생활', '옹호', '8월 4주~9월 4주', '소비습관 분석 · 합리적 소비 실천'],
  ['3학년', '사회', '환경 문제와 지속 가능한 환경', '옹호·연구', '10월 3주~11월 2주', '기후 변화 원인과 해결 방안 마련'],
  ['3학년', '수학', '통계', '연구', '10월 1주~11월 2주', '평균의 한계, 분산·표준편차로 문제 분석'],
  ['3학년', '음악', '환경뮤비 창작', '옹호', '11월 1주~12월 4주', '환경음악회 조사 · 음악 영상 창작'],
];

function seed() {
  const menu = SEED.map((m, i) => ({ id: 'M' + String(i + 1).padStart(2, '0'), grade: m[0], subject: m[1], unit: m[2], type: m[3], when: m[4], desc: m[5], teacherId: null, teacher: '' }));
  return {
    menu,
    students: [{ id: 's1', name: '김하늘', grade: '1학년', cls: '2' }, { id: 's2', name: '이바다', grade: '1학년', cls: '1' }, { id: 's3', name: '최민수', grade: '2학년', cls: '3' }],
    plans: [
      { id: 'P1', sid: 's1', '제출일시': '2027-04-05 13:20', '이름': '김하늘', '학년': '1학년', '반': '2', '메뉴id': 'M01', '선택 단원': '국어 | 지구를 지켜라', '활동명': '멸종위기종 캠페인송 부르기', '활동 형태': '모둠', '봉사 유형': '옹호 활동',
        '예정 시작일': '2027-04-12', '예정 종료일': '2027-05-06', '예정 시간': '6', '발견한 필요': '친구들이 우리 지역 멸종위기종을 잘 모름', '활동 계획': '가사 쓰기 → 연습 → 점심시간 공연',
        '목표 학습 성과': '⑤ 다른 사람과 협력하기, ⑦ 행동의 윤리적 의미 생각하기', '성과 달성 계획': '역할 분담표 작성', '상태': '승인', '교사 코멘트': '가사에 조사한 사실을 한 줄 넣어 보세요', '확인일': '2027-04-06' },
      { id: 'P2', sid: 's2', '제출일시': '2027-04-07 09:10', '이름': '이바다', '학년': '1학년', '반': '1', '메뉴id': 'M03', '선택 단원': '사회 | 함께 사는 공간, 함께 지는 책임', '활동명': '복도 공간 약속 캠페인', '활동 형태': '짝', '봉사 유형': '옹호 활동',
        '예정 시작일': '2027-04-13', '예정 종료일': '2027-04-23', '예정 시간': '4', '발견한 필요': '쉬는 시간 복도 소음', '활동 계획': '설문 → 약속 포스터 → 게시',
        '목표 학습 성과': '③ 스스로 시작한 활동을 논의·평가·계획', '성과 달성 계획': '설문 결과로 계획 수정', '상태': '대기', '교사 코멘트': '', '확인일': '' },
    ],
    refl: [
      { id: 'R1', sid: 's1', '계획id': 'P1', '제출일시': '2027-05-08 16:00', '이름': '김하늘', '학년': '1학년', '실제 시간': '7', '활동 요약': '모둠이 캠페인송을 만들어 점심시간에 두 번 공연', '달성 학습 성과(학생)': '⑤ 다른 사람과 협력하기',
        '성과별 성찰': '⑤ 역할을 나눠 가사와 연주를 맡았다', '미달성 성과': '', '어려움과 해결': '연습 시간 부족 → 방과후 연습', '도움과 윤리': '친구들이 멸종위기종을 알게 됨', '다시 한다면': '공연 후 설문', '증빙 링크': '', 'AI 사용 기록': '없음',
        '확인 학습 성과(교사)': '', '관찰 방식': '', '인정 시간': '', '교사 코멘트': '', '면담 3회': '', '서명 양식': '', '교사 확인일': '', '최종 인정': '', '인정일': '' },
    ],
  };
}
const load = () => JSON.parse(localStorage.getItem(KEY) || 'null') ?? seed();
const save = (s) => localStorage.setItem(KEY, JSON.stringify(s));
const pad = (n) => String(n).padStart(2, '0');
const stamp = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const now = () => { const d = new Date(); return `${stamp(d)} ${pad(d.getHours())}:${pad(d.getMinutes())}`; };
const fail = (m) => { throw new Error(m); };

// 학번에서 학년 · 반을 읽는다 (예: 20315 → 2학년 3반 15번)
const fromCode = (code = '') => ({ grade: code.charAt(0) + '학년', cls: String(Number(code.slice(1, -2)) || 1) });
// 연습 모드에서 지금 사람: 학생 / 관리자(=코디네이터) / 그 밖의 선생님
function who(me) {
  if (me.kind === 'student') return { role: 'student', id: 'me', name: me.name, ...fromCode(me.code) };
  return { role: me.role === 'admin' ? 'coord' : 'teacher', id: 't-me', name: me.name, grade: '', cls: '' };
}
const mine = (s, w) => (p) => w.role === 'coord' || s.menu.find((m) => m.id === p['메뉴id'])?.teacherId === w.id;

const demo = {
  async boot(me) {
    const w = who(me), s = load();
    return { me: w, menu: s.menu, teachers: w.role === 'coord' ? [{ id: 't-me', name: me.name }, { id: 't2', name: '김국어' }, { id: 't3', name: '박사회' }] : [] };
  },
  async my() { const s = load(); return { plans: s.plans.filter((p) => p.sid === 'me'), refl: s.refl.filter((r) => r.sid === 'me') }; },
  async submitPlan(me, f) {
    const w = who(me), s = load(); if (w.role !== 'student') fail('학생만 제출할 수 있습니다.');
    const m = s.menu.find((x) => x.id === f.menuId) ?? fail('단원을 선택하세요.');
    if (m.grade !== w.grade) fail('자기 학년의 메뉴만 선택할 수 있습니다.');
    const base = { ...f.data, sid: 'me', '이름': w.name, '학년': w.grade, '반': w.cls, '메뉴id': m.id, '선택 단원': m.subject + ' | ' + m.unit, '상태': '대기', '제출일시': now() };
    if (f.id) {
      const p = s.plans.find((x) => x.id === f.id && x.sid === 'me') ?? fail('수정할 계획서를 찾을 수 없습니다.');
      if (p['상태'] === '승인') fail('승인된 계획서는 수정할 수 없습니다. 지도교사에게 문의하세요.');
      Object.assign(p, base);
    } else s.plans.push({ id: 'P' + Date.now(), '교사 코멘트': '', '확인일': '', ...base });
    save(s);
  },
  async submitRefl(me, f) {
    const w = who(me), s = load();
    const p = s.plans.find((x) => x.id === f.planId && x.sid === 'me') ?? fail('계획서를 찾을 수 없습니다.');
    if (p['상태'] !== '승인') fail('승인된 계획서에 대해서만 성찰을 제출할 수 있습니다.');
    const o = { ...f.data, sid: 'me', '계획id': p.id, '이름': w.name, '학년': w.grade, '제출일시': now() };
    const ex = s.refl.find((r) => r['계획id'] === p.id);
    if (ex) { if (ex['최종 인정'] === '예') fail('최종 인정된 성찰은 수정할 수 없습니다.'); Object.assign(ex, o); }
    else s.refl.push({ id: 'R' + Date.now(), '교사 확인일': '', '최종 인정': '', '인정일': '', ...o });
    save(s);
  },
  async teacher(me) {
    const w = who(me), s = load(); if (w.role === 'student') fail('교사만 볼 수 있습니다.');
    const plans = s.plans.filter(mine(s, w)), ids = plans.map((p) => p.id);
    return { plans, refl: s.refl.filter((r) => ids.includes(r['계획id'])) };
  },
  async reviewPlan(me, id, status, comment) {
    const w = who(me), s = load(), p = s.plans.find((x) => x.id === id) ?? fail('계획서를 찾을 수 없습니다.');
    if (w.role === 'student' || !mine(s, w)(p)) fail('담당 학생이 아닙니다.');
    Object.assign(p, { '상태': status, '교사 코멘트': comment || '', '확인일': stamp() }); save(s);
  },
  async reviewRefl(me, id, review) {
    const w = who(me), s = load(), r = s.refl.find((x) => x.id === id) ?? fail('성찰을 찾을 수 없습니다.');
    const p = s.plans.find((x) => x.id === r['계획id']);
    if (w.role === 'student' || !p || !mine(s, w)(p)) fail('담당 학생이 아닙니다.');
    Object.assign(r, review, { '교사 확인일': stamp() }); save(s);
  },
  async dashboard(me) {
    const w = who(me), s = load(); if (w.role !== 'coord') fail('코디네이터만 볼 수 있습니다.');
    const mePlan = s.plans.find((p) => p.sid === 'me');     // 연습 중에 학생으로 낸 것이 있으면 명단에 함께 보여 준다
    const students = mePlan ? [...s.students, { id: 'me', name: mePlan['이름'], grade: mePlan['학년'], cls: mePlan['반'] }] : s.students;
    return { students, plans: s.plans, refl: s.refl };
  },
  async finalize(me, id, on) {
    const w = who(me), s = load(); if (w.role !== 'coord') fail('코디네이터만 할 수 있습니다.');
    const r = s.refl.find((x) => x.id === id) ?? fail('성찰을 찾을 수 없습니다.');
    Object.assign(r, { '최종 인정': on ? '예' : '', '인정일': on ? stamp() : '' }); save(s);
  },
  async saveMenu(me, item) {
    const w = who(me), s = load(); if (w.role !== 'coord') fail('코디네이터만 할 수 있습니다.');
    const teacher = (await demo.boot(me)).teachers.find((t) => t.id === item.teacherId)?.name ?? '';
    const row = { ...item, teacher };
    const i = s.menu.findIndex((m) => m.id === item.id);
    if (i >= 0) s.menu[i] = row; else s.menu.push({ ...row, id: 'M' + Date.now() });
    save(s);
  },
  async deleteMenu(me, id) {
    const w = who(me), s = load(); if (w.role !== 'coord') fail('코디네이터만 할 수 있습니다.');
    if (s.plans.some((p) => p['메뉴id'] === id)) fail('이미 계획서가 제출된 단원은 지울 수 없습니다.');
    s.menu = s.menu.filter((m) => m.id !== id); save(s);
  },
};

// 실제 서버: 누구인지는 서버가 로그인으로 판단하므로 me 는 쓰지 않는다
const real = {
  boot: () => rpc('dy_boot'),
  my: () => rpc('dy_my'),
  submitPlan: (_, f) => rpc('dy_submit_plan', { p_id: f.id, p_menu: f.menuId, p_data: f.data }),
  submitRefl: (_, f) => rpc('dy_submit_refl', { p_plan: f.planId, p_data: f.data }),
  teacher: () => rpc('dy_teacher'),
  reviewPlan: (_, id, status, comment) => rpc('dy_review_plan', { p_id: id, p_status: status, p_comment: comment || '' }),
  reviewRefl: (_, id, review) => rpc('dy_review_refl', { p_id: id, p_review: review }),
  dashboard: () => rpc('dy_dashboard'),
  finalize: (_, id, on) => rpc('dy_finalize', { p_id: id, p_on: on }),
  saveMenu: (_, item) => rpc('dy_save_menu', { p: item }),
  deleteMenu: (_, id) => rpc('dy_delete_menu', { p_id: id }),
};

export const dy = DEMO ? demo : real;
