/**
 * Grey shapes that stand in for content while it is on its way, so a tap
 * changes the screen at once instead of leaving the old page sitting there.
 */
export function Bar({ className = "" }: { className?: string }) {
  return (
    <span
      className={`block animate-pulse rounded-md bg-surface ${className}`}
    />
  );
}

export function CardSkeleton({ lines = 2 }: { lines?: number }) {
  return (
    <div className="card grid gap-3 p-4">
      <Bar className="h-5 w-2/5" />
      {Array.from({ length: lines }).map((_, line) => (
        <Bar key={line} className={line % 2 ? "h-4 w-3/5" : "h-4 w-4/5"} />
      ))}
    </div>
  );
}

/** A card holding a list of rows, like the people list. */
export function RowsSkeleton({ rows = 6 }: { rows?: number }) {
  return (
    <div className="card grid gap-0 px-4 py-0">
      {Array.from({ length: rows }).map((_, row) => (
        <span
          key={row}
          className="grid min-h-14 gap-2 border-t border-line py-3 first:border-t-0"
        >
          <Bar className="h-4 w-2/5" />
          <Bar className="h-3 w-1/4" />
        </span>
      ))}
    </div>
  );
}

/** The greeting strip at the top of Home. */
export function HeroSkeleton() {
  return (
    <div className="hero -mx-1 grid gap-3 rounded-2xl px-5 py-6 opacity-60 shadow-[var(--shadow-2)]">
      <span className="block h-7 w-40 animate-pulse rounded-md bg-page/30" />
      <span className="block h-4 w-52 animate-pulse rounded-md bg-page/20" />
    </div>
  );
}

/** A heading on its own, with the words that follow it. */
export function HeadingSkeleton({ width = "w-44" }: { width?: string }) {
  return <Bar className={`mt-2 h-8 ${width}`} />;
}

/** The shape of a page: a heading, then a few cards. */
export function PageSkeleton({ cards = 3 }: { cards?: number }) {
  return (
    <main aria-busy="true" aria-live="polite" className="max-w-3xl">
      <span className="sr-only">Loading</span>
      <Bar className="mt-2 h-8 w-44" />
      <div className="mt-6 grid gap-4">
        {Array.from({ length: cards }).map((_, card) => (
          <CardSkeleton key={card} />
        ))}
      </div>
    </main>
  );
}
