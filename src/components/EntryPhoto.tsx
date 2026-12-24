import { useEffect, useState } from 'react';
import type { DiaryEntry } from '../types';
import { CoursePhoto } from './ui';

interface Props {
  entry: DiaryEntry;
  version: number;
  loadPhoto: (id: string) => Promise<string | null>;
  className?: string;
}

/** 직접 올린 사진이 있으면 그것을, 없으면 코스 그림을 보여준다. */
export function EntryPhoto({ entry, version, loadPhoto, className = '' }: Props) {
  const [photo, setPhoto] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    void loadPhoto(entry.id).then((data) => {
      if (alive) setPhoto(data);
    });
    return () => {
      alive = false;
    };
  }, [entry.id, version, loadPhoto]);

  if (photo) return <img src={photo} alt="" className={`object-cover ${className}`} />;
  return <CoursePhoto photoKey={entry.photoKey} decorative className={className} />;
}
