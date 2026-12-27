// The live loaf on the page: when it shows, how it turns and when it draws.
// It is told the arrival hour and nothing else about the forecast.
import { createScene } from './scene.js';
import { lightAt, stillHour } from './light.js';
import { observePixels, watchSharpness } from './loading.js';
import { clampHand, handToLoaf, limit, loafToHand } from './turn.js';

const base = new URL('./', import.meta.url);
const SLOW_START = 16.7;   // milliseconds of drawing work a frame
const SLOW_TURN = 50;      // milliseconds between frames while turning
// The fingerprint of loaf.css. The browser refuses any other reply. A test says so if the file changes and this doesn't.
const STYLES = 'sha256-rZzOkWYTQhAdKMfIQuz/L+4URyTyTtGFc4pGsT6Obos=';
const FADE = 300, LIGHT = 380, STEP = 5;

const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const nextFrame = () => new Promise(requestAnimationFrame);
const json = async path => {
  const response = await fetch(new URL(path, base), { priority: 'low' });
  if (!response.ok) throw new Error('missing ' + path);
  return response.json();
};

// Resolves once the loaf is ready to show. Rejects, leaving the page as it was, if anything goes wrong.
export async function createLoaf(picture, hour) {
  const still = picture.querySelector('img');
  const box = document.createElement('div');
  box.className = 'loaf';
  box.innerHTML = `<canvas aria-hidden="true"></canvas>
    <div class="grip" role="slider" tabindex="0" aria-label="Country loaf. Turn it with the left and right arrow keys."
      aria-valuemin="${-limit}" aria-valuemax="${limit}"></div>
    <p aria-hidden="true">Drag to turn</p>`;
  const [canvas, grip, hint] = box.children;

  let scene, dead = false, on = false, onScreen = true, swapped = false;
  let queued = 0, stale = true, last = 0, gaps = [];
  let turn = 0, hand = 0, target = 0;                         // degrees: shown, the hand's, where the loaf is heading
  let light = stillHour(hour), from = light, started = null;  // hours: shown, start of the change, its start time

  const style = Object.assign(document.createElement('link'), { rel: 'stylesheet', integrity: STYLES, href: new URL('loaf.css', base) });
  const styled = new Promise((resolve, reject) => {
    style.onload = resolve;
    style.onerror = () => reject(new Error('missing loaf.css'));
  }).then(() => { if (!dead) picture.after(box); });          // never on the page without its styles
  document.head.append(style);
  const resizer = new ResizeObserver(([entry]) => fit(entry));
  const watcher = new IntersectionObserver(([entry]) => {
    onScreen = entry.isIntersecting;
    if (stale) ask();
  });

  const ending = new AbortController();                       // any failure cancels what is still downloading
  let unwatch = () => {};
  // The loaf's downloads wait while the page is loading a picture of its own.
  const ready = () => still.complete ? Promise.resolve() : new Promise(resolve => {
    for (const end of ['load', 'error']) still.addEventListener(end, resolve, { once: true });
  });

  function stop() {   // for good, on this visit
    if (dead) return;
    dead = true;
    ending.abort();
    unwatch();
    cancelAnimationFrame(queued);
    resizer.disconnect();
    watcher.disconnect();
    still.style.visibility = '';
    box.remove();
    release();
  }
  function release() {   // also lets the memory go, since the page keeps hold of the loaf's controls
    scene?.dispose();
    scene = undefined;
  }

  let rig, loaf;
  try {
    canvas.addEventListener('webglcontextlost', stop);
    [rig, loaf] = await Promise.all([json('light-rig.json'), json('loaf.json'), styled]);
    scene = await createScene(canvas, { base, rig, loaf, ready, ending: ending.signal });
    if (!dead) await scene.prepare();
    if (dead) throw new Error('graphics stopped');
    const sized = new Promise(resolve => { box.onsized = resolve; });
    observePixels(resizer, canvas);
    unwatch = watchSharpness(() => {                          // same size on the page, different number of pixels
      resizer.unobserve(canvas);
      observePixels(resizer, canvas);
    });
    await sized;
    place();
    await scene.firstDraw();
    // Time a few drawings. Stop early on a slow computer.
    let best = Infinity;
    for (let i = 0; i < 5 && best > SLOW_START / 2; i++) {
      await nextFrame();
      if (dead) throw new Error('graphics stopped');
      const time = scene.timeFrames(i ? 3 : 1);
      best = Math.min(best, time);
      if (time > 100) break;
    }
    if (best > SLOW_START) throw new Error('too slow');
    watcher.observe(box);
  } catch (error) {
    stop();
    release();                                                // a scene that arrived after the stop
    throw error;
  }

  function fit(entry) {
    let width = Math.round(entry.contentRect.width * devicePixelRatio);
    let height = Math.round(entry.contentRect.height * devicePixelRatio);
    if (!width || !height) return;                            // not displayed
    const exact = entry.devicePixelContentBoxSize?.[0];       // the browser's own count, unless it ignores the sharpness
    if (exact && Math.abs(exact.inlineSize - width) < 2) [width, height] = [exact.inlineSize, exact.blockSize];
    const shrink = Math.min(1, 2 / devicePixelRatio);         // double sharpness is plenty
    width = Math.round(width * shrink);
    height = Math.round(height * shrink);
    if (width !== canvas.width || height !== canvas.height || !box.onsized) {
      scene.resize(width, height);
      stale = true;
      if (on && onScreen) paint();                            // before the browser shows the emptied canvas
    }
    box.onsized?.();
    box.onsized = null;
  }

  function place() {
    scene.setTurn(turn);
    scene.setLight(lightAt(rig.lights, loaf.page.match, light));
    const degrees = Math.round(turn);
    grip.setAttribute('aria-valuenow', degrees);
    grip.setAttribute('aria-valuetext', degrees ? `Turned ${Math.abs(degrees)} degrees ${degrees < 0 ? 'left' : 'right'}` : 'Facing front');
  }
  function paint() {
    if (dead) return;
    try {
      place();
      scene.draw();
      stale = false;
    } catch {
      stop();
    }
  }
  function ask() {
    stale = true;
    if (!queued && on && onScreen && !dead) queued = requestAnimationFrame(frame);
  }
  function frame(now) {
    queued = 0;
    if (!on || !onScreen) return;
    const gap = last ? now - last : 16;
    if (last && isSlow(gap)) return stop();
    turn = calm() || Math.abs(target - turn) < 0.02 ? target : turn + (target - turn) * (1 - Math.exp(-gap / 45));
    if (light !== hour && swapped) {
      started ??= now;
      const part = calm() ? 1 : Math.min(1, (now - started) / LIGHT);
      light = part === 1 ? hour : from + (hour - from) * (1 - (1 - part) ** 2);
    }
    paint();
    if (turn !== target || light !== hour && swapped) {
      last = now;
      ask();
    } else {
      last = 0;
      gaps = [];
    }
  }
  function isSlow(gap) {
    gaps.push(gap);
    if (gaps.length > 30) gaps.shift();
    return gaps.length === 30 && [...gaps].sort((a, b) => a - b)[15] > SLOW_TURN;
  }

  function moveTo(degrees) {
    target = degrees;
    if (Math.abs(target) > 2) hint.classList.add('done');
    ask();
  }
  let grabbed = null, x = 0;
  grip.addEventListener('pointerdown', event => {
    if (event.button || grabbed !== null) return;
    grabbed = event.pointerId;
    x = event.clientX;
    hand = loafToHand(target);
    grip.setPointerCapture(grabbed);
  });
  grip.addEventListener('pointermove', event => {
    if (event.pointerId !== grabbed) return;
    // The front of the crust stays under the hand: it is 0.119 m from the middle, and the picture is 0.464 m wide.
    const degrees = (event.clientX - x) / (box.clientWidth * 0.119 / loaf.framing.width) * 180 / Math.PI;
    x = event.clientX;
    hand = clampHand(hand + degrees);
    moveTo(handToLoaf(hand));
  });
  for (const end of ['pointerup', 'pointercancel', 'lostpointercapture']) {
    grip.addEventListener(end, event => { if (event.pointerId === grabbed) grabbed = null; });
  }
  grip.addEventListener('keydown', event => {
    const way = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
    if (!way || event.ctrlKey || event.altKey || event.metaKey) return;
    event.preventDefault();
    moveTo(Math.min(limit, Math.max(-limit, target + way * STEP)));
  });

  return {
    setHour(value) {
      if (value === hour) return;
      hour = value;
      from = light;
      started = null;
      if (on) ask();
    },
    letGo() {   // another food was chosen: stop turning now, and stay in view until its picture arrives
      grabbed = null;
      target = turn;
      box.inert = true;
    },
    show(value) {
      box.inert = !value;
      if (dead || value === on) return;
      on = value;
      if (!on) {
        still.style.visibility = '';
        box.classList.remove('on');
        grabbed = null;
        return;
      }
      light = from = swapped ? hour : stillHour(hour);        // the first time, match the still
      turn = target;
      last = 0;
      if (onScreen && !document.hidden) paint();
      else ask();                                             // draw once it can be seen
      if (dead) return;
      box.classList.add('on');
      const done = () => {
        if (dead || !on) return;
        still.style.visibility = 'hidden';
        swapped = true;
        from = light;
        started = null;
        if (light !== hour) ask();
      };
      if (swapped) still.style.visibility = 'hidden';
      if (calm()) done();
      else box.animate([{ opacity: 0 }, { opacity: 1 }], FADE).finished.then(done, () => {});
    },
  };
}
