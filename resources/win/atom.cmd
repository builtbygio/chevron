@echo off
REM Without SETLOCAL these variables stay in the console that ran this, and
REM ELECTRON_RUN_AS_NODE there would stop Chevron from starting at all.
SETLOCAL

SET "CLI=%~dp0"
SET "EXE=%~dp0..\..\<%= atomExeName %>"
SET EXPECT_OUTPUT=
SET WAIT=
SET PSARGS=%*
SET ELECTRON_ENABLE_LOGGING=
SET ELECTRON_RUN_AS_NODE=
SET ATOM_ADD=
SET ATOM_NEW_WINDOW=

:parse
IF "%~1"=="" GOTO parsed
IF /I "%~1"=="-f"                         SET EXPECT_OUTPUT=YES
IF /I "%~1"=="--foreground"               SET EXPECT_OUTPUT=YES
IF /I "%~1"=="-h"                         SET EXPECT_OUTPUT=YES
IF /I "%~1"=="--help"                     SET EXPECT_OUTPUT=YES
IF /I "%~1"=="-t"                         SET EXPECT_OUTPUT=YES
IF /I "%~1"=="--test"                     SET EXPECT_OUTPUT=YES
IF /I "%~1"=="--benchmark"                SET EXPECT_OUTPUT=YES
IF /I "%~1"=="--benchmark-test"           SET EXPECT_OUTPUT=YES
IF /I "%~1"=="-v"                         SET EXPECT_OUTPUT=YES
IF /I "%~1"=="--version"                  SET EXPECT_OUTPUT=YES
IF /I "%~1"=="--enable-electron-logging"  SET ELECTRON_ENABLE_LOGGING=YES
IF /I "%~1"=="-a"                         SET ATOM_ADD=YES
IF /I "%~1"=="--add"                      SET ATOM_ADD=YES
IF /I "%~1"=="-n"                         SET ATOM_NEW_WINDOW=YES
IF /I "%~1"=="--new-window"               SET ATOM_NEW_WINDOW=YES
IF /I "%~1"=="-w"                         SET WAIT=YES
IF /I "%~1"=="--wait"                     SET WAIT=YES
SHIFT
GOTO parse

:parsed
IF "%ATOM_ADD%%ATOM_NEW_WINDOW%"=="YESYES" SET EXPECT_OUTPUT=YES
IF "%WAIT%"=="YES" GOTO wait
IF "%EXPECT_OUTPUT%"=="YES" GOTO foreground

REM Chevron ships no node.exe of its own: its executable is the Node.
SET ELECTRON_RUN_AS_NODE=1
"%EXE%" "%CLI%atom.js" "<%= atomExeName %>" %*
EXIT /B %ERRORLEVEL%

:foreground
"%EXE%" %*
EXIT /B %ERRORLEVEL%

:wait
REM Chevron kills this PowerShell, by its pid, when the window closes.
powershell -NoProfile -NoExit "Start-Process -FilePath \"%EXE%\" -ArgumentList \"--pid=$pid $env:PSARGS\" ; Wait-Event"
EXIT /B 0
