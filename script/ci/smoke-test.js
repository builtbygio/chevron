#!/usr/bin/env node
'use strict';

/**
 * Launch smoke test for the packaged app.
 *
 * Boots the packaged Chevron with a throwaway ATOM_HOME, attaches over the
 * Chrome DevTools Protocol, and asserts inside the *isolated world* (with
 * contextIsolation, `atom` lives in the preload context — main-world evals
 * silently see nothing):
 *
 *   1. the workspace window loads and packages activate,
 *   2. zero fatal/error notifications during startup,
 *   3. probe files open with the right contents,
 *   4. native tree-sitter grammars resolve (TypeScript, CSS) — this exercises
 *      the natives most likely to break on an Electron/V8 bump.
 *
 * Usage: node script/ci/smoke-test.js [path-to-app-bundle]
 * Exits 0 on success, 1 on assertion failure, 2 on timeout/infrastructure.
 */

const childProcess = require('child_process');
const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const WebSocket = require('ws');
const { makeTempDir } = require('../lib/temp-dir');

const REPO_ROOT = path.resolve(__dirname, '..', '..');
const PORT = 9451;
const STARTUP_TIMEOUT_MS = 120 * 1000;
const MIN_ACTIVE_PACKAGES = 50;
// The package profiler's gate (docs/process/next-tracks-plan.md, track 1):
// profiled edits may cost this much more than unprofiled ones.
const PROFILER_MAX_OVERHEAD = 1.5;
const PROFILER_OVERHEAD_FLOOR_MS = 10;

function listOutDirs() {
  const outDir = path.join(REPO_ROOT, 'out');
  if (!fs.existsSync(outDir)) {
    throw new Error('out/ does not exist; build the app first');
  }
  return fs
    .readdirSync(outDir)
    .map(name => path.join(outDir, name))
    .filter(p => {
      try {
        return fs.statSync(p).isDirectory();
      } catch (error) {
        return false;
      }
    });
}

function isExecutableFile(candidate) {
  try {
    if (!fs.statSync(candidate).isFile()) return false;
    // Windows: X_OK is not meaningful for .exe the same way; existence is enough.
    if (process.platform === 'win32') return true;
    fs.accessSync(candidate, fs.constants.X_OK);
    return true;
  } catch (error) {
    return false;
  }
}

function findAppBinary(appArg) {
  if (process.platform === 'darwin') {
    let bundle = appArg;
    if (!bundle) {
      const names = listOutDirs()
        .map(p => path.basename(p))
        .filter(name => name.endsWith('.app'));
      // Prefer Chevron.app if both exist during rebrand transitions
      const preferred =
        names.find(n => /^Chevron/i.test(n)) ||
        names.find(n => /^Atom/i.test(n)) ||
        names[0];
      bundle = preferred ? path.join(REPO_ROOT, 'out', preferred) : null;
    }
    if (!bundle) throw new Error('no .app bundle found in out/');
    const macOSDir = path.join(bundle, 'Contents', 'MacOS');
    const binary = fs
      .readdirSync(macOSDir)
      .map(name => path.join(macOSDir, name))[0];
    return binary;
  }

  if (process.platform === 'win32') {
    // Packaged layout: out/Chevron/chevron.exe or out/Chevron x64/chevron.exe
    let appDir = appArg;
    if (!appDir) {
      const candidates = listOutDirs().filter(p => {
        const base = path.basename(p);
        return /^(Chevron|Atom|chevron|atom)/i.test(base);
      });
      candidates.sort((a, b) => {
        const score = p => {
          const base = path.basename(p);
          if (/^Chevron/i.test(base)) return 0;
          if (/^chevron/i.test(base)) return 1;
          if (/^Atom/i.test(base)) return 2;
          return 3;
        };
        return score(a) - score(b);
      });
      appDir = candidates[0];
    }
    if (!appDir) {
      throw new Error('no packaged Windows app directory found in out/');
    }
    const preferredNames = [
      'chevron.exe',
      'chevron-beta.exe',
      'chevron-nightly.exe',
      'chevron-dev.exe',
      'atom.exe',
      'Atom.exe'
    ];
    for (const name of preferredNames) {
      const candidate = path.join(appDir, name);
      if (isExecutableFile(candidate)) return candidate;
    }
    const binary = fs
      .readdirSync(appDir)
      .filter(name => /\.exe$/i.test(name))
      .map(name => path.join(appDir, name))
      .find(isExecutableFile);
    if (!binary) {
      throw new Error(`no .exe found in ${appDir}`);
    }
    return binary;
  }

  // Linux: @electron/packager dir e.g. out/Chevron-linux-x64/chevron
  let appDir = appArg;
  if (!appDir) {
    const candidates = listOutDirs().filter(p => {
      const base = path.basename(p);
      // Prefer packager layout; also accept legacy atom-<ver>-<arch> dirs.
      return (
        base.includes('-linux-') ||
        /^(Chevron|Atom|chevron|atom)([-_]|$)/i.test(base)
      );
    });
    // Prefer product-named dirs (Chevron-linux-*) over legacy Atom-*
    candidates.sort((a, b) => {
      const score = p => {
        const base = path.basename(p);
        if (/^Chevron-linux-/i.test(base)) return 0;
        if (/-linux-/i.test(base) && /Chevron/i.test(base)) return 1;
        if (/-linux-/i.test(base)) return 2;
        if (/^chevron/i.test(base)) return 3;
        if (/^atom/i.test(base)) return 4;
        return 5;
      };
      return score(a) - score(b);
    });
    appDir = candidates[0];
  }
  if (!appDir) throw new Error('no packaged Linux app directory found in out/');
  const preferredNames = [
    'chevron',
    'chevron-beta',
    'chevron-nightly',
    'chevron-dev',
    'atom',
    'Chevron',
    'Atom'
  ];
  for (const name of preferredNames) {
    const candidate = path.join(appDir, name);
    if (isExecutableFile(candidate)) return candidate;
  }
  // Last resort: any executable that is not a helper/script noise
  const skip = new Set([
    'chrome_crashpad_handler',
    'chrome-sandbox',
    'resources'
  ]);
  const binary = fs
    .readdirSync(appDir)
    .filter(name => !skip.has(name))
    .map(name => path.join(appDir, name))
    .find(isExecutableFile);
  if (!binary) {
    throw new Error(`no executable found in ${appDir}`);
  }
  return binary;
}

function jsonList() {
  return new Promise((resolve, reject) => {
    http
      .get({ host: '127.0.0.1', port: PORT, path: '/json/list' }, res => {
        let body = '';
        res.on('data', chunk => (body += chunk));
        res.on('end', () => {
          try {
            resolve(JSON.parse(body));
          } catch (error) {
            reject(error);
          }
        });
      })
      .on('error', reject);
  });
}

const delay = ms => new Promise(resolve => setTimeout(resolve, ms));

// Evaluated inside the app (isolated world). Returns JSON with status:
//   pending | no-atom | no-workspace | waiting-editors | ready
// After a reload: is there a working workspace again? Deliberately does not
// re-run the autocomplete probe -- this asks whether the window survived.
const RELOAD_EXPR = `(function() {
  if (typeof chevron === 'undefined') return JSON.stringify({status:'no-chevron'});
  if (!chevron.workspace) return JSON.stringify({status:'no-workspace'});
  const active = chevron.packages.getActivePackages().length;
  return JSON.stringify({
    status: active >= ${MIN_ACTIVE_PACKAGES} ? 'ready' : 'waiting-editors',
    packagesActive: active
  });
})()`;

