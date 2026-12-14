import Link from 'next/link';
import { staffCtx } from '@/server/page';
import { canInspectPods, isOps } from '@/server/authz';
import { participantDirectory, podsForActor } from '@/server/domain/pods';
import { assignParticipantAction } from '@/app/actions/staff';
import { ActionForm, SubmitButton } from '@/components/forms';
import { OpsTabs } from '@/components/ops-tabs';
import { Avatar, Badge, Card, EmptyState, PageHeader, SelectField, TextField } from '@/components/ui';

export const metadata = { title: 'Участники' };
export const dynamic = 'force-dynamic';

export default async function People({searchParams}: PageProps<'/app/ops/people'>) {
  const { actor, db } = await staffCtx(canInspectPods);
  const sp = await searchParams;
  const term = typeof sp.q === 'string' ? sp.q : '';
  const unassigned = sp.view === 'unassigned';
  const [people,pods] = await Promise.all([participantDirectory(db,actor,term,unassigned),podsForActor(db,actor,{all:true})]);
  const active = pods.filter(p=>!p.archived);
  return <>
    <PageHeader title="Участники" description="Поиск, составы групп и распределение в Study Pod."/>
    <OpsTabs limited={!isOps(actor)} />
    <Card className="mb-4"><form className="flex flex-wrap items-end gap-3" role="search">
      <TextField name="q" label="Имя участника" defaultValue={term} className="min-w-40 flex-1"/>
      {unassigned && <input type="hidden" name="view" value="unassigned"/>}
      <button className="btn btn-primary">Найти</button>
      <Link className="chip" aria-current={!unassigned?'true':undefined} href={'/app/ops/people?q='+encodeURIComponent(term)}>Все</Link>
      <Link className="chip" aria-current={unassigned?'true':undefined} href={'/app/ops/people?view=unassigned&q='+encodeURIComponent(term)}>Без Pod</Link>
    </form></Card>
    {!people.length ? <EmptyState title="Участники не найдены"/> : <div className="grid gap-3">
      {people.map(person=>{
        const options=active.filter(p=>!person.pods.some(x=>x.id===p.id));
        return <Card key={person.id} className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex min-w-0 items-center gap-3"><Avatar name={person.display_name} url={person.avatar_url}/><div><strong>{person.display_name}</strong><div className="mt-1 flex flex-wrap gap-1">{person.pods.length?person.pods.map(p=><Link key={p.id} className="chip" href={'/app/ops/pods/'+p.id}>{p.name}</Link>):<Badge tone="neutral">Без Pod</Badge>}</div></div></div>
          {options.length>0 && (person.id!==actor.id || isOps(actor)) && <ActionForm action={assignParticipantAction.bind(null,person.id)} resetOnSuccess className="flex flex-wrap items-end gap-2">
            <SelectField name="podId" label="Добавить в Pod" required options={[{value:'',label:'Выберите Pod'},...options.map(p=>({value:p.id,label:p.name}))]}/>
            <TextField name="reason" label="Причина" maxLength={300}/>
            <SubmitButton className="btn btn-secondary">Назначить</SubmitButton>
          </ActionForm>}
        </Card>
      })}
    </div>}
  </>;
}
