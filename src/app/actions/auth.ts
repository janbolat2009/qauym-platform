'use server';

import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { cookies } from 'next/headers';
import { z } from 'zod';
import { DEV_LOGIN_COOKIE, destroySession, devLoginEnabled, getAuthUser } from '@/server/auth/session';
import { discordScopes } from '@/server/auth/discord';
import { completeSignIn } from '@/server/auth/complete';
import { discordIdentity } from '@/server/auth/identity';
import { authCallbackUrl, flowCookieName, flowCookieOptions, isFlowId } from '@/server/auth/flow';
import { act, bool, str, type ActionResult } from '@/server/action';
import { EXAMS, homePath } from '@/server/authz';
import { parse } from '@/server/validation';
import { audit } from '@/server/platform';
import { env, supabaseConfigured } from '@/server/env';
import { supabaseServer, authSettings } from '@/server/supabase/server';
import { getDb } from '@/server/db/client';

const fail = (error: string): ActionResult => ({ ok: false, error, at: Date.now() });

async function oauth(provider: 'discord' | 'google') {
  const enabled = await authSettings();
  if (!enabled[provider]) redirect('/login?error=unavailable');
  const sb = await supabaseServer();
  const { data, error } = await sb.auth.signInWithOAuth({
    provider,
    options: {
      redirectTo: authCallbackUrl(),
      scopes: provider === 'discord' ? discordScopes() : undefined,
      queryParams: provider === 'google' ? { prompt: 'select_account' } : undefined,
      skipBrowserRedirect: true,
    },
  });
  if (error || !data.url) redirect('/login?error=provider');
  if (provider === 'discord' && isFlowId(data.flowId)) {
    (await cookies()).set(flowCookieName(data.flowId), 'discord', flowCookieOptions());
  }
  redirect(data.url);
}

export async function signInWithDiscordAction() {
  await oauth('discord');
}

export async function signInWithGoogleAction() {
  await oauth('google');
}

const emailSchema = z.string().trim().toLowerCase().email('Введите корректный email').max(254);

/** Passwordless sign-in: Supabase sends a one-time link; the address counts as verified only after it is opened. */
export async function signInWithEmailAction(_prev: ActionResult, fd: FormData): Promise<ActionResult> {
  const parsed = emailSchema.safeParse(str(fd, 'email'));
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? 'Введите корректный email');
  if (!(await authSettings()).email) return fail('Вход по почте сейчас выключен.');
  // Supabase Auth rate-limits one-time links per address and per IP; 429 is reported below.
  const sb = await supabaseServer();
  const { error } = await sb.auth.signInWithOtp({
    email: parsed.data,
    options: { emailRedirectTo: authCallbackUrl(), shouldCreateUser: true },
  });
  if (error) return fail(error.status === 429 ? 'Слишком много писем. Попробуйте позже.' : 'Не удалось отправить письмо. Попробуйте ещё раз.');
  return { ok: true, message: 'Ссылка для входа отправлена. Откройте письмо на этом устройстве.', at: Date.now() };
}

/** Local development with the embedded database only (never on Vercel or with DATABASE_URL). */
export async function devLoginAction(fd: FormData) {
  if (!devLoginEnabled()) redirect('/login');
  const id = str(fd, 'profileId');
  const db = await getDb();
  const [p] = await db.query(`select id from profiles where id = $1`, [id]);
  if (!p) redirect('/login?error=state');
  (await cookies()).set(DEV_LOGIN_COOKIE, p.id, { path: '/', httpOnly: true, sameSite: 'lax' });
  redirect('/app');
}

export async function logoutAction() {
  await destroySession();
  redirect('/');
}

/** Attach a verified identity to the current Supabase account. */
export async function linkDiscordAction() {
  const user = await getAuthUser();
  if (!user) redirect('/login');
  if (discordIdentity(user)) redirect('/join');
  if (!(await authSettings()).discord) redirect('/join?error=unavailable');
  const sb = await supabaseServer();
  const { data, error } = await sb.auth.linkIdentity({
    provider: 'discord',
    options: { redirectTo: authCallbackUrl(), scopes: discordScopes(), skipBrowserRedirect: true },
  });
  if (error || !data.url || !isFlowId(data.flowId)) redirect('/join?error=link');
  (await cookies()).set(flowCookieName(data.flowId), `link:${user.id}`, flowCookieOptions());
  redirect(data.url);
}

/** Recheck the linked identity. For OAuth-only setups, get a new Discord token. */
export async function recheckAction() {
  const user = await getAuthUser();
  if (!user) redirect('/login');
  if (!discordIdentity(user)) redirect('/join');
  if (!env.discord.guildId) redirect('/join?error=check');
  if (!env.discord.botToken) await oauth('discord');
  let next: string;
  try {
    next = await completeSignIn(user);
  } catch {
    redirect('/join?error=check');
  }
  redirect(next === '/join' ? '/join?checked=1' : next);
}