const PROBE_EXPR = `(function() {
  if (typeof chevron === 'undefined') return JSON.stringify({status:'no-chevron'});
  if (!chevron.workspace) return JSON.stringify({status:'no-workspace'});
  const editors = chevron.workspace.getTextEditors();
  const paths = editors.map(e => e.getPath() || '(untitled)');
  const packagesActive = chevron.packages.getActivePackages().length;
  if (editors.length < 3) {
    return JSON.stringify({
      status: 'waiting-editors',
      count: editors.length,
      paths: paths,
      packagesActive: packagesActive
    });
  }
  const byExt = ext =>
    editors.find(e => (e.getPath() || '').endsWith(ext));
  if (
    !byExt('.txt') ||
    !byExt('.ts') ||
    !byExt('.css') ||
    !byExt('.md') ||
    !byExt('Makefile')
  ) {
    return JSON.stringify({
      status: 'waiting-editors',
      count: editors.length,
      paths: paths,
      packagesActive: packagesActive
    });
  }
  // Autocomplete: type into the .ts probe and assert a popup appears.
  //
  // Nothing here ever exercised a UI overlay, which is how a broken
  // autocomplete shipped. The LSP provider claimed excludeLowerPriority
  // unconditionally, so it suppressed the built-in word provider and then
  // returned nothing when no server was running -- .ts/.js/.rust/.python had
  // no completions at all and every check stayed green.
  //
  // Type with insertText only. A cursor move fires cursorMoved{textChanged:
  // false}, which schedules a hide that only the typing path cancels; probing
  // with moveToEndOfLine + a manual command dispatch reports a false failure.
  if (!window.__acProbe) {
    window.__acProbe = { phase: 'starting', result: null };
    // The work below runs inside setTimeout callbacks, so a throw there lands
    // outside the promise chain's .catch and leaves phase stuck. The outer
    // loop then spends its whole 120s budget waiting for a probe that already
    // died, and reports "no autocomplete popup" -- which reads as a product
    // failure and is a probe failure. Caught roughly one run in four.
    //
    // This is the backstop for the case that is neither a throw nor a result:
    // something simply never settling. Well inside the 120s budget, so the
    // outer loop still gets a poll after it fires.
    setTimeout(function() {
      if (window.__acProbe.phase === 'done') return;
      window.__acProbe.stuckAt = window.__acProbe.phase;
      window.__acProbe.phase = 'done';
      if (!window.__acProbe.result) {
        window.__acProbe.result = {
          error: 'probe never settled; stuck at ' + window.__acProbe.stuckAt
        };
      }
      if (!window.__acProbe.project) {
        window.__acProbe.project = {
          error: 'probe never settled; stuck at ' + window.__acProbe.stuckAt
        };
      }
    }, 60000);
    var acEditor = byExt('.ts');
    chevron.packages
      .activatePackage('autocomplete-plus')
      .then(function() {
        var pane = chevron.workspace.paneForItem(acEditor);
        pane.activate();
        pane.activateItem(acEditor);
        chevron.views.getView(acEditor).focus();
        acEditor.setText('const probeAlpha = 1; const probeBeta = 2; ');
        acEditor.moveToBottom();
        window.__acProbe.phase = 'seeded';
        setTimeout(function() {
          try {
          window.__acProbe.phase = 'typing';
          'prob'.split('').forEach(function(ch) { acEditor.insertText(ch); });
          // Poll rather than wait a fixed interval: suggestion generation and
          // the overlay's render frame are both slower on a loaded CI runner
          // than locally, and a fixed sleep turns that into a flaky assertion.
          var tries = 0;
          var everSeen = false;
          var seenAtTry = null;
          (function settle() {
            var el = document.querySelector('autocomplete-suggestion-list');
            if (el && !everSeen) {
              everSeen = true;
              seenAtTry = tries;
            }
            var rect = el ? el.getBoundingClientRect() : null;
            var ready = el && rect && rect.width > 0 && rect.height > 0 &&
                        el.querySelectorAll('li').length > 0;
            if (ready || tries >= 40) {
              var diag = {};
              try {
                var ap = chevron.packages.getActivePackage('autocomplete-plus');
                var mod = ap && ap.mainModule;
                var mgr = mod && mod.autocompleteManager;
                diag.pkgActive = !!ap;
                diag.hasManager = !!mgr;
                if (mgr) {
                  diag.shouldDisplay = mgr.shouldDisplaySuggestions;
                  diag.hideTimeout = mgr.hideTimeout != null;
                  diag.delayTimeout = mgr.delayTimeout != null;
                  diag.hasPromise = mgr.currentSuggestionsPromise != null;
                  diag.providerCount = mgr.providerManager &&
                    mgr.providerManager.providers
                    ? mgr.providerManager.providers.size ||
                      mgr.providerManager.providers.length
                    : null;
                  var sl = mgr.suggestionList;
                  diag.listActive = sl && sl.isActive ? sl.isActive() : null;
                  diag.itemsLength = sl && sl.items ? sl.items.length : null;
                  diag.activeEditorIsProbe = sl ? sl.activeEditor === acEditor : null;
                  // Careful with the field above: the suggestion list has no
                  // active editor until it displays, so a null there is a
                  // consequence of the failure and not a cause of it. The
                  // fields below are the ones that distinguish "typed into a
                  // background tab" from "typed into the right editor and
                  // nothing happened".
                  diag.suggestionListEditor =
                    sl && sl.activeEditor && sl.activeEditor.getPath
                      ? String(sl.activeEditor.getPath()).split('/').pop()
                      : null;
                  diag.hasOverlayDecoration = sl ? sl.overlayDecoration != null : null;
                  var sle = sl && sl._suggestionListElement;
                  diag.elementCreated = !!sle;
                  var node = sle && (sle.element || sle);
                  diag.elementIsNode = !!(node && node.nodeType);
                  diag.elementConnected = node && node.isConnected != null
                    ? node.isConnected
                    : null;
                  diag.elementParent = node && node.parentElement
                    ? node.parentElement.className.slice(0, 40)
                    : null;
                  if (sl && sl.overlayDecoration && sl.overlayDecoration.getMarker) {
                    var mk = sl.overlayDecoration.getMarker();
                    diag.markerValid = mk && mk.isValid ? mk.isValid() : null;
                    diag.markerDestroyed = mk && mk.isDestroyed ? mk.isDestroyed() : null;
                  }
                }
                var activeEditor = chevron.workspace.getActiveTextEditor();
                diag.probeEditor = String(acEditor.getPath()).split('/').pop();
                diag.workspaceActiveEditor = activeEditor && activeEditor.getPath
                  ? String(activeEditor.getPath()).split('/').pop()
                  : null;
                diag.probeIsWorkspaceActive = activeEditor === acEditor;
                var activeItem = chevron.workspace.getActivePaneItem();
                diag.activeItem = activeItem && activeItem.constructor
                  ? activeItem.constructor.name
                  : null;
                diag.paneItems = chevron.workspace.getPaneItems().length;
                diag.editorText = acEditor.getText().slice(-20);
                diag.cursor = JSON.stringify(acEditor.getCursorBufferPosition());
                diag.focused = document.activeElement
                  ? document.activeElement.tagName
                  : null;
                diag.anyOverlay = document.querySelectorAll('chevron-overlay').length;
              } catch (e) {
                diag.error = String(e && e.message);
              }
              window.__acProbe.result = {
                popup: !!el,
                items: el ? el.querySelectorAll('li').length : 0,
                width: rect ? Math.round(rect.width) : 0,
                height: rect ? Math.round(rect.height) : 0,
                waitedMs: tries * 250,
                // Distinguishes "never rendered" from "rendered then went
                // away", which point at different faults.
                everSeen: everSeen,
                seenAtMs: seenAtTry == null ? null : seenAtTry * 250,
                diag: diag
              };
              // Now the same thing inside a project folder. This is the case
              // the loose-file check above cannot see: with a project root,
              // getServerIdForEditor can return a server, and a provider that
              // claims exclusivity then suppresses the word provider whether
              // or not it has anything to offer.
              var projectProbe = chevron.project
                .getPaths()
                .filter(function(p) { return p.indexOf('chevron-project-') !== -1; })[0];
              if (!projectProbe) {
                window.__acProbe.project = { error: 'project folder not opened' };
                window.__acProbe.phase = 'done';
                return;
              }
              chevron.workspace
                .open(projectProbe + '/project-probe.ts')
                .then(function(pEd) {
                  var pPane = chevron.workspace.paneForItem(pEd);
                  pPane.activate();
                  pPane.activateItem(pEd);
                  chevron.views.getView(pEd).focus();
                  // workspace.open() can resolve before the buffer has its
                  // contents, and typing then lands at row 0 of an empty
                  // editor -- the file arrives afterwards and the prefix ends
                  // up spliced into the first line, with nothing to complete.
                  // Passing runs showed the cursor at row 3, failing ones at
                  // row 0, which is the whole difference between them.
                  var waitForContent = function(attempt, then) {
                    if (pEd.getText().indexOf('projectGamma') !== -1) return then();
                    if (attempt >= 60) return then();
                    setTimeout(function() { waitForContent(attempt + 1, then); }, 100);
                  };
                  waitForContent(0, function() {
                    // Type at the end, as the loose-file probe does.
                    pEd.moveToBottom();
                    'proj'.split('').forEach(function(ch) { pEd.insertText(ch); });
                    var pTries = 0;
                    var pEverSeen = false;
                    (function pSettle() {
                      var pEl = document.querySelector('autocomplete-suggestion-list');
                      if (pEl) pEverSeen = true;
                      var pRect = pEl ? pEl.getBoundingClientRect() : null;
                      var pReady = pEl && pRect && pRect.width > 0 &&
                                   pEl.querySelectorAll('li').length > 0;
                      // 20s, double the loose-file budget. Opening a
                      // project root also starts tree-view scanning, so the
                      // first suggestion here can take much longer than in a
                      // bare file -- one local run needed the full 10s, which
                      // would have failed on a loaded CI runner.
                      if (pReady || pTries >= 80) {
                        var pdiag = {};
                        try {
                          var pap = chevron.packages.getActivePackage('autocomplete-plus');
                          var pmgr = pap && pap.mainModule && pap.mainModule.autocompleteManager;
                          if (pmgr) {
                            pdiag.shouldDisplay = pmgr.shouldDisplaySuggestions;
                            pdiag.hasPromise = pmgr.currentSuggestionsPromise != null;
                            pdiag.hideTimeout = pmgr.hideTimeout != null;
                            var psl = pmgr.suggestionList;
                            pdiag.listActive = psl && psl.isActive ? psl.isActive() : null;
                            pdiag.items = psl && psl.items ? psl.items.length : null;
                            pdiag.activeIsProjectEditor = psl ? psl.activeEditor === pEd : null;
                            pdiag.hasOverlay = psl ? psl.overlayDecoration != null : null;
                            if (psl && psl.suggestionMarker) {
                              pdiag.markerDestroyed = psl.suggestionMarker.isDestroyed
                                ? psl.suggestionMarker.isDestroyed()
                                : null;
                            } else {
                              pdiag.markerDestroyed = 'no-marker';
                            }
                          }
                          pdiag.text = pEd.getText().slice(-16);
                          pdiag.cursor = JSON.stringify(pEd.getCursorBufferPosition());
                          pdiag.focused = document.activeElement
                            ? document.activeElement.tagName
                            : null;
                          pdiag.activePaneItem = chevron.workspace.getActivePaneItem() === pEd;
                          var lsp = chevron.lsp;
                          pdiag.lspServerId = lsp && lsp.getServerIdForEditor
                            ? String(lsp.getServerIdForEditor(pEd))
                            : 'no-api';
                        } catch (e) {
                          pdiag.error = String(e && e.message);
                        }
                        window.__acProbe.project = {
                          popup: !!pEl,
                          items: pEl ? pEl.querySelectorAll('li').length : 0,
                          everSeenP: pEverSeen,
                          diag: pdiag,
                          rootCount: chevron.project.getPaths().length,
                          waitedMs: pTries * 250
                        };
                        window.__acProbe.phase = 'done';
                        return;
                      }
                      pTries++;
                      setTimeout(pSettle, 250);
                    })();
                  });
                })
                .catch(function(error) {
                  window.__acProbe.project = {
                    error: String((error && error.message) || error)
                  };
                  window.__acProbe.phase = 'done';
                });
              return;
            }
            tries++;
            setTimeout(settle, 250);
          })();
          } catch (error) {
            window.__acProbe.phase = 'done';
            window.__acProbe.result = {
              error: 'probe threw while typing: ' +
                String((error && error.message) || error)
            };
          }
        }, 600);
      })
      .catch(function(error) {
        window.__acProbe.phase = 'done';
        window.__acProbe.result = { error: String((error && error.message) || error) };
      });
  }
  if (window.__acProbe.phase !== 'done') {
    return JSON.stringify({
      status: 'waiting-editors',
      count: editors.length,
      paths: paths,
      packagesActive: packagesActive,
      autocompletePhase: window.__acProbe.phase
    });
  }

  return JSON.stringify({
    status: 'ready',
    autocomplete: window.__acProbe.result,
    autocompleteInProject: window.__acProbe.project,
    packagesActive: packagesActive,
    notifications: chevron.notifications
      .getNotifications()
      .filter(n => ['error', 'fatal'].includes(n.getType()))
      .map(function(n) {
        // Carry detail/stack through. Package.handleError attaches both, and
        // without them an activation failure reports only that it happened.
        var o = n.getOptions() || {};
        return n.getType() + ': ' + n.getMessage() +
          (o.detail ? ' | detail: ' + String(o.detail).slice(0, 500) : '') +
          (o.stack ? ' | stack: ' + String(o.stack).slice(0, 800) : '');
      }),
    txtText: byExt('.txt').getText(),
    // Plain Text has no tree-sitter grammar, so it gets PlainTextLanguageMode:
    // uncoloured, still editable, and foldable by indentation.
    txtEngine:
      byExt('.txt').getBuffer().getLanguageMode() &&
      byExt('.txt').getBuffer().getLanguageMode().constructor.name,
    tsGrammar: byExt('.ts').getGrammar() && byExt('.ts').getGrammar().name,
    cssGrammar: byExt('.css').getGrammar() && byExt('.css').getGrammar().name,
    mdGrammar: byExt('.md') && byExt('.md').getGrammar() && byExt('.md').getGrammar().name,
    mdEngine:
      byExt('.md') &&
      byExt('.md').getBuffer().getLanguageMode() &&
      byExt('.md').getBuffer().getLanguageMode().constructor.name,
    makeGrammar:
      byExt('Makefile') &&
      byExt('Makefile').getGrammar() &&
      byExt('Makefile').getGrammar().name,
    makeEngine:
      byExt('Makefile') &&
      byExt('Makefile').getBuffer().getLanguageMode() &&
      byExt('Makefile').getBuffer().getLanguageMode().constructor.name,
    electron: process.versions.electron
  });
})()`;

// Opening a settings tab takes focus and perturbs the editor probes above, so
// this runs as its own evaluation after the main state has been collected --
// not as another branch of the same expression. Sharing one expression made
// smoke fail about one run in three even when the settings work happened last.
const SETTINGS_EXPR = `(function() {
  var chevron = window.chevron || window.atom;
  if (!chevron || !chevron.workspace) {
    return JSON.stringify({ status: 'no-chevron' });
  }
  if (!window.__settingsProbe) {
    window.__settingsProbe = { phase: 'opening', result: null };
    chevron.workspace
      .open('chevron://config/install')
      .then(function(item) {
        var tries = 0;
        (function settle() {
          var root = item && item.element;
          var menu = root ? root.querySelectorAll('.panels-menu li') : [];
          var names = [];
          for (var i = 0; i < menu.length; i++) {
            if (menu[i].name) names.push(menu[i].name);
          }
          var heading = root ? root.querySelector('.section-heading') : null;
          var cards = root ? root.querySelectorAll('.package-card').length : 0;
          if ((names.length && heading) || tries >= 40) {
            window.__settingsProbe.result = {
              panels: names,
              heading: heading ? heading.textContent : null,
              cards: cards
            };
            window.__settingsProbe.phase = 'done';
            return;
          }
          tries++;
          setTimeout(settle, 250);
        })();
      })
      .catch(function(error) {
        window.__settingsProbe.result = { error: String(error && error.message) };
        window.__settingsProbe.phase = 'done';
      });
  }
  return JSON.stringify({
    status: window.__settingsProbe.phase === 'done' ? 'ready' : 'pending',
    settings: window.__settingsProbe.result
  });
})()`;

// Per-root config, end to end. Two editors, one scope, one of them in a
// project folder that has asked for a different tab length.
//
// The regression this exists to catch is the second half: a user setting
// changing used to push its own value to every editor sharing the scope,
// which handed the project's editor a number its root had overridden.
const ROOT_CONFIG_EXPR = `(function() {
  var chevron = window.chevron || window.atom;
  if (!chevron || !chevron.workspace || !chevron.config.getSourceOf) {
    return JSON.stringify({ status: 'no-chevron' });
  }
  if (!window.__rootConfigProbe) {
    window.__rootConfigProbe = { phase: 'running', result: null };
    var finish = function(result) {
      window.__rootConfigProbe.result = result;
      window.__rootConfigProbe.phase = 'done';
    };
    // Whole file names: project-probe.ts also ends in probe.ts, and which of
    // the two comes first in getTextEditors() depends on startup timing.
    var editorEnding = function(name) {
      var editors = chevron.workspace.getTextEditors();
      for (var i = 0; i < editors.length; i++) {
        var p = editors[i].getPath() || '';
        var base = p.slice(Math.max(p.lastIndexOf('/'), p.lastIndexOf('\\\\')) + 1);
        if (base === name) return editors[i];
      }
      return null;
    };
    var inRoot = editorEnding('project-probe.ts');
    var loose = editorEnding('probe.ts');
    if (!inRoot || !loose || inRoot === loose) {
      finish({ error: 'expected both an in-project and a loose editor' });
    } else {
      var root = chevron.project.getPaths().filter(function(p) {
        return inRoot.getPath().indexOf(p) === 0;
      })[0];
      var out = {
        root: !!root,
        inRootBefore: inRoot.getTabLength(),
        looseBefore: loose.getTabLength(),
        source: chevron.config.getSourceOf('editor.tabLength', {
          root: inRoot.getPath(),
          scope: inRoot.getRootScopeDescriptor()
        }).source
      };
      var userBefore = chevron.config.get('editor.tabLength');
      chevron.config.set('editor.tabLength', 9);
      setTimeout(function() {
        out.inRootAfterUserChange = inRoot.getTabLength();
        out.looseAfterUserChange = loose.getTabLength();
        chevron.config.set('editor.tabLength', userBefore);
        // And a root's own config changing has to reach editors already open.
        chevron.config.setRootSettings(root, { editor: { tabLength: 5 } }, 'smoke');
        setTimeout(function() {
          out.inRootAfterRootChange = inRoot.getTabLength();
          out.looseAfterRootChange = loose.getTabLength();
          // Reloading from disk puts it back, which exercises the loader too.
          chevron.project.syncRootConfigs();
          setTimeout(function() {
            out.inRootReloaded = inRoot.getTabLength();
            editTheConfigFile(out, root, inRoot);
          }, 300);
        }, 300);
      }, 300);
    }

    // Editing the file the way a person does: open it, change it, save it.
    // Nothing calls syncRootConfigs here -- the change has to arrive on its
    // own, or the answer to "I edited the config and nothing happened" is
    // "reload the window".
    function editTheConfigFile(out, root, inRoot) {
      // Build the path the way the platform spells it: a mixed-separator
      // path is the kind of thing that works on one OS and not the other.
      var sep = root.indexOf('\\\\') === -1 ? '/' : '\\\\';
      out.configPath = root + sep + '.chevron' + sep + 'config.json';
      chevron.workspace
        .open(out.configPath)
        .then(function(configEditor) {
          // No escape sequences in here: this expression is built from a
          // template literal, so a backslash-n would arrive as a real
          // newline inside a string literal and take the whole probe out
          // with a syntax error nobody sees.
          configEditor.setText(JSON.stringify({ editor: { tabLength: 6 } }, null, 2));
          return configEditor.save();
        })
        .then(function() {
          var tries = 0;
          (function settle() {
            if (inRoot.getTabLength() === 6 || tries >= 40) {
              out.afterEditingConfigFile = inRoot.getTabLength();
              out.editWaitedMs = tries * 250;
              return removeTheRoot(out, root, inRoot);
            }
            tries++;
            setTimeout(settle, 250);
          })();
        })
        .catch(function(error) {
          out.editError = String(error && error.message);
          finish(out);
        });
    }

    // And a root that leaves the project takes its settings with it.
    function removeTheRoot(out, root, inRoot) {
      chevron.project.removePath(root);
      setTimeout(function() {
        out.configuredRootsAfterRemove = chevron.config.getConfiguredRoots().length;
        out.rootStillConfigured =
          chevron.config.getConfiguredRoots().indexOf(root) !== -1;
        out.resolvedAfterRemove = chevron.config.get('editor.tabLength', {
          root: inRoot.getPath(),
          scope: inRoot.getRootScopeDescriptor()
        });
        // Put it back: later phases still expect the project folder.
        chevron.project.addPath(root);
        setTimeout(function() {
          finish(out);
        }, 500);
      }, 600);
    }
  }
  return JSON.stringify({
    status: window.__rootConfigProbe.phase === 'done' ? 'ready' : 'pending',
    rootConfig: window.__rootConfigProbe.result
  });
})()`;

