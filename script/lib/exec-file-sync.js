'use strict';

/**
 * execFileSync that works for npm.cmd / apm.cmd on Windows.
 *
 * Node's execFile cannot spawn .cmd/.bat without shell:true (EINVAL).
 * Everything else runs without a shell: argv is passed safely, and an .exe
 * under a path with spaces (C:\Program Files\nodejs\node.exe) still starts.
 */

const childProcess = require('child_process');

module.exports = function execFileSync(command, args, options) {
  options = Object.assign({}, options);
  if (process.platform === 'win32' && /\.(cmd|bat)$/i.test(command)) {
    options.shell = true;
  }
  return childProcess.execFileSync(command, args || [], options);
};
