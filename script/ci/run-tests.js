'use strict';

/**
 * The script/ci test files, grouped by what they need, and how CI runs them.
 *
 *   node script/ci/run-tests.js <group> [<group> ...]
 *
 * Every platform's build job runs the same groups from here. The lists used to
 * live in ci.yml, one copy per job, and the Windows job never got the
 * stylesheet checks: Windows builds lost the Less variables that user
 * stylesheets import, and CI stayed green.
 *
 * Adding a test file means adding it here; ci-runs-every-test.test.js fails
 * until it is.
 */

const { spawnSync } = require('child_process');
const path = require('path');

// Per file. A test that waits for something that never happens would otherwise
// hold the job until its own limit. node's --test-timeout is not enough: it
// fails the test but leaves the process running on any open handle.
const FILE_TIMEOUT_MS = 5 * 60 * 1000;

const GROUPS = {
  // Plain Node. No root node_modules, so these also run on docs-only changes.
  unit: [
    'package-require-audit',
    'jasmine-suite-selection',
    'jasmine-summary',
    'upstream-tag',
    'package-test-dir',
    'editor-surfaces',
    'spec-helper-real-time',
    'release-notes',
    'release',
    'version-guard',
    'legacy-transpile',
    'package-pin-policy',
    'patch-inventory',
    'baseline-1.1.0',
    'wave3-gates',
    'replace-in-files',
    'wave1-ipc-slice',
    'wave-ipc-native-theme',
    'user-config-path',
    'symbols-view-lsp',
    'smoke-probe-syntax',
    'rg-search-args',
    'rg-search-ordering',
    'pty-ipc',
    'chevron-api-alias',
    'lsp-framing',
    'lsp-position',
    'lsp-inbound-position',
    'lsp-trust',
    'lsp-command-policy',
    'lsp-host-integration',
    'lsp-providers',
    'lsp-registry',
    'lsp-workspace-edit',
    'outline',
    'lsp-supervision',
    'lsp-diagnostics-service',
    'bootstrap-contract',
    'config-contract',
    'docs-only-filter',
    'dep-graph',
    'github-release-check',
    'sca-runtime',
    'packaging-policy',
    'retarget-copied-symlinks',
    'terser-minify',
    'glob-cjs',
    'fetch-outdated-dependencies',
    'custom-element-factory',
    's4-ipc-slice',
    'rg-ipc',
    'search-engine',
    'crash-branding',
    'load-tree-sitter-language',
    'package-utility-worker',
    'clipboard-compat',
    'git-utility-host-integration',
    'natives-fingerprint',
    'fs-ipc-roots',
    'derived-constructor-super',
    'ipc-inventory',
    'debug-ssh-ipc',
    'window-ipc-policy',
    'ipc-guard',
    'lsp-packages-no-privileged-require',
    'lsp-start-server-payload',
    'ipc-spawn-payloads',
    'ipc-write-fs-payloads',
    'ipc-ui-payloads',
    'main-to-renderer-channels',
    'ozone-platform',
    'theme-variants',
    'mac-universal',
    'get-license-text',
    'module-cache-determinism',
    'update-config',
    'auto-update-manager',
    'update-notification',
    'update-metadata',
    'signing-env',
    'electron-builder-config',
    'windows-path',
    'autocomplete-follows-active-editor',
    'find-packaged-app',
    'ensure-ripgrep',
    'resolve-rg-path',
    'deferred-startup-packages',
    'snapshot-startup-packages',
    'github-pr-mutations',
    'settings-view-openable',
    'lsp-host-concurrent-start',
    'lsp-host-parentport',
    'autocomplete-inflight-hide',
    'trust-view-contrast',
    'language-stack',
    'grammar-inventory',
    'no-atom-global',
    'spec-harness-globals',
    'no-apm',
    'no-coffee',
    'no-request',
    'win32-userdata-name',
    'package-id',
    'src-typescript-first',
    'uri-scheme',
    'protocol-handler',
    'release-assets',
    'no-atom-uri',
    'shell-commands',
    'reload-watcher-shutdown'
  ],

  // Need a bootstrapped tree: they walk installed pins, or load native modules
  // and packages out of node_modules.
  installed: [
    'owned-require-chevron',
    'task-callers',
    'pin-cson',
    'chevron-dark-themes',
    'theme-migration',
    'package-requires-resolve',
    'accumulator-relay-prop',
    'theme-custom-properties',
    'theme-variables-eliminated',
    'temp-dir-hygiene',
    'ci-runs-every-test',
    'keymap-vendored',
    'bundled-packages',
    'cpm-caller-flags',
    'no-shipped-language-servers',
    'no-dev-tooling-in-installer',
    'service-hub',
    'github-8b',
    'lsp-builtin-discover',
    'language-server-scopes',
    'lsp-late-registration',
    'package-profiler',
    'editor-gaps',
    'config-precedence',
    'root-config-trust',
    'lsp-workspace-symbols',
    'inlay-hints',
    'large-file-mode',
    'pty-host-integration',
    'change-proposal',
    'tasks',
    'agent-session',
    'agent-permission-prompt',
    'task-transcript',
    'enclosing-scopes',
    'editorconfig',
    'lsp-start-event',
    'lsp-navigation-highlights',
    'grammar-selectors',
    'tree-sitter-chunk-reader',
    'tree-view-fs-shim',
    'inline-blame',
    'patch-line-numbers',
    'bundled-issue-repo',
    'commit-detail-open',
    'jasmine-node-coffee',
    'patch-inventory',
    'wave3-gates',
    'menu-uri-openers'
  ],

  // Assert on out/app, so they have to follow the build.
  packaged: [
    'compiled-styles',
    'user-stylesheet-compiles',
    'lsp-no-server-notice',
    'install-panel',
    'autocomplete-stale-marker',
    'package-main-resolution',
    'prebuild-archives',
    'find-clangd',
    'theme-variable-conversion',
    'settings-view-package-identity',
    'settings-view-methods',
    'settings-view-links',
    'nested-modules-preserved',
    'dependencies-fingerprint',
    'socket-cleanup',
    'unload-handshake',
    'custom-element-upgrade',
    'lsp-hover-markdown',
    'lsp-trust-prompt',
    'windows-commands',
    'windows-installer',
    'windows-update'
  ]
};

