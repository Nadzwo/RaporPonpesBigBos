export default function Loading() {
  return (
    <div
      className="min-h-dvh flex flex-col bg-[var(--canvas)]"
      role="status"
      aria-live="polite"
      aria-busy="true"
    >
      <span className="sr-only">Memuat halaman...</span>

      <header
        className="sticky top-0 z-40 bg-white/95 backdrop-blur-sm border-b border-[var(--border-soft)] shadow-[0_1px_2px_rgba(24,34,29,0.06)]"
        style={{ borderTop: '4px solid var(--green)' }}
        aria-hidden="true"
      >
        <div className="ledger-container py-3 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="skeleton-block w-10 h-10 shrink-0" />
            <div className="space-y-1.5">
              <div className="skeleton-block h-4 w-24" />
              <div className="skeleton-block h-3 w-36" />
            </div>
          </div>

          <div className="hidden md:flex items-center gap-2">
            <div className="skeleton-block h-9 w-24" />
            <div className="skeleton-block h-9 w-28" />
            <div className="skeleton-block h-9 w-20" />
            <div className="skeleton-block h-9 w-28" />
            <div className="skeleton-block h-9 w-24" />
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <div className="hidden sm:block skeleton-block h-8 w-20" />
            <div className="skeleton-block h-10 w-10" />
          </div>
        </div>
      </header>

      <main className="ledger-container app-main flex-1" aria-hidden="true">
        <div className="pb-6 border-b border-[var(--border-soft)] flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div className="space-y-2">
            <div className="skeleton-block h-8 w-64 max-w-full" />
            <div className="skeleton-block h-4 w-80 max-w-full" />
          </div>
          <div className="flex flex-wrap gap-3">
            <div className="skeleton-block h-11 w-44" />
            <div className="skeleton-block h-11 w-44" />
          </div>
        </div>

        <div className="mt-6 grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-7 card-ledger p-5 space-y-3">
            <div className="skeleton-block h-5 w-44" />
            <div className="skeleton-block h-3 w-64 max-w-full" />
            <div className="skeleton-block h-20 w-full mt-2" />
            <div className="skeleton-block h-20 w-full" />
          </div>

          <div className="lg:col-span-5 card-ledger p-5 space-y-3">
            <div className="skeleton-block h-5 w-40" />
            <div className="skeleton-block h-3 w-56 max-w-full" />
            <div className="skeleton-block h-16 w-full mt-2" />
            <div className="skeleton-block h-16 w-full" />
            <div className="skeleton-block h-16 w-full" />
          </div>
        </div>
      </main>

      <nav aria-hidden="true" className="mobile-bottom-nav">
        {Array.from({ length: 5 }, (_, i) => (
          <div key={i} className="min-h-[60px] flex flex-col items-center justify-center gap-1.5">
            <div className="skeleton-block w-5 h-5" />
            <div className="skeleton-block w-10 h-2.5" />
          </div>
        ))}
      </nav>
    </div>
  );
}
