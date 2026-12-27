// Runs the real loaf code, three.js included, on a stand-in page and graphics chip that can fail on purpose.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';

const read = path => readFileSync(new URL('../src/' + path, import.meta.url));

// Graphics: every call works and does nothing, except where a test breaks it.
const broken = { link: false, frame: false, error: false };
function graphics(canvas) {
  let lost = false;
  const numbers = new Map();
  const answers = {
    canvas, drawingBufferWidth: 1360, drawingBufferHeight: 765,
    getContextAttributes: () => ({}),
    isContextLost: () => lost,
    getExtension: name => name === 'WEBGL_lose_context' ? { loseContext: () => { lost = true; canvas.fire('webglcontextlost'); } } : {},
    getParameter: name => name === gl.VERSION ? 'WebGL 2.0' : name === gl.SCISSOR_BOX || name === gl.VIEWPORT ? [0, 0, 1360, 765] : 16384,
    getShaderPrecisionFormat: () => ({ precision: 23 }),
    getProgramParameter: (_, name) => name === gl.LINK_STATUS ? !broken.link : name !== gl.ACTIVE_UNIFORMS && name !== gl.ACTIVE_ATTRIBUTES && true,
    getProgramInfoLog: () => '', getShaderInfoLog: () => '', getShaderSource: () => '',
    checkFramebufferStatus: () => broken.frame ? 0 : gl.FRAMEBUFFER_COMPLETE,
    getError: () => broken.error ? 1285 : gl.NO_ERROR,
    clientWaitSync: () => gl.CONDITION_SATISFIED,
    fenceSync: () => ({}),
  };
  const gl = new Proxy(answers, { get(known, name) {
    if (name in known) return known[name];
    if (typeof name !== 'string') return undefined;
    if (name === name.toUpperCase()) return numbers.get(name) ?? numbers.set(name, name === 'NO_ERROR' ? 0 : 1e5 + numbers.size).get(name);
    return name.startsWith('create') ? () => ({}) : () => {};
  } });
  return gl;
}

class Element {
  style = {}; attributes = {}; listeners = {}; classes = new Set(); clientWidth = 1360; width = 1360; height = 765;
  classList = { add: name => this.classes.add(name), remove: name => this.classes.delete(name) };
  setAttribute(name, value) { this.attributes[name] = value; }
  addEventListener(type, listener) { (this.listeners[type] ??= new Set()).add(listener); }
  removeEventListener(type, listener) { this.listeners[type]?.delete(listener); }
  fire(type, event = {}) { for (const listener of [...this.listeners[type] ?? []]) listener({ preventDefault() {}, ...event }); }
  getContext() { return this.gl ??= graphics(this); }
  setPointerCapture() {}
  animate() { return { finished: Promise.resolve() }; }
  remove() { this.removed = true; }
}

let page, pictures, requests, decoding = 0, decodeTime = 0, gate, files = {}, onPicture = () => {};
globalThis.self = globalThis;
globalThis.navigator ??= { userAgent: '' };
globalThis.devicePixelRatio = 1;
globalThis.matchMedia = () => ({ matches: true, addEventListener() {}, removeEventListener() {} });
globalThis.requestAnimationFrame = callback => setTimeout(() => callback(performance.now()), 0);
globalThis.cancelAnimationFrame = clearTimeout;
globalThis.IntersectionObserver = class { observe() {} disconnect() {} };
globalThis.ResizeObserver = class {
  constructor(callback) { this.callback = callback; }
  observe() { setTimeout(() => this.callback([{ contentRect: { width: 1360, height: 765 } }])); }
  unobserve() {}
  disconnect() {}
};
globalThis.createImageBitmap = async () => {
  decoding++;
  await new Promise(resolve => setTimeout(resolve, decodeTime));
  decoding--;
  const picture = { width: 4096, height: 4096, close() { this.width = 0; } };
  pictures.push(picture);
  onPicture();
  return picture;
};
const realFetch = fetch;
globalThis.fetch = async (url, options) => {
  const name = String(url.url ?? url).split('/loaf/')[1];
  if (name) {
    options?.signal?.throwIfAborted();    // as in the browser: nothing is sent
    requests.push(name);
    if (name === gate?.[0]) await gate[1];
    options?.signal?.throwIfAborted();
  }
  return name ? new Response(files[name] === undefined ? read('loaf/' + name) : files[name], { status: files[name] === null ? 404 : 200 }) : realFetch(url, options);
};
globalThis.document = {
  hidden: false,
  createElement(tag) {
    const element = new Element();
    if (tag === 'link') return Object.assign(page.link = element, { tag });
    element.children = [page.canvas = new Element(), page.grip = new Element(), new Element()];
    return page.box = element;
  },
  // Follows the browser's rule: a stylesheet that doesn't match its fingerprint is refused.
  head: { append(link) {
    const reply = files['loaf.css'] ?? read('loaf/loaf.css');
    const print = 'sha256-' + createHash('sha256').update(reply).digest('base64');
    setTimeout(() => !link.integrity || link.integrity === print ? (link.sheet = { cssRules: [{ selectorText: '.loaf' }] }, link.onload()) : link.onerror());
  } },
};

