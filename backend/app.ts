import fs from 'node:fs';
import path from 'node:path';
import cors from 'cors';
import express, { type Express } from 'express';
import { apiRouter } from './routes/api.js';
import { handleMcpHttpRequest } from './mcp/mcpServer.js';

export function createApp(options: { includeStatic?: boolean } = {}): Express {
  const app = express();
  app.use(cors());
  app.use(express.json({ limit: '1mb' }));

  // Healthcheck
  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, service: 'twiggy-genie', timestamp: new Date().toISOString() });
  });

  // Commerce & Auth REST API
  app.use('/api', apiRouter);

  // Remote Streamable HTTP MCP Endpoint (per-user Bearer auth)
  app.all('/mcp', (req, res) => {
    void handleMcpHttpRequest(req, res);
  });

  // Serve built Vite frontend if present
  if (options.includeStatic !== false) {
    const distWeb = path.resolve(process.cwd(), 'dist', 'web');
    if (fs.existsSync(distWeb)) {
      app.use(express.static(distWeb));
      app.get('/{*splat}', (req, res, next) => {
        if (req.path.startsWith('/api') || req.path.startsWith('/mcp')) {
          next();
          return;
        }
        res.sendFile(path.join(distWeb, 'index.html'));
      });
    }
  }

  return app;
}
