import type { Request, Response } from 'express';
import type { GoogleGenAI } from '@google/genai';
import { SEARCH_KINDS, toPicks, type AiPicks } from '../src/data/aiOptions';

const text = (value: unknown, max: number) => (typeof value === 'string' ? value.trim().slice(0, max) : '');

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

/** 이름만으로는 AI가 다르게 알아들을 수 있는 항목에 붙이는 설명 */
export const HINTS: Record<string, string> = {
  '맛있게 먹기': '음식이 이날의 주인공',
  '조용히 쉬기': '붐비지 않고 오래 앉아 이야기할 수 있는 곳',
  '특별한 날': '기념일처럼 평소보다 분위기 있는 곳',
  '많이 걷기': '장소 사이를 걸으며 구경하는 길',
  '사진 남기기': '둘이 사진 찍기 좋은 곳',
  '신나게 놀기': '몸을 움직이거나 함께 즐기는 놀거리',
  '로맨틱하게': '야경이나 은은한 조명처럼 둘만의 분위기',
  '새로운 경험': '평소에 잘 안 해본 체험이나 색다른 장소',
  '점심': '12시쯤 만남',
  '오후': '2~3시쯤 만남',
  '저녁': '6시쯤 만남',
  '디저트': '카페에서 먹을 것',
  '야경': '밤 풍경이 보이는 곳',
  '방탈출': '방탈출 카페',
  '보드게임': '보드게임 카페',
  '네컷': '네컷 사진을 찍는 곳',
  '많이 안 걷기': '장소 사이는 걸어서 10분 이내',
  '줄 안 서기': '오래 기다리는 유명 맛집은 빼고, 예약되거나 덜 붐비는 곳',
  '실내로만': '모든 장소가 실내',
  '역에서 가까이': '지하철역에서 걸어서 10분 이내',
  '주차 가능': '주차장이 있거나 바로 옆에 공영주차장이 있는 곳. 주차 방법은 coupleTip에 적기',
  '예약 가능': '미리 예약할 수 있는 곳. 예약 방법은 coupleTip에 적기',
};

/** 노는 시간에 따라 몇 곳을 갈지 정한다. 안 골랐으면 반나절과 같다. */
const PLANS: Record<string, { stops: number; mix: string }> = {
  '2~3시간': { stops: 2, mix: '맛집이나 카페 1곳과 데이트 스팟(산책/전시/체험 등) 1곳, 모두 2곳' },
  '반나절': { stops: 3, mix: '맛집 1곳, 카페 1곳, 데이트 스팟(산책/전시/체험 등) 1곳, 모두 3곳' },
  '하루 종일': { stops: 4, mix: '맛집 1~2곳, 카페 1곳, 데이트 스팟(산책/전시/체험 등) 1~2곳, 모두 4곳' },
};

export const planFor = (picks: AiPicks) => PLANS[picks.long] ?? PLANS['반나절'];

const spell = (items: string[]) => items.map((item) => (HINTS[item] ? `${item}(${HINTS[item]})` : item)).join(', ');

