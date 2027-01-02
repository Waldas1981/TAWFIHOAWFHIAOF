const { test } = require('node:test');
const assert = require('node:assert/strict');
const { URLSearchParams } = require('node:url');
const vm = require('node:vm');
const fs = require('node:fs');
const script = fs.readFileSync('infinity-helper.js', 'utf8');

function setup({ fail = false, first = false, failCode = 429 } = {}) {
  const fields = Object.fromEntries(['target', 'status', 'stats', 'collection', 'log', 'research', 'speed', 'firsts', 'maxAttempts', 'maxNew', 'maxFirst', 'maxMinutes', 'maxDry', 'exclude', 'goal', 'collectionSearch', 'firstAction', 'logFilter', 'researchFocus', 'researchDepth', 'serverErrorAction', 'targetMode'].map(k => [k, {
    textContent: '', value: '', children: [], listeners: {}, replaceChildren() { this.children = []; }, prepend(line) { this.children.unshift(line); }, addEventListener(type, fn) { this.listeners[type] = fn; },
  }]));
  fields.targetMode.value = 'smart';
  const buttons = Object.fromEntries(['toggle', 'clear', 'close', 'research', 'spider', 'discoveries', 'export', 'resetLearning', 'clearLog', 'exportCollection', 'step', 'exportLog'].map(k => [k, {
    textContent: '', click() { this.onclick(); },
  }]));
  const panel = { style: {}, querySelector(s) { const key = s.match(/"(.*?)"/)[1]; return s.includes('data-field') ? fields[key] : buttons[key]; }, remove() {} };
  const items = [{ id: 1, text: 'Water', emoji: '💧', recipes: [] }, { id: 2, text: 'Fire', emoji: '🔥', recipes: [] }];
  const requests = [];
  const saved = {};
  let timer, wait, downloaded, blob, currentTime = Date.now();
  class FakeDate extends Date { static now() { return currentTime; } }
  class MockURL extends URL {
    static createObjectURL(value) { blob = value; return 'blob:test'; }
    static revokeObjectURL() {}
  }
  const context = { URL: MockURL, URLSearchParams, Blob, AbortController, Date: FakeDate, console, alert: assert.fail, confirm: () => true,
    location: { hostname: 'neal.fun', pathname: '/infinite-craft/', href: 'https://neal.fun/infinite-craft/' },
    document: { createElement: type => type === 'a' ? { click() { downloaded = this.download; } } : type === 'div' && !context.made ? (context.made = true, panel) : {}, body: { appendChild() {} }, addEventListener() {}, removeEventListener() {} },
    localStorage: { getItem: k => saved[k] || null, setItem: (k, v) => { saved[k] = v; } },
    setTimeout: (fn, ms) => { timer = fn; wait = ms; return 1; }, clearTimeout: () => { timer = null; },
  };
  context.window = context;
  context.fetch = async () => ({ ok: !fail, status: fail ? failCode : 200, clone: () => ({ json: async () => ({ result: 'Steam', isNew: first }) }) });
  context.IC = { getCurrentSave: () => 0, getItems: () => items, async craft(a, b) {
    requests.push([a, b]);
    const r = await context.fetch(`https://neal.fun/api/infinite-craft/pair?first=${a}&second=${b}`);
    if (!r.ok) return null;
    const item = { id: 3, text: 'Steam', emoji: '☁️', recipes: [] }; items.push(item); return item;
  } };
  vm.runInNewContext(script.replace('  function learnPair(a, b, isNew, isFirst) {', '  window.__testRelevance = relevance;\n  function learnPair(a, b, isNew, isFirst) {').replace('  function choose(items, target) {', '  window.__testDiscoveryPotential = discoveryPotential; window.__testExplorationBonus = explorationBonus; window.__testConfidenceBonus = confidenceBonus;\n  function choose(items, target) {').replace('  function chooseSystematically(items, target) {', '  window.__testPairRounds = pairRounds;\n  function chooseSystematically(items, target) {').replace('  function discoveryPotential(item) {', '  window.__targetBrain = { learnTargetResult, chooseLearnedPair, targetSignal, targetLearning, persist };\n  function discoveryPotential(item) {'), context);
  return { context, fields, buttons, requests, saved, get timer() { return timer; }, get wait() { return wait; }, get downloaded() { return downloaded; }, get blob() { return blob; }, advance(ms) { currentTime += ms; } };
}

test('starts automatically, crafts with game API, and displays the updated collection', async () => {
  const app = setup();
  await new Promise(setImmediate);
  assert.equal(app.requests.length, 1);
  assert.match(app.fields.collection.textContent, /Steam/);
  assert.match(app.fields.stats.textContent, /3 items/);
  assert.ok(app.timer);
  const learned = JSON.parse(app.saved['infinity-explorer-learning-v1-0']);
  assert.ok(learned.length >= 1);
  assert.ok(learned.every(row => row[1] === 1 && row[2] === 1));
  app.context.infinityExplorer.close();
});

test('pauses on a server error without remembering the pair', async () => {
  const app = setup({ fail: true });
  await new Promise(setImmediate);
  assert.match(app.fields.status.textContent, /server HTTP/i);
  assert.equal(Object.keys(app.saved).length, 0);
  assert.equal(app.timer, null);
  app.context.infinityExplorer.close();
});


test('finds and crafts a known recipe using the current collection', async () => {
  const app = setup();
  await new Promise(setImmediate);
  app.context.infinityExplorer.pause();
  let requested;
  const originalFetch = app.context.fetch;
  app.context.fetch = async url => {
    if (new URL(url).hostname === 'neal.fun') return originalFetch(url);
    requested = new URL(url);
    return { ok: true, json: async () => ({ steps: [{ a: { id: 'Water' }, b: { id: 'Fire' }, result: { id: 'Steam' } }] }) };
  };
  app.fields.target.value = 'Steam';
  // Remove Steam produced by the initial automatic craft.
  app.context.IC.getItems().pop();
  await app.buttons.research.onclick();
  await new Promise(setImmediate);
  assert.equal(requested.hostname, 'infinibrowser.wiki');
  assert.equal(requested.searchParams.get('id'), 'Steam');
  assert.match(app.fields.status.textContent, /Found Steam/);
  assert.equal(app.requests.length, 2);
  app.context.infinityExplorer.close();
});

test('new discoveries ignores a target already in the collection', async () => {
  const app = setup();
  await new Promise(setImmediate);
  app.context.infinityExplorer.pause();
  app.fields.target.value = 'Steam';
  app.buttons.discoveries.click();
  await new Promise(setImmediate);
  assert.equal(app.requests.length, 2);
  app.context.infinityExplorer.close();
});

test('target hints match whole words rather than unrelated substrings', async () => {
  const app = setup();
  await new Promise(setImmediate);
  const relevance = app.context.__testRelevance;
  assert.equal(relevance('Caterpillar', 'Cat'), 0);
  assert.equal(relevance('Black Cat', 'Cat'), 1);
  assert.equal(relevance('Dragon Fire', 'Fire Dragon'), 1);
  assert.equal(relevance('Fire', 'Fire Dragon'), 0.5);
  app.context.infinityExplorer.close();
});

test('researches a related recipe when the target is unknown and crafts it first', async () => {
  const app = setup();
  await new Promise(setImmediate);
  app.context.infinityExplorer.pause();
  app.context.IC.getItems().pop();
  app.fields.target.value = 'Mythic';
  const original = app.context.fetch;
  const lookedUp = [];
  app.context.fetch = async value => {
    const url = new URL(value);
    if (url.hostname === 'neal.fun') return original(value);
    if (url.hostname === 'en.wikipedia.org') return { ok: true, json: async () => ({ query: { pages: [{ links: [{ title: 'Steam' }] }] } }) };
    const item = url.searchParams.get('id');
    lookedUp.push(item);
    return { ok: true, json: async () => ({ steps: item === 'Steam' ? [{ a: { id: 'Water' }, b: { id: 'Fire' }, result: { id: 'Steam' } }] : [] }) };
  };
  await app.buttons.research.onclick();
  await new Promise(setImmediate);
  assert.deepEqual(lookedUp, ['Mythic', 'Steam']);
  assert.match(app.fields.research.textContent, /related item Steam/);
  assert.equal(app.requests.length, 2);
  assert.ok(app.timer);
  app.timer();
  await new Promise(setImmediate);
  assert.ok(app.requests.length >= 3);
  assert.ok(app.fields.log.children.some(line => /Related item Steam is ready/.test(line.textContent)));
  app.context.infinityExplorer.close();
});


