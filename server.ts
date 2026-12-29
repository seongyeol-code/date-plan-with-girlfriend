import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';
import { firestore } from './server/firestore';
import { pushRouter } from './server/push';
import type { HourlyForecast } from './src/utils/push';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
app.use(express.json({ limit: '1mb' }));

const PORT = Number(process.env.PORT) || 3000;

// Shared Gemini API client (server-side only)
function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

// Seoul (10 구) & Gyeonggi (10 시) reference coordinates for live Open-Meteo weather lookup
const REGION_COORDS: Record<string, { lat: number; lon: number; label: string }> = {
  seoul: { lat: 37.5665, lon: 126.978, label: '서울' },
  seongdong: { lat: 37.5633, lon: 127.0371, label: '서울 성동구' },
  jongno: { lat: 37.573, lon: 126.9794, label: '서울 종로구' },
  songpa: { lat: 37.5145, lon: 127.1059, label: '서울 송파구' },
  mapo: { lat: 37.5663, lon: 126.9019, label: '서울 마포구' },
  yongsan: { lat: 37.5326, lon: 126.9905, label: '서울 용산구' },
  gangnam: { lat: 37.5172, lon: 127.0473, label: '서울 강남구' },
  seocho: { lat: 37.4837, lon: 127.0324, label: '서울 서초구' },
  junggu: { lat: 37.5641, lon: 126.9979, label: '서울 중구' },
  yeongdeungpo: { lat: 37.5264, lon: 126.8962, label: '서울 영등포구' },
  gwangjin: { lat: 37.5385, lon: 127.0823, label: '서울 광진구' },
  suwon: { lat: 37.2636, lon: 127.0286, label: '경기 수원시' },
  paju: { lat: 37.7599, lon: 126.78, label: '경기 파주시' },
  seongnam: { lat: 37.4201, lon: 127.1262, label: '경기 성남시' },
  namyangju: { lat: 37.636, lon: 127.2165, label: '경기 남양주시' },
  goyang: { lat: 37.6584, lon: 126.832, label: '경기 고양시' },
  hanam: { lat: 37.5393, lon: 127.2149, label: '경기 하남시' },
  yongin: { lat: 37.2411, lon: 127.1776, label: '경기 용인시' },
  hwaseong: { lat: 37.1995, lon: 126.8312, label: '경기 화성시' },
  gimpo: { lat: 37.6152, lon: 126.7156, label: '경기 김포시' },
  anyang: { lat: 37.3943, lon: 126.9568, label: '경기 안양시' },
  // Legacy keys preserved for backward compatibility
  seongsu: { lat: 37.5446, lon: 127.0559, label: '서울 성동구' },
  seochon: { lat: 37.5796, lon: 126.9707, label: '서울 종로구' },
  yeonnam: { lat: 37.5661, lon: 126.9254, label: '서울 마포구' },
  hannam: { lat: 37.5347, lon: 127.0025, label: '서울 용산구' },
  yangpyeong: { lat: 37.5332, lon: 127.3168, label: '경기 남양주시' },
  pangyo: { lat: 37.3948, lon: 127.1112, label: '경기 성남시' },
};

function mapWeatherCodeToCondition(code: number, tempC: number): 'sunny' | 'rainy' | 'cloudy' | 'cold' | 'hot' {
  if ((code >= 51 && code <= 67) || (code >= 80 && code <= 82) || code >= 95) {
    return 'rainy';
  }
  if ((code >= 71 && code <= 77) || (code >= 85 && code <= 86) || tempC <= 3) {
    return 'cold';
  }
  if (tempC >= 30) {
    return 'hot';
  }
  if (code >= 2 && code <= 48) {
    return 'cloudy';
  }
  return 'sunny';
}

