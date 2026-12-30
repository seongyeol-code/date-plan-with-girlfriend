import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';
import { firestore } from './server/firestore';
import { pushRouter } from './server/push';
import { geminiWriters, recommend } from './server/recommend';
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

app.post(
  '/api/ai/recommend',
  recommend(() => {
    const ai = getGeminiClient();
    return ai ? geminiWriters(ai) : [];
  }),
);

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
