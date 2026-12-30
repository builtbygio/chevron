'use strict';

/**
 * A published Chevron updates itself to this build.
 *
 * Copies of v1.6.0 are out there, and look for updates by default. The next
 * release that carries a Windows installer is one they will find, download and
 * install on their own, so this does it first: it installs the v1.6.0 that
 * people downloaded, points it at this build, and quits it.
 *
 * It installs Chevron for real; see windows-installer.test.js, which also
 * covers this build's own updater.
 *
 * Run after `script/build --create-windows-installer`:
 *   CHEVRON_TEST_INSTALLER=1 node --test script/ci/windows-update.test.js
 */

const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { spawnSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const { makeTempDir } = require('../lib/temp-dir');
const {
  OUT,
  SETUP,
  version,
  skip,
  sha512,
  waitFor,
  installedEntries,
  userPath,
  assertReady,
  folderOf,
  install,
  uninstall,
  runByName,
  serveUpdates,
  startAndDownloadUpdate
} = require('./windows-install');

// The newest release with a Windows installer. The hash is the one in that
// release's latest.yml. When a later release has an installer, use that one.
const PUBLISHED = {
  version: '1.6.0',
  url:
    'https://github.com/builtbygio/chevron/releases/download/v1.6.0/' +
    'chevron-1.6.0-windows-x64-setup.exe',
  sha512:
    '7tUuc1TsptnjF1QQcDUUaOiHikIErrggeqH2ynDwmicbV7zLx1yfNkXXh5Nsl8o/' +
    'JLzVGc/aUuhMDciFQJQDHQ=='
};

// Nothing runs the file before its hash has been checked.
function download({ url, sha512: expected }, file) {
  const result = spawnSync(
    'curl',
    [
      ...['--fail', '--location', '--silent', '--show-error'],
      ...['--max-time', '60', '--retry', '2', '--retry-all-errors'],
      ...['--output', file, url]
    ],
    { encoding: 'utf8' }
  );
  assert.equal(result.error, undefined);
  assert.equal(result.status, 0, result.stderr);
  const actual = sha512(fs.readFileSync(file));
  assert.equal(actual, expected, `${url} is not the release's file`);
}

describe('Windows update from a published version', { skip }, () => {
  let pathBefore;
  let folder;
  let feed;
  // Whatever is installed from here on, this test installed.
  let started = false;

  before(async () => {
    assertReady();
    pathBefore = userPath();
    const setup = path.join(makeTempDir('chevron-published-'), 'setup.exe');
    download(PUBLISHED, setup);
    started = true;
    const entry = install(setup);
    assert.equal(entry.DisplayVersion, PUBLISHED.version);
    folder = folderOf(entry);
    feed = await serveUpdates({
      'latest.yml': { file: path.join(OUT, 'latest.yml') },
      [SETUP]: { file: path.join(OUT, SETUP) },
      [`${SETUP}.blockmap`]: { file: path.join(OUT, `${SETUP}.blockmap`) }
    });
  });

  after(async () => {
    if (feed) feed.close();
    if (!started) return;
    for (const entry of installedEntries()) await uninstall(entry);
  });

  it(`v${PUBLISHED.version} installs this build when it quits`, async () => {
    const runCommandAndExit = await startAndDownloadUpdate(folder, feed.url);
    await runCommandAndExit('application:quit');

    // PATH is the last thing the installer changes.
    const bin = path.join(folder, 'bin');
    await waitFor(
      () => `the update to install; now: ${JSON.stringify(installedEntries())}`,
      () => userPath().at(-1) === bin,
      120000
    );
    const entries = installedEntries();
    assert.equal(entries.length, 1, 'Settings should list Chevron once');
    assert.equal(entries[0].DisplayVersion, version);
    assert.equal(folderOf(entries[0]), folder);
    assert.deepEqual(userPath(), [...pathBefore, bin]);
  });

  it('leaves a working app of the new version', () => {
    const { stdout, stderr } = runByName('chevron --version');
    const [, running] = /Chevron\s*:\s*(\S+)/.exec(stdout) || [];
    assert.equal(running, version, stdout + stderr);
  });
});