export function buildPrompt(body: Record<string, unknown>, picks: AiPicks): string {
  const region = text(body.region, 60) || '서울 성동구';
  const weather = (typeof body.weather === 'string' && Object.hasOwn(WEATHER_LABELS, body.weather) && WEATHER_LABELS[body.weather]) || UNKNOWN_WEATHER;
  const temperature = typeof body.temperatureC === 'number' && Number.isFinite(body.temperatureC) ? ` (기온 약 ${body.temperatureC}°C)` : '';
  const taste = text(body.preference, 200);
  const { moods, budget, long, time, eats, plays, musts } = picks;
  const { stops, mix } = planFor(picks);
  // 갈 곳보다 많이 골랐으면 다 넣으려다 뭉뚱그린 코스가 된다.
  const tooMany = eats.length > 2 || plays.length > 2 || moods.length > 3;
  return [
    `당신은 서울과 경기도의 실제 핫플레이스, 맛집, 스페셜티 카페, 산책로와 실내 복합문화공간을 잘 아는 커플 데이트 코스 큐레이터입니다.`,
    `다음 조건에 딱 맞는 커플 데이트 코스 1개를 한국어로 제안해주세요.`,
    `- 희망 지역: ${region}`,
    `- 현재/예상 날씨: ${weather.label}${temperature}`,
    `- 날씨별 코스 원칙: ${weather.policy}`,
    moods.length > 0 && `- 원하는 분위기: ${spell(moods)}${moods.length > 1 && !tooMany ? '. 코스 전체에서 모두 느껴지게 하세요.' : ''}`,
    `- 예산: 둘이 합쳐서 ${budget}`,
    time && `- 만나는 때: ${spell([time])}`,
    long && `- 노는 시간: ${long}`,
    eats.length > 0 && `- 먹고 싶은 것: ${spell(eats)}. 먹는 곳은 이 가운데에서 고르세요.`,
    plays.length > 0 && `- 하고 싶은 것: ${spell(plays)}. 데이트 스팟은 이 가운데에서 고르세요.`,
    taste && `- 여자친구 취향: ${taste}`,
    musts.length > 0 && `- 꼭 지킬 것: ${spell(musts)}. 날씨 원칙이나 다른 조건과 부딪히면 이것을 먼저 지키세요.`,
    tooMany && `- 고른 것이 많으니 모두 넣으려고 하지 말고, 서로 잘 어울리는 것으로 ${stops}곳만 정하세요.`,
    `반드시 실제 서울/경기 해당 지역 분위기에 어울리는 구체적인 ${mix}을 방문하는 순서대로, 동선이 자연스럽게 이어지게 구성하세요.`,
    `사용자는 area와 kind로 카카오맵을 검색해서 가게를 고릅니다. area에는 "인계동", "서촌"처럼 동네 이름만 적고, "대형", "감성" 같은 꾸미는 말은 description에만 적으세요. kind는 되도록 구체적인 것을 고르세요. (한식보다 칼국수)`,
    `landmark에는 "국립현대미술관 서울", "서울숲"처럼 누구나 아는 미술관, 박물관, 공원, 시장, 쇼핑몰의 정확한 이름만 적으세요. 식당과 카페이거나 확신이 없으면 비워 두고, 다른 칸에도 확인하지 못한 가게 이름은 적지 마세요.`,
    `모든 장소는 한 동네나 바로 옆 동네에서 고르세요.`,
  ]
    .filter(Boolean)
    .join('\n');
}

/** AI는 여기 적힌 순서대로 쓴다. 장소를 먼저 두어서, 하나씩 정해질 때마다 로딩 화면에 알려줄 수 있다. */
function schemaFor(stops: number) {
  const properties = {
    stops: {
      type: 'array',
      minItems: stops,
      maxItems: stops,
      items: {
        type: 'object',
        properties: {
          order: { type: 'integer', description: '방문하는 순서. 1부터' },
          timeSlot: { type: 'string', description: '추천 시간대 (예: 12:30 점심, 14:30 카페, 16:30 산책)' },
          category: { type: 'string', enum: ['맛집', '카페', '즐길거리'] },
          area: { type: 'string', description: '동네 이름 하나 (예: 인계동, 서촌)' },
          kind: { type: 'string', enum: Object.values(SEARCH_KINDS).flat(), description: 'category에 맞는 장소 종류' },
          landmark: { type: 'string', description: '누구나 아는 곳의 정확한 이름. 없으면 빈 글자' },
          indoorOutdoor: { type: 'string', enum: ['실내', '야외', '실내·테라스'] },
          signaturePick: { type: 'string', description: '추천 메뉴 또는 핵심 포인트' },
          description: { type: 'string', description: '어떤 곳을 고르면 좋은지, 무엇을 먹거나 하면 좋은지 (1~2문장)' },
        },
        required: ['order', 'timeSlot', 'category', 'area', 'kind', 'landmark', 'indoorOutdoor', 'signaturePick', 'description'],
      },
    },
    courseTitle: { type: 'string', description: '감각적이고 한눈에 들어오는 한국어 데이트 코스 제목 (25자 이내)' },
    regionLabel: { type: 'string', description: '지역명 (예: 서울 성수동, 경기 수원 행궁동)' },
    settingType: {
      type: 'string',
      enum: ['indoor', 'outdoor', 'hybrid'],
      description: '코스 유형 (indoor: 실내 중심, outdoor: 야외 중심, hybrid: 실내+야외 균형)',
    },
    settingLabel: { type: 'string', description: '한글 코스 유형 라벨 (예: 쾌적한 실내 중심 코스, 햇살 가득 야외 산책 코스)' },
    weatherReason: { type: 'string', description: '이 날씨에 왜 이 코스가 최적의 선택인지 2문장 이내 설명' },
    estimatedBudget: { type: 'string', description: '2인 기준 예상 총 예산 (예: 2인 약 7~9만원)' },
    totalDuration: { type: 'string', description: '예상 소요 시간 (예: 약 4시간 30분)' },
    coupleTip: { type: 'string', description: '여자친구와 방문할 때 유용한 실전 팁 (예약, 웨이팅, 주차 또는 복장 팁)' },
  };
  return { type: 'object', properties, required: Object.keys(properties) };
}

