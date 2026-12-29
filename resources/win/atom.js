var path = require('path');
var spawn = require('child_process').spawn;

var atomCommandPath = path.resolve(__dirname, '..', '..', process.argv[2]);
var args = process.argv.slice(3);
args.unshift('--executed-from', process.cwd());
// atom.cmd sets this to run this script. Chevron itself must not inherit it.
var env = Object.assign({}, process.env);
delete env.ELECTRON_RUN_AS_NODE;
var options = { detached: true, stdio: 'ignore', env: env };
spawn(atomCommandPath, args, options);
process.exit(0);
