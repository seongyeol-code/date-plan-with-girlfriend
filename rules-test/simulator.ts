/**
 * firestore.rules 파일을 그대로 읽어 요청을 허용할지 판정하는 시험용 해석기.
 * 공식 Firestore 에뮬레이터를 쓸 수 없는 곳에서 규칙을 시험하려고 만들었다. 앱에는 들어가지 않는다.
 *
 * 규칙 언어 중 이 저장소에서 쓰는 부분만 지원하고, 모르는 문법이나 함수가 나오면 멈춘다.
 * 공식 문서의 동작을 따른다: 오류가 나면 거부, matches()는 전체 일치, 목록 조회는 조회 조건만으로
 * 허용이 증명되어야 하고, get()은 저장 전, getAfter()는 같은 묶음을 모두 저장한 뒤의 값을 본다.
 */

export type Json = null | boolean | number | string | Json[] | { [key: string]: Json };
export type Doc = { [key: string]: Json };
export interface Auth {
  uid: string;
  token: { email_verified: boolean };
}
export type Write =
  | { type: 'set' | 'update'; path: string; data: Doc }
  | { type: 'delete'; path: string };

export const SERVER_TIME: Doc = { __now: true };
export const timestamp = (ms: number): Doc => ({ __ts: ms });

export class PermissionDenied extends Error {}
class RuleError extends Error {}

type Expr = (scope: Scope) => unknown;
interface Fn {
  params: string[];
  lets: [string, Expr][];
  body: Expr;
  home: Scope | null;
}
interface Block {
  segments: { name: string; kind: 'text' | 'one' | 'rest' }[];
  allows: { methods: string[]; condition: Expr }[];
  functions: Map<string, Omit<Fn, 'home'>>;
  children: Block[];
}
class Scope {
  vars = new Map<string, unknown>();
  functions = new Map<string, Fn>();
  constructor(readonly parent: Scope | null, readonly env: Env) {}
  lookup(name: string): unknown {
    if (this.vars.has(name)) return this.vars.get(name);
    if (this.parent) return this.parent.lookup(name);
    throw new RuleError(`unknown variable ${name}`);
  }
  fn(name: string): Fn | null {
    return this.functions.get(name) ?? this.parent?.fn(name) ?? null;
  }
}
interface Env {
  before: Map<string, Doc>;
  after: Map<string, Doc>;
  reads: Set<string>;
}

class PathValue {
  constructor(readonly value: string) {}
}
class SetValue {
  constructor(readonly items: unknown[]) {}
}
class DiffValue {
  constructor(readonly after: Doc, readonly before: Doc) {}
}
class DurationValue {
  constructor(readonly ms: number) {}
}

const isTs = (v: unknown): v is { __ts: number } => typeof v === 'object' && v !== null && '__ts' in v;
const isMap = (v: unknown): v is Doc =>
  typeof v === 'object' && v !== null && !Array.isArray(v) && !isTs(v) && Object.getPrototypeOf(v) === Object.prototype;

function equal(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (isTs(a) && isTs(b)) return a.__ts === b.__ts;
  if (Array.isArray(a) && Array.isArray(b)) return a.length === b.length && a.every((x, i) => equal(x, b[i]));
  if (a instanceof SetValue && b instanceof SetValue)
    return a.items.length === b.items.length && a.items.every((x) => b.items.some((y) => equal(x, y)));
  if (isMap(a) && isMap(b)) {
    const keys = Object.keys(a);
    return keys.length === Object.keys(b).length && keys.every((k) => k in b && equal(a[k], b[k]));
  }
  return false;
}

class Parser {
  private at = 0;
  constructor(private readonly src: string) {}

  private skip(): void {
    for (;;) {
      const m = /^(\s+|\/\/[^\n]*|\/\*[\s\S]*?\*\/)/.exec(this.src.slice(this.at, this.at + 4000));
      if (!m) return;
      this.at += m[0].length;
    }
  }
  private fail(what: string): never {
    const line = this.src.slice(0, this.at).split('\n').length;
    throw new Error(`firestore.rules ${line}행: ${what} 앞에서 멈춤: ${this.src.slice(this.at, this.at + 40)}`);
  }
  private peek(token: string): boolean {
    this.skip();
    if (!this.src.startsWith(token, this.at)) return false;
    return !/\w$/.test(token) || !/\w/.test(this.src[this.at + token.length] ?? '');
  }
  private take(token: string): boolean {
    if (!this.peek(token)) return false;
    this.at += token.length;
    return true;
  }
  private need(token: string): void {
    if (!this.take(token)) this.fail(`'${token}'가 필요한 곳`);
  }
  private word(): string {
    this.skip();
    const m = /^[A-Za-z_]\w*/.exec(this.src.slice(this.at, this.at + 200));
    if (!m) this.fail('이름이 필요한 곳');
    this.at += m[0].length;
    return m[0];
  }