/** 카카오맵에서 찾을 수 있는 이름을 붙인다. AI가 칸에 다른 말을 섞어 적어도 동네와 종류만 남긴다. */
export function nameStop(raw: unknown, region: string) {
  const stop = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const plain = (value: unknown) => text(value, 40).replace(/\(.*?\)/g, ' ').split(/[,/·]/)[0].trim();
  const category = stop.category === '맛집' || stop.category === '카페' ? stop.category : '즐길거리';
  const kinds: readonly string[] = SEARCH_KINDS[category];
  const kind = kinds.find((k) => k === stop.kind) ?? (category === '즐길거리' ? '가볼만한곳' : category);
  const skip = new Set([...region.split(' '), '서울시', '서울특별시', '경기도', '근처', '인근', '주변', '일대', '골목', '앞']);
  const area = plain(stop.area).split(/\s+/).filter((word) => word && !skip.has(word)).slice(0, 2).join(' ');
  // 식당과 카페 이름은 AI가 지어내거나 없어진 곳일 때가 많아서 쓰지 않는다.
  let landmark = category === '즐길거리' ? plain(stop.landmark) : '';
  // "종로구 미술관"처럼 이름이 아니라 종류만 적은 것도 이름으로 보지 않는다.
  const rest = landmark.split(/\s+/).filter((word) => !skip.has(word) && word !== area).join(' ');
  if (!rest || kinds.includes(rest)) landmark = '';
  return { ...stop, category, landmark, name: landmark || [area, kind].filter(Boolean).join(' ') };
}

/** 아직 다 오지 않은 JSON에서 끝까지 적힌 장소가 몇 곳인지 센다. */
export function countStops(json: string): number {
  const key = json.indexOf('"stops"');
  let depth = 0;
  let count = 0;
  let quoted = false;
  for (let i = key < 0 ? -1 : json.indexOf('[', key); i >= 0 && i < json.length; i += 1) {
    const c = json[i];
    if (quoted) {
      if (c === '\\') i += 1;
      else if (c === '"') quoted = false;
    } else if (c === '"') quoted = true;
    else if (c === '[' || c === '{') depth += 1;
    else if (c === ']' || c === '}') {
      depth -= 1;
      if (depth === 0) break;
      if (depth === 1) count += 1;
    }
  }
  return count;
}

/** AI가 적는 대로 글을 조금씩 내준다. */
export type Write = (prompt: string, schema: object, signal: AbortSignal) => AsyncIterable<string>;

/**
 * 앞에서부터 부른다. gemini-4-hydrogen은 1분이 지나도 답을 주지 않을 때가 많아서 쓰지 않는다.
 * 무료로 쓸 수 있는 횟수는 모델마다 따로 센다.
 */
const MODELS = [
  // low로 두면 첫 글자가 12초 넘게 걸려서 예비 AI가 대신 답할 때가 많다.
  { model: 'gemini-helium', thinking_level: 'minimal' },
  { model: 'gemini-3.5-flash-lite', thinking_level: 'minimal' },
  { model: 'gemini-3.8-flash', thinking_level: 'low' },
] as const;