const { createLoaf } = await import('../src/loaf/live.js');

async function start(changes = {}) {
  Object.assign(broken, { link: false, frame: false, error: false }, changes.broken);
  files = changes.files ?? {};
  onPicture = changes.onPicture ?? (() => {});
  decodeTime = changes.decodeTime ?? 0;
  gate = changes.gate;
  pictures = [];
  requests = [];
  page = { still: Object.assign(new Element(), { complete: true }) };
  const loaf = await createLoaf({ querySelector: () => page.still, after() { page.added = true; } }, 19);
  return loaf;
}
const wait = () => new Promise(resolve => setTimeout(resolve, 20));
// Waits for everything still under way, so the result doesn't depend on how fast this computer or Node is.
const settle = async () => {
  do await wait(); while (decoding);
  await wait();
};
const held = () => pictures.filter(picture => picture.width).length;
const stillShows = () => page.still.style.visibility !== 'hidden' && (!page.added || page.box.removed);

test('with everything working, the loaf replaces the still and keeps no decoded pictures', async () => {
  const loaf = await start();
  loaf.show(true);
  await wait();
  assert.ok(page.box.classes.has('on'));
  assert.equal(page.still.style.visibility, 'hidden');
  assert.equal(pictures.length, 9);
  assert.equal(held(), 0);
});

test('a shader that fails, or any other graphics setup error, keeps the still', async () => {
  for (const fault of ['link', 'frame', 'error']) {
    await assert.rejects(start({ broken: { [fault]: true } }), /shader failed|graphics setup failed/, fault);
    assert.ok(stillShows(), fault);
    assert.equal(held(), 0, fault);
  }
});

test('a drawing that fails later brings the still back', async () => {
  const loaf = await start();
  loaf.show(true);
  await wait();
  page.canvas.gl.clearBufferfv = () => { throw new Error('graphics failed'); };
  loaf.setHour(8);
  await wait();
  assert.ok(stillShows());
});

test('losing the graphics, during setup or later, brings the still back and holds no pictures', async () => {
  const loaf = await start();
  loaf.show(true);
  await wait();
  page.canvas.fire('webglcontextlost');
  assert.ok(stillShows());
  assert.equal(held(), 0);
  loaf.show(false);
  loaf.show(true);
  assert.ok(stillShows(), 'choosing bread again must not hide the still');

  for (const moment of [1, 5, 9]) {
    await assert.rejects(start({ onPicture: () => { if (pictures.length === moment) page.canvas.fire('webglcontextlost'); } }));
    assert.ok(stillShows());
    assert.equal(held(), 0, 'lost at picture ' + moment);
  }
});

test('a missing loaf file keeps the still and holds no pictures', async () => {
  const all = Object.values(JSON.parse(read('loaf/loaf.json')).files);
  for (const [i, name] of all.entries()) {
    // Pictures decode slowly here, so the ones already downloaded always arrive after the failure.
    await assert.rejects(start({ files: { [name]: null }, decodeTime: 30 }), /missing/, name);
    assert.ok(stillShows(), name);
    await settle();
    assert.deepEqual(requests.filter(file => all.includes(file)), all.slice(0, i + 1), 'nothing more is downloaded');
    assert.equal(held(), 0, name);
    assert.ok(i === 0 || pictures.length > 0, 'some pictures did arrive late');
  }
});

