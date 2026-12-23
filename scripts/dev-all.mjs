#!/usr/bin/env node
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');

const COLORS = {
  reset: '\x1b[0m',
  dim: '\x1b[2m',
  cyan: '\x1b[36m',
  magenta: '\x1b[35m',
  green: '\x1b[32m',
  yellow: '\x1b[33m',
  red: '\x1b[31m',
  blue: '\x1b[34m',
};

const CORE_SERVICES = ['postgres', 'redis', 's3'];
const JUDGE0_SERVICES = ['judge0-db', 'judge0-redis', 'judge0-server', 'judge0-worker'];

function log(prefix, color, message) {
  const tag = `${color}[${prefix}]${COLORS.reset}`;
  process.stdout.write(`${tag} ${message}\n`);
}

function isPortOpen(port, host = '127.0.0.1', timeoutMs = 400) {
  return new Promise((resolve) => {
    const socket = new net.Socket();
    let settled = false;

    const finish = (open) => {
      if (settled) return;
      settled = true;
      socket.destroy();
      resolve(open);
    };

    socket.setTimeout(timeoutMs);
    socket.once('connect', () => finish(true));
    socket.once('timeout', () => finish(false));
    socket.once('error', () => finish(false));
    socket.connect(port, host);
  });
}

async function waitForPort(port, maxWaitMs = 20000) {
  const start = Date.now();
  while (Date.now() - start < maxWaitMs) {
    if (await isPortOpen(port)) return true;
    await new Promise((r) => setTimeout(r, 500));
  }
  return false;
}

function getNewestMtimeMs(dirPath) {
  if (!fs.existsSync(dirPath)) return 0;
  let newest = 0;
  const stack = [dirPath];
  while (stack.length > 0) {
    const current = stack.pop();
    const entries = fs.readdirSync(current, { withFileTypes: true });
    for (const entry of entries) {
      const fullPath = path.join(current, entry.name);
      if (entry.isDirectory()) {
        stack.push(fullPath);
      } else {
        const stat = fs.statSync(fullPath);
        if (stat.mtimeMs > newest) newest = stat.mtimeMs;
      }
    }
  }
  return newest;
}

function needsBuild(srcDir, distEntry) {
  if (!fs.existsSync(distEntry)) return true;
  const distMtime = fs.statSync(distEntry).mtimeMs;
  const srcMtime = getNewestMtimeMs(srcDir);
  return srcMtime > distMtime;
}

function runSyncOrThrow(cmd, args, label) {
  log('dev', COLORS.cyan, `Đang chạy: ${label}...`);
  const res = spawnSync(cmd, args, { cwd: rootDir, stdio: 'inherit' });
  if (res.status !== 0) {
    throw new Error(`${label} thất bại (exit code ${res.status ?? 'null'})`);
  }
}

/**
 * Determine how to invoke `docker` ('direct', 'sudo', or null if unavailable).
 * When interactive TTY and docker.sock lacks permissions, prompts once for `sudo -v`
 * before background servers start so background Judge0 pull won't ask for a password mid-log.
 */
function resolveDockerMode() {
  const direct = spawnSync('docker', ['info'], { cwd: rootDir, stdio: 'pipe' });
  if (direct.status === 0) return 'direct';

  const errOut = `${direct.stderr?.toString() || ''}${direct.stdout?.toString() || ''}`;
  const isPermDenied = /permission denied|connect:.*docker\.sock/i.test(errOut);

  if (!isPermDenied) {
    log('dev', COLORS.yellow, `Docker daemon chưa sẵn sàng (${errOut.trim() || 'unknown error'}).`);
    return null;
  }

  const sudoCached = spawnSync('sudo', ['-n', 'docker', 'info'], { cwd: rootDir, stdio: 'pipe' });
  if (sudoCached.status === 0) return 'sudo';

  if (process.stdin.isTTY) {
    log(
      'dev',
      COLORS.yellow,
      'Docker cần quyền sudo để bật containers (gợi ý một lần: sudo usermod -aG docker $USER rồi đăng nhập lại).'
    );
    const sudoAuth = spawnSync('sudo', ['-v'], { cwd: rootDir, stdio: 'inherit' });
    if (sudoAuth.status === 0) return 'sudo';
  }

  return null;
}

function runDockerComposeSync(mode, services) {
  const cmd = mode === 'sudo' ? 'sudo' : 'docker';
  const args =
    mode === 'sudo'
      ? ['-n', 'docker', 'compose', 'up', '-d', ...services]
      : ['compose', 'up', '-d', ...services];
  return spawnSync(cmd, args, { cwd: rootDir, stdio: 'inherit' });
}

