// Checks what a shopper reads for all 270 choices. prediction/tests/test_page_data.py checks
// that src/js/forecast.js matches the frozen forecast and the training history.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import forecast from '../src/js/forecast.js';
import { products, stores } from '../src/js/data.js';
import * as model from '../src/js/model.js';

const file = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const json = (path) => JSON.parse(file(path));
const plain = (html) => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
const page = file('src/index.html');

const all = stores.flatMap((store) => products.flatMap((product) => model.hours.map((hour) => {
  const selection = { store: store.id, product: product.id, hour };
  return {
    selection, store, product, hour,
    chances: forecast.chances[store.source][product.source],
    records: forecast.records[store.source][product.source],
    prediction: model.predict(selection),
  };
})));

const testing = file('src/how-we-tested-it.html');

// Run the page's actual event handlers against the controls in index.html.
const elements = Object.fromEntries([...page.matchAll(/id="([^"]+)"/g)].map(([, id]) => [id, {
  toggleAttribute() {}, children: [], append(child) { this.children.push(child); }, add() {},
  setAttribute(name, value) { this[name] = value; },
}]));
const image = { dataset: {}, animate() {} };
const svg = { setAttribute() {} };
const source = {};
globalThis.document = {
  getElementById: id => elements[id],
  querySelector: selector => selector === 'svg' ? svg : selector === 'picture img' ? image : source,
  createElement: () => ({ setAttribute: elements.hour.setAttribute, scrollIntoView() {} }),
};
globalThis.matchMedia = () => ({ matches: false, addEventListener() {} });
let saves = 0;
globalThis.history = {
  replaceState(visit) {
    this.state = structuredClone(visit);
    saves++;
  },
};
globalThis.Option = class {};
const pageEvents = [];
globalThis.addEventListener = (type, listener) => pageEvents.push([type, listener.name]);
const RealDate = Date;
let clockReads = 0;
globalThis.Date = class extends RealDate {
  constructor() {
    super(2026, 11, 26, 15, 58);
    clockReads++;
  }
};
const { getsLiveLoaf, initialVisit } = await import('../src/js/app.js');
globalThis.Date = RealDate;
const initial = [elements.store.value, elements.hour.value, elements.food.textContent];

function show({ product, store, hour }) {
  elements.items.children.find(button => button.value === product).onclick();
  elements.store.value = store;
  elements.store.onchange();
  elements.hour.valueAsNumber = hour;
  elements.hour.oninput();
  return elements;
}

test('three stores, six products and 15 hours, paired with the frozen display list in order', () => {
  const display = json('prediction/predictions/display.json');
  assert.equal(all.length, 270);
  assert.deepEqual(stores.map((s) => s.source), display.stores);
  assert.deepEqual(products.map((p) => p.source), display.products);
  assert.deepEqual(model.hours, Array.from({ length: 15 }, (_, i) => i + 7));
  assert.equal(new Set(products.map((p) => p.id)).size, 6);
});

test('the data file came from the frozen forecast', () => {
  const frozen = json('prediction/FREEZE.json').sha256['predictions/final.npz'];
  const actual = createHash('sha256')
    .update(readFileSync(new URL('../prediction/predictions/final.npz', import.meta.url))).digest('hex');
  assert.equal(forecast.forecastSha256, frozen);
  assert.equal(actual, frozen);
});

test('every chance and label on the page matches the forecast', () => {
  for (const { selection, hour, chances } of all) {
    const chance = chances[hour - 7];
    const label = chance >= 0.85 ? 'High' : chance >= 0.6 ? 'Medium' : 'Low';
    const percent = String(chance).slice(2, 4); // the digits themselves, so nothing is rounded up
    const ui = show(selection);
    assert.equal(String(ui.chance.textContent), percent);
    assert.equal(ui.rating.textContent, { High: 'Most likely.', Medium: 'Probably.', Low: "Don't count on it." }[label]);
    assert.equal(ui.hour['aria-valuetext'], model.clock(hour));
    assert.equal(ui.time.textContent, model.clock(hour));
    assert.equal(ui.items.children.find(b => b['aria-pressed']).value, selection.product);
    assert.equal(ui.location.textContent, stores.find(store => store.id === selection.store).name);
    assert.equal(ui.food.textContent, selection.product === 'loaf' ? 'bread' : products.find(p => p.id === selection.product).name.toLowerCase());
  }
});

