'use server';

import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { demoLogin } from '@/server/auth/login';
import { destroySession, recheckSession, setSessionCookie } from '@/server/auth/session';
import { act, bool, str, type ActionResult } from '@/server/action';
import { AppError } from '@/server/errors';
import { EXAMS } from '@/server/authz';
import { parse } from '@/server/validation';
import { audit } from '@/server/platform';
import { cookies } from 'next/headers';

export async function demoLoginAction(_prev: ActionResult, fd: FormData): Promise<ActionResult> {
  let token: string;
  try {
    token = await demoLogin(str(fd, 'persona'));
  } catch (e) {
    return { ok: false, error: e instanceof AppError ? e.message : 'Не удалось открыть демонстрацию', at: Date.now() };
  }
  await setSessionCookie(token);
  redirect('/app');
}

export async function logoutAction() {
  await destroySession();
  redirect('/');
}

/** "Проверить снова" on /join and /auth/unavailable: forces a fresh server-side Discord check. */
export async function recheckAction() {
  const s = await recheckSession();
  if (s.status === 'ok') redirect('/app');
  if (s.status === 'not_member') redirect('/join?checked=1');
  if (s.status === 'check_failed') redirect('/auth/unavailable?checked=1');
  redirect('/login');
}

const profileSchema = z.object({
  displayName: z.string().trim().min(2, 'Имя: минимум 2 символа').max(80, 'Имя: до 80 символов'),
  examTracks: z.array(z.enum(EXAMS as [string, ...string[]])).min(1, 'Выберите хотя бы одно направление'),
  goal: z.string().trim().max(300, 'Цель: до 300 символов'),
});

export async function onboardingAction(_prev: ActionResult, fd: FormData): Promise<ActionResult> {
  return act(async ({ q, actor }) => {
    const d = parse(profileSchema, { displayName: str(fd, 'displayName'), examTracks: fd.getAll('examTracks').map(String), goal: str(fd, 'goal') });
    await q.query(
      `update profiles set display_name=$2, exam_tracks=$3, goal=nullif($4,''), onboarded_at=coalesce(onboarded_at, now()) where id=$1`,
      [actor.id, d.displayName, d.examTracks, d.goal]);
    await audit(q, actor.id, 'profile.onboarding', { type: 'profile', id: actor.id }, {});
  }, { redirectTo: () => '/app', revalidate: '/app' });
}

export async function settingsAction(_prev: ActionResult, fd: FormData): Promise<ActionResult> {
  return act(async ({ q, actor }) => {
    const d = parse(profileSchema, { displayName: str(fd, 'displayName'), examTracks: fd.getAll('examTracks').map(String), goal: str(fd, 'goal') });
    await q.query(
      `update profiles set display_name=$2, exam_tracks=$3, goal=nullif($4,''), notify_inapp=$5, notify_reminders=$6,notify_meetings=$7,notify_deadlines=$8,notify_assignments=$9,notify_announcements=$10,notify_daily=$11 where id=$1`,
      [actor.id, d.displayName, d.examTracks, d.goal, bool(fd, 'notifyInapp'), bool(fd, 'notifyReminders'),bool(fd,'notifyMeetings'),bool(fd,'notifyDeadlines'),bool(fd,'notifyAssignments'),bool(fd,'notifyAnnouncements'),bool(fd,'notifyDaily')]);
  }, { success: 'Настройки сохранены', revalidate: '/app' });
}

export async function markNotificationsReadAction() {
  await act(async ({ q, actor }) => {
    await q.query(`update notifications set read_at = now() where user_id = $1 and read_at is null`, [actor.id]);
  });
  revalidatePath('/app', 'layout');
}

export async function changeLanguageAction(fd:FormData) {
  const lang=str(fd,'lang');
  if(['ru','en','kz'].includes(lang)) (await cookies()).set('kaum_language',lang,{path:'/',maxAge:31536000,sameSite:'lax'});
  revalidatePath('/','layout');
}

export async function changeAvatarAction(image:string) {
  return act(async({q,actor})=>{
    if(image.length>250000||!/^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/.test(image))throw new AppError('VALIDATION','Недопустимое изображение');
    const bytes=Buffer.from(image.slice('data:image/jpeg;base64,'.length),'base64');
    if(bytes.length<4||bytes[0]!==255||bytes[1]!==216||bytes[2]!==255)throw new AppError('VALIDATION','Недопустимое изображение');
    await q.query('update profiles set avatar_url=$2 where id=$1',[actor.id,image]);
  },{success:'Фото обновлено',revalidate:'/app'});
}

export async function unlinkAccountAction(provider:'google'|'discord',_p:ActionResult,_fd:FormData) {
  return act(async({q,actor})=>{
    const [p]=await q.query('select * from profiles where id=$1 for update',[actor.id]);
    if(actor.isDemo||!p.google_sub||!p.discord_id)throw new AppError('FORBIDDEN','Сначала подключите второй способ входа');
    if(provider==='google')await q.query('update profiles set google_sub=null where id=$1',[actor.id]);
    else if(provider==='discord') {
      await q.query('update profiles set discord_id=null where id=$1',[actor.id]);
      await q.query('delete from discord_tokens where user_id=$1',[actor.id]);
    }else throw new AppError('VALIDATION','Неизвестный способ входа');
    await q.query('delete from sessions where user_id=$1 and auth_provider=$2',[actor.id,provider]);
  },{success:'Аккаунт отвязан',revalidate:'/app/settings'});
}