test('speed setting paces one craft at a time with a one-second minimum', async () => {
  const app = setup();
  app.fields.speed.value = '1000';
  await new Promise(setImmediate);
  assert.equal(app.wait, 1000);
  assert.equal(app.requests.length, 1);
  app.fields.speed.value = '1';
  app.timer();
  await new Promise(setImmediate);
  assert.equal(app.wait, 1000);
  assert.equal(app.requests.length, 2);
  app.context.infinityExplorer.close();
});


test('distinguishes new-to-you items from game-confirmed first discoveries', async () => {
  const ordinary = setup();
  await new Promise(setImmediate);
  assert.match(ordinary.fields.stats.textContent, /1 new to you · 0 confirmed first discoveries/);
  assert.doesNotMatch(ordinary.fields.log.children[0].textContent, /first discovery/);
  assert.deepEqual(JSON.parse(ordinary.saved['infinity-explorer-firsts-v1-0']), []);
  ordinary.context.infinityExplorer.close();
  const first = setup({ first: true });
  await new Promise(setImmediate);
  assert.match(first.fields.stats.textContent, /1 new to you · 1 confirmed first discoveries/);
  assert.match(first.fields.log.children[0].textContent, /first discovery/);
  assert.match(first.fields.firsts.textContent, /Steam/);
  const history = JSON.parse(first.saved['infinity-explorer-firsts-v1-0']);
  assert.equal(history.length, 1);
  assert.equal(history[0].result, 'Steam');
  assert.equal(history[0].a, first.requests[0][0]);
  assert.equal(history[0].b, first.requests[0][1]);
  const learned = JSON.parse(first.saved['infinity-explorer-learning-v1-0']);
  assert.ok(learned.every(row => row[3] === 1));
  first.context.infinityExplorer.close();
});


test('discovery mode favors specific multiword items and existing first discoveries over starters', async () => {
  const app = setup();
  await new Promise(setImmediate);
  const score = app.context.__testDiscoveryPotential;
  assert.ok(score({ text: 'Galactic Marshmallow Wizard' }) > score({ text: 'Fire' }));
  assert.ok(score({ text: 'Dragon', discovery: true }) > score({ text: 'Dragon' }));
  app.context.infinityExplorer.close();
});


test('dry-spell strategy favors less-used ingredients without claiming they are first discoveries', async () => {
  const app = setup();
  await new Promise(setImmediate);
  const bonus = app.context.__testExplorationBonus;
  const used = app.requests[0][0];
  assert.equal(bonus('Untried', 11), 0);
  assert.ok(bonus('Untried', 12) > bonus(used, 12));
  assert.match(app.fields.stats.textContent, /0 attempts since a new item/);
  app.timer();
  await new Promise(setImmediate);
  assert.match(app.fields.stats.textContent, /1 attempts since a new item/);
  app.context.infinityExplorer.close();
});


test('downloads confirmed first discovery history as JSON', async () => {
  const app = setup({ first: true });
  await new Promise(setImmediate);
  app.buttons.export.click();
  assert.equal(app.downloaded, 'infinite-craft-first-discoveries.json');
  const data = JSON.parse(await app.blob.text());
  assert.equal(data.firstDiscoveries[0].result, 'Steam');
  assert.equal(data.firstDiscoveries[0].a, app.requests[0][0]);
  app.context.infinityExplorer.close();
});


test('attempt limit pauses after an in-flight craft and can be raised to continue', async () => {
  const app = setup();
  app.fields.maxAttempts.value = '1';
  await new Promise(setImmediate);
  assert.match(app.fields.status.textContent, /attempt limit/);
  assert.equal(app.requests.length, 1);
  assert.equal(app.timer, null);
  app.fields.maxAttempts.value = '2';
  app.context.infinityExplorer.start();
  await new Promise(setImmediate);
  assert.equal(app.requests.length, 2);
  assert.match(app.fields.status.textContent, /attempt limit/);
  app.context.infinityExplorer.close();
});

test('exploration exclusions are respected without deleting game items', async () => {
  const app = setup();
  await new Promise(setImmediate);
  app.context.infinityExplorer.pause();
  app.fields.exclude.value = 'Water, Fire';
  app.context.infinityExplorer.start();
  await new Promise(setImmediate);
  assert.deepEqual(app.requests[1], ['Steam', 'Steam']);
  assert.ok(app.fields.collection.textContent.includes('Water'));
  app.context.infinityExplorer.close();
});

test('reset learning keeps remembered pairs and the game collection', async () => {
  const app = setup();
  await new Promise(setImmediate);
  app.buttons.resetLearning.click();
  assert.deepEqual(JSON.parse(app.saved['infinity-explorer-learning-v1-0']), []);
  assert.ok(JSON.parse(app.saved['infinity-explorer-pairs-v1-0']).length);
  assert.match(app.fields.collection.textContent, /Steam/);
  app.context.infinityExplorer.close();
});

test('new-item and first-discovery limits use separate counters', async () => {
  const newItem = setup();
  newItem.fields.maxNew.value = '1';
  await new Promise(setImmediate);
  assert.match(newItem.fields.status.textContent, /new-item limit/);
  newItem.context.infinityExplorer.close();
  const first = setup({ first: true });
  first.fields.maxFirst.value = '1';
  await new Promise(setImmediate);
  assert.match(first.fields.status.textContent, /first-discovery limit/);
  first.context.infinityExplorer.close();
});


test('dry attempt limit stops a dry streak', async () => {
  const app = setup();
  await new Promise(setImmediate);
  app.fields.maxDry.value = '1';
  app.timer();
  await new Promise(setImmediate);
  assert.match(app.fields.status.textContent, /dry-attempt limit/);
  app.context.infinityExplorer.close();
});

test('collection search filters displayed items and can export the full collection', async () => {
  const app = setup();
  await new Promise(setImmediate);
  app.fields.collectionSearch.value = 'steam';
  app.fields.collectionSearch.listeners.input();
  assert.match(app.fields.collection.textContent, /Steam/);
  assert.doesNotMatch(app.fields.collection.textContent, /Water/);
  app.buttons.exportCollection.click();
  assert.equal(app.downloaded, 'infinite-craft-collection.json');
  const data = JSON.parse(await app.blob.text());
  assert.ok(data.items.some(item => item.text === 'Water'));
  app.context.infinityExplorer.close();
});

test('goal and stop controls are saved separately per game save', async () => {
  const app = setup();
  await new Promise(setImmediate);
  app.fields.goal.value = 'first';
  app.fields.maxAttempts.value = '20';
  app.fields.goal.listeners.change();
  const saved = JSON.parse(app.saved['infinity-explorer-settings-v1-0']);
  assert.equal(saved.goal, 'first');
  assert.equal(saved.maxAttempts, '20');
  app.context.infinityExplorer.close();
});


test('one step crafts exactly one pair and pauses', async () => {
  const app = setup();
  await new Promise(setImmediate);
  app.context.infinityExplorer.pause();
  app.buttons.step.click();
  await new Promise(setImmediate);
  assert.equal(app.requests.length, 2);
  assert.match(app.fields.status.textContent, /One step complete/);
  assert.equal(app.timer, null);
  app.context.infinityExplorer.close();
});

test('pause after first discovery and export filtered session activity', async () => {
  const app = setup({ first: true });
  app.fields.firstAction.value = 'pause';
  await new Promise(setImmediate);
  assert.match(app.fields.status.textContent, /Paused after a confirmed first discovery/);
  app.fields.logFilter.value = 'first';
  app.fields.logFilter.listeners.change();
  assert.equal(app.fields.log.children.length, 1);
  app.buttons.exportLog.click();
  const data = JSON.parse(await app.blob.text());
  assert.equal(data.activity[0].kind, 'first');
  assert.equal(app.downloaded, 'infinite-craft-activity.json');
  app.context.infinityExplorer.close();
});


