# Changelog

All notable changes to **Chevron** are documented in this file.

Chevron is a modernised fork of [Atom](https://github.com/atom/atom). Historical Atom releases are archived at the upstream project; this log covers Chevron only.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Added

- **The Windows installer puts `chevron` and `cpm` on PATH**, and the uninstaller takes them off. They are in a `bin` folder beside `chevron.exe`, which someone using the zip can add to PATH.

### Changed

- **CI builds and tests Windows x64 again.** A `windows-2025` job runs bootstrap, build, the smoke test and Playwright on every code change, and the weekly no-cache build covers Windows too. Linux and Windows take their test lists from `script/ci/run-tests.js`, so a check cannot be left out on one of them. The Windows job also builds the installer, then installs, updates, reinstalls and uninstalls Chevron with it. It updates a published v1.6.0 to the new build too. On Windows, a smoke test that never reaches the editor checks is a failure. Releases are still Linux x64 only.
- **Windows builds use Electron's stock V8 snapshot**, as Linux and macOS builds do. `electron-link` cannot parse newer class syntax in the app, so the build failed after packaging. `CHEVRON_FORCE_MKSNAPSHOT=1` retries.

### Fixed

- **Chevron builds on Windows again, including with Visual Studio 2026.** Bootstrap uses the `node-gyp` that `script/` pins and works with Node under `C:\Program Files`. Build scripts no longer pass Windows separators to `glob`, which reads them as escapes and matched nothing.
- **A Windows build can search a project and compile a user stylesheet.** ripgrep, dugite's git and the workers are unpacked from `app.asar`, and the base Less variables ship as Less.
- **Breakpoints stop in a folder with `~`, `[` or `]` in its path.** Node writes those characters in a script's URL in two ways, and the JavaScript debugger only looked for one.
- **The Windows command-line launchers work.** Opening a file or folder ran a `node.exe` that Chevron no longer ships, `cpm` looked for Chevron in the wrong folder and fell back to the computer's own Node, and `--wait` closed the Command Prompt it ran in. From Git Bash, a file name with a space failed if the install folder had one too.
- **Restart and Install Update installs without questions on Windows.** It opened the setup wizard, which asked who to install Chevron for and waited for Finish. Now it installs silently and starts Chevron again. Copies of 1.6.0 and earlier still show the wizard when they are updated that way, but not when they are updated by quitting.
- **A failed `cpm` command is reported as failed on Windows.** It always exited 0, so settings showed a failed uninstall as done.

## [1.7.0] — 2026-11-10

### Added

- **An agent tool call asks before it runs.** `chevron.agent.requestTool` opens a modal in the same shape as the workspace-trust prompt. **Don't allow** is focused, so Enter denies, and Cancel denies. The choice lasts for this session only. A granted read is recorded with the reason, and **Agent: Show Context** opens that list. There is no agent client yet. `docs/reference/agent-session.md`.
- **Minimap, JavaScript debugger, SSH editing, and settings export.** The minimap sits on the right of an editor; click it to scroll. **Debug: Start / Continue** runs the current JavaScript file, stops on breakpoints (`F9`), and steps with **Step Over**. **File: Open Remote File** reads and saves `user@host:/absolute/path` over SSH. **Packages: Export Settings** writes config, keymap, snippets, stylesheet, and init to a JSON file, leaving tokens and passwords out.
- **Quick-fix lightbulb, format on save toggle, coloured brackets, saved workspaces, and local file history.** A diagnostic line shows a lightbulb in the gutter; clicking it runs code actions (`Ctrl-.` still does). **Language Server: Toggle Format on Save** flips `lsp.formatOnSave`. Nested `()[]{}` are coloured by depth when `bracket-matcher.colorBrackets` is on. **File: Save Workspace** writes a `.chevron-workspace` file of the open folders, and **Open Workspace** restores them. Each save keeps the previous text under `$CHEVRON_HOME/local-history`, and **Restore Previous Version** puts it back. The text editor is exposed to assistive technology as a multiline text box.

### Fixed

- **Clicking a diagnostic marker applies the quick fix.** The orange dot stays out of the line-number box, so those digits stay aligned. The click asks for code actions on that diagnostic, and a TypeScript quick fix is applied from the edit on its command.
- **The GitHub tab stops spinning when the keychain never answers.** A secret lookup that hangs used to leave the tab loading. The lookup gives up, and a repository fetch that throws is shown instead of spinning.
- **The minimap keeps a fixed line size and does not move the caret.** A short file is no longer stretched to the editor height. The thumbnail uses a 3px line until the file is long enough to shrink, paints tokens by scope, and a click only scrolls.
- **Opening an editor no longer fails because the constructor set attributes.** The custom-element polyfill rejects a constructed element that already has attributes, which left the editor blank. The role and tabindex are set after construction.
- **A commit diff shows its line numbers, and Create Issue from a bundled package opens Chevron.** The gutter picks each region by its layer name, so a packaged build can paint the numbers. A missing number is left blank. **Create Issue** on a bundled package files against `builtbygio/chevron`.
- **Inline blame is quieter, and a commit that cannot be opened stops spinning.** Hovering the annotation waits, then shows one short line: the date and a short commit id. The line itself still shows the author and the summary. A missing commit, a worker error, or a load that runs long says it could not be opened, with a retry.
- **Security findings in the editor, the build scripts, and the package manager.** Hover text is stripped by scanning for tags instead of a tag regular expression. Snippet copy and settings lists escape backslashes before the character they quote. A GitHub token is cached under scrypt instead of md5. Shell commands in the build take an argument list. The Debian staging directory is a private temp directory. Transitive `minimatch` 9 and 10 and `glob` 13 are pinned to the patched releases.
- **Package bundles keep `glob` as a real require.** The CJS shim finds `glob-core` from its own directory. Inlining that lookup into a package bundle pointed it at the bundle instead.
- **A packaged build can copy scoped packages, and the TypeScript server can start.** `@atom/watcher` and the other scoped installs are symlinks. Copying the relative link into `out/` left it dangling, and the build died while creating nested modules through it. The language server was then pointed at `tsserver.js` inside `app.asar`. It is a separate Node process, so that path is not a directory and the server exited on initialize. Paths inside the archive are no longer passed to it. The optional package's own TypeScript is used instead.

### Changed

- **Nested bracket colours stay off unless the setting is on.** `bracket-matcher.colorBrackets` defaults to false. The pair around the cursor is still highlighted.

- **The optional TypeScript language server is 6.0.3.** `chevron-lsp-typescript` still depends on TypeScript 6, because the server launches `typescript/lib/tsserver.js`. It needs Node `>=22.22.2`. The app's TypeScript pin is unchanged.

- **Build-script Prettier is 3.9.10.** `eslint-plugin-prettier` is 5.5.7, which is the plugin that can load it. `prettier/prettier` stays off, so lint does not reformat the tree.

- **Build-script ESLint is 10.14.0.** Flat config replaces `.eslintrc.json`. `neostandard` 0.14.1 supplies the standard rules ESLint 10 can load, and `eslint-config-prettier` is 10.1.8. `prettier/prettier` stays off. The same `n` and `promise` rules that were off stay off, including the stylistic class-member rule.

- **mocha is 12.0.3.** The package is ESM. The main-process runner uses the default export. The glob shim now publishes `hasMagic` and `glob` as named exports so mocha's `import * as glob` still sees them.

- **sinon is 22.1.0.** `createSandbox`, `stub`, `spy`, `restore`, `callsFake`, and `yields` stay on the same object. The package is still `require`d from CommonJS.

- **chai is 6.3.0.** Still `require`s from CommonJS. Watcher uses `chai-as-promised` 8 and unwraps its default export. Superstring's dev pin matches.

- **dugite is 3.3.2.** Git commands call the `exec` export. `GitProcess` is gone. A null `stdin` is omitted so dugite does not write it. The 1.110 `got` patch is retired: dugite 3 already downloads git with Node `https`. `whats-my-line` gets the same one-line call change. Embedded git is still `dugite/git`.

- **Product `glob` is 14 through a CJS shim.** `vendor/glob-cjs` is callable, has `.sync`, and supports `util.promisify`, which is what `rimraf` and `fs-plus` still do. Script and cpm already depend on glob 14 directly and are not overridden.

- **Build-script `node-gyp` is 13 and `minidump` is 0.26.1.** Symbol dumping still calls `dumpSymbol`. The 0.26 package is ESM and already ships `dump_syms` for linux-x64. Script install ignores lifecycle scripts, because minidump's preinstall runs `yarn submodule`, then runs the esbuild, minidump, and mksnapshot install steps itself.

- **Retired leftover package pins.** Recovery copies and GitHub discard history create directories with `fs.promises.mkdir` and `fs-extra.ensureDir`. `chart.js` and settings-view `hosted-git-info` had no call sites. `jasmine-reporters` is 2.5.2; the JUnit reporter takes the version 2 options object and uses `useFullTestName`.

- **App `normalize-package-data` is 9.0.0.** Same major as the build scripts. Package activation still calls it with the metadata object only, so warnings stay silent.

- **GitHub and watcher use `fs-extra` 11.4.1.** Same major as the build scripts. The extension installer checks `pathExists` (`exists` is gone). The watcher fixture cleanup no longer passes `maxBusyTries`, which `remove` no longer accepts.

- **Patch pins.** `marked` 18.1.3. Watcher and the test update server override `semver@7` to 7.8.6, matching the rest of the tree.

- **ESLint plugins.** `eslint-plugin-n` 18.5.0 and `eslint-plugin-promise` 7.3.0. ESLint stays 9, and `.eslintrc.json` stays in use. `eslint-config-standard` 17 still declares older peers, so script install keeps `--legacy-peer-deps`.

- **The dependency-update script uses Node's `fetch`.** The direct `node-fetch` 2 dependency is gone. Nested `node-fetch@2` stays pinned at 2.7.0. The unused direct `mkdirp` 0.5.1 pin is gone too; the build scripts already call `fs-extra`'s `mkdirpSync`.

- **Build-script terser is 5.51.2.** `minify()` is async, so the snapshot generator and the bisect tool call `minify_sync` with the same keep-names options.

- **Build-script stylelint is 18.0.0.** `stylelint-config-standard` is 41. Stylelint 18 removed `declaration-block-single-line-max-declarations`. The new `value-no-invalid` and `selector-no-invalid` rules stay off because they flag LESS variables, functions, and mixins. LESS still uses `postcss-less`.

- **Electron packaging tools.** `@electron/packager` 20.3.0, `@electron/osx-sign` 2.7.2, `@electron/fuses` 2.1.3, `@electron/universal` 3.0.6. The build script calls the named `packager` export and macOS signing calls `sign`. `derefSymlinks` stays off and the asar unpack globs stay explicit, so the Linux `Chevron-linux-<arch>` layout is unchanged. Packager 20's copy stores symlink targets as absolute paths; those that still point at the source tree are rewritten to relative links inside the copy so dugite's git helpers survive asar.

- **Electron is 45.2.2.** New major. Natives rebuild for the 45 ABI, and `electron-mksnapshot` moves with it. The sandboxed-preload removal of `Buffer`, `setImmediate`, and the `events` / `timers` / `url` shims does not apply to the editor window: that preload stays `sandbox: false`. The native rebuild copies nan 2.30.0 next to superstring and watcher; 2.28 still calls `SetPrototypeV2` and the void setter callbacks that V8 15.3 removed.

- **Patch pins.** `minimatch` 11.0.4 through the CJS shim, `resolve` 1.22.14, and `semver` 7.8.6 on the app, script, and cpm trees. Nested `semver` 4, 5, and 6 stay on their patched overrides.

- **GitHub package is on React 19.3.1.** `react-select` 5.10.2 and `react-tabs` 6.1.1. The co-author field and repository owner picker use the public select props (`isMulti`, `getOptionLabel`, `formatOptionLabel`). Keybindings dispatch real key events to the input. Markdown link commands attach to the view's existing ref. `ReactDOM.findDOMNode` and the unused string ref on the changed-files button are gone. React 19 rejects string refs. The installer exclude for `less/dist` is anchored at `node_modules/less` so it no longer drops `@emotion/unitless/dist`.

- **Build-script majors.** `7zip-bin` 5.2.0, `normalize-package-data` 9.0.0, `passwd-user` 4.0.0, `nock` 15.0.5. Tilde expansion uses `passwdUserSync` and `homeDirectory`. The dependency-update spec calls nock's ESM default export.

- **Build-script majors.** `fs-extra` 11.4.1, `semver` 7.8.5, `@octokit/request` 10.0.16. Copy, version compare, and the dependency-update request helper keep the same call shape. Nested `semver` 5 and 6 stay on their patched overrides.

- **Electron is 44.10.1.** New major: natives rebuild for the 44 ABI, and `electron-mksnapshot` moves with it. Clipboard reads and writes are promises and the module is gone from the renderer, so the main process keeps a synchronous cache (`clipboard.selection` on Linux) and the editor reads that over the existing clipboard IPC. macOS 12 is no longer supported by this Electron line.

- **`marked` is 18.1.2.** Still `require`s as CJS (`marked.parse`). Settings descriptions read the HTML token's `text` (marked 9+ no longer passes a string). Markdown preview task lists keep the `task-list-item` class from the list-item token.

- **`minimatch` 11 (CJS-callable shim) and script/cpm `glob` 14.** Clears Dependabot mediums on `minimatch` (<11.0.1). `vendor/minimatch-cjs` re-exports minimatch 11 as a callable function with `.Minimatch` (what `glob@7` under `rimraf`/`fs-plus` still expects). Script/cpm take `glob` 14.0.3 for their own code; the product tree stays on `glob` 7. Script leaves nested `minimatch` alone so `npm ci`/`node-gyp` keep working; product uses the shim via pnpm. Nested product `glob` 10 (mocha) waits on a mocha follow-up.

- **Small dependency majors.** `dedent` 1, `color` 5, `focus-trap` 8, `yargs` 18, `postcss-selector-parser` 7, `iconv-lite` 0.7, `jschardet` 4, `node-emoji` 2, `pegjs` 0.10, `multi-integer-range` 6, cpm `commander` 15. `Color.parse` unwraps `color`'s ESM default; spell-check uses `MultiRange#append([[start, end]])`; CLI and build scripts call `yargs(process.argv.slice(2))` and wrap to `process.stdout.columns` (yargs 18 dropped the singleton API and `terminalWidth`); pegjs call sites use `generate` (renamed from `buildParser`).

- **Electron is 43.8.6.** Same 43.x ABI as 43.7.9; Chromium/security backports on the 43 line. `electron-mksnapshot` moves with it.

- **Easy dependency pin raises.** App/workspace: `electron-updater`, `less-cache`, `postcss`, `resolve`, `temp`, `nan`, `shell-quote`, `bytes`, `classnames`, `prop-types`, `tinycolor2`, `debug@4`, `pyright`, `tree-sitter-clojure-orchard`, watcher eslint plugins. Script: `electron-builder` 26.18, Playwright 1.64, `@electron/notarize`, `@electron-internal/extract-zip`, `colors` 1.4.0.

- **Linux releases ship the AppImage only.** CI no longer builds `.deb`, `.rpm`, or `.tar.gz`; tag releases attach `chevron-<version>-x64.AppImage`. Optional local `--create-debian-package` / `--create-rpm-package` flags remain.

- **Code scanning alerts closed for re-analysis.** Config settings copies skip prototype keys; Windows `BufferedProcess` uses a fixed `cmd.exe` path; tooltip HTML goes through a top-level DOMPurify; the local Squirrel test server uses `express-rate-limit` and `sendFile({ root })`. A `codeql.yml` workflow runs on master/PRs so alerts refresh.

- **`@vscode/ripgrep` is 1.18.0.** Find-in-project and fuzzy-finder resolve the binary through `src/main-process/resolve-rg-path.js` (also on `require('chevron')`): prefer `@vscode/ripgrep-<platform>-<arch>/bin/rg`, fall back to the wrapper `rgPath`, then rewrite `app.asar` → `app.asar.unpacked`. Asar unpack covers both layouts. `ensure-ripgrep` uses the resolver first; the old postinstall/GitHub fallback remains for 1.15 trees. Ships ripgrep 15.

- **CI and releases are Linux x64 only.** The macOS, universal-merge, and Windows build jobs are gone; tag releases publish the AppImage. Weekly no-cache CI is Linux-only too.

- **In-range dependency bumps.** Build-script `7zip-bin` is 4.1.0, `prettier` is 1.19.1, and `ws` is 8.22.1. `cpm` takes `@electron/rebuild` 4.2.1, `@npmcli/arborist` 10.0.4, `fs-extra` 11.4.1, and `pacote` 22.0.1.

- **Deprecated packages removed.** Unused `devtron` is gone. Spec-only `fstream` and `wrench` are replaced with `fs-plus` / small helpers. `autocomplete-plus` sorts with native stable `Array#sort` instead of the deprecated `stable` package. The `fstream` overrides go with it.

## [1.6.0] — 2026-10-29

### Added

- **A task pane keeps the tail of its output across a reload.** The shell itself is gone with the window. The pane comes back named for the task, with the last 16KB of what that run printed, and a new shell in the same directory. The command is not run again.

- **`require('chevron')` exposes popup menus and utility workers.** `Menu`, `MenuItem` and `openUtilityWorkerWindow` come from the package API in the renderer, so owned packages do not go through `electron.remote` for those.

### Fixed

- **GitHub git workers load from an AppImage.** The utility-worker allowlist was the `app.asar` directory. The GitHub package correctly points `renderer.html` at the sibling `app.asar.unpacked` tree, so every window logged `rejected loadURL` and the git worker never received `init`. That unpacked tree is now part of the app root. Paths that escape it are still refused.

- **Opening a Markdown or JSON file no longer claims there is no language server when one is already installed.** Core discovers `chevron-lsp-markdown` (harper-ls) and `chevron-lsp-json` under `$CHEVRON_HOME/packages` the same way it already finds TypeScript, Python and clangd, instead of waiting on a late `consumeLsp` registration. The "no language server" toast is also deferred briefly so a registration that arrives after the first editor sweep can cancel it. Idle server shutdown no longer posts a notification.

- **Build-script Dependabot highs from pins and overrides are reduced.** `lodash.template` is 4.18.1, `terser` is 4.8.1 (same sync minify API as before), `brace-expansion@2` is 2.1.7, and `http-cache-semantics` is 4.3.0.

- **Build-script `cheerio` is 1.2.0.** Clears the old `css-select` / `nth-check` highs; JUnit post-processing uses cheerio's `xml: true` load option.

- **Build-script drops `npm-check`, `season`, and `legal-eagle`.** Outdated-dep checks use `npm outdated`; LICENSE bundling uses `license-checker-rseidelsohn`; the unused `season` pin is gone.

- **Build-script stylelint is 17.x.** `stylelint-config-standard` is 40 and LESS uses `postcss-less`, clearing the old flatted / flat-cache / remark / trim highs from stylelint 9. Unused `klaw-sync` is removed so braces / micromatch go with it. Bootstrap-style `//**` comments in `static/chevron-ui` become `// **` so postcss-less can parse them.

- **Build-script `extract-zip` is the Electron-hardened fork.** An override points `@electron/packager` and `electron-mksnapshot` at a small CJS shim over `@electron-internal/extract-zip`, clearing the remaining extract-zip highs. Script Node engines are `>=22.12.0` to match that native module (CI already uses Node 24). Bundled `LICENSE.md` paths are repo-relative and the universal merge equalises that file across arch builds, so `@electron/universal` no longer fails on a SHA mismatch.

- **Build-script Dependabot moderates are cleared.** Unused `webdriverio` (and its `request` / `tough-cookie` / `uuid` tree) is gone. `yargs` is 17.7.3, `@octokit/request` is 9.2.4, and the `ip-address` override is 10.7.5.

- **Product-tree Dependabot leftovers are patched.** `brace-expansion@2` is 2.1.7 and `postcss-selector-parser` is 6.1.5.

- **Linux RPM packaging works on Ubuntu 26 / rpm 4.20+.** `%install` in `atom.spec.in` copies from `%{_topdir}/BUILD/...` instead of relative paths, so rpmbuild’s isolated `BUILD/<name>-<version>-build` cwd no longer misses the staged app.

- **`./script/test` parses again under yargs 17.** Option-level `conflicts` between `--skip-main` and `--core-main` treated both `default: false` flags as set. Mutual exclusion is checked only when both are true, and `--skip-main` is wired through to suite selection.

- **Watcher’s `shell-quote` override matches its direct pin (1.11.0).** Windows was failing the `@atom/watcher` rebuild with `EOVERRIDE`. The redundant root `dugite>tar` override key is gone too; nested `dugite.tar` stays, so license-checker can parse `package.json` overrides.

- **Runtime and tool-tree Dependabot criticals are patched.** `dompurify` is 3.4.17 and `shell-quote` is 1.11.0 in the product tree. `cpm` and the update-server lockfiles audit clean. Build-script `simple-git` is 4.x so `@simple-git/argv-parser` is patched, and `electron-mksnapshot` stays on 43.7.9 with the app Electron. A leftover `packages/about/package-lock.json` is gone.

- **The window-event-handler spec constructs the handler with `chevron`.** The rename left `atomEnvironment: atom`. With `window.atom` gone, every example in that file threw `ReferenceError`, and nightly `core-render-2` failed on it.

- **The portable-home spec no longer loses to the suite's launch environment.** `app.getPath` yields, and the spec window writes the launch `ATOM_HOME` (the suite's temp directory) on that turn. The example now sets the env it cares about after that write, in the same turn as `setAtomHome`. Nightly `core-render-1` was failing on this since the getter became a promise.