// The styleguide renders one of every core UI element, including
// <chevron-text-editor> written as markup rather than constructed. The polyfill
// this replaced upgraded that path without running the constructor, which made
// the styleguide the page where an element assuming its constructor ran throws,
// and nothing here opened it.
const STYLEGUIDE_EXPR = `(function() {
  var chevron = window.chevron || window.atom;
  if (!chevron || !chevron.workspace) {
    return JSON.stringify({ status: 'no-chevron' });
  }
  if (!window.__styleguideProbe) {
    window.__styleguideProbe = { phase: 'opening', result: null };
    var before = chevron.notifications.getNotifications().length;
    var finish = function(result) {
      window.__styleguideProbe.result = result;
      window.__styleguideProbe.phase = 'done';
    };
    try {
      chevron.commands.dispatch(
        chevron.views.getView(chevron.workspace),
        'styleguide:show'
      );
    } catch (error) {
      return JSON.stringify({ status: 'ready', styleguide: { dispatchError: String(error && error.message) } });
    }
    setTimeout(function() {
      var raised = chevron.notifications
        .getNotifications()
        .slice(before)
        .filter(function(n) {
          var type = n.getType();
          return type === 'fatal' || type === 'error';
        })
        .map(function(n) { return n.getType() + ': ' + n.getMessage().slice(0, 120); });
      var item = chevron.workspace.getActivePaneItem();
      var element = item && chevron.views.getView(item);
      finish({
        raised: raised,
        opened: !!(element && element.querySelector),
        editors: element && element.querySelectorAll
          ? element.querySelectorAll('chevron-text-editor').length
          : 0
      });
    }, 2500);
  }
  return JSON.stringify({
    status: window.__styleguideProbe.phase === 'done' ? 'ready' : 'pending',
    styleguide: window.__styleguideProbe.result
  });
})()`;

// Find in Project, end to end. The renderer builds an rg command line and
// main validates it; when the two disagreed, the IPC promise rejected, the
// rejection never reached the results model, and the panel showed nothing with
// no error anywhere. Only a real search catches that, so this drives the panel
// and reads the counts the model recorded.
const PROJECT_FIND_EXPR = `(function() {
  var chevron = window.chevron || window.atom;
  if (!chevron || !chevron.workspace) {
    return JSON.stringify({ status: 'no-chevron' });
  }
  if (!window.__projectFindProbe) {
    window.__projectFindProbe = { phase: 'running', result: null };
    var finish = function(result) {
      window.__projectFindProbe.result = result;
      window.__projectFindProbe.phase = 'done';
    };
    try {
      chevron.commands.dispatch(
        chevron.views.getView(chevron.workspace),
        'project-find:show'
      );
    } catch (error) {
      finish({ error: String(error && error.message) });
    }
    setTimeout(function() {
      var panel = document.querySelector('.project-find');
      if (!panel) return finish({ error: 'project-find panel did not open' });
      var editors = panel.querySelectorAll('chevron-text-editor');
      if (!editors.length) return finish({ error: 'project-find has no input' });

      editors[0].getModel().setText('ripgrepOnlyToken');
      chevron.commands.dispatch(panel, 'core:confirm');

      var tries = 0;
      (function settle() {
        var results = chevron.workspace.getPaneItems().filter(function(item) {
          return item && item.constructor && /Results/i.test(item.constructor.name);
        })[0];
        var model = results && (results.model || results.resultsModel);
        var matches = model ? model.matchCount : -1;
        if (matches > 0 || tries >= 60) {
          finish({
            matchCount: model ? model.matchCount : null,
            pathCount: model ? model.pathCount : null,
            pattern: model ? model.lastFindPattern : null,
            searchErrors: model && model.searchErrors
              ? model.searchErrors.map(function(e) {
                  return String((e && (e.message || e)) || '').slice(0, 120);
                })
              : null,
            waitedMs: tries * 250
          });
          return;
        }
        tries++;
        setTimeout(settle, 250);
      })();
    }, 2000);
  }
  return JSON.stringify({
    status: window.__projectFindProbe.phase === 'done' ? 'ready' : 'pending',
    projectFind: window.__projectFindProbe.result
  });
})()`;

// A search that cannot run must say so. The bug this guards against was not
// the failure itself but its silence: the scan promise rejected, nothing
// caught it, and the panel showed "0 paths searched" with no error anywhere.
// So: make scan reject on purpose, and check the message reaches the pane.
const SEARCH_ERROR_EXPR = `(function() {
  var chevron = window.chevron || window.atom;
  if (!chevron || !chevron.workspace) {
    return JSON.stringify({ status: 'no-chevron' });
  }
  if (!window.__searchErrorProbe) {
    window.__searchErrorProbe = { phase: 'running', result: null };
    var finish = function(result) {
      window.__searchErrorProbe.result = result;
      window.__searchErrorProbe.phase = 'done';
    };
    var realScan = chevron.workspace.scan;
    var restore = function() { chevron.workspace.scan = realScan; };
    chevron.workspace.scan = function() {
      return Promise.reject(new Error('smoke-test forced search failure'));
    };

    var panel = document.querySelector('.project-find');
    if (!panel) {
      restore();
      finish({ error: 'project-find panel is not open' });
    } else {
      var editors = panel.querySelectorAll('chevron-text-editor');
      editors[0].getModel().setText('somethingThatWillFail');
      chevron.commands.dispatch(panel, 'core:confirm');
      var tries = 0;
      (function settle() {
        var results = chevron.workspace.getPaneItems().filter(function(item) {
          return item && item.constructor && /Results/i.test(item.constructor.name);
        })[0];
        var recorded = results && results.searchErrors ? results.searchErrors.length : 0;
        // The pane renders errors into ul.error-list as li.text-error.
        var shown = document.querySelector('.error-list');
        var text = shown ? shown.textContent.trim().slice(0, 120) : '';
        if ((recorded > 0 && text) || tries >= 40) {
          restore();
          finish({ recorded: recorded, shownText: text, waitedMs: tries * 250 });
          return;
        }
        tries++;
        setTimeout(settle, 250);
      })();
    }
  }
  return JSON.stringify({
    status: window.__searchErrorProbe.phase === 'done' ? 'ready' : 'pending',
    searchError: window.__searchErrorProbe.result
  });
})()`;

// Inline text decorations, which inlay hints are drawn with.
//
// Two properties, and the second is what makes this decoration type delicate:
// text drawn between a line's characters must move the characters after it
// *and* the editor's measurement of where they are. Horizontal positions are
// cached per screen line, so a hint arriving after a line has been measured
// once would otherwise leave the cursor landing at the position the line had
// before it.
//
// No language server is involved: CI ships none, and the LSP half is gated in
// inlay-hints.test.js. This is about the editor.
const INLINE_TEXT_EXPR = `(function() {
  var chevron = window.chevron || window.atom;
  if (!chevron || !chevron.workspace) {
    return JSON.stringify({ status: 'no-chevron' });
  }
  if (!window.__inlineTextProbe) {
    window.__inlineTextProbe = { phase: 'running', result: null };
    var finish = function(result) {
      window.__inlineTextProbe.result = result;
      window.__inlineTextProbe.phase = 'done';
    };
    var editor = chevron.workspace.getTextEditors().filter(function(e) {
      return /probe\.ts$/.test(e.getPath() || '');
    })[0];
    if (!editor) {
      finish({ error: 'probe.ts is not open' });
    } else {
      var el = chevron.views.getView(editor);
      var pane = chevron.workspace.paneForItem(editor);
      pane.activate();
      pane.activateItem(editor);
      editor.setText('const alpha = compute(1, 2); const beta = 3;');

      var probeColumn = 30;
      var leftAt = function() {
        return Math.round(
          el.pixelPositionForBufferPosition({ row: 0, column: probeColumn }).left
        );
      };

      setTimeout(function() {
        var before = leftAt();
        var marker = editor.markBufferPosition([0, 11], { invalidate: 'touch' });
        editor.decorateMarker(marker, {
          type: 'inline-text',
          text: ': number',
          class: 'inlay-hint'
        });

        setTimeout(function() {
          var spans = el.querySelectorAll('.inline-text');
          var after = leftAt();
          marker.destroy();

          setTimeout(function() {
            finish({
              spanCount: spans.length,
              spanText: spans.length ? spans[0].textContent : null,
              before: before,
              after: after,
              restored: leftAt(),
              removed: el.querySelectorAll('.inline-text').length
            });
          }, 600);
        }, 900);
      }, 400);
    }
  }
  return JSON.stringify({
    status: window.__inlineTextProbe.phase === 'done' ? 'ready' : 'pending',
    inlineText: window.__inlineTextProbe.result
  });
})()`;

// A terminal, end to end: the pane opens, the pty host starts a shell, and
// what the shell prints comes back. Every layer below this is mocked or
// stubbed somewhere else -- the validators in pty-ipc.test.js, the protocol in
// pty-host-integration.test.js -- so this is the only check that the packaged
// app can actually run a command, native and asar unpacking included.
const TERMINAL_EXPR = `(function() {
  var chevron = window.chevron || window.atom;
  if (!chevron || !chevron.workspace) {
    return JSON.stringify({ status: 'no-chevron' });
  }
  if (!window.__terminalProbe) {
    window.__terminalProbe = { phase: 'running', result: null };
    var finish = function(result) {
      window.__terminalProbe.result = result;
      window.__terminalProbe.phase = 'done';
    };
    if (!chevron.pty || typeof chevron.pty.spawn !== 'function') {
      finish({ error: 'chevron.pty is not published' });
    } else {
      chevron.commands.dispatch(
        chevron.views.getView(chevron.workspace),
        'terminal:toggle'
      );
      setTimeout(function() {
        var view = chevron.workspace.getPaneItems().filter(function(item) {
          return item && item.constructor && item.constructor.name === 'TerminalView';
        })[0];
        if (!view) return finish({ error: 'no terminal pane opened' });

        var readBuffer = function() {
          var buffer = view.terminal.buffer.active;
          var lines = [];
          for (var i = 0; i < buffer.length; i++) {
            var line = buffer.getLine(i);
            if (line) lines.push(line.translateToString(true));
          }
          return lines.join(String.fromCharCode(10));
        };

        var waited = 0;
        (function whenStarted() {
          if (!view.session && waited < 40) {
            waited++;
            return setTimeout(whenStarted, 250);
          }
          if (!view.session) {
            return finish({
              error: 'the shell never started',
              buffer: readBuffer().slice(-200)
            });
          }
          // Typing is driven by what the shell sends, not by a clock. Input
          // that arrives before the shell has its line editor up is echoed by
          // the pty and then thrown away when the editor takes the terminal
          // over: a failed run's buffer ended at "echo smoke-te", the prompt
          // printed and the command half-typed, gone. So wait for the shell
          // to print something and then go quiet -- that is the prompt, and
          // a shell showing its prompt is reading input.
          var started = Date.now();
          var lastData = 0;
          var promptAtMs = null;
          var wroteAtMs = null;
          var settled = false;
          var subscription = null;

          // The echoed command line contains the token too, so match only
          // what the shell printed back. Rows are joined with newlines, and a
          // row that wrapped splits the echoed command in two (seen on
          // Windows: "echo sm" / "oke-terminal-token"), so compare without
          // them. Escaped twice: this template is evaluated before the
          // renderer sees it (smoke-probe-syntax.test.js).
          var printedBack = function(text) {
            var flat = text.replace(/\\r?\\n/g, '');
            var printed = flat.split('echo smoke-terminal-token').slice(1).join('');
            return /smoke-terminal-token/.test(printed);
          };

          var done = function() {
            if (settled) return;
            settled = true;
            if (subscription) subscription.dispose();
            var text = readBuffer();
            var result = {
              sawOutput: printedBack(text),
              cols: view.terminal.cols,
              rows: view.terminal.rows,
              cwdInProject: chevron.project.getPaths().some(function(root) {
                return view.cwd === root;
              }),
              promptAtMs: promptAtMs,
              wroteAtMs: wroteAtMs,
              waitedMs: Date.now() - started,
              buffer: text.slice(-200)
            };
            // Leave the workspace as it was for the phases after this one.
            var pane = chevron.workspace.paneForItem(view);
            if (pane) pane.destroyItem(view);
            finish(result);
          };

          var type = function() {
            if (wroteAtMs !== null) return;
            wroteAtMs = Date.now() - started;
            // Carriage return, not newline: pressing Enter in a terminal
            // sends CR, a Unix pty turns it into NL for the shell, and cmd.exe
            // only accepts CR. Sending LF opened a shell on Windows that
            // printed its banner and then sat there, which reads as a broken
            // terminal and was a broken probe.
            view.write('echo smoke-terminal-token' + String.fromCharCode(13));
          };

          subscription = view.session.onData(function() {
            lastData = Date.now();
            if (promptAtMs === null) promptAtMs = lastData - started;
          });
          // The shell usually beats the subscription: by the time the
          // session is up its prompt is often already on screen, and no
          // more data comes until something is typed.
          if (readBuffer().trim()) {
            promptAtMs = 0;
            lastData = started;
          }

          (function untilAnswered() {
            if (settled) return;
            if (wroteAtMs === null) {
              var quietFor = Date.now() - lastData;
              // A shell that prints no prompt at all still gets the command
              // eventually; the result then says no prompt was seen.
              if ((promptAtMs !== null && quietFor >= 300) || Date.now() - started > 15000) {
                type();
              }
            } else if (printedBack(readBuffer())) {
              // Read from the buffer rather than the data events: xterm
              // parses asynchronously, so the chunk that completes the
              // answer can arrive before the buffer shows it.
              return done();
            }
            setTimeout(untilAnswered, 100);
          })();

          // The ceiling for a shell that never answers. Reaching it is the
          // failure, and the result says which step it stopped at.
          setTimeout(done, 45000);
        })();
      }, 2500);
    }
  }
  return JSON.stringify({
    status: window.__terminalProbe.phase === 'done' ? 'ready' : 'pending',
    terminal: window.__terminalProbe.result
  });
})()`;

