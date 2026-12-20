import { permanentRedirect } from 'next/navigation';

/** Tasks moved to /app/tasks/[id]. */
export default async function LegacyTask({ params }: PageProps<'/app/org/tasks/[id]'>) {
  const { id } = await params;
  permanentRedirect(`/app/tasks/${encodeURIComponent(id)}`);
}
