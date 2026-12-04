import fs from 'node:fs';
import path from 'node:path';
import type { Server } from 'node:http';
import { Hono } from 'hono';
import { logger } from 'hono/logger';
import { serve } from '@hono/node-server';
import { serveStatic } from '@hono/node-server/serve-static';
import { config } from './config';
import { initDatabase } from './db';
import { HttpApiError } from './lib/errors';
import { authRoutes } from './routes/auth';
import { planRoutes } from './routes/plans';
import { workspaceRoutes } from './routes/workspaces';
import { inviteAcceptRoutes, memberRoutes } from './routes/members';
import { floorRoutes } from './routes/floors';
import { mediaRoutes, roomRoutes } from './routes/rooms';
import { attachWebSocketServer } from './realtime/ws';

await initDatabase();

export const app = new Hono();

app.use('/api/*', logger());

app.onError((err, c) => {
  if (err instanceof HttpApiError) {
    return c.json(err.toJSON(), err.status);
  }
  console.error('[playworks] Unhandled error:', err);
  return c.json(
    { error: { code: 'INTERNAL', message: 'Terjadi kesalahan pada server.' } },
    500,
  );
});

app.get('/api/health', (c) => c.json({ ok: true, service: 'playworks-server' }));

app.route('/api/auth', authRoutes);
app.route('/api/plans', planRoutes);
app.route('/api/workspaces', workspaceRoutes);
app.route('/api/workspaces', memberRoutes);
app.route('/api/workspaces', floorRoutes);
app.route('/api/workspaces', mediaRoutes);
app.route('/api/invites', inviteAcceptRoutes);
app.route('/api/rooms', roomRoutes);

app.all('/api/*', (c) =>
  c.json({ error: { code: 'NOT_FOUND', message: 'Endpoint API tidak ditemukan.' } }, 404),
);

if (config.isProduction) {
  const webDist = path.resolve(
    process.cwd(),
    process.cwd().endsWith('apps/server') ? '../web/dist' : 'apps/web/dist',
  );
  if (fs.existsSync(webDist)) {
    app.use('/*', serveStatic({ root: webDist }));
    app.get('*', (c) => {
      const html = fs.readFileSync(path.join(webDist, 'index.html'), 'utf-8');
      return c.html(html);
    });
  }
}

const server = serve(
  {
    fetch: app.fetch,
    port: config.port,
    hostname: '0.0.0.0',
  },
  (info) => {
    console.log(`[playworks] Server listening on http://localhost:${info.port}`);
  },
);

attachWebSocketServer(server as unknown as Server);
