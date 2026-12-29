'use strict';

const { describe, it } = require('node:test');
const assert = require('assert');
const fs = require('fs');
const path = require('path');

const {
  STOCK_SNAPSHOT_MIN_ELECTRON_MAJOR,
  PACKAGER_MODULE,
  getHostArch,
  shouldSkipCustomSnapshot,
  stockSnapshotNote,
  isForeignPrebuildPath,
  asarUnpackGlobs,
  asarUnpackExpression
} = require('../lib/packaging-policy');
const { shouldExcludeModule } = require('../lib/snapshot-exclude');

const ROOT = path.resolve(__dirname, '..', '..');

describe('packaging policy (Stream D)', () => {
  it('attempts custom snapshot on Electron 43+ unless skipped or host-unsupported', () => {
    assert.strictEqual(STOCK_SNAPSHOT_MIN_ELECTRON_MAJOR, 43);
    // Pin the platform: the bare call falls back to process.platform, and
    // linux/darwin are both gated, so an unpinned assertion would pass or fail
    // depending on which runner executed it.
    const generate = shouldSkipCustomSnapshot('43.1.0', { platform: 'win32' });
    assert.strictEqual(generate.skip, false);
    assert.strictEqual(generate.reason, 'generate');

    const forced = shouldSkipCustomSnapshot('43.1.0', {
      platform: 'win32',
      force: true
    });
    assert.strictEqual(forced.skip, false);

    const skipped = shouldSkipCustomSnapshot('43.1.0', {
      platform: 'win32',
      skip: true
    });
    assert.strictEqual(skipped.skip, true);
    assert.strictEqual(skipped.reason, 'env-skip');

    const forceWins = shouldSkipCustomSnapshot('43.1.0', {
      platform: 'win32',
      skip: true,
      force: true
    });
    assert.strictEqual(forceWins.skip, false);

    const old = shouldSkipCustomSnapshot('28.3.0', { platform: 'win32' });
    assert.strictEqual(old.skip, false);

    const host = shouldSkipCustomSnapshot('28.3.0', { hostCanRun: false });
    assert.strictEqual(host.skip, true);

    const darwin = shouldSkipCustomSnapshot('43.1.0', { platform: 'darwin' });
    assert.strictEqual(darwin.skip, true);
    assert.strictEqual(darwin.reason, 'darwin-boot-crash');

    const darwinForced = shouldSkipCustomSnapshot('43.1.0', {
      platform: 'darwin',
      force: true
    });
    assert.strictEqual(darwinForced.skip, false);

    // linux is gated on the spell-check smoke flake (PR #240).
    const linux = shouldSkipCustomSnapshot('43.1.0', { platform: 'linux' });
    assert.strictEqual(linux.skip, true);
    assert.strictEqual(linux.reason, 'linux-spell-check-flake');

    const linuxForced = shouldSkipCustomSnapshot('43.1.0', {
      platform: 'linux',
      force: true
    });
    assert.strictEqual(linuxForced.skip, false);

    const win32 = shouldSkipCustomSnapshot('43.1.0', { platform: 'win32' });
    assert.strictEqual(win32.skip, false);
    assert.strictEqual(win32.reason, 'generate');
  });

  it('note mentions CHEVRON_SKIP_MKSNAPSHOT', () => {
    assert.ok(
      stockSnapshotNote('43.1.0', 'env-skip').includes(
        'CHEVRON_SKIP_MKSNAPSHOT'
      )
    );
    assert.ok(
      stockSnapshotNote('43.1.0', 'linux-spell-check-flake').includes(
        'CHEVRON_FORCE_MKSNAPSHOT'
      )
    );
    // Unknown reason still tells the reader how to retry.
    assert.ok(stockSnapshotNote('43.1.0').includes('CHEVRON_FORCE_MKSNAPSHOT'));
  });

  it('getHostArch does not require @electron/get', () => {
    assert.strictEqual(getHostArch({}, 'x64'), 'x64');
    assert.strictEqual(getHostArch({}, 'arm64'), 'arm64');
    assert.strictEqual(
      getHostArch({ npm_config_arch: 'arm64' }, 'x64'),
      'arm64'
    );
    assert.strictEqual(getHostArch({}, 'arm'), 'armv7l');
    const impl = fs.readFileSync(
      path.join(ROOT, 'script', 'lib', 'package-application.js'),
      'utf8'
    );
    assert.ok(!impl.includes("require('@electron/get')"));
  });

  it('script uses @electron/packager (not electron-packager 15)', () => {
    const scriptPkg = JSON.parse(
      fs.readFileSync(path.join(ROOT, 'script', 'package.json'), 'utf8')
    );
    assert.ok(scriptPkg.dependencies[PACKAGER_MODULE]);
    assert.strictEqual(scriptPkg.dependencies['electron-packager'], undefined);
    const impl = fs.readFileSync(
      path.join(ROOT, 'script', 'lib', 'package-application.js'),
      'utf8'
    );
    assert.ok(impl.includes(`require('${PACKAGER_MODULE}')`));
    assert.ok(!impl.includes("require('electron-packager')"));
  });

  it('asar unpack globs keep natives, dugite, github, rg, workers', () => {
    const globs = asarUnpackGlobs();
    const joined = asarUnpackExpression();
    assert.ok(globs.includes('*.node'));
    // Forward slashes on every platform: in a glob, a backslash is an escape.
    assert.ok(!joined.includes('\\'), 'no Windows separators in glob patterns');
    assert.ok(joined.includes('@vscode/ripgrep'));
    assert.ok(
      globs.some(g => g.includes('@vscode/ripgrep-*')),
      'asar unpack covers 1.18 platform package bins'
    );
    assert.ok(joined.includes('dugite'));
    assert.ok(joined.includes('github/lib'));
    assert.ok(joined.includes('workers'));
    const impl = fs.readFileSync(
      path.join(ROOT, 'script', 'lib', 'package-application.js'),
      'utf8'
    );
    assert.ok(impl.includes('asarUnpackExpression()'));
  });

  it('excludes require("chevron") from the snapshot graph', () => {
    assert.strictEqual(
      shouldExcludeModule({
        baseDirPath: '/tmp',
        requiringModulePath: '/tmp/x.js',
        requiredModulePath: 'chevron'
      }),
      true
    );
    assert.strictEqual(
      shouldExcludeModule({
        baseDirPath: '/tmp',
        requiringModulePath: '/tmp/x.js',
        requiredModulePath: 'atom'
      }),
      true
    );
  });

  it('docs/reference/packaging.md exists', () => {
    assert.ok(
      fs.existsSync(path.join(ROOT, 'docs', 'reference', 'packaging.md'))
    );
  });

  it('drops other-arch prebuilds and keeps host + suffix tags', () => {
    const keep = isForeignPrebuildPath(
      'node_modules/tree-sitter-css/prebuilds/linux-x64/tree-sitter-css.node',
      'linux',
      'x64'
    );
    const keepGnu = isForeignPrebuildPath(
      'node_modules/tree-sitter-c/prebuilds/linux-x64-gnu/x.node',
      'linux',
      'x64'
    );
    const dropArm = isForeignPrebuildPath(
      'node_modules/tree-sitter-css/prebuilds/linux-arm64/tree-sitter-css.node',
      'linux',
      'x64'
    );
    const dropWin = isForeignPrebuildPath(
      'node_modules/tree-sitter-js/prebuilds/win32-x64/tree-sitter-javascript.node',
      'linux',
      'x64'
    );
    const nested = isForeignPrebuildPath(
      'node_modules/tree-sitter-cpp/node_modules/tree-sitter-c/prebuilds/darwin-arm64/x.node',
      'linux',
      'x64'
    );
    const notPrebuild = isForeignPrebuildPath(
      'node_modules/tree-sitter-css/build/Release/tree_sitter_css.node',
      'linux',
      'x64'
    );
    assert.strictEqual(keep, false);
    assert.strictEqual(keepGnu, false);
    assert.strictEqual(dropArm, true);
    assert.strictEqual(dropWin, true);
    assert.strictEqual(nested, true);
    assert.strictEqual(notPrebuild, false);
  });
});

