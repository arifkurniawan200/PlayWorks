import { spawn } from 'node:child_process';

const npmCmd = process.platform === 'win32' ? 'npm.cmd' : 'npm';

function run(workspace) {
  const child = spawn(npmCmd, ['run', 'dev', '--workspace', workspace], {
    stdio: 'inherit',
    shell: process.platform === 'win32',
  });
  child.on('exit', (code) => {
    if (code && code !== 0) {
      process.exitCode = code;
    }
  });
  return child;
}

const server = run('@playworks/server');
const web = run('@playworks/web');

function shutdown() {
  server.kill();
  web.kill();
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