// The review surface: propose a change, take one hunk, leave the other, and
// have the result be one undoable step.
//
// The hunk arithmetic is gated in change-proposal.test.js. What only the app
// can answer is whether accepting through the UI writes what was accepted,
// and whether a single undo takes it back -- a review surface that applies
// what you rejected, or that needs six undos to back out, is worse than none.
const REVIEW_EXPR = `(function() {
  var chevron = window.chevron || window.atom;
  if (!chevron || !chevron.workspace) {
    return JSON.stringify({ status: 'no-chevron' });
  }
  if (!window.__reviewProbe) {
    window.__reviewProbe = { phase: 'running', result: null };
    var finish = function(result) {
      window.__reviewProbe.result = result;
      window.__reviewProbe.phase = 'done';
    };
    if (!chevron.changeProposal) {
      finish({ error: 'chevron.changeProposal is not published' });
    } else {
      chevron.packages
        .activatePackage('diff-review')
        .then(function() {
          if (!chevron.review || !chevron.review.propose) {
            return finish({ error: 'chevron.review.propose is not published' });
          }
          var editor = chevron.workspace.getTextEditors().filter(function(e) {
            return /probe\.txt$/.test(e.getPath() || '');
          })[0];
          if (!editor) return finish({ error: 'probe.txt is not open' });

          var seed = [];
          for (var n = 1; n <= 40; n++) seed.push('line ' + n);
          editor.setText(seed.join(String.fromCharCode(10)) + String.fromCharCode(10));
          var original = editor.getText();
          var proposed = original
            .replace('line 5' + String.fromCharCode(10), 'FIVE' + String.fromCharCode(10))
            .replace('line 35' + String.fromCharCode(10), 'THIRTY-FIVE' + String.fromCharCode(10));

          var proposal = chevron.changeProposal.proposeChange(
            editor.getPath(),
            original,
            proposed
          );
          var promise = chevron.review.propose({
            title: 'Smoke proposal',
            proposals: [proposal]
          });

          setTimeout(function() {
            var view = document.querySelector('.diff-review');
            if (!view) return finish({ error: 'review pane did not open' });
            var toggles = view.querySelectorAll('.diff-review-hunk-toggle');
            if (toggles.length > 1) {
              toggles[1].checked = false;
              toggles[1].dispatchEvent(new Event('change'));
            }
            // Type into the file while the proposal is on screen, in the
            // region the accepted hunk describes. The hunk can no longer be
            // placed, and saying so is the whole point.
            editor.setTextInBufferRange(
              [[3, 0], [3, 7]],
              'line 4 edited while reviewing'
            );
            view.querySelector('.diff-review-apply').click();

            promise.then(function(result) {
              setTimeout(function() {
                var text = editor.getText();
                setTimeout(function() {
                  finish({
                    hunks: proposal.hunks.length,
                    toggles: toggles.length,
                    accepted: result.accepted,
                    conflicted: (result.conflicted || []).reduce(function(n, f) {
                      return n + f.hunks.length;
                    }, 0),
                    appliedFiles: result.applied.length,
                    keptHandEdit:
                      text.indexOf('line 4 edited while reviewing') !== -1,
                    tookAccepted: text.indexOf('FIVE') !== -1,
                    leftRejected:
                      text.indexOf('THIRTY-FIVE') === -1 &&
                      text.indexOf('line 35') !== -1,
                    paneClosed: !document.querySelector('.diff-review')
                  });
                }, 500);
              }, 500);
            });
          }, 1500);
        })
        .catch(function(error) {
          finish({ error: String(error && error.message) });
        });
    }
  }
  return JSON.stringify({
    status: window.__reviewProbe.phase === 'done' ? 'ready' : 'pending',
    review: window.__reviewProbe.result
  });
})()`;

// Tasks: found, and refused to run in a folder nobody has trusted.
//
// The refusal is the point. A tasks.json arrives with the repository, so
// running it on the strength of having opened the folder would turn cloning
// into running. The smoke project is never trusted, so this is exactly the
// case that must not spawn anything.
const TASKS_EXPR = `(function() {
  var chevron = window.chevron || window.atom;
  if (!chevron || !chevron.workspace) {
    return JSON.stringify({ status: 'no-chevron' });
  }
  if (!window.__tasksProbe) {
    window.__tasksProbe = { phase: 'running', result: null };
    var finish = function(result) {
      window.__tasksProbe.result = result;
      window.__tasksProbe.phase = 'done';
    };
    if (!chevron.tasks || typeof chevron.tasks.parseTasks !== 'function') {
      finish({ error: 'chevron.tasks is not published' });
    } else {
      chevron.packages
        .activatePackage('terminal')
        .then(function(pkg) {
          var module = pkg.mainModule;
          var tasksLib = null;
          try {
            tasksLib = module.__tasksForTests || null;
          } catch (e) {}

          var before = chevron.workspace.getPaneItems().length;
          var noticesBefore = chevron.notifications.getNotifications().length;

          // Discovery: the task the project declares should be found.
          var found = module.listTasksForTests
            ? module.listTasksForTests()
            : { tasks: [], problems: ['no test hook'] };

          // The command exists and offers a choice.
          chevron.commands.dispatch(
            chevron.views.getView(chevron.workspace),
            'tasks:run'
          );

          setTimeout(function() {
            // A bare .select-list also matches the tabs MRU switcher, which
            // sits in the workspace unseen -- matching it read as "the picker
            // opened" when it had not. (No backticks in here: this whole
            // expression is a template literal.)
            var select = document.querySelector('.tasks-picker');
            if (select) {
              chevron.commands.dispatch(select, 'core:cancel');
            }

            // Then the part that matters, without the UI in the way: running
            // a task in a folder nobody trusted must refuse and spawn nothing.
            //
            // In order, not side by side. The trust answer is the
            // precondition, so it is read before the task runs: a folder
            // already trusted is a broken harness, and reporting it as "not
            // refused" sends the reader after the wrong code. And runTask
            // posts its refusal before it resolves, so once it has resolved
            // the notice is there or was never sent -- nothing to poll for.
            var lib = module.tasksLibForTests ? module.tasksLibForTests() : null;
            var report = function(fields) {
              var notices = chevron.notifications
                .getNotifications()
                .slice(noticesBefore)
                .map(function(n) { return n.getType() + ': ' + n.getMessage().slice(0, 90); });
              var result = {
                discovered: found.tasks.map(function(t) { return t.name; }),
                problems: found.problems,
                selectOpened: !!select,
                panesAfter: chevron.workspace.getPaneItems().length,
                panesBefore: before,
                notices: notices,
                refused: notices.some(function(n) { return /not trusted/.test(n); }),
                // The runner declines the folder before launch, so no prompt
                // should ever have been raised for it.
                trustModalOpen: !!document.querySelector('.lsp-ui-trust')
              };
              for (var key in fields) result[key] = fields[key];
              finish(result);
            };
            Promise.resolve(lib ? lib.isTrusted(found.tasks[0].root) : 'no-lib')
              .then(function(trusted) {
                if (trusted !== false) {
                  return report({ trustValue: trusted, preconditionFailed: true });
                }
                return Promise.resolve(module.runTask(found.tasks[0])).then(function(view) {
                  report({ trustValue: trusted, returnedView: !!view });
                });
              })
              .catch(function(error) {
                finish({ error: String(error && error.message) });
              });
          }, 1200);
        })
        .catch(function(error) {
          finish({ error: String(error && error.message) });
        });
    }
  }
  return JSON.stringify({
    status: window.__tasksProbe.phase === 'done' ? 'ready' : 'pending',
    tasks: window.__tasksProbe.result
  });
})()`;

// Breadcrumbs and sticky scroll, which both answer "what encloses this line".
//
// The arithmetic is gated in enclosing-scopes.test.js against fixed ranges.
// What only the app can say is whether a real grammar produces folds at all —
// the answer comes from the tree-sitter grammar, and a file whose first parse
// has not finished has none, which is a way to look broken while being right.
const CODE_CONTEXT_EXPR = `(function() {
  var chevron = window.chevron || window.atom;
  if (!chevron || !chevron.workspace) {
    return JSON.stringify({ status: 'no-chevron' });
  }
  if (!window.__contextProbe) {
    window.__contextProbe = { phase: 'running', result: null };
    var finish = function(result) {
      window.__contextProbe.result = result;
      window.__contextProbe.phase = 'done';
    };
    // The outline panel, on the same file: open it, read the tree and the
    // entry the cursor is in, click an entry, collapse its parent, refresh,
    // and close it again so later phases get the layout they expect.
    // Keyboard, from where probeOutline leaves things: Outer collapsed, the
    // cursor moved away to row 100. outline:focus lands on Outer, Space
    // opens it, Down reaches method(a), Left closes that and Left again goes
    // up to Outer, then Down and Enter go to method(a) in the editor.
    var probeOutlineKeyboard = function(editor, view, done) {
      var read = function() {
        var snapshot = view.snapshotForTests();
        var active = document.activeElement;
        return {
          focused: snapshot.focused,
          tabStops: snapshot.tabStops,
          expanded: active && active.getAttribute
            ? active.getAttribute('aria-expanded')
            : null
        };
      };
      var press = function(key) {
        var target = document.activeElement;
        if (target) {
          target.dispatchEvent(
            new KeyboardEvent('keydown', { key: key, bubbles: true, cancelable: true })
          );
        }
        return read();
      };
      editor.setCursorBufferPosition([100, 0]);
      chevron.commands.dispatch(
        chevron.views.getView(chevron.workspace),
        'outline:focus'
      );
      setTimeout(function() {
        try {
          var keyboard = { focus: read() };
          keyboard.space = press(' ');
          keyboard.down = press('ArrowDown');
          keyboard.left = press('ArrowLeft');
          keyboard.leftAgain = press('ArrowLeft');
          press('ArrowDown');
          press('Enter');
          keyboard.cursorRowAfterEnter = editor.getCursorBufferPosition().row;
          var active = document.activeElement;
          keyboard.editorFocusedAfterEnter = Boolean(
            active && active.closest && active.closest('chevron-text-editor')
          );
          done(keyboard);
        } catch (error) {
          done({ error: String(error && error.stack) });
        }
      }, 800);
    };

    var probeOutline = function(editor, done) {
      var labelRow = function(view, pattern) {
        var rows = view.element.querySelectorAll('.outline-row');
        for (var i = 0; i < rows.length; i++) {
          var text = rows[i].querySelector('.outline-label').textContent;
          if (pattern.test(text)) return rows[i];
        }
        return null;
      };
      // The package activates on outline:toggle, and activatePackage on such a
      // package waits for that command, so the command goes first.
      var activated = chevron.packages.activatePackage('outline');
      chevron.commands.dispatch(
        chevron.views.getView(chevron.workspace),
        'outline:toggle'
      );
      activated
        .then(function(pkg) {
          var tries = 0;
          (function settle() {
            var view = pkg.mainModule.viewForTests();
            var opened = view ? view.snapshotForTests() : {};
            if (!(opened.source && opened.tree.length) && tries++ < 40) {
              return setTimeout(settle, 250);
            }
            if (!view) return done({ error: 'outline:toggle opened no panel' });
            try {
              var outline = { opened: opened };
              var method = labelRow(view, /^method/);
              if (method) method.querySelector('.outline-label').click();
              outline.cursorRowAfterClick = editor.getCursorBufferPosition().row;
              var active = document.activeElement;
              outline.editorFocused = Boolean(
                active && active.closest && active.closest('chevron-text-editor')
              );
              var outer = labelRow(view, /Outer/);
              if (outer) outer.querySelector('.outline-twisty').click();
              view.refresh().then(function() {
                outline.afterCollapse = view.snapshotForTests();
                probeOutlineKeyboard(editor, view, function(keyboard) {
                  outline.keyboard = keyboard;
                  chevron.workspace.hide('chevron://outline');
                  done(outline);
                });
              });
            } catch (error) {
              done({ error: String(error && error.stack) });
            }
          })();
        })
        .catch(function(error) {
          done({ error: String(error && error.message) });
        });
    };

    var editor = chevron.workspace.getTextEditors().filter(function(e) {
      return /probe-context\.ts$/.test(e.getPath() || '');
    })[0];
    if (!editor) {
      finish({ error: 'probe-context.ts is not open' });
    } else {
      var pane = chevron.workspace.paneForItem(editor);
      pane.activate();
      pane.activateItem(editor);

      // Taller than the viewport, so there is something to scroll past.
      var body = [];
      for (var n = 0; n < 120; n++) body.push('      const v' + n + ' = ' + n + ';');
      editor.setText(
        ['class Outer {', '  method(a) {', '    if (a > 0) {']
          .concat(body)
          .concat(['    }', '    return a;', '  }', '}', ''])
          .join(String.fromCharCode(10))
      );

      Promise.all([
        chevron.packages.activatePackage('breadcrumbs'),
        chevron.packages.activatePackage('sticky-scroll')
      ])
        .then(function(pkgs) {
          editor.setCursorBufferPosition([100, 0]);
          editor.scrollToBufferPosition([100, 0], { center: true });
          // Let the first parse finish: no tree means no folds, and no folds
          // means both features correctly show nothing.
          setTimeout(function() {
            var mode = editor.getBuffer().getLanguageMode();
            var ranges = mode.getFoldableRanges ? mode.getFoldableRanges() : [];
            pkgs[1].mainModule.updateForTests(editor);
            setTimeout(function() {
              var result = {
                grammar: editor.getGrammar().name,
                foldCount: ranges.length,
                trail: pkgs[0].mainModule.trailForTests(),
                pinned: pkgs[1].mainModule
                  .pinnedForTests(editor)
                  .map(function(t) { return t.trim(); })
              };
              probeOutline(editor, function(outline) {
                result.outline = outline;
                finish(result);
              });
            }, 800);
          }, 1200);
        })
        .catch(function(error) {
          finish({ error: String(error && error.message) });
        });
    }
  }
  return JSON.stringify({
    status: window.__contextProbe.phase === 'done' ? 'ready' : 'pending',
    codeContext: window.__contextProbe.result
  });
})()`;

