export type PhotoLicense = keyof typeof LICENSE_URLS;

export const LICENSE_URLS = {
  'CC BY 2.0': 'https://creativecommons.org/licenses/by/2.0/deed.ko',
  'CC BY 3.0': 'https://creativecommons.org/licenses/by/3.0/deed.ko',
  'CC BY 4.0': 'https://creativecommons.org/licenses/by/4.0/deed.ko',
  'CC BY-SA 2.0': 'https://creativecommons.org/licenses/by-sa/2.0/deed.ko',
  'CC BY-SA 3.0': 'https://creativecommons.org/licenses/by-sa/3.0/deed.ko',
  'CC BY-SA 4.0': 'https://creativecommons.org/licenses/by-sa/4.0/deed.ko',
  CC0: 'https://creativecommons.org/publicdomain/zero/1.0/deed.ko',
  '퍼블릭 도메인': 'https://creativecommons.org/publicdomain/mark/1.0/deed.ko',
  '공공누리 제1유형': 'https://www.kogl.or.kr/info/licenseType1.do',
} as const;

export interface PlacePhoto {
  /** 위키미디어 공용의 파일 이름 */
  file: string;
  /** 파일 주소에 들어가는 폴더. 밑줄로 바꾼 파일 이름의 md5 앞 글자로 정해진다. */
  dir: string;
  /** 사진에 실제로 찍힌 곳. 코스 장소가 아니라 같은 동네일 때도 있어서 그대로 적는다. */
  subject: string;
  author: string;
  license: PhotoLicense;
}

/**
 * 코스마다 보여줄 실제 장소 사진. 모두 위키미디어 공용에 자유 이용으로 올라온 사진이라 작가와 라이선스를 함께 보여줘야 한다.
 * 여기에 없는 코스는 PHOTO_ASSETS의 그림을 쓴다.
 */