  parse(): Block {
    this.need('rules_version');
    this.need('=');
    this.string();
    this.need(';');
    this.need('service');
    this.need('cloud.firestore');
    this.need('{');
    this.need('match');
    const root = this.match();
    this.need('}');
    this.skip();
    if (this.at < this.src.length) this.fail('끝나야 할 곳');
    return root;
  }

  private match(): Block {
    const block: Block = { segments: [], allows: [], functions: new Map(), children: [] };
    this.skip();
    while (this.src[this.at] === '/') {
      const m = /^\/(?:\{(\w+)(=\*\*)?\}|([\w-]+))/.exec(this.src.slice(this.at, this.at + 200));
      if (!m) this.fail('경로');
      this.at += m[0].length;
      block.segments.push(m[3] ? { name: m[3], kind: 'text' } : { name: m[1], kind: m[2] ? 'rest' : 'one' });
    }
    this.need('{');
    while (!this.take('}')) {
      if (this.take('function')) {
        const name = this.word();
        block.functions.set(name, this.fn());
      } else if (this.take('match')) {
        block.children.push(this.match());
      } else if (this.take('allow')) {
        const methods: string[] = [];
        do {
          const m = this.word();
          methods.push(...(m === 'read' ? ['get', 'list'] : m === 'write' ? ['create', 'update', 'delete'] : [m]));
        } while (this.take(','));
        this.need(':');
        this.need('if');
        const condition = this.expr();
        this.need(';');
        block.allows.push({ methods, condition });
      } else this.fail('규칙');
    }
    return block;
  }

  private fn(): Omit<Fn, 'home'> {
    const params: string[] = [];
    this.need('(');
    while (!this.take(')')) {
      params.push(this.word());
      this.take(',');
    }
    this.need('{');
    const lets: [string, Expr][] = [];
    while (this.take('let')) {
      const name = this.word();
      this.need('=');
      lets.push([name, this.expr()]);
      this.need(';');
    }
    this.need('return');
    const body = this.expr();
    this.need(';');
    this.need('}');
    return { params, lets, body };
  }