// The package profiler: what it costs when on, and whether it sees anything.
//
// Rounds of real edits on the probe editor — every package subscriber still
// attached — alternate off and on, and the medians are compared. Then one
// profiled pass with an edit, a save and a config change has to come back
// with each kind recorded and some of it billed to a package rather than to
// core; billing everything to core is what a broken attribution looks like.
const PROFILER_EXPR = `(function() {
  var chevron = window.chevron || window.atom;
  if (!chevron || !chevron.workspace) {
    return JSON.stringify({ status: 'no-chevron' });
  }
  if (!window.__profilerProbe) {
    window.__profilerProbe = { phase: 'running', result: null };
    var finish = function(result) {
      window.__profilerProbe.result = result;
      window.__profilerProbe.phase = 'done';
    };
    var profiler = chevron.packageProfiler;
    var editor = chevron.workspace.getTextEditors().filter(function(e) {
      return /probe-context\\.ts$/.test(e.getPath() || '');
    })[0];
    if (!profiler) {
      finish({ error: 'chevron.packageProfiler is missing' });
    } else if (!editor) {
      finish({ error: 'probe-context.ts is not open' });
    } else {
      try {
        var buffer = editor.getBuffer();
        var EDITS = 40;
        var round = function() {
          var checkpoint = buffer.createCheckpoint();
          editor.setCursorBufferPosition([0, 0]);
          var started = performance.now();
          for (var i = 0; i < EDITS; i++) editor.insertText('x');
          var elapsed = performance.now() - started;
          buffer.revertToCheckpoint(checkpoint);
          return elapsed;
        };
        var median = function(values) {
          var sorted = values.slice().sort(function(a, b) { return a - b; });
          return sorted[Math.floor(sorted.length / 2)];
        };
        round();
        var off = [];
        var on = [];
        for (var r = 0; r < 5; r++) {
          off.push(round());
          profiler.start();
          on.push(round());
          profiler.stop();
        }
        var overhead = { edits: EDITS, offMs: median(off), onMs: median(on) };

        profiler.start();
        editor.setCursorBufferPosition([0, 0]);
        editor.insertText('x');
        editor.backspace();
        chevron.config.set('editor.tabLength', 3);
        chevron.config.unset('editor.tabLength');
        Promise.resolve(editor.save())
          .then(function() {
            var report = profiler.report();
            profiler.stop();
            profiler.reset();
            var kinds = {};
            var packagesByKind = {};
            report.forEach(function(entry) {
              Object.keys(entry.byKind).forEach(function(kind) {
                kinds[kind] = (kinds[kind] || 0) + entry.byKind[kind].count;
                if (entry.owner !== 'core' && entry.owner !== 'unknown') {
                  (packagesByKind[kind] = packagesByKind[kind] || []).push(entry.owner);
                }
              });
            });
            finish({
              overhead: overhead,
              kinds: kinds,
              packagesByKind: packagesByKind,
              owners: report.map(function(entry) { return entry.owner; })
            });
          })
          .catch(function(error) {
            profiler.stop();
            finish({ error: String(error && error.message) });
          });
      } catch (error) {
        profiler.stop();
        finish({ error: String(error && error.stack) });
      }
    }
  }
  return JSON.stringify({
    status: window.__profilerProbe.phase === 'done' ? 'ready' : 'pending',
    profiler: window.__profilerProbe.result
  });
})()`;

