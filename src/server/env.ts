import 'server-only';

const list = (v: string | undefined) =>
  (v ?? '').split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);

/** Server configuration. Secrets never get a NEXT_PUBLIC_ prefix and never reach the browser. */
export const env = {
  databaseUrl: process.env.DATABASE_URL || undefined,
  /** Local embedded Postgres (PGlite) for development without DATABASE_URL. "memory" = in-memory. */
  pgliteDir: process.env.PGLITE_DATA_DIR || undefined,
  appUrl: (process.env.APP_URL || process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3000').replace(/\/$/, ''),
  sessionSecret: process.env.SESSION_SECRET || '',
  cronSecret: process.env.CRON_SECRET || '',
  supabase: {
    url: (process.env.NEXT_PUBLIC_SUPABASE_URL || '').replace(/\/$/, ''),
    /** Publishable (anon) key: safe for the browser, every request is still checked by RLS / Auth. */
    publishableKey: process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || '',
  },
  discord: {
    guildId: process.env.DISCORD_GUILD_ID || '',
    /** Optional bot token: lets the server re-check server membership without the user's token. */
    botToken: process.env.DISCORD_BOT_TOKEN || '',
    /** "true": only members of the QAUYM Discord server may enter the platform. */
    requireMembership: process.env.REQUIRE_DISCORD_MEMBERSHIP === 'true',
  },
  inviteUrl: process.env.DISCORD_INVITE_URL || process.env.NEXT_PUBLIC_DISCORD_INVITE_URL || 'https://discord.gg/VTpPy7WfA',
  /** Verified e-mail addresses that become Platform Administrators on first sign-in. */
  bootstrapAdminEmails: list(process.env.BOOTSTRAP_ADMIN_EMAILS),
  search: {
    braveKey: process.env.BRAVE_SEARCH_API_KEY || '',
  },
  /** Kept false: the fictional demo mode was removed from the platform. */
  demoMode: false as const,
};

export const supabaseConfigured = () => Boolean(env.supabase.url && env.supabase.publishableKey);
export const membershipCheckConfigured = () => Boolean(env.discord.guildId);
