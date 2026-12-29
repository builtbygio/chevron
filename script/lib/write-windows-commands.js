'use strict';

/**
 * The `chevron` and `cpm` commands of a Windows build, in a `bin` folder beside
 * the executable. The installer puts that folder on PATH
 * (resources/win/installer.nsh); someone using the zip can add it themselves.
 *
 * Its own folder, because PATH exposes everything in one: resources/cli also
 * holds atom.cmd, and `atom` is not a command Chevron installs.
 *
 * Each command comes twice: .cmd for cmd and PowerShell, and a shell script
 * with no extension for Git Bash and WSL.
 */

const fs = require('fs');
const path = require('path');

function windowsCommands(executableName) {
  const chevron = executableName.replace(/\.exe$/i, '');
  // chevron-beta.exe comes with cpm-beta, so two channels can share a PATH.
  const cpm = chevron.replace(/^chevron/, 'cpm');
  const files = {};
  for (const [name, target] of [[chevron, 'atom'], [cpm, 'cpm']]) {
    files[`${name}.cmd`] =
      `@echo off\r\n"%~dp0..\\resources\\cli\\${target}.cmd" %*\r\n`;
    files[name] =
      `#!/bin/sh\nexec "$(dirname "$0")/../resources/cli/${target}.sh" "$@"\n`;
  }
  return files;
}

module.exports = function writeWindowsCommands(packagedAppPath, executableName) {
  const bin = path.join(packagedAppPath, 'bin');
  fs.mkdirSync(bin, { recursive: true });
  const files = windowsCommands(executableName);
  for (const name of Object.keys(files)) {
    fs.writeFileSync(path.join(bin, name), files[name]);
  }
  return bin;
};
module.exports.windowsCommands = windowsCommands;