test('labels are judged before rounding, and chances round down', () => {
  assert.deepEqual([1, 0.85, 0.8499, 0.6, 0.5999, 0].map(model.ratingFor), ['High', 'High', 'Medium', 'Medium', 'Low', 'Low']);
  assert.deepEqual([0.846, 0.8499, 0.85, 0.5999].map(model.shownPercent), [84, 84, 85, 59]);
});

test('every label can be reached', () => {
  assert.deepEqual(['High', 'Medium', 'Low'].map(label => all.filter(x => x.prediction.rating === label).length), [134, 127, 9]);
});

test('every reason figure matches the 2024 records', () => {
  for (const { selection, product, hour, records } of all) {
    const at = hour - 7;
    const { stores: count, inStock } = forecast.products[product.source];
    const ui = show(selection);
    const share = Math.floor(inStock[at] * 100) + '%';
    assert.equal(ui.share.textContent, share);
    assert.equal(ui.locations.textContent, 'At ' + model.clock(hour) + ', ' + count + ' locations had this item ' + share + ' of the time over two weeks.');
  }
});

test('the store sentence says better, worse or about the same, and matches the record', () => {
  const said = { better: 0, worse: 0, same: 0 };
  for (const { selection, product, hour, chances, records } of all) {
    const days = records[hour - 7].split('1').length - 1;
    const points = (days / 14 - chances[hour - 7]) * 100;
    const context = `The forecast leans on ${forecast.products[product.source].stores} locations.`;
    const [kind, sentence] = points >= 10 ? ['better', `This store did better: ${days} of 14 days. ${context}`]
      : points <= -10 ? ['worse', `This store did worse: ${days} of 14 days. ${context}`]
        : ['same', `This store: ${days} of 14 days.`];
    said[kind] += 1;
    const text = show(selection).record.textContent;
    assert.ok(text.endsWith(sentence), text);
    assert.doesNotMatch(text, /weaker guide|At this store:/);
  }
  assert.deepEqual(said, { better: 46, worse: 13, same: 211 });
});

test('the two-week record shows the 14 real days', () => {
  assert.equal(forecast.recordDates.length, 14);
  for (const { selection, hour, records } of all) {
    const dots = show(selection).days.innerHTML.match(/<i[^>]*>/g);
    assert.equal(dots.map(dot => dot.includes('filled') ? '1' : '0').join(''), records[hour - 7]);
  }
  assert.ok(page.includes('In the two weeks before. Filled means in stock.'));
});

test('one visit starts at 4 PM and only fades hours before that start', () => {
  assert.match(page, /id="hour"[^>]*aria-describedby="time"/);
  assert.deepEqual(initial, ['juniper', 16, 'bread']);
  for (const hour of [16, 19, 21]) {
    const ui = show({ product: 'loaf', store: 'juniper', hour });
    assert.equal(ui.points.innerHTML.match(/class="past"/g).length, 9);
    assert.equal(svg.innerHTML.match(/points="([^"]+)"/)[1].split(' ').length, 10);
  }
  assert.equal(clockReads, 1);
});

test('refresh and fresh navigation discard old choices and use the new clock', t => {
  const saved = { start: 16, selection: { product: 'coffee', store: 'harbor', hour: 17 } };
  t.mock.timers.enable({ apis: ['Date'], now: new RealDate(2026, 11, 27, 19, 10) });
  for (const type of ['reload', 'navigate']) {
    assert.deepEqual(initialVisit(type, saved), {
      start: 20, selection: { product: 'loaf', store: 'juniper', hour: 20 },
    });
  }
});

test('returning through history restores the original start and the committed choices', () => {
  show({ product: 'spinach', store: 'harbor', hour: 19 });
  elements.hour.onchange();
  assert.deepEqual(initialVisit('back_forward', history.state), {
    start: 16, selection: { product: 'spinach', store: 'harbor', hour: 19 },
  });
  assert.ok(testing.includes('history.back()'));
});

