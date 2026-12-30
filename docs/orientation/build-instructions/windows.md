# Building and installing Chevron on Windows

**Status:** Built and tested in CI on x64. Releases are Linux x64 only.  
**Host toolchain:** Node **24** + **pnpm 11** + Python **3.12** (+ `setuptools`) via `script/bootstrap-modern`  
**Runtime:** Electron 45.2.2  
**Shell:** Git Bash (or WSL for the bash scripts; CI uses Git Bash)

---

## Prerequisites

| Tool | Notes |
|------|--------|
| **Git for Windows** | Provides Git Bash used by `bootstrap-modern` / `with-modern-env` |
| **Node 24** | Host toolchain. cpm runs on the product Electron, not a bundled Node 12 |
| **pnpm 11** | App deps via `corepack enable` (`packageManager` is `pnpm@11.22.0`) |
| **Python 3.12** | + `pip install setuptools` (distutils for node-gyp) |
| **Visual Studio 2022 or 2026** | “Desktop development with C++” / Build Tools (node-gyp natives), plus the **Spectre-mitigated libs** component for the same toolset (node-pty) |

Optional: `nvm-windows` or fnm for Node 24.

---

## Quick start (from source)

In **Git Bash**:

```bash
git clone https://github.com/builtbygio/chevron.git
cd chevron

# Ensure Node 24 + Python 3.12 are on PATH
python -m pip install --user setuptools

./script/bootstrap-modern
./script/with-modern-env ./script/build --no-bootstrap --compress-artifacts

# Smoke (opens a real window briefly)
node script/ci/smoke-test.js
```

**Do not** run stock `./script/bootstrap` on modern hosts — it exits with a redirect to `bootstrap-modern`.

### PowerShell / cmd note

`bootstrap-modern` and `with-modern-env` are bash scripts. From PowerShell:

```powershell
bash ./script/bootstrap-modern --ci
bash ./script/with-modern-env ./script/build --no-bootstrap
```

---

## Artifacts

After a successful Windows build under `out/`:

| Artifact | Description |
|----------|-------------|
| `Chevron/` or `Chevron x64/` | Unpacked Electron app (`chevron.exe`) |
| `chevron-x64-windows.zip` | Compressed app directory (`--compress-artifacts`) |

The NSIS installer (`--create-windows-installer`) is optional. CI builds and tests it, and does not publish it.

### Commands

The app folder has a `bin` folder with `chevron` and `cpm`, for Command Prompt, PowerShell and Git Bash. The installer adds it to PATH and the uninstaller removes it (`resources/win/installer.nsh`, `resources/win/path.ps1`). With the zip, add it to PATH yourself.

### Run unpacked

```bat
out\Chevron x64\chevron.exe
```

(Exact folder name depends on arch; stable product folder is based on `productName`.)

---

## CI

`build-and-smoke-windows` in `.github/workflows/ci.yml` runs on `windows-2025` (Visual Studio 2026): bootstrap, build, the installer, the `script/ci` tests, the smoke test and Playwright. The weekly no-cache build covers Windows too, without the installer. Nothing is published from these jobs; releases are Linux x64 only.

`script/ci/windows-installer.test.js` installs Chevron, has it update itself, installs it again over itself, and uninstalls it, checking PATH each time. `script/ci/windows-update.test.js` installs the published v1.6.0 and has it update itself to the new build. Both skip unless `CHEVRON_TEST_INSTALLER=1` is set, because they do this for real, and they stop if Chevron is already installed.

---

## Architecture layers (do not confuse)

| Layer | Role |
|-------|------|
| Host Node 24 | Bootstrap / build scripts / modern node-gyp |
| cpm | Package install (the product Electron is the Node) |
| Electron 45.2.2 | Running app |

---

## Packaging flags

```bash
./script/with-modern-env ./script/build --no-bootstrap \
  --compress-artifacts \
  --create-windows-installer   # optional NSIS setup .exe
```

| Flag | Output |
|------|--------|
| (default) | Unpacked app under `out/Chevron*` |
| `--compress-artifacts` | `.zip` in `out/` |
| `--create-windows-installer` | NSIS installer, `latest.yml` and blockmap ([auto-update.md](../../reference/auto-update.md)) |

---

## Troubleshooting

| Symptom | Likely fix |
|---------|------------|
| `invalid mode: 'rU'` | Use `bootstrap-modern`, not stock bootstrap |
| `spawnSync npm.cmd EINVAL` | Use current tree (npm/apm spawns use `shell:true` on Windows) |
| `MSBuild` / `node-gyp` failures | Install the VS 2022 or 2026 C++ workload, with the Spectre-mitigated libs |
| Python not found in bash | `actions/setup-python` or add Python to PATH; `export CHEVRON_PYTHON=/c/Python312/python.exe` |
| Smoke cannot find `.exe` | Ensure build finished; look under `out/Chevron*` for `chevron.exe` |
| Native `MODULE_VERSION` mismatch | Re-run `bootstrap-modern` so natives rebuild for the product Electron |

---

*Windows builds are x64.*
