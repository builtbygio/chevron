'use strict';

/**
 * The `chevron` and `cpm` commands of the built Windows app, run the way a
 * user runs them: no Node on PATH, and an install folder with a space in it
 * (out/Chevron x64). They broke once without anything noticing, when Atom's
 * bundled node.exe went away.
 *
 * Run after a build: node --test script/ci/windows-commands.test.js
 */

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { spawn, spawnSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const { makeTempDir } = require('../lib/temp-dir');

const BIN = path.join(__dirname, '..', '..', 'out', 'Chevron x64', 'bin');
const PORT = 9347;
const skip =
  (process.platform !== 'win32' && 'Windows launchers') ||
  (!fs.existsSync(path.dirname(BIN)) && 'no Windows build in out/');

describe('Windows commands', { skip }, () => {
  const home = skip ? '' : makeTempDir('chevron-commands-');
  const system = path.join(process.env.SystemRoot || '', 'System32');
  const env = {
    ...process.env,
    CHEVRON_HOME: home,
    Path: `${system};${path.join(system, 'WindowsPowerShell', 'v1.0')}`
  };
  for (const name of Object.keys(env)) {
    if (/^(PATH|CHEVRON_EXECUTABLE|ELECTRON_.*)$/.test(name)) delete env[name];
  }

  const cmdArgs = line => ['/d', '/s', '/c', `"${line}"`];
  const cmdOptions = {
    env,
    cwd: home || undefined,
    encoding: 'utf8',
    windowsVerbatimArguments: true,
    timeout: 60000
  };
  const cmd = line => spawnSync('cmd.exe', cmdArgs(line), cmdOptions);
  const chevron = `"${path.join(BIN, 'chevron.cmd')}"`;
  const cpm = `"${path.join(BIN, 'cpm.cmd')}"`;

  it('chevron --version answers, and leaves no variables behind', () => {
    const result = cmd(
      `${chevron} --version & if defined EXPECT_OUTPUT echo leaked`
    );
    assert.match(result.stdout, /Chevron\s*:\s*\d/);
    assert.doesNotMatch(result.stdout, /leaked/);
  });

  it('cpm runs on the Chevron executable', () => {
    const result = cmd(`${cpm} --version`);
    assert.equal(result.status, 0, result.stderr);
    assert.match(result.stdout, /\d+\.\d+\.\d+/);
    assert.doesNotMatch(result.stderr, /host node/);
  });

  it('cpm reports failure', () => {
    assert.equal(cmd(`${cpm} uninstall no-such-package`).status, 1);
  });

  // The window's title names the file, so this sees the whole way through.
  async function windowFor(fileName) {
    const deadline = Date.now() + 60000;
    while (Date.now() < deadline) {
      try {
        const pages = await (
          await fetch(`http://127.0.0.1:${PORT}/json`)
        ).json();
        if (pages.some(page => page.title.includes(fileName))) return;
      } catch (_) {}
      await new Promise(resolve => setTimeout(resolve, 250));
    }
    assert.fail(`no window opened ${fileName}`);
  }

  async function quit() {
    const { webSocketDebuggerUrl } = await (
      await fetch(`http://127.0.0.1:${PORT}/json/version`)
    ).json();
    const socket = new WebSocket(webSocketDebuggerUrl);
    await new Promise(resolve => socket.addEventListener('open', resolve));
    const closed = new Promise(resolve =>
      socket.addEventListener('close', resolve)
    );
    socket.send(JSON.stringify({ id: 1, method: 'Browser.close' }));
    await closed;
  }

  function open(fileName, flags = '') {
    fs.writeFileSync(path.join(home, fileName), 'hello\n');
    const userData = path.join(home, `user-data-${fileName}`);
    return (
      `${chevron} ${flags} --remote-debugging-port=${PORT} ` +
      `"--user-data-dir=${userData}" "${fileName}"`
    );
  }

  it('chevron opens a file and returns at once', async () => {
    const result = cmd(open('my file (1).txt'));
    assert.equal(result.status, 0, result.stderr);
    await windowFor('my file (1).txt');
    await quit();
  });

  it('chevron --wait returns when the window closes', async () => {
    const child = spawn(
      'cmd.exe',
      cmdArgs(open('wait for me.txt', '--wait')),
      { ...cmdOptions, stdio: 'ignore' }
    );
    const exited = new Promise(resolve => child.on('exit', resolve));
    await windowFor('wait for me.txt');
    assert.equal(child.exitCode, null, 'it returned while the window was open');
    await quit();
    assert.equal(await exited, 0);
  });

  const bash = path.join(
    process.env.ProgramFiles || '',
    'Git',
    'bin',
    'bash.exe'
  );
  it('both work from Git Bash', { skip: !fs.existsSync(bash) }, () => {
    const run = line =>
      spawnSync(bash, ['-c', line], { env, cwd: home, encoding: 'utf8' });
    const bin = BIN.replace(/\\/g, '/');
    // A second argument with a space: cmd strips quotes only then.
    const version = run(`"${bin}/chevron" --version "my file.txt"`);
    assert.match(version.stdout, /Chevron\s*:\s*\d/, version.stderr);
    const cpmVersion = run(`"${bin}/cpm" --version`);
    assert.match(cpmVersion.stdout, /\d+\.\d+\.\d+/);
    assert.doesNotMatch(cpmVersion.stderr, /host node/);
  });
});
