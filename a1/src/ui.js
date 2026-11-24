// Tiny DOM helpers (no framework). All DOM UI lives here; head-locked 3D UI lives in gaze.js / comfort.js.
export function h(tag, props = {}, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v === false || v == null) continue;
    if (k === 'class') e.className = v;
    else if (k.startsWith('on')) e.addEventListener(k.slice(2).toLowerCase(), v);
    else e.setAttribute(k, v === true ? '' : v);
  }
  for (const c of kids.flat()) if (c !== false && c != null) e.append(c);
  return e;
}

export function button(label, onClick, cls = '') {
  return h('button', { type: 'button', class: 'btn ' + cls, onClick }, label);
}

// A floating panel with a close button. The caller puts a matching "show" button on screen (see capabilities.js).
export function closablePanel(title, onClose, ...kids) {
  return h('div', { class: 'ui panel' },
    h('div', { class: 'head' },
      h('strong', {}, title),
      h('button', { type: 'button', class: 'btn close', 'aria-label': 'Close ' + title, onClick: onClose }, '\u2715')),
    h('div', { class: 'body' }, ...kids));
}

// A start card. The click handler is the one user gesture we get, so everything that needs a gesture
// (iOS DeviceOrientation permission, AudioContext resume, fullscreen) must be called from onStart synchronously.
export function startOverlay({ title, lines, onStart }) {
  const overlay = h('div', { id: 'start' },
    h('div', { class: 'card' },
      h('h1', {}, title),
      ...lines.map((l) => h('p', {}, l)),
      button('Start', () => { onStart(); overlay.remove(); document.body.classList.add('started'); }, 'primary')));   // 'started' shows ENTER VR (style.css)
  document.body.append(overlay);
  return overlay;
}
