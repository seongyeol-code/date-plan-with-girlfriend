import { Heart } from 'lucide-react';
import type { DiaryEntry } from '../types';
import { longDate } from '../utils/dates';
import { RATING_WORDS } from '../utils/diary';
import { EntryPhoto, type LoadPhoto } from './EntryPhoto';
import { BackButton } from './ui';

interface Props {
  entry: DiaryEntry;
  partnerName: string;
  loadPhoto: LoadPhoto;
  photoVersion: number;
  onBack: () => void;
}

/** 상대가 쓴 기록은 읽기만 한다. */
export function PartnerEntryView({ entry, partnerName, loadPhoto, photoVersion, onBack }: Props) {
  const places = entry.places.join(' → ');
  return (
    <article className="flex flex-col gap-5 max-w-[480px] mx-auto pb-6">
      <div className="relative -mx-5 -mt-5 md:mx-0 md:mt-0">
        <EntryPhoto
          entry={entry}
          version={photoVersion}
          loadPhoto={loadPhoto}
          className="block w-full h-[clamp(240px,44vh,420px)] md:rounded-3xl"
        />
        <BackButton onClick={onBack} className="absolute left-4 top-4 bg-white" />
      </div>
      <header className="flex flex-col gap-1.5">
        <h1 className="text-[28px] leading-9">{entry.title}</h1>
        <p className="text-base text-mocha">
          {longDate(entry.visitedDate)} · {partnerName}의 기록
        </p>
      </header>
      <div className="flex items-center justify-between">
        <p className="text-[17px] font-semibold">{RATING_WORDS[entry.rating] ?? ''}</p>
        <div role="img" aria-label={`하트 ${entry.rating}개`} className="flex gap-1.5 text-rose">
          {[1, 2, 3, 4, 5].map((n) => (
            <Heart key={n} aria-hidden="true" className="size-6" strokeWidth={1.6} fill={n <= entry.rating ? 'currentColor' : 'none'} />
          ))}
        </div>
      </div>
      {entry.memo && <p className="p-[18px] rounded-3xl bg-white border border-line text-[17px] leading-7 whitespace-pre-wrap">{entry.memo}</p>}
      {places !== entry.title && <p className="text-[15px] leading-[23px] text-mocha">{places}</p>}
    </article>
  );
}
