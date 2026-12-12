const $ = id => document.getElementById(id);
const list = $('list'), input = $('input'), action = $('action'), folder = $('folder');

let busy = false;
let answer = null; // the answer block currently being streamed into
let raw = '';

// Answers can carry text from the web: show any raw HTML in them as text, never as markup.
const escapeHtml = s => s.replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
marked.use({ renderer: { html: token => escapeHtml(token.text) } });

function add(className, text) {
  $('empty')?.remove();
  const el = document.createElement('div');
  el.className = className;
  if (text != null) el.textContent = text;
  list.append(el);
  list.scrollTop = list.scrollHeight;
  return el;
}

function submit() {
  const prompt = input.value.trim();
  if (busy || !prompt) return;
  add('user', prompt);
  input.value = '';
  input.style.height = '';
  answer = null;
  buddy.send(prompt);
}

const showFolder = dir => { folder.textContent = dir.split(/[\\/]/).pop() || dir; folder.title = `Working in ${dir}. Click to change.`; };
const clear = () => { list.replaceChildren(); answer = null; };

buddy.onText(chunk => {
  if (!answer) { answer = add('claude'); raw = ''; }
  raw += chunk;
  answer.innerHTML = marked.parse(raw); // CSP on this page blocks any script or remote load in it
  list.scrollTop = list.scrollHeight;
});
buddy.onTool(line => { add('tool', line); answer = null; });
buddy.onError(message => { add('error', message); answer = null; });
buddy.onAsk(({ id, line }) => {
  const card = add('ask', 'Claude needs your OK for this:');
  const code = document.createElement('code');
  code.textContent = line;
  card.append(code);
  for (const [label, allow] of [['Allow', true], ['Deny', false]]) {
    const b = document.createElement('button');
    b.textContent = label;
    b.onclick = () => { card.querySelectorAll('button').forEach(x => x.disabled = true); b.textContent += allow ? 'ed' : ' — denied'; buddy.answer({ id, allow }); };
    card.append(b);
  }
  list.scrollTop = list.scrollHeight;
  answer = null;
});
buddy.onState(state => {
  busy = state === 'cooking' || state === 'asking';
  action.textContent = busy ? '■' : '↑';
  action.setAttribute('aria-label', busy ? 'Stop' : 'Send');
  // a question nobody answered (stopped, new chat) can no longer be answered
  if (state !== 'asking') list.querySelectorAll('.ask button:enabled').forEach(b => b.disabled = true);
});

// Dictation: click to record, click again to stop; Whisper's text lands in the message box.
const mic = $('mic');
let recorder = null;

// Whisper wants 16 kHz mono 16-bit WAV; decoding into a 16 kHz context does the resampling.
async function toWav(blob) {
  const audio = await new OfflineAudioContext(1, 1, 16000).decodeAudioData(await blob.arrayBuffer());
  const pcm = audio.getChannelData(0);
  const view = new DataView(new ArrayBuffer(44 + pcm.length * 2));
  const text = (at, s) => [...s].forEach((c, i) => view.setUint8(at + i, c.charCodeAt(0)));
  text(0, 'RIFF'); view.setUint32(4, 36 + pcm.length * 2, true); text(8, 'WAVEfmt ');
  view.setUint32(16, 16, true); view.setUint16(20, 1, true); view.setUint16(22, 1, true);
  view.setUint32(24, 16000, true); view.setUint32(28, 32000, true); view.setUint16(32, 2, true); view.setUint16(34, 16, true);
  text(36, 'data'); view.setUint32(40, pcm.length * 2, true);
  pcm.forEach((s, i) => view.setInt16(44 + i * 2, Math.max(-1, Math.min(1, s)) * 0x7fff, true));
  return view.buffer;
}

async function dictated(wav) {
  mic.dataset.mode = 'busy';
  try {
    const words = await buddy.transcribe(wav);
    if (words) { input.value += (input.value ? ' ' : '') + words; input.dispatchEvent(new Event('input')); }
  } catch (e) {
    add('error', 'Dictation failed: ' + e.message);
  }
  mic.dataset.mode = '';
  input.focus();
}

mic.onclick = async () => {
  if (mic.dataset.mode === 'busy') return;
  if (recorder) return recorder.stop();
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    const chunks = [];
    recorder = new MediaRecorder(stream);
    recorder.ondataavailable = e => chunks.push(e.data);
    recorder.onstop = async () => {
      stream.getTracks().forEach(t => t.stop());
      recorder = null;
      const wav = await toWav(new Blob(chunks)).catch(() => null); // null: too short to decode
      if (wav) dictated(wav); else mic.dataset.mode = '';
    };
    recorder.start();
    mic.dataset.mode = 'rec';
  } catch (e) {
    add('error', 'Could not use the microphone: ' + e.message);
  }
};
action.onclick =() => busy ? buddy.stop() : submit();
input.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); submit(); } });
input.addEventListener('input', () => { input.style.height = ''; input.style.height = input.scrollHeight + 'px'; });
addEventListener('keydown', e => { if (e.key === 'Escape') buddy.hide(); });
addEventListener('focus', () => input.focus());
// Hand off: Claude leaves a note in the project so the desktop app (or anyone) can pick it up.
const HANDOFF = 'Write a HANDOFF.md in the project folder you have been working in during this chat (the work folder itself if there is no project subfolder). Cover: what was built, where things stand, how to run it, what is left, and any open questions. Then tell me in one or two lines the full folder path to open in the Claude desktop app and to say "read HANDOFF.md and continue".';
$('handoff').onclick = () => { if (busy) return; add('user', 'Hand off to the desktop app'); answer = null; buddy.send(HANDOFF); };
$('new').onclick = () => { buddy.newChat(); clear(); add('tool', 'New chat'); };
folder.onclick = async () => {
  const before = folder.title;
  showFolder(await buddy.pickFolder());
  if (folder.title !== before) { clear(); add('tool', 'New chat in ' + folder.textContent); }
};
buddy.folder().then(showFolder);
