import fs from 'node:fs';
import path from 'node:path';
import { EXTENSION_DIR, expect, test } from './fixtures';

const files = () =>
  fs
    .readdirSync(EXTENSION_DIR, { recursive: true, encoding: 'utf8' })
    .filter((name) => fs.statSync(path.join(EXTENSION_DIR, name)).isFile());

test('the package names no code on another host', () => {
  const remoteCode = /https?:\/\/[^\s"'`/]*(cdn|unpkg|esm\.sh|githubusercontent)[^\s"'`]*/g;
  const scripts = files().filter((name) => /\.(m?js|html)$/.test(name));
  expect(scripts.length).toBeGreaterThan(5);
  expect(
    scripts.flatMap((name) =>
      (fs.readFileSync(path.join(EXTENSION_DIR, name), 'utf8').match(remoteCode) ?? []).map((address) => `${name}: ${address}`),
    ),
  ).toEqual([]);
});

test('the manifest names an icon of each size, and each is a PNG file of that size', () => {
  const { icons } = JSON.parse(fs.readFileSync(path.join(EXTENSION_DIR, 'manifest.json'), 'utf8'));
  expect(Object.keys(icons)).toEqual(['16', '32', '48', '128']);
  for (const [size, name] of Object.entries<string>(icons)) {
    const png = fs.readFileSync(path.join(EXTENSION_DIR, name));
    expect([png.toString('latin1', 1, 4), png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual(['PNG', Number(size), Number(size)]);
  }
});
