// Browsers can draw keyboard focus boxes after a click or tap: Edge and Chrome on the store
// selector, Safari on the hour slider too. Track the input in use, so only keyboard use gets them.
const root = document.documentElement;
const modifiers = ['Shift', 'Control', 'Alt', 'Meta'];
document.addEventListener('pointerdown', () => {
  root.setAttribute('data-pointer', '');
}, true);
document.addEventListener('keydown', event => {
  if (!modifiers.includes(event.key)) root.removeAttribute('data-pointer');
}, true);
