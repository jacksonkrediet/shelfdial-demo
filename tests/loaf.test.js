// The live loaf: its light, its turning and what it may know. Drawing is checked in real browsers.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { lightAt, stillHour } from '../src/loaf/light.js';
import { observePixels, oneAtATime, watchSharpness } from '../src/loaf/loading.js';
import { handToLoaf, limit, loafToHand } from '../src/loaf/turn.js';

const file = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const rig = JSON.parse(file('src/loaf/light-rig.json'));
const { page: { match } } = JSON.parse(file('src/loaf/loaf.json'));
const light = hour => lightAt(rig.lights, match, hour);
const close = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, a + ' is not ' + b);

test('8 AM, 12 PM, 4 PM and 7 PM get exactly the four approved lights and color matches', () => {
  assert.deepEqual(rig, JSON.parse(file('visual-lab/light-rig.json')));
  assert.deepEqual(match, { morning: [1.051, 1.028, 0.992], midday: [1.07, 1.018, 0.938], afternoon: [1.075, 1.067, 1.053], evening: [1.001, 1.005, 1.008] });
  for (const [hour, name] of [[8, 'morning'], [12, 'midday'], [16, 'afternoon'], [19, 'evening']]) {
    const now = light(hour), L = rig.lights[name];
    close(now.direction, L.direction_degrees_from_camera);
    close(now.height, L.height_degrees);
    close(now.sun, L.sun_strength);
    close(now.surround, L.surrounding_strength);
    now.color.forEach((value, i) => close(value, L.color_linear_rgb[i]));
    now.match.forEach((value, i) => close(value, match[name][i]));
  }
});

test('hours between blend their two neighbors, and early or late hours hold the nearest light', () => {
  close(light(10).direction, (-65 - 20) / 2);
  close(light(13).sun, 3.85 + (3.9 - 3.85) / 4);
  close(light(17).match[2], 1.053 + (1.008 - 1.053) / 3);
  assert.deepEqual(light(7), light(8));
  for (const hour of [20, 21]) assert.deepEqual(light(hour), light(19));
  for (let hour = 8; hour < 19; hour++) assert.ok(light(hour).direction < light(hour + 1).direction);
});

test('the loaf first appears in the same light as the still picture', () => {
  for (let hour = 7; hour <= 21; hour++) {
    assert.equal(stillHour(hour), hour <= 10 ? 8 : hour <= 14 ? 12 : hour <= 17 ? 16 : 19);
  }
});

test('turning stops softly at 25 degrees each way', () => {
  assert.equal(limit, 25);
  for (const hand of [-500, -33, 33, 500]) close(handToLoaf(hand), Math.sign(hand) * 25);
  close(handToLoaf(10), 10);
  let step = 1;
  for (let hand = 0; hand < 33; hand++) {
    const next = handToLoaf(hand + 1) - handToLoaf(hand);
    assert.ok(next > 0 && next <= step + 1e-9);
    step = next;
  }
  for (let turn = -25; turn <= 25; turn++) close(handToLoaf(loafToHand(turn)), turn);
});

test('the chance, rating and store never reach the loaf', () => {
  const app = file('src/js/app.js');
  assert.deepEqual([...app.matchAll(/(?:createLoaf|liveLoaf\??\.\w+)\([^;]*\);/g)].map(m => m[0]).sort(), [
    "createLoaf(document.querySelector('picture'), state.hour);",
    'liveLoaf.setHour(state.hour);', 'liveLoaf.show(wantsLoaf());',
    'liveLoaf?.letGo();', 'liveLoaf?.setHour(hour);', 'liveLoaf?.show(wantsLoaf());', 'liveLoaf?.show(wantsLoaf());',
  ]);
  for (const name of ['live.js', 'light.js', 'turn.js', 'scene.js', 'loading.js']) {
    const code = file('src/loaf/' + name);
    assert.doesNotMatch(code, /\b(chance|rating|store|percent|predict)\b|js\/(forecast|data|model|app)|getElementById/i);
  }
});

