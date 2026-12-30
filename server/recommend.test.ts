import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import express from 'express';
import { GoogleGenAI } from '@google/genai';
import { FIRST_PICKS, MUSTS, PLAYS, SEARCH_KINDS, toPicks } from '../src/data/aiOptions';
import { buildPrompt, countStops, geminiWriters, HINTS, nameStop, planFor, recommend, type Write } from './recommend';

const stop = (area: string) => ({ order: 1, timeSlot: '12:30 점심', category: '맛집', area, kind: '파스타', landmark: '', indoorOutdoor: '실내', signaturePick: '파스타', description: '따옴표 " 와 {괄호}, ] 도 있어요' });
const course = { stops: [stop('가'), stop('나'), stop('다')], courseTitle: '서촌 데이트', settingType: 'indoor' };
/** 이름이 붙어서 화면으로 나가는 코스 */
const named = { ...course, stops: ['가', '나', '다'].map((area) => ({ ...stop(area), name: `${area} 파스타` })) };
const pieces = (value: object, size = 7) => JSON.stringify(value).match(new RegExp(`[\\s\\S]{1,${size}}`, 'g')) as string[];

let write: Write | null = null;
/** 두 번째 AI까지 부르는 시험에서만 쓴다. */
let writers: Write[] | null = null;
let stopped = 0;
async function listen(app: express.Express) {
  const server = http.createServer(app).listen(0);
  server.unref();
  await new Promise((resolve) => server.once('listening', resolve));
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
}
const app = express();
app.use(express.json());
app.post('/ai', recommend(() => writers ?? (write ? [write] : []), 60));
const base = await listen(app);

const call = (body: object, live = true, signal?: AbortSignal) =>
  fetch(`${base}/ai`, { method: 'POST', headers: { 'content-type': 'application/json', connection: 'close', ...(live ? { accept: 'application/x-ndjson' } : {}) }, body: JSON.stringify(body), signal });
const linesOf = async (response: Response) => (await response.text()).trim().split('\n').map((l) => JSON.parse(l));

test('적히는 중인 JSON에서 끝난 장소만 센다', () => {
  const json = JSON.stringify(course);
  const seen = [...json].map((_, i) => countStops(json.slice(0, i + 1)));
  assert.deepEqual([...new Set(seen)], [0, 1, 2, 3]);
  assert.ok(seen.every((n, i) => i === 0 || n >= seen[i - 1]));
  assert.equal(countStops(''), 0);
  assert.equal(countStops('{"stops":'), 0);
  assert.equal(countStops('{"courseTitle":"a","stops":[{"a":"\\"}"},{"b":{"c":1}},{'), 2);
});

test('장소가 정해질 때마다 알려주고, 마지막에 코스를 보낸다', async () => {
  write = async function* () { yield* pieces(course); };
  const response = await call({ picks: FIRST_PICKS });
  assert.match(response.headers.get('content-type') ?? '', /x-ndjson/);
  assert.deepEqual(await linesOf(response), [{ stops: 1, of: 3 }, { stops: 2, of: 3 }, { stops: 3, of: 3 }, { recommendation: named }]);
  write = async function* () { yield JSON.stringify(course); };
  assert.deepEqual(await linesOf(await call({ picks: FIRST_PICKS })), [{ stops: 3, of: 3 }, { recommendation: named }]);
});

test('예전 화면이 보낸 분위기와 예산도 받고, 코스만 돌려준다', async () => {
  let prompt = '';
  write = async function* (p) { prompt = p; yield JSON.stringify(course); };
  const response = await call({ region: '서울 종로구', weather: 'rainy', vibe: '특별한 날', budget: '둘이 합쳐서 10만원 이상', preference: '파스타' }, false);
  assert.deepEqual(await response.json(), { recommendation: named });
  assert.match(prompt, /특별한 날/);
  assert.match(prompt, /예산: 둘이 합쳐서 10만원 이상/);
});

test('고른 것이 모두 AI에게 전해지고, 안 고른 것은 말하지 않는다', () => {
  const picks = toPicks({ moods: ['조용히 쉬기', '사진 남기기'], budget: '5만원 이하', long: '하루 종일', time: '저녁', eats: ['양식', '디저트'], plays: ['전시', '네컷'], musts: MUSTS });
  assert.doesNotMatch(buildPrompt({}, picks), /고른 것이 많으니/);
  assert.match(buildPrompt({}, { ...picks, plays: PLAYS }), /고른 것이 많으니.*4곳만/);
  const prompt = buildPrompt({ region: '경기 성남시', weather: 'cold', temperatureC: -3, preference: ' 매운 건 못 먹어요 ' }, picks);
  for (const word of ['경기 성남시', '추움 / 눈 (기온 약 -3°C)', '조용히 쉬기', '사진 남기기', '5만원 이하', '하루 종일', '6시쯤', '양식, 디저트(카페에서 먹을 것)', '전시', '네컷', '매운 건 못 먹어요', '모두 4곳', ...MUSTS]) assert.ok(prompt.includes(word), word);
  const plain = buildPrompt({}, toPicks({}));
  for (const word of ['원하는 분위기', '만나는 때', '노는 시간', '먹고 싶은 것', '하고 싶은 것', '취향', '꼭 지킬 것', 'undefined', 'false']) assert.ok(!plain.includes(word), word);
  assert.match(plain, /모두 3곳/);
  assert.match(buildPrompt({ weather: 'constructor' }, FIRST_PICKS), /확인하지 못함/);
  assert.deepEqual(['2~3시간', '반나절', '하루 종일', ''].map((long) => planFor({ ...FIRST_PICKS, long }).stops), [2, 3, 4, 3]);
  assert.ok(MUSTS.every((m) => HINTS[m]));
});