test('a long drag updates every result and saves only on change', () => {
  const before = saves;
  for (let i = 0; i < 150; i++) {
    const hour = 7 + i % 15;
    elements.hour.valueAsNumber = hour;
    elements.hour.oninput();
    assert.equal(elements.time.textContent, model.clock(hour));
  }
  assert.equal(saves, before);
  elements.hour.onchange();
  assert.equal(saves, before + 1);
  assert.equal(history.state.selection.hour, 21);
});

test('next hour respects exact boundaries and resets outside the day', () => {
  for (const [h, m, sec, expected] of [[6, 30, 0, 7], [15, 58, 0, 16], [16, 0, 0, 16],
    [16, 0, 1, 17], [21, 0, 0, 21], [21, 1, 0, 7], [23, 59, 0, 7]]) {
    assert.equal(model.startingHour(new RealDate(2026, 11, 26, h, m, sec)), expected);
  }
});

test('all 4050 facts use the nearest qualifying hour from the start onward', () => {
  for (const { selection, chances, hour } of all) for (const start of model.hours) {
    const at = h => chances[h - 7];
    const pct = h => Math.floor(at(h) * 100) + '%';
    let best;
    for (let h = start; h <= 21; h++) {
      if (at(h) - at(hour) < 0.05) continue;
      const distance = Math.abs(h - hour);
      if (!best || distance < Math.abs(best - hour) ||
          (distance === Math.abs(best - hour) && at(h) > at(best))) best = h;
    }
    let expected = 'It stays about the same until 9 PM.';
    if (hour < start) expected = '';
    else if (best) expected = (best > hour ? 'It goes up to ' : 'Earlier is better: ') + pct(best) + ' at ' + model.clock(best) + '.';
    else if (hour === 21) expected = "That's the last hour we have.";
    else if (at(hour) - at(21) >= 0.05) expected = 'It drops to ' + pct(21) + ' by 9 PM.';
    assert.equal(model.dayFact(selection, start), expected);
  }
});

test('7 PM loaf example retains the comparison and earlier hour', () => {
  const selection = { product: 'loaf', store: 'juniper', hour: 19 };
  const ui = show(selection);
  assert.equal(ui.chance.textContent, 77);
  assert.equal(ui.rating.textContent, 'Probably.');
  assert.equal(ui.record.textContent, 'This store did better: 14 of 14 days. The forecast leans on 783 locations.');
  assert.equal(ui.fact.textContent, 'Earlier is better: 86% at 4 PM.');
});

test('disclosures stay in the header, beside the store, in the footer and on the testing page', () => {
  assert.match(page, /<header>[^]*?<p>Historical forecast demo\. Not live inventory\.<\/p>\s*<\/header>/);
  assert.match(page, /<select id="store"[^]*?<\/label>\s*<small>Example foods and stores\.<\/small>/);
  assert.match(page, /<footer>.*2024 data from delivery warehouses in China.*Store and item names are made up/);
  assert.ok(testing.includes('June 26 to July 2, 2024'));
  assert.ok(testing.includes('grocery delivery warehouses in China, not walk-in stores'));
  assert.ok(testing.includes('Each pattern comes from an unnamed grocery item, not the product pictured.'));
  assert.ok(testing.includes('For these items, the store makes little difference. The hour matters more.'));
});

test('the store makes little difference, as the page says', () => {
  for (const product of products) {
    for (const at of model.hours.keys()) {
      const values = stores.map((store) => forecast.chances[store.source][product.source][at]);
      assert.ok(Math.max(...values) - Math.min(...values) <= 0.03);
    }
  }
});

