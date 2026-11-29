import fs from 'node:fs';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const nodeModulesDir = path.join(rootDir, 'node_modules');
const isWin = process.platform === 'win32';
const npmCmd = isWin ? 'npm.cmd' : 'npm';

if (!fs.existsSync(nodeModulesDir)) {
  console.log('[start] node_modules не найден — выполняю npm install...');
  const installRes = spawnSync(npmCmd, ['install', '--no-audit', '--no-fund'], {
    cwd: rootDir,
    stdio: 'inherit',
    shell: isWin,
  });
  if (installRes.status !== 0) {
    process.exit(installRes.status ?? 1);
  }
}

function openBrowser(url) {
  if (process.env.NO_OPEN === '1') return;
  if (isWin) {
    spawn('cmd', ['/c', 'start', '', url], { detached: true, stdio: 'ignore' }).unref();
  } else if (process.platform === 'darwin') {
    spawn('open', [url], { detached: true, stdio: 'ignore' }).unref();
  } else {
    spawn('xdg-open', [url], { detached: true, stdio: 'ignore' }).unref();
  }
}

const viteEntry = path.join(rootDir, 'node_modules', 'vite', 'bin', 'vite.js');
const child = spawn(process.execPath, [viteEntry, '--port', '3001', '--host', '0.0.0.0'], {
  cwd: rootDir,
  stdio: ['inherit', 'pipe', 'pipe'],
});

let opened = false;
const checkUrlAndLog = (chunk, targetStream) => {
  const text = chunk.toString();
  targetStream.write(text);
  if (!opened) {
    const clean = text.replace(/\x1b\[[0-9;]*m/g, '');
    const m = clean.match(/https?:\/\/localhost:\d+\/?/);
    if (m) {
      opened = true;
      openBrowser(m[0]);
      if (process.env.START_SMOKE_EXIT === '1') {
        setTimeout(() => child.kill(), 200);
      }
    }
  }
};

child.stdout.on('data', (chunk) => checkUrlAndLog(chunk, process.stdout));
child.stderr.on('data', (chunk) => checkUrlAndLog(chunk, process.stderr));

const shutdown = () => {
  if (!child.killed) child.kill();
};
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);

child.on('exit', (code) => {
  if (process.env.START_SMOKE_EXIT === '1' && opened) {
    process.exit(0);
  }
  process.exit(code ?? 0);
});