test('any other failure while downloading also stops the downloads and releases late pictures', async () => {
  const [model, second] = Object.values(JSON.parse(read('loaf/loaf.json')).files);
  for (const failure of ['graphics lost', 'a picture in the model that cannot be decoded']) {
    // The second file only arrives once the failure has happened.
    let failed;
    const gate = new Promise(resolve => { failed = resolve; });
    await assert.rejects(start({ gate: [second, gate], onPicture: () => {
      if (pictures.length !== 1) return;
      failed();
      if (failure === 'graphics lost') return page.canvas.fire('webglcontextlost');
      pictures[0].close();
      throw new Error('cannot decode');
    } }), failure);
    await settle();
    assert.ok(stillShows(), failure);
    assert.equal(held(), 0, failure);
    if (failure === 'graphics lost') assert.deepEqual(requests.filter(file => file.startsWith('files/')), [model, second]);
  }
});

test('only the exact, complete loaf styles are accepted', async () => {
  const real = read('loaf/loaf.css').toString();
  await start();
  assert.ok(page.added, 'the fingerprint in live.js matches loaf.css');
  for (const wrong of ['', '.loaf{}', '<html>not found</html>', real.slice(0, real.length / 2), real + 'picture { display: none }']) {
    await assert.rejects(start({ files: { 'loaf.css': wrong } }), /loaf\.css/, wrong.slice(0, 20));
    assert.ok(!page.added);
    assert.ok(stillShows());
  }
});

test('choosing another food ends a drag at once, and the loaf stays in view until it is hidden', async () => {
  const loaf = await start();
  loaf.show(true);
  await wait();
  const turn = () => page.grip.attributes['aria-valuenow'];
  const drag = to => page.grip.fire('pointermove', { pointerId: 1, clientX: to });
  page.grip.fire('pointerdown', { button: 0, pointerId: 1, clientX: 0 });
  drag(40);
  await wait();
  const before = turn();
  assert.ok(before > 0);
  loaf.letGo();
  drag(100);
  await wait();
  assert.equal(turn(), before);
  assert.deepEqual([page.box.inert, page.box.classes.has('on')], [true, true]);
  loaf.show(true);                        // back to bread before the other picture arrived
  assert.equal(page.box.inert, false);
  loaf.show(false);
  assert.ok(!page.box.classes.has('on'));
});

test('an old picture never stays beside another food, and quick pictures swap with no blank', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const calls = [];
  globalThis.fakeLoaf = { setHour() {}, letGo: () => calls.push('let go'), show: value => calls.push(value) };
  registerHooks({ resolve: (name, context, next) => name === '../loaf/live.js'
    ? { url: 'data:text/javascript,export const createLoaf = async () => fakeLoaf', shortCircuit: true } : next(name, context) });
  let fades = 0;
  const elements = {}, image = { dataset: {}, complete: true, hidden: false, animate() { fades++; } };
  const element = id => elements[id] ??= { children: [], append(child) { this.children.push(child); }, add() {}, setAttribute() {}, toggleAttribute() {}, scrollIntoView() {} };
  Object.assign(globalThis, {
    document: { readyState: 'complete', getElementById: element, querySelector: name => name === 'picture img' ? image : element(name), createElement: () => element(Symbol()) },
    matchMedia: query => ({ matches: query.includes('hover'), addEventListener() {} }),
    history: { replaceState() {} }, Option: class {}, addEventListener() {},
  });
  await import('../src/js/app.js');
  for (let i = 0; i < 20 && !calls.length; i++) await new Promise(setImmediate);
  image.onload();
  const choose = food => elements.items.children.find(button => button.value === food).onclick();
  const picture = food => food === 'chicken' ? 'roast-chicken' : food;
  const arrive = () => { image.onload(); fades = 0; calls.length = 0; };

  const foods = ['coffee', 'spinach', 'strawberries', 'oat-milk', 'chicken', 'loaf', 'coffee'];
  for (const food of foods) {
    const place = image.dataset.name;
    calls.length = 0;
    fades = 0;
    choose(food);
    if (food !== 'loaf') assert.deepEqual(calls, ['let go'], 'a drag ends at once');
    t.mock.timers.tick(690);              // the slowest ordinary picture takes about 630
    assert.deepEqual([image.hidden, image.dataset.name], [false, place], 'no blank, and the old picture has not moved');
    image.onload();
    assert.equal(fades, 1);
    if (food !== 'loaf') assert.equal(image.dataset.name, picture(food));
    t.mock.timers.tick(5000);
    assert.equal(image.hidden, false, 'a picture that arrived is never cleared');
  }
  for (const food of ['spinach', 'loaf', 'chicken']) {
    choose(food);
    t.mock.timers.tick(700);              // really slow
    assert.deepEqual([image.hidden, calls.at(-1)], [true, food === 'loaf'], food); // bread can still show its live loaf
    image.onload();
    assert.equal(image.hidden, false);
    arrive();
  }
  choose('coffee');                       // changing again doesn't buy the old picture more time
  t.mock.timers.tick(400);
  choose('spinach');
  t.mock.timers.tick(300);
  assert.equal(image.hidden, true);
  arrive();
  choose('coffee');
  assert.equal(image.hidden, false);
  image.onerror();
  assert.equal(image.hidden, true, 'a missing picture clears the old one at once');
});