test('every accuracy figure matches the saved final results', () => {
  const final = json('prediction/results/final.json');
  const eighteen = json('prediction/results/final_display.json').whole_week.displayed_18;
  const text = plain(testing.split('<script>')[0]);
  const layout = file('docs/step-3/build-kit/layout/how-we-tested-it.html');
  assert.equal(plain(testing.split('<main class="testing">')[1].split('</main>')[0]), plain(layout.split('</style>')[1]));
  const high = final.by_category.find(row => row.date === 'week' && row.period === 'all hours' && row.category === 'High');
  assert.ok(plain(page).includes('In the full test week, items rated “most likely” were in stock ' +
    high.in_stock_pct.toFixed(0) + '% of the time. For the items on this page, a simpler method did better.'));
  const has = (part) => assert.ok(text.includes(part), `${part}\nnot in\n${text}`);
  for (const row of final.by_category.filter((r) => r.date === 'week' && r.period === 'all hours')) {
    has(`${row.category} ${row.forecast_pct.toFixed(0)}% ${row.in_stock_pct.toFixed(0)}%`);
  }
  has(`improved by ${final.week.error_reduction_pct.toFixed(1)}% over using the time of day alone`);
  has(`by ${final.week.error_reduction_vs_item_history_pct.toFixed(1)}% over using each item’s own history`);
  const gaps = final.days.map((day) => day.evening_gap_points);
  has(`about ${(-Math.min(...gaps)).toFixed(0)} points too low on one day and ${Math.max(...gaps).toFixed(0)} too high on another`);
  assert.ok(eighteen.error_reduction_vs_item_history_pct < 0);
  has('For the 18 item and store combinations shown here, simple item history beat our forecast.');
  has(`Our Brier score was ${(-eighteen.error_reduction_vs_item_history_pct).toFixed(1)}% worse than using each item’s own history.`);
  has(`in stock ${eighteen.in_stock_pct.toFixed(0)}% of the time, and we forecast ${(eighteen.in_stock_pct + eighteen.gap_points).toFixed(0)}%`);
  has('June 26 to July 2, 2024, across 50,000 item and location histories');
});

test('the dataset is credited with links', () => {
  assert.ok(page.includes('href="how-we-tested-it.html"'));
  assert.ok(page.includes('href="how-we-tested-it.html#credits"'));
  assert.ok(testing.includes('id="credits"'));
  assert.ok(testing.includes('href="https://huggingface.co/datasets/Dingdong-Inc/FreshRetailNet-50K"'));
  assert.ok(testing.includes('href="https://creativecommons.org/licenses/by/4.0/"'));
  assert.ok(plain(testing).includes('We combined its records into forecasts. Dingdong-Inc doesn’t endorse this project.'));
});

test('the scan title and its license link to the approved sources', () => {
  for (const html of [testing, file('docs/step-3/build-kit/layout/how-we-tested-it.html')]) {
    const credit = html.split('Loaf: 3D scan')[1].split('adapted.')[0];
    assert.ok(credit.includes('<a href="https://sketchfab.com/3d-models/homemade-bread-rawscan-f95a2e18d8454902a779360306d680c5">Homemade Bread RAWscan</a>'));
    assert.ok(credit.includes('<a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>'));
  }
});

test('no current date, live wording, quantity or store suggestion can appear', () => {
  const banned = [
    /\b(today|tonight|tomorrow|yesterday|currently|right now|real[- ]time|up to date|latest|last check(ed)?|ago)\b/i,
    /\b(live|proven|guaranteed|validated)\b/i,
    /on the shelf|shelf check|fictional|not enough history|weekend/i,
    /\b(units?|remaining|quantity|left in stock|only \d+|\d+ left|dozen|fl oz|oz)\b/i,
    /\b(another|other|different|nearby) store\b|\btry\b .*(grocer|market|pantry)/i,
    /\b(2025|2026|2027)\b/,
  ];
  // Only the approved negative statements can contain these phrases.
  const texts = [
    plain(page).replace('Historical forecast demo. Not live inventory.', ''),
    plain(testing).replace('It doesn’t know when a store restocks, or what is on the shelf right now.', ''),
    ...stores.map(s => s.name), ...products.map(p => p.name),
  ];
  for (const { selection, store } of all) {
    const ui = show(selection);
    const parts = Object.values(ui).map(e => e.textContent || plain(e.innerHTML || '')).join(' ');
    texts.push(parts);
    for (const other of stores.filter(s => s !== store)) assert.ok(!parts.includes(other.name));
    for (const start of model.hours) texts.push(model.dayFact(selection, start));
  }
  for (const text of texts) for (const word of banned) assert.doesNotMatch(text, word);
  const app = file('src/js/app.js');
  assert.ok(app.includes('startingHour(new Date())'));
  for (const source of [app.replace('startingHour(new Date())', ''), file('src/js/model.js'),
    file('src/js/data.js'), page, testing]) assert.doesNotMatch(source, /new Date\(\s*\)|Date\.now/);
});