test('server 500 pauses immediately when the pause setting is selected', async () => {
  const app = setup({ fail: true, failCode: 500 });
  app.fields.serverErrorAction.value = 'pause';
  await new Promise(setImmediate);
  assert.match(app.fields.status.textContent, /Paused/);
  assert.equal(app.requests.length, 1);
  assert.equal(app.saved['infinity-explorer-pairs-v1-0'], undefined);
  app.context.infinityExplorer.close();
});

test('failed recipe and encyclopedia lookups still permit targeted exploration', async () => {
  const app = setup();
  await new Promise(setImmediate);
  app.context.infinityExplorer.pause();
  const original = app.context.fetch;
  app.context.fetch = async value => {
    if (new URL(value).hostname === 'neal.fun') return original(value);
    throw new Error('unavailable');
  };
  app.fields.target.value = 'Never Seen Before';
  await app.buttons.research.onclick();
  await new Promise(setImmediate);
  assert.match(app.fields.research.textContent, /Recipe service unavailable.*Exploring toward Never Seen Before/);
  assert.equal(app.requests.length, 2);
  app.context.infinityExplorer.close();
});


test('uncertainty bonus favors less-tested ingredients and is bounded', async () => {
  const app = setup();
  await new Promise(setImmediate);
  const bonus = app.context.__testConfidenceBonus;
  assert.ok(bonus(0, 100) > bonus(50, 100));
  assert.ok(bonus(0, 1e100) <= 0.8);
  app.context.infinityExplorer.close();
});

test('unconfirmed first-discovery status is not learned as a negative', async () => {
  const app = setup({ first: null });
  await new Promise(setImmediate);
  const rows = JSON.parse(app.saved['infinity-explorer-learning-v1-0']);
  assert.ok(rows.every(row => row[3] === 0 && row[4] === 0));
  assert.match(app.fields.stats.textContent, /0 confirmed first discoveries/);
  app.context.infinityExplorer.close();
});

test('research prioritizes linked directors and cast before general article links', async () => {
  const app = setup();
  await new Promise(setImmediate);
  app.context.infinityExplorer.pause();
  app.context.IC.getItems().pop();
  app.fields.target.value = 'Example Film';
  const original = app.context.fetch;
  const lookups = [];
  app.context.fetch = async value => {
    const url = new URL(value);
    if (url.hostname === 'neal.fun') return original(value);
    if (url.hostname === 'en.wikipedia.org') return { ok: true, json: async () => ({ query: { pages: [{ pageprops: { wikibase_item: 'Q10' }, links: [{ title: 'Unrelated Link' }] }] } }) };
    if (url.hostname === 'www.wikidata.org') {
      if (url.searchParams.get('props') === 'claims') return { ok: true, json: async () => ({ entities: { Q10: { claims: { P57: [{ mainsnak: { datavalue: { value: { id: 'Q20' } } } }], P161: [{ mainsnak: { datavalue: { value: { id: 'Q30' } } } }] } } } }) };
      return { ok: true, json: async () => ({ entities: { Q20: { labels: { en: { value: 'Steam' } } }, Q30: { labels: { en: { value: 'Actor Name' } } } } }) };
    }
    const name = url.searchParams.get('id');
    lookups.push(name);
    return { ok: true, json: async () => ({ steps: name === 'Steam' ? [{ a: { id: 'Water' }, b: { id: 'Fire' }, result: { id: 'Steam' } }] : [] }) };
  };
  await app.buttons.research.onclick();
  await new Promise(setImmediate);
  assert.deepEqual(lookups, ['Example Film', 'Steam']);
  assert.match(app.fields.research.textContent, /related item Steam/);
  assert.equal(app.requests.length, 2);
  app.context.infinityExplorer.close();
});

test('related research considers characters before extra cast and explains the connection', async () => {
  const app = setup();
  await new Promise(setImmediate);
  app.context.infinityExplorer.pause();
  app.context.IC.getItems().pop();
  app.fields.target.value = 'Example Story';
  const original = app.context.fetch;
  const lookups = [];
  app.context.fetch = async value => {
    const url = new URL(value);
    if (url.hostname === 'neal.fun') return original(value);
    if (url.hostname === 'en.wikipedia.org') return { ok: true, json: async () => ({ query: { pages: [{ pageprops: { wikibase_item: 'Q1' }, links: [] }] } }) };
    if (url.hostname === 'www.wikidata.org') {
      if (url.searchParams.get('props') === 'claims') return { ok: true, json: async () => ({ entities: { Q1: { claims: {
        P57: [{ mainsnak: { datavalue: { value: { id: 'Q2' } } } }],
        P161: [{ mainsnak: { datavalue: { value: { id: 'Q3' } } } }, { mainsnak: { datavalue: { value: { id: 'Q4' } } } }],
        P674: [{ mainsnak: { datavalue: { value: { id: 'Q5' } } } }],
      } } } }) };
      assert.equal(url.searchParams.get('ids'), 'Q2|Q3|Q5');
      return { ok: true, json: async () => ({ entities: { Q2: { labels: { en: { value: 'Director' } } }, Q3: { labels: { en: { value: 'Actor' } } }, Q5: { labels: { en: { value: 'Steam' } } } } }) };
    }
    const name = url.searchParams.get('id'); lookups.push(name);
    return { ok: true, json: async () => ({ steps: name === 'Steam' ? [{ a: { id: 'Water' }, b: { id: 'Fire' }, result: { id: 'Steam' } }] : [] }) };
  };
  await app.buttons.research.onclick();
  await new Promise(setImmediate);
  assert.deepEqual(lookups, ['Example Story', 'Director', 'Actor', 'Steam']);
  assert.match(app.fields.research.textContent, /Steam \(character\)/);
  app.context.infinityExplorer.close();
});

test('finds a similar named item, crafts it, then combines that item', async () => {
  const app = setup();
  await new Promise(setImmediate);
  app.context.infinityExplorer.pause();
  app.fields.target.value = 'Dragon Ultra';
  const original = app.context.fetch;
  const searched = [];
  app.context.fetch = async value => {
    const url = new URL(value);
    if (url.hostname === 'neal.fun') return original(value);
    if (url.hostname === 'en.wikipedia.org') {
      const body = url.searchParams.get('list') === 'search' ? { query: { search: [{ title: 'Banana' }, { title: 'Dragon' }] } } : { query: { pages: [{ links: [] }] } };
      return { ok: true, json: async () => body };
    }
    const name = url.searchParams.get('id'); searched.push(name);
    return { ok: true, json: async () => ({ steps: name === 'Dragon' ? [{ a: { id: 'Water' }, b: { id: 'Fire' }, result: { id: 'Dragon' } }] : [] }) };
  };
  app.context.IC.craft = async (a, b) => {
    app.requests.push([a, b]);
    const name = app.requests.length === 2 ? 'Dragon' : 'Dragon Wave';
    const item = { id: 10 + app.requests.length, text: name, emoji: '', recipes: [] };
    app.context.IC.getItems().push(item);
    return item;
  };
  await app.buttons.research.onclick();
  await new Promise(setImmediate);
  assert.deepEqual(searched, ['Dragon Ultra', 'Dragon']);
  assert.match(app.fields.research.textContent, /Dragon \(similar name\)/);
  app.timer();
  await new Promise(setImmediate);
  assert.equal(app.requests[2][0], 'Dragon');
  app.context.infinityExplorer.close();
});

test('target exploration first combines owned ingredients matching different target words', async () => {
  const app = setup();
  await new Promise(setImmediate);
  app.context.infinityExplorer.pause();
  app.context.IC.getItems().push({ id: 41, text: 'Dragon', emoji: '', recipes: [] }, { id: 42, text: 'Wizard', emoji: '', recipes: [] });
  app.fields.target.value = 'Dragon Wizard';
  const original = app.context.fetch;
  app.context.fetch = async value => {
    if (new URL(value).hostname === 'neal.fun') return original(value);
    throw new Error('research offline');
  };
  await app.buttons.research.onclick();
  await new Promise(setImmediate);
  assert.deepEqual([...app.requests[1]].sort(), ['Dragon', 'Wizard']);
  app.context.infinityExplorer.close();
});


