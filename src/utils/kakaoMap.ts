/** 카카오맵이 업종으로 알아듣지 못하는 꾸미는 말. 예전에 AI가 만들어 둔 일정에 남아 있다. */
const FLUFF = new Set(['대형', '감성', '아늑한', '조용한', '포근한', '따뜻한', '예쁜', '유명', '인기', '고급', '로맨틱', '로맨틱한', '실내', '야경']);

/** 카카오맵 검색 결과를 여는 주소. API 키 없이 쓸 수 있고 PC와 모바일을 알아서 구분한다. */
export function kakaoMapSearchUrl(query: string): string {
  const words = query.trim().split(/\s+/);
  const plain = words.filter((word, i) => i === 0 || i === words.length - 1 || !FLUFF.has(word));
  return `https://map.kakao.com/link/search/${encodeURIComponent(plain.join(' '))}`;
}
