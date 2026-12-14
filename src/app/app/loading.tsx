export default function Loading() {
  return (
    <div role="status" className="flex min-h-28 items-center gap-3 text-sm text-muted">
      <span aria-hidden className="size-5 rounded-full border-2 border-mist border-t-forest motion-safe:animate-spin" />
      <span className="sr-only">Loading</span>
    </div>
  );
}