test('games research focus prioritizes developer and platform relationships', async () => {
  const app = setup();
  await new Promise(setImmediate);
  app.context.infinityExplorer.pause();
  app.context.IC.getItems().pop();
  app.fields.target.value = 'Example Game';
  app.fields.researchFocus.value = 'games';
  const original = app.context.fetch;
  const lookups = [];
  app.context.fetch = async value => {
    const url = new URL(value);
    if (url.hostname === 'neal.fun') return original(value);
    if (url.hostname === 'en.wikipedia.org') return { ok: true, json: async () => ({ query: { pages: [{ pageprops: { wikibase_item: 'Q1' }, links: [] }] } }) };
    if (url.hostname === 'www.wikidata.org') {
      if (url.searchParams.get('props') === 'claims') return { ok: true, json: async () => ({ entities: { Q1: { claims: {
        P57: [{ mainsnak: { datavalue: { value: { id: 'Q2' } } } }],
        P178: [{ mainsnak: { datavalue: { value: { id: 'Q3' } } } }],
        P400: [{ mainsnak: { datavalue: { value: { id: 'Q4' } } } }],
      } } } }) };
      assert.equal(url.searchParams.get('ids'), 'Q3|Q4|Q2');
      return { ok: true, json: async () => ({ entities: { Q2: { labels: { en: { value: 'Director' } } }, Q3: { labels: { en: { value: 'Steam' } } }, Q4: { labels: { en: { value: 'Console' } } } } }) };
    }
    const name = url.searchParams.get('id'); lookups.push(name);
    return { ok: true, json: async () => ({ steps: name === 'Steam' ? [{ a: { id: 'Water' }, b: { id: 'Fire' }, result: { id: 'Steam' } }] : [] }) };
  };
  await app.buttons.research.onclick();
  await new Promise(setImmediate);
  assert.deepEqual(lookups, ['Example Game', 'Steam']);
  assert.match(app.fields.research.textContent, /Steam \(developer\)/);
  app.context.infinityExplorer.close();
});