test('장소 이름은 카카오맵에서 찾을 수 있는 동네와 종류로만 만든다', () => {
  const named = (stop: object, region = '경기 수원시') => {
    const { name, landmark } = nameStop(stop, region);
    return [name, landmark];
  };
  assert.deepEqual(named({ category: '카페', area: '인계동', kind: '디저트카페' }), ['인계동 디저트카페', '']);
  assert.deepEqual(named({ category: '카페', area: '경기 수원시 인계동 근처(나혜석거리)', kind: '대형 디저트 카페' }), ['인계동 카페', '']);
  assert.deepEqual(named({ category: '맛집', area: '행궁동, 화성행궁', kind: '칼국수', landmark: '없는 식당' }), ['행궁동 칼국수', '']);
  assert.deepEqual(named({ category: '즐길거리', area: '삼청동', kind: '미술관', landmark: '국립현대미술관 서울' }, '서울 종로구'), ['국립현대미술관 서울', '국립현대미술관 서울']);
  for (const landmark of ['', '종로구 미술관', '삼청동 미술관', '미술관', 3]) {
    assert.deepEqual(named({ category: '즐길거리', area: '삼청동', kind: '미술관', landmark }, '서울 종로구'), ['삼청동 미술관', '']);
  }
  assert.deepEqual(named({ category: '즐길거리', area: '수원시', kind: '없는 것' }), ['가볼만한곳', '']);
  assert.deepEqual(named(null as never), ['가볼만한곳', '']);
  assert.ok(Object.values(SEARCH_KINDS).flat().every((kind) => !/대형|감성|조용|유명|\s/.test(kind)));
});

test('AI가 멈추거나 이상한 답을 하면 이유를 알려준다', async () => {
  const fails = (message: string): Write => async function* () { yield '{"stops":['; throw new Error(message); };
  write = null;
  assert.equal((await call({})).status, 500);
  for (const [message, status, words] of [['429 RESOURCE_EXHAUSTED', 429, /횟수/], ['API_KEY_INVALID', 403, /GEMINI_API_KEY/], ['boom', 502, /멈췄/]] as const) {
    write = fails(message);
    assert.match((await linesOf(await call({}))).at(-1).error, words);
    const plain = await call({}, false);
    assert.equal(plain.status, status);
    assert.match((await plain.json()).error, words);
  }
  for (const answer of ['', '{', 'null', '{"stops":[]}', '{"stops":"x"}']) {
    write = async function* () { yield answer; };
    assert.match((await linesOf(await call({}))).at(-1).error, /멈췄/, answer);
  }
});

test('화면에서 그만두면 AI도 멈춘다', async () => {
  let started!: () => void;
  const begun = new Promise<void>((resolve) => (started = resolve));
  const ended = new Promise<void>((resolve) => {
    write = async function* (_p, _s, signal) {
      signal.addEventListener('abort', () => { stopped += 1; resolve(); });
      yield '{"stops":[';
      started();
      await ended;
    };
  });
  const abort = new AbortController();
  const response = call({}, true, abort.signal).then((r) => r.text());
  await begun;
  abort.abort();
  await assert.rejects(response);
  await ended;
  assert.equal(stopped, 1);
});

