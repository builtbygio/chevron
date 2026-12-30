'use strict';

/**
 * Installing, updating and removing Chevron for real, for the current user:
 * what windows-installer.test.js and windows-update.test.js share.
 */

const assert = require('node:assert/strict');
const { spawn, spawnSync } = require('child_process');
const crypto = require('crypto');
const fs = require('fs');
const http = require('http');
const path = require('path');
const { makeTempDir } = require('../lib/temp-dir');

const OUT = path.join(__dirname, '..', '..', 'out');
const { version } = require('../../package.json');
const SETUP = `chevron-${version}-windows-x64-setup.exe`;
const DEBUG_PORT = 9349;

// A missing installer is a failure, not a skip: whoever set the variable
// asked for this to be tested.
const skip =
  (process.platform !== 'win32' && 'Windows installer') ||
  (process.env.CHEVRON_TEST_INSTALLER !== '1' &&
    'installs Chevron on this computer; set CHEVRON_TEST_INSTALLER=1');

const sha512 = data =>
  crypto
    .createHash('sha512')
    .update(data)
    .digest('base64');

async function waitFor(what, check, timeout) {
  const deadline = Date.now() + timeout;
  for (;;) {
    const value = await check();
    if (value) return value;
    if (Date.now() > deadline) {
      assert.fail(
        `waited ${timeout / 1000}s for ${
          typeof what === 'function' ? what() : what
        }`
      );
    }
    await new Promise(resolve => setTimeout(resolve, 500));
  }
}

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

// These tests replace and then remove whatever is installed, so they start
// only where nothing is.
function assertReady() {
  assert.ok(
    fs.existsSync(path.join(OUT, SETUP)),
    `no ${SETUP} in out/; build with --create-windows-installer`
  );
  assert.deepEqual(
    installedEntries(),
    [],
    'Chevron is installed on this computer, and this test would remove it'
  );
}

const folderOf = entry =>
  path.dirname(/^"([^"]+)"/.exec(entry.QuietUninstallString)[1]);

function install(setup) {
  const result = spawnSync(setup, ['/S', '/currentuser'], { timeout: 120000 });
  assert.equal(result.error, undefined);
  assert.equal(result.status, 0, 'the installer failed');
  const entries = installedEntries();
  assert.equal(entries.length, 1, 'Settings should list Chevron once');
  return entries[0];
}

// NSIS uninstallers copy themselves to the temp folder and return at once, so
// that they can delete their own folder. Wait for the result instead.
async function uninstall(entry) {
  const [, program, args] = /^"([^"]+)"\s*(.*)$/.exec(
    entry.QuietUninstallString
  );
  spawnSync(program, args.split(/\s+/), { timeout: 60000 });
  await waitFor(
    `${folderOf(entry)} to be uninstalled`,
    () => !fs.existsSync(folderOf(entry)) && installedEntries().length === 0,
    60000
  );
}

// Runs a command line with only Windows' own folders and the last folder of
// the user's PATH, the one an install adds.
function runByName(line) {
  const system = path.join(process.env.SystemRoot, 'System32');
  const env = appEnvironment();
  env.Path = [
    system,
    path.join(system, 'WindowsPowerShell', 'v1.0'),
    userPath().at(-1)
  ].join(';');
  return spawnSync('cmd.exe', ['/d', '/s', '/c', line], {
    env,
    cwd: env.CHEVRON_HOME,
    encoding: 'utf8',
    timeout: 60000
  });
}

function appEnvironment() {
  const env = { ...process.env };
  for (const name of Object.keys(env)) {
    if (/^(PATH|CHEVRON_.*|ATOM_.*|ELECTRON_.*)$/i.test(name)) delete env[name];
  }
  env.CHEVRON_HOME = makeTempDir('chevron-installed-');
  return env;
}

