const { test } = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const script = fs.readFileSync('infinity-helper.js', 'utf8');

function setup({ fail = false } = {}) {
  const fields = Object.fromEntries(['target', 'status', 'stats', 'collection', 'log'].map(k => [k, {
    textContent: '', value: '', children: [], prepend(line) { this.children.unshift(line); },
  }]));
  const buttons = Object.fromEntries(['toggle', 'clear', 'close'].map(k => [k, {
    textContent: '', click() { this.onclick(); },
  }]));
  const panel = { style: {}, querySelector(s) { const key = s.match(/"(.*?)"/)[1]; return s.includes('data-field') ? fields[key] : buttons[key]; }, remove() {} };
  const items = [{ id: 1, text: 'Water', emoji: '💧', recipes: [] }, { id: 2, text: 'Fire', emoji: '🔥', recipes: [] }];
  const requests = [];
  const saved = {};
  let timer;
  const context = { URL, console, alert: assert.fail, confirm: () => true,
    location: { hostname: 'neal.fun', pathname: '/infinite-craft/', href: 'https://neal.fun/infinite-craft/' },
    document: { createElement: type => type === 'div' && !context.made ? (context.made = true, panel) : {}, body: { appendChild() {} } },
    localStorage: { getItem: k => saved[k] || null, setItem: (k, v) => { saved[k] = v; } },
    setTimeout: fn => { timer = fn; return 1; }, clearTimeout: () => { timer = null; },
  };
  context.window = context;
  context.fetch = async () => ({ ok: !fail, status: fail ? 429 : 200, clone: () => ({ json: async () => ({ result: 'Steam', isNew: false }) }) });
  context.IC = { getCurrentSave: () => 0, getItems: () => items, async craft(a, b) {
    requests.push([a, b]);
    const r = await context.fetch(`https://neal.fun/api/infinite-craft/pair?first=${a}&second=${b}`);
    if (!r.ok) return null;
    const item = { id: 3, text: 'Steam', emoji: '☁️', recipes: [] }; items.push(item); return item;
  } };
  vm.runInNewContext(script, context);
  return { context, fields, buttons, requests, saved, get timer() { return timer; } };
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
  assert.match(app.fields.status.textContent, /failed/i);
  assert.equal(Object.keys(app.saved).length, 0);
  assert.equal(app.timer, null);
  app.context.infinityExplorer.close();
});
