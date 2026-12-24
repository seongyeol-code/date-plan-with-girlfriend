import type { SettingType, WeatherCondition } from '../types';

/** 코스에 정해 둔 한 줄(hook)이 없을 때 */
export const DEFAULT_HEADLINE = '오늘 데이트 ㄱ?';

/** 날씨와 실내외에 따라 나오는 문구. 여기 글만 고치면 화면에 바로 바뀐다. 두 줄 안에 들어가게 15자까지만 쓴다. */
export const WEATHER_HEADLINES: Record<WeatherCondition, Record<SettingType, string[]>> = {
  sunny: {
    outdoor: ['야외 데이트 ㄱ?', '날씨 좋은데 나갈까?', '밖에서 놀까?'],
    hybrid: ['날씨 좋은데 나갈까?', '오늘은 신나게 놀까?'],
    indoor: ['실내 데이트 ㄱ?'],
  },
  cloudy: {
    outdoor: ['야외 데이트 ㄱ?', '걷기 딱 좋은데?'],
    hybrid: ['오늘 데이트 ㄱ?', '슬슬 나가볼까?'],
    indoor: ['실내 데이트 ㄱ?', '흐린 날엔 실내 ㄱ?'],
  },
  rainy: {
    outdoor: ['우산 챙겨서 ㄱ?'],
    hybrid: ['우산 챙겨서 ㄱ?', '비 와도 놀까?'],
    indoor: ['비 오니까 실내 ㄱ?', '우산 하나로 갈까?', '실내 데이트 ㄱ?'],
  },
  cold: {
    outdoor: ['따뜻하게 입고 ㄱ?'],
    hybrid: ['추우니까 붙어 다닐까?', '따뜻하게 입고 ㄱ?'],
    indoor: ['실내 데이트 ㄱ?', '추우니까 안에서 놀까?', '따뜻하게 놀까?'],
  },
  hot: {
    outdoor: ['해 지면 나갈까?'],
    hybrid: ['시원한 데로 ㄱ?', '더워도 놀까?'],
    indoor: ['더우니까 실내 ㄱ?', '시원하게 놀까?', '실내 데이트 ㄱ?'],
  },
};