const profileSchema = z.object({
  displayName: z.string().trim().min(2, 'Имя: минимум 2 символа').max(80, 'Имя: до 80 символов'),
  examTracks: z.array(z.enum(EXAMS as [string, ...string[]])),
  goal: z.string().trim().max(300, 'Цель: до 300 символов'),
  headline: z.string().trim().max(120, 'Подпись: до 120 символов'),
});

const readProfile = (fd: FormData) => parse(profileSchema, {
  displayName: str(fd, 'displayName'),
  examTracks: fd.getAll('examTracks').map(String),
  goal: str(fd, 'goal'),
  headline: str(fd, 'headline'),
});

export async function onboardingAction(_prev: ActionResult, fd: FormData): Promise<ActionResult> {
  return act(async ({ q, actor }) => {
    const d = readProfile(fd);
    await q.query(
      `update profiles set display_name=$2, exam_tracks=$3, goal=nullif($4,''), headline=nullif($5,''),
         onboarded_at=coalesce(onboarded_at, now()) where id=$1`,
      [actor.id, d.displayName, d.examTracks, d.goal, d.headline]);
    await audit(q, actor.id, 'profile.onboarding', { type: 'profile', id: actor.id }, {});
    return homePath(actor);
  }, { redirectTo: (path) => path, revalidate: '/app' });
}

const bioSchema = z.string().trim().max(1000, 'О себе: до 1000 символов');

export async function settingsAction(_prev: ActionResult, fd: FormData): Promise<ActionResult> {
  return act(async ({ q, actor }) => {
    const d = readProfile(fd);
    const bio = parse(bioSchema, str(fd, 'bio'));
    await q.query(
      `update profiles set display_name=$2, exam_tracks=$3, goal=nullif($4,''), headline=nullif($5,''), bio=nullif($6,''),
         profile_public=$7, notify_inapp=$8, notify_reminders=$9, notify_meetings=$10, notify_deadlines=$11,
         notify_assignments=$12, notify_announcements=$13, notify_daily=$14
       where id=$1`,
      [actor.id, d.displayName, d.examTracks, d.goal, d.headline, bio, bool(fd, 'profilePublic'),
        bool(fd, 'notifyInapp'), bool(fd, 'notifyReminders'), bool(fd, 'notifyMeetings'), bool(fd, 'notifyDeadlines'),
        bool(fd, 'notifyAssignments'), bool(fd, 'notifyAnnouncements'), bool(fd, 'notifyDaily')]);
  }, { success: 'Настройки сохранены', revalidate: '/app' });
}

export async function markNotificationsReadAction() {
  const result = await act(async ({ q, actor }) => {
    await q.query(`update notifications set read_at = now() where user_id = $1 and read_at is null`, [actor.id]);
  });
  if (!result?.ok) throw new Error('Could not update notifications');
  revalidatePath('/app', 'layout');
}

export async function changeLanguageAction(fd: FormData) {
  const lang = str(fd, 'lang');
  if (['ru', 'en', 'kz'].includes(lang)) {
    (await cookies()).set('kaum_language', lang, { path: '/', maxAge: 31536000, sameSite: 'lax' });
  }
  revalidatePath('/', 'layout');
}

const AVATAR_BUCKET = 'avatars';

/**
 * Profile photo: the browser crops it to a 512px JPEG; the server checks the bytes and stores it in
 * Supabase Storage under the person's own folder, with their own session (bucket policies apply).
 */
export async function changeAvatarAction(fd: FormData): Promise<ActionResult> {
  const file = fd.get('avatar');
  if (!(file instanceof File)) return fail('Выберите изображение');
  if (file.size > 1_500_000) return fail('Файл слишком большой: до 1,5 МБ после сжатия');
  const bytes = new Uint8Array(await file.arrayBuffer());
  const isJpeg = bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  if (!isJpeg) return fail('Недопустимое изображение');
  if (!supabaseConfigured()) return fail('Хранилище файлов не подключено.');
  const user = await getAuthUser();
  if (!user) return fail('Сессия истекла. Войдите снова.');
  const sb = await supabaseServer();
  const path = `${user.id}/${Date.now()}.jpg`;
  const up = await sb.storage.from(AVATAR_BUCKET).upload(path, bytes, { contentType: 'image/jpeg', cacheControl: '31536000' });
  if (up.error) {
    console.error('[avatar] upload failed', up.error.message);
    return fail('Не удалось загрузить фото. Попробуйте ещё раз.');
  }
  const url = sb.storage.from(AVATAR_BUCKET).getPublicUrl(path).data.publicUrl;
  const result = await act(async ({ q, actor }) => {
    const [old] = await q.query(`select avatar_url from profiles where id = $1`, [actor.id]);
    await q.query(`update profiles set avatar_url = $2 where id = $1`, [actor.id, url]);
    return old?.avatar_url as string | null;
  }, { success: 'Фото обновлено', revalidate: '/app', data: (old) => ({ old }) });
  const old = result?.data?.old;
  const prefix = sb.storage.from(AVATAR_BUCKET).getPublicUrl('').data.publicUrl;
  if (result?.ok && typeof old === 'string' && old.startsWith(prefix)) {
    await sb.storage.from(AVATAR_BUCKET).remove([old.slice(prefix.length)]);
  }
  return result;
}