- **HTML autocompletion no longer throws.** `autocomplete-html` called `node.isMissing()`, and tree-sitter 0.25 makes that a boolean, so asking for a suggestion threw and the list stayed empty. Its specs are restored from atom v0.8.8, and `whitespace`'s from v0.37.8. The restore script was choosing those tags with a string compare, which treats `0.37.8` as newer than `0.37.10` and landed on an older CoffeeScript tag.

### Changed

- **The github package no longer uses `electron.remote`.** Staging, conflict, review and issueish menus take `Menu` / `MenuItem` from `require('chevron')`, git workers open through `openUtilityWorkerWindow`, and headless detection uses `chevron.getCurrentWindow().isVisible()`. `remote-compat` remains the implementation behind those exports and the preload `electron.remote` assignment.

- **OS appearance no longer uses a `nativeTheme` sendSync pull.** Window `loadSettings` carries `nativeTheme.shouldUseDarkColors`, and later changes still arrive on `chevron:did-change-native-theme`. The unused `chevron:utility-worker-enabled-sync` channel is gone too. Clipboard, sync confirm, boot settings and FS IPC stay synchronous.

- **The remaining first-party Atom names in the editor are Chevron names.** Notifications use `chevron-notification` and `chevron-notifications`. The GitHub editor wrappers live in `lib/chevron`. The base sheet is `static/chevron.less`, the component library is `static/chevron-ui`, and a theme's `styles/ui.less` replaces `styles/atom.less`. Stylesheets scoped to the editor are named `*.chevron-text-editor.less`, which is the context the editor asks for. `atom-select-list`, `atom-keymap`, and the `AtomEnvironments` IndexedDB name are unchanged. The macOS `NSPrincipalClass` stays `AtomApplication`.

- **The core classes and workspace elements use Chevron names.** `AtomEnvironment`, `AtomApplication` and `AtomWindow` are `ChevronEnvironment`, `ChevronApplication` and `ChevronWindow`. The workspace elements (`atom-workspace`, `atom-text-editor`, `atom-pane`, and the panel, overlay and styles tags) are `chevron-*`. Specs and bundled packages call `chevron.*`; the Jasmine runner no longer sets `window.atom`. `atom-keymap` and `atom-select-list` are unchanged, and saved window state still uses the `AtomEnvironments` store key.

- **`remote-compat` no longer keeps a synchronous copy of the getters that already had `invoke`.** Display size, user defaults, the Windows jump list, the beep, `app.getPath`, `app.getVersion` and protocol-client registration return promises, and the `sendSync` twins for those channels are gone. Clipboard reads, the synchronous confirm dialog, and boot settings stay synchronous.

- **The git worker and `isVisible()` no longer use `sendSync`.** Opening a worker, loading its URL, asking whether it is destroyed, and destroying it return promises, and so does `getCurrentWindow().isVisible()`. GitHub awaits those. The rest of the window proxy stays synchronous, because size, position, fullscreen and the menu bar are still read on the same turn. Clipboard, confirm, boot settings and the filesystem IPC are unchanged.

- **Core specs no longer use Jasmine 1.3's `runs()` / `waitsFor()`.** They await. The spec clock is faked, so a converted spec turns the real clock back on before it polls, and `conditionPromise` takes an optional timeout. `workspace` keeps its one-millisecond service-consumer wait on the spec clock, because some examples advance that clock. `project` waits that millisecond on the real clock.

- **Linux releases are x64, with an AppImage beside the packages.** The arm64 CI job is gone, so a release no longer carries the arm64 deb, the aarch64 rpm, or `chevron-arm64.tar.gz`. The x64 deb, rpm and tar stay, and `script/build --create-appimage` adds `chevron-<version>-x64.AppImage`. Linux still updates from the Releases page. `docs/reference/auto-update.md`.

## [1.5.0] — 2026-10-18

### Added