// Serves the update files the way a release does. `files` maps a name to its
// path, or to the text itself. Anything else is a 404: with no block map for
// the old version, the updater downloads the whole installer.
async function serveUpdates(files) {
  const server = http.createServer((request, response) => {
    const name = decodeURIComponent(
      new URL(request.url, 'http://localhost').pathname.slice(1)
    );
    if (!Object.hasOwn(files, name)) return response.writeHead(404).end();
    const { file, text } = files[name];
    if (text !== undefined) return response.end(text);
    response.setHeader('Content-Length', fs.statSync(file).size);
    fs.createReadStream(file).pipe(response);
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  return {
    url: `http://127.0.0.1:${server.address().port}/`,
    close: () => {
      server.closeAllConnections();
      server.close();
    }
  };
}

// The value of an expression in the editor window, or undefined while there is
// no window to ask. `chevron` lives in the preload's isolated world, so this
// asks each world until one of them answers.
async function evaluate(expression, port = DEBUG_PORT) {
  let pages;
  try {
    pages = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
  } catch (_) {
    return undefined;
  }
  const page = pages.find(
    ({ type, url }) => type === 'page' && /static\/index\.html/.test(url)
  );
  if (!page) return undefined;

  const socket = new WebSocket(page.webSocketDebuggerUrl);
  const replies = new Map();
  const contexts = [];
  let closed;
  const gone = new Promise(resolve => {
    closed = () => resolve(undefined);
  });
  socket.addEventListener('close', closed);
  socket.addEventListener('error', closed);
  socket.addEventListener('message', ({ data }) => {
    const message = JSON.parse(data);
    if (message.method === 'Runtime.executionContextCreated') {
      contexts.push(message.params.context.id);
    } else if (replies.has(message.id)) {
      replies.get(message.id)(message.result);
    }
  });
  let lastId = 0;
  const call = (method, params) => {
    const id = ++lastId;
    const reply = new Promise(resolve => replies.set(id, resolve));
    socket.send(JSON.stringify({ id, method, params }));
    return Promise.race([reply, gone]);
  };
  try {
    const opened = new Promise(resolve =>
      socket.addEventListener('open', () => resolve(true))
    );
    if (!(await Promise.race([opened, gone]))) return undefined;
    // Its reply comes after an event for each world there already is.
    await call('Runtime.enable');
    for (const contextId of contexts) {
      const reply = await call('Runtime.evaluate', {
        contextId,
        returnByValue: true,
        expression: `typeof chevron === 'undefined' ? undefined : (${expression})`
      });
      const value = reply && reply.result && reply.result.value;
      if (value !== undefined && value !== null) return value;
    }
    return undefined;
  } finally {
    socket.close();
  }
}

/**
 * Starts the installed app against an update feed, and waits until it has
 * found and downloaded the update by itself, as it does for a user who never
 * touches the setting. Returns a function that runs one of the app's own menu
 * commands and waits for the app to exit.
 */
async function startAndDownloadUpdate(folder, feedUrl) {
  const env = { ...appEnvironment(), CHEVRON_UPDATE_FEED_URL: feedUrl };
  env.Path = process.env.PATH;
  env.ELECTRON_ENABLE_LOGGING = '1';
  const logFile = path.join(env.CHEVRON_HOME, 'output.log');
  const log = fs.openSync(logFile, 'w');
  const app = spawn(
    path.join(folder, 'chevron.exe'),
    [
      `--remote-debugging-port=${DEBUG_PORT}`,
      `--user-data-dir=${path.join(env.CHEVRON_HOME, 'user-data')}`,
      // Chromium slows a window that others cover.
      '--disable-features=CalculateNativeWinOcclusion'
    ],
    { env, cwd: env.CHEVRON_HOME, stdio: ['ignore', log, log] }
  );
  fs.closeSync(log);
  let exited = false;
  app.on('exit', () => (exited = true));
  let state;
  const status = what => () =>
    `${what}; update state: ${state}; the app's output ends:\n` +
    fs
      .readFileSync(logFile, 'utf8')
      .split('\n')
      .slice(-40)
      .join('\n');

  try {
    await waitFor(
      status('the update to download'),
      async () => {
        state = await evaluate(
          `[chevron.autoUpdater.getState(),
            chevron.autoUpdater.getErrorMessage()].filter(Boolean).join(': ')`
        );
        if (exited || /^(error|no-update-available|unsupported)/.test(state)) {
          assert.fail(status('the app did not find the update')());
        }
        return state === 'update-available';
      },
      90000
    );
  } catch (error) {
    app.kill();
    throw error;
  }

  return async function runCommandAndExit(command) {
    await waitFor(
      status(`a window to run ${command} in`),
      // It can exit before it answers.
      () =>
        exited ||
        evaluate(
          `(chevron.commands.dispatch(
             chevron.views.getView(chevron.workspace), '${command}'), true)`
        ),
      10000
    );
    await waitFor(status(`the app to exit after ${command}`), () => exited, 30000);
  };
}

// The ids of the programs running from the install folder.
function runningFrom(folder) {
  const ids = powershell(`
    Get-CimInstance Win32_Process |
      Where-Object { $_.ExecutablePath -like '${folder}\\*' } |
      ForEach-Object { $_.ProcessId }`);
  return ids.split(/\s+/).filter(Boolean);
}

module.exports = {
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
  evaluate,
  startAndDownloadUpdate,
  runningFrom
};
