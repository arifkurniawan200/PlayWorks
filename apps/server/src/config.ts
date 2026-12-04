import crypto from 'node:crypto';
import path from 'node:path';

const isProduction = process.env.NODE_ENV === 'production';

let sessionSecret = process.env.SESSION_SECRET ?? '';
if (!sessionSecret) {
  if (isProduction) {
    throw new Error('SESSION_SECRET must be set in production');
  }
  sessionSecret = crypto.randomBytes(32).toString('hex');
  console.warn('[playworks] SESSION_SECRET not set — generated ephemeral dev secret.');
}

const googleClientId = (process.env.GOOGLE_CLIENT_ID ?? '').trim();
const googleClientSecret = (process.env.GOOGLE_CLIENT_SECRET ?? '').trim();
const googleEnabled = Boolean(googleClientId && googleClientSecret);

export const config = {
  isProduction,
  port: Number(process.env.PORT ?? 8787),
  publicUrl: (process.env.PUBLIC_URL ?? 'http://localhost:5173').replace(/\/$/, ''),
  sessionSecret,
  databasePath: path.resolve(
    process.cwd(),
    process.env.DATABASE_PATH ?? (process.cwd().endsWith('apps/server') ? 'data/playworks.db' : 'apps/server/data/playworks.db'),
  ),
  googleClientId,
  googleClientSecret,
  googleEnabled,
  devLoginEnabled: !isProduction && !googleEnabled,
  livekitUrl: process.env.LIVEKIT_URL ?? 'ws://localhost:7880',
  livekitApiKey: process.env.LIVEKIT_API_KEY ?? 'devkey',
  livekitApiSecret: process.env.LIVEKIT_API_SECRET ?? 'secret',
} as const;