- **Large-file mode (#428).** A file of at least `core.largeFileModeThreshold` megabytes (5 by default, 0 turns it off) opens as plain text and is never parsed. It has no syntax highlighting and no folds, and no language server is started for it. Breadcrumbs, sticky scroll, bracket matching, spell check, git diff markers and inlay hints leave it alone, and find-in-buffer searches on Enter instead of as you type. A "Large file" badge in the status bar says so, and clicking it, or `editor:enable-full-features`, switches everything back on without reopening the file. Choosing a grammar for the file does the same. The mode survives a reload. The confirm dialog above `core.warnOnLargeFileLimit` is unchanged. Packages can check `TextEditor#isLargeFileMode()`, or wrap the code that starts watching an editor in `TextEditor#whenFullFeatures(callback)`, which runs now or once the editor leaves the mode.

- **Go to implementation, go to type definition, and highlighted symbol uses (#426).**
  - `chevron-lsp:go-to-implementation` (`Ctrl-F12`) and `chevron-lsp:go-to-type-definition` (`Ctrl-Shift-F12`) ask the language server for `textDocument/implementation` and `textDocument/typeDefinition`. One result opens directly, and several open the same list as go to definition.
  - Both commands exist on an editor only while its server advertises them. The command palette, the editor's context menu and the keybinding leave them out otherwise, instead of offering a command that can only do nothing.
  - The uses of the symbol under the cursor in the same file are highlighted through `textDocument/documentHighlight`, with writes outlined. Highlights follow the cursor after a short pause without clearing in between, clear on the first keystroke, and return once typing stops. Turn them off with `lsp.documentHighlights`.
  - utf-8 servers get byte offsets and their answers are converted back.
  - Packages get `chevron.lsp.implementationAtCursor`, `typeDefinitionAtCursor`, `documentHighlightsAt` and the matching `serves*` checks. `src/lsp/README.md`.

- **EditorConfig (#425).** A new bundled `editorconfig` package applies a repository's `.editorconfig` to each file: `indent_style`, `indent_size` and `tab_width` set soft tabs and tab length, `charset` sets the encoding (`utf-8`, `latin1`, `utf-16be`, `utf-16le`), `max_line_length` sets the preferred line length, and `end_of_line` sets the line ending new lines get. On save, whitespace follows `trim_trailing_whitespace` and `insert_final_newline`, and a file with no line endings yet starts with the `end_of_line` one in the status bar. Each file reads its own chain of `.editorconfig` files, so every root of a multi-root project gets its own rules. EditorConfig beats the user's settings and the defaults; a project's own `.chevron/config.json` still beats it, setting by setting, and whitespace now reads that file on save, where before it read user config only. Saving an `.editorconfig`, or changing one on disk inside a project, re-applies it to open editors. An "EditorConfig" status-bar tile shows while the active file has properties from one: its tooltip lists them, and clicking opens the nearest file. Turn it off with `editorconfig.enabled`. Packages can supply editor settings the same way through the new `chevron.textEditors.addSettingsProvider`. `docs/reference/config-precedence.md`.

- **Inline git blame (#424).** The cursor's line ends with who last changed it, when and the commit summary, in faint text: `Gio, 3 days ago · Fix soft wrap at EOL`. A line in no commit says "Not committed yet", including lines typed but not saved. Hovering shows the full commit (summary, author and email, date, sha), and clicking opens it in the commit view without moving the cursor. Only the cursor's line is annotated, after a short pause, so holding an arrow key does not blame every line it passes. Blame runs through the GitHub package's git workers, off the UI thread, and is cached per file until the file changes or HEAD moves. Files with more than 20,000 lines are skipped, as are files outside a repository. Turn it off with `github.inlineBlame` or Packages › GitHub › Toggle Inline Blame (`github:toggle-inline-blame`).

- **What each package costs after it activates, in timecop (#430).** Timecop has a new Session panel with Start, Stop and Reset. While it runs, the panel shows a row per package and kind of work, with count, total, p50, p95 and max. The kinds are commands, editor and workspace events, save hooks, config change listeners, decorations, blocking IPC, and time spent waiting on a language server. The loading and activation panels explain a slow startup; this explains slow typing. The `package-profiler:start` / `stop` / `report` commands still work, and the report now lists the new kinds. Save hooks are timed whoever subscribes, since packages reach the buffer directly. An async will-save counts until it settles, because the save waits for it. Language server waits are billed to the package that asked and are not counted in the totals, since they are latency rather than main-thread time. Work is now billed to the package that subscribed. Before, a subscription made through a core method such as `TextEditor#onDidChange` was billed to core, which was nearly all of them. Profiling stays off by default and costs one boolean check per call while off. The smoke test now fails if profiled edits take more than 1.5 times as long as unprofiled ones. Packages can read the profiler as `chevron.packageProfiler`.

- **A project's settings wait for trust, packages read them, and you can see where a value came from (#431).** A project root's `.chevron/config.json` can still change editor, whitespace, file encoding and line-ending settings on its own. Anything else it sets, such as `lsp.servers`, `lsp.formatOnSave`, `terminal.*`, the rest of `core.*` or any package's settings, applies only once you trust the project. That is the same trust language servers and tasks use, so cloning a repository and opening it cannot change how Chevron runs things. When a project's config sets something that is waiting, Chevron says so once per session, names the settings, and offers the trust prompt. Trusting applies them straight away, in every window, with no reload, and untrusting holds them back again. **Chevron Lsp: Trust Project** and **Untrust Project** now act on the active file's project folder rather than always the first one. `whitespace` and LSP format-on-save now honour a project's settings; before, they read only your own config. New **Config: Show Effective Settings** (`config:show-effective-settings`) lists the active file's editor, whitespace, encoding and line-ending settings, plus anything its project sets, each with its value and where it came from: the project, your config, or the default. Settings waiting for trust are listed separately. For packages: `config.getSourceOf` reports `withheldBy` when the project's value is waiting for trust, and there are new `config.getWithheldRootKeys(root)` and `chevron.lsp.requestTrustPrompt(root)`. `docs/reference/config-precedence.md`, "Trust".

- **Outline panel (#427).** View › Toggle Outline (`outline:toggle`) opens the active file's structure as a tree in the right dock. It follows the cursor, highlighting the entry that holds it, and clicking an entry moves the cursor there, centres the line and focuses the editor. Entries collapse and expand, and stay that way while the file is edited. Symbols come from the language server when one owns the file. Otherwise the outline uses the grammar's folds, the same ones breadcrumbs uses, so a file with no server still has an outline. The panel does no work while it is hidden, and it comes back after a restart if it was open. Packages can get the same nested symbols from the new `chevron.lsp.documentSymbolTreeAt(editor)`. `docs/reference/code-context.md`.

- **The outline works from the keyboard (#427).** The tree is one tab stop with a roving `tabIndex`, and each entry reports `aria-selected` and `aria-expanded`. Up and Down move between visible entries. Right expands, or goes to the first child. Left collapses, or goes to the parent. Enter goes to the entry as a click does, and Space expands or collapses it. New `outline:focus` command, with no default keybinding. The outline also swaps folds for symbols when the file's language server finishes starting, through the new `chevron.lsp.onDidStartServer`, which fires after `initialize` rather than on spawn and can be subscribed to before the client activates. A file too large for the fold fallback, with no server, now says "This file is too large to outline without a language server." instead of "Nothing to outline". Collapse state is kept for the 200 most recently shown files rather than every file in the session, and deactivating the package removes the panel from its dock instead of leaving a dead tab. `docs/reference/code-context.md`, `src/lsp/README.md`.

- **"Update ready" notification.** When an update has downloaded in the background, Chevron says so once: "Chevron X.Y.Z is ready to install. It installs the next time Chevron restarts", with **Restart now** and **Later**. A build that updates from the release page (unsigned macOS, Linux packages) gets "Chevron X.Y.Z is available" with a link to the release instead. Before, a finished download only showed as a status-bar icon.

- **Auto-update through GitHub Releases.** Atom updated through GitHub's Squirrel service, which no longer exists, so Chevron could only open the Releases page. Updates now go through electron-updater: every four hours (and on Check for Update) the app reads the latest release's metadata, downloads the new build in the background, and installs it on "Restart and Install Update" or on quit. On Windows that is an NSIS installer, which replaces the Squirrel one; on macOS it is the universal zip, installed by Squirrel.Mac, which requires a signed build, so an unsigned preview keeps opening the download page; Linux installs stay with their package manager and the download page. New `core.allowPrereleaseUpdates` opts a stable build into releases marked pre-release. `docs/reference/auto-update.md`.

- **Signed and notarized builds when the secrets exist.** macOS signs with a Developer ID from `CSC_LINK` and notarizes with notarytool from `APPLE_ID` / `APPLE_APP_SPECIFIC_PASSWORD` / `APPLE_TEAM_ID`; Windows signs the executables and the installer from `WIN_CSC_LINK`. The old scripts drove `altool`, retired by Apple in 2023, and passed option names the current `@electron/osx-sign` does not accept. Without the secrets every step skips, saying so, and the unsigned preview builds as before.

- **Native Wayland on Linux.** Chevron now starts Chromium with `--ozone-platform-hint=auto`, so on a Wayland session it is a Wayland client rather than an XWayland one — sharp fractional scaling and correct input on mixed-DPI desktops. X11 sessions are unaffected, and an explicit `--ozone-platform`, `--ozone-platform-hint` or `ELECTRON_OZONE_PLATFORM_HINT` still wins (CI keeps `x11` for Xvfb). `docs/reference/os-integration.md`.

- **Follow the system theme.** `core.followSystemTheme` (Settings › Core, default off) swaps the configured themes for their light or dark counterparts as the operating system appearance changes: One Dark on a dark desktop becomes One Light on a light one, and back, without a restart. The appearance is Electron's `nativeTheme.shouldUseDarkColors`, read over IPC and pushed to every window when it changes; a theme with no counterpart installed is left alone.

- **One macOS bundle for Intel and Apple Silicon.** The release now ships a universal `chevron-mac-universal.zip` instead of `chevron-mac-x64.zip` and `chevron-mac-arm64.zip`. The two builds are still made on their own hosts and merged afterwards with `lipo` (`./script/mac-universal`, `@electron/universal`); a new CI job does the merge, smoke-tests the result and uploads it, and the release job drops the per-arch zips. Packaging no longer ships node-gyp's static archives and stamp files (`build/Release/*.a` and friends), and the module cache no longer lists per-arch `prebuilds/` natives and is written in sorted order: nothing loads through those paths, and readdir order on APFS is not stable, so the two builds' `package.json` differed for no reason. `docs/reference/packaging.md`.

### Changed

- **Cutting a release is `node script/lib/release.js prepare`.** It reads `[Unreleased]` and picks the bump — a breaking change is a major, anything under Added is a minor, otherwise a patch — then sets `package.json`, dates the section, and updates the download tables in `docs/reference/releases.md` and `README.md` and the version lines in `GROK.md`. `suggest` prints the bump without writing anything. `docs/reference/releases.md`.

- **The 64 legacy `atom-*` IPC channel aliases are gone (#416).** Phase 4 renamed every channel in 1.2.0 and kept the old names as aliases "for one release"; they outlived that by several. `src/main-process/ipc-aliases.js`, the `withLegacyAliases` wrappers in `atom-application.js`, `register-renderer-ipc.js` and `register-fs-ipc.js`, and the inventory's `legacyName` field are removed. The channels are internal wiring between Chevron's own processes, not package API: `chevron.*` and `applicationDelegate` are unchanged, and nothing in this repository used an old name. An out-of-tree package that bypasses the API and still sends one, for example `ipcRenderer.sendSync('atom-app-get-path-sync', …)`, reaches no handler: it gets no answer, or a rejected `invoke`. Use the `chevron:` name. For 61 of them that is the old name with `atom-` replaced; the other three were `isDefaultProtocolClient`, `setAsDefaultProtocolClient` and `removeAsDefaultProtocolClient`, now `chevron:is-default-protocol-client` and so on. `script/ci/ipc-inventory.json` lists every channel. `script/ci/ipc-inventory.test.js` fails if an alias layer comes back.

- **The last `atom` names in the IPC layer and the page CSP are gone (#418).** The editor page's Content-Security-Policy no longer allows the `atom:` scheme, which Wave 4 removed. Main now sends `chevron:popup-menu-click` and `chevron:worker-window-event` instead of `atom-popup-menu-click` and `atom-worker-window-event`, and the folder picker replies on `chevron:pick-folder-response`. `atom-utility-worker-event`, which nothing listened for, is no longer sent. Main-process warnings name the channel that is registered (`chevron:show-open-dialog refused: …`, not `atom-show-open-dialog refused: …`). Gates in `ipc-inventory.test.js`, `main-to-renderer-channels.test.js` and `protocol-handler.test.js` keep the old names out.

- **Code that could not run is gone, and with it Atom's Bugsnag key (#419).** `packages/exception-reporting` is deleted. It was never shipped and its gate (`core.telemetryConsent: "limited"`) is not a value the schema allows, but it still carried Atom's Bugsnag API key and posted to `notify.bugsnag.com`. Its lockfile entry and the `node-uuid` and `stack-trace` dependencies only it used go with it. Also removed: the `remote.require` deprecation shim in `src/electron-shims.js` (remote-compat has no `require`, so it never installed), the `BrowserWindow.prototype` `loadURL` / `destroy` / `isDestroyed` in `src/remote-compat.js` (shadowed by the instance methods every constructed worker gets), and the `webPreferences` the github package passed to a worker shim that takes no options. A test in `package-utility-worker.test.js` pins what the shim does instead. No behaviour changes.

- **Electron 43.7.9 (#411).** From 43.1.0: Chromium 150.0.7871.47 → 150.0.7871.250, with the 43.x line's Chromium, V8, ANGLE, Skia, Dawn and PDFium security backports. Chevron renders web content in guest webviews and runs the editor renderer with `sandbox: false`, so they apply. Same major, same native-module ABI; `electron-mksnapshot` moves with it.

- **Versions move only at release, and every release is a tagged version bump.** PRs add to `[Unreleased]` without touching `package.json`; cutting a release sets the semver version, dates its CHANGELOG section and tags it (`docs/reference/releases.md`, `CONTRIBUTING.md`). The release's notes are now that CHANGELOG section, and the publish job fails if the tag does not match `package.json` or has no section. This replaces the release body that still said in-app updates never install themselves.

- **CI fails a pull request that bumps the version without its release notes.** A new `version-guard` job compares `package.json`'s `version` with the base branch; if it changed, `CHANGELOG.md` must have a `## [X.Y.Z]` section with notes for the new version, or the job fails and points to `docs/reference/releases.md`. A release PR passes with its dated section, and every other PR passes by leaving the version alone (`script/lib/version-guard.js`).

- **Builds read `CHEVRON_RELEASE_VERSION`.** `script/config.js` takes the build's version from `CHEVRON_RELEASE_VERSION`, then `ATOM_RELEASE_VERSION`, then `package.json`, so existing scripts that set the Atom name keep working. A malformed version now fails with "Found incorrectly formatted Chevron version". `docs/reference/auto-update.md` uses the new name.

- **The workspace-trust prompt defaults to "Don't trust".** Granting lets a project's own tooling execute — build scripts, plugins in `node_modules`, proc macros — so the modal now focuses the declining button, and Enter acts on whichever button is focused rather than always granting. Trusting still takes one click, and the native dialog in `src/main-process/lsp-trust.js` already defaulted to Cancel; this is the in-editor half of the same decision.

- The custom elements polyfill is now **`@webcomponents/custom-elements`**, replacing `document-register-element` ([#384](https://github.com/builtbygio/chevron/pull/384)). A polyfill is load-bearing rather than legacy: the app boots in the preload world, where `window.customElements` is `null`, so every core `define()` goes through it. The one it replaces differed from the platform in two ways that leaked — `connectedCallback` fired asynchronously on a timer captured at load, and parser-created nodes (`innerHTML`, which is how the styleguide and several packages build their examples) were upgraded *without* running the constructor. The new one patches `appendChild`/`insertBefore`/`innerHTML` and runs the reactions inline. `docs/reference/custom-elements.md`.

### Fixed

- **A release from 1.9.0 to 1.10.0 was rejected as a downgrade (#468).** The version guard compared the two `package.json` versions as strings, and `1.10.0` sorts before `1.9.0` that way. It compares the numbers now. A move to an older version still fails, including 1.10.0 back to 1.9.0, which the string compare would have allowed. `script/lib/version-guard.js`.

- **The `jasmine` PR label ran a suite that could not pass.** It added one unsharded `script/test` step to CI's Linux job, without the spec window the editor render specs need (`CHEVRON_SPEC_SHOW_WINDOW`) or the CJK font, and the whole suite does not finish inside a job's time limit anyway. The label now runs `jasmine.yml`, the nightly's seven shards, on the pull request: it starts when the label is added and reruns on every push. Adding a different label does not start or cancel it. CI's `run_full_core_tests` dispatch input is gone; dispatch the Jasmine workflow instead. `docs/reference/jasmine-ci.md`. Its first runs caught flaky fuzzy-finder specs. The crawl started at activation runs in-process and could finish before a spec built its project view, handing the view paths from before the spec wrote its fixtures; the symlink and same-name-across-roots specs then found nothing. Each file-finder spec now starts its view with no paths, as it would if that crawl were still running.

- **One Dark's active editor tab and editor scrollbar were white.** One Dark UI and One Light UI take the active editor tab, the editor scrollbars and their whole palette from the syntax theme's background colour. Since stylesheets were compiled once at build time (#262), the UI themes were compiled against the fallback syntax variables, whose background is white. The active tab was a white block with grey text, the editor's scrollbar thumb was white on a white track and could not be seen, and the rest of the UI was neutral grey instead of One Dark's blue-grey. A UI theme now compiles against its paired syntax theme (`one-dark-ui` with `one-dark-syntax`), so the active tab matches the editor background again and the thumb stands out from its track (`script/lib/compile-package-styles.js`).

- **The large-file warning names Chevron (#429).** The confirmation before opening a file over `core.warnOnLargeFileLimit` said "Atom will be unresponsive during the loading of very large files." It now says "Chevron may become unresponsive while loading very large files." The threshold, buttons and cancel handling are unchanged.

- **`./script/bootstrap-modern` sets up pnpm itself (#375).** A fresh clone followed the README and stopped at `spawnSync pnpm ENOENT`: nothing said where pnpm comes from, and the version is pinned only in `package.json` `packageManager`. When `pnpm` is missing, bootstrap now runs `corepack enable pnpm` under the Node it selected, which installs the pinned version beside that Node, and stops with instructions if corepack is missing too. It checks before any slow step. The README and `script/lib/modern-env.sh` list pnpm among the requirements.

- **Releases no longer carry a stray `ctags-win32.exe` (#415).** The macOS jobs uploaded `Chevron.app` beside the zip, the release job merged every artifact into one folder, and its `artifacts/**/*.exe` pattern matched the ctags binary vendored inside the bundle. The macOS jobs now upload only the zip (all the universal merge reads), and the release attaches only top-level files. `script/ci/release-assets.test.js` keeps it that way.

- **The portable Windows zip no longer tries to update itself into a second install (#413).** The zip is made from the same folder as the NSIS installer, `app-update.yml` included, so it chose in-app updates too: electron-updater would have downloaded the installer and run it on quit, leaving an installed Chevron beside a zip copy still on the old version. A Windows build now updates in-app only when NSIS's uninstaller sits beside the executable; the zip offers the Releases page, as Linux and unsigned macOS builds do. `docs/reference/auto-update.md`.

- **Two smoke probes settle instead of sampling (#377).** The tasks probe relied on a trust prompt that nobody answered staying unanswered through every later phase; in some runs it was gone by then with the folder trusted, and the refusal check failed on a project the run itself had trusted. The runner now writes the folder into the throwaway trust store as declined before launch, so no prompt opens. The probe reads the trust answer first and reports a trusted folder as a broken precondition, not as "not refused". It then awaits the run, which posts its refusal before it resolves, instead of polling for the notice. The terminal probe types once the shell has printed its prompt and gone quiet, not at a fixed delay after the session starts, and its failure message now says when the shell first answered and when the command was typed. `script/ci/smoke-test.js`.

- **31 IPC channels were outside the inventory gate, and two trusted the renderer (#414).** The IPC inventory only recognised `ipcMain.on(...)` and `ipcMain.handle(...)`, so the channels `atom-application.js` registers through `ipcHelpers.on(ipcMain, ...)` and `ipcHelpers.respondTo(...)` were never listed, never prefixed and never reviewed. The scanner reads both forms now. All 31 are `chevron:` (`open` is `chevron:open`, and so on; the two `sendSync` getters are `chevron:get-auto-update-manager-state-sync` and `-error-sync`) and recorded in `script/ci/ipc-inventory.json` with their real validation, which for most is none. `chevron:window-method` used to call any `AtomWindow` method the renderer named; it now calls only the 14 that `application-delegate.js` sends. `chevron:set-user-settings` used to write the settings JSON to any path the renderer passed; it now writes only main's own config file and refuses anything else. The public API (`applicationDelegate`, `chevron.*`) is unchanged; a package that sent one of the old names directly over `ipcRenderer` needs the new one, and there are no aliases for these. `script/ci/window-ipc-policy.test.js`, `script/ci/ipc-inventory.test.js`.
- **`chevron://` decodes every valid escape, and a symlink cannot leave its package (follow-up to #417).** Decoding was all or nothing, so one literal `%` stopped the rest of the URL decoding: `chevron://pkg/50% off%20x.png` missed `50% off x.png`. Each run of escapes now decodes as UTF-8 on its own, and an escape that is not valid UTF-8 stays literal. Resolution also follows symlinks now: a file whose real path leaves its package directory, or leaves `$ATOM_HOME/assets`, answers 404. A package that is itself a symlink, as `cpm link` installs it, is still served. `script/ci/protocol-handler.test.js`.

- **`chevron://` resources are served through `protocol.handle` (#417).** The handler used the deprecated `protocol.registerFileProtocol` whenever it existed, and Electron 43 still has it, so the `protocol.handle` branch had never run and would have gone to production untested the day Electron removed the old API. Percent-encoded names now resolve too: `chevron://pkg/two%20words.png` used to miss the file. Decoding happens before the traversal check, so `%2e%2e` is refused like `..`. `script/ci/protocol-handler.test.js`.

- **A spec waiting on a condition that never came true hung its suite instead of failing.** The `conditionPromise` helpers (core's and fourteen packages' copies) timed out after 5 seconds of `Date.now`, which the spec helper fakes and only advances through `advanceClock`, so the guard never fired and `script/test` killed the suite after 15 minutes with no message. They measure `performance.now` now; `script/ci/spec-helper-real-time.test.js` keeps it that way.
- **In-app update checks failed on every check with default settings (#412).** Releases were published as pre-releases, so a stable build's updater, which reads GitHub's `releases/latest`, found v0.6.0, a release with no `latest.yml`, and every four-hourly check ended in the error state. Tagged versions are now published as full releases; a release with no update metadata counts as "no update" rather than an error; and `core.allowPrereleaseUpdates` applies from the next check instead of after a restart.

- **Markdown preview code blocks still hid their line numbers the long way round.** The gutter was hidden with `setAttributeNode`, which the custom-elements polyfill does not report to `attributeChangedCallback`, so #432 also set it on the editor directly. The preview now uses `setAttribute`, which the polyfill does report, and a core spec pins that attributes set after creation reach an editor built in code.
- **bookmarks' View All command finished before its list was filled.** The CoffeeScript original returned the view's `show()` promise implicitly; the JavaScript port dropped the `return`, so anything awaiting the command (the specs, for one) ran ahead of it.

- bookmarks, encoding-selector and status-bar are tested again: their specs, missing since the packages were vendored, are restored from upstream (status-bar's converted from CoffeeScript with decaffeinate; bookmarks' gutter-class spec matches the gutter-only decoration it ships, which upstream later extended to the line and range).

- **The Jasmine runner could pass a shard over failing specs.** `script/test` trusted a suite's exit code alone, and a retried autocomplete-plus run exited 0 while its results listed nine failures. A Jasmine suite now passes only if its summary line reports specs run (or all skipped) and no failures. That exposed four packages that had never run a spec: bookmarks, encoding-selector and status-bar were vendored with only `spec/fixtures/`, and are no longer counted as tested; welcome's mocha runner, `atom-mocha-test-runner`, ships untranspiled ES modules and failed to load while exiting 0, so its tests now run under Jasmine like the other packages.

- **The Welcome Guide reported an expand or collapse whenever a section's button was clicked.** The handler sat on the whole section, so the button's click bubbled into it; only the section header counts now.

- **autocomplete-plus's "more" keybinding opened the app's own page when a suggestion had no link.** Without a `descriptionMoreURL` the hidden link's `#` resolved to the app's `file://` URL; it now does nothing.

- The autocomplete-plus specs pass: they activated the removed `language-text` and `language-coffee-script`, lacked the `sample.coffee` fixture (restored from upstream), spied on `electron.shell` where the package uses the application delegate, and compared overlay positions and suggestion order more strictly than the rounding and scoring allow.

- **Go to Declaration did nothing for some Ruby symbols.** The tag lookup tries candidates in order (`Foo=` then `Foo` for `Foo = 3`; `C::Foo` then `Foo` for `C::Foo::B`). symbols-view's `async` 3 reads a callback's `false` as "stop", so when the first candidate had no tags the lookup ended without ever calling back.

- **Markdown preview code blocks showed line numbers.** The preview hid the gutter with a `gutter-hidden` attribute, which never reaches an editor built in code; it now hides it on the editor itself.

- **Markdown preview and Copy HTML never finished with a code block in a language with no grammar.** They waited for the block's editor to finish tokenizing, and plain text never reports that.

- The grammar-selector, markdown-preview and symbols-view specs pass; each used to hang until `script/test` killed it after 15 minutes. Their specs still activated the removed `language-text`, un-spied a TextMate language-mode method, or used TextMate fixtures, and symbols-view's `conditionPromise` timed out on the faked `Date.now`, which never advances. On CI the runner now prints each failure as it happens, so a killed suite still says why. Spec windows are shown only on the core-render shards, which need the animation frames; shown on the package shards, fuzzy-finder's focus specs failed. Two order-dependent specs (fuzzy-finder's path cache, the editor overlay position) no longer depend on timing or font metrics.

- The editor component and element specs pass on CI. `text-editor-component-spec.js` took 426 seconds and timed out, so the runner retried it six times: the spec window was never shown and got few animation frames, and the specs wait on one per editor update. CI now shows it on Xvfb (`CHEVRON_SPEC_SHOW_WINDOW`, about 20 seconds) and installs a CJK font. Specs that measured in pixels now measure in lines and characters, since the fonts, and so the metrics, differ from the macOS ones the expected values came from.

- **Find in Project sometimes reported no results.** The renderer learned a ripgrep search's id from main's reply to "start" and only then listened for output, but that reply is not ordered with the output messages. On a fast search the matches could arrive first and be dropped, then the close arrived and the search finished empty, with no error. The renderer now picks the id and listens before asking main to start. `script/ci/rg-search-ordering.test.js`.

- **The project results list could open with the second file selected and scrolled.** Ripgrep searches files in parallel; when a later result sorted above the selected first row, the selection moved down with it. A result arriving above the top row now takes the selection. The list also rendered no rows when results arrived before its first resize callback, or when it was first drawn detached (a split copy of the results pane), because row heights were missing or measured as 0.

- **The fuzzy finder skipped files after its first crawl.** The paths a crawl had emitted were kept in a module-wide set that was never reset, so a second crawl (after a folder was added, or a reload) silently left out every file the first one had found, and two overlapping crawls shared one emitter. Each crawl now has its own. A project folder that no longer exists posts an error rather than failing silently, and the recently-opened ordering refreshes when the finder is reopened.

- The spell-check, fuzzy-finder and find-and-replace specs pass. find-and-replace's `sample.coffee` and `one-long-line.coffee` fixtures, missing since the package was vendored, are restored.

- **Highlighting and folds that named renamed tree-sitter nodes did nothing.** The parser upgrade renamed nodes the grammars' scope maps and folds still used, and a selector for a node that never appears fails silently. Restored: HTML's `source.html` scope (on `document`), Ruby method calls and symbols, Java comments and method names, JavaScript and TypeScript named function expressions and rest parameters, `readonly`, C++ qualified function names and `nullptr`, C# `else`/`unchecked`, Bash `$'…'` strings, Rust attribute names, YAML mapping keys, JSON's root scope, and Go `case` and HTML `<script>`/`<style>` folds. Scope-map leaf rules gain `field`, matching a node by its field in the parent (a call's method versus its receiver). A new `script/ci/grammar-selectors.test.js` checks every selector against the parser's node types.
- **CSS and SCSS offered no property-name, tag or pseudo-selector completions, and no property snippets.** autocomplete-css and the CSS snippets key on `meta.property-list` and `meta.selector.css`, which only the TextMate grammars produced. The tree-sitter grammars now scope rule blocks and selector lists with them. Property values still complete only right after the `:`.

- The language-html, language-ruby and language-sass specs pass. One Ruby spec used `foo() = 10`, which is not Ruby; it now checks `foo.bar = 10`.

- **Open Link only worked on Markdown link syntax.** It looked for a `markup.underline.link` token, which only the dropped `language-hyperlink` grammar produced for URLs in ordinary text, so a URL in a comment or a `.txt` did nothing — and in a `.txt` it threw, because grammarless buffers had no `tokenForBufferPosition`. Open Link now falls back to a URL in the line itself (`http`, `https`, `chevron`), plain-text buffers answer `tokenForBufferPosition`, and reference-style Markdown links (`[text][label]`) resolve again: tree-sitter scopes the label with its brackets, which the lookup did not expect.

- **dev-live-reload never reloaded package stylesheets.** It watched packages whose type was `'atom'`; core's has been `'chevron'` since 1.0.

- **Timecop's Compile Cache panel errored on open.** It read CoffeeScript, Babel and CSON counts that no longer exist. It now shows TypeScript and Less, the two things still compiled.

- **About's "how to update" link was a 404.** It pointed at `docs/build-instructions`; on a platform without auto-update it now opens the latest release.

- **Go to Matching Bracket from inside a tag landed on the `<`.** The syntax-tree path jumped to the start of the tag rather than its name, as the tag finder did.

- Nine of the fifteen failing package specs pass (autosave, background-tips, bracket-matcher, deprecation-cop, dev-live-reload, link, open-on-github, styleguide, timecop), and about's, which passed only because it opened `atom://about` and never reached the About view. The shared spec helper no longer spies on `_.debounce`, which clashed with packages that spy on it themselves.

- **There was no working way to register Chevron for `chevron://` links.** At startup, `core.uriHandlerRegistration` (`prompt` by default, or `always`) tested `await !this.isDefaultProtocolClient()`: `!` negated the Promise, which is always truthy, so neither the prompt nor the registration ever happened (#408). The Settings › URI Handling button registered Chevron for `atom://` instead, re-creating the registration Chevron withdraws on purpose, while its label said `chevron://` (#407). The panel now goes through core's installer, and main accepts `atom` only to remove a registration.
- **`chevron --wait` never returned.** The launch scripts pass `--pid`, `--executed-from` and `--path-environment`, none of which the command-line parser declared. Since 1.1.0 it treats undeclared options as stray arguments (so Chromium flags cannot swallow a path), which dropped all three: `--wait` had no process to release — `git commit` with Chevron as the editor hung after the message was closed — relative paths resolved against the running app's directory rather than the shell's, and on macOS the shell's `PATH` was lost. They are declared now (hidden from `--help`).

- **`chevron://` URLs from the OS or the command line did nothing.** `openUrl` still accepted only `atom:`, which Wave 4 removed, so package URL handlers and `chevron://core/open/file?…` links never ran. The `link` package and settings-view's package cards had the same `atom:` check.

- The main-process spec suite (`core-main`) passes: its runner can load the TypeScript modules the URL handling reaches from source, and the window stub records focus where Electron now puts it.
- **The Welcome guide and cpm docs still described the Pulsar registry.** The registry went in #239, but Welcome told new users that search used the Pulsar API, that they could install from a git URL, and that `apm` was a shim; `cpm/README.md` and the cutover guide listed `search`, `view`, `featured` and install-by-name. They now describe what cpm does: install from a directory, link a working copy, rebuild. Settings' package cards no longer request `registry.npmjs.org/api/packages/<name>` — an endpoint that never existed — for each package; the client's dead search and featured code is gone with it.

- **Syntax lookups at a cursor found nothing.** `getSyntaxNodeAtPosition` searched an inverted range for an empty one, which the official tree-sitter 0.25 binding answers with no node. Bracket matching by syntax tree, autocomplete-html's tree-sitter provider, Select Larger Syntax Node from a bare cursor and `bufferRangeForScopeAtPosition` all came back empty whenever the cursor sat at the start of a node.

- **HTML in JavaScript template literals was not highlighted.** `` html`…` `` and `` el.innerHTML = `…` `` inject HTML into the template's text, taken as the gaps between the template's children. Newer tree-sitter-javascript gives that text its own `string_fragment` nodes, so there were no gaps and the HTML layer discarded itself. Text nodes now count as content.

- **A JSDoc comment lost its comment colour.** At the start of an injected layer the highlighter let the nested layer's boundaries hide the parent's, unless the nested cursor sat on its root node — which tree-sitter 0.25 trees no longer guarantee. A file opening with `/** … */` therefore lost `comment.block` on the comment and `source.js` on every token. The JSDoc grammar's `/` rule also coloured the comment's own delimiters; it now applies to path slashes only.

- **Folding a multi-line self-closing JSX tag left its last attribute showing.** `/>` is one token now, not `/` and `>`, so the fold rule's "second to last child" landed on the last attribute. Fixed in the JavaScript, TypeScript React and Flow grammars.

- **Empty highlight tokens at injection edges.** A zero-width node, such as the root of an injected layer holding only whitespace, opened and closed its scope at one point. It no longer produces scope boundaries.

- `tree-sitter-language-mode-spec` and `tree-indenter-spec` catch up with the `.json` grammars and tree-sitter 0.25's trees (`document` for `fragment`, `else_clause`, roots that start at the first token). The async-parse test is gone: parsing is synchronous on the official binding.
- **Ruby scripts with a `jruby` or `macruby` shebang were not recognised.** The Ruby grammar's first-line regex read `w*ruby` where it meant `\w*ruby` — a backslash lost converting it from CSON — so only a shebang naming plain `ruby` or `rake` selected Ruby.

- **A language override could resolve to a placeholder.** When a package registers an injection point for a grammar that has not loaded yet, the registry holds a placeholder under that grammar's id. `grammarForId` returned it, so a buffer whose saved override named that language got a nameless plain-text mode until the language loaded; disposing the injection point before then threw. `grammarForId` now returns only loaded grammars, and the disposal works either way. `grammar-registry-spec` is rewritten for tree-sitter grammars (it loaded TextMate `.cson` files and could not start).

- **Auto-indent was broken in ten languages.** The indent patterns in each language's settings are Oniguruma regexes, compiled with `new RegExp` since TextMate went. Twenty of them use extended mode `(?x)` or possessive quantifiers, which JavaScript rejects, and a pattern that fails to compile is silently dropped — so C, C++, Objective-C, C#, HTML, JavaScript, Ruby, Rust, Sass and TypeScript lost some or all of their indent rules — in the brace languages, Enter after `{` did not indent and a typed `}` did not outdent. Those two constructs are now rewritten before compiling, and a spec compiles every bundled pattern. `text-editor-spec` also catches up: 35 failures → 0.

- **Enter in a plain-text file dropped the indentation.** Files with no tree-sitter grammar — a `.txt`, or any unknown extension — use `PlainTextLanguageMode`, which had no indent suggestion, so a new line always started at column 0 even with `editor.autoIndent` on. It now carries the preceding non-blank row's indentation, as Atom did for the null grammar.

- **Config scoped to plain text was ignored.** A plain-text buffer reported its root scope as `text` instead of `text.plain.null-grammar`, so settings such as `".text.plain.null-grammar": editor: softWrap: true` never applied. The null grammar's scope is the root scope again.

- **A torn-down window could still activate packages.** The deferred startup packages are scheduled on an idle callback that was never cancelled, so destroying the environment first let them activate afterwards, against the global `chevron` they subscribe through. The callback is now cancelled on destroy.

- **The nightly Jasmine run could not pass.** Spec harness and core render specs, catching up with what changed underneath them: `spec-helper` re-routes `_.debounce`/`_.throttle` through the fake clock (underscore 1.13 binds its clock at load, so debounced code never ran under `advanceClock`) and stubs the clipboard where `chevron.clipboard` now reads it, over IPC — specs were writing the developer's real clipboard. Specs that used `require('atom')`, `season`, `atom-keymap`, CSON, `language-text`, or the old `apm` and `shell.openExternal` paths now use their replacements; `auto-update-manager-spec` is a cross-platform unit spec of the IPC relay. Grammar and indentation specs follow separately.

- **`chevron --help` and `chevron --version` still introduced themselves as Atom.** The banner read `Atom Editor v1.4.0` and `Atom    : 1.4.0`, the usage examples said `atom`, and the environment section named `ATOM_HOME` with a `~/.atom` default. They now say Chevron and describe `CHEVRON_HOME`, with `ATOM_HOME` noted as the legacy override it is.

- **Every build shipped fswin's Windows DLLs.** text-buffer depends on `winattr` for the hidden-file attribute on Windows saves, and `winattr` on `fswin`, which carries a prebuilt DLL for each of ia32, x64 and arm64. macOS and Linux packages carried all three, Windows the two for other archs; the universal macOS merge tripped over them. Packaging now leaves both packages out on macOS and Linux and keeps only the host arch's DLL on Windows. text-buffer only requires `winattr` behind a Windows check, so nothing else changes.

- **`text-editor-component-spec` measured the editor in pixels written for a smaller font.** Several tests asked for a literal height, width or scroll offset and expected a row or column count that only followed at a line height near 15–17px and a character width under 8.4px; both are larger with the current default font. `setEditorHeightInLines` also asked for an exact multiple of a fractional line height, which the DOM rounds *up* to a whole pixel — two lines of 22.84 measured 46px, read as slightly more than two lines, and rendered an extra tile. Expressed in line heights and character widths, as the surrounding tests already do. No app code changed.

- **Middle-clicking scrolled the editor when there was nothing to paste.** On Linux a middle click places the cursor and pastes the selection clipboard, but it pasted unconditionally: with nothing selected anywhere, inserting an empty string still ran the insertion, which autoscrolled to the cursor and opened a transaction. A middle click meant to place the cursor moved the view instead. Nothing to paste now does nothing.

- **A cursor could stay invisible after being moved.** Moving a cursor pauses the blink and shows it solid until the blink resumes, but the resume delay was bound once in the component's constructor, so setting `cursorBlinkResumeDelay` afterwards had no effect — unlike `cursorBlinkPeriod`, which is read on every blink. The delay is now read when the blink pauses, and a pending resume is cancelled when the editor detaches, so a detached component cannot start blinking again.

- **Scrolling to a row could land one row early.** `setScrollTop` stores the scroll position on a physical-pixel boundary — deliberately, because an unreachable position made the editor shake under DPI scaling — but the row was then derived from that rounded value by flooring. Whenever `row * lineHeight` rounded *down*, the answer came back one row short: with a line height of 22.84375, `setFirstVisibleScreenRow(5)` gave 4 and `(11)` gave 10. Roughly half of all rows, for any fractional line height, which is the normal case. Deriving a row from a scroll position now compensates for that half-pixel, leaving the anti-shake rounding intact.

- **The spec suite modelled one clipboard where the editor uses two.** `spec/spec-helper.js` stubbed `clipboard.readText`/`writeText` ignoring their `type` argument, so a read of the `'selection'` clipboard answered with the standard one. Middle-click paste on Linux reads `'selection'`, so every middle click in a spec pasted the harness's own `'initial clipboard content'` — moving the cursor 25 columns and making the mouse-positioning tests disagree with the editor about where a click landed. The stub now keeps the two apart, and the two middle-click paste tests assert against the clipboard the editor actually writes to. `text-editor-component-spec`: 34 failed assertions → 25, and both paste tests pass. No app code changed.

- **A stray confirm could trust a workspace.** The modal bound `core:confirm` straight to granting and focused "Trust project", so any confirm that reached it said yes without anyone choosing. Found by the smoke test, where an unrelated project-find confirm granted trust to a folder nothing had trusted and a task then ran in it.
- **LSP hover tooltips showed raw markdown.** Servers send `MarkupContent` with `kind: "markdown"`, and the tooltip put the whole string in a `<pre>` as text, so a clangd hover read `### variable \`story\``, `---` and ```` ```cpp ```` literally. Markdown is now rendered to DOM nodes — headings, horizontal rules, fenced code, inline code, bold and italic — while plaintext hovers keep their `<pre>`.
- **LSP hovers deleted C and C++ code.** The same tooltip ran server text through an HTML tag stripper first, so `#include <stdio.h>` displayed as `#include `, `std::vector<int> v` as `std::vector v`, and `a < b && c > d` as `a  d`. Nothing is stripped now: every piece of server text becomes a text node, where a tag is inert, so the "server strings never become HTML" rule holds by construction instead of by sanitising.

- **Snippets did not work in a source checkout** ([#382](https://github.com/builtbygio/chevron/pull/382)). `packages/snippets` declared `"main": "./lib/snippets"` and shipped both `lib/snippets.ts` (the package) and `lib/snippets.json` (its built-in snippets, read by path). Running from source, `require()` resolves `.json` before the `.ts` that compile-cache registers, so the main module was the snippet data — an object with no `activate()` — and the package failed to activate outright. The packaged app was unaffected, because the build transpiles `.ts` to `.js` before resolving the main, which is why nothing caught it. The code is now `lib/main.ts`, and a gate refuses a data file sitting beside any bundled package's main.
- **Community packages could not override a bundled package's snippets** ([#383](https://github.com/builtbygio/chevron/pull/383)). `loadPackageSnippets` ordered packages by testing `pack.path` for `/node_modules/`, which only holds in the packaged app — from source, bundled packages live in `packages/`, so the test was false for every one of them and the intended ordering was lost. Ordering is now by `isBundledPackage`, which holds in both layouts.
- **Folding and paragraph reflow in files with no grammar** ([#385](https://github.com/builtbygio/chevron/pull/385)). A buffer without a
  tree-sitter grammar — a `.txt`, or any unknown extension — was handed
  text-buffer's own null language mode, which answers neither folding nor
  comments. Folding silently did nothing, and `autoflow:reflow-selection` threw
  `languageMode.isRowCommented is not a function`. Such buffers now get
  `PlainTextLanguageMode`, which folds by indentation.
  See [docs/reference/language-modes.md](docs/reference/language-modes.md).
- **The in-app Jasmine suite reported every spec file as failing**, whatever the tests did ([#379](https://github.com/builtbygio/chevron/pull/379)). `AtomWindow`'s `render-process-gone` handler exited the app with `100` for any headless renderer exit, including a clean one, overriding the status the test window had just exited with. Files that passed, and packages with no tests at all, were reported as failures; the nightly could not go green regardless of the tests.
- **Sixteen spec files never loaded** ([#380](https://github.com/builtbygio/chevron/pull/380)). They opened with `/** @babel */` or `'use babel'` and used ESM `import`, which nothing has compiled since the Babel runtime was removed. They threw at require time rather than failing a test, aborting the run before Jasmine saw them and taking the rest of the package's suite with them — which is what cost `autocomplete-plus` and `symbols-view` every one of their tests.
- **`autocomplete-plus`'s specs ran against the wrong Jasmine API** ([#381](https://github.com/builtbygio/chevron/pull/381)). They called Jasmine 2's `spyOn(...).and.callFake(...)` and `spy.calls.count()`, but the in-app runner is the vendored Jasmine 1.3. The damage was concentrated: `spec-helper.js` runs in a global `beforeEach`, so every spec in the package threw before its body ran. 425 failures → 32.

## [1.2.0] — 2026-09-06

### Added

- **A language-server catalog**, installed on demand rather than bundled: TypeScript/JavaScript, Python (Pyright), C/C++/Objective-C (clangd), JSON, Rust (rust-analyzer) and prose (harper-ls). The Install panel installs them from shipped payloads, because the owned catalog is not published to npm and there is no index to resolve a name against. clangd is the exception that **prefers a clangd already on the machine** and downloads one only if there is none — a clangd from a different LLVM release disagrees with your headers. Each package now carries a README saying which server it runs, how it is obtained, and the project file it needs to be useful (`compile_commands.json`, `Cargo.toml` at the root, `pyrightconfig`).
- **`workspace/symbol`**, the first project-shaped LSP context, plus **inlay hints** and the inline text decoration they needed.
- **A terminal**, on a pty host the renderer cannot reach.
- **Breadcrumbs and sticky scroll**, both driven by the shared foldable-range cache.
- **Project-declared commands**, and **hunk-by-hunk review** of a proposed change, including a proposal that says so when it no longer matches the file.
- **The first Playwright test against the packaged app.** Not `_electron.launch`: the packaged build flips `EnableNodeCliInspectArguments: false`, so the Node-inspector attach never completes and testing an unfused build would mean not testing what ships. It attaches over CDP, the way the smoke test already did.
- **An IPC inventory that is a test.** All 90 `ipcMain` registrations are enumerated in `script/ci/ipc-inventory.json` with a scope, validation and effect; adding a channel without classifying it fails CI.

### Changed

- **Theme variables are published as CSS custom properties**, and the whole catalog is converted off build-time LESS theme variables — including `mix()` → `color-mix()` and the arithmetic-bearing stylesheets. A stylesheet compiled once against the base variables is pinned to the light defaults on every theme, which is what the conversion removes.
- **One IPC namespace.** All 90 channels are `chevron:` or `lsp:`; the 61 `atom*` names and the four unprefixed ones are gone. *(Correction: 90 was what the inventory could see. 31 more, registered through `ipcHelpers` in `atom-application.js`, were missed and kept unprefixed names until #414.)* `src/main-process/ipc-aliases.js` answers to the 64 old names for out-of-tree callers and warns once per session per channel. **The aliases are removed the release after this one.**
- **No channel takes its payload as received.** One guard module extracted from the handlers that already had it right, then applied outward: a package may not impersonate main, name what the OS will run later, or hand a dialog arbitrary paths.
- **A server registration is verified against the package that declares it**, so a package cannot register a language-server command it never declared.
- **The in-app Jasmine suite produces results at all**, and the package suites that upstream still has are restored (37 packages). The core shard is split three ways so the nightly fits inside the job cap.

### Fixed

- **Theme colours were dropped or pinned to the light defaults** — a hyphenated variable name split into `calc(var(--text-color) - subtle)`, which is not a colour, across 209 declarations; and `static/` was never converted. The same class was later found in `static/atom-ui/`, where `a.icon { color: #333 }` made every settings sidebar label invisible on a dark theme until hovered.
- **Settings disagreed with itself about what was installed.** `cpm ls --json` reports npm publish names (`@builtbygio/chevron-lsp-c`) while the editor identifies packages by the unscoped id, so a card asked about a package that, under that name, did not exist. Package links pointed at a registry that does not carry these packages; they resolve against npm at click time now, falling back to the repository.
- **Uninstall removed the package and then threw.** `PackageManager#unload` had been deleted while `uninstall` still called it, so the cleanup, the callback and the `uninstalled` event never ran.
- **The app could outlive its windows.** The unload handshake settled on exactly one event — the renderer's reply — so a renderer that died or never answered left `before-quit` pending forever, and the zombie kept the single-instance socket that the next launch handed off to.
- **Autocomplete**: the provider no longer suppresses word completion, only claims exclusivity when a server will answer, and no longer drops a request that a cursor move never superseded.
- **The prose server sees a plain text file**, not only Markdown.

### Removed

- **`find-and-replace.useRipgrep`.** `Workspace.scan` has been ripgrep-only since H1 PR 4, which is what the 1.1.0 entry below records — but the setting that used to pick the engine outlived the choice. Turning it off changed nothing while telling the user it had switched to "the older scandal crawler", which is not in the tree; its one surviving effect was labelling a search metric `standard` for a search ripgrep had just run. `enablePCRE2` stays: it is still honoured. Guarded in `search-engine.test.js`, beside the ripgrep-only contract.

- **cpm's package registry.** `lib/registry.js` and the `search`, `view`, `featured`, `outdated` and `install` commands, plus their tests. cpm keeps what an owned catalog needs: `rebuild`, `list`, `doctor`, `uninstall`, `link`/`unlink`. Chevron no longer talks to the Pulsar registry at all.
- **settings-view's Install and Updates panels**, the "N package updates" status-bar indicator, and the `status-bar` entry in `consumedServices` that pointed at the handler they used. Seven panels remain: Core, Editor, URI Handling, System, Keybindings, Packages, Themes.

- **Package host v2.** It existed to sandbox untrusted third-party packages in a restricted `utilityProcess`, which community packages being cancelled makes pointless. Gone: the `core.packageHostV2` setting, `src/package-host-client.ts`, `src/package-host-eligibility.ts`, `src/main-process/package-host-manager.js`, the `workers/package-host.js` utilityProcess entry, ~15 `chevron:package-host-*` IPC handlers, five spec fixtures and five CI suites. `PackageManager` loses its host-activation routing — `packageShouldActivateInHost`, `completeHostActivation`, the contribution listener, and the host branches in activate/deactivate.
- The **T2 privileged-`require` restrictions stay.** They are defence in depth for the code Chevron ships, not only for code it does not; `package-require-audit` was a dependency *of* the host eligibility check, not the other way round.

- Four bundled syntax themes: `solarized-dark-syntax`, `solarized-light-syntax`, `base16-tomorrow-dark-theme` and `base16-tomorrow-light-theme`. They are untouched Atom-era third-party palettes — the only Chevron change in any of them is the `repository` and `engines` metadata — and they carry no product identity. `packageDependencies` 90 → 86.
- The eight remaining themes are the two that matter: **One Dark / One Light** (the default and its light counterpart) and **Chevron Dark / Chevron Light** (product identity), each as a UI + syntax pair.

- Four bundled devtools that a closed catalog makes meaningless: **`dalek`** (its only job is `isInstalledAsCommunityPackage()` — detecting a user-installed copy shadowing a bundled package, which can no longer happen), **`incompatible-packages`** (counts packages failing `isCompatible()`; the owned catalog is rebuilt against the shipped Electron, so the count is always 0 and its status-bar icon never appears), **`update-package-dependencies`** (runs `cpm install` in the current project — a package-author workflow), and **`package-generator`**.
- `package-generator` was not a judgement call: it is **broken**. `initPackage()` shells out to `getApmPath()` with an `init` subcommand, and cpm has no `init` — its dispatch is list/outdated/doctor/rebuild/install/uninstall/link/unlink/search/view/featured. Generating a package has been exiting with an unknown-command error since cpm replaced apm, unnoticed because nothing uses it.

- Four `script/build` steps that had no inputs left, verified before removal: `transpile-cson-paths` (Wave 1 proved **0** `.cson` across all 94 pins and the app tree), `transpile-peg-js-paths` (**0** `.pegjs` sources), `transpile-packages-with-custom-transpiler-paths` (**0** packages declare `atomTranspilers`), and `generate-api-docs` (wrote an untracked `docs/output/atom-api.json` that nothing consumed once `script/vsts/` was deleted).
- The CoffeeScript build toolchain: `donna`, `joanna`, `tello` and `coffeelint`. `donna` is written in CoffeeScript, so this removes the last CoffeeScript from the build. `coffeelint` globbed three paths that are all empty, and `script/lint` never ran in GitHub CI.
- `script/ci/script-fossils.test.js`. It existed to assert that these fossils must **stay**, each on a premise that has now expired. Rewriting it to assert they are *gone* would have left a test whose only job is to record that nothing happens — upkeep with no payoff. The reasoning lives in this changelog and in `docs/decisions/`; `script/test` needs no guard because the nightly Jasmine workflow invokes it directly and would fail on its own.
- The chromedriver harness: `electron-chromedriver`, `check-chromedriver-version` and `spec/integration/` — macOS-only, run by nothing, and superseded by `script/ci/smoke-test.js`.

- The in-app **benchmarks** feature: `benchmarks/`, `src/initialize-benchmark-window.js`, the `--benchmark` / `--benchmark-test` CLI flags, the `window:run-benchmarks` command and its Run Benchmarks menu item on all three platforms, `AtomApplication#runBenchmarks` and its `run-benchmarks` IPC handler, and the `benchmark-runner.js` packaging copy. It was wired up and functional but nothing ran it — no CI job, no npm script — and startup performance is measured by a different harness (`docs/reference/startup-snapshot-plan.md` §4).
- `docs/native-profiling.md` — an Atom-era macOS Instruments walkthrough with nothing Chevron-specific in it.

- The `apm/` tree and the `--with-apm` bootstrap flag. The flag could not work: `script/lib/install-apm.js` had already been deleted, so `--with-apm` crashed with `MODULE_NOT_FOUND` — it was a trap, not an escape hatch. `script/config.js` no longer exports `apmRootPath`, `apmMetadata` or `getApmBinPath` (nothing consumed them, and `getApmBinPath` could only return a path that does not exist). Windows Squirrel installs stop writing `apm.cmd` / `apm.sh` shims, which pointed at targets absent from both `cpm/bin/` and `resources/win/`. `cpm/package-lock.json` no longer advertises an `apm` bin its `package.json` dropped.
- `docs/ai-design.md` — an in-app AI **proposal**, never decided or implemented. Recover from git history if that work is funded.

- `script/vsts/` — 26 files of Azure DevOps pipelines inherited from Atom. Nothing referenced them, no GitHub Actions workflow ran them, and the one endpoint they targeted (`atom/atom-nightly-releases`) is archived. They were not inert: the 1.1.0 release commit rewrote `get-release-version.js` to drop `request-promise-native`, spending real effort on code that never runs.

- Wave 4: the `atom://` URI alias is gone. `chevron://` is now the only product URI scheme. Removed the opener fallback (`alternateSchemeURI`), `atom-paths` normalization, the `atom:` branch and its deprecation warning in `URIHandlerRegistry`, the `atom` scheme in `AtomProtocolHandler` / `atom-protocol-path`, the CLI URL check, the OS protocol-client registration, and the macOS `CFBundleURLSchemes` entry. **Breaking:** `atom://` deep links and any package publishing them stop resolving. Unblocked by `@builtbygio/image-view@0.64.3`, which converted the last shipped emitter across all 94 pins.
- Wave 3: `Task` is deleted — `src/task.ts`, `src/task-bootstrap.js`, the `require('chevron').Task` export, and `spec/task-spec.js` with its fixtures. The Wave 3 gate is zero callers, and it passed: nothing in `src/` referenced it but the export, and a sweep of all 94 owned pins found only a same-named local class in `github/lib/async-queue.js`. Long-running work belongs in a `utilityProcess` host. **Breaking** for any package that called `Task`.
- Wave 2: `spell-check` pin → `@builtbygio/spell-check@0.77.6`, which drops an unused `natural` dependency, and with it `patches/natural@0.4.0.patch`. `natural@0.4.0` declared `log4js: "*"` → 6.9.1, where `logger.setLevel` is `undefined`, so it threw at require time and Chevron patched it. spell-check never actually required `natural` — the string appeared only in its `package.json` — so the patch is retired rather than folded into a fork. `natural@0.4.0`, `log4js`, `apparatus` and `sylvester` all leave the dependency graph; `spelling-manager` is unaffected (it uses `natural@^0.6.3`, which dropped `log4js` upstream).
- Wave 2: five patch files pnpm never applied — `fs-admin@0.15.0`, `keytar@4.13.0`, `one-dark-ui@1.12.5`, `settings-view@0.261.15`, `tree-view@0.229.6`. None were listed in `patchedDependencies`; each fix already ships inside the owned `@builtbygio` fork (verified against the installed packages).

### Added

- The last 3 mismatched forks are reconciled: `fs-admin`, `git-utils` and `node-keytar` reported *ahead* of their pin but were **pristine upstream Atom** — zero Chevron references, HEAD on Atom's `add sunset message` — while their published packages carry Chevron's context-aware native registration. Publishing from any of them would have shipped an unmodified upstream native. Their versions were reconciled downwards (0.20.0 → 0.15.0, 5.7.3 → 5.7.1, 7.9.0 → 4.13.0); the upstream history remains in git. `script/audit-fork-drift.js` now warns that a higher repo version does not mean the repo is further along. **All 83 owned forks now match what they ship.**
- All 26 owned forks that were **behind** what they ship are reconciled to their published tarball (`archive-view` … `wrap-guide`), each with an `.npmignore` so the tarball shape no longer depends on a manual publish-time step. Every one is verified by packing to exactly the published file set. Repo infrastructure (`.github/`, CI config) is deliberately left alone — the old tarballs carry stale pre-Chevron copies. Only 3 forks now differ from their pin, all *ahead*: `fs-admin`, `git-utils`, `node-keytar`.
- `script/audit-fork-drift.js` — reports owned forks whose GitHub repo does not match the version pinned here, split into **behind** (publishing from the repo would silently revert shipped work) and **ahead** (repo work never published or never pinned). Found **29 of 83**; `tree-view` was three releases and a whole `.js`→`.ts` conversion behind. Needs network and `gh auth`, so it is a pre-publish check rather than a merge gate.

- Wave 3: `script/ci/wave3-gates.test.js` — records the evidence behind each Wave 3 verdict, so the shims that stay are not re-litigated or deleted on a hunch.
- Wave 2: `script/ci/patch-inventory.test.js` — `patches/` and pnpm `patchedDependencies` must agree in both directions, so a patch file cannot rot unapplied again. It also records why the `natural@0.4.0` patch was retired rather than folded into a fork: `natural` declared `log4js: "*"` (→ 6.9.1, where `logger.setLevel` is `undefined`), but `spell-check` never actually used `natural`.

### Changed

- `ThemeManager` maps the removed theme names onto surviving ones rather than relying on the generic fallback. Without that, a config of `['one-light-ui', 'solarized-light-syntax']` would drop to one resolvable theme and get paired with `one-dark-syntax` — a light UI with dark syntax. The map (which already handled the `atom-*` → `chevron-*` rename) now sends solarized/base16 dark to `one-dark-syntax` and light to `one-light-syntax`.
- Three catalog sweeps asserted `>= 90` packages as a sanity floor. That pinned the catalog size, so every legitimate trim broke them; they now assert a loose floor whose point is catching a sweep that scanned nothing.

- **Community packages are cancelled, not deferred** (owner decision, 2026-08-28). `docs/decisions/package-ecosystem-strategy.md` records it, along with what it makes removable: the 65 npm-published owned packages (whose distribution model had a measured 29-of-83 drift rate), the eight author-facing devtool packages, the package host v2 spine, and cpm's registry client. None of that is done yet — the decision is recorded so it is not re-litigated.

- `dot-atom/` is renamed **`dot-chevron/`**. It is the template copied into a fresh config home by `AtomApplication#initializeAtomHome`, so the name was the last place the app seeded `~/.chevron` from a directory called `dot-atom`. Existing installs are unaffected — the template is only read when the config dir does not yet exist.
- `docs/rfcs/` moves to **`docs/decisions/inherited/rfcs/`**. They are decision records Chevron inherited rather than authored, kept for provenance: RFC 003 is why core packages are bundled the way they are, and `packages/README.md` cites it.

- `docs/` is reorganised by purpose into `orientation/`, `reference/`, `decisions/` and `process/`, so a reader can tell a live reference from a finished plan. `reference/` is the section that must stay true; `process/` is closed by definition. Every doc is reachable from `docs/README.md`, and all cross-links, code comments and CI test paths were updated (0 broken links repo-wide).

- Wave 4: the app's own menu URIs are `chevron://` — `chevron://about`, `chevron://config` and five `chevron://.chevron/*` paths in `atom-application.js`, which were still `atom://`. With the alias removed these would have broken About and Settings.
- Wave 4: `script/ci/no-atom-uri.test.js` now walks whole packages instead of only `lib/` and `src/`. That blind spot is why the one real emitter, `image-view/styles/image-view.less`, went unnoticed.
- Wave 4: `image-view` pin → `@builtbygio/image-view@0.64.3`; `snippets` pin → `@builtbygio/snippets@1.5.6`.
- Wave 4: the `chevron://.atom/*` **host** spelling is gone as well. `welcome` and `snippets@1.5.6` use `chevron://.chevron/*`, so core's normalization was removed. Fixes *Open Your Snippets*, which the alias removal had quietly broken — core's default opener has no snippets case and the package matched only the `.atom` form. New gate `script/ci/menu-uri-openers.test.js` keeps an explicit menu-URI → owner table so this cannot recur.
- Wave 4: a stale `atom://` OS association is now withdrawn (`removeAsDefaultProtocolClient`) rather than left pointing at a scheme the app no longer handles, and an `atom://` command-line argument is dropped with a diagnostic instead of being treated as a file path.
- Wave 3: `season`, `document-register-element` and the `atom://` alias all **stay** — each failed its zero-callers gate for a specific reason, now recorded in `script/ci/wave3-gates.test.js`. Notably `atom://` is load-bearing: `image-view` ships `atom://image-view/images/transparent-background.png` in its LESS, resolved by `atom-protocol-handler`.
- Wave 3: clicking a `chevron://` link no longer warns that `atom://` is deprecated. `handleLinkClick` rewrote canonical `chevron://` URIs *to* `atom://` before handing them to `URIHandlerRegistry`, which then warned about the alias it had just been given. The scheme now passes through unchanged.

- Wave 2: `github` pin → `@builtbygio/github@0.37.13`, which drops the dead Relay layer left behind by the 8B migration — the unloadable `relay-network-layer-manager` (it required `relay-runtime`, never a dependency), 76 relay-compiler `__generated__` artifacts, a 655 KB `schema.graphql`, and the `graphql@14.5.8` runtime dep that nothing required. `graphql` is gone from the lockfile; the tarball drops 510 → 423 files and 3.30 → 1.9 MB unpacked. The live 8B path (`graphql-client`, `GraphQLQuery`, `relay-stub`, `graphql/recovered/`) is untouched and now gated by `script/ci/github-8b.test.js`.
- Wave 1 (complete): `Workspace.replace` runs closed files through `replace-in-files` in-process (same JS RegExp events), and forces a global regex the way the old Task worker did. Public `Task` export stays. `src/replace-handler.ts` removed.
- Wave 1 `sendSync`→`invoke` slice: the Windows jump list and the beep sound move to `chevron:app-get-jump-list-settings` / `chevron:app-set-jump-list` / `chevron:shell-beep`. The `atom-*-sync` twins stay for `remote-compat`. Clipboard stays sync — `atom.clipboard.read()` is synchronous public API.
- Wave 1 pin CSON inventory: all 94 catalog pins and the app tree ship **0** `.cson`. `season` is no longer a pin reader; it stays for user `.cson` dual-read, the compile cache, and third-party package data (`docs/reference/language-stack.md`).
- Wave 0 modernization contract: `script/ci/baseline-1.1.0.test.js` locks One Dark, host v2 off, `season`, the `atom://` alias, and the `Task` export. Architecture leftover table / GROK / ownership inventory match the 1.1.0 catalog (31 workspace + 83 npm, 0 git SHAs).

## [1.1.0] — 2026-08-26

**Unsigned preview.** pnpm workspace + `@builtbygio` catalog on npmjs; One Dark default; project folders open again.

### Changed

- App tree is a **pnpm 11** hoisted workspace. In-repo catalog packages install as `workspace:@builtbygio/<id>@*` so `packages/*` is what the editor runs. Published name remains `@builtbygio/<id>`; editor id stays unscoped.
- Owned catalog is on npmjs: in-repo packages via `workspace:`, bundled languages/UI and the 18 library/native pins via `npm:@builtbygio/<id>@ver`. No `builtbygio` git SHA pins remain in root `dependencies`.
- Default UI/syntax themes are **One Dark** (`one-dark-ui` / `one-dark-syntax`). `chevron-dark-*` stays bundled. `one-dark-ui` **1.12.6** sets `color-scheme: dark` for Electron 43 native widgets.
- mocha **11.8.0**, script ESLint **9** with `ESLINT_USE_FLAT_CONFIG=false`, dugite no longer uses `got`. Package host v2 routing is wired and **default off**.
- `keytar` and `fs-admin` always register with `NODE_MODULE_CONTEXT_AWARE` (Electron 43 renderer).

### Fixed

- **`snippets` was compiling its PEG grammar at run time.** Removing `transpile-peg-js-paths` in the previous release was justified by a scan that found no `.pegjs` sources — but that scan ran while the 65 owned packages still lived in `node_modules`, so `packages/snippets/lib/snippet-body.pegjs` was invisible to it. `snippet-body-parser` fell back to `loophole`'s `allowUnsafeEval` to build the parser on first use. The build step is restored, `snippet-body.js` is generated again, and the step now carries a comment saying why it exists.

### Fixed

- File → Add Project Folder / `chevron /path` crashed tree-view (`minimatch` missing under asar; Chromium flags swallowed the folder path). Nested `atom-select-list@0.7.2` `require('atom')` is skipped at copy time.
- CSS tree-sitter grammar failed (`tree_sitter_css_binding`); language-css now nests `tree-sitter-css` **0.23.2** with host prebuilds.

### Added

- The Jasmine harness defines `window.chevron` as well as `window.atom` (H3 PR 23 follow-up). Bundled package code calls `chevron.*` after the conversion, but the harness builds its own environment and defined only `atom`, so every package spec threw `ReferenceError: chevron is not defined` on its first `activatePackage`. Nightly run 32140370725 failed **37 of 37 suites**, most of them 100% of their tests, for this one reason.

- **Removed the `global.atomApplication` alias** (H3 PR 23 branding pass). The main-process application singleton is `global.chevronApplication` only; the 7 readers across `auto-update-manager`, `application-menu`, `context-menu` and `squirrel-update` were converted. No Atom-named global remains in the product. Local variables and parameters named `atomApplication` are deliberately untouched — they are not the global, and renaming them is churn with no behaviour change.

- All 10 remaining owned pins publish `chevron://` URIs (H3 PR 23.3): `settings-view` (12 refs), `github` (3), `keybinding-resolver` (2), `timecop` (2), and one each in `find-and-replace`, `notifications`, `snippets`, `spell-check`, `styleguide`, `tree-view`. With the 4 in-repo packages converted earlier, **no bundled package emits an `atom://` URI**. Core still accepts `atom://` — the workspace scheme fallback and the protocol handler both keep it — so deep links users already have continue to work. `script/ci/no-atom-uri.test.js` guards it.
- **Retired the `apm` shim** (H3 PR 23). cpm 0.2.0 publishes only the `cpm` bin; `cpm/bin/apm`, `cpm/bin/apm.cmd` and the Windows `resources/win/apm.*` launchers are gone. Nothing installs an `apm` name any more: the deb/rpm packages, `install-application`, and the legacy `app/apm/...` launcher shims all stop creating one. `PackageManager#getApmPath()` keeps its name — it is public API that packages call, `settings-view` spawns it to list installed packages — but resolves `cpm/bin/cpm` directly. Dead `script/lib/install-apm.js` and the `vendor/apm` packaging exclusion removed. `script/ci/no-apm.test.js` guards it.

- Workspace openers match either product URI scheme (H3 PR 23.3). If no opener claims a `chevron://` URI, `openSync` and `createItemForURI` retry it as `atom://`, and vice versa. Openers do their own matching — `settings-view` uses `uri.startsWith('atom://config')` — so without this a migrated caller would silently stop matching an unmigrated opener and the pane would simply never open. The 22 `atom://` URIs in the in-repo packages (`about`, `deprecation-cop`, `incompatible-packages`, `welcome`) are now `chevron://`; the 11 owned pins can follow one at a time.

- **Removed `global.atom`** (H3 PR 23 slice 5). `github` 0.37.11, `tree-view` 0.229.5 and `autocomplete-chevron-api` 0.10.10 stop using `atom` as a *value* (`typeof atom`, `.bind(atom)`, `atom && …`, `atom[name]`), which the bulk conversion missed because it only rewrote `atom.x`. The CI harnesses that evaluate the global inside the app — `script/ci/smoke-test.js` and `script/ci/measure-startup.js` — now read `chevron`. The editor sets `global.chevron` only; `global.atom` is undefined and `require('atom')` is `MODULE_NOT_FOUND`. This is the deletion slice 2 attempted and had to walk back — it is safe now that the conversion stream moved 1347 references across 54 bundled packages. The Jasmine harness sets its own `window.atom` (`spec/jasmine-test-runner.js`), so the ~7500 `atom.` references in spec files are unaffected. `global.atomApplication` is a different object and is unchanged.
- CoffeeScript is gone from the owned packages (H3 PR 23). 26 grammar specs across 20 `language-*` pins converted with `decaffeinate` and renamed to `.ts`, plus `language-less/update.coffee`. Each repo gains a `spec/globals.d.ts` for the Jasmine harness globals. `spec/jasmine-test-runner.js` now collects `-spec.ts`; it still matches `-spec.coffee` so a stale spec fails loudly rather than being skipped. **These specs could not run before**: PR 11 removed the CoffeeScript compilers and the runner `require()`s spec files, so a `.coffee` spec threw. The only CoffeeScript left is two `spec/fixtures/sample.coffee` files in `autosave` and `bookmarks`, which are test *data* and must stay. `script/ci/no-coffee.test.js` guards it.

- All 37 owned `builtbygio` package pins use the `chevron` global instead of `atom` (H3 PR 23 stream, batch). 1136 references converted across the pins, on top of 211 in-repo in the previous slice — 1347 in total. `script/ci/no-atom-global.test.js` now covers the pins as well as `packages/`. Also rescued the `github` pin: it referenced commit `50f4ba0d`, which was reachable from **no branch** — fetchable by SHA so installs worked, but one GC away from breaking permanently. It now lives on `chevron/atom-global`.

- In-repo bundled packages use the `chevron` global instead of `atom` (H3 PR 23 stream, slice 1 of ~39). 211 references across 17 packages. `script/ci/no-atom-global.test.js` guards `packages/*/lib` and `packages/*/src` against regression; it masks string literals and skips comments, so selectors like `"atom-text-editor"` and paths like `'../static/atom.less'` are untouched. The 38 owned `builtbygio` pins (1147 references) follow one repo at a time; `global.atom` can only be dropped once they are done.

- **Removed** `exports/atom.js` and the `atom` module-cache builtin (H3 PR 23 slice 2). `require('atom')` now fails with `MODULE_NOT_FOUND` instead of resolving to a deprecated shim. Core no longer *reads* `global.atom` anywhere — the `global.chevron || global.atom` fallbacks in `src/lsp/**` are gone. **`global.atom` itself stays**: 1360 bare `atom.` references survive across 57 bundled packages (40 of them external pins), so removing the global is a catalog conversion stream, not a core edit. `global.atomApplication` in the main process is a **different** object and is unchanged.
- **Removed** the `atom` and `apm` shell-command shims (H3 PR 23 slice 4). `Install Shell Commands` now installs `chevron` and `cpm` only, and startup auto-install does the same — it previously installed `atom` and `apm` and never `chevron`. `cpm/bin/apm` still ships: cpm declares it as a published bin and has a contract test for it, so retiring it belongs to a cpm release.

- `chevron://` is the product URI scheme (H3 PR 23 slice 3). `atom://` stays a **deprecated alias** that still resolves, warning once when used. Fixes a real bug: `chevron://` was registered with the OS but `URIHandlerRegistry.handleURI` rejected any scheme other than `atom:`, so a `chevron://` deep link resolved and then failed. Default-protocol registration and all user-facing prompt copy now lead with `chevron://`; the "dual-support forever" comment is gone. Deleting `atom://` is **not** done — 15 bundled packages still publish `atom://` URIs, 10 of them external pins.

- **Removed** `exports/atom.js`, the `global.atom` alias, and the `atom` module-cache builtin (H3 PR 23 slice 2). `require('atom')` now fails with `MODULE_NOT_FOUND` instead of resolving to a deprecated shim, and `global.atom` is undefined. Core no longer reads the alias anywhere — the `global.chevron || global.atom` fallbacks in `src/lsp/**` are gone. `global.atomApplication` in the main process is a **different** object and is unchanged; renaming it is the branding pass, not this PR.

- Core reads `chevron.*`, not the legacy `atom` global (H3 PR 23 slice 1). 59 bare `atom.` references across 21 files in `src/` now use `chevron.`. Behaviour-neutral while `global.atom` still exists; it is the prerequisite for deleting the alias, since the shim cannot go while core still reads it. Comments and message strings referencing `atom.*` are untouched.
- `src/package-host-eligibility.ts` is TypeScript, and `script/ci/src-typescript-first.test.js` now runs in CI. The guard existed but was never invoked, so Epic 21 landed six new `src/**/*.js` files against PR 16's TypeScript-first policy without CI noticing. `src/main-process/**` is now an explicit, documented exemption: main registers no TypeScript compile-cache, and utilityProcess entries are forked by literal path whose extension differs between dev and packaged builds. A companion assertion fails if any `.ts` appears under an exempt directory, so the exemption cannot quietly widen.
- Windows userData lives in `%LOCALAPPDATA%\chevron` (H3 PR 23b). `generate-metadata.js` writes `chevron` / `chevron-<channel>` instead of the Atom-era names. **No migration ships**: the owner confirmed there is no Windows install base, so there is no userData to orphan and a copy-forward migration would have been permanent boot-path complexity guarding a loss that cannot happen. The migration was designed (#199) and implemented (#206), then discarded once the premise was checked.

- TextMate is a **permanent supported fallback** (H3 PR 22 closed as not applicable, owner decision 2026-08-17). first-mate + oniguruma stay, wrapped and lazy-loaded (PR 14). The 13b port stream is finished and the 12-row keep-TextMate list in [docs/reference/language-stack.md](docs/reference/language-stack.md) will not empty: `language-hyperlink` and `language-todo` are injection grammars other packages depend on, `language-text` is plain text, `language-source` has no grammar. Deleting the TextMate engine would regress plain-text highlighting, TODO/FIXME scopes and hyperlink injection.
- All 94 bundled `packageDependencies` now declare `engines.chevron` (H3 PR 23 prerequisite). The 21 in-repo packages that previously declared only `engines.atom` — 8 themes plus `about`, `autoflow`, `dalek`, `deprecation-cop`, `dev-live-reload`, `git-diff`, `go-to-line`, `grammar-selector`, `incompatible-packages`, `line-ending-selector`, `link`, `update-package-dependencies`, `welcome` — gain `"chevron": "*"`. `engines.atom` stays until PR 23 removes the name surface.
- Windows userData migration plan ([docs/decisions/windows-userdata-migrate.md](docs/decisions/windows-userdata-migrate.md)) — the gate H3 PR 23b depends on. Design only, no code: copy-never-move out of `%LOCALAPPDATA%\atom`, skip regenerable caches, never overwrite newer data, one-shot marker, fail open, `CHEVRON_SKIP_USERDATA_MIGRATE=1` escape. Splits the work so the migration lands inert before the name flip, which is the irreversible half.
- `atom-select-list` 0.8.2 uses `require('chevron')` and `global.chevron` (H3 PR 23 prerequisite). It was the last `builtbygio` pin reaching for the Atom names, and `git-diff` / `grammar-selector` / `line-ending-selector` depend on it. `script/ci/owned-require-chevron.test.js` is now wired into `ci.yml` — it existed but was never run, which is why this went unnoticed.

- Package host v2 documentation (H3 Epic 21, slice 21.5): [package host design](docs/reference/security-phase-s-package-host.md) records what is built vs still owed; [package-node-policy](docs/reference/package-node-policy.md) gains "Writing a host-eligible package" for T2 authors; [cpm-design](docs/reference/cpm-design.md) states plainly that the Pulsar registry is a client implementation, not a product store — T2 reopening depends on the host, not a registry URL. Architecture doc marks Epic 21 slices landed and records that **routing is still off**.
- Package host v2 hybrid routing (H3 Epic 21, slice 21.4): `src/package-host-eligibility.js` decides whether a package may run in the host. Implements the design doc's **(B) Hybrid** slice — pure-logic community packages go to the host; anything touching the DOM (`document`, `window`, `createElement`, `customElements`, etch/React, workspace panels, view registry) stays editor-side under the v1 require policy. Packages needing privileged Node also stay in-process, so a policy error is not converted into an activation failure. `package.json` `chevronPackageHost: "eligible" | "editor"` overrides the heuristics in both directions. Detection is conservative by design: a false "needs DOM" costs nothing, a false "eligible" blanks a UI. Routing is inert unless `core.packageHostV2` / `CHEVRON_PACKAGE_HOST_V2` is on.
- Package host v2 services (H3 Epic 21, slice 21.3): `providedServices` / `consumedServices` cross the process boundary as **descriptors** (name, version, method list) rather than live objects, with each side building an RPC proxy. Host packages can provide services the editor calls, and consume editor-side services through a reverse `host-request` channel. Late offers reach already-active consumers, and each consumer method is called at most once per service version. Range matching uses a small internal semver subset (`*`, exact, `^`, `~`, comparators) because the host must load in CI's `unit-and-cpm` job, which never runs a root `npm ci`.
- Package host v2 activation (H3 Epic 21, slice 21.2): the host can now activate **logic-only** packages. `workers/package-host-require.js` is a restricted loader — package code gets the stub proxy for `require('chevron')`/`require('atom')`, and privileged ids, native addons and `.node` bindings throw unconditionally (no `CHEVRON_RESTRICT_PACKAGE_REQUIRES` escape, unlike the in-process v1 policy). `workers/package-host-stub.js` implements the RPC-friendly `chevron.*` surface: `config` served from a snapshot pushed at activate time, `commands` (selector-string targets only), `notifications`, `workspace.open` by URI, plus `Disposable`/`CompositeDisposable`. Contributions stream to the editor as descriptors. Fixtures in `spec/fixtures/packages/package-host-{logic-only,privileged}`.
- Package host v2 bootstrap (H3 Epic 21, slice 21.1): `src/main-process/package-host-manager.js` supervises a `chevron-package-host` `utilityProcess` defined by `src/main-process/workers/package-host.js`, reachable over allowlisted `chevron:package-host-*` IPC. The host boots, answers `ping`/`describe`/`shutdown`, and **loads no packages yet** — activation lands in 21.2. Gated by `core.packageHostV2` (default `false`). See [docs/reference/security-phase-s-package-host.md](docs/reference/security-phase-s-package-host.md).

### Fixed

- Load `tree-sitter-perl` (ESM syntax, no `"type":"module"`) through `node-gyp-build` instead of `require()`. Electron treated that file as a SyntaxError and smoke treated the fatal grammar notification as a hard fail.

### Changed

- `language-ruby-on-rails` 0.26.0 ships the Rails dialect grammars and snippets as JSON (H2 PR 13c). `season` stays. See [docs/reference/language-stack.md](docs/reference/language-stack.md).

- `language-sass` 0.64.0 ships the TextMate `source.css.scss`, `source.sass`, and `source.sassdoc` grammars, settings, and snippets as JSON (H2 PR 13c). Tree-sitter stays default for SCSS. `season` stays. See [docs/reference/language-stack.md](docs/reference/language-stack.md).

- `language-objective-c` 0.17.0 ships the `source.objc`, `source.objcpp`, and `source.strings` grammars, settings, and snippets as JSON (H2 PR 13c). `season` stays. See [docs/reference/language-stack.md](docs/reference/language-stack.md).

- `language-git` 0.20.0 ships the `text.git-commit`, `source.git-config`, and `text.git-rebase` grammars, settings, and snippets as JSON (H2 PR 13c). `season` stays. See [docs/reference/language-stack.md](docs/reference/language-stack.md).

- `language-csharp` 1.3.0 ships the TextMate `source.cs`, `source.csx`, and `source.cake` grammars, settings, and snippets as JSON (H2 PR 13c). Tree-sitter stays default for C#. `season` stays. See [docs/reference/language-stack.md](docs/reference/language-stack.md).

- `language-xml` 0.37.0 ships the TextMate `text.xml` and `text.xml.xsl` grammars, settings, and snippets as JSON (H2 PR 13c). Tree-sitter stays default for XML. `season` stays. See [docs/reference/language-stack.md](docs/reference/language-stack.md).

- `language-property-list` 0.10.0 ships the `source.plist` and `text.xml.plist` grammars, settings, and snippets as JSON (H2 PR 13c). `season` stays. See [docs/reference/language-stack.md](docs/reference/language-stack.md).

- `language-php` 0.50.0 ships the TextMate `text.html.php` and `source.php` grammars, settings, and snippets as JSON (H2 PR 13c). Tree-sitter stays default. `season` stays. See [docs/reference/language-stack.md](docs/reference/language-stack.md).

- `language-perl` 0.40.0 ships the TextMate `source.perl` and `source.perl6` grammars, settings, and snippets as JSON (H2 PR 13c). Tree-sitter stays default for Perl 5. `season` stays. See [docs/reference/language-stack.md](docs/reference/language-stack.md).

- `language-coffee-script` 0.51.0 ships the `source.coffee` and `source.litcoffee` grammars, settings, and snippets as JSON (H2 PR 13c). `season` stays. See [docs/reference/language-stack.md](docs/reference/language-stack.md).

- `language-clojure` 0.24.0 ships the TextMate `source.clojure` grammar, settings, and snippets as JSON (H2 PR 13c). Tree-sitter stays default. `season` stays. See [docs/reference/language-stack.md](docs/reference/language-stack.md).

- `language-yaml` 0.34.0 ships the TextMate `source.yaml` grammar and settings as JSON (H2 PR 13c). Tree-sitter stays default. `season` stays. See [docs/reference/language-stack.md](docs/reference/language-stack.md).

- `language-toml` 0.22.0 ships the TextMate `source.toml` grammar and settings as JSON (H2 PR 13c). Tree-sitter stays default. `season` stays. See [docs/reference/language-stack.md](docs/reference/language-stack.md).

- `language-sql` 0.27.0 ships the TextMate `source.sql` grammar and settings as JSON (H2 PR 13c). Tree-sitter stays default. `season` stays. See [docs/reference/language-stack.md](docs/reference/language-stack.md).

- `language-mustache` 0.15.0 ships the `text.html.mustache` and `source.sql.mustache` grammars as JSON (H2 PR 13c). `season` stays. See [docs/reference/language-stack.md](docs/reference/language-stack.md).

- `language-make` 0.24.0 ships the `source.makefile` grammar and settings as JSON (H2 PR 13c). `season` stays. See [docs/reference/language-stack.md](docs/reference/language-stack.md).

- `language-less` 0.36.0 ships the TextMate `source.css.less` grammar and settings as JSON (H2 PR 13c). Tree-sitter stays default. `season` stays. See [docs/reference/language-stack.md](docs/reference/language-stack.md).

- `language-gfm` 0.91.0 ships GFM settings and snippets as JSON (H2 PR 13c). Grammar was already JSON. `season` stays. See [docs/reference/language-stack.md](docs/reference/language-stack.md).

- `language-todo` 0.30.0 ships the `text.todo` injection grammar and snippets as JSON (H2 PR 13c). `season` stays. See [docs/reference/language-stack.md](docs/reference/language-stack.md).

- `github` 0.37.9: GitHub App device-flow login (classic PAT fallback); `electron.remote` dropped from `directory-select.js` and `git-timings-view.js` (8B). Inbox stays. **Not** gone from the package: 7 files still use `require('electron').remote` — `Menu`/`MenuItem` in `actionable-review-view.js`, `staging-view.js`, `conflict-controller.js`, `issueish-list-controller.js`; `BrowserWindow` in `worker-manager.js`; `getCurrentWindow()` in `event-logger.js` and `git-shell-out-strategy.js`. These block PR 20 (`exports/remote.js` delete) until the github epic.

- `github` 0.37.7: mutations and paging use `graphql-client`; `react-relay` / `relay-runtime` dropped (8B). Inbox stays.

- `github` 0.37.4: issue/PR detail, reviews pane, comment decorations, and create-repo dialog use `graphql-client` instead of Relay `QueryRenderer` (8B). First-page reviews only; load-more/refetch/reaction mutations are stubs. Inbox stays.

- `github` 0.37.3: open-PR search and checked-out PR lists use `graphql-client` instead of Relay `QueryRenderer` (8B). Inbox stays.

- `github` 0.37.2: GitHub tab header and remote repo lookup use `graphql-client` instead of Relay `QueryRenderer` (8B). Inbox stays.

- `github` 0.37.1: recovered GraphQL operations from Relay artifacts; issue/PR and @mention hover tooltips use `graphql-client` instead of Relay `QueryRenderer` (8B). Inbox stays.

- `github` 0.37.0: React 18.3 and `createRoot` (8B first slice). Inbox stays. Relay 5 / graphql@14 stay (compiled artifacts). Login pane uses a classic GitHub PAT, not `github.atom.io`.

- First-mate / oniguruma boot when a TextMate grammar is **assigned** to a buffer, not at GrammarRegistry construct (H2 PR 14). Tree-sitter-only sessions do not load the NAN addon. first-mate is not deleted.

- fuzzy-finder 1.15.1 and symbols-view 0.118.6 no longer call `Task` (H2 PR 14a). Path crawl and project tags run in-process. `Workspace.replace` still uses `Task`. `Task` is not deleted.

- Default UI/syntax themes are `chevron-dark-ui` / `chevron-dark-syntax`. Theme-manager fallback matches. `one-dark-*` stays bundled. Config-schema and settings-view product copy say Chevron (H2 PR 17). `Package.getType()` is `'chevron'`. Does not change Windows userData name.

- New `src/` files are TypeScript. Existing `src/**/*.js` is grandfathered and converted only when already being edited (H2 PR 16). CI bans new `.js` under `src/`. No mass rename.

- Replace deprecated `vscode-ripgrep@1.9.0` with `@vscode/ripgrep@1.15.14` (H2 PR 15). Same CJS `rgPath` / `bin/rg` layout. Bootstrap fallback now fetches `microsoft/ripgrep-prebuilt` v13.0.0-13 (native darwin-arm64). Not 1.18 (ESM + optionalDependencies).

- `language-text` 0.8.0 ships the `text.plain` grammar and snippets as JSON (H2 PR 13c). `season` stays. See [docs/reference/language-stack.md](docs/reference/language-stack.md).

- `language-hyperlink` 0.18.0 ships the `text.hyperlink` injection grammar as JSON (H2 PR 13c). `season` stays. See [docs/reference/language-stack.md](docs/reference/language-stack.md).

- `language-source` 0.10.0 ships `.source` editor settings as JSON (H2 PR 13c). `season` stays — other language pins still ship CSON. See [docs/reference/language-stack.md](docs/reference/language-stack.md).

- C# highlighting defaults to tree-sitter (`tree-sitter-c-sharp@0.23.5` via `builtbygio/language-csharp` 1.2.0). Official grammar with npm prebuilds. `source.csx` and `source.cake` stay TextMate. TextMate `csharp.cson` stays as the fallback. See [docs/reference/language-stack.md](docs/reference/language-stack.md).

- Clojure highlighting defaults to tree-sitter (`tree-sitter-clojure-orchard@0.2.8` via `builtbygio/language-clojure` 0.23.0). No official `tree-sitter/tree-sitter-clojure`; oakmac `0.4.0` is 2019/`nan` and is not used. TextMate `clojure.cson` stays as the fallback. Bootstrap rebuilds the N-API addon (no npm prebuilds). See [docs/reference/language-stack.md](docs/reference/language-stack.md).

- Perl highlighting defaults to tree-sitter (`tree-sitter-perl@1.2.1` via `builtbygio/language-perl` 0.39.0). Perl 6 / Raku stays TextMate. TextMate `perl.cson` stays as the fallback. Bootstrap rebuilds the N-API addon (no npm prebuilds). See [docs/reference/language-stack.md](docs/reference/language-stack.md).

- SCSS highlighting defaults to tree-sitter (`tree-sitter-scss@1.0.0` via `builtbygio/language-sass` 0.63.0). Indented Sass and SassDoc stay TextMate. TextMate `scss.cson` stays as the fallback. See [docs/reference/language-stack.md](docs/reference/language-stack.md).

- Less highlighting defaults to tree-sitter (`mdovale/tree-sitter-less` via `builtbygio/language-less` 0.35.0). No published npm package; bootstrap rebuilds the N-API addon. TextMate `less.cson` stays as the fallback. See [docs/reference/language-stack.md](docs/reference/language-stack.md).

- SQL highlighting defaults to tree-sitter (`@derekstride/tree-sitter-sql@0.3.11` via `builtbygio/language-sql` 0.26.0). No official `tree-sitter/tree-sitter-sql`; this is the maintained grammar. TextMate `sql.cson` stays as the fallback. See [docs/reference/language-stack.md](docs/reference/language-stack.md).

- TOML highlighting defaults to tree-sitter (`@tree-sitter-grammars/tree-sitter-toml@0.7.0` via `builtbygio/language-toml` 0.21.0). TextMate `toml.cson` stays as the fallback. See [docs/reference/language-stack.md](docs/reference/language-stack.md).

- PHP highlighting defaults to tree-sitter (`tree-sitter-php@0.24.2` via `builtbygio/language-php` 0.49.0). `text.html.php` uses the HTML+PHP grammar; `source.php` uses `php_only`. TextMate `html.cson` / `php.cson` stay as fallbacks. See [docs/reference/language-stack.md](docs/reference/language-stack.md).

- XML highlighting defaults to tree-sitter (`@tree-sitter-grammars/tree-sitter-xml@0.7.0` via `builtbygio/language-xml` 0.36.0). `text.xml.xsl` and the TextMate `xml.cson` stay as fallbacks. See [docs/reference/language-stack.md](docs/reference/language-stack.md).

- YAML highlighting defaults to tree-sitter (`@tree-sitter-grammars/tree-sitter-yaml@0.7.1` via `builtbygio/language-yaml` 0.33.0). TextMate `yaml.cson` stays as the fallback. See [docs/reference/language-stack.md](docs/reference/language-stack.md).

- Catalog of every bundled `language-*`: tree-sitter, TextMate-only, or both, with a named owner and **port** / **keep TextMate** decision. See [docs/reference/language-stack.md](docs/reference/language-stack.md). This is the H2 exception list — first-mate stays. `GrammarRegistry.getParserKindCounts()` reports live TextMate vs tree-sitter grammar counts.

- Windows x64 cold start (GHA `windows-2022`, custom snapshot): median wall **2,734 ms**; workspace-ready **1,585 ms**; require interval **15 ms**. Darwin stock snapshot is **frozen** (no constructor bisection). Linux/Windows keep the custom snapshot. `measure-startup.js` finds `Chevron x64/chevron.exe` via `find-packaged-app`. See [docs/reference/startup-snapshot-plan.md](docs/reference/startup-snapshot-plan.md) §4.9–§4.10.

- Compile-cache no longer registers Coffee or Babel-prefix compilers. TypeScript and CSON stay. `src/babel.js` and `src/coffee-script.js` are deleted.

- New tests are `node:test` under `script/ci/`. Dropped Coffee/Babel no-op transpile from `script/build` and unused script `babel-core@5`. Kept CSON pack-time transpile, `script/test`, and donna/coffeelint (still invoked).

- Git workers are **utilityProcess only**. The emergency Node BrowserWindow path (`CHEVRON_ALLOW_PACKAGE_WORKER_BROWSERWINDOW`) is gone. `atom-create-browser-window-sync` always refuses.

- First-party display IPC uses `invoke` (`chevron:get-primary-display-work-area-size`, `chevron:get-user-default`). Sync `atom.confirm` and `remote-compat` `sendSync` twins stay. `require("remote")` is deprecated as unsupported.

- First-party `atom-*` elements are constructed via `createCustomElement` / factories. `document-register-element` stays for owned pins and etch/React host tags.

- Packaging uses `@electron/packager` 18.4.4 instead of `electron-packager` 15. Output names, asar unpack globs, fuses, and Linux `Chevron-linux-<arch>` layout are unchanged. `electron-link` / custom snapshot stay.

- User `~/.chevron` config, keymap, and snippets default to JSON. Existing `*.cson` still load; the first boot copies them to `*.json` and leaves the CSON in place. Escape: `CHEVRON_CONFIG_CSON=1`. `season` stays for pin CSON.

- `Workspace.scan` is ripgrep only. Deleted `DefaultDirectorySearcher` / `scan-handler` and dropped the `scandal` dependency (replace already left it). `CHEVRON_SEARCH_ENGINE=scandal` and `options.ripgrep === false` no longer switch engines. `Task` stays for fuzzy-finder, symbols-view, and replace.

- Find-in-project ripgrep is spawned from main (`chevron:rg-search-start` / cancel), not `child_process.spawn` in the preload searcher. JSON-line adapter and event semantics are unchanged. `shell: false`.

- Project replace no longer uses scandal `PathReplacer`. Closed files are rewritten with JS `RegExp` (same semantics as the open-buffer path). `Task` still hosts the worker. Scandal remains for the search escape hatch.

- Find-in-project defaults to ripgrep. `find-and-replace.useRipgrep` is now `true`. `Workspace.scan` treats an omitted `options.ripgrep` as ripgrep. One-release escape: set the pin to `false` and/or `CHEVRON_SEARCH_ENGINE=scandal`. Scandal search and `Task` stay.

- Architecture target is [docs/reference/chevron-architecture-modernization.md](docs/reference/chevron-architecture-modernization.md). Living docs no longer teach Atom dual-support, apm Node 12, or `Task` as the package-author worker. `docs/reference/atom-architecture.md` is a current-state sketch that defers to that target. Custom V8 snapshot status in `docs/reference/build-modernization.md`: Linux/Windows on, Darwin stock.
- Own remaining unowned core loaders as `builtbygio` git pins: `first-mate@7.4.3`, `atom-keymap@8.2.15`, `atom-select-list@0.8.1`, `season@6.0.2`, `scandal@3.2.0`, `text-buffer@13.18.6`, `fs-admin@0.15.0`, `scrollbar-style@4.0.1`. Each ships compiled `lib/` from the npm tarball (several Atom git tags were Coffee-only or missing the published version). `prepare`/`prepublish` that `rimraf lib/` are no-ops. Overrides hoist nested copies (including text-buffer’s `fs-admin@0.19` and owned-package `atom-select-list@0.7.2`) to the same SHAs.
- Bootstrap force-copy of monorepo superstring/watcher no longer includes `packages/*/build/` and only runs when natives are actually rebuilt, so a warm cache cannot ship a host-Node `.node`. `link-package-natives-to-root` no longer copies `tree-sitter`.
- `./script/build` without `--no-bootstrap` no longer calls the dead `script/bootstrap` stub. A bootstrapped tree packages; a cold tree prints the `bootstrap-modern` commands.
- Own the remaining 22 TextMate-only `language-*` packages (`#79`). No `atom/*` app git pins left.
- Pre-transpile `builtbygio/github` `lib/` to CJS and drop `atomTranspilers`. Packaging no longer runs a host Babel 7 install inside that package.
- Custom V8 snapshot stays **stock on Darwin**. CI #125 generated a valid pair on both Mac archs then the process died at smoke (`app exited during startup`). Linux/Windows keep the custom snapshot. `CHEVRON_FORCE_MKSNAPSHOT=1` still retries.
- Mac arm64 bootstrap: `ensure-ripgrep` was dying on an unauthenticated GitHub API 403 (`microsoft/ripgrep-prebuilt` v12.1.1). Pass `GITHUB_TOKEN`, `--force` when `bin/rg` is missing, and fall back to the release asset URL.
- Jasmine (#57) first nightly: every renderer spec crashed on `jasmine-node` `failure-tree.coffee` (#62). Ship a compiled stand-in. `AtomWindow` tests no longer require `resourcePath` / `Atom` in the window title.

### Fixed

- Fatal-error **Create Issue** card files on `builtbygio/chevron` instead of archived `atom/atom`. The dead atom.io updates check no longer leaves the button unwired.
- LSP no longer fails silently: notify when no server is registered or the project is untrusted (`lsp-ui` stays on first paint). Discover `chevron-lsp-*` binaries installed under `~/.chevron/packages` so cpm installs work without PATH. `chevron-lsp-typescript` no longer requires `event-kit` (user-home packages cannot see app `node_modules`). Opening a project shows a Chevron-themed trust modal; the choice is saved in `trusted-projects.json`.
- Closing a split pane (Markdown Preview) no longer strips the surviving pane’s DOM. Welcome Guide **Open Installer** / **theme picker** activate `settings-view` before opening `atom://config/*`. Crash / recovery dialogs say Chevron and point at `builtbygio/chevron`.
- `.c` (and other official tree-sitter languages) had no colour: `loadLanguageModule` stripped `{ name, language, nodeTypeInfo }` down to the raw Language, so tree-sitter 0.25 could not build node classes. Keep the full module. Also stop deferring `language-*` so grammars exist before the first editor. Reject an unusable parser so the TextMate grammar can still win.
- Incremental tree-sitter highlight after edits: official `hasChanges` is a boolean getter, not DeeDeeG's `hasChanges()`.
- `bootstrap-modern` no longer overwrites npm `tree-sitter@0.25` with a vendored DeeDeeG 0.17 / ABI 12 tree. That is why local builds kept an old runtime after #113.
- Deleted unused `packages/tree-sitter` (DeeDeeG 0.17). Runtime is npm `tree-sitter@0.25.1` plus official `tree-sitter-*` N-API prebuilds.
- Deleted `patch-tree-view-stats.js` (already in builtbygio/tree-view). Stopped rewriting official grammar addons and owned superstring/watcher sources that already have the V8 / context-aware fixes.
- Forked remaining compile-patched natives to `builtbygio` and folded the Electron 43 / V8 15 fixes into those sources. Deleted `patch-natives-context-aware`, `patch-v8-api`, `patch-oniguruma-gyp`, `patch-spellchecker-win`, and `patch-keytar-nan`.
- Deleted no-op / unused bootstrap patches: `patch-nested-nan`, `patch-github-remote`, `patch-settings-view-registry`, `patch-apm-npm`, `patch-apm-download-node`.
- Owned `atom-pathspec` (IPC `getPath`) and `isbinaryfile@2` (`main: index.js`). Deleted `patch-packages-remote-ipc` and `patch-dep-package-json`. Root `isbinaryfile@3` is unchanged.
- Owned `nslog` / `ctags` now ship the compiled `lib/*.js` from the npm tarball (`package.json` `main`). The git tags only had Coffee sources, so the packaged app failed to `require` them.
- Settings install/uninstall: accept apm's `install --json`, `install --check`, and `uninstall --hard` so commander 12 does not reject the settings-view argv.
- Find-in-project: download `vscode-ripgrep`'s `rg` during bootstrap/package (skipped by `--ignore-scripts`) so packaged `app.asar.unpacked` has the binary.
- Settings installed/outdated lists: `cpm ls --json` emits the apm `{ user, core, dev, git }` shape; `cpm outdated --json` exits 0 with `[]`.

### Changed

- Newly owned natives (`nslog`, `ctags`, `nsfw`, `atom-pathspec`, `isbinaryfile@2`, and the other builtbygio native pins) keep the APIs Chevron actually calls: nslog is still a function, ctags still has 3-arg `findTags` + `createReadStream`, oniguruma still exports `OnigRegExp`/`OnigScanner`, nsfw still uses actions 0–3, isbinaryfile stays the 2.x buffer API. Coffee/grunt/Atom CI dropped; keytar no longer pulls `prebuild-install`.
- Startup harness waits for `window:setup-window:end` (workspace ready) and graceful-quits so the V8 compile cache can persist. Linux x64 1.0.1 baseline: ~2.1 s cold / ~2.0 s warm; cache writes but only saves ~6%. See [docs/reference/startup-snapshot-plan.md](docs/reference/startup-snapshot-plan.md).
- Defer heavy bundled packages (`github`, `markdown-preview`, `settings-view`, autocomplete, `language-*`, …) until after first paint. Linux `setup-window:end` **1582 → 1103 ms**. Skip the untitled editor when Welcome will auto-open.
- Restore the custom V8 startup snapshot on Electron 43: evaluate modules at snapshot time, construct `AtomEnvironment` at runtime. Linux require interval **327 → 11 ms**; workspace-ready is unchanged on a fast host because construction still runs at runtime. `electron-mksnapshot` is driven so the context generator sees the custom isolate blob, not Electron's stock one. `CHEVRON_SKIP_MKSNAPSHOT=1` keeps the stock path.

## [1.0.1] — 2026-08-13

**Unsigned preview.** Same 1.0 contract as 1.0.0: owned catalog, Phase S Option C, GitHub Releases. Installers: [v1.0.1](https://github.com/builtbygio/chevron/releases/tag/v1.0.1). See [docs/reference/releases.md](docs/reference/releases.md).

### Added

- Linux **Jasmine** nightly + manual workflow (`jasmine.yml`) and opt-in on the main CI (dispatch `run_full_core_tests` or PR label `jasmine`). Not a required PR gate. `script/test` finds `Chevron-linux-<arch>/chevron`. See [docs/reference/jasmine-ci.md](docs/reference/jasmine-ci.md) (#57).

### Changed

- Official **tree-sitter 0.25.1** (N-API) replaces `file:packages/tree-sitter` (DeeDeeG / ABI 12). Tree-sitter-backed `language-*` are now **builtbygio** pins with current `tree-sitter-*` grammars (ABI 13–15). `parseTextBuffer` → `parse(buffer.getText())`. TextMate-only `language-*` stay on `atom/*` (#79).
- ESM official grammars (`tree-sitter-css@0.25` is `"type": "module"`) load through `node-gyp-build` instead of sync `require()`. Packaging keeps only host-arch `prebuilds/`; RPM `brp-strip` is undefined so leftover `.node` files cannot fail the package.
- Pin `tree-sitter-css` **0.23.2** (CJS) so packaged macOS/Windows can `require()` the grammar; 0.25.0 is ESM + top-level await.
- Owned tree-sitter `language-*` (and in-repo `language-rust-bundled`) no longer ship CoffeeScript: grammars/settings/snippets are JSON; injection mains and specs are TypeScript.
- Owned catalog modernization pass (32 `builtbygio/*` product packages): remaining CoffeeScript/CSON dropped (JSON keymaps/menus; TypeScript specs/mains), `engines.chevron` on every fork, coffeelint removed.
- Owned product `lib/` / `src/` use `require('chevron')`. The `require('atom')` host shim stays for community packages and specs.
- **tree-view** leftover `lib/*.js` is TypeScript (`fs-via-main` included).

### Security

- Dependabot lockfile hygiene: npm `overrides` pin patched same-major releases (`minimatch` 3.1.4, `brace-expansion` 1.1.18, `js-yaml` 3.15.1, `lodash` 4.18.x, `form-data` 2.5.6, `tar` 6.2.1 / 7.5.21, `postcss` 8.5.23, and similar) on the root, `script/`, `apm/`, nested package, and leftover VSTS/update-server lockfiles. Direct bumps: `minimatch` 3.1.4, `postcss` 8.5.23, script `semver` 5.7.2 / `simple-git` 3.x, update-server `express` 4.21. Unpatched: residual `request`/`hawk`, mocha/growl.
- **archive-view** lists/reads archives through [builtbygio/ls-archive](https://github.com/builtbygio/ls-archive) (`list`/`readFile` unchanged). **tar 7** `Parser` replaces `ls-archive@1.3.4` / `tar@2` `Parse()`. Zip still uses `yauzl`; `.tar.bz2` still uses `unbzip2-stream`.
- Autocomplete update/doc-fetch scripts (`autocomplete-chevron-api`, `autocomplete-css`, `autocomplete-html`) use `fetch` instead of the deprecated `request` package.
- **settings-view** `atom-io-client` uses `fetch` for Pulsar registry + GitHub avatars; the runtime `request` dependency is gone.
- Code scanning: CI `permissions: contents: read`; skip `__proto__` in `Config.deepDefaults`; Windows `BufferedProcess` quoting escapes backslashes and ignores `COMSPEC`; tooltip HTML goes through DOMPurify (attribute titles stay text); lockfile git URL rewrite only matches a prefix; local Squirrel test server confines `sendFile` and rate-limits.

### Fixed

- Welcome / Guide **Open a Project** uses `application:add-project-folder` (Linux/Windows `application:open` mixed file+folder dialogs often cancel immediately). Off-macOS `promptForPath('all')` is a folder picker with dialog errors logged.
- Opening a project folder now updates FS IPC allowed roots **before** tree-view `lstat`s the path. Strict `core.fsIpcStrict` was treating the new folder as missing, so the tree stayed empty.
- FS IPC `collectDefaultRoots` now uses `getAllWindows()`. It read `atomApplication.windows`, which is never set, so real project folders were blocked (empty tree). `/tmp` projects still appeared because temp is always allowed.
- Stop wrapping `document.registerElement` with Grim. The `document-register-element` polyfill must stay (contextIsolation: native `define()` does not upgrade `document.createElement('atom-*')`); its `define()` calls `registerElement`, which was a false deprecation from `styles-element.js`.
- First-party `src/text-editor-element.js` `require('chevron')` so startup no longer emits the `require("atom")` legacy warning from core.
- Deprecation Cop labels untitled Grim stacks as **chevron core**, not atom core.
- macOS `--compress-artifacts` zip is per-arch (`chevron-mac-x64.zip` / `chevron-mac-arm64.zip`) so a dual-arch GitHub Release no longer overwrites one Mac build.

## [1.0.0] — 2026-08-12

**Unsigned preview.** Modernization 1.0: owned catalog, Phase S Option C, GitHub Releases as the update URL. Binaries are **not** codesigned. See [docs/reference/releases.md](docs/reference/releases.md) and [docs/process/dogfood-1.0.md](docs/process/dogfood-1.0.md).

Deferred on purpose: package host v2, `language-*` forks (#79), `@electron/packager`, custom E43 snapshot, signing.

### Security

- **Phase S complete (Option C):** editor Chromium `sandbox` stays **false** by product decision ([docs/decisions/security-phase-s-decision.md](docs/decisions/security-phase-s-decision.md)). GitHub package git workers use **utilityProcess only** (Node BrowserWindow path is emergency-only via `CHEVRON_ALLOW_PACKAGE_WORKER_BROWSERWINDOW=1`). Community native/privileged require restrict and package-host design remain as shipped. S4 sendSync→invoke and package-host v2 are post–Phase S.
- **Repo audit P0–P2 hygiene** (SECURITY.md, Help URLs, inventories, unit CI, arm64 soft-gate, legacy transpile isolate, nested-modules policy) — see prior unreleased bullets in git history / closed issues #51–#67.

### Fixed

- README / CONTRIBUTING license links point at `LICENSE.md`; CONTRIBUTING workflow documents default branch `master` (not `main`).
- Win32 auto-updater `update-downloaded` release URL uses the configured feed / GitHub releases instead of `https://atom.io`.
- **Restore builtbygio package pins** after #81 accidentally rewrote several ownership URLs back to `atom/*`. Land **`autocomplete-chevron-api`** rename end-to-end (dep key, packageDependencies, require, fork `name`, decaffeinate patch). Pin-policy CI test prevents regressions.

### Added

- **Unsigned preview releases:** tag `v*` publishes multi-platform CI artifacts to GitHub Releases. Check for Update queries the Releases API and opens the download page (no silent install). Update URL: https://github.com/builtbygio/chevron/releases — [docs/reference/releases.md](docs/reference/releases.md).
- **LSP plan + Phases 0–5 + goal hardening:** [docs/reference/lsp-design.md](docs/reference/lsp-design.md). Phases 0–5 as planned; adjustments for G5 supervision (crash restart/backoff/storm/idle), G6 replaceable `lsp.diagnostics` (+ gutter/panel + stub consumer), clearer unsandboxed trust copy.

### Changed

- **Class C fold:** owned pins now ship the precompiled decaffeinate/debabel JS (`archive-view`, `autocomplete-chevron-api`, `autocomplete-css`, `bookmarks`, `keybinding-resolver`, `open-on-github`, `styleguide`, `symbols-view`, `timecop`, `wrap-guide`). Bootstrap no longer patches `node_modules` for Coffee/babel-prefix leftovers; `script/patches/decaffeinated-*` and `debabelled-*` removed.
- **Runtime SCA:** owned `markdown-preview`, `autocomplete-plus`, `github`, `notifications`, and `settings-view` pins bump **marked 4.3.0** (last CJS; call `marked.parse`) and **DOMPurify 3.4.13**. `github` sanitizes after parse (marked 1+ dropped `sanitizer`) and uses dugite **1.110.0**. Root overrides force those marked/DOMPurify versions and **tar 6.2.1** under dugite. In-repo `deprecation-cop` matches. Leftover: residual `request`/`form-data` — see [docs/reference/sca-runtime-inventory.md](docs/reference/sca-runtime-inventory.md).
- **SUPPORT.md** rewritten for Chevron (#75): points at README, `docs/`, CONTRIBUTING, Issues, and SECURITY.md. Dead Atom Flight Manual / atom.io API / Atom Discussions links removed.
- **Docs hygiene (#76):** first-party `docs/` point at Chevron, not the dead Flight Manual; `docs/rfcs/` marked historical. **package-node-policy.md** matches Chevron-only home and legacy `atom` aliases ([REBRANDING.md](docs/decisions/REBRANDING.md)).
- **Build modernization (Streams A–E):** A–C as before; **B** — `overrides.nan=2.28.0` (no nested keytar nan 2.14), frozen Class C patch sets; **D** — [packaging.md](docs/reference/packaging.md), stock V8 snapshot marker, packager retained; **E** — [dependency-graph.md](docs/reference/dependency-graph.md), `atom/*` git pin ceiling (33). See [docs/reference/build-modernization.md](docs/reference/build-modernization.md).
- **Chevron-only product policy:** drop dual-support commitment. Default config home is **`~/.chevron`** (no default to `~/.atom`). Prefer `engines.chevron` (cpm warns on `engines.atom` alone). `require('atom')` logs a one-shot deprecation warning. See [docs/decisions/REBRANDING.md](docs/decisions/REBRANDING.md).
- **Package ecosystem:** **owned catalog only** for the near term; open/sandboxed community packages deferred until base Chevron is ready (package host v2). See [docs/decisions/package-ecosystem-strategy.md](docs/decisions/package-ecosystem-strategy.md).
- **Atom → Chevron rename program (Phases 0–5):** Chevron-primary API — `global.chevron` / `global.chevronApplication` / `require('chevron')` with `atom` aliases; bundled themes renamed `atom-*-ui/syntax` → `chevron-*-ui/syntax` with config migrate for old names; monorepo packages prefer `require('chevron')`. Policy in [docs/decisions/REBRANDING.md](docs/decisions/REBRANDING.md) + [docs/process/atom-to-chevron-rename-plan.md](docs/process/atom-to-chevron-rename-plan.md). Deferred: `atom-keymap`, `atom-select-list`, `@atom/*`.
- **#62 Options 2–3 — drop CoffeeScript and Babel 5 runtime transpile:** remove `coffee-script` and `babel-core@5` from app dependencies. Bootstrap decaffeinates remaining Coffee `lib/` packages and applies precompiled plain JS for atom/* babel-prefix packages; owned builtbygio forks (settings-view, find-and-replace, autocomplete-plus, command-palette, tree-view) and monorepo `packages/*` are precompiled at source. Compile-cache refuses `.coffee` / babel opt-in prefixes with migration errors; cpm warns on install. TypeScript path unchanged. See [docs/process/babel-coffee-isolation-plan.md](docs/process/babel-coffee-isolation-plan.md).
- **CI speed:** split Electron binary/header cache from npm/`node_modules` cache; bootstrap skips `npm ci` and native force-rebuild when deps + natives fingerprints match (warm cache). Override with `CHEVRON_FORCE_NATIVE_REBUILD=1`.
- **npm hygiene (not silence):** keep default npm loglevel so deprecations stay visible; upgrade cpm `@electron/rebuild` / pacote / arborist; bump root `semver` / `resolve` / `postcss`.
- **prebuildify path:** drop first-party `prebuild-install` dependency; cpm prefers **`node-gyp-build`** (prebuildify model); owned `tree-sitter` / `@atom/watcher` install scripts use `node-gyp-build`; legacy `prebuild-install` only if a third-party package still ships it.
- **Dockerfile** replaced: Ubuntu 24.04 + Node 24 + Python 3.12 (no Python 2 / Atom-era bootstrap). See comments in `Dockerfile` for usage.
- Help menus: removed obsolete “Terms of Use” (atom.io product ToS); “View License” remains for in-app license text.
- Removed stale root `MIGRATION-CHECKLIST.md` (AtomNova); see [docs/decisions/REBRANDING.md](docs/decisions/REBRANDING.md).
- CI: fast `unit-and-cpm` job (`cpm` tests + `script/ci/package-require-audit.test.js`). Full Jasmine still optional / local (see CI workflow comments).
- CI Linux arm64: bootstrap/build are hard gates; only the Xvfb smoke step is soft-gated (no longer whole-job `continue-on-error`).
- Docs: [package-ownership-inventory.md](docs/reference/package-ownership-inventory.md), [sca-runtime-inventory.md](docs/reference/sca-runtime-inventory.md); package-node-policy classification edge cases.

## [0.6.0] — 2026-08-01

Electron best-practices hardening track complete for its terminal goals. Electron remains **43.1.0**. Phase S (editor sandbox, utilityProcess workers, wholesale `sendSync`→`invoke`) stays follow-on.

### Security

- **Electron best practices P0–P3 (shipped scope):** path-confined `atom://`/`chevron://`; package-worker-only `atom-bw-id-call-sync` + scoped `atom-wc-send`; tighter CSP; **default-on** community privileged-require restrict (`core.restrictCommunityPackageRequires`); experimental web features **off** by default; strict FS IPC roots (`core.fsIpcStrict`); guest `file:` root confinement; `nodeIntegrationInWorker: false`; `certificate-error` denied; production Electron fuses on package (ASAR integrity macOS-only); threat model doc. See [docs/process/electron-best-practices-plan.md](docs/process/electron-best-practices-plan.md) (plan **closed**).
- **Follow-on (not this release):** full `sendSync`→`invoke` ([inventory §11](docs/reference/remote-ipc-inventory.md)), github `utilityProcess` workers, editor `sandbox: true` (Phase S — blocked on natives).

### Changed

- Session handoff (`GROK.md`) and README status updated for **0.6.0** / Phase S prep as next track.
- Electron best-practices plan marked complete; residual items sequenced under Phase S.

## [0.5.0] — 2026-07-26

Language modernization, owned-package ownership, and Security Phase N close-out for the pre–Electron best-practices hardening track. Electron remains **43.1.0**.

### Fixed

- **App icons:** regenerate channel PNGs/ICOs with true transparent corners (no white JPEG fringe); ship multi-size icons for Linux taskbar; improve `BrowserWindow` icon loading + `app.setDesktopName` for shell association
- **settings-view + cpm:** `cpm view --json` returns apm-shaped metadata with top-level `version`; supports `--compatible`; owned settings-view null-safe on failed/missing pack (no `pack.version` throw)
- **Electron 43 `isWebViewFocused` / `focusOnWebView`:** removed BrowserWindow APIs replaced with `webContents.isFocused()` / `webContents.focus()`; IPC window proxy falls back for DevTools methods
- **Build / bootstrap noise:** `@atom/fuzzy-native` GCC 15+ `<cstdint>` + `Object::Set().Check()`; skip tree-sitter-typescript placeholder `binding.gyp`; fix nested `isbinaryfile` package `main`; skip custom V8 startup snapshot on Electron ≥43 (stock snapshots; `CHEVRON_FORCE_MKSNAPSHOT=1` to retry); force-rebuild natives with modern node-gyp only

### Security

- **Phase N5.1:** package secondary BrowserWindows (github workers) — fixed hardened prefs, `chevron-package-worker` partition, file:-only navigation, deny window.open/permissions; editor remains `sandbox: false` (hackable)
- **Fold N2 bootstrap patches into owned forks:** pin `settings-view`, `tree-view`, `fuzzy-finder`, `github` to commits that include Pulsar registry, avatar-cache IPC, fs-via-main, path probes, residual-remote cleanup; bootstrap patch scripts remain idempotent guards
- **Nine owned packages audit:** `tabs` cross-window DnD without `electron.remote`; `autocomplete-plus` / `notifications` `openExternal` via applicationDelegate; `find-and-replace` symlink icon probe via main IPC; all nine set `repository` to builtbygio + `engines.chevron`
- **Owned-package CI (Option B):** package forks drop dead Atom installer CI; metadata-only checks on `tabs`/`notifications`; integration gate is Chevron monorepo bootstrap/build/smoke
- **Nine package libs → TypeScript:** mechanical conversion of `lib/` (CoffeeScript via decaffeinate + JS rename) for autocomplete-plus, command-palette, find-and-replace, markdown-preview, notifications, snippets, spell-check, status-bar, tabs; specs unchanged; package TS transpile upgraded from `typescript-simple` to TypeScript 5.7 `transpileModule`
- **TypeScript 6:** package/runtime transpile uses `typescript@6.0.3` (`transpileModule`)
- **Owned forks + CSON→JSON:** convert settings-view/tree-view off CoffeeScript; Tier-1 package keymaps/menus/snippets to JSON; monorepo keymaps/menus/grammars to JSON (user `config.cson`/`keymap.cson` still dual-supported)
- **Zero first-party CoffeeScript:** convert Chevron `src/*.coffee` → TypeScript; monorepo specs/fixtures and in-repo packages (autoflow, deprecation-cop) off CoffeeScript; nine package specs/fixtures cleared; keep optional coffee compile-cache for community packages
- **Phase N2.2–N2.4:** fuzzy-finder path probes, tree-view bulk fs via main IPC, github residual remote cleanup
- **Phase N3.1:** preload natives inventory; package Node policy; editor session permission deny-list; optional require audit
- **Phase N3.2:** opt-in `CHEVRON_RESTRICT_PACKAGE_REQUIRES=1` blocks privileged `require`s from community packages only (core/bundled exempt)
- **Phase N4.1:** guest `<webview>` WebContents — deny window.open, restrict navigation schemes, deny permissions, default `chevron-guest` partition
- **Bundled package ownership (Option B):** pin Tier-1 packages to `builtbygio` forks: `settings-view`, `tree-view`, `fuzzy-finder`, `github`, `autocomplete-plus`, `command-palette`, `find-and-replace`, `markdown-preview`, `notifications`, `snippets`, `spell-check`, `status-bar`, `tabs`
- **bootstrap:** GCC 14+ oniguruma build fix (`patch-oniguruma-gyp.js`)

### Added

- **Electron best-practices plan:** [`docs/process/electron-best-practices-plan.md`](docs/process/electron-best-practices-plan.md) — P0 protocol/IPC allowlists through Phase S (next track after 0.5.0)

## [0.4.0] — 2026-07-22

Package manager cutover and Security Phase N resume. Electron remains **43.1.0**.

### Added

- **cpm package manager (Phases 0–4 complete)** — cutover guide: [docs/orientation/cpm-cutover.md](docs/orientation/cpm-cutover.md)
  - **Phase 4:** product no longer bundles classic apm (Node 12); packaging/CI use **cpm** only; `apm` remains a **shim → cpm**
  - **Phase 3:** prefer native **prebuilds** before source rebuild (`chevron.prebuilds`, `prebuild-install`, then `@electron/rebuild`); `--force-source`; [docs/orientation/cpm-prebuilds.md](docs/orientation/cpm-prebuilds.md)
  - **Phase 2:** registry client (`search`, `view`, install-by-name via Pulsar API; `CPM_REGISTRY_URL`)
  - **Phase 1:** `@chevron/cpm` under `cpm/` — Electron-as-Node CLI (`list`, `doctor`, `install`, `uninstall`, `link`, `rebuild --no-color`)
    - Launchers `cpm` / `apm` shims; product packaging copies `app/cpm`; `getApmPath()` prefers cpm
    - Shell installer installs `cpm` + `apm` shim; Windows `resources/win/cpm.cmd` + Squirrel PATH
    - `engines.atom` / `engines.chevron` checks on install; compile-cache policy (b) runtime-only
    - Install smoke + rebuild contract tests
- **Security Phase N2.1:** settings-view avatar cache writes/lists/deletes only via main-process IPC under `userData/Cache/settings-view` (basename allowlist + size cap)

### Changed

- **Phase 0 bootstrap:** root app `node_modules` via **host npm** (not apm/Node 12)
  - `package-lock.json` → lockfileVersion 3; root `.npmrc` with `legacy-peer-deps=true`
  - `script/bootstrap-modern` uses `install-app-dependencies.js`; `--with-apm` is debug-only (not CI/product)
  - Bundled `packageDependencies` stay root `dependencies` (design §13.5 Option A)
- **Secondary tooling** no longer invokes classic apm for monorepo installs (`script/test`, `update-dependency`, `run-apm-install` → host npm; `getApmBinPath` → monorepo cpm shim)
- **First-run / onboarding** (`packages/welcome`): Welcome/Guide copy documents **cpm** (and `apm` shim); removed Atom sunset/telemetry consent; Teletype card removed
- **User migration (cutover):** prefer `cpm …`; existing `apm …` scripts keep working via shim; Settings installer uses cpm; registry defaults to Pulsar — see [docs/orientation/cpm-cutover.md](docs/orientation/cpm-cutover.md)
- **Settings package search / featured / install UI** use Pulsar registry APIs (not dead atom.io); registry patch re-applied after Coffee transpile in the package build
- Session handoff (`GROK.md`) rewritten for post-cpm baseline; **next epic = Security Phase N**

## [0.3.0] — 2026-07-18

Polish release: brand mark, icons, and first-run product language.

### Added

- New **Chevron app icon** (double-chevron mark, indigo→cyan) for stable/beta/nightly/dev
  - `resources/app-icons/<channel>/chevron.icns`, `.ico`, and `png/*`
  - Legacy `atom.icns` / `atom.ico` kept as copies for residual paths
- In-app **Chevron wordmark** (About + Welcome) replacing the Atom orbital logo
- README hero with the new mark; status table for 0.3.0 capabilities

### Changed

- Welcome guide product-facing copy → Chevron
- Packaging prefers the `chevron` icon basename (macOS/Windows/Linux)

## [0.2.0] — 2026-07-18

First multi-platform packaging baseline and Chevron product identity.

### Added

- **Windows CI**: bootstrap, build, zip package, launch smoke test (`windows-2022` + MSVC)
- **macOS dual-arch CI**: Intel (`macos-15-intel` / x64) and Apple Silicon (`macos-15` / arm64)
- **Linux arm64 CI**: bootstrap, build, packages, smoke (alongside x64)
- **Linux packages**: required `.deb`, `.rpm`, and `.tar.gz` artifacts on x64 and arm64
- **Chevron branding** (dual-support forever for Atom packages):
  - Bundle ID `dev.builtbygio.chevron` (+ helper)
  - Config home: `CHEVRON_HOME` → `ATOM_HOME` → `~/.chevron` if present → `~/.atom`
  - URI schemes: `atom://` (package API) + `chevron://` alias
  - Shell commands: `chevron`, `atom`, and `apm` (compatibility)
- **Tooling rename (P5)**: internal `atomnova_*` helpers → `chevron_*` (with short-lived aliases)

### Fixed

- Native rebuilds for Electron 43 on Windows (MSVC, `ArrayBuffer::Data()` ABI, spellchecker, tree-sitter languages)
- Squirrel apm shim naming for `chevron.exe` (no longer string-replaces `atom`→`apm` on the wrong stem)
- Dev-mode / module-cache recognition of package name `chevron`
- Soft-fail custom mksnapshot when Electron 43 context snapshot generator exits non-zero
- Skip empty macOS symbols zip when `dump_syms` is unavailable (e.g. arm64)

### Changed

- Product name and packaging IDs default to **Chevron** / `chevron` (stable channel)
- Runtime crash reporter and about/welcome copy point at `builtbygio/chevron`
- Electron remains **43.1.0**

### Compatibility

Unchanged public Atom ecosystem surface:

- `global.atom` / `require('atom')` / `engines.atom`
- Primary package URI scheme `atom://`
- Default config dir still `~/.atom` when no Chevron-specific home is set
- `apm` command name

## [0.1.0] — earlier

Initial Chevron tree: Electron modernization, modern host bootstrap (`bootstrap-modern`), Linux x64 packaging path, and early rebrand of `package.json` to `chevron` / `Chevron`.

---

[Unreleased]: https://github.com/builtbygio/chevron/compare/v1.2.0...HEAD
[1.2.0]: https://github.com/builtbygio/chevron/releases/tag/v1.2.0
[1.1.0]: https://github.com/builtbygio/chevron/releases/tag/v1.1.0
[1.0.1]: https://github.com/builtbygio/chevron/releases/tag/v1.0.1
[1.0.0]: https://github.com/builtbygio/chevron/releases/tag/v1.0.0
[0.6.0]: https://github.com/builtbygio/chevron/releases/tag/v0.6.0
[0.5.0]: https://github.com/builtbygio/chevron/releases/tag/v0.5.0
[0.4.0]: https://github.com/builtbygio/chevron/releases/tag/v0.4.0
[0.3.0]: https://github.com/builtbygio/chevron/releases/tag/v0.3.0
[0.2.0]: https://github.com/builtbygio/chevron/releases/tag/v0.2.0
