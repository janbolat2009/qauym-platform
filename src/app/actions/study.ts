'use server';

import { act, bool, num, opt, str, type ActionResult } from '@/server/action';
import { submitWork } from '@/server/domain/assignments';
import { savePersonalEvent, deletePersonalEvent } from '@/server/domain/personal-events';
import { setRegistration } from '@/server/domain/events';
import { answerDaily, answerPractice, drawPractice, skipPractice, reviewMistake, saveWord } from '@/server/domain/practice';
import { saveProgress } from '@/server/domain/lessons';
import { answerDuel, cancelInvitation, invite, matchState, respond } from '@/server/domain/duels';
import { acceptAnswer, answerThread, createThread, deleteMessage, editOwn, hideQa, sendMessage } from '@/server/domain/community';
import { createHelpRequest, createTicket, leaveFeedback, replyHelp, replyTicket, resolveHelp, updateTicket } from '@/server/domain/support';

type Prev = ActionResult;

export async function savePersonalEventAction(id:string|null,_p:Prev,fd:FormData) {
  return act(({q,actor})=>savePersonalEvent(q,actor,id,{title:str(fd,'title'),description:str(fd,'description'),start:str(fd,'start'),reminder:str(fd,'reminder'),kind:str(fd,'kind')}),{revalidate:'/app/calendar',redirectTo:()=>'/app/calendar'});
}
export async function deletePersonalEventAction(id:string,_p:Prev,_fd:FormData) {
  return act(({q,actor})=>deletePersonalEvent(q,actor,id),{revalidate:'/app/calendar',redirectTo:()=>'/app/calendar'});
}

export async function reviewMistakeAction(attemptId:string,index:number) {
  return act(({q,actor})=>reviewMistake(q,actor,attemptId,index),{data:r=>({reveal:r})});
}

export async function saveWordAction(wordId:string,save:boolean,_p:Prev,_fd:FormData) {
  return act(({q,actor})=>saveWord(q,actor,wordId,save),{success:save?'Слово сохранено':'Слово удалено из флеш-карт', revalidate:'/app/practice'});
}

// ───────────── Assignments & events ─────────────
export async function submitWorkAction(assignmentId: string, _p: Prev, fd: FormData) {
  return act(({ q, actor }) => submitWork(q, actor, {
    assignmentId, content: str(fd, 'content'), linkUrl: opt(fd, 'linkUrl'), needsHelp: bool(fd, 'needsHelp'),
  }), {
    success: (s) => (s.is_late ? `Работа сохранена (версия ${s.version}). Отмечена как сданная поздно.` : `Работа сохранена (версия ${s.version}).`),
    revalidate: '/app',
  });
}

export async function registrationAction(eventId: string, going: boolean, _p: Prev, _fd: FormData) {
  return act(({ q, actor }) => setRegistration(q, actor, eventId, going), {
    success: going ? 'Вы записаны' : 'Запись отменена', revalidate: '/app/calendar',
  });
}

// ───────────── Practice ─────────────
export async function answerDailyAction(scheduleId: string, selectedIndex: number) {
  return act(({ q, actor }) => answerDaily(q, actor, scheduleId, selectedIndex), {
    data: (r) => ({ reveal: r }), revalidatePages: ['/app/practice', '/app/practice/review', '/app/progress', '/app'],
  });
}

export async function drawPracticeAction(f: { exam: string; section?: string; topic?: string;difficulty?:string }) {
  return act(({ q, actor }) => drawPractice(q, actor, f), { data: (r) => ({ draw: r }) });
}

export async function skipPracticeAction(drawId: string) {
  return act(({ q, actor }) => skipPractice(q, actor, drawId));
}

export async function answerPracticeAction(drawId: string, selectedIndex: number) {
  return act(({ q, actor }) => answerPractice(q, actor, drawId, selectedIndex), {
    data: (r) => ({ reveal: r }), revalidatePages: ['/app/practice', '/app/practice/review', '/app/progress', '/app'],
  });
}

// ───────────── Lessons ─────────────
export async function lessonProgressAction(lessonId: string, positionSec: number, completed: boolean, method: 'player' | 'manual') {
  return act(({ q, actor }) => saveProgress(q, actor, lessonId, positionSec, completed, method), {
    success: completed ? 'Урок отмечен как просмотренный' : undefined,
    revalidate: completed ? '/app/lessons' : undefined,
  });
}

// ───────────── Duels ─────────────
export async function inviteDuelAction(_p: Prev, fd: FormData) {
  const [exam, ...rest] = str(fd, 'topic').split('|');
  return act(({ q, actor }) => invite(q, actor, str(fd, 'opponentId'), exam, rest.join('|')), {
    success: 'Вызов отправлен. Соперник получит уведомление.', revalidate: '/app/duels',
  });
}

export async function respondDuelAction(invitationId: string, accept: boolean, _p: Prev, _fd: FormData) {
  return act(({ q, actor }) => respond(q, actor, invitationId, accept), {
    success: accept ? 'Вызов принят' : 'Вызов отклонён',
    redirectTo: (r) => (r && 'matchId' in r && r.matchId ? `/app/duels/${r.matchId}` : null),
    revalidate: '/app/duels',
  });
}

