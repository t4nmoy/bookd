import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const TMP = path.resolve(import.meta.dirname, '../../.cache/tmp');

export function makeTmpDir(prefix: string): string {
  fs.mkdirSync(TMP, { recursive: true });
  return fs.mkdtempSync(path.join(TMP, prefix));
}

export function removeDir(dir: string): void {
  fs.rmSync(dir, { recursive: true, force: true });
}

// A self-signed certificate for the fake X. It lives for one test and is deleted after it.
export function makeCert(): { dir: string; remove(): void } {
  const dir = makeTmpDir('cert-');
  execFileSync(
    'openssl',
    [
      'req',
      '-x509',
      '-newkey',
      'rsa:2048',
      '-nodes',
      '-days',
      '2',
      '-subj',
      '/CN=bookd-e2e.invalid',
      '-keyout',
      path.join(dir, 'key.pem'),
      '-out',
      path.join(dir, 'cert.pem'),
    ],
    { stdio: 'ignore' },
  );
  return { dir, remove: () => removeDir(dir) };
}
