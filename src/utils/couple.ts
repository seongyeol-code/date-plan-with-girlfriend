/** 헷갈리는 I, O, 0, 1을 뺀 32글자. firestore.rules의 isInviteCode와 같아야 한다. */
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const CODE_LENGTH = 8;
export const NAME_MAX = 20;

export function makeInviteCode(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(CODE_LENGTH));
  return Array.from(bytes, (b) => ALPHABET[b % ALPHABET.length]).join('');
}

export function makeCoupleId(): string {
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join('');
}

/** 소문자, 띄어쓰기, 줄표가 섞여도 받아 준다. */
export function cleanCode(raw: string): string {
  return raw.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, CODE_LENGTH);
}

export function isInviteCode(code: string): boolean {
  return code.length === CODE_LENGTH && [...code].every((c) => ALPHABET.includes(c));
}

export function showCode(code: string): string {
  return `${code.slice(0, 4)}-${code.slice(4)}`;
}

/** 계정 이름에서 부르는 이름만 꺼낸다. "윤두빈"은 "두빈", "두빈 윤"은 "두빈". 확신이 없으면 그대로 둔다. */
export function givenName(fullName: string): string {
  const name = fullName.trim();
  if (/^[가-힣]{3}$/.test(name)) return name.slice(1);
  const [first] = name.split(/\s+/);
  return first.slice(0, NAME_MAX);
}

function hasFinalConsonant(word: string): boolean {
  const code = word.charCodeAt(word.length - 1) - 0xac00;
  return code >= 0 && code <= 11171 && code % 28 !== 0;
}

/** 두빈과, 민지와 */
export function withAnd(name: string): string {
  return `${name}${hasFinalConsonant(name) ? '과' : '와'}`;
}

/** 두빈이, 민지가 */
export function withSubject(name: string): string {
  return `${name}${hasFinalConsonant(name) ? '이' : '가'}`;
}
