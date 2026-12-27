import fs from 'node:fs';
import path from 'node:path';
import { createServer } from 'vite';
import { chromium } from '@playwright/test';
import { QA_SCENARIOS } from '../tests/qa/scenarios/registry.ts';

function parseArgs(argv) {
  const opts = { target: null, all: false, list: false };
  for (const arg of argv) {
    if (arg === '--all') opts.all = true;
    else if (arg === '--list') opts.list = true;
    else if (arg.startsWith('--target=')) opts.target = arg.slice('--target='.length).trim();
  }
  return opts;
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  const ids = Object.keys(QA_SCENARIOS);

  if (opts.list || (!opts.all && !opts.target)) {
    console.log('Available QA targets:');
    for (const id of ids) {
      console.log(`  - ${id}: ${QA_SCENARIOS[id].description}`);
    }
    if (!opts.list) {
      console.log('\nUsage: npm run qa:capture -- --target=<id> | --all | --list');
    }
    return;
  }

  const selected = opts.all ? ids : [opts.target];
  for (const id of selected) {
    if (!QA_SCENARIOS[id]) {
      console.error(`Unknown QA target "${id}". Available: ${ids.join(', ')}`);
      process.exit(1);
    }
  }

  const routes = new Map();
  const viteServer = await createServer({
    root: path.resolve(process.cwd()),
    server: { port: 0, strictPort: false },
    logLevel: 'silent',
    plugins: [
      {
        name: 'm3e-qa-capture-routes',
        configureServer(server) {
          server.middlewares.use((req, res, next) => {
            const urlPath = (req.url || '').split('?')[0];
            if (routes.has(urlPath)) {
              res.setHeader('Content-Type', 'text/html; charset=utf-8');
              res.end(routes.get(urlPath));
              return;
            }
            next();
          });
        },
      },
    ],
  });

  await viteServer.listen();
  const addr = viteServer.httpServer?.address();
  const port = typeof addr === 'object' && addr ? addr.port : 5173;
  const baseUrl = `http://127.0.0.1:${port}`;
  const browser = await chromium.launch({ headless: true });

  try {
    for (const id of selected) {
      const t0 = Date.now();
      const outDir = path.resolve(process.cwd(), 'tests', 'qa-out', id);
      fs.rmSync(outDir, { recursive: true, force: true });
      fs.mkdirSync(outDir, { recursive: true });

      const scenario = QA_SCENARIOS[id];
      const result = await scenario.run({
        browser,
        baseUrl,
        outDir,
        registerRoute: (routePath, html) => routes.set(routePath, html),
      });

      const durationMs = Date.now() - t0;
      const telemetry = { target: id, durationMs, ...result };
      fs.writeFileSync(path.join(outDir, 'telemetry.json'), JSON.stringify(telemetry, null, 2));

      console.log(`\n[qa:capture] ${id} completed in ${(durationMs / 1000).toFixed(2)}s`);
      for (const s of result.sheets) {
        console.log(`  PNG: tests/qa-out/${id}/${s.file} (${s.width}x${s.height}, ${(s.bytes / 1024).toFixed(1)} kB)`);
      }
      for (const v of result.videos) {
        const vp = path.join(outDir, v);
        const kb = fs.existsSync(vp) ? (fs.statSync(vp).size / 1024).toFixed(1) : '0';
        console.log(`  WEBM: tests/qa-out/${id}/${v} (${kb} kB)`);
      }
      console.log(`  Auto-anomalies: ${result.autoAnomalies.length}`);
      for (const a of result.autoAnomalies) {
        console.log(`    ! [${a.ruleId} @ ${a.t}ms] ${a.message}`);
      }
    }
  } finally {
    await browser.close();
    await viteServer.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