test('each item has its supplied pictures at both sizes, including all loaf lighting periods', () => {
  const check = name => assert.deepEqual(readFileSync('src/food/' + name), readFileSync('docs/step-3/build-kit/food/' + name));
  for (const { id } of products) {
    for (const hour of model.hours) {
      show({ product: id, store: 'juniper', hour });
      const light = hour <= 10 ? 'morning' : hour <= 14 ? 'midday' : hour <= 17 ? 'afternoon' : 'evening';
      const name = id === 'loaf' ? 'loaf-' + light : id === 'chicken' ? 'roast-chicken' : id;
      image.onload();
      assert.equal(image.dataset.name, name);
      const sizes = id === 'loaf' ? ['desktop-1280', 'desktop-1920', 'phone-720', 'phone-1080'] : ['960', '1672'];
      for (const size of sizes) {
        const filename = name + '-' + size + '.webp';
        assert.ok((image.srcset + ' ' + source.srcset).includes(filename));
        check(filename);
      }
    }
  }
});

test('only bread on a wide screen with a mouse gets the live loaf, and never with data saving on', () => {
  const visitor = { product: 'loaf', narrow: false, mouse: true, saveData: undefined };
  assert.ok(getsLiveLoaf(visitor));
  for (const { id } of products) assert.equal(Boolean(getsLiveLoaf({ ...visitor, product: id })), id === 'loaf');
  assert.ok(!getsLiveLoaf({ ...visitor, narrow: true }));
  assert.ok(!getsLiveLoaf({ ...visitor, mouse: false }));
  assert.ok(!getsLiveLoaf({ ...visitor, saveData: true }));
});

test('the page always checks for the loaf once it has loaded, even if it opened on another food', () => {
  // These stand-ins report no mouse, so nobody qualifies yet. The check must still be waiting.
  assert.deepEqual(pageEvents, [['load', 'loadLoaf']]);
});

test('the story page is linked, uses the approved wording and gives its links', () => {
  const story = file('src/why-i-built-this.html');
  const approved = `
    WHY I BUILT THIS
    By Jackson Krediet

    It started with a class
    During my Product Management Certificate from Cornell, I picked a problem most people know: a store says something is in stock, you drive over, and it isn't there.

    When the program ended, I wanted to build, test and launch my concept. Could past data help predict whether something would still be there when you arrived?

    The decisions behind it
    - Real data before visuals. I paused the 3D bread to replace made-up numbers with real grocery records.
    - Goals before testing. I approved five success criteria before authorizing the final forecast test. The forecast passed all five.
    - Honest results. A simpler method did better on the examples shown here. I kept them, and the site says so.
    - Clarity over complexity. I asked for a redesign that cut the proposed page from 439 words to 135.

    How the idea evolved
    I first pictured ShelfDial as its own product. None of the first four people I asked would use it on its own, and the two who tested it wanted it inside a store's app.

    So I changed direction. ShelfDial became a working demo of what that could look like. It uses 2024 records from grocery delivery warehouses in China, not live inventory. A real version would need a retailer's data and more testing.

    From concept to launch
    I developed the concept, made the product decisions and directed the AI tools that wrote the code. I tested the site myself, and it launched on December 27, 2026.

    That's how I approach product management: start with a real problem, test the idea, and change direction when the evidence calls for it.

    My portfolio | Full case study | Code on GitHub | Data and credits
  `;
  const words = text => plain(text.replaceAll('&nbsp;', ' ')).replace(/’/g, "'").toLowerCase().match(/[a-z0-9']+/g).join(' ');
  assert.equal(words(story.split('</header>')[1].split('</main>')[0]), words(approved));
  assert.match(page, /<section class="origin">[^]*?<a href="why-i-built-this\.html">Why I built this<\/a>\s*<\/section>\s*<footer>/);
  for (const link of ['./', 'how-we-tested-it.html#credits', 'https://jacksonkrediet.com',
    'https://github.com/jacksonkrediet/shelfdial-demo',
    'https://github.com/jacksonkrediet/shelfdial-demo/blob/main/docs/case-study.md']) {
    assert.ok(story.includes(`href="${link}"`), link);
  }
});
