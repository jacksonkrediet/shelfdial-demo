import { products, stores } from './data.js';
import { clock, dayFact, evidence, hours, predict, startingHour } from './model.js';

const $ = (id) => document.getElementById(id);
// Only history traversal restores a visit. Reloading also retains history.state.
export function initialVisit(navigationType, saved) {
  if (navigationType === 'back_forward' && saved?.selection) return saved;
  const start = startingHour(new Date());
  return { start, selection: { product: 'loaf', store: 'juniper', hour: start } };
}

const navigation = performance.getEntriesByType('navigation')[0];
const { start, selection: state } = initialVisit(navigation?.type, history.state);

function saveVisit() {
  history.replaceState({ selection: state, start }, '');
}

const ratings = { High: 'Most likely.', Medium: 'Probably.', Low: "Don't count on it." };
const small = matchMedia('(max-width: 760px)');
const mouse = matchMedia('(hover: hover) and (pointer: fine)');
const image = document.querySelector('picture img');
const source = document.querySelector('picture source');

// Bread is a live 3D loaf on wide screens with a mouse. Everyone else keeps the still.
export const getsLiveLoaf = ({ product, narrow, mouse, saveData }) => product === 'loaf' && !narrow && mouse && !saveData;
const wantsLoaf = () => getsLiveLoaf({
  product: state.product, narrow: small.matches, mouse: mouse.matches, saveData: navigator.connection?.saveData,
});
let liveLoaf, loafAsked = false;

async function loadLoaf() {
  if (loafAsked || !wantsLoaf() || document.readyState !== 'complete') return;
  loafAsked = true;
  try {
    const { createLoaf } = await import('../loaf/live.js');
    liveLoaf = await createLoaf(document.querySelector('picture'), state.hour);
    liveLoaf.setHour(state.hour);
    if (wantsLoaf() && !image.dataset.name.startsWith('loaf-')) image.hidden = true; // another food's
    liveLoaf.show(wantsLoaf());
  } catch { /* the still stays */ }
}

const SLOW = 700; // ms: longer than any picture takes at 4 Mbit
let wanted, slow;

function showPicture() {
  const { product, hour } = state;
  const light = hour < 11 ? 'morning' : hour < 15 ? 'midday' : hour < 18 ? 'afternoon' : 'evening';
  const loaf = product === 'loaf';
  const name = loaf ? 'loaf-' + light : product === 'chicken' ? 'roast-chicken' : product;
  if (wanted === name) return;
  const changed = wanted && !(loaf && wanted.startsWith('loaf-'));
  wanted = name;
  const settle = missing => {
    clearTimeout(slow);
    slow = undefined;
    image.dataset.name = name;
    image.hidden = missing;
    liveLoaf?.show(wantsLoaf());
  };
  // Until then, the old picture stays put.
  if (changed) slow ??= setTimeout(settle, SLOW, true);
  if (!loaf) liveLoaf?.letGo();
  image.dataset.name ??= name;
  image.onload = () => {
    settle(false);
    if (changed && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
      image.animate([{ opacity: 0 }, { opacity: 1 }], 300);
    }
  };
  image.onerror = () => settle(true);
  const path = 'food/' + name;
  source.srcset = loaf ? path + '-phone-720.webp, ' + path + '-phone-1080.webp 2x' : path + '-960.webp';
  image.srcset = loaf ? path + '-desktop-1280.webp, ' + path + '-desktop-1920.webp 2x' : path + '-1672.webp';
  image.src = path + (loaf ? '-desktop-1280.webp' : '-960.webp');
}

// Keep the curve and native slider on the same evenly spaced hour centers.
function drawHours() {
  const values = hours.map(hour => predict({ ...state, hour }).percent);
  const peak = Math.max(...values);
  const spread = Math.max(1, peak - Math.min(...values));
  const selected = hours.indexOf(state.hour);
  const first = hours.indexOf(start);
  const height = small.matches ? 112 : 170;
  const ys = values.map(value => 44 + (peak - value) / spread * (small.matches ? 14 : 72));
  const svg = document.querySelector('svg');
  svg.setAttribute('viewBox', '0 0 30 ' + height);
  const points = ys.map((y, i) => (2 * i + 1) + ',' + y);
  svg.innerHTML = `<polyline points="${points.slice(0, first + 1).join(' ')}"/>
    <polyline points="${points.slice(first).join(' ')}"/>`;
  $('points').innerHTML = hours.map((hour, i) => {
    const active = i === selected;
    const last = i === hours.length - 1;
    const distance = Math.abs(selected - i);
    const full = active || hour === 7 || hour === 12 || small.matches && last;
    const visible = !small.matches || active || full && distance >= 3;
    const percent = active || last && (!small.matches || distance >= 3);
    return `<div class="${active ? 'selected' : i < first ? 'past' : ''}" style="--y:${ys[i]}px">
      <i></i>${percent ? '<b>' + values[i] + '%</b>' : ''}
      <span>${visible ? full ? clock(hour) : hour % 12 : ''}</span></div>`;
  }).join('');
}

function render() {
  const { product, store, hour } = state;
  const result = predict(state);
  for (const button of $('items').children) {
    button.setAttribute('aria-pressed', button.value === product);
  }
  $('food').textContent = product === 'loaf' ? 'bread' : products.find(p => p.id === product).name.toLowerCase();
  $('food').toggleAttribute('data-long', ['strawberries', 'chicken'].includes(product));
  $('food').toggleAttribute('data-wide-time', ['oat-milk', 'spinach'].includes(product) && hour >= 10 && hour <= 12);
  $('time').textContent = clock(hour);
  $('chance').textContent = result.percent;
  $('rating').textContent = ratings[result.rating];
  $('fact').textContent = dayFact(state, start);
  const facts = evidence(result, hour);
  $('share').textContent = facts.share;
  $('locations').textContent = facts.locations;
  $('record').textContent = facts.summary;
  $('days').innerHTML = result.record.map(day => day.inStock ? '<i class="filled"></i>' : '<i></i>').join('');
  $('hour').value = hour;
  $('hour').setAttribute('aria-valuetext', clock(hour));
  $('store').value = store;
  const name = stores.find(s => s.id === store).name;
  $('location').textContent = small.matches ? name.replace(/ (Grocer|Market|Pantry)$/, '') : name;
  drawHours();
  showPicture();
  liveLoaf?.setHour(hour); // the hour is all the loaf ever gets
  loadLoaf();
}

for (const { id, name } of products) {
  const button = document.createElement('button');
  button.value = id;
  button.textContent = name;
  button.onclick = () => {
    state.product = id;
    render();
    saveVisit();
    button.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  };
  $('items').append(button);
}
for (const { id, name } of stores) $('store').add(new Option(name, id));
$('store').onchange = () => {
  state.store = $('store').value;
  render();
  saveVisit();
};
$('hour').oninput = () => {
  state.hour = $('hour').valueAsNumber;
  render();
};

// Range input updates the forecast continuously. Commit only the final choice.
$('hour').onchange = saveVisit;

if (navigation?.type === 'back_forward' && history.state?.selection) {
  const current = $('items').querySelector('[value="' + state.product + '"]');
  $('items').scrollLeft = current.offsetLeft - $('items').offsetLeft;
}
function changeScreen() {
  render();
  liveLoaf?.show(wantsLoaf());
}
small.addEventListener('change', changeScreen);
mouse.addEventListener('change', changeScreen);
render();
saveVisit();
addEventListener('load', loadLoaf);