/** 이만큼 글이 안 오면 다음 AI도 함께 부른다. 셋이 모두 답이 없어도 화면이 그만두는 1분 전에 끝난다. */
const LATE_MS = 12_000;

export const geminiWriters = (ai: GoogleGenAI): Write[] =>
  MODELS.map(
    ({ model, thinking_level }) =>
      async function* (prompt, schema, signal) {
        const from = Date.now();
        const events = await ai.interactions.create(
          {
            model,
            input: prompt,
            system_instruction:
              '서울/경기 지역 전문 데이트 에디터로서 자연스럽고 세련된 한국어로 응답하세요. 반드시 요청된 JSON 스키마만 출력하고, 꼭 지킬 것과 날씨 조건(비/추움/더움은 실내 위주, 맑음은 야외 산책 포함)을 엄격히 반영하세요.',
            generation_config: { thinking_level },
            response_format: { type: 'text', mime_type: 'application/json', schema },
            store: false,
            stream: true,
          },
          // 라이브러리는 실패하면 4번 더 불러서 하루에 쓸 수 있는 횟수를 줄인다. 대신 다음 AI를 부른다.
          { signal, retries: { strategy: 'none' } },
        );
        for await (const event of events) {
          if (event.event_type === 'error') throw new Error(`${event.error?.code ?? ''} ${event.error?.message ?? 'stream error'}`);
          if (event.event_type === 'step.delta' && event.delta.type === 'text') yield event.delta.text;
          if (event.event_type === 'interaction.completed' && event.interaction.status !== 'requires_continuation') break;
        }
        console.log(`[ai] ${model} ${((Date.now() - from) / 1000).toFixed(1)}s`);
      },
  );

const messageOf = (error: unknown) => (error instanceof Error ? error.message : String(error));
const SILENT = '답 없음';
/** 왜 안 됐는지 휴대폰 화면만 보고도 알 수 있게 덧붙이는 번호 */
const codeOf = (error: unknown) => /\b[45]\d\d\b/.exec(messageOf(error))?.[0] ?? (messageOf(error) === SILENT ? SILENT : '답 이상');
const BAD_KEY = /PERMISSION_DENIED|API_KEY_INVALID|API key|\b40[13]\b/i;
const USED_UP = /RESOURCE_EXHAUSTED|\b429\b/i;

function explain(message: string): { status: number; error: string } {
  if (BAD_KEY.test(message)) return { status: 403, error: 'AI Studio의 Secrets에서 GEMINI_API_KEY를 확인해주세요.' };
  if (USED_UP.test(message)) return { status: 429, error: 'AI를 잠깐 너무 많이 썼어요. 1분쯤 뒤에 다시 해주세요. 그래도 안 되면 오늘 쓸 수 있는 횟수를 다 쓴 거예요.' };
  if (message === SILENT) return { status: 504, error: 'AI가 답을 주지 않았어요. 잠시 뒤에 다시 해주세요.' };
  return { status: 502, error: 'AI가 코스를 쓰다가 멈췄어요.' };
}

class AllFailed extends Error {
  constructor(readonly errors: unknown[]) {
    super(messageOf(errors.find((e) => USED_UP.test(messageOf(e))) ?? errors[errors.length - 1]));
  }
}

/**
 * 앞의 AI가 실패하거나 조용하면 다음 AI를 부르고, 먼저 다 쓴 답을 돌려준다. 남은 AI는 멈춘다.
 * 쓰다가 중간에 조용해져도 똑같이 본다. lateMs의 두 배 동안 조용하면 그 AI는 포기한다.
 */