  private expr(): Expr {
    const test = this.or();
    if (!this.take('?')) return test;
    const yes = this.expr();
    this.need(':');
    const no = this.expr();
    return (s) => (bool(test(s)) ? yes(s) : no(s));
  }
  /** 한쪽에서 오류가 나도 다른 쪽만으로 답이 정해지면 그 답을 쓴다. */
  private logic(next: () => Expr, token: '||' | '&&'): Expr {
    let left = next();
    while (this.take(token)) {
      const a = left;
      const b = next();
      const decisive = token === '||';
      left = (s) => {
        let failure: unknown;
        try {
          if (bool(a(s)) === decisive) return decisive;
        } catch (e) {
          failure = e;
        }
        const right = bool(b(s));
        if (right === decisive) return decisive;
        if (failure) throw failure;
        return right;
      };
    }
    return left;
  }
  private or(): Expr {
    return this.logic(() => this.and(), '||');
  }
  private and(): Expr {
    return this.logic(() => this.relation(), '&&');
  }
  private relation(): Expr {
    const left = this.sum();
    for (const op of ['==', '!=', '<=', '>=', '<', '>', 'in', 'is'] as const) {
      if (!this.take(op)) continue;
      if (op === 'is') {
        const type = this.word();
        return (s) => isType(left(s), type);
      }
      const right = this.sum();
      return (s) => {
        const a = left(s);
        const b = right(s);
        if (op === '==') return equal(a, b);
        if (op === '!=') return !equal(a, b);
        if (op === 'in') {
          if (Array.isArray(b)) return b.some((x) => equal(x, a));
          if (b instanceof SetValue) return b.items.some((x) => equal(x, a));
          if (isMap(b)) return typeof a === 'string' && Object.hasOwn(b, a);
          throw new RuleError('in needs a list or map');
        }
        const [x, y] = [a, b].map((v) => (isTs(v) ? v.__ts : v));
        if (typeof x !== typeof y || isTs(a) !== isTs(b) || !['number', 'string'].includes(typeof x)) throw new RuleError('cannot compare');
        const p = x as number;
        const q = y as number;
        return op === '<' ? p < q : op === '>' ? p > q : op === '<=' ? p <= q : p >= q;
      };
    }
    return left;
  }
  private sum(): Expr {
    let left = this.unary();
    for (;;) {
      const op = this.take('+') ? '+' : this.take('-') ? '-' : null;
      if (!op) return left;
      const a = left;
      const b = this.unary();
      left = (s) => {
        const x = a(s);
        const y = b(s);
        const sign = op === '+' ? 1 : -1;
        if (isTs(x) && y instanceof DurationValue) return timestamp(x.__ts + sign * y.ms);
        if (typeof x === 'number' && typeof y === 'number') return x + sign * y;
        if (op === '+' && typeof x === 'string' && typeof y === 'string') return x + y;
        throw new RuleError('cannot add');
      };
    }
  }
  private unary(): Expr {
    if (!this.peek('!=') && this.take('!')) {
      const e = this.unary();
      return (s) => !bool(e(s));
    }
    return this.postfix();
  }
  private args(close: string): Expr[] {
    const list: Expr[] = [];
    while (!this.take(close)) {
      list.push(this.expr());
      if (!this.peek(close)) this.need(',');
    }
    return list;
  }
  private postfix(): Expr {
    let value = this.primary();
    for (;;) {
      const target = value;
      if (this.take('.')) {
        const name = this.word();
        if (this.take('(')) {
          const args = this.args(')');
          value = (s) => callMethod(target(s), name, args.map((a) => a(s)));
        } else value = (s) => property(target(s), name);
      } else if (this.take('[')) {
        const index = this.expr();
        this.need(']');
        value = (s) => {
          const t = target(s);
          const i = index(s);
          if (Array.isArray(t) && typeof i === 'number') {
            if (i < 0 || i >= t.length) throw new RuleError('index out of range');
            return t[i];
          }
          if (isMap(t) && typeof i === 'string') return property(t, i);
          throw new RuleError('cannot index');
        };
      } else return value;
    }
  }
  private string(): string {
    this.skip();
    const m = /^'((?:[^'\\]|\\.)*)'|^"((?:[^"\\]|\\.)*)"/.exec(this.src.slice(this.at, this.at + 2000));
    if (!m) this.fail('문자열');
    this.at += m[0].length;
    return (m[1] ?? m[2]).replace(/\\(.)/g, (_, c: string) => (c === 'n' ? '\n' : c === 't' ? '\t' : c));
  }
  private path(): Expr {
    const parts: (string | Expr)[] = [];
    while (this.src[this.at] === '/') {
      this.at += 1;
      if (this.src.startsWith('$(', this.at)) {
        this.at += 2;
        parts.push(this.expr());
        this.need(')');
      } else {
        const m = /^[\w-]+/.exec(this.src.slice(this.at, this.at + 200));
        if (!m) this.fail('경로');
        this.at += m[0].length;
        parts.push(m[0]);
      }
    }
    return (s) =>
      new PathValue(
        parts
          .map((p) => {
            const v = typeof p === 'string' ? p : p(s);
            if (typeof v !== 'string' || v === '' || v.includes('/')) throw new RuleError('bad path segment');
            return v;
          })
          .join('/'),
      );
  }
  private primary(): Expr {
    this.skip();
    const c = this.src[this.at];
    if (c === '/') return this.path();
    if (c === "'" || c === '"') {
      const v = this.string();
      return () => v;
    }
    if (this.take('(')) {
      const e = this.expr();
      this.need(')');
      return e;
    }
    if (this.take('[')) {
      const items = this.args(']');
      return (s) => items.map((i) => i(s));
    }
    const num = /^\d+(\.\d+)?/.exec(this.src.slice(this.at, this.at + 30));
    if (num) {
      this.at += num[0].length;
      const v = Number(num[0]);
      return () => v;
    }
    const name = this.word();
    if (name === 'true' || name === 'false') return () => name === 'true';
    if (name === 'null') return () => null;
    if (this.take('(')) {
      const args = this.args(')');
      return (s) => callFunction(s, name, args.map((a) => a(s)));
    }
    if (name === 'duration') return () => 'duration-namespace';
    return (s) => s.lookup(name);
  }
}

function bool(v: unknown): boolean {
  if (typeof v !== 'boolean') throw new RuleError('expected a boolean');
  return v;
}

