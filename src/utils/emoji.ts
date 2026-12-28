/** 게시물의 좋아요. 이모지와 같은 방식으로 저장한다. */
export const HEART = '2764-fe0f';

/** 고르기 창에 나오는 이모지. 한 줄에 일곱 개씩이다. */
export const EMOJI_CHOICES = [
  '😍', '🥰', '😘', '😊', '🤭', '😂', '🤣',
  '🥹', '😭', '😢', '😮', '😳', '😎', '🤩',
  '😋', '🤤', '😴', '😤', '🥺', '🫠', '🙃',
  '👍', '👏', '🙌', '🙏', '💪', '✌️', '🫶',
  '💕', '💖', '💯', '🔥', '✨', '🎉', '🌸',
  '🐻', '🐰', '📸', '☕', '🍰', '🍜', '🍻',
];

/** 댓글 칸 위에서 바로 넣는 이모지 */
export const QUICK_EMOJIS = ['❤️', '🙌', '🔥', '👏', '😢', '😍', '😮', '😂'];

const KEY = /^[0-9a-f]{2,6}(-[0-9a-f]{2,6}){0,11}$/;

/**
 * 이모지를 "1f602" 같은 글자로 바꾼다. 문서 이름에도 쓰기 때문에 영문과 숫자만 남긴다.
 * firestore.rules의 isValidReaction과 같은 모양이어야 한다.
 */
export function emojiKey(emoji: string): string {
  const key = Array.from(emoji, (c) => (c.codePointAt(0) ?? 0).toString(16).padStart(2, '0')).join('-');
  return key === '2764' ? HEART : key;
}

/** 저장된 글자를 이모지로 되돌린다. 모양이 다르면 null */
export function emojiOf(key: string): string | null {
  if (!KEY.test(key)) return null;
  const points = key.split('-').map((hex) => parseInt(hex, 16));
  return points.every((p) => p <= 0x10ffff) ? String.fromCodePoint(...points) : null;
}

/** 키보드로 넣은 글에서 마지막 이모지 하나를 꺼낸다. 가족이나 피부색처럼 여러 글자로 된 이모지도 하나로 본다. */
export function lastEmoji(text: string): string | null {
  const letters = Array.from(new Intl.Segmenter('ko', { granularity: 'grapheme' }).segment(text), (s) => s.segment);
  return letters.findLast((s) => /\p{Extended_Pictographic}|\p{Regional_Indicator}|\u20e3/u.test(s) && KEY.test(emojiKey(s))) ?? null;
}
