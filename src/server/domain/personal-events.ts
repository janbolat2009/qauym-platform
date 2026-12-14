import type { Actor } from '../authz';
import type { Queryable } from '../db/client';
import { invalid, notFound } from '../errors';
import { cancelJobs,scheduleJob } from '../platform';
import { parseKzLocal, toKzLocalInput } from '@/lib/time';

export async function personalEvent(q:Queryable,a:Actor,id:string) {
  const [row]=await q.query('select * from personal_events where id=$1 and user_id=$2',[id,a.id]);
  if(!row) throw notFound('Личное событие не найдено');
  return row;
}

export async function savePersonalEvent(q:Queryable,a:Actor,id:string|null,input:{title:string;description:string;start:string;reminder:string;kind:string}) {
  const title=input.title.trim();
  if(!title||title.length>160||input.description.length>4000||!['personal','reminder'].includes(input.kind)) throw invalid('Проверьте название и описание');
  const start=parseKzLocal(input.start);
  const reminder=input.reminder?parseKzLocal(input.reminder):null;
  if(!start||toKzLocalInput(start)!==input.start|| (input.reminder&&(!reminder||toKzLocalInput(reminder)!==input.reminder))|| (reminder&&reminder>start)) throw invalid('Проверьте дату и время напоминания');
  const values=[a.id,title,input.description,start.toISOString(),reminder?.toISOString()??null,input.kind];
  const [event]=id?await q.query('update personal_events set title=$2,description=$3,starts_at=$4,reminder_at=$5,kind=$6 where user_id=$1 and id=$7 returning id',[...values,id]):await q.query('insert into personal_events (user_id,title,description,starts_at,reminder_at,kind) values($1,$2,$3,$4,$5,$6) returning id',values);
  if(!event) throw notFound('Личное событие не найдено');
  await cancelJobs(q,'personal_event',event.id);
  if(reminder&&reminder>new Date()) await scheduleJob(q,{kind:'personal_reminder',runAt:reminder,key:'personal:'+event.id+':'+reminder.toISOString(),refType:'personal_event',refId:event.id});
  return event.id as string;
}

export async function deletePersonalEvent(q:Queryable,a:Actor,id:string) {
  const rows=await q.query('delete from personal_events where user_id=$1 and id=$2 returning id',[a.id,id]);
  if(!rows.length) throw notFound('Личное событие не найдено');
  await cancelJobs(q,'personal_event',id);
}