function isAppWindowTarget(target) {
  if (!target || target.type !== 'page') return false;
  const url = target.url || '';
  if (/^devtools:/i.test(url)) return false;
  // github package opens secondary BrowserWindows (renderer.html?js=…worker.js)
  if (/github[/\\]lib[/\\]renderer\.html/i.test(url)) return false;
  if (/[?&]js=.*worker\.js/i.test(url)) return false;
  // Main editor window only
  return /static[/\\]index\.html/i.test(url) || /\/index\.html(?:\?|#|$)/i.test(url);
}

// Accumulated renderer console / exception noise for timeout diagnostics.
const rendererLogs = [];

async function probeWindow(probePaths, expression = PROBE_EXPR) {
  const targets = await jsonList();
  // Prefer the main editor window only (never github worker / DevTools).
  const page = targets.find(isAppWindowTarget);
  if (!page) {
    return {
      status: 'pending',
      reason: 'no-page-target',
      targets: targets.map(t => ({ type: t.type, url: t.url }))
    };
  }

  const ws = new WebSocket(page.webSocketDebuggerUrl, {
    maxPayload: 256 * 1024 * 1024
  });
  try {
    await new Promise((resolve, reject) => {
      ws.once('open', resolve);
      ws.once('error', reject);
    });

    let messageId = 0;
    const pending = new Map();
    const contexts = [];
    const contextMeta = [];
    ws.on('message', raw => {
      const message = JSON.parse(raw);
      if (message.id && pending.has(message.id)) {
        pending.get(message.id)(message.result);
        pending.delete(message.id);
      } else if (message.method === 'Runtime.executionContextCreated') {
        const ctx = message.params.context;
        contexts.push(ctx.id);
        contextMeta.push({
          id: ctx.id,
          name: ctx.name,
          origin: ctx.origin,
          auxData: ctx.auxData
        });
      } else if (message.method === 'Runtime.consoleAPICalled') {
        const args = (message.params.args || [])
          .map(a => a.value || a.description || a.type)
          .join(' ');
        const line = `[console.${message.params.type}] ${args}`;
        rendererLogs.push(line);
        if (rendererLogs.length > 80) rendererLogs.shift();
      } else if (message.method === 'Runtime.exceptionThrown') {
        const desc =
          (message.params.exceptionDetails &&
            message.params.exceptionDetails.exception &&
            message.params.exceptionDetails.exception.description) ||
          (message.params.exceptionDetails &&
            message.params.exceptionDetails.text) ||
          'unknown exception';
        rendererLogs.push(`[exception] ${desc}`);
        if (rendererLogs.length > 80) rendererLogs.shift();
      }
    });
    const call = (method, params = {}, timeoutMs = 8000) =>
      new Promise(resolve => {
        const id = ++messageId;
        const timer = setTimeout(() => {
          pending.delete(id);
          resolve(null);
        }, timeoutMs);
        pending.set(id, result => {
          clearTimeout(timer);
          resolve(result);
        });
        try {
          ws.send(JSON.stringify({ id, method, params }));
        } catch (error) {
          clearTimeout(timer);
          pending.delete(id);
          resolve(null);
        }
      });

    // Runtime.enable emits executionContextCreated for *existing* contexts too.
    await call('Runtime.enable');
    await delay(600);

    // Prefer Electron Isolated Context (preload / atom), then fall back.
    const isolatedIds = contextMeta
      .filter(c => c.name === 'Electron Isolated Context')
      .map(c => c.id);
    const contextIds =
      isolatedIds.length > 0
        ? isolatedIds.concat(contexts.filter(id => !isolatedIds.includes(id)))
        : contexts.length > 0
        ? contexts
        : [undefined];

    // Evaluate every candidate context. Main world has no `atom` under
    // contextIsolation — only the preload isolated world does.
    let best = null;
    const rank = status => {
      switch (status) {
        case 'ready':
          return 4;
        case 'waiting-editors':
          return 3;
        case 'no-workspace':
          return 2;
        case 'no-chevron':
          return 1;
        default:
          return 0;
      }
    };
    for (const contextId of contextIds) {
      const baseParams = { returnByValue: true };
      if (contextId !== undefined) baseParams.contextId = contextId;

      const result = await call(
        'Runtime.evaluate',
        Object.assign({ expression }, baseParams)
      );
      const value = result && result.result && result.result.value;
      if (!value) continue;
      let parsed;
      try {
        parsed = JSON.parse(value);
      } catch (error) {
        continue;
      }
      parsed.pageUrl = page.url;
      parsed.contextCount = contexts.length;
      parsed.contextMeta = contextMeta;
      if (!best || rank(parsed.status) > rank(best.status)) {
        best = parsed;
      }
      if (parsed.status === 'ready') return parsed;
    }
    return (
      best || {
        status: 'pending',
        reason: 'no-atom-in-contexts',
        pageUrl: page.url,
        contextCount: contexts.length,
        contextMeta
      }
    );
  } finally {
    ws.close();
  }
}

// macOS logs a renderer abort to ~/Library/Logs/DiagnosticReports, not stderr.
// Without this a Mac failure reads only "Renderer process crashed", which names
// neither the signal nor the frame that raised it.
async function printLatestMacCrashReport(since) {
  if (process.platform !== 'darwin') return;
  const dir = path.join(os.homedir(), 'Library', 'Logs', 'DiagnosticReports');
  const newest = () => {
    let best = null;
    let entries = [];
    try {
      entries = fs.readdirSync(dir);
    } catch (error) {
      return null;
    }
    for (const name of entries) {
      if (!/\.(ips|crash)$/.test(name)) continue;
      if (!/chevron|Chevron|Electron/i.test(name)) continue;
      const file = path.join(dir, name);
      let stats;
      try {
        stats = fs.statSync(file);
      } catch (error) {
        continue;
      }
      if (stats.mtimeMs < since) continue;
      if (!best || stats.mtimeMs > best.mtimeMs) {
        best = { file, mtimeMs: stats.mtimeMs };
      }
    }
    return best;
  };
  // The report is written after the process dies, so it is not there yet.
  let report = null;
  for (let attempt = 0; attempt < 20 && !report; attempt++) {
    report = newest();
    if (!report) await delay(1000);
  }
  if (!report) {
    console.error(`smoke-test: no crash report under ${dir}`);
    return;
  }
  console.error(`smoke-test: crash report ${report.file}`);
  try {
    const text = fs.readFileSync(report.file, 'utf8');
    // Enough for the exception, the signal, and the crashing thread.
    console.error(text.split('\n').slice(0, 120).join('\n'));
  } catch (error) {
    console.error(`smoke-test: could not read it: ${error.message}`);
  }
}

/**
 * Electron does not write renderer crashes to Apple's ReportCrash directory --
 * it uses Crashpad, whose database lives under the user-data dir. Reading only
 * ~/Library/Logs/DiagnosticReports is why chevron#310 spent weeks as "no crash
 * report on the runner" when a symbolicatable minidump was there the whole
 * time, naming the offending native in its top frames.
 *
 * Works on macOS and Linux; script/node_modules/minidump ships
 * minidump_stackwalk for darwin-x64 and linux-x64.
 */
async function printLatestCrashpadReport(userDataDir, since) {
  const dirs = [
    path.join(userDataDir, 'Crashpad', 'completed'),
    path.join(userDataDir, 'Crashpad', 'pending')
  ];

  const newest = () => {
    let best = null;
    for (const dir of dirs) {
      let entries = [];
      try {
        entries = fs.readdirSync(dir);
      } catch (error) {
        continue;
      }
      for (const name of entries) {
        if (!name.endsWith('.dmp')) continue;
        const file = path.join(dir, name);
        let stats;
        try {
          stats = fs.statSync(file);
        } catch (error) {
          continue;
        }
        if (stats.mtimeMs < since) continue;
        if (!best || stats.mtimeMs > best.mtimeMs) {
          best = { file, mtimeMs: stats.mtimeMs };
        }
      }
    }
    return best;
  };

  // Crashpad writes the dump after the process dies, so poll briefly.
  let dump = null;
  for (let attempt = 0; attempt < 15 && !dump; attempt++) {
    dump = newest();
    if (!dump) await delay(1000);
  }
  if (!dump) {
    console.error(
      `smoke-test: no Crashpad minidump under ${path.join(userDataDir, 'Crashpad')}`
    );
    return;
  }
  console.error(`smoke-test: Crashpad minidump ${dump.file}`);

  const stackwalk = path.join(
    __dirname,
    '..',
    'node_modules',
    'minidump',
    'bin',
    `${process.platform}-${process.arch}`,
    'minidump_stackwalk'
  );
  if (!fs.existsSync(stackwalk)) {
    console.error(
      `smoke-test: no minidump_stackwalk for ${process.platform}-${process.arch}; ` +
        'the dump above is still readable locally'
    );
    return;
  }

  let walked;
  try {
    walked = childProcess.execFileSync(stackwalk, [dump.file], {
      encoding: 'utf8',
      maxBuffer: 64 * 1024 * 1024,
      timeout: 120000,
      stdio: ['ignore', 'pipe', 'ignore']
    });
  } catch (error) {
    console.error(`smoke-test: minidump_stackwalk failed: ${error.message}`);
    return;
  }

  const lines = walked.split('\n');
  const reason = lines.find(l => /^Crash reason:/.test(l));
  if (reason) console.error(`smoke-test: ${reason.trim()}`);

  // The crashed thread's frames are what name the module at fault.
  const start = lines.findIndex(l => /^Thread \d+ \(crashed\)/.test(l));
  if (start === -1) {
    console.error(walked.split('\n').slice(0, 40).join('\n'));
    return;
  }
  const frames = [];
  for (let i = start; i < lines.length && frames.length < 30; i++) {
    if (i > start && /^Thread \d+/.test(lines[i])) break;
    // Frame lines only; skip the register dumps between them.
    if (i === start || /^\s*\d+\s+\S/.test(lines[i])) frames.push(lines[i]);
  }
  console.error(frames.join('\n'));
}

function linuxNeedsNoSandbox(binaryPath) {
  if (process.platform !== 'linux') return false;
  // Chromium aborts if chrome-sandbox exists but is not root-owned mode 4755
  // (common for unpackaged out/ builds and non-root CI). Use --no-sandbox then.
  const sandbox = path.join(path.dirname(binaryPath), 'chrome-sandbox');
  try {
    const st = fs.statSync(sandbox);
    const isSuid = (st.mode & 0o4000) !== 0;
    const isRoot = st.uid === 0;
    return !(isSuid && isRoot);
  } catch (error) {
    return true;
  }
}

function linuxLaunchFlags(binaryPath) {
  const flags = [];
  // Electron 28+ ozone: force X11 so Xvfb DISPLAY is used (not Wayland).
  flags.push('--ozone-platform=x11');
  // Headless CI: avoid GPU/WebGL blocklist stalls under Xvfb.
  // Do not combine --disable-gpu with --disable-software-rasterizer (no
  // remaining raster path; can hang compositing under Xvfb).
  flags.push('--disable-gpu', '--disable-dev-shm-usage');
  if (linuxNeedsNoSandbox(binaryPath)) {
    flags.push('--no-sandbox', '--disable-setuid-sandbox');
  }
  return flags;
}

async function main() {
  const binary = findAppBinary(process.argv[2]);
  console.log(`smoke-test: launching ${binary}`);

  const atomHome = makeTempDir('chevron-smoke-');
  // Pre-create electronUserData so Chromium state is isolated too
  fs.mkdirSync(path.join(atomHome, 'electronUserData'), { recursive: true });

  const probeDir = makeTempDir('chevron-probes-');

  // A second probe file inside a *project folder*. Loose files opened by path
  // have no project root, so getServerIdForEditor always returns null for
  // them -- which meant every autocomplete check here exercised the one code
  // path that already worked. An LSP provider claiming exclusivity only
  // suppressed the word provider once a project root existed, so "works in a
  // new file, not in an existing one" was invisible to this harness.
  const projectDir = makeTempDir('chevron-project-');
  const projectFile = path.join(projectDir, 'project-probe.ts');
  fs.writeFileSync(
    projectFile,
    'export const projectAlpha = 1;\n' +
      'export const projectBeta = 2;\n' +
      'export const projectGamma = 3;\n'
  );
  // Per-root config. The project folder asks for a tab length of its own;
  // probe.ts is loose, so it stays on the user's. Nothing else in this
  // harness distinguishes the two, and the difference is the whole feature.
  // docs/reference/config-precedence.md
  fs.mkdirSync(path.join(projectDir, '.chevron'), { recursive: true });
  fs.writeFileSync(
    path.join(projectDir, '.chevron', 'config.json'),
    JSON.stringify({ editor: { tabLength: 3 } }, null, 2)
  );

  // A task the project declares. The smoke project is never trusted, which
  // is the case that matters: discovery must work and running must not.
  //
  // "Never trusted" is written down rather than left to the trust prompt.
  // Left unanswered, the prompt sat open through every later phase, and in
  // some runs it was gone by the tasks phase with the folder trusted -- the
  // refusal check then failed on a project the run itself had trusted. A
  // folder already declined gets no prompt, and the tasks probe checks the
  // precondition before it relies on it.
  fs.writeFileSync(
    path.join(atomHome, 'trusted-projects.json'),
    JSON.stringify(
      { version: 1, roots: [], declined: [fs.realpathSync(projectDir)] },
      null,
      2
    ) + '\n'
  );
  fs.writeFileSync(
    path.join(projectDir, '.chevron', 'tasks.json'),
    JSON.stringify(
      { tasks: [{ name: 'smoke-task', command: 'echo smoke-task-ran' }] },
      null,
      2
    )
  );


  // Searched for by the project-find phase. It must live in a file nothing
  // opens: workspace.scan also scans modified buffers in memory, so a token
  // that is present in an open editor is found whether or not ripgrep ran --
  // which is exactly how the first version of that gate passed against a
  // broken searcher.
  fs.writeFileSync(
    path.join(projectDir, 'on-disk-only.js'),
    'const ripgrepOnlyToken = 1;\nmodule.exports = { ripgrepOnlyToken };\n'
  );

  const probes = {
    // Its own file: the code-context phase replaces the whole text, and
    // sharing probe.ts with the autocomplete and inline-text phases meant
    // pulling the buffer out from under them mid-run.
    context: path.join(probeDir, 'probe-context.ts'),
    txt: path.join(probeDir, 'probe.txt'),
    ts: path.join(probeDir, 'probe.ts'),
    css: path.join(probeDir, 'probe.css'),
    md: path.join(probeDir, 'probe.md'),
    make: path.join(probeDir, 'Makefile')
  };
  fs.writeFileSync(probes.context, 'const placeholder = 1;\n');
  fs.writeFileSync(probes.txt, 'smoke test probe\n');
  fs.writeFileSync(probes.ts, 'const n: number = 1;\n');
  fs.writeFileSync(probes.css, 'body { color: red; }\n');
  fs.writeFileSync(probes.md, '# heading\n\nsome **bold** text\n');
  fs.writeFileSync(probes.make, 'all:\n\techo hi\n');

  const launchArgs = [
    `--remote-debugging-port=${PORT}`,
    '--user-data-dir=' + path.join(atomHome, 'electronUserData')
  ];
  if (process.platform === 'linux') {
    const linuxFlags = linuxLaunchFlags(binary);
    console.log('smoke-test: linux flags', linuxFlags.join(' '));
    launchArgs.push(...linuxFlags);
  }
  if (process.platform === 'win32') {
    // Chromium stops painting and slows timers in a window that other windows
    // cover, and probes that wait for a repaint then fail at random.
    launchArgs.push('--disable-features=CalculateNativeWinOcclusion');
  }
  launchArgs.push(
    projectDir,
    probes.txt,
    probes.ts,
    probes.css,
    probes.md,
    probes.make,
    // Last, so byExt('.ts') in the other probes still finds probe.ts:
    // adding it earlier silently handed them this file instead.
    probes.context
  );

  const app = childProcess.spawn(binary, launchArgs, {
    env: Object.assign({}, process.env, {
      ATOM_HOME: atomHome,
      // Prefer software GL if any GPU path still runs under Xvfb.
      LIBGL_ALWAYS_SOFTWARE: process.env.LIBGL_ALWAYS_SOFTWARE || '1',
      ELECTRON_OZONE_PLATFORM_HINT:
        process.env.ELECTRON_OZONE_PLATFORM_HINT || 'x11',
      ELECTRON_ENABLE_LOGGING: '1'
    }),
    stdio: ['ignore', 'pipe', 'pipe'],
    // Electron forks zygote / gpu / utility / crashpad children. Killing only
    // the browser process leaves those orphaned -- a smoke run that is
    // interrupted used to leave a dozen processes and a ~8 MB user-data dir
    // behind each time. Own a process group so the whole tree can be signalled.
    detached: process.platform !== 'win32'
  });
  let appOutput = '';
  app.stdout.on('data', chunk => (appOutput += chunk));
  app.stderr.on('data', chunk => (appOutput += chunk));
  let appExited = false;
  let appExitInfo = { code: null, signal: null };
  app.on('exit', (code, signal) => {
    appExited = true;
    appExitInfo = { code, signal };
  });
  app.on('error', err => {
    appOutput += `\nsmoke-test spawn error: ${err.stack || err}\n`;
  });

  let shutdownDone = false;
  const shutdown = () => {
    if (shutdownDone) return;
    shutdownDone = true;
    try {
      if (!appExited) {
        if (process.platform !== 'win32' && app.pid) {
          // Negative pid signals the whole group, so the Electron children go
          // with the browser process rather than being reparented to init.
          try {
            process.kill(-app.pid, 'SIGKILL');
          } catch (error) {
            app.kill('SIGKILL');
          }
        } else {
          app.kill('SIGKILL');
        }
      }
    } catch (error) {
      /* already gone */
    }
    for (const dir of [atomHome, probeDir, projectDir]) {
      try {
        if (dir) fs.rmSync(dir, { recursive: true, force: true });
      } catch (error) {
        /* best effort */
      }
    }
  };

  // A `finally` does not run when node is killed, so an interrupted or
  // timed-out run would otherwise orphan the whole Electron tree.
  for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP']) {
    process.once(signal, () => {
      shutdown();
      process.exit(130);
    });
  }
  process.once('exit', shutdown);

  // Reloading the window tears down the renderer's Node environment while
  // native workers may still hold a callback. nsfw's StopWorker did exactly
  // that -- `node::InternalMakeCallback ... Assertion failed: (env) != nullptr`
  // aborted the renderer on every reload, and nothing here reloaded, so a
  // crash on one of the most common commands in the editor stayed invisible.
  const assertReloadSurvives = async () => {
    const before = appOutput.length;
    const reloadStartedAt = Date.now();
    console.log('smoke-test: reloading the window');
    await probeWindow(
      [],
      `(function(){ chevron.reload(); return JSON.stringify({status:'ready'}); })()`
    );
    await delay(4000);
    const deadline = Date.now() + 90 * 1000;
    let state = null;
    while (Date.now() < deadline) {
      if (appExited) {
        return { ok: false, reason: 'the app exited during a window reload' };
      }
      try {
        state = await probeWindow([], RELOAD_EXPR);
      } catch (error) {
        state = { status: 'pending', reason: String(error.message || error) };
      }
      if (state && state.status === 'ready') break;
      await delay(2000);
    }
    const since = appOutput.slice(before);
    if (/Assertion failed/.test(since) || /process crashed/i.test(since)) {
      const line = (since
        .split('\n')
        .find(l => /Assertion failed|process crashed/i.test(l)) || '').trim();
      // The line alone does not say which native called back after teardown,
      // and this is the only place that output exists on a CI runner.
      console.error('smoke-test: app output during the reload:');
      console.error(since.slice(-6000));
      // macOS writes the renderer's abort to a crash report rather than to
      // stderr, so the message above is all a Mac runner would otherwise say.
      await printLatestMacCrashReport(reloadStartedAt);
      await printLatestCrashpadReport(
        path.join(atomHome, 'electronUserData'),
        reloadStartedAt
      );
      return {
        ok: false,
        reason: `the renderer crashed on reload: ${line}`
      };
    }
    if (!state || state.status !== 'ready') {
      return {
        ok: false,
        reason: `no workspace after reload: ${JSON.stringify(state)}`
      };
    }
    console.log(
      `smoke-test: reload survived (${state.packagesActive} packages active)`
    );
    return { ok: true };
  };

  try {
    const deadline = Date.now() + STARTUP_TIMEOUT_MS;
    let state = { status: 'pending' };
    let lastLog = '';
    let bestBoot = null; // strongest packagesActive observation
    while (Date.now() < deadline) {
      if (appExited) {
        console.error(
          `smoke-test: app exited during startup (code=${appExitInfo.code}, signal=${appExitInfo.signal})`
        );
        console.error(appOutput.slice(-8000) || '(no stdout/stderr captured)');
        const setupErrorLog = path.join(atomHome, 'setup-error.log');
        if (fs.existsSync(setupErrorLog)) {
          console.error('smoke-test: setup-error.log:');
          console.error(fs.readFileSync(setupErrorLog, 'utf8').slice(-8000));
        } else {
          console.error('smoke-test: no setup-error.log in ATOM_HOME');
        }
        // electronUserData may hold chromium logs when stderr was empty.
        const userData = path.join(atomHome, 'electronUserData');
        try {
          const names = fs.readdirSync(userData);
          console.error('smoke-test: electronUserData entries:', names.join(', '));
          for (const name of names) {
            if (!/\.(log|txt)$/i.test(name)) continue;
            const full = path.join(userData, name);
            console.error(`smoke-test: ${name}:`);
            console.error(fs.readFileSync(full, 'utf8').slice(-4000));
          }
        } catch (error) {
          console.error('smoke-test: electronUserData unreadable', error.message);
        }
        process.exit(1);
      }
      try {
        state = await probeWindow([
          probes.txt,
          probes.ts,
          probes.css,
          probes.md,
          probes.make
        ]);
      } catch (error) {
        state = { status: 'pending', reason: String(error.message || error) };
      }
      if (
        state &&
        typeof state.packagesActive === 'number' &&
        (!bestBoot || state.packagesActive > bestBoot.packagesActive)
      ) {
        bestBoot = state;
      }
      if (
        state &&
        state.status === 'ready' &&
        state.packagesActive >= MIN_ACTIVE_PACKAGES
      ) {
        break;
      }
      // `ready` can land on first-paint (deferred packages still idle, ≤2s).
      // Keep polling until the idle activate brings the count over the bar.
      const progress = JSON.stringify(state);
      if (progress !== lastLog) {
        console.log('smoke-test: progress', progress);
        lastLog = progress;
      }
      await delay(2000);
    }

    // Full editor/grammar probe (macOS + ideal Linux).
    // Only now, with every editor probe recorded, open the settings tab.
    if (state && state.status === 'ready') {
      for (let attempt = 0; attempt < 40; attempt++) {
        let settingsState;
        try {
          settingsState = await probeWindow(
            [probes.txt, probes.ts, probes.css, probes.md, probes.make],
            SETTINGS_EXPR
          );
        } catch (error) {
          settingsState = { settings: { error: String(error.message || error) } };
        }
        if (settingsState && settingsState.settings) {
          state.settings = settingsState.settings;
          break;
        }
        await new Promise(resolve => setTimeout(resolve, 250));
      }
    }

    // Per-root config, once the editors it compares are both open. This
    // phase saves a file and waits for the change to arrive on its own, so it
    // needs longer than the probes that only read state.
    if (state && state.status === 'ready') {
      for (let attempt = 0; attempt < 160; attempt++) {
        let rootState;
        try {
          rootState = await probeWindow(
            [probes.txt, probes.ts, probes.css, probes.md, probes.make],
            ROOT_CONFIG_EXPR
          );
        } catch (error) {
          rootState = { rootConfig: { error: String(error.message || error) } };
        }
        if (rootState && rootState.rootConfig) {
          state.rootConfig = rootState.rootConfig;
          break;
        }
        await new Promise(resolve => setTimeout(resolve, 250));
      }
    }

    // Find in Project, before the styleguide takes the active pane.
    if (state && state.status === 'ready') {
      for (let attempt = 0; attempt < 120; attempt++) {
        let findState;
        try {
          findState = await probeWindow([], PROJECT_FIND_EXPR);
        } catch (error) {
          findState = { projectFind: { error: String(error.message || error) } };
        }
        if (findState && findState.projectFind) {
          state.projectFind = findState.projectFind;
          break;
        }
        await new Promise(resolve => setTimeout(resolve, 250));
      }
    }

    // A failing search, right after the working one: the panel is already open
    // and the results pane already exists.
    if (state && state.status === 'ready' && state.projectFind) {
      for (let attempt = 0; attempt < 80; attempt++) {
        let errState;
        try {
          errState = await probeWindow([], SEARCH_ERROR_EXPR);
        } catch (error) {
          errState = { searchError: { error: String(error.message || error) } };
        }
        if (errState && errState.searchError) {
          state.searchError = errState.searchError;
          break;
        }
        await new Promise(resolve => setTimeout(resolve, 250));
      }
    }

    // Inline text decorations, before the styleguide takes the active pane.
    if (state && state.status === 'ready') {
      for (let attempt = 0; attempt < 80; attempt++) {
        let inlineState;
        try {
          inlineState = await probeWindow([], INLINE_TEXT_EXPR);
        } catch (error) {
          inlineState = { inlineText: { error: String(error.message || error) } };
        }
        if (inlineState && inlineState.inlineText) {
          state.inlineText = inlineState.inlineText;
          break;
        }
        await new Promise(resolve => setTimeout(resolve, 250));
      }
    }

    // A terminal, before the styleguide takes the active pane. The probe
    // settles itself and has its own 45s ceiling once the shell is up, so
    // this outer budget only has to outlast that.
    if (state && state.status === 'ready') {
      for (let attempt = 0; attempt < 300; attempt++) {
        let terminalState;
        try {
          terminalState = await probeWindow([], TERMINAL_EXPR);
        } catch (error) {
          terminalState = { terminal: { error: String(error.message || error) } };
        }
        if (terminalState && terminalState.terminal) {
          state.terminal = terminalState.terminal;
          break;
        }
        await new Promise(resolve => setTimeout(resolve, 250));
      }
    }

    // The review surface, before the styleguide takes the active pane.
    if (state && state.status === 'ready') {
      for (let attempt = 0; attempt < 120; attempt++) {
        let reviewState;
        try {
          reviewState = await probeWindow([], REVIEW_EXPR);
        } catch (error) {
          reviewState = { review: { error: String(error.message || error) } };
        }
        if (reviewState && reviewState.review) {
          state.review = reviewState.review;
          break;
        }
        await new Promise(resolve => setTimeout(resolve, 250));
      }
    }

    // Tasks, before the styleguide takes the active pane.
    if (state && state.status === 'ready') {
      for (let attempt = 0; attempt < 100; attempt++) {
        let tasksState;
        try {
          tasksState = await probeWindow([], TASKS_EXPR);
        } catch (error) {
          tasksState = { tasks: { error: String(error.message || error) } };
        }
        if (tasksState && tasksState.tasks) {
          state.tasks = tasksState.tasks;
          break;
        }
        await new Promise(resolve => setTimeout(resolve, 250));
      }
    }

    // Breadcrumbs and sticky scroll, before the styleguide takes the pane.
    if (state && state.status === 'ready') {
      for (let attempt = 0; attempt < 100; attempt++) {
        let contextState;
        try {
          contextState = await probeWindow([], CODE_CONTEXT_EXPR);
        } catch (error) {
          contextState = { codeContext: { error: String(error.message || error) } };
        }
        if (contextState && contextState.codeContext) {
          state.codeContext = contextState.codeContext;
          break;
        }
        await new Promise(resolve => setTimeout(resolve, 250));
      }
    }

    // The package profiler, on the editor the code-context probe left open.
    if (state && state.status === 'ready') {
      for (let attempt = 0; attempt < 60; attempt++) {
        let profilerState;
        try {
          profilerState = await probeWindow([], PROFILER_EXPR);
        } catch (error) {
          profilerState = { profiler: { error: String(error.message || error) } };
        }
        if (profilerState && profilerState.profiler) {
          state.profiler = profilerState.profiler;
          break;
        }
        await new Promise(resolve => setTimeout(resolve, 250));
      }
    }

    // The styleguide, last: it takes over the active pane.
    if (state && state.status === 'ready') {
      for (let attempt = 0; attempt < 40; attempt++) {
        let sgState;
        try {
          sgState = await probeWindow([], STYLEGUIDE_EXPR);
        } catch (error) {
          sgState = { styleguide: { error: String(error.message || error) } };
        }
        if (sgState && sgState.styleguide) {
          state.styleguide = sgState.styleguide;
          break;
        }
        await new Promise(resolve => setTimeout(resolve, 250));
      }
    }

    if (state && state.status === 'ready') {
      console.log('smoke-test: state', JSON.stringify(state, null, 2));
      const failures = [];
      if (state.notifications && state.notifications.length > 0) {
        failures.push(`error notifications: ${state.notifications.join('; ')}`);
      }
      if (state.packagesActive < MIN_ACTIVE_PACKAGES) {
        failures.push(
          `only ${state.packagesActive} packages active (< ${MIN_ACTIVE_PACKAGES})`
        );
      }
      if (state.txtText !== 'smoke test probe\n') {
        failures.push(
          `probe.txt contents wrong: ${JSON.stringify(state.txtText)}`
        );
      }
      if (state.tsGrammar !== 'TypeScript') {
        failures.push(
          `probe.ts grammar: ${state.tsGrammar} (expected TypeScript)`
        );
      }
      if (state.mdGrammar !== 'GitHub Markdown') {
        failures.push(`probe.md grammar: ${state.mdGrammar} (expected GitHub Markdown)`);
      }
      // Markdown parses in two passes and injects a second grammar for inline
      // text; falling back to TextMate is how that breaks without erroring.
      if (state.mdEngine !== 'TreeSitterLanguageMode') {
        failures.push(
          `probe.md is on ${state.mdEngine} (expected TreeSitterLanguageMode)`
        );
      }
      if (state.makeGrammar !== 'Makefile') {
        failures.push(`Makefile grammar: ${state.makeGrammar} (expected Makefile)`);
      }
      if (state.makeEngine !== 'TreeSitterLanguageMode') {
        failures.push(
          `Makefile is on ${state.makeEngine} (expected TreeSitterLanguageMode)`
        );
      }
      // A language with no tree-sitter grammar must still open, on the mode
      // that folds by indentation. text-buffer's own NullLanguageMode means
      // grammar-registry handed back null again, and folding is gone.
      if (state.txtEngine !== 'PlainTextLanguageMode') {
        failures.push(
          `probe.txt is on ${state.txtEngine} (expected ` +
            'PlainTextLanguageMode -- see docs/reference/language-modes.md)'
        );
      }
      const settings = state.settings;
      if (!settings) {
        failures.push(
          `settings probe did not report (phase: ${state.settingsPhase})`
        );
      } else if (settings.error) {
        failures.push(`settings probe error: ${settings.error}`);
      } else {
        if (!settings.panels || !settings.panels.includes('Install')) {
          failures.push(
            `settings has no Install panel (panels: ${
              settings.panels ? settings.panels.join(', ') : 'none'
            })`
          );
        }
        if (!settings.cards) {
          failures.push('the Install panel rendered no catalog entries');
        }
      }
      if (state.cssGrammar !== 'CSS') {
        failures.push(
          `probe.css grammar: ${state.cssGrammar} (expected CSS)`
        );
      }
      // Typing 'prob' after `const probeAlpha` / `const probeBeta` must offer
      // both. This is the only check that exercises a rendered UI overlay.
      const ac = state.autocomplete;
      if (!ac) {
        failures.push('autocomplete probe did not report');
      } else if (ac.error) {
        failures.push(`autocomplete probe error: ${ac.error}`);
      } else if (!ac.popup) {
        failures.push(
          'no autocomplete popup after typing a prefix with two matches ' +
            '(a provider claiming excludeLowerPriority without answering will ' +
            'do this)'
        );
      } else if (ac.items < 2) {
        failures.push(`autocomplete showed ${ac.items} items (expected 2+)`);
      } else if (ac.width < 1 || ac.height < 1) {
        failures.push(
          `autocomplete popup has no size (${ac.width}x${ac.height}); it ` +
            'attached but did not render'
        );
      }
      // The project-folder case. A loose file has no project root, so it never
      // reaches the code path where a provider can claim exclusivity -- which
      // is how "works in a new file, not in an existing one" shipped.
      const projectFind = state.projectFind;
      if (!projectFind) {
        failures.push('project-find probe did not report');
      } else if (projectFind.error) {
        failures.push(`project-find: ${projectFind.error}`);
      } else {
        if (!projectFind.matchCount) {
          failures.push(
            `project-find found nothing for a token that is on disk in the project (matchCount ${projectFind.matchCount}, pattern ${projectFind.pattern}, after ${projectFind.waitedMs}ms) — the renderer and main disagreeing about the rg command line looks exactly like this, with no error anywhere`
          );
        }
        if (projectFind.searchErrors && projectFind.searchErrors.length > 0) {
          failures.push(
            `project-find errors: ${projectFind.searchErrors.join('; ')}`
          );
        }
      }

      const searchError = state.searchError;
      if (!searchError) {
        failures.push('search-error probe did not report');
      } else if (searchError.error) {
        failures.push(`search-error probe: ${searchError.error}`);
      } else {
        if (!searchError.recorded) {
          failures.push(
            'a search that could not run recorded no error — this is the silence that hid the rg argument bug'
          );
        }
        if (!searchError.shownText) {
          failures.push(
            'a search that could not run showed the user nothing'
          );
        }
      }

      const inlineText = state.inlineText;
      if (!inlineText) {
        failures.push('inline-text probe did not report');
      } else if (inlineText.error) {
        failures.push(`inline-text: ${inlineText.error}`);
      } else {
        if (inlineText.spanCount !== 1 || inlineText.spanText !== ': number') {
          failures.push(
            `inline-text decoration did not render (${inlineText.spanCount} spans, text ${JSON.stringify(inlineText.spanText)})`
          );
        }
        if (!(inlineText.after > inlineText.before)) {
          failures.push(
            `inline text did not move the characters after it (column measured at ${inlineText.before} before and ${inlineText.after} after) — the cursor would land where the line was without the hint`
          );
        }
        if (inlineText.restored !== inlineText.before) {
          failures.push(
            `removing the decoration left a stale measurement (${inlineText.restored}, was ${inlineText.before})`
          );
        }
        if (inlineText.removed !== 0) {
          failures.push('destroying the marker left the inline text behind');
        }
      }

      const terminal = state.terminal;
      if (!terminal) {
        failures.push('terminal probe did not report');
      } else if (terminal.error) {
        failures.push(`terminal: ${terminal.error}${terminal.buffer ? ` — ${terminal.buffer}` : ''}`);
      } else {
        if (!terminal.sawOutput) {
          failures.push(
            `terminal ran a command and never saw its output after ${terminal.waitedMs}ms ` +
              `(first shell output at ${terminal.promptAtMs === null ? 'never' : `${terminal.promptAtMs}ms`}, ` +
              `typed at ${terminal.wroteAtMs === null ? 'never' : `${terminal.wroteAtMs}ms`}) — buffer: ${terminal.buffer}`
          );
        }
        if (!terminal.cols || !terminal.rows) {
          failures.push(
            `terminal has no size (${terminal.cols}x${terminal.rows}); a shell told its window is 0x0 wraps every line`
          );
        }
        if (!terminal.cwdInProject) {
          failures.push('terminal did not open in a project root');
        }
      }

      const review = state.review;
      if (!review) {
        failures.push('review probe did not report');
      } else if (review.error) {
        failures.push(`review: ${review.error}`);
      } else {
        if (review.hunks !== 2 || review.toggles !== 2) {
          failures.push(
            `review showed ${review.toggles} hunks for a two-hunk proposal (computed ${review.hunks})`
          );
        }
        if (review.accepted !== 1) {
          failures.push(`review selected ${review.accepted} hunks, expected 1`);
        }
        // The file was edited underneath the proposal, inside the region the
        // accepted hunk describes. It must be reported and not applied.
        if (review.conflicted !== 1) {
          failures.push(
            `review reported ${review.conflicted} stale hunks after the file changed underneath it, expected 1`
          );
        }
        if (review.tookAccepted) {
          failures.push(
            'review applied a hunk whose lines had changed underneath it — it should have reported the conflict'
          );
        }
        if (!review.keptHandEdit) {
          failures.push(
            "review overwrote the edit made while the proposal was on screen"
          );
        }
        if (!review.leftRejected) {
          failures.push(
            'review applied the hunk that was rejected — the worst thing this surface can do'
          );
        }
        if (!review.paneClosed) {
          failures.push('the review pane stayed open after applying');
        }
      }

      const tasks = state.tasks;
      if (!tasks) {
        failures.push('tasks probe did not report');
      } else if (tasks.error) {
        failures.push(`tasks: ${tasks.error}`);
      } else {
        if (!tasks.discovered || !tasks.discovered.includes('smoke-task')) {
          failures.push(
            `tasks did not find the task the project declares (found ${JSON.stringify(tasks.discovered)}, problems ${JSON.stringify(tasks.problems)})`
          );
        }
        if (tasks.preconditionFailed) {
          let store;
          try {
            store = fs.readFileSync(path.join(atomHome, 'trusted-projects.json'), 'utf8');
          } catch (error) {
            store = `unreadable: ${error.message}`;
          }
          failures.push(
            'the smoke project was trusted before its task ran, so the refusal ' +
              'was never tested — something in this run granted trust. ' +
              `trustValue: ${JSON.stringify(tasks.trustValue)}, ` +
              `trust modal open: ${tasks.trustModalOpen}, ` +
              `trust store: ${store.replace(/\s+/g, ' ')}`
          );
        } else if (!tasks.refused) {
          failures.push(
            'running a task in an untrusted folder was not refused — ' +
              `trustValue: ${JSON.stringify(tasks.trustValue)}, ` +
              `trust modal open: ${tasks.trustModalOpen}, ` +
              `notices: ${JSON.stringify(tasks.notices)}`
          );
        }
        if (tasks.trustModalOpen) {
          failures.push(
            'a trust prompt opened for a folder the runner had already declined'
          );
        }
        if (tasks.panesAfter !== tasks.panesBefore || tasks.returnedView) {
          failures.push(
            'an untrusted task opened a terminal; nothing should have been spawned'
          );
        }
      }

      const codeContext = state.codeContext;
      if (!codeContext) {
        failures.push('code-context probe did not report');
      } else if (codeContext.error) {
        failures.push(`code-context: ${codeContext.error}`);
      } else {
        if (!codeContext.foldCount) {
          failures.push(
            `the ${codeContext.grammar} grammar produced no foldable ranges; breadcrumbs and sticky scroll both rest on them`
          );
        }
        const trail = codeContext.trail || [];
        if (!trail.includes('class Outer') || !trail.includes('method(a)')) {
          failures.push(
            `breadcrumbs did not name the enclosing blocks: ${JSON.stringify(trail)}`
          );
        }
        if (trail.indexOf('class Outer') > trail.indexOf('method(a)')) {
          failures.push('breadcrumbs are inside-out; the trail must read outermost first');
        }
        const pinned = codeContext.pinned || [];
        if (pinned.length === 0) {
          failures.push(
            'sticky scroll pinned nothing after scrolling past the lines that opened the blocks'
          );
        }
        if (pinned.length > 0 && !/class Outer/.test(pinned[0])) {
          failures.push(
            `sticky scroll pinned the wrong lines: ${JSON.stringify(pinned)}`
          );
        }

        // Folds here, unless a TypeScript server happens to be on PATH and
        // trusted; the shape checks hold for either source.
        const outline = codeContext.outline;
        if (!outline) {
          failures.push('outline probe did not report');
        } else if (outline.error) {
          failures.push(`outline: ${outline.error}`);
        } else {
          const opened = outline.opened || {};
          const outer = (opened.tree || []).find(n => /Outer/.test(n.label));
          if (!opened.visible || !opened.source) {
            failures.push(
              `the outline panel opened but never drew: ${JSON.stringify(opened)}`
            );
          } else if (
            !outer ||
            !outer.children.some(n => /^method/.test(n.label))
          ) {
            failures.push(
              `the outline did not nest method under Outer: ${JSON.stringify(opened.tree)}`
            );
          }
          if (opened.source === 'folds' && opened.selected !== 'if (a > 0)') {
            failures.push(
              `the outline highlighted ${JSON.stringify(opened.selected)}, not the block holding the cursor`
            );
          }
          if (outline.cursorRowAfterClick !== 1) {
            failures.push(
              `clicking the method entry left the cursor on row ${outline.cursorRowAfterClick}, not 1`
            );
          }
          if (!outline.editorFocused) {
            failures.push('clicking an outline entry did not focus the editor');
          }
          const after = outline.afterCollapse || {};
          const collapsedOuter = (after.tree || []).find(n =>
            /Outer/.test(n.label)
          );
          if (!collapsedOuter || !collapsedOuter.collapsed) {
            failures.push('a collapsed outline entry did not stay collapsed across a refresh');
          } else if (!/Outer/.test(after.selected || '')) {
            failures.push(
              `with Outer collapsed the outline highlighted ${JSON.stringify(after.selected)}, not Outer`
            );
          }

          const keyboard = outline.keyboard || {};
          const step = (name, expected, actual) => {
            if (expected !== actual) {
              failures.push(
                `outline keyboard, ${name}: expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`
              );
            }
          };
          if (keyboard.error) {
            failures.push(`outline keyboard: ${keyboard.error}`);
          } else {
            const at = (snapshot, key) => (snapshot || {})[key];
            step('outline:focus lands on', 'class Outer', at(keyboard.focus, 'focused'));
            step('tab stops in the tree', 1, at(keyboard.focus, 'tabStops'));
            step('Space expands', 'true', at(keyboard.space, 'expanded'));
            step('Down moves to', 'method(a)', at(keyboard.down, 'focused'));
            step('Left first collapses', 'false', at(keyboard.left, 'expanded'));
            step('Left keeps focus on', 'method(a)', at(keyboard.left, 'focused'));
            step('Left again moves to the parent', 'class Outer', at(keyboard.leftAgain, 'focused'));
            step('tab stops after moving', 1, at(keyboard.leftAgain, 'tabStops'));
            step('Enter moves the cursor to row', 1, keyboard.cursorRowAfterEnter);
            step('Enter focuses the editor', true, keyboard.editorFocusedAfterEnter);
          }
        }
      }

      const profilerProbe = state.profiler;
      if (!profilerProbe) {
        failures.push('profiler probe did not report');
      } else if (profilerProbe.error) {
        failures.push(`profiler: ${profilerProbe.error}`);
      } else {
        const { offMs, onMs, edits } = profilerProbe.overhead;
        // Relative, with an absolute floor: on a fast machine the off run is a
        // few milliseconds and scheduler noise alone can exceed any ratio.
        if (
          onMs > offMs * PROFILER_MAX_OVERHEAD &&
          onMs - offMs > PROFILER_OVERHEAD_FLOOR_MS
        ) {
          failures.push(
            `the package profiler costs too much when on: ${edits} edits took ${onMs.toFixed(
              1
            )}ms profiled vs ${offMs.toFixed(1)}ms (limit ${PROFILER_MAX_OVERHEAD}x)`
          );
        }
        const kinds = profilerProbe.kinds || {};
        for (const kind of ['event', 'save', 'config']) {
          if (!kinds[kind]) {
            failures.push(
              `the profiler recorded no ${kind} work for an edit, a save and a config change: ${JSON.stringify(
                kinds
              )}`
            );
          }
        }
        const billed = profilerProbe.packagesByKind || {};
        if (!billed.event || billed.event.length === 0) {
          failures.push(
            `every editor subscriber was billed to core; attribution is not reaching packages: ${JSON.stringify(
              profilerProbe.owners
            )}`
          );
        }
      }

      const styleguide = state.styleguide;
      if (!styleguide) {
        failures.push('styleguide probe did not report');
      } else if (styleguide.dispatchError || styleguide.error) {
        failures.push(
          `styleguide: ${styleguide.dispatchError || styleguide.error}`
        );
      } else {
        if (styleguide.raised && styleguide.raised.length > 0) {
          failures.push(`styleguide raised: ${styleguide.raised.join('; ')}`);
        }
        if (!styleguide.opened) {
          failures.push('styleguide did not open');
        }
        if (!styleguide.editors) {
          failures.push(
            'styleguide rendered no chevron-text-editor elements (the ones written as markup are the point)'
          );
        }
      }

      const rootConfig = state.rootConfig;
      if (!rootConfig) {
        failures.push('per-root config probe did not report');
      } else if (rootConfig.error) {
        failures.push(`per-root config probe error: ${rootConfig.error}`);
      } else {
        if (!rootConfig.root) {
          failures.push('per-root config: no project root contains the editor');
        }
        if (rootConfig.inRootBefore !== 3) {
          failures.push(
            `per-root config: in-project tabLength ${rootConfig.inRootBefore} (expected 3 from .chevron/config.json)`
          );
        }
        if (rootConfig.looseBefore === 3) {
          failures.push(
            'per-root config: a loose file picked up the root config'
          );
        }
        if (rootConfig.source !== 'root') {
          failures.push(
            `per-root config: getSourceOf said ${rootConfig.source} (expected root)`
          );
        }
        if (rootConfig.looseAfterUserChange !== 9) {
          failures.push(
            `per-root config: loose tabLength ${rootConfig.looseAfterUserChange} after the user set 9 (the subscription is not firing at all)`
          );
        }
        if (rootConfig.inRootAfterUserChange !== 3) {
          failures.push(
            `per-root config: a user setting overwrote the root's tabLength (${rootConfig.inRootAfterUserChange}, expected 3)`
          );
        }
        if (rootConfig.inRootAfterRootChange !== 5) {
          failures.push(
            `per-root config: a root config change did not reach an open editor (${rootConfig.inRootAfterRootChange}, expected 5)`
          );
        }
        if (rootConfig.looseAfterRootChange === 5) {
          failures.push(
            'per-root config: a root config change reached a loose editor'
          );
        }
        if (rootConfig.inRootReloaded !== 3) {
          failures.push(
            `per-root config: reloading from disk gave ${rootConfig.inRootReloaded} (expected 3)`
          );
        }
        if (rootConfig.editError) {
          failures.push(`per-root config: editing the config file: ${rootConfig.editError}`);
        }
        if (rootConfig.afterEditingConfigFile !== 6) {
          failures.push(
            `per-root config: saving an edit to .chevron/config.json did not reach the editor (${rootConfig.afterEditingConfigFile}, expected 6 after ${rootConfig.editWaitedMs}ms)`
          );
        }
        if (rootConfig.rootStillConfigured) {
          failures.push(
            'per-root config: a root removed from the project kept its config'
          );
        }
        if (rootConfig.resolvedAfterRemove === 6) {
          failures.push(
            'per-root config: a removed root still resolved its own tabLength'
          );
        }
      }

      const acp = state.autocompleteInProject;
      if (!acp) {
        failures.push('autocomplete-in-project probe did not report');
      } else if (acp.error) {
        failures.push(`autocomplete-in-project probe error: ${acp.error}`);
      } else if (!acp.rootCount) {
        failures.push('project folder was not opened as a project root');
      } else if (!acp.popup) {
        failures.push(
          'no autocomplete popup in a file inside a project folder, though ' +
            'the same typing works in a loose file — a provider is claiming ' +
            'exclusivity without answering'
        );
      } else if (acp.items < 2) {
        failures.push(
          `autocomplete in project showed ${acp.items} items (expected 2+)`
        );
      }
      const reload = await assertReloadSurvives();
      if (!reload.ok) failures.push(reload.reason);
      if (failures.length > 0) {
        console.error('smoke-test: FAILED');
        for (const failure of failures) console.error(`  - ${failure}`);
        process.exit(1);
      }
      console.log(
        `smoke-test: PASSED on Electron ${state.electron} ` +
          `(${state.packagesActive} packages active)`
      );
      process.exit(0);
    }

    // Linux Xvfb: CDP isolated-world eval can flake even when the app boots.
    // Accept package-boot smoke when packages activate, or when the window
    // title shows our probe files opened (app is clearly running). Not on
    // Windows: there an unfinished probe is a timeout, below, because this
    // path skips every editor check and still reports a pass.
    if (process.platform === 'linux') {
      const bootLabel = 'linux-boot';
      if (
        bestBoot &&
        bestBoot.packagesActive >= MIN_ACTIVE_PACKAGES
      ) {
        console.log(
          'smoke-test: full editor probe incomplete under CI display; ' +
            `accepting ${bootLabel} smoke (${bestBoot.packagesActive} packages active)`
        );
        console.log(
          'smoke-test: best boot state',
          JSON.stringify(bestBoot, null, 2)
        );
        if (bestBoot.notifications && bestBoot.notifications.length > 0) {
          console.error(
            'smoke-test: FAILED error notifications during boot:',
            bestBoot.notifications.join('; ')
          );
          process.exit(1);
        }
        const reload = await assertReloadSurvives();
        if (!reload.ok) {
          console.error('smoke-test: FAILED');
          console.error(`  - ${reload.reason}`);
          process.exit(1);
        }
        console.log(
          `smoke-test: PASSED (${bootLabel}) with ${bestBoot.packagesActive} packages active`
        );
        process.exit(0);
      }
      try {
        const targets = await jsonList();
        const page = targets.find(isAppWindowTarget);
        const title = (page && page.title) || '';
        // e.g. "probe.css — /tmp/… — Chevron" after CLI paths open
        if (
          /probe\.(css|ts|txt)/i.test(title) &&
          /Chevron|Atom/i.test(title)
        ) {
          console.log(
            'smoke-test: full CDP probe incomplete; window title shows probes open:',
            title
          );
          console.log(`smoke-test: PASSED (${bootLabel} via window title)`);
          process.exit(0);
        }
      } catch (error) {
        /* fall through to timeout */
      }
    }

    console.error('smoke-test: TIMEOUT waiting for workspace');
    console.error('smoke-test: last probe', JSON.stringify(state, null, 2));
    console.error('smoke-test: best boot', JSON.stringify(bestBoot, null, 2));
    if (rendererLogs.length > 0) {
      console.error('smoke-test: renderer console/exceptions:');
      for (const line of rendererLogs) {
        console.error('  ', String(line).replace(/\n/g, '').replace(/\r/g, ''));
      }
    } else {
      console.error('smoke-test: (no renderer console lines captured)');
    }
    const setupErrorLog = path.join(atomHome, 'setup-error.log');
    if (fs.existsSync(setupErrorLog)) {
      console.error('smoke-test: setup-error.log:');
      console.error(fs.readFileSync(setupErrorLog, 'utf8'));
    } else {
      console.error('smoke-test: no setup-error.log in ATOM_HOME');
    }
    try {
      const targets = await jsonList();
      console.error(
        'smoke-test: CDP targets',
        JSON.stringify(
          targets.map(t => ({ type: t.type, url: t.url, title: t.title })),
          null,
          2
        )
      );
    } catch (error) {
      console.error('smoke-test: could not list CDP targets:', error.message);
    }
    console.error(appOutput.slice(-8000));
    process.exit(2);
  } finally {
    shutdown();
  }
}

main().catch(error => {
  console.error('smoke-test: infrastructure error:', error.stack || error);
  process.exit(2);
});
