const test = require('node:test'), assert = require('node:assert');
const { toEvents } = require('./agent');

test('text delta', () => assert.deepStrictEqual(
  toEvents({ type: 'stream_event', event: { type: 'content_block_delta', delta: { type: 'text_delta', text: 'Hi' } } }),
  [{ type: 'text', text: 'Hi' }]));
test('tool line: name plus file_path, command, query or url', () => assert.deepStrictEqual(
  toEvents({ type: 'assistant', message: { content: [
    { type: 'tool_use', name: 'Bash', input: { command: 'npm install' } },
    { type: 'tool_use', name: 'Write', input: { file_path: 'index.html', content: 'x' } }] } }),
  [{ type: 'tool', line: 'Bash npm install' }, { type: 'tool', line: 'Write index.html' }]));
test('result', () => assert.deepStrictEqual(
  toEvents({ type: 'result', is_error: false, result: 'Done', session_id: 'abc' }),
  [{ type: 'done', sessionId: 'abc', isError: false, result: 'Done' }]));
test('unknown message', () => assert.deepStrictEqual(toEvents({ type: 'system' }), []));
test('tool line falls back to notebook_path, then to the raw input, so nothing is approved blind', () => assert.deepStrictEqual(
  toEvents({ type: 'assistant', message: { content: [
    { type: 'tool_use', name: 'NotebookEdit', input: { notebook_path: 'a.ipynb' } },
    { type: 'tool_use', name: 'mcp__x__send', input: { to: 'bob' } },
    { type: 'tool_use', name: 'TodoWrite', input: {} }] } }),
  [{ type: 'tool', line: 'NotebookEdit a.ipynb' }, { type: 'tool', line: 'mcp__x__send {"to":"bob"}' }, { type: 'tool', line: 'TodoWrite' }]));

const { makeGate } = require('./agent');
test('Chrome asks once per chat, then runs freely; a denial grants nothing', async () => {
  const asked = []; let reply = false;
  const grants = new Set();
  const gate = makeGate({ cwd: 'C:/w', grants, onAsk: async line => { asked.push(line); return reply; } });
  assert.strictEqual((await gate('mcp__claude-in-chrome__navigate', { url: 'https://x' })).behavior, 'deny');
  reply = true;
  assert.strictEqual((await gate('mcp__claude-in-chrome__computer', { action: 'click' })).behavior, 'allow');
  assert.strictEqual((await gate('mcp__claude-in-chrome__navigate', { url: 'https://y' })).behavior, 'allow');
  assert.strictEqual(asked.length, 2);
  assert.match(asked[0], /Chrome/);
});
test('the gate still allows routine calls and asks for dire ones', async () => {
  const asked = [];
  const gate = makeGate({ cwd: 'C:/w', grants: new Set(), onAsk: async line => { asked.push(line); return false; } });
  assert.strictEqual((await gate('Bash', { command: 'npm install' })).behavior, 'allow');
  assert.strictEqual((await gate('Bash', { command: 'rm -rf x' })).behavior, 'deny');
  assert.deepStrictEqual(asked, ['Bash rm -rf x']);
});