describe('rpm spec template', () => {
  // A placeholder with no matching key makes lodash.template throw at render
  // and fails the whole deb/rpm packaging step. The template is data, so
  // nothing else in the repo type-checks or lints it. This caught a real
  // break: apmFileName was dropped from the data and left in the spec.
  it('every <%= placeholder %> has data passed to it', () => {
    const fs = require('fs');
    const path = require('path');
    const ROOT = path.resolve(__dirname, '..', '..');
    const spec = fs.readFileSync(
      path.join(ROOT, 'resources/linux/redhat/atom.spec.in'),
      'utf8'
    );
    const src = fs.readFileSync(
      path.join(ROOT, 'script/lib/create-rpm-package.js'),
      'utf8'
    );
    const used = new Set(
      [...spec.matchAll(/<%=\s*(\w+)\s*%>/g)].map(m => m[1])
    );
    // Keys appear as `name: value`, `name,`, or bare shorthand on the last
    // entry with no trailing comma.
    const provided = new Set(
      [...src.matchAll(/^\s*(\w+)\s*(?::|,|$)/gm)].map(m => m[1])
    );
    const missing = [...used].filter(k => !provided.has(k));
    assert.deepStrictEqual(
      missing,
      [],
      `spec placeholders with no data: ${missing}`
    );
  });

  it('stages install inputs via %{_topdir}/BUILD for rpm 4.20+ cwd isolation', () => {
    const fs = require('fs');
    const path = require('path');
    const ROOT = path.resolve(__dirname, '..', '..');
    const spec = fs.readFileSync(
      path.join(ROOT, 'resources/linux/redhat/atom.spec.in'),
      'utf8'
    );
    assert.match(
      spec,
      /%{_topdir}\/BUILD\/<%= appName %>/,
      'app tree must be copied from absolute BUILD path'
    );
    assert.match(spec, /%{_topdir}\/BUILD\/atom\.sh/);
    assert.match(spec, /%{_topdir}\/BUILD\/icons\//);
    assert.doesNotMatch(
      spec,
      /^\s*cp -r "<%= appName %>"\/\*/m,
      'relative BUILD paths break when rpmbuild cds into name-version-build'
    );
  });
});

describe('isForeignPlatformNativePath', () => {
  const { isForeignPlatformNativePath } = require(path.join(
    ROOT,
    'script',
    'lib',
    'packaging-policy'
  ));

  it('leaves fswin and winattr out of macOS and Linux builds', () => {
    for (const platform of ['darwin', 'linux']) {
      assert.equal(
        isForeignPlatformNativePath(
          '/app/node_modules/fswin/x64/fswin.node',
          platform,
          'x64'
        ),
        true
      );
      assert.equal(
        isForeignPlatformNativePath(
          '/app/node_modules/fswin/index.js',
          platform,
          'arm64'
        ),
        true
      );
      assert.equal(
        isForeignPlatformNativePath(
          '/app/node_modules/winattr/index.js',
          platform,
          'x64'
        ),
        true
      );
    }
  });

  it("keeps winattr and the host arch's fswin DLL on Windows, and drops the other archs", () => {
    assert.equal(
      isForeignPlatformNativePath(
        '/app/node_modules/winattr/index.js',
        'win32',
        'x64'
      ),
      false
    );
    assert.equal(
      isForeignPlatformNativePath(
        '/app/node_modules/fswin/index.js',
        'win32',
        'x64'
      ),
      false
    );
    assert.equal(
      isForeignPlatformNativePath(
        '/app/node_modules/fswin/x64/fswin.node',
        'win32',
        'x64'
      ),
      false
    );
    assert.equal(
      isForeignPlatformNativePath(
        '/app/node_modules/fswin/ia32/fswin.node',
        'win32',
        'x64'
      ),
      true
    );
    assert.equal(
      isForeignPlatformNativePath(
        '/app/node_modules/fswin/arm64/fswin.node',
        'win32',
        'x64'
      ),
      true
    );
    assert.equal(
      isForeignPlatformNativePath(
        'C:\\app\\node_modules\\fswin\\arm64\\fswin.node',
        'win32',
        'arm64'
      ),
      false
    );
  });

  it('does not mistake other modules or paths for them', () => {
    assert.equal(
      isForeignPlatformNativePath(
        '/app/node_modules/fswin-like/index.js',
        'darwin',
        'x64'
      ),
      false
    );
    assert.equal(
      isForeignPlatformNativePath('/app/src/fswin.js', 'darwin', 'x64'),
      false
    );
    assert.equal(
      isForeignPlatformNativePath(undefined, 'darwin', 'x64'),
      false
    );
  });
});
