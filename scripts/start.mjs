import { spawn } from 'node:child_process';

const npxCmd = process.platform === 'win32' ? 'npx.cmd' : 'npx';
const child = spawn(
  npxCmd,
  ['tsx', '--env-file-if-exists=.env', 'apps/server/src/index.ts'],
  {
    stdio: 'inherit',
    shell: process.platform === 'win32',
    env: { ...process.env, NODE_ENV: 'production' },
  },
);
child.on('exit', (code) => process.exit(code ?? 0));
