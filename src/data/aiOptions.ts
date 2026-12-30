/** AI로 맞추기에서 고를 수 있는 것들. 화면과 서버가 함께 쓴다. AI에게 전하는 설명은 server/recommend.ts에 있다. */
export const MOODS = ['맛있게 먹기', '조용히 쉬기', '특별한 날', '많이 걷기', '사진 남기기', '신나게 놀기', '로맨틱하게', '새로운 경험'];
export const BUDGETS = ['5만원 이하', '5~10만원', '10만원 이상'];
export const LONGS = ['2~3시간', '반나절', '하루 종일'];
export const TIMES = ['점심', '오후', '저녁'];
export const EATS = ['한식', '양식', '일식', '중식', '고기', '해산물', '분식', '디저트'];
export const PLAYS = ['전시', '영화', '쇼핑', '산책', '야경', '방탈출', '보드게임', '네컷'];
export const MUSTS = ['많이 안 걷기', '줄 안 서기', '실내로만', '역에서 가까이', '주차 가능', '예약 가능'];

/** 빈 값은 안 고른 것이고, 그건 AI가 정한다. */
export interface AiPicks {
  moods: string[];
  budget: string;
  long: string;
  time: string;
  eats: string[];
  plays: string[];
  musts: string[];
}

export const FIRST_PICKS: AiPicks = { moods: ['조용히 쉬기'], budget: '5~10만원', long: '', time: '', eats: [], plays: [], musts: [] };

/** 저장해 둔 값이나 밖에서 온 값에서 지금 있는 항목만 남긴다. */
export function toPicks(raw: unknown): AiPicks {
  const v = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const many = (key: string, options: string[]) => {
    const list = v[key];
    return Array.isArray(list) ? options.filter((o) => list.includes(o)) : [];
  };
  const one = (key: string, options: string[]) => options.find((o) => o === v[key]) ?? '';
  return {
    moods: many('moods', MOODS),
    budget: one('budget', BUDGETS) || FIRST_PICKS.budget,
    long: one('long', LONGS),
    time: one('time', TIMES),
    eats: many('eats', EATS),
    plays: many('plays', PLAYS),
    musts: many('musts', MUSTS),
  };
}

/**
 * AI가 고를 수 있는 장소 종류. 앞에 동네 이름만 붙이면 카카오맵에서 결과가 나오는 말만 둔다.
 * "대형 디저트 카페"처럼 꾸미는 말이 붙으면 결과가 하나도 나오지 않는다.
 */
export const SEARCH_KINDS = {
  맛집: [
    '한식', '양식', '일식', '중식', '고기', '해산물', '분식', '파스타', '피자', '스테이크', '브런치', '초밥', '라멘', '돈까스', '샤브샤브',
    '칼국수', '국밥', '삼겹살', '곱창', '떡볶이', '마라탕', '쌀국수', '태국음식', '인도음식', '이자카야', '와인바',
  ],
  카페: ['카페', '디저트카페', '베이커리', '한옥카페', '북카페', '찻집'],
  즐길거리: [
    '미술관', '박물관', '전시관', '영화관', '쇼핑몰', '소품샵', '서점', '공원', '전망대', '방탈출카페', '보드게임카페', '셀프사진관', '공방',
    '만화카페', '볼링장', '노래방', '오락실', '전통시장', '식물원', '아쿠아리움',
  ],
} as const;