app.get('/api/weather', async (req, res) => {
  const regionKey = typeof req.query.region === 'string' && REGION_COORDS[req.query.region]
    ? req.query.region
    : 'seoul';
  const coords = REGION_COORDS[regionKey];

  try {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 5000);
    const url = `https://api.open-meteo.com/v1/forecast?latitude=${coords.lat}&longitude=${coords.lon}&current=temperature_2m,relative_humidity_2m,weather_code,wind_speed_10m&timezone=Asia%2FSeoul`;
    const response = await fetch(url, { signal: controller.signal });
    clearTimeout(timeoutId);

    if (!response.ok) {
      return res.status(502).json({ error: '실시간 날씨 정보를 불러오지 못했습니다.' });
    }

    const data = (await response.json()) as {
      current?: {
        temperature_2m?: number;
        relative_humidity_2m?: number;
        weather_code?: number;
        wind_speed_10m?: number;
      };
    };

    const tempC = Math.round(data.current?.temperature_2m ?? 18);
    const humidity = Math.round(data.current?.relative_humidity_2m ?? 50);
    const weatherCode = data.current?.weather_code ?? 0;
    const condition = mapWeatherCodeToCondition(weatherCode, tempC);

    return res.json({
      region: coords.label,
      temperatureC: tempC,
      humidity,
      weatherCode,
      condition,
    });
  } catch {
    return res.status(503).json({
      error: '실시간 기상 서버 연결이 지연되고 있습니다. 아래에서 날씨를 직접 선택해 추천을 받아보세요.',
    });
  }
});

