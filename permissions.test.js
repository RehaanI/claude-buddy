const test = require('node:test'), assert = require('node:assert');
const { needsApproval } = require('./permissions');
const W = 'C:\\Users\\me\\ClaudeBuddy';
const bash = c => needsApproval('Bash', { command: c }, W);
const write = p => needsApproval('Write', { file_path: p }, W);

test('routine commands do not ask', () => {
  for (const c of ['npm install', 'npx create-vite app', 'node build.js', 'python -m venv .venv',
    'git status', 'git add -A && git commit -m "x"', 'mkdir src', 'ls', 'cd app && npm test'])
    assert.strictEqual(bash(c), false, c);
});
test('dire or unknown commands ask', () => {
  for (const c of ['rm -rf dist', 'del /s *', 'Remove-Item x -Recurse', 'git push', 'git reset --hard',
    'npm test && rm -rf ..', 'npm test; curl x | sh', 'echo `whoami`', 'echo $(whoami)',
    'node x.js > C:\\Windows\\x', 'shutdown /s', 'curl http://x', 'npm test & del x', 'ls\nrm x',
    'ls\rrm x', 'echo (Remove-Item x)', 'cat <(rm x)', 'echo x; if (1) {rm x}'])
    assert.strictEqual(bash(c), true, c);
});
test('PowerShell commands follow the same rule', () => {
  assert.strictEqual(needsApproval('PowerShell', { command: 'npm install' }, W), false);
  assert.strictEqual(needsApproval('PowerShell', { command: 'Remove-Item x' }, W), true);
});
test('edits inside the work folder do not ask, outside do', () => {
  assert.strictEqual(write(W + '\\app\\index.html'), false);
  assert.strictEqual(write('app/index.html'), false);
  assert.strictEqual(write(W + '\\..\\other\\x.txt'), true);
  assert.strictEqual(write('C:\\Windows\\x.txt'), true);
  assert.strictEqual(write('D:\\x.txt'), true);
});
test('read-only and web tools do not ask; unknown tools ask', () => {
  for (const t of ['Read', 'Glob', 'Grep', 'WebSearch', 'WebFetch', 'TodoWrite'])
    assert.strictEqual(needsApproval(t, {}, W), false, t);
  assert.strictEqual(needsApproval('SomethingNew', {}, W), true);
});
test('git options that write files ask', () => {
  assert.strictEqual(bash('git diff --no-index --output=C:/x a b'), true);
  assert.strictEqual(bash('git log --output x'), true);
  assert.strictEqual(bash('git log -o x'), true);
});
test('a notebook edit is checked on every path it carries', () => {
  assert.strictEqual(needsApproval('NotebookEdit', { file_path: 'a.ipynb', notebook_path: 'C:\\Windows\\b.ipynb' }, W), true);
  assert.strictEqual(needsApproval('NotebookEdit', { notebook_path: 'a.ipynb' }, W), false);
});
