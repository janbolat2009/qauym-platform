import type { Metadata } from 'next';
import Link from 'next/link';
import { Search, ShieldCheck, Users } from 'lucide-react';
import { staffCtx } from '@/server/page';
import { CURATOR_PERMISSIONS, DEPT_ROLE_LABELS, ORG_ROLE_LABELS, type DeptRole, type OrgRole } from '@/server/authz';
import { orgShow } from '@/server/nav';
import { canViewPeople, grantableRoles, people, roleAssignments } from '@/server/domain/organization';
import { grantRoleAction, revokeRoleAction } from '@/app/actions/org';
import { OrgTabs } from '@/components/ops-tabs';
import { Dialog } from '@/components/client';
import { ActionForm, ConfirmSubmit, SubmitButton } from '@/components/forms';
import { Avatar, EmptyState, PageHeader, Section, SelectField, TextField } from '@/components/ui';
import { formatDate, relativeFromNow } from '@/lib/time';

export const metadata: Metadata = { title: 'Люди и роли' };

const CURATOR_LABELS: Record<string, string> = CURATOR_PERMISSIONS;
const DISCORD: Record<string, string> = { member: 'в Discord-сервере', not_member: 'нет в Discord-сервере', unknown: '', error: 'Discord не ответил' };

export default async function PeoplePage({ searchParams }: PageProps<'/app/org/people'>) {
  const { actor, db } = await staffCtx(canViewPeople);
  const sp = await searchParams;
  const term = typeof sp.q === 'string' ? sp.q.slice(0, 80) : '';
  const [list, assignments] = await Promise.all([people(db, actor, term), roleAssignments(db, actor)]);
  const grantable = grantableRoles(actor);

  return (
    <div>
      <PageHeader title="Люди и роли" description="Кто работает в QAUYM и с какими правами. Роли руководства назначаются только здесь и записываются в журнал." />
      <OrgTabs show={orgShow(actor)} />

      <Section title="Роли руководства" action={grantable.length ? (
        <Dialog title="Назначить роль" wide trigger={<><ShieldCheck className="size-4" aria-hidden /> Назначить роль</>}
          description="Человек должен уже войти в платформу. Себе роль назначить нельзя. Для нового человека используйте приглашение.">
          <ActionForm action={grantRoleAction} className="grid gap-4" closeOnSuccess>
            <SelectField label="Человек" name="userId" required options={[{ value: '', label: 'Выберите' }, ...list.filter((p) => p.id !== actor.id).map((p) => ({ value: p.id, label: p.display_name }))]} />
            <SelectField label="Роль" name="role" options={grantable.map((r) => ({ value: r, label: ORG_ROLE_LABELS[r] }))} />
            <fieldset className="grid gap-2">
              <legend className="label mb-1">Права Curator (только для роли Curator)</legend>
              {Object.keys(CURATOR_PERMISSIONS).map((p) => (
                <label key={p} className="flex min-h-10 items-center gap-3 text-sm"><input type="checkbox" name="permissions" value={p} className="size-5 accent-forest" /> {CURATOR_LABELS[p] ?? p}</label>
              ))}
            </fieldset>
            <TextField label="Комментарий" name="note" maxLength={300} hint="Видно в журнале назначений" />
            <SubmitButton pendingLabel="Назначаем">Назначить</SubmitButton>
          </ActionForm>
        </Dialog>
      ) : undefined}>
        {assignments.length ? (
          <ul className="card row-list overflow-hidden">
            {assignments.map((r) => (
              <li key={r.id} className="flex flex-wrap items-center gap-3 px-4 py-3 sm:flex-nowrap">
                <Avatar name={r.display_name} url={r.avatar_url} size={36} />
                <div className="min-w-0 flex-1">
                  <p className="font-semibold text-ink">{r.display_name}</p>
                  <p className="text-sm text-muted">
                    {ORG_ROLE_LABELS[r.role as OrgRole]}
                    {r.role === 'curator' && r.permissions?.length ? `: ${r.permissions.map((p: string) => CURATOR_LABELS[p] ?? p).join(', ')}` : ''}
                  </p>
                </div>
                <p className="text-xs text-subtle">с {formatDate(r.granted_at)}{r.granted_by_name ? `, назначил(а) ${r.granted_by_name}` : ''}</p>
                {grantable.includes(r.role as OrgRole) && r.user_id !== actor.id ? (
                  <ActionForm action={revokeRoleAction.bind(null, r.id)}>
                    <ConfirmSubmit confirmLabel="Снять роль">Снять</ConfirmSubmit>
                  </ActionForm>
                ) : null}
              </li>
            ))}
          </ul>
        ) : <EmptyState icon={ShieldCheck} title="Роли руководства ещё не назначены" />}
      </Section>

      <Section title={`Все люди (${list.length})`}>
        <form role="search" action="/app/org/people" className="mb-4 flex max-w-md gap-2">
          <label htmlFor="pq" className="sr-only">Имя или email</label>
          <input id="pq" name="q" defaultValue={term} className="input" placeholder="Имя или email" />
          <button className="btn btn-secondary" aria-label="Найти"><Search className="size-4" aria-hidden /></button>
        </form>
        {list.length ? (
          <div className="card overflow-x-auto">
            <table className="table min-w-[720px]">
              <thead><tr><th scope="col">Человек</th><th scope="col">Роли и департаменты</th><th scope="col">Последний вход</th></tr></thead>
              <tbody>
                {list.map((p) => (
                  <tr key={p.id}>
                    <td>
                      <Link href={`/app/people/${p.id}`} className="flex items-center gap-3">
                        <Avatar name={p.display_name} url={p.avatar_url} size={32} />
                        <span className="min-w-0">
                          <span className="block font-semibold text-ink hover:underline">{p.display_name}</span>
                          <span className="block truncate text-xs text-subtle">{p.email ?? 'email не подтверждён'}{DISCORD[p.discord_membership] ? `, ${DISCORD[p.discord_membership]}` : ''}</span>
                        </span>
                      </Link>
                    </td>
                    <td className="text-sm text-muted">
                      {[...(p.roles as OrgRole[]).map((r) => ORG_ROLE_LABELS[r]),
                        ...(p.departments as { name: string; role: DeptRole }[]).map((d) => `${DEPT_ROLE_LABELS[d.role]}, ${d.name}`)].join('; ') || 'Участник'}
                    </td>
                    <td className="whitespace-nowrap text-sm text-subtle">{p.last_seen_at ? relativeFromNow(p.last_seen_at) : 'ещё не заходил(а)'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : <EmptyState icon={Users} title={term ? `По запросу «${term}» никого нет` : 'Пока никто не прошёл регистрацию'} />}
      </Section>
    </div>
  );
}
