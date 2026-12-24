import test from 'node:test';
import assert from 'node:assert/strict';
import { cp, mkdir, mkdtemp, writeFile, readFile, readdir, rm } from 'node:fs/promises';
import { execFileSync, spawnSync } from 'node:child_process';
import { resolve } from 'node:path';
import { tmpdir } from 'node:os';

test('Netlify checks the design system before rendering and pruning', async () => {
  const config = await readFile('netlify.toml', 'utf8');
  assert.match(config, /^  command = "node scripts\/ds-check\.mjs && node scripts\/render\.mjs --check && node scripts\/prune\.mjs"$/m);

  const directory = await mkdtemp(resolve(tmpdir(), 'notx-ds-'));
  try {
    await mkdir(resolve(directory, 'scripts'));
    for (const name of ['ds', 'ds-check.mjs', 'ds-manifest.json']) {
      await cp(resolve('scripts', name), resolve(directory, 'scripts', name), { recursive: true });
    }
    const args = ['scripts/ds-check.mjs'];
    const options = { cwd: directory, encoding: 'utf8' };
    const clean = spawnSync(process.execPath, args, options);
    assert.equal(clean.status, 0, clean.stderr);

    await writeFile(resolve(directory, 'scripts/ds/tokens/colors.css'), '/* changed */\n');
    const drift = spawnSync(process.execPath, args, options);
    assert.equal(drift.status, 1, drift.stderr);
    assert.match(drift.stderr, /changed: scripts\/ds\/tokens\/colors\.css/);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test('deployment prune removes development files and keeps published pages', async () => {
  const directory = await mkdtemp(resolve(tmpdir(), 'notx-prune-'));
  try {
    for (const name of ['LICENSE', 'index.html', 'privacy.html', '404.html', 'theme-boot.js', 'README.md', 'package.json', 'netlify.toml', '.run-prompt.txt']) await writeFile(resolve(directory, name), 'fixture');
    for (const name of ['scripts', 'test', 'assets', 'i18n', '.netlify', '.git']) await mkdir(resolve(directory, name));
    assert.throws(() => execFileSync(process.execPath, [resolve('scripts/prune.mjs')], { cwd: directory, env: { ...process.env, NETLIFY: '' }, stdio: 'pipe' }));
    assert.ok((await readdir(directory)).includes('README.md'));
    execFileSync(process.execPath, [resolve('scripts/prune.mjs'), '--force'], { cwd: directory });
    assert.deepEqual((await readdir(directory)).sort(), ['LICENSE', '.git', '.netlify', '404.html', 'assets', 'i18n', 'index.html', 'privacy.html', 'theme-boot.js'].sort());
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test('social previews are matching 1200 by 630 PNGs', async () => {
  const original = await readFile('og.png');
  assert.deepEqual(await readFile('share.png'), original);
  assert.equal(original.subarray(1, 4).toString(), 'PNG');
  assert.equal(original.readUInt32BE(16), 1200);
  assert.equal(original.readUInt32BE(20), 630);
});
