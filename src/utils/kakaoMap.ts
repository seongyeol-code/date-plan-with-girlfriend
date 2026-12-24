/** 카카오맵 검색 결과를 여는 주소. API 키 없이 쓸 수 있고 PC와 모바일을 알아서 구분한다. */
export function kakaoMapSearchUrl(query: string): string {
  return `https://map.kakao.com/link/search/${encodeURIComponent(query.trim())}`;
}
