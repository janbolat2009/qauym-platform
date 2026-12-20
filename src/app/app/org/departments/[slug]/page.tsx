import { permanentRedirect } from 'next/navigation';

/** Department workspaces moved to /app/departments/[slug]. */
export default async function LegacyDepartment({ params }: PageProps<'/app/org/departments/[slug]'>) {
  const { slug } = await params;
  permanentRedirect(`/app/departments/${encodeURIComponent(slug)}`);
}
