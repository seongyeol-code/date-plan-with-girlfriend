import { useEffect, useState } from 'react';
import type { DiaryEntry } from '../types';
import { courseIdByName } from '../utils/courses';
import { photoIdsOf } from '../utils/diary';
import { CoursePhoto } from './ui';

export type LoadPhoto = (
  entry: Pick<DiaryEntry, 'id' | 'ownerId' | 'updatedAtMs'>,
  photoId: string,
) => Promise<string | null>;

interface Props {
  entry: DiaryEntry;
  loadPhoto: LoadPhoto;
  className?: string;
}

/** 직접 올린 사진이 있으면 대표 사진을, 없으면 코스 사진을 보여준다. */
export function EntryPhoto({ entry, loadPhoto, className = '' }: Props) {
  const [photo, setPhoto] = useState<string | null>(null);
  const { id, ownerId, updatedAtMs } = entry;
  const cover = photoIdsOf(entry)[0];
  useEffect(() => {
    let alive = true;
    const loading = cover ? loadPhoto({ id, ownerId, updatedAtMs }, cover) : Promise.resolve(null);
    void loading.then((data) => {
      if (alive) setPhoto(data);
    });
    return () => {
      alive = false;
    };
  }, [id, ownerId, updatedAtMs, cover, loadPhoto]);

  if (photo) return <img src={photo} alt="" className={`object-cover ${className}`} />;
  return <CoursePhoto photoKey={entry.photoKey} courseId={courseIdByName(entry.title)} decorative className={className} />;
}
