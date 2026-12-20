/** Public QAUYM community channels, one source for the cabinet, landing page and settings. */
export interface CommunityLink { key: 'discord' | 'instagram' | 'tiktok' | 'telegram'; label: string; hint: string; href: string }

const telegram = process.env.NEXT_PUBLIC_TELEGRAM_CHANNEL_URL?.trim();

export const COMMUNITY_LINKS: CommunityLink[] = [
  { key: 'discord', label: 'Discord', hint: 'Сервер сообщества: общение, команды и проекты', href: 'https://discord.gg/VTpPy7WfA' },
  { key: 'instagram', label: 'Instagram', hint: '@qauym_kz — новости и истории участников', href: 'https://instagram.com/qauym_kz' },
  { key: 'tiktok', label: 'TikTok', hint: '@qauym.kz — короткие видео о QAUYM', href: 'https://tiktok.com/@qauym.kz' },
  // The Telegram channel link is added through NEXT_PUBLIC_TELEGRAM_CHANNEL_URL; without it the card is not shown.
  ...(telegram && /^https:\/\/(t\.me|telegram\.me)\//.test(telegram)
    ? [{ key: 'telegram' as const, label: 'Telegram', hint: 'Канал с анонсами и объявлениями', href: telegram }]
    : []),
];

export const DISCORD_INVITE = 'https://discord.gg/VTpPy7WfA';
export const TAGLINE = 'Projects, teammates & opportunities. Learn together. Build together.';
