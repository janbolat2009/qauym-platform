import 'server-only';

const list = (v: string | undefined) =>
  (v ?? '').split(',').map((s) => s.trim()).filter(Boolean);

export const env = {
  /** Explicit server switch. Demo uses synthetic data only and never real roles. */
  demoMode: process.env.DEMO_MODE === 'true',
  databaseUrl: process.env.DATABASE_URL || undefined,
  /** Local embedded Postgres (PGlite). "memory" = in-memory. Used only without DATABASE_URL. */
  pgliteDir: process.env.PGLITE_DATA_DIR || undefined,
  appUrl: (process.env.APP_URL || 'http://localhost:3000').replace(/\/$/, ''),
  sessionSecret: process.env.SESSION_SECRET || '',
  cronSecret: process.env.CRON_SECRET || '',
  discord: {
    clientId: process.env.DISCORD_CLIENT_ID || '',
    clientSecret: process.env.DISCORD_CLIENT_SECRET || '',
    guildId: process.env.DISCORD_GUILD_ID || '',
    botToken: process.env.DISCORD_BOT_TOKEN || '',
  },
  inviteUrl: process.env.NEXT_PUBLIC_DISCORD_INVITE_URL || '',
  google: {clientId:process.env.GOOGLE_CLIENT_ID||'',clientSecret:process.env.GOOGLE_CLIENT_SECRET||''},
  bootstrapCeoDiscordIds: list(process.env.BOOTSTRAP_CEO_DISCORD_IDS),
  bootstrapTechAdminDiscordIds: list(process.env.BOOTSTRAP_TECH_ADMIN_DISCORD_IDS),
  /** Membership cache. After this the server re-checks Discord on the next request. */
  membershipTtlMs: 10 * 60_000,
  /** If Discord is unreachable during a re-check, access continues this long after the last confirmation. */
  membershipGraceMs: 60 * 60_000,
};

export const googleConfigured=()=>Boolean(env.google.clientId&&env.google.clientSecret&&env.sessionSecret.length>=32);

export function discordConfigured(): boolean {
  const d = env.discord;
  return Boolean(d.clientId && d.clientSecret && d.guildId && env.sessionSecret.length >= 32);
}
