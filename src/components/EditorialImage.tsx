import { useState } from 'react';
import { MapPin } from 'lucide-react';
import { PHOTO_ASSETS } from '../data/seoulGyeonggiSpots';
import type { PhotoKey } from '../types';

interface EditorialImageProps {
  photoKey: PhotoKey;
  title?: string;
  className?: string;
  altOverride?: string;
}

export function EditorialImage({ photoKey, title, className = '', altOverride }: EditorialImageProps) {
  const [failed, setFailed] = useState(false);
  const asset = PHOTO_ASSETS[photoKey] ?? PHOTO_ASSETS.seongsu;

  if (failed) {
    return (
      <div
        className={`flex flex-col items-center justify-center bg-gradient-to-br ${asset.gradient} text-zinc-700 p-6 ${className}`}
        role="img"
        aria-label={altOverride || asset.alt}
      >
        <MapPin className="w-6 h-6 mb-2 opacity-60" aria-hidden="true" />
        <span className="text-sm font-medium text-center">{title || asset.label}</span>
      </div>
    );
  }

  return (
    <img
      src={asset.src}
      alt={altOverride || asset.alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={`object-cover ${className}`}
      loading="lazy"
    />
  );
}