function isType(v: unknown, type: string): boolean {
  switch (type) {
    case 'string':
      return typeof v === 'string';
    case 'bool':
      return typeof v === 'boolean';
    case 'int':
      return typeof v === 'number' && Number.isInteger(v);
    case 'number':
      return typeof v === 'number';
    case 'list':
      return Array.isArray(v);
    case 'map':
      return isMap(v);
    case 'timestamp':
      return isTs(v);
    default:
      throw new Error(`시험기가 모르는 자료형: ${type}`);
  }
}

function property(target: unknown, name: string): unknown {
  if (!isMap(target) || !Object.hasOwn(target, name)) throw new RuleError(`no property ${name}`);
  return target[name];
}

function callMethod(target: unknown, name: string, args: unknown[]): unknown {
  const [arg] = args;
  const has = (list: unknown[], x: unknown) => list.some((y) => equal(x, y));
  if (target === 'duration-namespace' && name === 'value') {
    const unit = { h: 3_600_000, m: 60_000, s: 1000 }[args[1] as string];
    if (typeof arg === 'number' && unit) return new DurationValue(arg * unit);
  }
  if (typeof target === 'string') {
    if (name === 'size') return [...target].length;
    if (name === 'matches' && typeof arg === 'string') return new RegExp(`^(?:${arg})$`, 'u').test(target);
  }
  const items = Array.isArray(target) ? target : target instanceof SetValue ? target.items : null;
  if (items) {
    const others = Array.isArray(arg) ? arg : arg instanceof SetValue ? arg.items : null;
    if (name === 'size') return items.length;
    if (name === 'concat' && Array.isArray(target) && Array.isArray(arg)) return [...target, ...arg];
    if (others && name === 'removeAll' && Array.isArray(target)) return target.filter((x) => !has(others, x));
    if (others && name === 'hasAll') return others.every((x) => has(items, x));
    if (others && name === 'hasAny') return others.some((x) => has(items, x));
    if (others && name === 'hasOnly') return items.every((x) => has(others, x));
  }
  if (isMap(target)) {
    if (name === 'get' && typeof arg === 'string' && args.length === 2) return Object.hasOwn(target, arg) ? target[arg] : args[1];
    if (name === 'keys') return Object.keys(target);
    if (name === 'size') return Object.keys(target).length;
    if (name === 'diff' && isMap(arg)) return new DiffValue(target, arg);
  }
  if (target instanceof DiffValue && name === 'affectedKeys') {
    const { after, before } = target;
    const keys = new Set([...Object.keys(after), ...Object.keys(before)]);
    return new SetValue([...keys].filter((k) => !(k in after && k in before && equal(after[k], before[k]))));
  }
  const known = ['size', 'matches', 'concat', 'hasAll', 'hasAny', 'hasOnly', 'keys', 'diff', 'affectedKeys', 'value', 'get', 'removeAll'];
  if (!known.includes(name)) throw new Error(`시험기가 모르는 함수: ${name}()`);
  throw new RuleError(`${name}() does not fit this value`);
}

const DOCS = '/documents/';
function callFunction(scope: Scope, name: string, args: unknown[]): unknown {
  if (['get', 'getAfter', 'exists', 'existsAfter'].includes(name)) {
    const full = args[0];
    if (!(full instanceof PathValue)) throw new RuleError('path expected');
    const path = `/${full.value}`.slice(`/${full.value}`.indexOf(DOCS) + DOCS.length);
    const { env } = scope;
    env.reads.add(path);
    if (env.reads.size > 10) throw new RuleError('too many document reads');
    const doc = (name.endsWith('After') ? env.after : env.before).get(path);
    if (name.startsWith('exists')) return doc !== undefined;
    return doc === undefined ? null : { data: doc };
  }
  const fn = scope.fn(name);
  if (!fn?.home) throw new Error(`시험기가 모르는 함수: ${name}()`);
  if (fn.params.length !== args.length) throw new RuleError('wrong number of arguments');
  const local = new Scope(fn.home, scope.env);
  fn.params.forEach((p, i) => local.vars.set(p, args[i]));
  for (const [key, value] of fn.lets) local.vars.set(key, value(local));
  return fn.body(local);
}

function resolveTime(value: Json, now: number): Json {
  if (Array.isArray(value)) return value.map((v) => resolveTime(v, now));
  if (isMap(value)) {
    if ('__now' in value) return timestamp(now);
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, resolveTime(v, now)]));
  }
  return value;
}