export const COURSE_PHOTOS: Record<string, PlacePhoto> = {
  'seochon-candle-bistro': {
    file: 'Seochon Village, Nuha-dong.jpg',
    dir: '2/25',
    subject: '서촌 누하동 골목',
    author: 'An Yeonggwan',
    license: '공공누리 제1유형',
  },
  'seongsu-brick-coffee': {
    file: 'Seoul Forest boardwalk with tables.jpg',
    dir: '1/18',
    subject: '서울숲',
    author: 'CartoonChess',
    license: 'CC BY-SA 4.0',
  },
  'hangang-sunset-walk': {
    file: 'View of Seokchon Lake.jpg',
    dir: '8/89',
    subject: '석촌호수',
    author: 'Simon Williams-Im',
    license: 'CC BY 2.0',
  },
  'yeonnam-izakaya-cafe': {
    file: 'Yeonnam-dong Gyeongui Line Forest Park (1).jpg',
    dir: '9/93',
    subject: '연남동 경의선숲길',
    author: '한국관광공사 이범수',
    license: '공공누리 제1유형',
  },
  'yongsan-hannam-gallery': {
    file: 'Leeum, Samsung Museum of Art.jpg',
    dir: 'c/c4',
    subject: '리움미술관',
    author: 'takato marui',
    license: 'CC BY-SA 2.0',
  },
  'gangnam-dosan-bistro': {
    file: 'Dosan Memorial Park - Seoul, South Korea - DSC00412.JPG',
    dir: '7/77',
    subject: '도산공원',
    author: 'Daderot',
    license: 'CC0',
  },
  'seocho-seorae-banpo': {
    file: 'Korea Sevit Island 01 (14920021004).jpg',
    dir: 'f/f8',
    subject: '세빛섬',
    author: 'Republic of Korea (코리아넷 전한)',
    license: 'CC BY-SA 2.0',
  },
  'junggu-euljiro-namsan': {
    file: 'N Seoul Tower view 2.jpg',
    dir: '3/3a',
    subject: '남산서울타워에서 본 야경',
    author: 'kallerna',
    license: 'CC BY-SA 4.0',
  },
  'yeongdeungpo-yeouido-indoor': {
    file: 'Yeouido, Seoul.jpg',
    dir: '7/71',
    subject: '한강에서 본 여의도',
    author: 'Brit in Seoul',
    license: 'CC BY-SA 4.0',
  },
  'gwangjin-ttukseom-konkuk': {
    file: 'NIght view at Ttukseom Hangang Park.jpg',
    dir: '6/6f',
    subject: '뚝섬한강공원 야경',
    author: 'Real rism',
    license: 'CC BY-SA 4.0',
  },
  'suwon-haenggung-hanok': {
    file: 'Banghwasuryujeong - Hwaseong Fortress - Nighttime - 2008-10-23.JPG',
    dir: 'e/e2',
    subject: '방화수류정 야경',
    author: 'Jpbarrass',
    license: '퍼블릭 도메인',
  },
  'paju-forest-bookcafe': {
    file: 'Heyri Artvalley 01 (31713169650).jpg',
    dir: 'a/a8',
    subject: '헤이리예술마을',
    author: 'Republic of Korea (코리아넷 전한)',
    license: 'CC BY-SA 2.0',
  },
  'pangyo-indoor-gallery': {
    file: 'Pangyo Techno Valley 2.jpg',
    dir: 'e/e1',
    subject: '판교역 주변',
    author: 'Imtotallykorean',
    license: 'CC BY-SA 4.0',
  },
  'namyangju-paldang-drive': {
    file: 'Paldang Dam - Gyeonggi, South Korea.jpg',
    dir: 'b/bf',
    subject: '팔당호',
    author: 'Sainirk1997',
    license: 'CC BY-SA 3.0',
  },
  'goyang-ilsan-lake': {
    file: 'Goyang Lake Park.jpg',
    dir: '1/16',
    subject: '일산호수공원',
    author: 'travel oriented',
    license: 'CC BY-SA 2.0',
  },
  'hanam-misa-starfield': {
    file: 'Starfield, Hannam.jpg',
    dir: 'e/e8',
    subject: '스타필드 하남',
    author: 'Live Studio',
    license: '공공누리 제1유형',
  },
  'yongin-bojeong-gogiri': {
    file: 'Hoammuseum.jpg',
    dir: '7/7f',
    subject: '호암미술관',
    author: 'Jocelyndurrey',
    license: 'CC BY-SA 4.0',
  },
  'hwaseong-dongtan-lake': {
    file: 'Dongtan Lake Park, Hwaseong.jpg',
    dir: 'a/aa',
    subject: '동탄호수공원',
    author: 'Masterhatch',
    license: 'CC BY-SA 4.0',
  },
  'jongno-palace-bukchon': {
    file: 'Bukchon-ro 11-gil street with hanok houses at sunrise in Bukchon Hanok Village Seoul.jpg',
    dir: 'd/db',
    subject: '북촌한옥마을',
    author: 'Basile Morin',
    license: 'CC BY-SA 4.0',
  },
  'seongdong-dmuseum-indoor': {
    file: 'Evening street in Seongsu-dong.jpg',
    dir: 'd/d7',
    subject: '성수동 저녁 거리',
    author: 'CartoonChess',
    license: 'CC BY-SA 4.0',
  },
  'songpa-lotteworld-play': {
    file: 'Lotte World seen from Lotte World Tower.jpg',
    dir: '3/32',
    subject: '롯데월드',
    author: 'Tristan Surtel',
    license: 'CC BY-SA 4.0',
  },
  'mapo-hongdae-indoor': {
    file: 'Hongdae 1.jpg',
    dir: '8/89',
    subject: '홍대 밤거리',
    author: 'Sgroey',
    license: 'CC BY-SA 4.0',
  },
  'yongsan-park-ichon': {
    file: 'Korea Yongsan Family Park 20140421 01 (13939732142).jpg',
    dir: 'f/f2',
    subject: '용산가족공원',
    author: 'Korea.net / 해외문화홍보원 (전한)',
    license: 'CC BY-SA 2.0',
  },
  'gangnam-coex-library': {
    file: 'Starfield Library COEX 20240218.jpg',
    dir: 'f/fe',
    subject: '코엑스 별마당도서관',
    author: 'Sean Young (@assanges)',
    license: 'CC BY 4.0',
  },
  'seocho-arts-center': {
    file: 'Seoul Arts Center 20.JPG',
    dir: '1/1f',
    subject: '예술의전당',
    author: 'Piotrus',
    license: 'CC BY-SA 3.0',
  },
  'junggu-ddp-sema': {
    file: 'Dongdaemun Design Plaza - DDP2376.jpg',
    dir: 'c/cf',
    subject: '동대문디자인플라자',
    author: 'lumoplank',
    license: 'CC0',
  },
  'yeongdeungpo-63-pompidou': {
    file: 'Yeouido Hangang Park from Mapo Bridge 1.jpg',
    dir: '3/3a',
    subject: '63빌딩과 여의도한강공원',
    author: 'kallerna',
    license: 'CC BY-SA 4.0',
  },
  'gwangjin-commonground': {
    file: 'Ilgam Lake in the fall.jpg',
    dir: '6/6f',
    subject: '건국대 일감호',
    author: 'Konkukeditor',
    license: 'CC BY-SA 4.0',
  },
  'suwon-museum-starfield': {
    file: '수원 화서역 스타필드 별마당도서관 01.jpg',
    dir: 'b/b2',
    subject: '스타필드 수원 별마당도서관',
    author: 'Bykim2012',
    license: 'CC0',
  },
  'seongnam-yuldong-park': {
    file: '율동공원-(2).jpg',
    dir: 'e/e6',
    subject: '율동공원',
    author: 'Jocelyndurrey',
    license: 'CC BY-SA 4.0',
  },
  'goyang-aquaplanet-motor': {
    file: 'Hanwha Aqua Planet Ilsan 18 (15718745783).jpg',
    dir: '3/39',
    subject: '아쿠아플라넷 일산',
    author: 'Republic of Korea (코리아넷 전한)',
    license: 'CC BY-SA 2.0',
  },
  'hwaseong-dongtan-indoor': {
    file: 'Metapolis Towers.jpg',
    dir: 'e/e0',
    subject: '동탄 메타폴리스',
    author: 'Matt872000',
    license: 'CC BY-SA 4.0',
  },
  'gimpo-outlet-ara': {
    file: 'Ara Canal near Gyeyang.JPG',
    dir: 'e/e7',
    subject: '경인아라뱃길',
    author: 'Abasaa',
    license: '퍼블릭 도메인',
  },
  'anyang-pyeongchon-indoor': {
    file: 'Beomgye Station Exit 7.jpg',
    dir: 'a/a0',
    subject: '범계역',
    author: 'Minseong Kim',
    license: 'CC BY-SA 4.0',
  },
  'jongno-ikseon-insadong': {
    file: 'Ikseon-dong 익선동 October 1 2020 3.jpg',
    dir: '0/0c',
    subject: '익선동 한옥거리',
    author: 'S h y numis',
    license: 'CC BY-SA 4.0',
  },
  'jongno-craft-mmca': {
    file: 'Seoul Museum of Craft Art.jpg',
    dir: 'b/b3',
    subject: '서울공예박물관',
    author: '*Youngjin',
    license: 'CC BY-SA 4.0',
  },
  'jongno-daehakro-play': {
    file: '마로니에공원.jpg',
    dir: '7/75',
    subject: '대학로 마로니에공원',
    author: '서울연구원',
    license: 'CC BY 4.0',
  },
  'jongno-gwangjang-market': {
    file: 'Korean pancakes and pan-fried foods at Gwangjang Market.jpg',
    dir: '3/34',
    subject: '광장시장 전',
    author: 'Pfc. Bo Park, US Army',
    license: '퍼블릭 도메인',
  },
  'mapo-mangwon-market': {
    file: 'Mangwon Hangang Park.png',
    dir: '0/06',
    subject: '망원한강공원',
    author: 'Brit in Seoul',
    license: 'CC BY-SA 4.0',
  },
  'mapo-sangam-cinema': {
    file: 'Sangam-dong, Mapo-gu, Seoul.jpg',
    dir: '1/13',
    subject: '상암동 거리',
    author: 'tataquax',
    license: 'CC BY-SA 2.0',
  },
  'mapo-haneul-park': {
    file: '(Sangam-dong) 20191029 125816.jpg',
    dir: '6/68',
    subject: '하늘공원 댑싸리',
    author: 'H. Y. Shin 000',
    license: 'CC BY 4.0',
  },
  'mapo-hongdae-escape': {
    file: 'Street hongdae Seoul.jpg',
    dir: 'd/db',
    subject: '홍대 거리',
    author: 'U0894629',
    license: 'CC BY-SA 4.0',
  },
  'mapo-hapjeong-books': {
    file: 'Hapjeong, Seoul (2).jpg',
    dir: '7/77',
    subject: '합정역 주변',
    author: 'Brit in Seoul',
    license: 'CC BY-SA 4.0',
  },
  'yeongdeungpo-mullae': {
    file: 'Mullae 202303 (52930483532).jpg',
    dir: 'a/a4',
    subject: '문래동 골목',
    author: 'lazy fri13th',
    license: 'CC BY 2.0',
  },
  'yeongdeungpo-timessquare': {
    file: '코트야드바이 메리어트 Marriott Seoul Times Square - panoramio.jpg',
    dir: 'a/a8',
    subject: '타임스퀘어 옥상정원',
    author: 'Bohao Zhao',
    license: 'CC BY 3.0',
  },
  'yeongdeungpo-seonyudo': {
    file: 'Seonyudo Park.jpg',
    dir: 'f/f4',
    subject: '선유도공원',
    author: 'traveloriented',
    license: 'CC BY-SA 2.0',
  },
  'yeongdeungpo-mall-tour': {
    file: 'The Hyundai Seoul Yeoui-dong 3.jpg',
    dir: '5/5f',
    subject: '더현대 서울',
    author: 'kallerna',
    license: 'CC BY-SA 4.0',
  },
  'yeongdeungpo-seouldal': {
    file: 'Yeouido Park (여의도공원) 2013178 002 원경2 resize.jpg',
    dir: '8/85',
    subject: '위에서 본 여의도공원',
    author: '서울특별시',
    license: 'CC BY 4.0',
  },
  'seongnam-cube-museum': {
    file: 'Seongnam Arts Center.jpg',
    dir: '9/9d',
    subject: '성남아트센터',
    author: 'Snart',
    license: 'CC BY-SA 3.0',
  },
  'seongnam-seohyeon-play': {
    file: 'Bundang AK plaza.jpg',
    dir: 'f/f3',
    subject: '서현역 AK플라자',
    author: '분당선M',
    license: 'CC BY 3.0',
  },
  'seongnam-picturebook-pangyo': {
    file: '판교 - panoramio.jpg',
    dir: '3/39',
    subject: '판교 테크노밸리 광장',
    author: 'Seongrae Kim',
    license: 'CC BY 3.0',
  },
  'seongnam-central-park': {
    file: 'Bundang Central Park.JPG',
    dir: '1/13',
    subject: '분당중앙공원',
    author: 'Jfranklee',
    license: '퍼블릭 도메인',
  },
  'seongnam-hwarang-park': {
    file: '눈오는 판교2 - panoramio.jpg',
    dir: '2/2e',
    subject: '눈 오는 판교',
    author: 'Seongrae Kim',
    license: 'CC BY 3.0',
  },
  'seoul-gwanak-sharosu': {
    file: 'Anguksa Shrine, Nakseongdae Park, Seoul, South Korea 2020-02-01.jpg',
    dir: '8/8f',
    subject: '낙성대공원 안국사',
    author: 'Stck w',
    license: 'CC BY-SA 4.0',
  },
  'seoul-eunpyeong-hanok': {
    file: 'Eunpyeong Hanok Village 20200920 006.jpg',
    dir: 'd/d1',
    subject: '은평한옥마을',
    author: 'Mobius6',
    license: 'CC BY-SA 4.0',
  },
  'seoul-gangdong-olympic': {
    file: 'View to the north from Lotte World Tower.jpg',
    dir: 'b/b0',
    subject: '한강과 광진교',
    author: 'Christophe95',
    license: 'CC BY-SA 4.0',
  },
  'gyeonggi-gwangmyeong-cave': {
    file: '230902 Gwangmyeong Cave 06.jpg',
    dir: '6/61',
    subject: '광명동굴',
    author: '*Youngjin',
    license: 'CC BY-SA 3.0',
  },
  'gyeonggi-ansan-daebudo': {
    file: 'Daebudo in ansan.jpg',
    dir: '6/62',
    subject: '대부도 바다',
    author: 'Jeong seolah',
    license: 'CC0',
  },
};

export function photoOf(courseId: string | undefined): PlacePhoto | null {
  return courseId && Object.hasOwn(COURSE_PHOTOS, courseId) ? COURSE_PHOTOS[courseId] : null;
}

/** 위키미디어가 미리 만들어 두는 폭만 쓴다. 다른 폭을 부르면 느리거나 거절된다. */
export function photoUrl(photo: PlacePhoto, width: 330 | 960): string {
  const name = encodeURI(photo.file.replaceAll(' ', '_'));
  return `https://thumb.wikimedia.org/wikipedia/commons/thumb/${photo.dir}/${name}/${width}px-${name}`;
}

export function photoPageUrl(photo: PlacePhoto): string {
  return `https://commons.wikimedia.org/wiki/File:${encodeURI(photo.file.replaceAll(' ', '_'))}`;
}
