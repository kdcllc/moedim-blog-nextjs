import Link from 'next/link';
import ShofarMark from './ShofarMark';

type LogoProps = {
  href?: string;
  className?: string;
};

export default function Logo({ href = '/', className = '' }: LogoProps) {
  return (
    <Link
      href={href}
      aria-label="Moedim.dev — home"
      className={`inline-flex items-center gap-2 sm:gap-3 rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-canvas ${className}`}
    >
      <ShofarMark className="h-8 w-auto sm:h-10 text-accent" />
      <span className="flex flex-col leading-tight">
        <span className="font-serif text-[1.05rem] sm:text-[1.25rem] font-semibold">
          <span className="text-ink">Moedim</span>
          <span className="text-accent">.dev</span>
        </span>
        <span className="hidden text-xs uppercase tracking-[0.15em] text-ink-subtle sm:block">
          Appointed Times
        </span>
      </span>
    </Link>
  );
}
