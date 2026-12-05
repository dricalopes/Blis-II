import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import test from 'node:test';

test('O PDF do pitch tem links relativos a partir da pasta de publicação', () => {
  const pitch = new URL('../site/docs/minuta-certa-pitch.pdf', import.meta.url);
  const pdf = readFileSync(pitch, 'latin1');
  const links = [...pdf.matchAll(/^\/URI \(([^\r\n)]*)\)/gm)].map(match => match[1]);
  assert.deepEqual(links, ['../index.html', 'minuta-certa-pitch.pdf', 'minuta-certa-demo.mp4']);
  assert(links.every(link => existsSync(new URL(link, pitch))));
});