test('supports 100 additional unique Wikidata relationship hints', () => {
  const block = script.split('const catalog = [')[1].split('const preferred')[0];
  const ids = [...block.matchAll(/\['(P[0-9]+)'/g)].map(match => match[1]);
  assert.equal(ids.length, 142);
  assert.equal(new Set(ids).size, 142);
  for (const id of ['P408', 'P404', 'P264', 'P186', 'P54']) assert.ok(ids.includes(id));
});

test('research depth bounds recipe lookups and includes later hints', async () => {
  const app = setup();
  await new Promise(setImmediate);
  app.context.infinityExplorer.pause();
  app.fields.target.value = 'Example Story';
  app.fields.researchDepth.value = '5';
  const original = app.context.fetch;
  const lookups = [];
  app.context.fetch = async value => {
    const url = new URL(value);
    if (url.hostname === 'neal.fun') return original(value);
    if (url.hostname === 'en.wikipedia.org') return { ok: true, json: async () => ({ query: { pages: [{ links: ['Alpha','Bravo','Charlie','Delta','Echo','Foxtrot'].map(title => ({ title })) }] } }) };
    lookups.push(url.searchParams.get('id'));
    return { ok: true, json: async () => ({ steps: [] }) };
  };
  await app.buttons.research.onclick();
  await new Promise(setImmediate);
  assert.deepEqual(lookups, ['Example Story', 'Alpha', 'Bravo', 'Charlie', 'Delta', 'Echo']);
  app.context.infinityExplorer.close();
});


test('server 500 tries another pair, cools down once, then pauses if errors persist', async () => {
  const app = setup({ fail: true, failCode: 500 });
  await new Promise(setImmediate);
  assert.match(app.fields.status.textContent, /Trying another pair/);
  assert.equal(app.wait, 1000);
  assert.equal(app.saved['infinity-explorer-pairs-v1-0'], undefined);
  app.timer(); await new Promise(setImmediate);
  assert.notDeepEqual([...app.requests[1]].sort(), [...app.requests[0]].sort());
  assert.match(app.fields.status.textContent, /Cooling down for 60 seconds/);
  assert.equal(app.wait, 60000);
  app.timer(); await new Promise(setImmediate);
  assert.match(app.fields.status.textContent, /Paused/);
  assert.equal(app.requests.length, 3);
  assert.equal(app.saved['infinity-explorer-pairs-v1-0'], undefined);
  app.context.infinityExplorer.close();
});

test('uses a close item already owned even when research services are unavailable', async () => {
  const app = setup();
  await new Promise(setImmediate);
  app.context.infinityExplorer.pause();
  app.context.IC.getItems().push({ id: 41, text: 'Dragon', emoji: '', recipes: [] });
  app.fields.target.value = 'Dragon Ultra';
  const original = app.context.fetch;
  app.context.fetch = async value => {
    if (new URL(value).hostname === 'neal.fun') return original(value);
    throw new Error('research unavailable');
  };
  await app.buttons.research.onclick();
  await new Promise(setImmediate);
  assert.match(app.fields.research.textContent, /Combining Dragon, a close item you already have/);
  assert.equal(app.requests[1][0], 'Dragon');
  app.context.infinityExplorer.close();
});

test('uses an owned longer name containing the target to try for the exact word', async () => {
  const app = setup();
  await new Promise(setImmediate);
  app.context.infinityExplorer.pause();
  app.context.IC.getItems().push({ id: 50, text: 'Super Mario', emoji: '', recipes: [] });
  app.fields.target.value = 'Mario';
  const original = app.context.fetch;
  app.context.fetch = async value => {
    if (new URL(value).hostname === 'neal.fun') return original(value);
    throw new Error('offline');
  };
  app.context.IC.craft = async (a, b) => {
    app.requests.push([a, b]);
    const item = { id: 51, text: 'Mario', emoji: '', recipes: [] };
    app.context.IC.getItems().push(item);
    return item;
  };
  await app.buttons.research.onclick();
  await new Promise(setImmediate);
  assert.equal(app.requests[1][0], 'Super Mario');
  assert.match(app.fields.status.textContent, /Found Mario/);
  app.context.infinityExplorer.close();
});

test('moves to a result containing fewer extra words before trying again', async () => {
  const app = setup();
  await new Promise(setImmediate);
  app.context.infinityExplorer.pause();
  app.context.IC.getItems().push({ id: 50, text: 'Super Mario Plus', emoji: '', recipes: [] });
  app.fields.target.value = 'Mario';
  const original = app.context.fetch;
  app.context.fetch = async value => {
    if (new URL(value).hostname === 'neal.fun') return original(value);
    throw new Error('offline');
  };
  app.context.IC.craft = async (a, b) => {
    app.requests.push([a, b]);
    const name = app.requests.length === 2 ? 'Super Mario' : 'Mario Deluxe';
    const item = { id: 51 + app.requests.length, text: name, emoji: '', recipes: [] };
    app.context.IC.getItems().push(item);
    return item;
  };
  await app.buttons.research.onclick();
  await new Promise(setImmediate);
  assert.equal(app.requests[1][0], 'Super Mario Plus');
  app.timer(); await new Promise(setImmediate);
  assert.equal(app.requests[2][0], 'Super Mario');
  app.context.infinityExplorer.close();
});

test('finds even short target words inside whole words, not unrelated substrings', async () => {
  const app = setup();
  await new Promise(setImmediate);
  app.context.infinityExplorer.pause();
  app.context.IC.getItems().push({ id: 60, text: 'Caterpillar', emoji: '', recipes: [] }, { id: 61, text: 'Super Cat', emoji: '', recipes: [] });
  app.fields.target.value = 'Cat';
  const original = app.context.fetch;
  app.context.fetch = async value => { if (new URL(value).hostname === 'neal.fun') return original(value); throw new Error('offline'); };
  await app.buttons.research.onclick();
  await new Promise(setImmediate);
  assert.equal(app.requests[1][0], 'Super Cat');
  app.context.infinityExplorer.close();
});

test('a target recipe server 500 switches to alternatives without losing the target', async () => {
  const app = setup({ fail: true, failCode: 500 });
  app.context.infinityExplorer.pause();
  await new Promise(setImmediate);
  const original = app.context.fetch;
  app.context.fetch = async url => {
    if (new URL(url).hostname === 'neal.fun') return original(url);
    return { ok: true, json: async () => ({ steps: [{ a: { id: 'Water' }, b: { id: 'Fire' }, result: { id: 'Spider-Man: Brand New Day' } }] }) };
  };
  app.fields.target.value = 'Spider-Man: Brand New Day';
  await app.buttons.research.onclick();
  await new Promise(setImmediate);
  assert.match(app.fields.status.textContent, /Recipe step failed; searching alternatives for Spider-Man: Brand New Day/);
  assert.equal(app.wait, 1000);
  assert.equal(app.saved['infinity-explorer-pairs-v1-0'], undefined);
  const failed = app.requests[1];
  app.timer(); await new Promise(setImmediate);
  assert.notDeepEqual([...app.requests[2]].sort(), [...failed].sort());
  assert.match(app.fields.status.textContent, /Cooling down for 60 seconds/);
  app.timer(); await new Promise(setImmediate);
  assert.match(app.fields.status.textContent, /Paused/);
  assert.equal(app.fields.target.value, 'Spider-Man: Brand New Day');
  app.context.infinityExplorer.close();
});

test('target-specific server errors record the actual pair without recording a craft', async () => {
  const app = setup({ fail: true, failCode: 500 });
  app.context.infinityExplorer.pause();
  await new Promise(setImmediate);
  const original = app.context.fetch;
  app.context.fetch = async url => {
    if (new URL(url).hostname === 'neal.fun') return original(url);
    return { ok: true, json: async () => ({ steps: [{ a: { id: 'Water' }, b: { id: 'Fire' }, result: { id: 'Spider-Man: Brand New Day' } }] }) };
  };
  app.fields.target.value = 'Spider-Man: Brand New Day';
  await app.buttons.research.onclick();
  await new Promise(setImmediate);
  assert.match(app.fields.status.textContent, /HTTP 500 for Water \+ Fire/);
  app.fields.logFilter.value = 'error';
  app.fields.logFilter.listeners.change();
  assert.ok(app.fields.log.children.some(line => /Water \+ Fire.*Spider-Man: Brand New Day.*No result was recorded/.test(line.textContent)));
  assert.equal(app.saved['infinity-explorer-pairs-v1-0'], undefined);
  app.context.infinityExplorer.close();
});

test('other craft errors skip a pair but rate-limit and access errors pause', async () => {
  for (const status of [400, 404]) {
    const app = setup({ fail: true, failCode: status });
    await new Promise(setImmediate);
    assert.match(app.fields.status.textContent, /Trying another pair/);
    assert.equal(app.saved['infinity-explorer-pairs-v1-0'], undefined);
    app.context.infinityExplorer.close();
  }
  for (const status of [401, 403, 429]) {
    const app = setup({ fail: true, failCode: status });
    await new Promise(setImmediate);
    assert.match(app.fields.status.textContent, /Paused/);
    assert.equal(app.requests.length, 1);
    app.context.infinityExplorer.close();
  }
});

test('an unconfirmed craft exception is skipped without treating it as Nothing', async () => {
  const app = setup();
  await new Promise(setImmediate);
  app.context.infinityExplorer.pause();
  const originalCount = JSON.parse(app.saved['infinity-explorer-pairs-v1-0']).length;
  app.context.IC.craft = async (a, b) => { app.requests.push([a, b]); throw new Error('temporary failure'); };
  app.context.infinityExplorer.start();
  await new Promise(setImmediate);
  assert.match(app.fields.status.textContent, /Craft error.*Trying another pair/);
  assert.equal(JSON.parse(app.saved['infinity-explorer-pairs-v1-0']).length, originalCount);
  app.context.infinityExplorer.close();
});


test('all-pairs target mode covers every unordered pair without repeats', async () => {
  const app = setup();
  await new Promise(setImmediate);
  app.context.infinityExplorer.pause();
  app.fields.targetMode.value = 'all';
  app.fields.target.value = 'Unobtainable Example';
  const original = app.context.fetch;
  app.context.fetch = async value => { if (new URL(value).hostname === 'neal.fun') return original(value); throw new Error('offline'); };
  app.context.IC.craft = async (a, b) => { app.requests.push([a, b]); return app.context.IC.getItems().find(i => i.text === 'Steam'); };
  await app.buttons.research.onclick();
  for (let n = 0; n < 10; n++) {
    await new Promise(setImmediate);
    if (!app.timer) break;
    const next = app.timer;
    next();
  }
  await new Promise(setImmediate);
  const keys = app.requests.map(pair => JSON.stringify([...pair].sort()));
  assert.equal(new Set(keys).size, 6);
  assert.equal(keys.length, 6);
  assert.match(app.fields.status.textContent, /All allowed pairs/);
  app.context.infinityExplorer.close();
});


test('round-robin generator includes every unordered pair including self-pairs', async () => {
  const app = setup();
  await new Promise(setImmediate);
  for (let n = 1; n <= 8; n++) {
    const names = Array.from({ length: n }, (_, i) => String(i));
    const pairs = [...app.context.__testPairRounds(names)];
    const keys = pairs.map(pair => JSON.stringify([...pair].sort()));
    assert.equal(keys.length, n * (n + 1) / 2);
    assert.equal(new Set(keys).size, keys.length);
  }
  app.context.infinityExplorer.close();
});


test('unresponsive research times out and target exploration still starts', async () => {
  const app = setup();
  await new Promise(setImmediate);
  app.context.infinityExplorer.pause();
  app.fields.target.value = 'Unseen Target';
  const original = app.context.fetch;
  let signal;
  app.context.fetch = async (value, options) => {
    if (new URL(value).hostname === 'neal.fun') return original(value);
    signal = options.signal;
    return new Promise(() => {});
  };
  const pending = app.buttons.research.onclick();
  app.advance(12000);
  app.timer();
  await pending;
  await new Promise(setImmediate);
  assert.equal(signal.aborted, true);
  assert.match(app.fields.research.textContent, /Exploring toward Unseen Target/);
  assert.equal(app.requests.length, 2);
  app.context.infinityExplorer.close();
});

test('outdated recipe result continues searching for the original target', async () => {
  const app = setup();
  await new Promise(setImmediate);
  app.context.infinityExplorer.pause();
  const original = app.context.fetch;
  app.context.fetch = async value => {
    if (new URL(value).hostname === 'neal.fun') return original(value);
    return { ok: true, json: async () => ({ steps: [{ a: { id: 'Water' }, b: { id: 'Fire' }, result: { id: 'Unseen Target' } }] }) };
  };
  app.fields.target.value = 'Unseen Target';
  await app.buttons.research.onclick();
  await new Promise(setImmediate);
  assert.match(app.fields.status.textContent, /Recipe differed; continuing to search for Unseen Target/);
  assert.ok(app.timer);
  app.context.infinityExplorer.close();
});

test('Spider-Man Brand New Day looks up and crafts multiple Marvel-related recipes', async () => {
  const app = setup();
  await new Promise(setImmediate);
  app.context.infinityExplorer.pause();
  app.context.IC.getItems().pop();
  app.fields.target.value = 'Spider-Man: Brand New Day';
  const lookedUp = [];
  app.context.fetch = async value => {
    const url = new URL(value);
    if (url.hostname === 'infinibrowser.wiki') {
      const name = url.searchParams.get('id');
      lookedUp.push(name);
      const steps = name === 'Spider-Man' ? [{ a: { id: 'Water' }, b: { id: 'Fire' }, result: { id: name } }] :
        name === 'Marvel' ? [{ a: { id: 'Water' }, b: { id: 'Spider-Man' }, result: { id: name } }] : [];
      return { ok: true, json: async () => ({ steps }) };
    }
    return { ok: true, json: async () => ({ query: { pages: [{}], search: [] } }) };
  };
  app.context.IC.craft = async (a, b) => {
    app.requests.push([a, b]);
    const name = a === 'Spider-Man' || b === 'Spider-Man' ? 'Marvel' : 'Spider-Man';
    const item = { id: Math.random(), text: name, recipes: [] };
    app.context.IC.getItems().push(item);
    return item;
  };
  await app.buttons.research.onclick();
  await new Promise(setImmediate);
  assert.ok(lookedUp.includes('Spider-Man: No Way Home'));
  assert.ok(lookedUp.includes('Avengers: Endgame'));
  assert.match(app.fields.research.textContent, /1 more related recipes queued/);
  assert.ok(app.context.IC.getItems().some(item => item.text === 'Spider-Man'));
  app.timer(); await new Promise(setImmediate);
  app.timer(); await new Promise(setImmediate);
  assert.ok(app.context.IC.getItems().some(item => item.text === 'Marvel'));
  assert.ok(app.fields.log.children.some(line => /related recipe for Marvel/.test(line.textContent)));
  app.context.infinityExplorer.close();
});

test('Spider-Man target still explores when Marvel research is unavailable', async () => {
  const app = setup();
  await new Promise(setImmediate);
  app.context.infinityExplorer.pause();
  app.fields.target.value = 'Spider-Man: Brand New Day';
  const original = app.context.fetch;
  app.context.fetch = async value => {
    if (new URL(value).hostname === 'neal.fun') return original(value);
    throw new Error('offline');
  };
  await app.buttons.research.onclick();
  await new Promise(setImmediate);
  assert.match(app.fields.research.textContent, /Exploring toward Spider-Man: Brand New Day/);
  assert.equal(app.requests.length, 2);
  app.context.infinityExplorer.close();
});

test('Spider-Man target interleaves thematic pairs with the complete pair sweep', async () => {
  const app = setup();
  await new Promise(setImmediate);
  app.context.infinityExplorer.pause();
  app.fields.targetMode.value = 'all';
  app.fields.target.value = 'Spider-Man: Brand New Day';
  const items = app.context.IC.getItems();
  for (const name of ['Spider-Man', 'Brand New Day', 'Marvel', 'Iron Man', 'Spiderweb']) {
    items.push({ id: items.length + 10, text: name, recipes: [] });
  }
  const original = app.context.fetch;
  app.context.fetch = async value => {
    if (new URL(value).hostname === 'neal.fun') return original(value);
    throw new Error('offline');
  };
  app.context.IC.craft = async (a, b) => { app.requests.push([a, b]); return items[0]; };
  await app.buttons.research.onclick();
  await new Promise(setImmediate);
  const relatedNames = new Set(['Spider-Man', 'Brand New Day', 'Marvel', 'Iron Man']);
  assert.ok(app.requests[1].every(name => relatedNames.has(name)));
  assert.notEqual(app.requests[1][0], app.requests[1][1]);
  app.timer(); await new Promise(setImmediate);
  app.timer(); await new Promise(setImmediate);
  assert.ok(app.requests.slice(2, 4).every(pair => pair[0] === pair[1]), 'full sweep continues on the next two turns');
  assert.equal(new Set(app.requests.map(pair => JSON.stringify([...pair].sort()))).size, app.requests.length);
  app.context.infinityExplorer.close();
});

test('Spider-Man title variants are researched without changing the exact target', async () => {
  const app = setup();
  await new Promise(setImmediate);
  app.context.infinityExplorer.pause();
  app.fields.target.value = 'Spider-Man: Brand New Day';
  const lookups = [];
  const original = app.context.fetch;
  app.context.fetch = async value => {
    const url = new URL(value);
    if (url.hostname === 'neal.fun') return original(value);
    if (url.hostname === 'infinibrowser.wiki') {
      lookups.push(url.searchParams.get('id'));
      return { ok: true, json: async () => ({ steps: [] }) };
    }
    return { ok: true, json: async () => ({ query: { pages: [{}], search: [] } }) };
  };
  await app.buttons.research.onclick();
  await new Promise(setImmediate);
  for (const name of ['Brand New Day', 'New Day', 'Spider-Man 4', 'Spider-Man Brand New Day']) assert.ok(lookups.includes(name));
  assert.match(app.fields.research.textContent, /Spider-Man: Brand New Day/);
  app.context.infinityExplorer.close();
});

test('Spider-Man clue matching does not mistake an unrelated partial title for a clue', async () => {
  const app = setup();
  await new Promise(setImmediate);
  app.context.infinityExplorer.pause();
  app.fields.targetMode.value = 'all';
  app.fields.target.value = 'Spider-Man: Brand New Day';
  const items = app.context.IC.getItems();
  for (const name of ['Spider-Man', 'New Zealand', 'Spiderweb']) items.push({ id: items.length + 10, text: name, recipes: [] });
  const original = app.context.fetch;
  app.context.fetch = async value => {
    if (new URL(value).hostname === 'neal.fun') return original(value);
    throw new Error('offline');
  };
  app.context.IC.craft = async (a, b) => { app.requests.push([a, b]); return items[0]; };
  await app.buttons.research.onclick();
  await new Promise(setImmediate);
  assert.equal(app.requests[1][0], app.requests[1][1], 'no thematic pair exists, so use the complete sweep');
  app.context.infinityExplorer.close();
});

test('missing ingredients in a Marvel recipe do not prevent later queued recipes', async () => {
  const app = setup();
  await new Promise(setImmediate);
  app.context.infinityExplorer.pause();
  app.fields.target.value = 'Spider-Man: Brand New Day';
  const original = app.context.fetch;
  app.context.fetch = async value => {
    const url = new URL(value);
    if (url.hostname === 'neal.fun') return original(value);
    if (url.hostname !== 'infinibrowser.wiki') return { ok: true, json: async () => ({ query: { pages: [{}], search: [] } }) };
    const name = url.searchParams.get('id');
    const steps = name === 'Spider-Man' ? [{ a: { id: 'Missing Ingredient' }, b: { id: 'Water' }, result: { id: name } }] :
      name === 'Brand New Day' ? [{ a: { id: 'Water' }, b: { id: 'Fire' }, result: { id: name } }] : [];
    return { ok: true, json: async () => ({ steps }) };
  };
  const items = app.context.IC.getItems();
  app.context.IC.craft = async (a, b) => {
    app.requests.push([a, b]);
    const result = { id: 20, text: 'Brand New Day', recipes: [] };
    items.push(result); return result;
  };
  await app.buttons.research.onclick();
  await new Promise(setImmediate);
  assert.ok(items.some(item => item.text === 'Brand New Day'));
  assert.ok(app.fields.log.children.some(line => /Missing Ingredient/.test(line.textContent)));
  assert.ok(app.fields.log.children.some(line => /related recipe for Brand New Day/.test(line.textContent)));
  app.context.infinityExplorer.close();
});

test('dedicated Spider-Man button sets the target and starts research and exploration', async () => {
  const app = setup();
  await new Promise(setImmediate);
  app.context.infinityExplorer.pause();
  app.fields.target.value = 'Old target';
  app.fields.targetMode.value = 'all';
  const lookups = [];
  const original = app.context.fetch;
  app.context.fetch = async value => {
    const url = new URL(value);
    if (url.hostname === 'neal.fun') return original(value);
    if (url.hostname === 'infinibrowser.wiki') lookups.push(url.searchParams.get('id'));
    throw new Error('offline');
  };
  app.buttons.spider.click();
  await new Promise(setImmediate);
  assert.match(script, /data-action="spider"[^>]*>Spider-Man: Brand New Day/);
  assert.equal(app.fields.target.value, 'Spider-Man: Brand New Day');
  assert.equal(lookups[0], 'Spider-Man: Brand New Day');
  assert.match(app.fields.research.textContent, /Exploring toward Spider-Man: Brand New Day/);
  assert.equal(app.fields.targetMode.value, 'all');
  assert.equal(app.requests.length, 2);
  app.context.infinityExplorer.close();
});

test('dedicated button waits for an in-flight craft before switching targets', async () => {
  const app = setup();
  await new Promise(setImmediate);
  app.context.infinityExplorer.pause();
  let finish;
  const items = app.context.IC.getItems();
  app.context.IC.craft = async (a, b) => {
    app.requests.push([a, b]);
    if (!finish) return new Promise(resolve => { finish = resolve; });
    return items[0];
  };
  const original = app.context.fetch;
  app.context.fetch = async value => {
    if (new URL(value).hostname === 'neal.fun') return original(value);
    throw new Error('offline');
  };
  app.fields.target.value = 'Old target';
  app.context.infinityExplorer.start();
  assert.ok(finish);
  app.buttons.spider.click();
  assert.equal(app.fields.target.value, 'Old target');
  assert.match(app.fields.research.textContent, /queued/);
  finish(items[0]);
  await new Promise(setImmediate);
  await new Promise(setImmediate);
  assert.equal(app.fields.target.value, 'Spider-Man: Brand New Day');
  assert.match(app.fields.research.textContent, /Exploring toward Spider-Man: Brand New Day/);
  assert.equal(app.requests.length, 3);
  app.context.infinityExplorer.close();
});

test('a queued Spider-Man search can be cancelled while a craft finishes', async () => {
  const app = setup();
  await new Promise(setImmediate);
  app.context.infinityExplorer.pause();
  let finish;
  const items = app.context.IC.getItems();
  app.context.IC.craft = async () => new Promise(resolve => { finish = resolve; });
  app.fields.target.value = 'Old target';
  app.context.infinityExplorer.start();
  app.buttons.spider.click();
  app.buttons.toggle.click();
  assert.match(app.fields.status.textContent, /cancelled/);
  finish(items[0]);
  await new Promise(setImmediate);
  assert.equal(app.fields.target.value, 'Old target');
  assert.equal(app.timer, null);
  app.context.infinityExplorer.close();
});

test('dedicated button replaces an unfinished lookup without the old result taking over', async () => {
  const app = setup();
  await new Promise(setImmediate);
  app.context.infinityExplorer.pause();
  let finishOld;
  const original = app.context.fetch;
  app.context.fetch = async value => {
    const url = new URL(value);
    if (url.hostname === 'neal.fun') return original(value);
    if (url.hostname === 'infinibrowser.wiki' && url.searchParams.get('id') === 'Old target') {
      return new Promise(resolve => { finishOld = resolve; });
    }
    throw new Error('offline');
  };
  app.fields.target.value = 'Old target';
  const oldLookup = app.buttons.research.onclick();
  assert.ok(finishOld);
  app.buttons.spider.click();
  await new Promise(setImmediate);
  assert.equal(app.fields.target.value, 'Spider-Man: Brand New Day');
  assert.match(app.fields.research.textContent, /Exploring toward Spider-Man: Brand New Day/);
  finishOld({ ok: true, json: async () => ({ steps: [] }) });
  await oldLookup;
  assert.match(app.fields.research.textContent, /Exploring toward Spider-Man: Brand New Day/);
  app.context.infinityExplorer.close();
});

test('Spider-Man search continues beyond the first twenty related recipes and crafts a later one', async () => {
  const app = setup();
  await new Promise(setImmediate);
  app.context.infinityExplorer.pause();
  app.fields.targetMode.value = 'all';
  app.fields.target.value = 'Spider-Man: Brand New Day';
  const items = app.context.IC.getItems();
  const lookedUp = [];
  const original = app.context.fetch;
  let lateName = null;
  app.context.fetch = async value => {
    const url = new URL(value);
    if (url.hostname === 'neal.fun') return original(value);
    if (url.hostname !== 'infinibrowser.wiki') return { ok: true, json: async () => ({ query: { pages: [{}], search: [] } }) };
    const name = url.searchParams.get('id');
    lookedUp.push(name);
    if (lookedUp.length === 22) {
      lateName = name;
      return { ok: true, json: async () => ({ steps: [{ a: { id: 'Water' }, b: { id: 'Fire' }, result: { id: name } }] }) };
    }
    return { ok: true, json: async () => ({ steps: [] }) };
  };
  app.context.IC.craft = async (a, b) => {
    app.requests.push([a, b]);
    if (lateName) { const item = { id: 99, text: lateName, recipes: [] }; items.push(item); return item; }
    return items[0];
  };
  await app.buttons.research.onclick();
  await new Promise(setImmediate);
  assert.equal(lookedUp.length, 21); // target and first 20 hints
  for (let i = 0; i < 12 && !lateName; i++) {
    assert.ok(app.timer); app.timer(); await new Promise(setImmediate);
  }
  assert.ok(lateName, 'lookup continues after the first batch');
  assert.ok(app.timer); app.timer(); await new Promise(setImmediate);
  assert.ok(items.some(item => item.text === lateName), 'later related recipe was crafted');
  assert.ok(app.fields.log.children.some(line => line.textContent.includes(`Found a related recipe for ${lateName}`)));
  app.context.infinityExplorer.close();
});

test('rate-limited related research cools down instead of making repeated requests', async () => {
  const app = setup();
  await new Promise(setImmediate);
  app.context.infinityExplorer.pause();
  app.fields.targetMode.value = 'all';
  app.fields.target.value = 'Spider-Man: Brand New Day';
  const items = app.context.IC.getItems();
  let requests = 0;
  const original = app.context.fetch;
  app.context.fetch = async value => {
    const url = new URL(value);
    if (url.hostname === 'neal.fun') return original(value);
    if (url.hostname === 'infinibrowser.wiki') { requests++; return { ok: false, status: 429 }; }
    throw new Error('offline');
  };
  app.context.IC.craft = async (a, b) => { app.requests.push([a, b]); return items[0]; };
  await app.buttons.research.onclick();
  await new Promise(setImmediate);
  for (let i = 0; i < 2; i++) { assert.ok(app.timer); app.timer(); await new Promise(setImmediate); }
  assert.equal(requests, 1);
  app.advance(300000);
  assert.ok(app.timer); app.timer(); await new Promise(setImmediate);
  assert.equal(requests, 2);
  app.context.infinityExplorer.close();
});

test('research continues through the related list when collection pairs are exhausted', async () => {
  const app = setup();
  await new Promise(setImmediate);
  app.context.infinityExplorer.pause();
  app.fields.targetMode.value = 'all';
  app.fields.target.value = 'Spider-Man: Brand New Day';
  const items = app.context.IC.getItems();
  items.pop();
  let requests = 0;
  const original = app.context.fetch;
  app.context.fetch = async value => {
    const url = new URL(value);
    if (url.hostname === 'neal.fun') return original(value);
    if (url.hostname === 'infinibrowser.wiki') { requests++; return { ok: true, json: async () => ({ steps: [] }) }; }
    return { ok: true, json: async () => ({ query: { pages: [{}], search: [] } }) };
  };
  app.context.IC.craft = async (a, b) => { app.requests.push([a, b]); return items[0]; };
  await app.buttons.research.onclick();
  await new Promise(setImmediate);
  for (let i = 0; i < 8; i++) { assert.ok(app.timer); app.timer(); await new Promise(setImmediate); }
  assert.ok(requests > 21, 'related lookups continue after all pairs are tried');
  app.context.infinityExplorer.close();
});

test('pausing while related research is in flight discards the result until restarted', async () => {
  const app = setup();
  await new Promise(setImmediate);
  app.context.infinityExplorer.pause();
  app.fields.targetMode.value = 'all';
  app.fields.target.value = 'Spider-Man: Brand New Day';
  const items = app.context.IC.getItems();
  let requests = 0, finish;
  const original = app.context.fetch;
  app.context.fetch = async value => {
    const url = new URL(value);
    if (url.hostname === 'neal.fun') return original(value);
    if (url.hostname === 'infinibrowser.wiki') {
      requests++;
      if (requests === 22) return new Promise(resolve => { finish = resolve; });
      return { ok: true, json: async () => ({ steps: [] }) };
    }
    return { ok: true, json: async () => ({ query: { pages: [{}], search: [] } }) };
  };
  app.context.IC.craft = async (a, b) => { app.requests.push([a, b]); return items[0]; };
  await app.buttons.research.onclick();
  await new Promise(setImmediate);
  for (let i = 0; i < 8 && !finish; i++) { assert.ok(app.timer); app.timer(); await new Promise(setImmediate); }
  assert.ok(finish);
  app.context.infinityExplorer.pause();
  const craftsBefore = app.requests.length;
  finish({ ok: true, json: async () => ({ steps: [{ a: { id: 'Water' }, b: { id: 'Fire' }, result: { id: 'Unused' } }] }) });
  await new Promise(setImmediate);
  assert.equal(app.requests.length, craftsBefore);
  assert.equal(app.timer, null);
  assert.doesNotMatch(app.fields.log.children.map(line => line.textContent).join('\n'), /Found a related recipe for/);
  app.context.infinityExplorer.close();
});

test('Spider-Man research checks the reported longer item and tries it toward the exact target', async () => {
  const app = setup();
  await new Promise(setImmediate);
  app.context.infinityExplorer.pause();
  app.fields.targetMode.value = 'all';
  app.fields.target.value = 'Spider-Man: Brand New Day';
  const items = app.context.IC.getItems();
  const lookups = [];
  const original = app.context.fetch;
  app.context.fetch = async value => {
    const url = new URL(value);
    if (url.hostname === 'neal.fun') return original(value);
    if (url.hostname !== 'infinibrowser.wiki') return { ok: true, json: async () => ({ query: { pages: [{}], search: [] } }) };
    const name = url.searchParams.get('id');
    lookups.push(name);
    const steps = name === 'hi Spider-Man: Brand New Day' ? [{ a: { id: 'Water' }, b: { id: 'Fire' }, result: { id: name } }] : [];
    return { ok: true, json: async () => ({ steps }) };
  };
  app.context.IC.craft = async (a, b) => {
    app.requests.push([a, b]);
    const name = a === 'hi Spider-Man: Brand New Day' || b === 'hi Spider-Man: Brand New Day' ? 'Spider-Man: Brand New Day' : 'hi Spider-Man: Brand New Day';
    const item = { id: items.length + 10, text: name, recipes: [] };
    items.push(item);
    return item;
  };
  await app.buttons.research.onclick();
  await new Promise(setImmediate);
  assert.equal(lookups[1], 'hi Spider-Man: Brand New Day');
  assert.ok(items.some(item => item.text === 'hi Spider-Man: Brand New Day'));
  assert.doesNotMatch(app.fields.status.textContent, /Found Spider-Man: Brand New Day!/);
  assert.ok(app.timer); app.timer(); await new Promise(setImmediate);
  assert.ok(app.requests.at(-1).includes('hi Spider-Man: Brand New Day'));
  assert.match(app.fields.status.textContent, /Found Spider-Man: Brand New Day!/);
  app.context.infinityExplorer.close();
});

test('owned longer Spider-Man name is tried even offline while full sweep continues', async () => {
  const app = setup();
  await new Promise(setImmediate);
  app.context.infinityExplorer.pause();
  app.fields.targetMode.value = 'all';
  app.fields.target.value = 'Spider-Man: Brand New Day';
  const items = app.context.IC.getItems();
  items.push({ id: 10, text: 'hi Spider-Man: Brand New Day', recipes: [] });
  items.push({ id: 11, text: 'Hi', recipes: [] });
  const original = app.context.fetch;
  app.context.fetch = async value => {
    if (new URL(value).hostname === 'neal.fun') return original(value);
    throw new Error('offline');
  };
  app.context.IC.craft = async (a, b) => { app.requests.push([a, b]); return items[0]; };
  await app.buttons.research.onclick();
  await new Promise(setImmediate);
  assert.deepEqual(app.requests[1], ['hi Spider-Man: Brand New Day', 'Hi']);
  for (let i = 0; i < 3; i++) { assert.ok(app.timer); app.timer(); await new Promise(setImmediate); }
  assert.ok(app.requests.slice(2, 4).some(pair => !pair.includes('hi Spider-Man: Brand New Day')), 'the full sweep still gets turns');
  assert.equal(new Set(app.requests.map(pair => JSON.stringify([...pair].sort()))).size, app.requests.length);
  app.context.infinityExplorer.close();
});

test('the reported longer-name recipe is checked before a slow encyclopedia', async () => {
  const app = setup();
  await new Promise(setImmediate);
  app.context.infinityExplorer.pause();
  app.fields.targetMode.value = 'all';
  app.fields.target.value = 'Spider-Man: Brand New Day';
  const items = app.context.IC.getItems();
  const lookups = [];
  app.context.fetch = async value => {
    const url = new URL(value);
    if (url.hostname === 'infinibrowser.wiki') {
      const name = url.searchParams.get('id');
      lookups.push(name);
      return { ok: true, json: async () => ({ steps: name === 'hi Spider-Man: Brand New Day' ? [{ a: { id: 'Water' }, b: { id: 'Fire' }, result: { id: name } }] : [] }) };
    }
    return new Promise(() => {});
  };
  app.context.IC.craft = async (a, b) => {
    app.requests.push([a, b]);
    const item = { id: 20, text: 'hi Spider-Man: Brand New Day', recipes: [] };
    items.push(item); return item;
  };
  const pending = app.buttons.research.onclick();
  await new Promise(setImmediate);
  assert.deepEqual(lookups, ['Spider-Man: Brand New Day', 'hi Spider-Man: Brand New Day']);
  app.advance(12000);
  assert.ok(app.timer); app.timer();
  await pending;
  await new Promise(setImmediate);
  assert.ok(items.some(item => item.text === 'hi Spider-Man: Brand New Day'));
  assert.equal(app.fields.target.value, 'Spider-Man: Brand New Day');
  app.context.infinityExplorer.close();
});

test('target feedback learns only a closer result and selects untried allowed partners', async () => {
  const app = setup();
  await new Promise(setImmediate);
  app.context.infinityExplorer.pause();
  const brain = app.context.__targetBrain;
  const target = 'Spider-Man: Brand New Day';
  brain.learnTargetResult(target, 'Water', 'Fire', 'Spider-Man');
  assert.equal(brain.targetLearning.size, 2);
  brain.learnTargetResult(target, 'Water', 'Fire', 'Nothing');
  brain.learnTargetResult(target, 'Spider-Man', 'Fire', 'Water');
  assert.equal(brain.targetLearning.size, 2);
  assert.equal(brain.targetSignal('Newspaper', target), 0);
  const items = [{ text: 'Water' }, { text: 'Moon' }, { text: 'Stone' }];
  const pair = brain.chooseLearnedPair(items, target);
  assert.equal(pair[0].text, 'Water');
  assert.ok(['Moon', 'Stone'].includes(pair[1].text));
  assert.equal(brain.chooseLearnedPair(items, 'Another Target'), null);
  assert.equal(brain.chooseLearnedPair([{ text: 'Moon' }, { text: 'Stone' }], target), null);
  brain.persist();
  assert.equal(JSON.parse(app.saved['infinity-explorer-target-learning-v1-0']).length, 2);
  app.buttons.resetLearning.click();
  assert.equal(brain.targetLearning.size, 0);
  assert.deepEqual(JSON.parse(app.saved['infinity-explorer-target-learning-v1-0']), []);
  app.context.infinityExplorer.close();
});

test('confirmed target results feed the target feedback model', async () => {
  const app = setup();
  await new Promise(setImmediate);
  app.context.infinityExplorer.pause();
  app.fields.target.value = 'Spider-Man: Brand New Day';
  app.fields.targetMode.value = 'all';
  const original = app.context.fetch;
  app.context.fetch = async value => {
    if (new URL(value).hostname === 'neal.fun') return original(value);
    throw new Error('offline');
  };
  const items = app.context.IC.getItems();
  app.context.IC.craft = async (a, b) => {
    app.requests.push([a, b]);
    const item = { id: 10, text: 'Spider-Man', recipes: [] };
    items.push(item); return item;
  };
  await app.buttons.research.onclick();
  await new Promise(setImmediate);
  const stored = JSON.parse(app.saved['infinity-explorer-target-learning-v1-0']);
  assert.ok(stored.length > 0);
  assert.ok(stored.every(row => JSON.parse(row[0])[0] === 'spider-man: brand new day'));
  app.context.infinityExplorer.close();
});

test('learned target-feedback turn is interleaved with broad exploration', async () => {
  const app = setup();
  await new Promise(setImmediate);
  app.context.infinityExplorer.pause();
  app.fields.target.value = 'Spider-Man: Brand New Day';
  app.fields.targetMode.value = 'all';
  const items = app.context.IC.getItems();
  items.push({ id: 15, text: 'Moon', recipes: [] });
  app.context.__targetBrain.learnTargetResult('Spider-Man: Brand New Day', 'Water', 'Moon', 'Spider-Man');
  const original = app.context.fetch;
  app.context.fetch = async value => {
    if (new URL(value).hostname === 'neal.fun') return original(value);
    throw new Error('offline');
  };
  app.context.IC.craft = async (a, b) => { app.requests.push([a, b]); return items[0]; };
  await app.buttons.research.onclick();
  await new Promise(setImmediate);
  app.timer(); await new Promise(setImmediate);
  assert.ok(app.requests[2].includes('Moon') || app.requests[2].includes('Water'));
  assert.ok(app.fields.log.children.some(line => /→/.test(line.textContent)));
  assert.equal(new Set(app.requests.map(pair => JSON.stringify([...pair].sort()))).size, app.requests.length);
  app.context.infinityExplorer.close();
});
