import { z } from 'zod';
import { invalid } from './errors';

/** https URL without credentials; optional host allow-list (exact or subdomain). */
export function safeHttpUrl(raw: string, opts: { hosts?: string[]; field?: string } = {}): string {
  const label = opts.field ?? 'Ссылка';
  let u: URL;
  try {
    u = new URL(raw.trim());
  } catch {
    throw invalid(`${label}: введите полный адрес, начинающийся с https://`);
  }
  if (u.protocol !== 'https:') throw invalid(`${label}: допускаются только ссылки https://`);
  if (u.username || u.password) throw invalid(`${label}: ссылка не должна содержать логин или пароль`);
  if (u.href.length > 2000) throw invalid(`${label}: слишком длинная ссылка`);
  if (opts.hosts) {
    const h = u.hostname.toLowerCase();
    if (!opts.hosts.some((a) => h === a || h.endsWith(`.${a}`))) {
      throw invalid(`${label}: разрешены только ${opts.hosts.join(', ')}`);
    }
  }
  return u.href;
}

export const MEETING_HOSTS = ['meet.google.com', 'zoom.us', 'teams.microsoft.com', 'discord.com', 'discord.gg'];

export const uuid = z.string().uuid('Некорректный идентификатор');
export const exam = z.enum(['SAT', 'IELTS', 'AP', 'NUET'], { message: 'Выберите экзамен' });

export function parse<T>(schema: z.ZodType<T>, input: unknown): T {
  const r = schema.safeParse(input);
  if (!r.success) throw invalid(r.error.issues[0]?.message ?? 'Проверьте поля формы');
  return r.data;
}

export const text = (min: number, max: number, label: string) =>
  z.string().trim()
    .min(min, min === 1 ? `${label}: обязательное поле` : `${label}: минимум ${min} символа`)
    .max(max, `${label}: максимум ${max} символов`);