async function ensureCoreAndStartJudge0() {
  if (process.env.SKIP_DOCKER === '1' || process.argv.includes('--no-docker')) {
    log('dev', COLORS.dim, 'Bỏ qua kiểm tra Docker (SKIP_DOCKER / --no-docker).');
    return;
  }

  const [pgUp, redisUp, s3Up, judge0Up] = await Promise.all([
    isPortOpen(5432),
    isPortOpen(6379),
    isPortOpen(9000),
    isPortOpen(2358),
  ]);

  if (pgUp && redisUp && s3Up && judge0Up) {
    log('dev', COLORS.green, 'Docker services (PostgreSQL, Redis, S3, Judge0) đều đang chạy.');
    return;
  }

  const dockerMode = resolveDockerMode();

  // 1. Ensure core services (Postgres, Redis, S3) are running before starting API
  if (!pgUp || !redisUp || !s3Up) {
    if (dockerMode) {
      log('dev', COLORS.cyan, 'Đang khởi động dịch vụ nền (PostgreSQL, Redis, S3)...');
      const res = runDockerComposeSync(dockerMode, CORE_SERVICES);
      if (res.status === 0) {
        const pgReady = await waitForPort(5432, 15000);
        const redisReady = await waitForPort(6379, 10000);
        log(
          'dev',
          pgReady && redisReady ? COLORS.green : COLORS.yellow,
          `Dịch vụ nền: Postgres=${pgReady ? 'OK' : 'WAIT'}, Redis=${redisReady ? 'OK' : 'WAIT'}`
        );
      }
    } else if (!pgUp || !redisUp) {
      log(
        'dev',
        COLORS.red,
        `PostgreSQL (:5432=${pgUp}) hoặc Redis (:6379=${redisUp}) chưa chạy và không đủ quyền Docker. Chạy: sudo docker compose up -d`
      );
    }
  } else {
    log('dev', COLORS.green, 'Dịch vụ nền (PostgreSQL :5432, Redis :6379, S3 :9000) đã sẵn sàng.');
  }

  // 2. Start Judge0 asynchronously in background so API & Web are never blocked during first pull
  if (judge0Up) {
    log('judge0', COLORS.green, 'Judge0 sandbox đã sẵn sàng tại http://localhost:2358');
    return;
  }

  if (!dockerMode) {
    log(
      'judge0',
      COLORS.yellow,
      'Judge0 (:2358) chưa chạy và thiếu quyền Docker socket. Bật tay: sudo docker compose up -d judge0-db judge0-redis judge0-server judge0-worker'
    );
    return;
  }

  log(
    'judge0',
    COLORS.blue,
    'Đang khởi động Judge0 sandbox ở nền (lần đầu tải image có thể mất vài phút; API & Web vẫn chạy ngay)...'
  );

  const cmd = dockerMode === 'sudo' ? 'sudo' : 'docker';
  const args =
    dockerMode === 'sudo'
      ? ['-n', 'docker', 'compose', 'up', '-d', ...JUDGE0_SERVICES]
      : ['compose', 'up', '-d', ...JUDGE0_SERVICES];

  const j0Proc = spawn(cmd, args, {
    cwd: rootDir,
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  let lastErrLine = '';
  j0Proc.stderr.on('data', (chunk) => {
    const text = chunk.toString().trim();
    if (text) lastErrLine = text.split(/\r?\n/).pop() || lastErrLine;
  });

  j0Proc.on('exit', async (code) => {
    if (code === 0) {
      const ready = await waitForPort(2358, 30000);
      if (ready) {
        log('judge0', COLORS.green, '✅ Judge0 sandbox đã sẵn sàng tại http://localhost:2358');
      } else {
        log('judge0', COLORS.yellow, 'Containers Judge0 đã bật, đang hoàn tất khởi động trên :2358...');
      }
    } else {
      log(
        'judge0',
        COLORS.yellow,
        `Không thể khởi động Judge0 tự động (code ${code ?? 'null'})${lastErrLine ? `: ${lastErrLine}` : ''}`
      );
    }
  });
}

function ensureEnvAndWorkspaceBuilds() {
  const apiEnvPath = path.join(rootDir, 'apps/api/.env');
  const apiEnvExamplePath = path.join(rootDir, 'apps/api/.env.example');
  if (!fs.existsSync(apiEnvPath) && fs.existsSync(apiEnvExamplePath)) {
    fs.copyFileSync(apiEnvExamplePath, apiEnvPath);
    log('dev', COLORS.green, 'Đã tạo apps/api/.env từ apps/api/.env.example');
  }

  const prismaClientEntry = path.join(rootDir, 'node_modules/.prisma/client/index.js');
  const prismaSchemaPath = path.join(rootDir, 'apps/api/prisma/schema.prisma');
  if (
    !fs.existsSync(prismaClientEntry) ||
    (fs.existsSync(prismaSchemaPath) &&
      fs.statSync(prismaSchemaPath).mtimeMs > fs.statSync(prismaClientEntry).mtimeMs)
  ) {
    runSyncOrThrow('npx', ['--workspace=@devstudy/api', 'prisma', 'generate'], 'prisma generate');
  }

  if (
    needsBuild(
      path.join(rootDir, 'packages/shared/src'),
      path.join(rootDir, 'packages/shared/dist/index.js')
    )
  ) {
    runSyncOrThrow('npm', ['run', 'build:shared'], 'build @devstudy/shared');
  }

  const aiReviewDir = path.join(rootDir, 'packages/ai-review');
  if (
    fs.existsSync(aiReviewDir) &&
    needsBuild(
      path.join(aiReviewDir, 'src'),
      path.join(aiReviewDir, 'dist/index.js')
    )
  ) {
    runSyncOrThrow('npm', ['run', 'build:ai-review'], 'build @devstudy/ai-review');
  }
}

function spawnService(label, color, npmArgs) {
  const child = spawn('npm', npmArgs, {
    cwd: rootDir,
    env: { ...process.env, FORCE_COLOR: '1' },
    detached: true,
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  const prefixLines = (stream, target) => {
    let buffer = '';
    stream.on('data', (chunk) => {
      buffer += chunk.toString();
      const lines = buffer.split(/\r?\n/);
      buffer = lines.pop() ?? '';
      for (const line of lines) {
        if (line.length > 0) {
          target.write(`${color}[${label}]${COLORS.reset} ${line}\n`);
        }
      }
    });
    stream.on('end', () => {
      if (buffer.length > 0) {
        target.write(`${color}[${label}]${COLORS.reset} ${buffer}\n`);
      }
    });
  };

  prefixLines(child.stdout, process.stdout);
  prefixLines(child.stderr, process.stderr);

  return child;
}

function killProcessGroup(child, signal = 'SIGTERM') {
  if (!child || !child.pid || child.killed || child.exitCode !== null) return;
  try {
    process.kill(-child.pid, signal);
  } catch {
    try {
      child.kill(signal);
    } catch {
      // already exited
    }
  }
}

async function main() {
  await ensureCoreAndStartJudge0();
  ensureEnvAndWorkspaceBuilds();

  const [apiAlreadyUp, webAlreadyUp] = await Promise.all([
    isPortOpen(4000),
    isPortOpen(5173),
  ]);

  if (apiAlreadyUp && webAlreadyUp) {
    log(
      'dev',
      COLORS.green,
      'Cả Backend API (http://localhost:4000) và Frontend Web (http://localhost:5173) đều đang chạy.'
    );
    return;
  }

  const children = [];
  let shuttingDown = false;

  const shutdown = (exitCode = 0) => {
    if (shuttingDown) return;
    shuttingDown = true;
    log('dev', COLORS.dim, 'Đang dừng dev servers...');
    for (const child of children) {
      killProcessGroup(child, 'SIGTERM');
    }
    setTimeout(() => {
      for (const child of children) {
        killProcessGroup(child, 'SIGKILL');
      }
      process.exit(exitCode);
    }, 1500).unref();

    Promise.all(
      children.map(
        (c) =>
          new Promise((resolve) => {
            if (c.exitCode !== null) return resolve();
            c.once('exit', resolve);
          })
      )
    ).then(() => process.exit(exitCode));
  };

  process.once('SIGINT', () => shutdown(0));
  process.once('SIGTERM', () => shutdown(0));

  if (apiAlreadyUp) {
    log('api', COLORS.yellow, 'Port 4000 đã đang chạy — bỏ qua khởi động lại API.');
  } else {
    log('dev', COLORS.cyan, 'Khởi động Backend API (http://localhost:4000)...');
    const apiProc = spawnService('api', COLORS.cyan, ['run', 'dev:api']);
    children.push(apiProc);
    apiProc.on('exit', (code) => {
      if (!shuttingDown) {
        log('api', COLORS.red, `Backend API đã thoát với mã ${code ?? 1}`);
        shutdown(code ?? 1);
      }
    });
  }

  if (webAlreadyUp) {
    log('web', COLORS.yellow, 'Port 5173 đã đang chạy — bỏ qua khởi động lại Web.');
  } else {
    log('dev', COLORS.magenta, 'Khởi động Frontend Web (http://localhost:5173)...');
    const webProc = spawnService('web', COLORS.magenta, ['run', 'dev:web']);
    children.push(webProc);
    webProc.on('exit', (code) => {
      if (!shuttingDown) {
        log('web', COLORS.red, `Frontend Web đã thoát với mã ${code ?? 1}`);
        shutdown(code ?? 1);
      }
    });
  }
}

main().catch((err) => {
  log('dev', COLORS.red, err?.message || String(err));
  process.exit(1);
});