test('a loaf that becomes ready shows with bread, even while its still hangs, and never with another food', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  registerHooks({ resolve: (name, context, next) => name === '../loaf/live.js'
    ? { url: 'data:text/javascript,export const createLoaf = async () => fakeLoaf', shortCircuit: true } : next(name, context) });
  // Opens the page on bread, makes some choices, then lets the loaf become ready.
  let visit = 0;
  async function open(choices) {
    let ready, shown = false;
    globalThis.fakeLoaf = new Promise(resolve => { ready = resolve; });
    const elements = {}, image = { dataset: {}, complete: true, hidden: false, animate() {} };
    const element = id => elements[id] ??= { children: [], append(child) { this.children.push(child); }, add() {}, setAttribute() {}, toggleAttribute() {}, scrollIntoView() {} };
    Object.assign(globalThis, {
      document: { readyState: 'complete', getElementById: element, querySelector: name => name === 'picture img' ? image : element(name), createElement: () => element(Symbol()) },
      matchMedia: query => ({ matches: query.includes('hover'), addEventListener() {} }),
      history: { replaceState() {} }, Option: class {}, addEventListener() {},
    });
    await import('../src/js/app.js?visit=' + ++visit);
    const arrive = () => { image.complete = true; image.onload(); };
    arrive();
    choices({
      arrive,
      choose(food) { image.complete = false; elements.items.children.find(button => button.value === food).onclick(); },
      hour(hour) { image.complete = false; elements.hour.valueAsNumber = hour; elements.hour.oninput(); },
    });
    ready({ setHour() {}, letGo() {}, show(value) { shown = value; } });
    for (let i = 0; i < 20; i++) await new Promise(setImmediate);
    return { shown, still: !image.hidden && image.dataset.name.replace(/-.*/, '') };
  }
  const toCoffee = page => { page.hour(8); page.arrive(); page.choose('coffee'); page.arrive(); page.hour(19); page.arrive(); };

  // Codex's case: the evening bread picture never arrives, and coffee has already been cleared.
  assert.deepEqual(await open(page => { toCoffee(page); page.choose('loaf'); t.mock.timers.tick(700); }), { shown: true, still: false });
  // Ready sooner, while coffee is still up: coffee goes, so the loaf never fades in over it.
  assert.deepEqual(await open(page => { toCoffee(page); page.choose('loaf'); t.mock.timers.tick(200); }), { shown: true, still: false });
  // Only the hour changed: the bread already there stays under the loaf.
  assert.deepEqual(await open(page => { page.hour(8); page.arrive(); page.hour(19); }), { shown: true, still: 'loaf' });
  // Coffee is chosen, showing or hanging: no loaf.
  assert.deepEqual(await open(toCoffee), { shown: false, still: 'coffee' });
  assert.deepEqual(await open(page => { page.choose('coffee'); t.mock.timers.tick(700); }), { shown: false, still: false });
});