export async function cancelDuelAction(invitationId: string, _p: Prev, _fd: FormData) {
  return act(({ q, actor }) => cancelInvitation(q, actor, invitationId), { success: 'Вызов отменён', revalidate: '/app/duels' });
}

export async function duelStateAction(matchId: string) {
  return act(({ q, actor }) => matchState(q, actor, matchId), { data: (r) => ({ state: r }) });
}

export async function answerDuelAction(matchId: string, idx: number, selectedIndex: number) {
  return act(async ({ q, actor }) => {
    await answerDuel(q, actor, matchId, idx, selectedIndex);
    return matchState(q, actor, matchId);
  }, { data: (r) => ({ state: r }), revalidate: '/app/duels' });
}

// ───────────── Community ─────────────
export async function sendMessageAction(channelId: string, clientId: string, body: string) {
  return act(({ q, actor }) => sendMessage(q, actor, channelId, clientId, body), { data: (m) => ({ message: m }) });
}

export async function deleteMessageAction(messageId: string) {
  return act(({ q, actor }) => deleteMessage(q, actor, messageId));
}

export async function createThreadAction(_p: Prev, fd: FormData) {
  return act(({ q, actor }) => createThread(q, actor, {
    exam: str(fd, 'exam') as 'SAT', topic: str(fd, 'topic'), title: str(fd, 'title'), body: str(fd, 'body'), podId: str(fd, 'podId'),
  }), { redirectTo: (id) => `/app/qa/${id}`, revalidate: '/app/qa' });
}

export async function answerThreadAction(threadId: string, _p: Prev, fd: FormData) {
  return act(({ q, actor }) => answerThread(q, actor, threadId, str(fd, 'body')), { success: 'Ответ опубликован', revalidate: `/app/qa/${threadId}` });
}

export async function editQaAction(kind: 'thread' | 'answer', id: string, path: string, _p: Prev, fd: FormData) {
  return act(({ q, actor }) => editOwn(q, actor, kind, id, str(fd, 'body')), { success: 'Изменения сохранены', revalidate: path });
}

export async function acceptAnswerAction(threadId: string, answerId: string, _p: Prev, _fd: FormData) {
  return act(({ q, actor }) => acceptAnswer(q, actor, threadId, answerId), { success: 'Ответ отмечен как решение', revalidate: `/app/qa/${threadId}` });
}

export async function hideQaAction(kind: 'thread' | 'answer', id: string, path: string, _p: Prev, fd: FormData) {
  return act(({ q, actor }) => hideQa(q, actor, kind, id, str(fd, 'reason') || 'Модерация'), { success: 'Скрыто', revalidate: path });
}

// ───────────── Help, feedback, support ─────────────
export async function helpRequestAction(_p: Prev, fd: FormData) {
  return act(({ q, actor }) => createHelpRequest(q, actor, {
    podId: str(fd, 'podId'), description: str(fd, 'description'), assignmentId: opt(fd, 'assignmentId'),
  }), { redirectTo: (id) => `/app/help/requests/${id}`, revalidate: '/app/help' });
}

export async function helpReplyAction(id: string, _p: Prev, fd: FormData) {
  return act(({ db, q, actor }) => replyHelp(db, q, actor, id, str(fd, 'body')), { success: 'Ответ отправлен', revalidate: `/app/help/requests/${id}` });
}

export async function helpResolveAction(id: string, _p: Prev, _fd: FormData) {
  return act(({ db, q, actor }) => resolveHelp(db, q, actor, id), { success: 'Запрос закрыт', revalidate: '/app' });
}

export async function feedbackAction(_p: Prev, fd: FormData) {
  const rating = num(fd, 'rating');
  return act(({ q, actor }) => leaveFeedback(q, actor, {
    podId: str(fd, 'podId'), rating: Number.isFinite(rating) && rating > 0 ? rating : undefined, body: str(fd, 'body'),
  }), { success: 'Спасибо! Отзыв увидит только команда Operations.', revalidate: '/app/help' });
}

export async function ticketAction(_p: Prev, fd: FormData) {
  return act(({ q, actor }) => createTicket(q, actor, { category: str(fd, 'category'), subject: str(fd, 'subject'), body: str(fd, 'body') }), {
    redirectTo: (t) => `/app/help/tickets/${t.id}`, revalidate: '/app/help',
  });
}

export async function ticketReplyAction(id: string, _p: Prev, fd: FormData) {
  return act(({ db, q, actor }) => replyTicket(db, q, actor, id, str(fd, 'body')), { success: 'Сообщение отправлено', revalidate: `/app/help/tickets/${id}` });
}

export async function ticketUpdateAction(id: string, _p: Prev, fd: FormData) {
  return act(({ db, q, actor }) => updateTicket(db, q, actor, id, { status: opt(fd, 'status'), assignToMe: bool(fd, 'assignToMe') }), {
    success: 'Обращение обновлено', revalidate: ['/app/help', '/app/support'],
  });
}
