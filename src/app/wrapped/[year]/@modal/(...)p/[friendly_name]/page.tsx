import { notFound, redirect } from 'next/navigation';

import PhotoView from '@/app/components/PhotoView';
import { getPhotoBySlug, getPublishedPhotos, getRenamedSlug } from '@/lib/photos';
import { getPlaces } from '@/lib/places';
import { photoNeighbours } from '@/lib/photoSequence';
import { parseYear, yearQuery } from '@/lib/yearParam';

export const dynamic = 'force-dynamic';

type Props = {
  params: Promise<{ friendly_name: string }>;
  searchParams: Promise<{ year?: string | string[] }>;
};

/** The photo page, drawn over the story after a click on a slide (see wrapped/[year]/layout.tsx). */
export default async function PhotoOverStory({ params, searchParams }: Props) {
  const [{ friendly_name }, query] = await Promise.all([params, searchParams]);
  const [photo, places, all] = await Promise.all([
    getPhotoBySlug(friendly_name),
    getPlaces(),
    getPublishedPhotos(),
  ]);
  const year = parseYear(query.year);
  if (!photo) {
    // Renamed: send old links on. Temporary, as a photo can be renamed back.
    const renamed = await getRenamedSlug(friendly_name);
    if (renamed) redirect(`/p/${encodeURIComponent(renamed)}${yearQuery(year, true)}`);
    notFound();
  }

  const steps = photoNeighbours(all, friendly_name, year);
  return <PhotoView key={photo.id} photo={photo} places={places} mode="overlay" prev={steps.prev} next={steps.next} year={steps.year} />;
}
