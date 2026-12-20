export default function Loading() {
  return (
    <div role="status" aria-label="Загрузка" className="grid gap-4">
      <div className="skeleton h-9 w-64 max-w-full" />
      <div className="skeleton h-4 w-96 max-w-full" />
      <div className="mt-4 grid gap-3 sm:grid-cols-3">
        <div className="skeleton h-28" /><div className="skeleton h-28" /><div className="skeleton h-28" />
      </div>
      <div className="skeleton h-64" />
    </div>
  );
}
