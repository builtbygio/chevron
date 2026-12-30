'use strict';

/**
 * The Windows installer, run the way a user's computer runs it: install,
 * install again over the top, uninstall. It is the only check of
 * resources/win/installer.nsh, which edits the user's PATH.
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
const { spawnSync } = require('child_process');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { makeTempDir } = require('../lib/temp-dir');
const { windowsInstallKind } = require('../../src/main-process/update-config');

const OUT = path.join(__dirname, '..', '..', 'out');
const { version } = require('../../package.json');
const SETUP = `chevron-${version}-windows-x64-setup.exe`;

// A missing installer is a failure, not a skip: whoever set the variable
// asked for this to be tested.
const skip =
  (process.platform !== 'win32' && 'Windows installer') ||
  (process.env.CHEVRON_TEST_INSTALLER !== '1' &&
    'installs Chevron on this computer; set CHEVRON_TEST_INSTALLER=1');

function powershell(command) {
  const result = spawnSync(
    'powershell',
    ['-NoProfile', '-NonInteractive', '-Command', command],
    { encoding: 'utf8', timeout: 60000 }
  );
  assert.equal(result.status, 0, result.stderr);
  return result.stdout.trim();
}

// What Settings > Apps lists for this user or for everyone.
function installedEntries() {
  const json = powershell(`
    $keys = 'HKCU:', 'HKLM:' | ForEach-Object {
      "$_\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*"
    }
    $found = @(Get-ItemProperty $keys -ErrorAction SilentlyContinue |
      Where-Object { $_.DisplayName -eq 'Chevron' } |
      Select-Object DisplayVersion, QuietUninstallString)
    ConvertTo-Json -Compress -InputObject $found`);
  return JSON.parse(json);
}

// The user's own PATH as the registry holds it, variables not expanded.
function userPath() {
  const value = powershell(`
    [Console]::OutputEncoding = [Text.Encoding]::UTF8
    (Get-Item HKCU:\\Environment).GetValue(
      'Path', '', 'DoNotExpandEnvironmentNames')`);
  return value.split(';').filter(Boolean);
}

function install() {
  const result = spawnSync(path.join(OUT, SETUP), ['/S', '/currentuser'], {
    timeout: 120000
  });
  assert.equal(result.error, undefined);
  assert.equal(result.status, 0, 'the installer failed');
  const entries = installedEntries();
  assert.equal(entries.length, 1, 'Settings should list Chevron once');
  return entries[0];
}

const folderOf = entry =>
  path.dirname(/^"([^"]+)"/.exec(entry.QuietUninstallString)[1]);

// NSIS uninstallers copy themselves to the temp folder and return at once, so
// that they can delete their own folder. Wait for the result instead.
async function uninstall(entry) {
  const [, program, args] = /^"([^"]+)"\s*(.*)$/.exec(
    entry.QuietUninstallString
  );
  spawnSync(program, args.split(/\s+/), { timeout: 60000 });
  const deadline = Date.now() + 60000;
  while (fs.existsSync(folderOf(entry)) || installedEntries().length > 0) {
    if (Date.now() > deadline) {
      assert.fail(`still installed after a minute: ${folderOf(entry)}`);
    }
    await new Promise(resolve => setTimeout(resolve, 500));
  }
}

describe('Windows installer', { skip }, () => {
  let pathBefore;
  let entry;
  let folder;
  // Whatever is installed from here on, this test installed.
  let started = false;

  before(() => {
    assert.ok(
      fs.existsSync(path.join(OUT, SETUP)),
      `no ${SETUP} in out/; build with --create-windows-installer`
    );
    assert.deepEqual(
      installedEntries(),
      [],
      'Chevron is installed on this computer, and this test would remove it'
    );
    pathBefore = userPath();
    started = true;
  });

  // Finds something only after a failure part of the way through.
  after(async () => {
    if (!started) return;
    for (const left of installedEntries()) await uninstall(left);
  });

  it('comes with the files an update is found and checked with', () => {
    const setup = fs.readFileSync(path.join(OUT, SETUP));
    const yml = fs.readFileSync(path.join(OUT, 'latest.yml'), 'utf8');
    const sha512 = crypto
      .createHash('sha512')
      .update(setup)
      .digest('base64');
    assert.ok(yml.includes(`version: ${version}\n`), yml);
    assert.ok(yml.includes(`url: ${SETUP}\n`), yml);
    assert.ok(yml.includes(`sha512: ${sha512}\n`), yml);
    assert.ok(yml.includes(`size: ${setup.length}\n`), yml);
    assert.ok(fs.existsSync(path.join(OUT, `${SETUP}.blockmap`)));
  });

  it('installs, and adds the commands to the end of PATH', () => {
    entry = install();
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
    const system = path.join(process.env.SystemRoot, 'System32');
    const added = userPath().at(-1);
    const env = { ...process.env, CHEVRON_HOME: makeTempDir('chevron-setup-') };
    for (const name of Object.keys(env)) {
      if (/^(PATH|CHEVRON_EXECUTABLE|ELECTRON_.*)$/i.test(name)) {
        delete env[name];
      }
    }
    env.Path = `${system};${path.join(system, 'WindowsPowerShell', 'v1.0')};${added}`;
    const run = line =>
      spawnSync('cmd.exe', ['/d', '/s', '/c', line], {
        env,
        cwd: env.CHEVRON_HOME,
        encoding: 'utf8',
        timeout: 60000
      });

    const chevron = run('chevron --version');
    assert.match(chevron.stdout, /Chevron\s*:\s*\d/, chevron.stderr);
    const cpm = run('cpm --version');
    assert.equal(cpm.status, 0, cpm.stderr);
    assert.match(cpm.stdout, /\d+\.\d+\.\d+/);
  });

  // What an in-app update does: the new installer removes the old copy first.
  it('installs over itself without a second PATH entry', () => {
    entry = install();
    assert.equal(folderOf(entry), folder);
    assert.ok(fs.existsSync(path.join(folder, 'chevron.exe')));
    assert.deepEqual(userPath(), [...pathBefore, path.join(folder, 'bin')]);
  });

  it('uninstalls, and leaves PATH as it was', async () => {
    await uninstall(entry);
    assert.deepEqual(userPath(), pathBefore);
  });
});
