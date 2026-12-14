import { pageCtx,orNotFound,isUuid } from '@/server/page';
import { personalEvent } from '@/server/domain/personal-events';
import { savePersonalEventAction,deletePersonalEventAction } from '@/app/actions/study';
import { ActionForm,SubmitButton,ConfirmSubmit } from '@/components/forms';
import { Card,PageHeader } from '@/components/ui';
import { toKzLocalInput } from '@/lib/time';
import { notFound } from 'next/navigation';

export default async function PersonalEventPage({searchParams}:PageProps<'/app/calendar/personal'>){
  const {actor,db}=await pageCtx();
  const {event}=await searchParams;
  const id=typeof event==='string'?event:null;
  if(id&&!isUuid(id))notFound();
  const record=id?await orNotFound(personalEvent(db,actor,id)):null;
  return <><PageHeader title={id?'Изменить личное событие':'Создать личное событие'} description="Событие видно только вам. Время указано по Казахстану." back={{href:'/app/calendar',label:'Календарь'}}/>
    <Card className="max-w-xl"><ActionForm action={savePersonalEventAction.bind(null,id)} className="grid gap-4">
      <label className="field">Название<input className="input" name="title" maxLength={160} required defaultValue={record?.title}/></label>
      <label className="field">Описание<textarea className="input" name="description" maxLength={4000} defaultValue={record?.description}/></label>
      <label className="field">Категория<select className="input" name="kind" defaultValue={record?.kind||'personal'}><option value="personal">Личное событие</option><option value="reminder">Напоминание</option></select></label>
      <label className="field">Дата и время<input className="input" name="start" type="datetime-local" required defaultValue={record?toKzLocalInput(record.starts_at):''}/></label>
      <label className="field">Напомнить в<input className="input" name="reminder" type="datetime-local" defaultValue={record?.reminder_at?toKzLocalInput(record.reminder_at):''}/></label>
      <SubmitButton>Сохранить</SubmitButton>
    </ActionForm>{id?<ActionForm className="mt-4" action={deletePersonalEventAction.bind(null,id)}><ConfirmSubmit confirmLabel="Удалить личное событие">Удалить</ConfirmSubmit></ActionForm>:null}</Card></>;
}
