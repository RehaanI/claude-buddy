// Runs one prompt through the Claude Agent SDK and reports simple events.
const { needsApproval } = require('./permissions');

// Falls back to the raw input so an approval card never shows a bare tool name.
const describe = (name, input) => {
  const detail = input.file_path ?? input.notebook_path ?? input.command ?? input.query ?? input.url ?? input.pattern
    ?? (Object.keys(input).length ? JSON.stringify(input).slice(0, 300) : '');
  return `${name.replace(/^mcp__claude-in-chrome__/, 'Chrome ')} ${detail}`.trim();
};

// Maps one SDK message to zero or more { type: 'text' | 'tool' | 'done' } events.
function toEvents(m) {
  if (m.type === 'stream_event') {
    const d = m.event?.delta;
    return m.event?.type === 'content_block_delta' && d?.type === 'text_delta' ? [{ type: 'text', text: d.text }] : [];
  }
  if (m.type === 'assistant') {
    return (m.message?.content ?? []).filter(b => b.type === 'tool_use')
      .map(b => ({ type: 'tool', line: describe(b.name, b.input ?? {}) }));
  }
  if (m.type === 'result') {
    return [{ type: 'done', sessionId: m.session_id, isError: !!m.is_error,
      result: m.result ?? (m.errors ?? []).join('\n') ?? '' }];
  }
  return [];
}

// The permission callback. `grants` lives as long as one chat: Chrome asks once, then runs freely.
function makeGate({ cwd, grants, onAsk }) {
  const allow = { behavior: 'allow' }, deny = { behavior: 'deny', message: 'The user declined this.' };
  return async (name, input) => {
    if (name.startsWith('mcp__claude-in-chrome__')) {
      if (!grants.has('chrome') && await onAsk('Use your Chrome browser for this chat')) grants.add('chrome');
      return grants.has('chrome') ? allow : deny;
    }
    if (!needsApproval(name, input, cwd)) return allow;
    return (await onAsk(describe(name, input))) ? allow : deny;
  };
}

function ask({ prompt, sessionId, cwd, grants, onEvent, onAsk }) {
  const abortController = new AbortController();
  (async () => {
    let finished = false;
    const fail = message => { if (!finished) { finished = true; onEvent({ type: 'done', sessionId: null, isError: true, result: message }); } };
    try {
      const { query } = await import('@anthropic-ai/claude-agent-sdk');
      const messages = query({
        prompt,
        options: {
          cwd, resume: sessionId ?? undefined, includePartialMessages: true,
          permissionMode: 'default', abortController,
          extraArgs: { chrome: null }, // Claude in Chrome: lets it work in the user's browser
          canUseTool: makeGate({ cwd, grants, onAsk }),
        },
      });
      for await (const m of messages) {
        for (const ev of toEvents(m)) {
          if (ev.type === 'done') finished = true;
          onEvent(ev);
        }
      }
      fail('Claude stopped without an answer.');
    } catch (e) {
      fail(String(e?.message ?? e));
    }
  })();
  return { stop: () => abortController.abort() };
}

module.exports = { ask, toEvents, makeGate };
