/** Shown while a route's server data loads (all storefront pages are dynamically rendered). */
export default function Loading() {
  return (
    <div role="status" aria-live="polite" className="min-h-[60vh] flex flex-col items-center justify-center gap-3 bg-[#faf8f3]">
      <span className="h-9 w-9 rounded-full border-[3px] border-[#E8E1D3] border-t-[#B81D24] animate-spin motion-reduce:animate-none" />
      <span className="text-xs font-medium text-stone-500">Loading…</span>
    </div>
  );
}
