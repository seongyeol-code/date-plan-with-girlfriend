import { useState } from 'react';
import { Heart } from 'lucide-react';

export type MascotVariant = 'date' | 'weather' | 'diary';

const MASCOT_ASSETS: Record<MascotVariant, { src: string; alt: string; caption: string }> = {
  date: {
    src: '/src/assets/images/mascot_couple_date_1797523232736.jpg',
    alt: '아이스 라떼와 하트 풍선을 들고 나란히 웃고 있는 귀여운 곰돌이와 토끼 커플 캐릭터',
    caption: '두빈 커플 데이트 메이트',
  },
  weather: {
    src: '/src/assets/images/mascot_couple_weather_1797523233730.jpg',
    alt: '노란 우산을 함께 쓰고 웃는 곰돌이와 토끼 캐릭터, 위로 해와 구름이 떠 있는 일러스트',
    caption: '날씨 요정 곰돌이와 토끼',
  },
  diary: {
    src: '/src/assets/images/mascot_couple_diary_1797523231150.jpg',
    alt: '라떼와 크루아상을 곁에 두고 분홍색 커플 다이어리를 함께 적는 곰돌이와 토끼 캐릭터',
    caption: '추억 기록하는 두빈이들',
  },
};

interface MascotArtworkProps {
  variant: MascotVariant;
  className?: string;
}

export function MascotArtwork({ variant, className = '' }: MascotArtworkProps) {
  const [failed, setFailed] = useState(false);
  const asset = MASCOT_ASSETS[variant];

  if (failed) {
    return (
      <div
        className={`flex flex-col items-center justify-center bg-[#FFF4EB] text-[#755E57] p-4 ${className}`}
        role="img"
        aria-label={asset.alt}
      >
        <Heart className="w-6 h-6 text-[#E55B73] mb-1.5" fill="currentColor" aria-hidden="true" />
        <span className="text-xs font-medium text-center">{asset.caption}</span>
      </div>
    );
  }

  return (
    <img
      src={asset.src}
      alt={asset.alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={`object-cover ${className}`}
      loading="lazy"
    />
  );
}
