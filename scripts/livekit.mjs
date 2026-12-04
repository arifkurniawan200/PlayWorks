import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const LIVEKIT_VERSION = '1.13.11';
const isWin = process.platform === 'win32';
const binName = isWin ? 'livekit-server.exe' : 'livekit-server';
const cacheDir = path.resolve(process.cwd(), '.livekit');
const cachedBin = path.join(cacheDir, binName);

function runBinary(binPath) {
  console.log(`[playworks] Starting LiveKit SFU dev server (${binPath})...`);
  console.log('[playworks] Endpoint: ws://localhost:7880  (API Key: devkey / Secret: secret)');
  const child = spawn(binPath, ['--dev', '--bind', '0.0.0.0'], { stdio: 'inherit' });
  child.on('exit', (code) => process.exit(code ?? 0));
  process.on('SIGINT', () => child.kill('SIGINT'));
  process.on('SIGTERM', () => child.kill('SIGTERM'));
}

function hasCommand(cmd) {
  const res = spawnSync(cmd, ['--version'], { stdio: 'ignore', shell: isWin });
  return res.status === 0;
}

function resolveReleaseAsset() {
  const arch = process.arch === 'arm64' ? 'arm64' : 'amd64';
  if (isWin) {
    return {
      file: `livekit_${LIVEKIT_VERSION}_windows_${arch}.zip`,
      type: 'zip',
    };
  }
  if (process.platform === 'linux') {
    return {
      file: `livekit_${LIVEKIT_VERSION}_linux_${arch}.tar.gz`,
      type: 'tar',
    };
  }
  return null;
}

async function downloadAndExtract() {
  const asset = resolveReleaseAsset();
  if (!asset) {
    console.error(
      '[playworks] Auto-download binary belum tersedia untuk OS ini. Install livekit-server (brew install livekit) atau gunakan LiveKit Cloud gratis di https://cloud.livekit.io.',
    );
    process.exit(1);
  }

  fs.mkdirSync(cacheDir, { recursive: true });
  const archivePath = path.join(cacheDir, asset.file);
  const url = `https://github.com/livekit/livekit/releases/download/v${LIVEKIT_VERSION}/${asset.file}`;

  console.log(`[playworks] Docker tidak ditemukan — mengunduh binary ringan LiveKit v${LIVEKIT_VERSION}...`);
  const res = await fetch(url);
  if (!res.ok) {
    throw new Error(`Gagal mengunduh LiveKit (${res.status} ${res.statusText})`);
  }
  const buf = Buffer.from(await res.arrayBuffer());
  fs.writeFileSync(archivePath, buf);

  if (asset.type === 'zip') {
    const extract = spawnSync(
      'powershell',
      [
        '-NoProfile',
        '-Command',
        `Expand-Archive -LiteralPath '${archivePath.replace(/'/g, "''")}' -DestinationPath '${cacheDir.replace(/'/g, "''")}' -Force`,
      ],
      { stdio: 'inherit' },
    );
    if (extract.status !== 0) {
      throw new Error('Gagal mengekstrak arsip LiveKit ZIP via PowerShell.');
    }
  } else {
    const extract = spawnSync('tar', ['-xzf', archivePath, '-C', cacheDir], { stdio: 'inherit' });
    if (extract.status !== 0) {
      throw new Error('Gagal mengekstrak arsip LiveKit tar.gz.');
    }
    fs.chmodSync(cachedBin, 0o755);
  }

  fs.rmSync(archivePath, { force: true });
  if (!fs.existsSync(cachedBin)) {
    throw new Error(`Binary ${binName} tidak ditemukan setelah ekstraksi di ${cacheDir}.`);
  }
}

async function main() {
  // 1. Prefer cached native binary (super lightweight, zero Docker needed)
  if (fs.existsSync(cachedBin)) {
    runBinary(cachedBin);
    return;
  }

  // 2. Use globally installed livekit-server if present
  if (hasCommand('livekit-server')) {
    runBinary('livekit-server');
    return;
  }

  // 3. Fallback to Docker Compose only if Docker is installed & running
  if (hasCommand('docker')) {
    const check = spawnSync('docker', ['info'], { stdio: 'ignore', shell: isWin });
    if (check.status === 0) {
      console.log('[playworks] Menjalankan LiveKit SFU via Docker Compose...');
      const up = spawnSync('docker', ['compose', 'up', '-d', 'livekit'], {
        stdio: 'inherit',
        shell: isWin,
      });
      process.exit(up.status ?? 0);
    }
  }

  // 4. Auto-download official native Go binary (~20 MB, zero Docker)
  await downloadAndExtract();
  runBinary(cachedBin);
}

main().catch((err) => {
  console.error('[playworks] LiveKit gagal dijalankan:', err.message);
  console.error(
    '[playworks] Alternatif tanpa install: daftar gratis di https://cloud.livekit.io dan isi LIVEKIT_URL/KEY/SECRET di .env',
  );
  process.exit(1);
});
