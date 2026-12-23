'use client';

export function PaginationBar({
  totalItems,
  page,
  pageSize,
  onPageChange,
  onPageSizeChange,
  itemLabel = 'santri',
  scrollAnchorId
}: {
  totalItems: number;
  page: number;
  pageSize: number;
  onPageChange: (nextPage: number) => void;
  onPageSizeChange?: (nextSize: number) => void;
  itemLabel?: string;
  scrollAnchorId?: string;
}) {
  if (totalItems === 0) return null;

  const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));
  const safePage = Math.min(Math.max(1, page), totalPages);
  const start = (safePage - 1) * pageSize + 1;
  const end = Math.min(totalItems, safePage * pageSize);

  function goToPage(nextPage: number) {
    onPageChange(nextPage);
    if (typeof window === 'undefined') return;
    if (scrollAnchorId) {
      const el = document.getElementById(scrollAnchorId);
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'start' });
        return;
      }
    }
    if (window.scrollY > 320) {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }

  return (
    <div className="p-3.5 border-t border-[var(--border-soft)] bg-white flex flex-col sm:flex-row sm:items-center justify-between gap-3">
      <div className="text-xs text-[var(--ink-muted)] font-medium">
        Menampilkan{' '}
        <strong className="text-[var(--ink)]">{start === end ? start : `${start}-${end}`}</strong>{' '}
        dari <strong className="text-[var(--ink)]">{totalItems}</strong> {itemLabel}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {onPageSizeChange ? (
          <label className="inline-flex items-center gap-1.5 text-xs text-[var(--ink-muted)] mr-1">
            <span>Per halaman</span>
            <select
              aria-label="Jumlah data per halaman"
              value={pageSize}
              onChange={(e) => onPageSizeChange(Number(e.target.value))}
              className="field-select min-h-[44px] py-1 px-2 text-xs w-auto"
            >
              <option value={10}>10</option>
              <option value={25}>25</option>
              <option value={50}>50</option>
            </select>
          </label>
        ) : null}

        <button
          type="button"
          disabled={safePage <= 1}
          onClick={() => goToPage(safePage - 1)}
          className="btn-secondary min-h-[44px] px-3 text-xs"
        >
          Sebelumnya
        </button>

        <span className="text-xs font-semibold text-[var(--ink)] px-1 whitespace-nowrap">
          Hal. {safePage} / {totalPages}
        </span>

        <button
          type="button"
          disabled={safePage >= totalPages}
          onClick={() => goToPage(safePage + 1)}
          className="btn-secondary min-h-[44px] px-3 text-xs"
        >
          Berikutnya
        </button>
      </div>
    </div>
  );
}
