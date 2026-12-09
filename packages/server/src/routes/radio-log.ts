/**
 * /api/radio/log: the playback log of the radio engineer (what it should say, whether it played
 * and why not). The web page and the Discord radio post batches; the dashboard can read today's.
 *
 *   POST /api/radio/log    `{ entries: RadioLogEntry[] }` → `{ written }`
 *   GET  /api/radio/log    `?day=YYYY-MM-DD&limit=` → `{ dir, files, entries }`
 */

import { RADIO_LOG_MAX_ENTRIES } from '@gt7/shared';
import type { FastifyInstance } from 'fastify';
import { badRequest, bodyObject } from '../http.ts';
import { RadioLog } from '../radio-log.ts';
import type { RouteContext } from './context.ts';

export function radioLogRoutes(app: FastifyInstance, ctx: RouteContext): void {
  const log = new RadioLog(ctx.runtime.store.dataDir);

  app.post('/radio/log', async (req): Promise<{ written: number }> => {
    const { entries } = bodyObject(req.body);
    if (!Array.isArray(entries) || entries.length > RADIO_LOG_MAX_ENTRIES)
      throw badRequest(`Informe "entries" (até ${RADIO_LOG_MAX_ENTRIES} registros).`);
    return { written: log.append(entries) };
  });

  app.get('/radio/log', async (req) => {
    const query = req.query as { day?: string; limit?: string };
    const limit = Math.min(2000, Math.max(1, Number(query.limit) || 500));
    return {
      dir: log.dir,
      files: log.files(),
      entries: log.read(query.day, limit),
    };
  });
}
