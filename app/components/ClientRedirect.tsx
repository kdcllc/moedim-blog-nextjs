'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';

export default function ClientRedirect({ to }: { to: string }) {
  const router = useRouter();

  useEffect(() => {
    router.replace(to);
  }, [router, to]);

  return (
    <>
      <meta httpEquiv="refresh" content={`0;url=${to}`} />
      <p className="text-ink-muted">
        <a href={to} className="underline hover:text-accent">
          Tags now live in search — continue to search
        </a>
      </p>
    </>
  );
}
