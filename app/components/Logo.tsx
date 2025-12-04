'use client';

import Image from 'next/image';
import Link from 'next/link';

type LogoProps = {
  size?: number; // square size in px
  href?: string; // link target
  ariaLabel?: string;
};

export default function Logo({ size = 64, href = '/', ariaLabel = 'Moedim.dev Home' }: LogoProps) {
  return (
    <Link href={href} aria-label={ariaLabel} className="flex items-center gap-3">
      <div
        className="logo-tile"
        style={{ width: size, height: size }}
      >
        <Image
          src="/images/logo.png"
          alt="Moedim.dev logo"
          width={size}
          height={size}
          priority
          className="rounded-md object-contain"
        />
      </div>
      <div className="leading-tight">
        <span className="block text-base font-medium text-stone-300">Moedim</span>
        <span className="block text-2xl font-bold text-stone-50">Blog</span>
      </div>
    </Link>
  );
}
