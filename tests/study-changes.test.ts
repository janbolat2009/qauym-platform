import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { randomUUID } from 'node:crypto';
import { actor, newUser, podId, seededDb, expectCode } from './helpers';
import type { Database } from '@/server/db/client';
import { awardPodPoints,podPoints } from '@/server/domain/pod-points';
import { invite } from '@/server/domain/duels';
import { answerPractice, drawPractice, mistakes, reviewMistake, practiceUsage } from '@/server/domain/practice';
import { savePersonalEvent, personalEvent } from '@/server/domain/personal-events';
import { toKzLocalInput } from '@/lib/time';

let db:Database;
beforeAll(async()=>{db=await seededDb()});
afterAll(async()=>{await db?.close()});

describe('Study Pod changes',()=>{
  it('scopes awards to the assigned Pod and does not double-award a submitted form',async()=>{
    const mentor=await actor(db,'Ерлан К.');
    const member=await actor(db,'Данияр Е.');
    const pod=await podId(db,'SAT',1);
    const input={id:randomUUID(),userId:member.id,points:4,reason:'Посещение'};
    await db.tx(q=>awardPodPoints(q,mentor,pod,input));
    await db.tx(q=>awardPodPoints(q,mentor,pod,input));
    expect((await podPoints(db,member,pod)).find(r=>r.user_id===member.id)?.points).toBe(4);
    await expectCode(db.tx(q=>awardPodPoints(q,member,pod,{...input,id:randomUUID()})),'FORBIDDEN');
  });
  it('rejects an opponent outside the Pod',async()=>{
    const member=await actor(db,'Данияр Е.');
    const other=await newUser(db,'Без группы',['SAT']);
    await expectCode(db.tx(q=>invite(q,member,other.id,'SAT','Math')),'FORBIDDEN');
  });
  it('keeps personal events private',async()=>{
    const user=await actor(db,'Данияр Е.');
    const other=await actor(db,'Мадина Р.');
    const id=await db.tx(q=>savePersonalEvent(q,user,null,{title:'Личная подготовка',description:'',start:toKzLocalInput(new Date(Date.now()+86400000)),reminder:'',kind:'personal'}));
    expect((await personalEvent(db,user,id)).title).toBe('Личная подготовка');
    await expectCode(personalEvent(db,other,id),'NOT_FOUND');
    expect(await db.asUser(other.id,q=>q.query('select id from personal_events where id=$1',[id]))).toEqual([]);
  });
  it('retries a wrong answer separately from the daily limit',async()=>{
    const user=await newUser(db,'Review Tester',['SAT']);
    const draw=await db.tx(q=>drawPractice(q,user,{exam:'SAT'}));
    const [v]=await db.query('select correct_index from question_versions where id=$1',[draw.question.versionId]);
    const wrong=(v.correct_index+1)%draw.question.choices.length;
    await db.tx(q=>answerPractice(q,user,draw.drawId,wrong));
    const [error]=await mistakes(db,user);
    expect(error.selected_index).toBe(wrong);
    await db.tx(q=>reviewMistake(q,user,error.attempt_id,v.correct_index));
    expect(await mistakes(db,user)).toEqual([]);
    expect((await practiceUsage(db,user.id)).used).toBe(1);
  });
});
