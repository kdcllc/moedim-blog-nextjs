import type { Metadata } from 'next';
import { pageMetadata } from '../lib/seo/seo.mjs';
import Image from 'next/image';
import PageHero from '../components/PageHero';

export const metadata: Metadata = {
  ...pageMetadata({ path: '/photos' }),
  title: 'Photos',
  description: 'Photos from Israel: Jerusalem and the Red Sea.',
};

const photos = [
  { src: '/images/wall.jpg', alt: 'Jerusalem Wailing Wall', caption: 'Jerusalem - Wailing Wall' },
  { src: '/images/red-sea.jpg', alt: 'Red Sea', caption: 'Red Sea' },
];

export default function PhotosPage() {
  return (
    <div>
      <PageHero title="Photos" />

      <div className="space-y-12">
        {photos.map((photo, i) => (
          <figure key={photo.src}>
            <Image
              src={photo.src}
              alt={photo.alt}
              width={1125}
              height={750}
              sizes="(min-width: 1024px) 896px, 100vw"
              priority={i === 0}
              className="w-full h-auto rounded-xl border border-line"
            />
            <figcaption className="mt-3 text-sm text-ink-muted">{photo.caption}</figcaption>
          </figure>
        ))}
      </div>
    </div>
  );
}