/** update()는 "names.uid" 같은 점 경로로 안쪽 값만 바꿀 수 있다. */
function applyUpdate(before: Doc, change: Doc): Doc {
  const next = structuredClone(before);
  for (const [key, value] of Object.entries(change)) {
    const parts = key.split('.');
    let target = next;
    for (const part of parts.slice(0, -1)) {
      if (!isMap(target[part])) target[part] = {};
      target = target[part] as Doc;
    }
    target[parts[parts.length - 1]] = value;
  }
  return next;
}

export class FirestoreSimulator {
  docs = new Map<string, Doc>();
  now: number;
  private readonly root: Block;

  constructor(rules: string, now = Date.UTC(2026, 11, 24, 9)) {
    this.root = new Parser(rules).parse();
    this.now = now;
  }

  private allowed(method: string, path: string, auth: Auth | null, before: Doc | undefined, after: Doc | undefined, state: Env): boolean {
    const request: Record<string, unknown> = {
      auth: auth && { uid: auth.uid, token: auth.token },
      time: timestamp(this.now),
      method,
    };
    if (after) request.resource = { data: after };
    const env: Env = { ...state, reads: new Set() };
    const base = new Scope(null, env);
    base.vars.set('request', request);
    base.vars.set('resource', before ? { data: before } : null);

    const visit = (block: Block, rest: string[], parent: Scope): boolean => {
      const scope = new Scope(parent, env);
      let left = rest;
      for (const seg of block.segments) {
        if (seg.kind === 'rest') {
          scope.vars.set(seg.name, new PathValue(left.join('/')));
          left = [];
          break;
        }
        const [head, ...tail] = left;
        if (head === undefined || (seg.kind === 'text' && seg.name !== head)) return false;
        if (seg.kind === 'one') scope.vars.set(seg.name, head);
        left = tail;
      }
      for (const [name, fn] of block.functions) scope.functions.set(name, { ...fn, home: scope });
      if (left.length === 0) {
        for (const rule of block.allows) {
          if (!rule.methods.includes(method)) continue;
          try {
            if (rule.condition(scope) === true) return true;
          } catch (e) {
            if (!(e instanceof RuleError)) throw e;
          }
        }
      }
      return block.children.some((child) => visit(child, left, scope));
    };
    return visit(this.root, ['databases', '(default)', 'documents', ...path.split('/')], base);
  }

  get(auth: Auth | null, path: string): Doc | null {
    const doc = this.docs.get(path);
    const env = { before: this.docs, after: this.docs, reads: new Set<string>() };
    if (!this.allowed('get', path, auth, doc, undefined, env)) throw new PermissionDenied(`get ${path}`);
    return doc ?? null;
  }

  /** where는 "필드 == 값" 조건들. 조건에 없는 필드에 기대는 규칙은 실제 서버처럼 거부한다. */
  list(auth: Auth | null, collection: string, where: Doc = {}): { id: string; data: Doc }[] {
    const env = { before: this.docs, after: this.docs, reads: new Set<string>() };
    if (!this.allowed('list', `${collection}/any-id`, auth, where, undefined, env)) throw new PermissionDenied(`list ${collection}`);
    return [...this.docs]
      .filter(([p]) => p.startsWith(`${collection}/`) && !p.slice(collection.length + 1).includes('/'))
      .filter(([, d]) => Object.entries(where).every(([k, v]) => equal(d[k], v)))
      .map(([p, data]) => ({ id: p.slice(collection.length + 1), data }));
  }

  /** 여러 쓰기를 한 묶음으로 저장한다. 하나라도 거부되면 아무것도 저장하지 않는다. */
  commit(auth: Auth | null, writes: Write[]): void {
    const after = new Map(this.docs);
    for (const w of writes) {
      if (w.type === 'delete') after.delete(w.path);
      else {
        const data = resolveTime(w.data, this.now) as Doc;
        const old = after.get(w.path);
        if (w.type === 'update' && !old) throw new Error(`not-found ${w.path}`);
        after.set(w.path, w.type === 'update' ? applyUpdate(old as Doc, data) : data);
      }
    }
    for (const w of writes) {
      const before = this.docs.get(w.path);
      const method = w.type === 'delete' ? 'delete' : before ? 'update' : 'create';
      const env = { before: this.docs, after, reads: new Set<string>() };
      if (!this.allowed(method, w.path, auth, before, w.type === 'delete' ? undefined : after.get(w.path), env)) {
        throw new PermissionDenied(`${method} ${w.path}`);
      }
    }
    this.docs = after;
  }
}
