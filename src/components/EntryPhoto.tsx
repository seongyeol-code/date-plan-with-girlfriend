import { useEffect, useState } from 'react';
import type { DiaryEntry } from '../types';
import { courseIdByName } from '../utils/courses';
import { CoursePhoto } from './ui';

export type LoadPhoto = (entry: Pick<DiaryEntry, 'id' | 'ownerId' | 'updatedAtMs'>) => Promise<string | null>;

interface Props {
  entry: DiaryEntry;
  version: number;
  loadPhoto: LoadPhoto;
  className?: string;
}

/** 직접 올린 사진이 있으면 그것을, 없으면 코스 사진을 보여준다. */
export function EntryPhoto({ entry, version, loadPhoto, className = '' }: Props) {
  const [photo, setPhoto] = useState<string | null>(null);
  const { id, ownerId, updatedAtMs } = entry;
  useEffect(() => {
    let alive = true;
    void loadPhoto({ id, ownerId, updatedAtMs }).then((data) => {
      if (alive) setPhoto(data);
    });
    return () => {
      alive = false;
    };
  }, [id, ownerId, updatedAtMs, version, loadPhoto]);

  if (photo) return <img src={photo} alt="" className={`object-cover ${className}`} />;
  return <CoursePhoto photoKey={entry.photoKey} courseId={courseIdByName(entry.title)} decorative className={className} />;
}
