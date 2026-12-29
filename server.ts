import 'dotenv/config';
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { createApp } from './src/server/app.ts';
import {
  loadSampleOrdersFromFile,
  openDatabase,
  resolveAppToday,
  seedOrders,
} from './src/server/db.ts';

async function startServer() {
  const port = Number.parseInt(process.env.PORT ?? '3000', 10);
  const today = resolveAppToday();
  const db = openDatabase();
  const sampleOrders = loadSampleOrdersFromFile();
  const seeded = seedOrders(db, sampleOrders);
  console.log(
    `Database ready (today=${today}): ${seeded.inserted} seeded, ${seeded.skipped} already present.`,
  );

  const app = createApp({ db, today });

  const isProduction = process.env.NODE_ENV === 'production';
  const distDir = path.resolve(process.cwd(), 'dist');

  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else if (fs.existsSync(distDir)) {
    app.use(express.static(distDir));
    app.get('*', (req, res) => {
      if (req.path.startsWith('/api')) {
        res.status(404).json({ error: 'API route not found.' });
        return;
      }
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(port, '0.0.0.0', () => {
    console.log(`PaperTrail listening on http://localhost:${port}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start PaperTrail server:', err);
  process.exit(1);
});
