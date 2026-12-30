'use strict';

/**
 * Every test file under script/ci is actually run by CI.
 *
 * run-tests.js names each test file in a group rather than globbing, and the
 * workflow runs the groups. That is deliberate -- some suites need a real
 * node_modules, and some need the packaged app, so they run in different jobs
 * at different points. The cost is that adding a test file does not add it to CI, and
 * nothing says so: the suite passes locally, the PR goes green, and the
 * invariant it guards is unenforced.
 *
 * That is not hypothetical. theme-custom-properties.test.js and
 * theme-variables-eliminated.test.js -- the two suites holding the line on the
 * theming migration -- were written, merged, and never once executed by CI.
 * They were found only because a third file was about to join them.
 *
 * A green check is only evidence about what it actually ran.
 *
 * Run: node --test script/ci/ci-runs-every-test.test.js
 */

const { describe, it } = require('node:test');
const assert = require('assert');
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..', '..');
const WORKFLOW = fs
  .readFileSync(path.join(ROOT, '.github', 'workflows', 'ci.yml'), 'utf8')
  .replace(/\r\n/g, '\n');
const { GROUPS } = require('./run-tests');

// One job's lines in ci.yml.
function jobBody(job) {
  const start = WORKFLOW.indexOf(`\n  ${job}:\n`);
  assert.ok(start >= 0, `ci.yml has no ${job} job`);
  const rest = WORKFLOW.slice(start + 1);
  const next = rest.slice(1).search(/\n  [a-z][a-z-]*:\n/);
  return next < 0 ? rest : rest.slice(0, next + 1);
}

// The run-tests.js groups that one job in ci.yml runs.
function groupsRunBy(job) {
  return [
    ...jobBody(job).matchAll(/run-tests\.js((?: +[a-z]+)+)/g)
  ].flatMap(m => m[1].trim().split(/ +/));
}

describe('CI runs every test file', () => {
  it('names each script/ci/*.test.js in a run-tests.js group', () => {
    const referenced = new Set(
      Object.values(GROUPS)
        .flat()
        .map(name => `${name}.test.js`)
    );
    const onDisk = fs
      .readdirSync(__dirname)
      .filter(name => name.endsWith('.test.js'))
      .sort();

    const unreferenced = onDisk.filter(name => !referenced.has(name));
    assert.deepEqual(
      unreferenced,
      [],
      'these exist but CI never runs them, so whatever they guard is ' +
        'unenforced:\n  ' + unreferenced.join('\n  ')
    );
  });

  it('runs every group on Linux and on Windows', () => {
    const all = Object.keys(GROUPS).sort();
    const linux = [
      ...groupsRunBy('unit-and-cpm'),
      ...groupsRunBy('build-and-smoke-linux')
    ];
    assert.deepEqual(linux.sort(), all);
    assert.deepEqual(groupsRunBy('build-and-smoke-windows').sort(), all);
  });

  // windows-installer.test.js skips itself without the variable, because it
  // installs Chevron for real. A skip is green, so check that CI sets it.
  it('builds the Windows installer and turns its test on', () => {
    const job = jobBody('build-and-smoke-windows');
    assert.match(job, /script\/build [^\n]*--create-windows-installer/);
    assert.match(
      job,
      /run-tests\.js packaged\n +env:\n(?: +#[^\n]*\n)* +CHEVRON_TEST_INSTALLER: '1'\n/
    );
  });

  it('does not name a test file that no longer exists', () => {
    const referenced = [...new Set(Object.values(GROUPS).flat())]
      .map(name => `${name}.test.js`)
      .sort();
    const missing = referenced.filter(
      name => !fs.existsSync(path.join(__dirname, name))
    );
    assert.deepEqual(
      missing,
      [],
      'run-tests.js lists these and they are gone; the job fails on a ' +
        'missing file rather than on anything real:\n  ' + missing.join('\n  ')
    );
  });
});
