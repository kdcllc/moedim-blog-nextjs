import Logo from './Logo';
import NavLinks from './NavLinks';

export default function Header() {
  return (
    <header id="site-header" className="sticky top-0 z-40 border-b border-line bg-canvas/85 backdrop-blur supports-[backdrop-filter]:bg-canvas/70">
      <div id="site-header-row" className="site-container flex h-16 items-center justify-between md:h-20">
        <Logo />
        <NavLinks />
      </div>
    </header>
  );
}
