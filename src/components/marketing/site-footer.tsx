import { Logo } from "./logo";

export function SiteFooter() {
  return (
    <footer className="border-t border-line">
      <div className="mx-auto flex max-w-[1200px] flex-wrap items-center justify-between gap-6 px-5 py-10 text-sm text-subtle sm:px-8">
        <Logo />
        <nav aria-label="Footer" className="flex flex-wrap gap-6">
          <a href="#how-it-works" className="hover:text-fg">How it works</a>
          <a href="#fixes" className="hover:text-fg">Fixes</a>
          <a href="#pricing" className="hover:text-fg">Pricing</a>
          <a href="/login" className="hover:text-fg">Sign in</a>
        </nav>
        <p>© {new Date().getFullYear()} GEO Radar</p>
      </div>
    </footer>
  );
}