function filesFor(groups) {
  const names = new Set();
  for (const group of groups) {
    if (!Object.hasOwn(GROUPS, group)) {
      throw new Error(
        `unknown test group "${group}"; expected ${Object.keys(GROUPS).join(', ')}`
      );
    }
    for (const name of GROUPS[group]) names.add(name);
  }
  return [...names].map(name => path.join(__dirname, `${name}.test.js`));
}

function main(groups) {
  if (groups.length === 0) {
    console.error('usage: run-tests.js <group> [<group> ...]');
    return 2;
  }
  const { failed, total } = runFiles(filesFor(groups));
  console.log(`\nrun-tests: ${total - failed.length} of ${total} files passed`);
  for (const line of failed) console.error(`  - ${line}`);
  return failed.length === 0 ? 0 : 1;
}

// One file at a time, as the separate `node --test` lines ran them. Unlike
// those, a failing file does not hide the results of the ones after it.
//
// `node file`, not `node --test file`: that runs the file in a child of its
// own, which would outlive the process the timeout kills.
function runFiles(files, timeout = FILE_TIMEOUT_MS) {
  const failed = [];
  for (const file of files) {
    const name = path.basename(file);
    console.log(`\n=== ${name}`);
    const result = spawnSync(process.execPath, [file], {
      stdio: 'inherit',
      cwd: path.resolve(__dirname, '..', '..'),
      timeout,
      killSignal: 'SIGKILL'
    });
    if (result.error && result.error.code === 'ETIMEDOUT') {
      failed.push(`${name}: still running after ${timeout / 1000}s`);
    } else if (result.error) {
      failed.push(`${name}: ${result.error.message}`);
    } else if (result.status !== 0) {
      failed.push(`${name}: exit ${result.status === null ? result.signal : result.status}`);
    }
  }
  return { failed, total: files.length };
}

module.exports = { GROUPS, filesFor, runFiles };

if (require.main === module) process.exit(main(process.argv.slice(2)));
