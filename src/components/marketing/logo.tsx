export function Logo({ className }: { className?: string }) {
  return (
    <span className={className}>
      <span className="inline-flex items-center gap-2 text-[15px] font-semibold tracking-[-0.02em] text-fg">
        <svg viewBox="0 0 20 20" className="size-5" aria-hidden="true">
          <circle cx="10" cy="10" r="8.5" fill="none" stroke="currentColor" strokeOpacity="0.25" />
          <circle cx="10" cy="10" r="4.5" fill="none" stroke="currentColor" strokeOpacity="0.25" />
          <path d="M10 10 L10 1.5 A8.5 8.5 0 0 1 18 7.2 Z" fill="var(--color-accent)" fillOpacity="0.9" />
          <circle cx="13.6" cy="6.2" r="1.3" fill="var(--color-fg)" />
        </svg>
        GEO Radar
      </span>
    </span>
  );
}
