// ZenPanel - API Giám sát Uptime (website / API / cổng TCP)
import type { FastifyInstance } from 'fastify';
import type { MonitorInput, UptimeService } from '../services/uptime.service.js';

export async function uptimeRoutes(app: FastifyInstance, deps: { uptime: UptimeService }): Promise<void> {
  const { uptime } = deps;
  type Params = { id: string };
  const body = (req: { body?: unknown }) => (req.body ?? {}) as MonitorInput;

  app.get('/api/uptime', async () => uptime.list());
  app.post('/api/uptime', async (req) => uptime.create(body(req)));
  app.post('/api/uptime/test', async (req) => uptime.test(body(req)));
  app.put('/api/uptime/:id', async (req) => uptime.update((req.params as Params).id, body(req)));
  app.post('/api/uptime/:id/check', async (req) => uptime.checkNow((req.params as Params).id));
  app.delete('/api/uptime/:id', async (req) => {
    uptime.remove((req.params as Params).id);
    return { ok: true };
  });
  app.delete('/api/uptime-incidents', async () => {
    uptime.clearIncidents();
    return { ok: true };
  });
}
