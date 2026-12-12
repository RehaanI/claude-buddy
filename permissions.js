// Decides whether a tool call runs freely or the critter has to ask first.
const path = require('path').win32;

const SAFE_TOOLS = new Set(['Read', 'Glob', 'Grep', 'WebSearch', 'WebFetch', 'TodoWrite']);
const EDIT_TOOLS = new Set(['Write', 'Edit', 'NotebookEdit']);
const SHELL_TOOLS = new Set(['Bash', 'PowerShell']);
// shortcut: these programs can still run arbitrary project scripts (npm run x, node x.js);
// an "ask me each time" mode is the upgrade if that ever matters.
const ROUTINE = new Set(['npm', 'npx', 'node', 'python', 'py', 'pip', 'mkdir', 'ls', 'dir', 'cd', 'echo', 'cat', 'type']);
const ROUTINE_GIT = new Set(['status', 'add', 'commit', 'diff', 'log', 'init']);

function commandNeedsApproval(command) {
  if (/[`|<>(){}]/.test(command)) return true; // pipes, redirects, substitution and blocks can hide anything
  return command.split(/&&|[;&\r\n]/).some(segment => {
    const [program, sub, ...args] = segment.trim().split(/\s+/);
    if (!program) return false;
    // --output / -o make git write a file anywhere
    if (program === 'git') return !ROUTINE_GIT.has(sub) || args.some(a => a === '-o' || a.startsWith('--output'));
    return !ROUTINE.has(program);
  });
}

function needsApproval(toolName, input, workDir) {
  if (SAFE_TOOLS.has(toolName)) return false;
  if (SHELL_TOOLS.has(toolName)) return commandNeedsApproval(String(input.command ?? ''));
  if (EDIT_TOOLS.has(toolName)) {
    const targets = [input.file_path, input.notebook_path].filter(Boolean);
    return targets.length === 0 || targets.some(target => {
      const rel = path.relative(workDir, path.resolve(workDir, String(target)));
      return rel.startsWith('..') || path.isAbsolute(rel);
    });
  }
  return true;
}

module.exports = { needsApproval };
