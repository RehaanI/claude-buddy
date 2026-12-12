const svg = document.querySelector('svg');
// A press that moves is a drag (the critter can live anywhere); one that doesn't is a click.
let drag = null;
svg.addEventListener('pointerdown', e => {
  if (e.button !== 0) return;
  drag = { x: e.screenX, y: e.screenY, moved: false };
  svg.setPointerCapture(e.pointerId);
});
svg.addEventListener('pointermove', e => {
  if (!drag) return;
  const dx = e.screenX - drag.x, dy = e.screenY - drag.y;
  if (!drag.moved && Math.hypot(dx, dy) < 5) return;
  if (!drag.moved) { drag.moved = true; buddy.dragStart(); }
  buddy.drag({ dx, dy });
});
svg.addEventListener('pointerup', () => {
  if (!drag) return;
  if (drag.moved) buddy.dragEnd(); else buddy.toggle();
  drag = null;
});
svg.addEventListener('contextmenu', () => buddy.quit());

let audio;
function note(freq, at, duration) {
  audio ??= new AudioContext();
  const start = audio.currentTime + at;
  const osc = audio.createOscillator(), gain = audio.createGain();
  osc.frequency.value = freq;
  gain.gain.setValueAtTime(0.1, start);
  gain.gain.exponentialRampToValueAtTime(0.001, start + duration);
  osc.connect(gain).connect(audio.destination);
  osc.start(start);
  osc.stop(start + duration);
}

// Peeks over the taskbar (ears and eyes) when idle with the panel closed; walks out otherwise.
let panelOpen = false, docked = true, walkTimer;
function updatePose() {
  const out = !docked || panelOpen || document.body.dataset.state !== 'idle'; // only peeks when docked at the bottom
  if (out === document.body.hasAttribute('data-out')) return;
  document.body.toggleAttribute('data-out', out);
  document.body.classList.add('walking');
  clearTimeout(walkTimer);
  walkTimer = setTimeout(() => document.body.classList.remove('walking'), 600);
}
buddy.onPanel(open => { panelOpen = open; updatePose(); });
buddy.onDocked(value => { docked = value; updatePose(); });

buddy.onState(state => {
  document.body.dataset.state = state;
  updatePose();
  if (state === 'done') { note(880, 0, 0.15); note(1320, 0.15, 0.3); }
  if (state === 'asking') note(660, 0, 0.25);
});
