import type { Metadata } from 'next';
import { MailPlus } from 'lucide-react';
import { staffCtx } from '@/server/page';
import { CURATOR_PERMISSIONS, DEPARTMENTS, DEPT_ROLE_LABELS, ORG_ROLE_LABELS, hasRole, isPlatformAdmin, type DeptRole, type OrgRole } from '@/server/authz';
import { orgShow } from '@/server/nav';
import { canInvite, grantableRoles, invitationsList } from '@/server/domain/organization';
import { inviteAction, revokeInvitationAction } from '@/app/actions/org';
import { OrgTabs } from '@/components/ops-tabs';
import { ActionForm, ConfirmSubmit, SubmitButton } from '@/components/forms';
import { EmptyState, PageHeader, SelectField, TextField } from '@/components/ui';
import { formatDate } from '@/lib/time';

export const metadata: Metadata = { title: 'Приглашения' };

export default async function InvitationsPage() {
  const { actor, db } = await staffCtx(canInvite);
  const list = await invitationsList(db, actor);
  const grantable = grantableRoles(actor);
  const leadership = isPlatformAdmin(actor) || hasRole(actor, 'ceo');
  const depts = leadership ? DEPARTMENTS : DEPARTMENTS.filter((d) => actor.departments.some((m) => m.slug === d.slug && m.role === 'head'));
  const state = (i: { accepted_at: string | null; revoked_at: string | null; expired: boolean }) =>
    i.accepted_at ? 'accepted' : i.revoked_at ? 'revoked' : i.expired ? 'expired' : 'open';

  return (
    <div>
      <PageHeader title="Приглашения" description="Роль применяется только когда человек войдёт через Discord или Google с тем же подтверждённым email. Сам email в форме прав не даёт." />
      <OrgTabs show={orgShow(actor)} />
      <div className="grid gap-8 lg:grid-cols-[360px_minmax(0,1fr)]">
        <section aria-labelledby="inv-new" className="card card-pad self-start">
          <h2 id="inv-new" className="text-h3">Новое приглашение</h2>
          <ActionForm action={inviteAction} className="mt-4 grid gap-4" resetOnSuccess>
            <TextField label="Email" name="email" type="email" required autoComplete="off" maxLength={254} />
            {grantable.length ? (
              <SelectField label="Роль руководства" name="orgRole" options={[{ value: '', label: 'Без роли руководства' }, ...grantable.map((r) => ({ value: r, label: ORG_ROLE_LABELS[r] }))]} />
            ) : null}
            {grantable.includes('curator') ? (
              <fieldset className="grid gap-1.5">
                <legend className="label mb-1">Права Curator</legend>
                {Object.entries(CURATOR_PERMISSIONS).map(([p, label]) => (
                  <label key={p} className="flex min-h-9 items-center gap-3 text-sm"><input type="checkbox" name="permissions" value={p} className="size-5 accent-forest" /> {label}</label>
                ))}
              </fieldset>
            ) : null}
            <SelectField label="Департамент" name="departmentSlug" options={[...(leadership ? [{ value: '', label: 'Без департамента' }] : []), ...depts.map((d) => ({ value: d.slug, label: d.name }))]} />
            <SelectField label="Роль в департаменте" name="departmentRole" options={[{ value: 'staff', label: 'Member' }, ...(leadership ? [{ value: 'head', label: 'Head' }] : [])]} />
            <TextField label="Должность" name="title" maxLength={120} hint="Необязательно" />
            <SubmitButton pendingLabel="Создаём">Создать приглашение</SubmitButton>
          </ActionForm>
        </section>

        <section aria-labelledby="inv-list">
          <h2 id="inv-list" className="mb-3 text-h3">Отправленные</h2>
          {list.length ? (
            <ul className="card row-list overflow-hidden">
              {list.map((i) => {
                const s = state(i);
                const what = [i.org_role ? ORG_ROLE_LABELS[i.org_role as OrgRole] : null, i.dept_name ? `${DEPT_ROLE_LABELS[(i.department_role ?? 'staff') as DeptRole]}, ${i.dept_name}` : null].filter(Boolean).join('; ');
                return (
                  <li key={i.id} className="flex flex-wrap items-center gap-3 px-4 py-3 sm:flex-nowrap">
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-semibold text-ink">{i.email}</p>
                      <p className="text-sm text-muted">{what}{i.title ? `, ${i.title}` : ''}</p>
                      <p className="text-xs text-subtle">{i.invited_by_name ?? 'Система'}, {formatDate(i.created_at)}</p>
                    </div>
                    <span className={`status ${s === 'accepted' ? 'status-done' : s === 'open' ? 'status-progress' : 'status-todo'}`}>
                      {s === 'accepted' ? `Принято${i.accepted_by_name ? `: ${i.accepted_by_name}` : ''}` : s === 'open' ? `Ждёт входа до ${formatDate(i.expires_at)}` : s === 'revoked' ? 'Отозвано' : 'Истекло'}
                    </span>
                    {s === 'open' ? (
                      <ActionForm action={revokeInvitationAction.bind(null, i.id)}>
                        <ConfirmSubmit confirmLabel="Отозвать">Отозвать</ConfirmSubmit>
                      </ActionForm>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          ) : <EmptyState icon={MailPlus} title="Приглашений пока нет" text="Пригласите человека по email, и роль применится при первом входе." />}
        </section>
      </div>
    </div>
  );
}
