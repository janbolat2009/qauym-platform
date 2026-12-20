import 'server-only';
import { cache } from 'react';
import { pageCtx, orNotFound } from '@/server/page';
import { departmentOverview } from '@/server/domain/departments';
import { isDeptSlug } from '@/server/authz';
import { notFound } from 'next/navigation';

/** One overview per request, shared by the department layout and its tabs. Access is checked inside. */
export const loadDepartment = cache(async (slug: string) => {
  if (!isDeptSlug(slug)) notFound();
  const { actor, db } = await pageCtx();
  const ov = await orNotFound(departmentOverview(db, actor, slug));
  return { actor, db, ov };
});
