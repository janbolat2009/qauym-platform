import type { Metadata } from 'next';
import { staffCtx } from '@/server/page';
import { can, ORG_ROLE_LABELS, type OrgRole } from '@/server/authz';
import { orgShow } from '@/server/nav';
import { roleAssignments } from '@/server/domain/org';
import { searchPeople } from '@/server/domain/pods';
import { assignRoleAction, revokeRoleAction } from '@/app/actions/staff';
import { OrgTabs } from '@/components/ops-tabs';
import { ActionForm, ConfirmSubmit, SubmitButton } from '@/components/forms';
import { Card, PageHeader, SelectField, TextField } from '@/components/ui';
import { Notice } from '@/components/staff-ui';
import { formatDate } from '@/lib/time';

export const metadata: Metadata = { title: 'Роли и доступы' };
export const dynamic = 'force-dynamic';

const ABOUT: Record<OrgRole, string> = {
  ceo: 'Обзор всей организации. Назначается только через серверную конфигурацию.',
  chief_of_staff: 'Обзор организации и межотдельные задачи.',
  operations_admin: 'Pod, менторы, банки, отчёты, рейтинги, отзывы.',
  support_agent: 'Очередь обращений поддержки.',
  technical_admin: 'Технические интеграции, журнал аудита. Выдаёт только Technical admin.',
};

export default async function RolesPage() {
  const { actor, db } = await staffCtx((a) => orgShow(a).roles);
  const [list, people] = await Promise.all([roleAssignments(db), searchPeople(db, '', 300)]);
  const grantable = (Object.keys(ORG_ROLE_LABELS) as OrgRole[]).filter((r) =>
    r === 'technical_admin' ? can(actor, 'org.roles.assign_technical') : r !== 'ceo' && can(actor, 'org.roles.assign'));
  const canRevoke = (r: OrgRole) => (r === 'technical_admin' ? can(actor, 'org.roles.assign_technical') : can(actor, 'org.roles.assign'));
  return (
    <>
      <PageHeader title="Роли и доступы" description="Доступ определяется назначенными ролями, а не названием в Discord. Каждое изменение пишется в журнал аудита." back={{ href: '/app/org', label: 'Организация' }} />
      <OrgTabs show={orgShow(actor)} />
      <div className="grid gap-5 lg:grid-cols-[1fr_1.4fr]">
        <Card as="section" aria-labelledby="grant" className="self-start">
          <h2 id="grant" className="text-lg">Назначить роль</h2>
          {grantable.length ? (
            <ActionForm action={assignRoleAction} resetOnSuccess className="mt-3 grid gap-3">
              <SelectField label="Человек" name="userId" required options={[{ value: '', label: '— выберите —' }, ...people.map((p) => ({ value: p.id, label: p.display_name }))]} />
              <SelectField label="Роль" name="role" options={grantable.map((r) => ({ value: r, label: ORG_ROLE_LABELS[r] }))} />
              <TextField label="Комментарий" name="note" maxLength={200} />
              <SubmitButton>Назначить</SubmitButton>
            </ActionForm>
          ) : <Notice>У вас нет права назначать роли.</Notice>}
          <dl className="mt-5 grid gap-2 border-t border-line pt-4 text-sm">
            {(Object.keys(ORG_ROLE_LABELS) as OrgRole[]).map((r) => <div key={r}><dt className="font-semibold">{ORG_ROLE_LABELS[r]}</dt><dd className="text-muted">{ABOUT[r]}</dd></div>)}
          </dl>
        </Card>
        <Card as="section" aria-labelledby="list" className="!p-0 overflow-hidden">
          <h2 id="list" className="px-5 pt-5 text-lg">Действующие роли</h2>
          <div className="overflow-x-auto"><table className="table mt-2">
            <thead><tr><th scope="col">Человек</th><th scope="col">Роль</th><th scope="col">Выдана</th><th scope="col"><span className="sr-only">Действия</span></th></tr></thead>
            <tbody>{list.map((r) => (
              <tr key={r.id}>
                <td>{r.display_name}</td>
                <td>{ORG_ROLE_LABELS[r.role as OrgRole]}{r.note ? <span className="block text-xs text-subtle">{r.note}</span> : null}</td>
                <td className="whitespace-nowrap text-sm">{formatDate(r.granted_at)}<span className="block text-xs text-subtle">{r.granted_by_name ?? 'конфигурация'}</span></td>
                <td className="text-right">{canRevoke(r.role) && r.user_id !== actor.id && r.role !== 'ceo' ? (
                  <ActionForm action={revokeRoleAction.bind(null, r.id)}><ConfirmSubmit className="btn btn-ghost btn-sm" confirmLabel="Снять роль">Снять</ConfirmSubmit></ActionForm>
                ) : null}</td>
              </tr>
            ))}</tbody>
          </table></div>
        </Card>
      </div>
    </>
  );
}