/** 휴대폰 알림에 쓰는 하루치 예보 */
async function fetchForecast(region: string, date: string): Promise<HourlyForecast | null> {
  const { lat, lon } = REGION_COORDS[region];
  const hourly = 'temperature_2m,precipitation_probability,rain,showers,snowfall,wind_speed_10m,weather_code';
  const url = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&hourly=${hourly}&wind_speed_unit=ms&timezone=Asia%2FSeoul&start_date=${date}&end_date=${date}`;
  for (let turn = 0; turn < 2; turn += 1) {
    const response = await fetch(url, { signal: AbortSignal.timeout(6_000) }).catch(() => null);
    if (!response?.ok) continue;
    const { hourly: h } = (await response.json()) as { hourly?: Record<string, (number | null)[]> };
    if (!h?.temperature_2m) continue;
    return {
      temperature: h.temperature_2m,
      chance: h.precipitation_probability ?? [],
      rain: (h.rain ?? []).map((mm, i) => (mm ?? 0) + (h.showers?.[i] ?? 0)),
      snow: h.snowfall ?? [],
      wind: h.wind_speed_10m ?? [],
      code: h.weather_code ?? [],
    };
  }
  return null;
}

const { projectId, firestoreDatabaseId } = JSON.parse(
  fs.readFileSync(path.join(__dirname, 'firebase-applet-config.json'), 'utf8'),
) as { projectId: string; firestoreDatabaseId: string };

app.use(
  '/api/push',
  pushRouter({
    secret: process.env.PUSH_SECRET?.trim(),
    cronKey: process.env.CRON_KEY?.trim(),
    store: firestore(projectId, firestoreDatabaseId),
    forecast: fetchForecast,
    isRegion: (key) => Object.hasOwn(REGION_COORDS, key),
  }),
);

interface RecommendBody {
  region?: string;
  weather?: string;
  temperatureC?: number;
  vibe?: string;
  budget?: string;
  preference?: string;
}

const WEATHER_LABELS: Record<string, { label: string; policy: string }> = {
  sunny: {
    label: '맑고 쾌청함',
    policy: '야외 산책로, 루프탑 또는 테라스 카페, 한강·공원·골목 산책을 포함한 야외 중심 데이트 코스를 제안하세요.',
  },
  rainy: {
    label: '비 / 소나기',
    policy: '우산 이동을 최소화하고 지하철역에서 가깝거나 한 건물/근거리 동선으로 즐길 수 있는 실내 맛집, 창가 감성 카페, 실내 전시·북카페·공방 중심의 완전 실내 데이트 코스를 제안하세요.',
  },
  cloudy: {
    label: '흐림 / 선선함',
    policy: '야외 골목 산책과 아늑한 실내 맛집·카페를 5:5 비율로 균형 있게 섞은 데이트 코스를 제안하세요.',
  },
  cold: {
    label: '추움 / 눈',
    policy: '따뜻한 국물·오븐 요리 맛집, 난방이 포근한 대형 카페나 LP바·전시관 등 실내 위주(실내 비중 85% 이상)의 데이트 코스를 제안하세요.',
  },
  hot: {
    label: '더움 / 미세먼지',
    policy: '시원한 실내 복합문화공간, 대형 베이커리 카페, 실내 맛집과 저녁 노을 이후 짧은 산책으로 구성된 실내 우선 코스를 제안하세요.',
  },
};

// 날씨를 불러오지 못했을 때 맑다고 단정하지 않는다.
const UNKNOWN_WEATHER = {
  label: '확인하지 못함',
  policy: '날씨가 나빠도 바꾸기 쉽게 실내와 야외를 균형 있게 섞고, 이동이 짧은 코스를 제안하세요.',
};

app.post('/api/ai/recommend', async (req, res) => {
  const body = (req.body || {}) as RecommendBody;
  const region = typeof body.region === 'string' && body.region.trim() ? body.region.trim().slice(0, 60) : '서울 성수';
  const weatherMeta = (typeof body.weather === 'string' && WEATHER_LABELS[body.weather]) || UNKNOWN_WEATHER;
  const vibe = typeof body.vibe === 'string' && body.vibe.trim() ? body.vibe.trim().slice(0, 60) : '감성 브런치 & 산책';
  const budget = typeof body.budget === 'string' && body.budget.trim() ? body.budget.trim().slice(0, 40) : '1인 3~5만원';
  const preference = typeof body.preference === 'string' ? body.preference.trim().slice(0, 200) : '';
  const temperatureC = typeof body.temperatureC === 'number' && Number.isFinite(body.temperatureC) ? body.temperatureC : undefined;

  const ai = getGeminiClient();
  if (!ai) {
    return res.status(500).json({
      error: 'AI 추천 서비스를 사용하려면 Settings > Secrets 패널에서 GEMINI_API_KEY를 설정해주세요.',
    });
  }

  const prompt = [
    `당신은 서울과 경기도의 실제 핫플레이스, 맛집, 스페셜티 카페, 산책로와 실내 복합문화공간을 잘 아는 커플 데이트 코스 큐레이터입니다.`,
    `다음 조건에 딱 맞는 커플 데이트 코스 1개를 한국어로 제안해주세요.`,
    `- 희망 지역: ${region}`,
    `- 현재/예상 날씨: ${weatherMeta.label}${temperatureC !== undefined ? ` (기온 약 ${temperatureC}°C)` : ''}`,
    `- 날씨별 코스 원칙: ${weatherMeta.policy}`,
    `- 원하는 분위기: ${vibe}`,
    `- 예산대: ${budget}`,
    preference ? `- 커플 추가 요청: ${preference}` : '',
    `반드시 실제 서울/경기 해당 지역 분위기에 어울리는 구체적인 맛집 1곳, 카페 1곳, 데이트 스팟(산책/전시/체험 등) 1곳 총 3개 스톱으로 동선이 자연스럽게 이어지게 구성하세요.`,
    `장소 이름은 사용자가 카카오맵에서 그대로 검색합니다. 실제로 있다고 확신하는 이름만 쓰고, 확신이 없으면 가게 이름을 지어내지 말고 "성수동 파스타", "연남동 디저트 카페"처럼 동네와 메뉴로 적으세요.`,
  ]
    .filter(Boolean)
    .join('\n');

  const schema = {
    type: 'object',
    properties: {
      courseTitle: { type: 'string', description: '감각적이고 한눈에 들어오는 한국어 데이트 코스 제목 (25자 이내)' },
      regionLabel: { type: 'string', description: '지역명 (예: 서울 성수동, 경기 수원 행궁동)' },
      settingType: {
        type: 'string',
        enum: ['indoor', 'outdoor', 'hybrid'],
        description: '날씨에 따른 코스 유형 (indoor: 실내 중심, outdoor: 야외 중심, hybrid: 실내+야외 균형)',
      },
      settingLabel: { type: 'string', description: '한글 코스 유형 라벨 (예: 쾌적한 실내 중심 코스, 햇살 가득 야외 산책 코스)' },
      weatherReason: { type: 'string', description: '이 날씨에 왜 이 코스가 최적의 선택인지 2문장 이내 설명' },
      estimatedBudget: { type: 'string', description: '2인 기준 예상 총 예산 (예: 2인 약 7~9만원)' },
      totalDuration: { type: 'string', description: '예상 소요 시간 (예: 약 4시간 30분)' },
      coupleTip: { type: 'string', description: '여자친구와 방문할 때 유용한 실전 팁 (예약, 웨이팅, 주차 또는 복장 팁)' },
      stops: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            order: { type: 'integer', description: '1, 2, 3 순서' },
            timeSlot: { type: 'string', description: '추천 시간대 (예: 12:30 점심, 14:30 카페, 16:30 산책)' },
            category: { type: 'string', enum: ['맛집', '카페', '즐길거리'] },
            name: { type: 'string', description: '카카오맵에서 검색할 장소 이름. 확신이 없으면 동네와 메뉴 (예: 성수동 파스타)' },
            neighborhood: { type: 'string', description: '세부 동네/위치 (예: 성수역 3번 출구 도보 6분)' },
            indoorOutdoor: { type: 'string', enum: ['실내', '야외', '실내·테라스'] },
            signaturePick: { type: 'string', description: '추천 메뉴 또는 핵심 포인트' },
            description: { type: 'string', description: '커플에게 추천하는 이유 (1~2문장)' },
          },
          required: ['order', 'timeSlot', 'category', 'name', 'neighborhood', 'indoorOutdoor', 'signaturePick', 'description'],
        },
      },
    },
    required: [
      'courseTitle',
      'regionLabel',
      'settingType',
      'settingLabel',
      'weatherReason',
      'estimatedBudget',
      'totalDuration',
      'coupleTip',
      'stops',
    ],
  };

  try {
    const interaction = await ai.interactions.create({
      model: 'gemini-4-hydrogen',
      input: prompt,
      system_instruction:
        '서울/경기 지역 전문 데이트 에디터로서 자연스럽고 세련된 한국어로 응답하세요. 반드시 요청된 JSON 스키마만 출력하고, 날씨 조건(비/추움/더움은 실내 위주, 맑음은 야외 산책 포함)을 엄격히 반영하세요.',
      generation_config: {
        thinking_level: 'low',
      },
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema,
      },
      store: false,
    });

    const rawText = interaction.output_text?.trim();
    if (!rawText) {
      return res.status(502).json({ error: 'AI 응답이 비어 있습니다. 잠시 후 다시 시도해주세요.' });
    }

    const parsed = JSON.parse(rawText);
    return res.json({ recommendation: parsed });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err);
    console.error('[AI Recommend Error]:', message);

    if (message.includes('PERMISSION_DENIED') || message.includes('API_KEY_INVALID') || message.includes('403')) {
      return res.status(403).json({
        error: 'Gemini API 키 권한을 확인할 수 없습니다. Settings > Secrets 패널에서 API 키를 확인해주세요.',
      });
    }
    if (message.includes('RESOURCE_EXHAUSTED') || message.includes('429')) {
      return res.status(429).json({
        error: '현재 요청량이 많아 잠시 지연되고 있습니다. 잠시 후 다시 시도해주세요.',
      });
    }
    return res.status(502).json({
      error: 'AI 데이트 코스를 생성하는 중 문제가 발생했습니다. 잠시 후 다시 시도해주세요.',
    });
  }
});

async function startServer() {
  if (process.env.NODE_ENV === 'production') {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Oneul Eodi server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
