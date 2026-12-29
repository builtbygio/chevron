'use strict';

/**
 * How a Windows install puts `chevron` and `cpm` on PATH: the bin folder's
 * contents, and resources/win/path.ps1, which edits PATH in the registry.
 * A mistake in the second one costs the user their PATH, so it runs here for
 * real, on a throwaway key.
 *
 * Run: node --test script/ci/windows-path.test.js
 */

const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { spawnSync } = require('child_process');
const path = require('path');
const { windowsCommands } = require('../lib/write-windows-commands');

const SCRIPT = path.join(__dirname, '..', '..', 'resources', 'win', 'path.ps1');
const KEY = `Software\\ChevronPathTest-${process.pid}`;

describe('the bin folder of a Windows build', () => {
  it('has chevron and cpm, for cmd and for a shell, and no atom', () => {
    assert.deepEqual(Object.keys(windowsCommands('chevron.exe')).sort(), [
      'chevron',
      'chevron.cmd',
      'cpm',
      'cpm.cmd'
    ]);
  });

  it('names both commands after the channel', () => {
    assert.deepEqual(Object.keys(windowsCommands('chevron-beta.exe')).sort(), [
      'chevron-beta',
      'chevron-beta.cmd',
      'cpm-beta',
      'cpm-beta.cmd'
    ]);
  });

  it('writes shell scripts without carriage returns', () => {
    const files = windowsCommands('chevron.exe');
    assert.doesNotMatch(files.chevron + files.cpm, /\r/);
  });
});

describe(
  'path.ps1',
  { skip: process.platform !== 'win32' && 'edits the Windows registry' },
  () => {
    const reg = (...args) => {
      const result = spawnSync('reg', args, { encoding: 'utf8' });
      assert.equal(result.status, 0, result.stderr);
      return result.stdout;
    };
    const setPath = (value, type = 'REG_EXPAND_SZ') =>
      reg('add', `HKCU\\${KEY}`, '/v', 'Path', '/t', type, '/d', value, '/f');
    const getPath = () => {
      const match = /Path\s+(REG_\w+) {4}(.*)/.exec(
        reg('query', `HKCU\\${KEY}`, '/v', 'Path')
      );
      return { type: match[1], value: match[2].trimEnd() };
    };
    const run = (action, folder) => {
      const result = spawnSync(
        'powershell',
        ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File']
          .concat([SCRIPT, action, folder, `HKCU:\\${KEY}`]),
        { encoding: 'utf8' }
      );
      assert.equal(result.status, 0, result.stderr);
    };
    const BIN = 'C:\\Users\\A B\\Programs\\chevron\\bin';

    before(() => reg('add', `HKCU\\${KEY}`, '/f'));
    after(() => reg('delete', `HKCU\\${KEY}`, '/f'));

    it('creates PATH when the user has none', () => {
      run('add', BIN);
      assert.deepEqual(getPath(), { type: 'REG_EXPAND_SZ', value: BIN });
    });

    it('leaves a long PATH and its variables as they were', () => {
      // Past setx's limit of 1024, and a string type that must survive.
      const long =
        '%USERPROFILE%\\bin;' +
        Array.from({ length: 200 }, (_, i) => `C:\\tools\\number-${i}`).join(';');
      for (const type of ['REG_EXPAND_SZ', 'REG_SZ']) {
        setPath(long, type);
        run('add', BIN);
        assert.deepEqual(getPath(), { type, value: `${long};${BIN}` });
        run('remove', BIN);
        assert.deepEqual(getPath(), { type, value: long });
      }
    });

    it('does not add the folder twice', () => {
      const value = `${BIN.toUpperCase()}\\;C:\\other`;
      setPath(value);
      run('add', BIN);
      assert.equal(getPath().value, value);
    });

    it('removes only its own folder', () => {
      setPath(`C:\\a;${BIN};${BIN}-other;C:\\b;`);
      run('remove', BIN);
      assert.equal(getPath().value, `C:\\a;${BIN}-other;C:\\b;`);
    });
  }
);