test('첫 AI가 늦거나 실패하면 다음 AI를 부르고, 먼저 끝난 답을 쓴다', async () => {
  const calls: string[] = [];
  const wait = (ms: number, signal: AbortSignal) => new Promise<void>((resolve, reject) => {
    const stop = () => { clearTimeout(timer); calls.push('stop'); reject(new Error('aborted')); };
    const timer = setTimeout(() => { signal.removeEventListener('abort', stop); resolve(); }, ms);
    signal.addEventListener('abort', stop);
  });
  const writer = (name: string, delay: number, answer: object | string, gap = 0): Write => async function* (_p, _s, signal) {
    calls.push(name);
    await wait(delay, signal);
    if (typeof answer === 'string') throw new Error(answer);
    const [head, ...tail] = pieces(answer, 60);
    yield head;
    if (gap) await wait(gap, signal);
    yield* tail;
  };
  const other = { ...course, courseTitle: '두 번째' };
  const go = async (...list: Write[]) => {
    writers = list;
    calls.length = 0;
    const last = (await linesOf(await call({}))).at(-1);
    return last.recommendation?.courseTitle ?? last.error;
  };
  // 제때 쓰고 있으면 하나만 부른다.
  assert.equal(await go(writer('a', 10, course, 35), writer('b', 0, other)), course.courseTitle);
  assert.deepEqual(calls, ['a']);
  // 조용하면 다음 AI도 부르고, 진 쪽은 멈춘다.
  assert.equal(await go(writer('a', 5_000, course), writer('b', 10, other)), '두 번째');
  assert.deepEqual(calls, ['a', 'b', 'stop']);
  assert.equal(await go(writer('a', 90, course), writer('b', 5_000, other)), course.courseTitle);
  assert.deepEqual(calls, ['a', 'b', 'stop']);
  // 쓰다가 멈춰도 다음 AI를 부른다.
  assert.equal(await go(writer('a', 0, course, 5_000), writer('b', 0, other)), '두 번째');
  assert.deepEqual(calls, ['a', 'b', 'stop']);
  // 앞의 AI가 조용하고 다음 AI가 실패해도, 끝없이 기다리지 않는다.
  assert.match(await go(writer('a', 5_000, course), writer('b', 0, '503 overloaded')), /답을 주지|멈췄/);
  const from = Date.now();
  assert.match(await go(writer('a', 5_000, course), writer('b', 0, course, 5_000), writer('c', 5_000, other)), /답을 주지 않았어요.*\(답 없음, 답 없음, 답 없음\)$/);
  assert.ok(Date.now() - from < 1_000);
  // 실패하면 기다리지 않고 바로 다음 AI를 부른다.
  assert.equal(await go(writer('a', 0, '503 overloaded'), writer('b', 0, other)), '두 번째');
  assert.equal(await go(writer('a', 0, { stops: [] }), writer('b', 0, other)), '두 번째');
  assert.match(await go(writer('a', 0, '429 RESOURCE_EXHAUSTED'), writer('b', 0, 'boom')), /횟수.*\(429, 답 이상\)$/);
  assert.match(await go(writer('a', 0, 'boom'), writer('b', 0, 'boom')), /멈췄/);
  await new Promise((resolve) => setTimeout(resolve, 100));
  assert.deepEqual(calls, ['a', 'b']);
  writers = null;
});

test('실제 Gemini 라이브러리로 조각조각 받은 답을 이어 붙인다', async () => {
  const gemini = express();
  let asked: any[] = [];
  let mode: 'ok' | 'event' | 'status' | 'open' = 'ok';
  gemini.use(express.json());
  gemini.post('*', (req, res) => {
    asked.push(req.body);
    if (mode === 'status') return void res.status(429).json({ error: { code: 429, message: 'quota', status: 'RESOURCE_EXHAUSTED' } });
    res.set('content-type', 'text/event-stream');
    const send = (event: object & { event_type: string }) => res.write(`event: ${event.event_type}\ndata: ${JSON.stringify(event)}\n\n`);
    const interaction = { id: 'i', status: 'in_progress', model: 'm', object: 'interaction' };
    send({ event_type: 'interaction.created', interaction } as never);
    send({ event_type: 'step.start', index: 0, step: { type: 'model_output' } } as never);
    if (mode === 'event') send({ event_type: 'error', error: { code: '429', message: 'RESOURCE_EXHAUSTED' } } as never);
    else {
      for (const text of pieces(course, 40)) send({ event_type: 'step.delta', index: 0, delta: { type: 'text', text } } as never);
      send({ event_type: 'step.stop', index: 0 } as never);
      send({ event_type: 'interaction.completed', interaction: { ...interaction, status: 'completed' } } as never);
      if (mode === 'open') return;
      res.write('event: done\ndata: [DONE]\n\n');
    }
    res.end();
  });
  const ai = new GoogleGenAI({ apiKey: 'test', httpOptions: { baseUrl: await listen(gemini) } });
  writers = geminiWriters(ai);
  const lines = await linesOf(await call({ picks: { ...FIRST_PICKS, long: '하루 종일' } }));
  assert.deepEqual(lines, [{ stops: 1, of: 4 }, { stops: 2, of: 4 }, { stops: 3, of: 4 }, { recommendation: named }]);
  assert.deepEqual([asked[0].model, asked[0].stream, asked.length], ['gemini-helium', true, 1]);
  assert.equal(asked[0].response_format.schema.properties.stops.minItems, 4);
  assert.equal(Object.keys(asked[0].response_format.schema.properties)[0], 'stops');
  for (const broken of ['event', 'status'] as const) {
    mode = broken;
    asked = [];
    assert.match((await linesOf(await call({}))).at(-1).error, /횟수/);
    // 모델마다 한 번씩만 부른다.
    assert.deepEqual(asked.map((a) => a.model), ['gemini-helium', 'gemini-3.5-flash-lite', 'gemini-3.8-flash']);
  }
  // 다 썼다고 하면 연결이 열려 있어도 끝낸다.
  mode = 'open';
  assert.deepEqual((await linesOf(await call({ picks: FIRST_PICKS }))).at(-1), { recommendation: named });
  writers = null;
});