async function firstAnswer<T>(
  writers: Write[],
  read: (write: Write, signal: AbortSignal, onText: () => void) => Promise<T>,
  signal: AbortSignal,
  lateMs: number,
): Promise<T> {
  const rest = new AbortController();
  const timers = new Set<NodeJS.Timeout>();
  const after = (ms: number, act: () => void) => {
    const timer = setTimeout(act, ms);
    timers.add(timer);
    return timer;
  };
  try {
    return await new Promise<T>((resolve, reject) => {
      const errors: unknown[] = [];
      let next = 0;
      let running = 0;
      const call = () => {
        if (next >= writers.length || signal.aborted || rest.signal.aborted) return;
        const write = writers[next];
        next += 1;
        running += 1;
        const own = new AbortController();
        let late: NodeJS.Timeout | undefined;
        let gone: NodeJS.Timeout | undefined;
        const hush = () => {
          clearTimeout(late);
          clearTimeout(gone);
        };
        const silence = new Promise<never>((_, giveUp) => {
          const listen = () => {
            hush();
            late = after(lateMs, call);
            gone = after(lateMs * 2, () => giveUp(new Error(SILENT)));
          };
          listen();
          read(write, AbortSignal.any([signal, rest.signal, own.signal]), listen).then(resolve, giveUp);
        });
        silence.catch((error) => {
          hush();
          own.abort();
          running -= 1;
          errors.push(error);
          if (!signal.aborted && !rest.signal.aborted) console.error('[ai]', messageOf(error).slice(0, 300));
          if (signal.aborted) reject(error);
          else if (next < writers.length) call();
          else if (running === 0) reject(new AllFailed(errors));
        });
      };
      call();
    });
  } finally {
    timers.forEach(clearTimeout);
    rest.abort();
  }
}

/**
 * 코스 하나를 만든다. Accept에 application/x-ndjson이 있으면 한 줄에 하나씩
 * {"stops":1,"of":3} … {"recommendation":{…}} 또는 {"error":"…"}를 보내고, 없으면 마지막 것만 보낸다.
 */
export const recommend = (writersNow: () => Write[], lateMs = LATE_MS) => async (req: Request, res: Response) => {
  const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
  // 새로 배포하기 전에 열어 둔 화면은 분위기 하나와 예산만 글로 보낸다.
  const picks = toPicks(body.picks ?? { moods: [body.vibe], budget: text(body.budget, 40).replace('둘이 합쳐서 ', '') });
  const writers = writersNow();
  if (writers.length === 0) return void res.status(500).json({ error: 'AI Studio의 Secrets에 GEMINI_API_KEY를 넣어주세요.' });

  const live = (req.get('accept') ?? '').includes('application/x-ndjson');
  const abort = new AbortController();
  // 그만 만들기를 누르거나 화면을 닫으면 AI도 멈춘다.
  res.on('close', () => {
    if (!res.writableEnded) abort.abort();
  });
  if (live) {
    res.set({ 'Content-Type': 'application/x-ndjson; charset=utf-8', 'Cache-Control': 'no-store, no-transform', 'X-Accel-Buffering': 'no' });
    res.flushHeaders();
  }
  const { stops: total } = planFor(picks);
  const prompt = buildPrompt(body, picks);
  const schema = schemaFor(total);
  let told = 0;
  try {
    const recommendation = await firstAnswer(
      writers,
      async (write, signal, onText) => {
        let json = '';
        for await (const piece of write(prompt, schema, signal)) {
          json += piece;
          onText();
          const found = countStops(json);
          if (live && found > told) res.write(`${JSON.stringify({ stops: found, of: total })}\n`);
          told = Math.max(told, found);
        }
        const made = JSON.parse(json) as { stops?: unknown };
        if (!Array.isArray(made?.stops) || made.stops.length === 0) throw new Error('no stops');
        return { ...made, stops: made.stops.map((stop) => nameStop(stop, text(body.region, 60))) };
      },
      abort.signal,
      lateMs,
    );
    if (live) res.end(`${JSON.stringify({ recommendation })}\n`);
    else res.json({ recommendation });
  } catch (error) {
    if (abort.signal.aborted) return;
    const { status, error: said } = explain(messageOf(error));
    const why = error instanceof AllFailed ? `${said} (${error.errors.map(codeOf).join(', ')})` : said;
    if (live) res.end(`${JSON.stringify({ error: why })}\n`);
    else res.status(status).json({ error: why });
  }
};
