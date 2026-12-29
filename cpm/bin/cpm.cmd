@echo off
setlocal
set "CPM_ROOT=%~dp0.."
set "CLI_JS=%CPM_ROOT%\lib\cli.js"
set "PRODUCT="

if defined CHEVRON_EXECUTABLE if exist "%CHEVRON_EXECUTABLE%" set "PRODUCT=%CHEVRON_EXECUTABLE%"
if defined PRODUCT goto run
if defined ELECTRON_PATH if exist "%ELECTRON_PATH%" set "PRODUCT=%ELECTRON_PATH%"
if defined PRODUCT goto run

REM Packaged: resources\app\cpm\bin is four folders below the executable.
for %%e in (chevron chevron-beta chevron-nightly chevron-dev) do (
  if exist "%~dp0..\..\..\..\%%e.exe" set "PRODUCT=%~dp0..\..\..\..\%%e.exe"
)
if defined PRODUCT goto run

echo cpm: warning: product Electron binary not found; using host node >&2
node "%CLI_JS%" %*
exit /b %ERRORLEVEL%

REM Not inside an if (...) block: cmd fills in %ERRORLEVEL% there before the
REM command runs, so every failure came back as 0.
:run
set ELECTRON_RUN_AS_NODE=1
"%PRODUCT%" "%CLI_JS%" %*
exit /b %ERRORLEVEL%
