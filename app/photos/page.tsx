import Image from 'next/image';

export default function PhotosPage() {
  return (
    <div className="py-8">
      <h1 className="text-3xl font-bold mb-8">Photos</h1>
      
      <div className="space-y-12">
        <div>
          <h2 className="text-xl font-semibold mb-4">Jerusalem - Wailing Wall</h2>
          <Image
            src="/images/wall.jpg"
            alt="Jerusalem Wailing Wall"
            width={1125}
            height={750}
            priority
            className="rounded-lg shadow-lg"
          />
        </div>

        <div>
          <h2 className="text-xl font-semibold mb-4">Red Sea</h2>
          <Image
            src="/images/red-sea.jpg"
            alt="Red Sea"
            width={1125}
            height={750}
            className="rounded-lg shadow-lg"
          />
        </div>
      </div>
    </div>
  );
}