test('the first page load names no 3D file, and the review switch is gone', () => {
  for (const name of ['src/index.html', 'src/css/styles.css']) assert.doesNotMatch(file(name), /loaf\//);
  assert.doesNotMatch(file('src/js/app.js'), /^import .*loaf\//m);
  for (const name of ['src/js/app.js', 'src/loaf/live.js']) assert.doesNotMatch(file(name), /review|compare/i);
  assert.ok(!readdirSync('src/loaf').includes('review.js'));
});

test('the loaf files stay within 10 MB, and three.js keeps its version and license', () => {
  const bytes = readdirSync('src/loaf/files').reduce((sum, name) => sum + statSync('src/loaf/files/' + name).size, 0);
  assert.ok(bytes <= 10e6, String(bytes));
  assert.match(file('src/loaf/three/LICENSE'), /MIT License[^]*three\.js authors/);
  assert.match(file('src/loaf/three/build/three.core.js'), /REVISION = '188'/);
});

test('a click or tap hides focus boxes until the keyboard is used', () => {
  const on = {}, attributes = new Set();
  runInNewContext(file('src/js/focus.js'), { document: {
    documentElement: { setAttribute: name => attributes.add(name), removeAttribute: name => attributes.delete(name) },
    addEventListener: (type, listener) => { on[type] = listener; },
  } });
  const hidden = () => attributes.has('data-pointer');
  assert.ok(!hidden());
  for (const pointerType of ['mouse', 'touch', 'pen']) {
    on.pointerdown({ pointerType });
    assert.ok(hidden());
    for (const key of ['Shift', 'Control', 'Alt', 'Meta']) on.keydown({ key });
    assert.ok(hidden(), 'a modifier key alone is not keyboard navigation');
    on.keydown({ key: 'Tab' });
    assert.ok(!hidden());
  }
  const css = file('src/css/styles.css');
  assert.match(css, /\[data-pointer\] :is\(#items button, \.chart, #hour, \.store, #store, a\) \{\s*outline: none;/);
  assert.match(css, /button:focus-visible, \.store:has\(:focus-visible\), \.chart:has\(:focus-visible\) \{\s*outline: 2px solid;/);
});

test('loaf files download one at a time, hold back for the page, and stop at a missing file', async () => {
  let open = 0, most = 0, waits = 0;
  const asked = [];
  const get = oneAtATime(async path => {
    asked.push(path);
    most = Math.max(most, ++open);
    await new Promise(resolve => setTimeout(resolve, 2));
    open--;
    return new Response(path, { status: path === 'gone' ? 404 : 200 });
  }, async () => { waits++; });
  const results = await Promise.allSettled(['a', 'b', 'gone', 'c'].map(path => get(path)));
  assert.equal(most, 1);
  assert.deepEqual(results.map(r => r.status), ['fulfilled', 'fulfilled', 'rejected', 'rejected']);
  assert.equal(await results[1].value.text(), 'b');
  assert.equal(asked.join(), 'a,b,gone', 'nothing is asked for after the failure');
  assert.equal(waits, 5, 'checked before each file and after each piece');

  let release, started = false;
  const held = oneAtATime(async () => { started = true; return new Response('x'); }, () => new Promise(resolve => { release = resolve; }));
  held('x').catch(() => {});
  await new Promise(resolve => setTimeout(resolve, 5));
  assert.ok(!started, 'nothing starts while the page is loading a picture');
  release();
  await new Promise(resolve => setTimeout(resolve, 5));
  assert.ok(started);
  assert.match(file('src/loaf/scene.js'), /const get = oneAtATime\(/);
  assert.equal(file('src/loaf/scene.js').match(/\bfetch\(/g).length, 1);
});

test('zooming or changing screens is noticed every time, until the loaf stops', () => {
  const queries = [];
  globalThis.matchMedia = text => {
    const query = { text, listeners: new Set(), addEventListener: (_, f) => query.listeners.add(f), removeEventListener: (_, f) => query.listeners.delete(f) };
    queries.push(query);
    return query;
  };
  let calls = 0;
  globalThis.devicePixelRatio = 1;
  const stop = watchSharpness(() => calls++);
  for (const ratio of [1.5, 2, 1]) {
    globalThis.devicePixelRatio = ratio;
    [...queries.at(-1).listeners][0]();
    assert.equal(queries.at(-1).text, `(resolution: ${ratio}dppx)`);
  }
  assert.equal(calls, 3);
  stop();
  assert.ok(queries.every(query => query.listeners.size === 0));
});

test('the loaf is measured in real pixels, or by size where the browser cannot', () => {
  const calls = [];
  observePixels({ observe: (...args) => calls.push(args) }, 'canvas');
  assert.deepEqual(calls, [['canvas', { box: 'device-pixel-content-box' }]]);
  observePixels({ observe: (...args) => { if (args[1]) throw new TypeError('unknown box'); calls.push(args); } }, 'canvas');
  assert.deepEqual(calls[1], ['canvas']);
});

