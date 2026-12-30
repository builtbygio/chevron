'use strict';

/**
 * The Windows installer, run the way a user's computer runs it: install,
 * update itself, install again over the top, uninstall. It is the only check
 * of resources/win/installer.nsh, which edits the user's PATH.
 *
 * This installs Chevron for real, for the current user, so it runs only where
 * CHEVRON_TEST_INSTALLER=1 is set (CI sets it), and refuses to start if
 * Chevron is already installed: it would replace that copy and then remove it.
 *
 * Run after `script/build --create-windows-installer`:
 *   CHEVRON_TEST_INSTALLER=1 node --test script/ci/windows-installer.test.js
 */

const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { windowsInstallKind } = require('../../src/main-process/update-config');
const {
  OUT,
  SETUP,
  version,
  skip,
  sha512,
  waitFor,
  powershell,
  installedEntries,
  userPath,
  assertReady,
  folderOf,
  install,
  uninstall,
  runByName,
  serveUpdates,
  startAndDownloadUpdate,
  runningFrom
} = require('./windows-install');

describe('Windows installer', { skip }, () => {
  const setup = path.join(OUT, SETUP);
  const latestYml = path.join(OUT, 'latest.yml');
  let pathBefore;
  let entry;
  let folder;
  // Whatever is installed from here on, this test installed.
  let started = false;

  before(() => {
    assertReady();
    pathBefore = userPath();
    started = true;
  });

  // Finds something only after a failure part of the way through.
  after(async () => {
    if (!started) return;
    for (const left of installedEntries()) await uninstall(left);
  });

  it('comes with the files an update is found and checked with', () => {
    const data = fs.readFileSync(setup);
    const yml = fs.readFileSync(latestYml, 'utf8');
    assert.ok(yml.includes(`version: ${version}\n`), yml);
    assert.ok(yml.includes(`url: ${SETUP}\n`), yml);
    assert.ok(yml.includes(`sha512: ${sha512(data)}\n`), yml);
    assert.ok(yml.includes(`size: ${data.length}\n`), yml);
    assert.ok(fs.existsSync(`${setup}.blockmap`));
  });

  it('installs, and adds the commands to the end of PATH', () => {
    entry = install(setup);
    folder = folderOf(entry);
    assert.equal(entry.DisplayVersion, version);
    // In-app updates are offered only to a copy this says was installed.
    assert.equal(
      windowsInstallKind(path.join(folder, 'chevron.exe')),
      'nsis'
    );
    assert.deepEqual(userPath(), [...pathBefore, path.join(folder, 'bin')]);
  });

  it('gives commands that work by name', () => {
    const chevron = runByName('chevron --version');
    assert.match(chevron.stdout, /Chevron\s*:\s*\d/, chevron.stderr);
    const cpm = runByName('cpm --version');
    assert.equal(cpm.status, 0, cpm.stderr);
    assert.match(cpm.stdout, /\d+\.\d+\.\d+/);
  });

  // "Restart and Install Update", with this build's updater. Building a second
  // version would double the job, so the feed offers this same installer under
  // a higher number. A file left in the old copy tells the two apart.
  it('updates itself and starts again, without asking anything', async () => {
    const marker = path.join(folder, 'from-the-old-copy.txt');
    fs.writeFileSync(marker, '');
    const yml = fs.readFileSync(latestYml, 'utf8');
    const feed = await serveUpdates({
      'latest.yml': { text: yml.replace(/^version: .*$/m, 'version: 99.0.0') },
      [SETUP]: { file: setup }
    });
    try {
      const runCommandAndExit = await startAndDownloadUpdate(folder, feed.url);
      await runCommandAndExit('application:install-update');
      await waitFor(
        () =>
          'the update to install and Chevron to start; the old copy is ' +
          `${fs.existsSync(marker) ? 'still there' : 'gone'}, installed: ` +
          JSON.stringify(installedEntries()),
        () => !fs.existsSync(marker) && runningFrom(folder).length > 0,
        120000
      );
    } finally {
      feed.close();
    }
    const ids = runningFrom(folder);
    powershell(
      `Stop-Process -Force -ErrorAction SilentlyContinue -Id ${ids.join(',')}
       exit 0`
    );
    assert.equal(installedEntries().length, 1);
    assert.deepEqual(userPath(), [...pathBefore, path.join(folder, 'bin')]);
  });

  // Someone downloading the installer again and running it.
  it('installs over itself without a second PATH entry', () => {
    entry = install(setup);
    assert.equal(folderOf(entry), folder);
    assert.ok(fs.existsSync(path.join(folder, 'chevron.exe')));
    assert.deepEqual(userPath(), [...pathBefore, path.join(folder, 'bin')]);
  });

  it('uninstalls, and leaves PATH as it was', async () => {
    await uninstall(entry);
    assert.deepEqual(userPath(), pathBefore);
  });
});
