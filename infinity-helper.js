// Infinite Craft Explorer: paste this entire file into the game page's console.
(() => {
  'use strict';
  if (location.hostname !== 'neal.fun' || !location.pathname.startsWith('/infinite-craft')) {
    alert('Open https://neal.fun/infinite-craft/ before pasting this script.');
    return;
  }
  if (!window.IC || typeof window.IC.getItems !== 'function' || typeof window.IC.craft !== 'function') {
    alert('The Infinite Craft game is not ready or its internals have changed. Refresh the game and try again.');
    return;
  }
  if (window.infinityExplorer) window.infinityExplorer.close();

  const save = String(IC.getCurrentSave ? IC.getCurrentSave() : 'default');
  const storageKey = 'infinity-explorer-pairs-v1-' + save;
  const learningKey = 'infinity-explorer-learning-v1-' + save;
  const learning = new Map();
  try {
    const saved = JSON.parse(localStorage.getItem(learningKey) || '[]');
    if (Array.isArray(saved)) for (const row of saved) {
      if (Array.isArray(row) && typeof row[0] === 'string' && Number.isFinite(row[1]) && Number.isFinite(row[2]) && row[1] >= 0 && row[2] >= 0 && row[2] <= row[1]) learning.set(row[0], { tries: row[1], hits: row[2] });
    }
  } catch (_) { /* Learning will remain in memory. */ }
  let tried = new Set();
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey) || '[]');
    if (Array.isArray(saved)) tried = new Set(saved.filter(x => typeof x === 'string'));
  } catch (_) { /* Private browsing or unavailable storage: use memory only. */ }
  const pairKey = (a, b) => JSON.stringify([a, b].sort());
  let running = false, closed = false, busy = false, timer = null, count = 0, discoveries = 0;
  let recent = [];
  let research = { target: '', terms: [] };
  let researchVersion = 0;
  const panel = document.createElement('div');
  panel.id = 'infinity-explorer-panel';
  panel.style.cssText = 'position:fixed;z-index:2147483647;top:12px;left:12px;width:310px;max-width:calc(100vw - 40px);background:#172033;color:#fff;border:1px solid #64748b;border-radius:12px;padding:14px;font:14px/1.4 system-ui,sans-serif;box-shadow:0 8px 30px #0006';
  panel.innerHTML = `<div style="display:flex;justify-content:space-between;align-items:center"><strong>🔎 Infinity Explorer</strong><button data-action="close" title="Close">✕</button></div>
    <p style="margin:8px 0">Automatically combines items from your game collection.</p>
    <label>Optional target <input data-field="target" placeholder="e.g. Dragon" style="box-sizing:border-box;width:100%;margin:4px 0 8px;padding:6px"></label>
    <div style="display:flex;gap:6px;margin-bottom:6px"><button data-action="research">Research target</button><span data-field="research" aria-live="polite" style="color:#cbd5e1;font-size:12px">Optional: sends your target to Wikipedia.</span></div>
    <div style="display:flex;gap:6px"><button data-action="toggle">▶ Start</button><button data-action="clear" title="Forget tried pairs for this save">Forget tried pairs</button></div>
    <p data-field="status" role="status" style="margin:9px 0">Paused.</p>
    <div data-field="stats" style="color:#cbd5e1"></div><details style="margin-top:6px"><summary>Your collection</summary><div data-field="collection" style="max-height:100px;overflow:auto;overflow-wrap:anywhere"></div></details><div data-field="log" style="margin-top:8px;max-height:150px;overflow:auto;overflow-wrap:anywhere;color:#dbeafe"></div>`;
  document.body.appendChild(panel);
  const field = name => panel.querySelector(`[data-field="${name}"]`);
  const button = action => panel.querySelector(`[data-action="${action}"]`);
  const status = text => { field('status').textContent = text; };
  const stats = () => {
    const items = getItems();
    field('stats').textContent = `${items.length} items in your game · ${count} tried this session · ${discoveries} new · ${tried.size} pairs remembered`;
    field('collection').textContent = items.map(i => `${i.emoji || ''} ${i.text}`).join(' · ');
  };
  function log(text) {
    const line = document.createElement('div');
    line.textContent = text;
    field('log').prepend(line);
    while (field('log').children.length > 8) field('log').lastChild.remove();
  }
  function pause(message = 'Paused.') {
    running = false;
    clearTimeout(timer);
    button('toggle').textContent = '▶ Start';
    status(message);
  }
  function persist() {
    try {
      localStorage.setItem(storageKey, JSON.stringify([...tried]));
      localStorage.setItem(learningKey, JSON.stringify([...learning].map(([name, value]) => [name, value.tries, value.hits])));
    }
    catch (_) { status('Storage unavailable: tried pairs will be forgotten on reload.'); }
  }
  function getItems() { return IC.getItems().filter(x => x && typeof x.text === 'string' && !x.hidden); }
  function similarity(name, target) {
    if (!target) return 0;
    const clean = text => text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
    const a = clean(name), b = clean(target);
    if (!a || !b) return 0;
    if (a.includes(b) || b.includes(a)) return 1;
    // Character trigrams help with related spellings; this is not recipe knowledge.
    const grams = text => {
      const result = new Set();
      for (let i = 0; i <= text.length - 3; i++) result.add(text.slice(i, i + 3));
      return result;
    };
    const left = grams(a), right = grams(b);
    if (!left.size || !right.size) return 0;
    let overlap = 0;
    for (const part of left) if (right.has(part)) overlap++;
    return 2 * overlap / (left.size + right.size);
  }
  function learnPair(a, b, isNew) {
    for (const name of new Set([a, b])) {
      const record = learning.get(name) || { tries: 0, hits: 0 };
      record.tries++;
      if (isNew) record.hits++;
      learning.set(name, record);
    }
  }
  function choose(items, target) {
    const random = list => list[Math.floor(Math.random() * list.length)];
    const recentSet = new Set(recent);
    const terms = research.target.toLowerCase() === target.toLowerCase() ? research.terms : [];
    const similarities = new Map(items.map(item => [item.text, Math.max(
      similarity(item.text, target),
      ...terms.map(term => similarity(item.text, term) * 0.65)
    )]));
    // Include all names with any similarity, but retain random exploration even
    // when none match: useful ingredients often don't resemble the target.
    const matches = target ? items.filter(i => similarities.get(i.text) > 0.15) : [];
    const fresh = recent.length ? items.filter(i => recentSet.has(i.text)) : [];
    const rate = name => {
      const value = learning.get(name) || { tries: 0, hits: 0 };
      return (value.hits + 1) / (value.tries + 2); // smoothing keeps untried items viable
    };
    let best = null, bestScore = -Infinity;
    for (let i = 0; i < 160; i++) {
      const roll = Math.random();
      const focus = roll < 0.35 && matches.length ? matches : roll < 0.65 && fresh.length ? fresh : items;
      const a = random(focus), b = random(items);
      if (tried.has(pairKey(a.text, b.text))) continue;
      const targetScore = Math.max(similarities.get(a.text), similarities.get(b.text));
      const score = rate(a.text) + rate(b.text) + targetScore * 2 +
        (recentSet.has(a.text) || recentSet.has(b.text) ? 0.2 : 0) + Math.random() * 0.7;
      if (score > bestScore) { best = [a, b]; bestScore = score; }
    }
    if (best) return best;
    // Fall back to a complete sweep when random sampling misses remaining pairs.
    for (let i = 0; i < items.length; i++) for (let j = i; j < items.length; j++) {
      if (!tried.has(pairKey(items[i].text, items[j].text))) return [items[i], items[j]];
    }
    return null;
  }
  // Read existing recipes from the active game save, including items crafted by hand.
  function syncRecipes(items) {
    const names = new Map(items.map(i => [i.id, i.text]));
    for (const item of items) for (const recipe of (item.recipes || [])) {
      if (!Array.isArray(recipe)) continue;
      const a = names.get(recipe[0]), b = names.get(recipe[1]);
      if (a && b) tried.add(pairKey(a, b));
    }
  }
  let game = null;
  (function findGame(vm) {
    if (!vm || game) return;
    if (vm.$data && Array.isArray(vm.$data.items) && typeof vm.craft === 'function') { game = vm; return; }
    (vm.$children || []).forEach(findGame);
  })(window.$nuxt);

  // Observe (never change) the game's response, to distinguish Nothing from errors.
  const originalFetch = window.fetch;
  let activePair = null, responseForPair = null;
  const wrappedFetch = function (input) {
    const result = originalFetch.apply(this, arguments);
    try {
      const url = new URL(typeof input === 'string' ? input : input.url, location.href);
      const first = url.searchParams.get('first'), second = url.searchParams.get('second');
      if (activePair && first && second && url.pathname.endsWith('/infinite-craft/pair') && pairKey(first, second) === activePair) {
        responseForPair = Promise.resolve(result).then(async response => {
          if (!response.ok) return { error: `Server returned HTTP ${response.status}` };
          const data = await response.clone().json();
          if (typeof data.result !== 'string' || !data.result.trim()) return { error: 'Unexpected server response' };
          return { name: data.result, first: !!data.isNew };
        }).catch(() => ({ error: 'Could not read the game response' }));
      }
    } catch (_) { /* An unrelated request. */ }
    return result;
  };
  window.fetch = wrappedFetch;

  async function tick() {
    if (!running || closed || busy) return;
    if (String(IC.getCurrentSave ? IC.getCurrentSave() : 'default') !== save) {
      pause('Save changed. Close and paste the script again for this save.'); return;
    }
    const items = getItems();
    if (!items.length) { pause('No elements found. Is the game fully loaded?'); return; }
    syncRecipes(items);
    stats();
    const target = field('target').value.trim();
    if (target && items.some(x => x.text.toLowerCase() === target.toLowerCase())) {
      pause(`Target already in your collection: ${target}`); return;
    }
    const pair = choose(items, target);
    if (!pair) { pause('All pairs in this collection have been tried.'); return; }
    const [a, b] = pair;
    status(`Trying ${a.text} + ${b.text}…`);
    busy = true;
    try {
      // Use the visible game's craft method when available, otherwise its save API.
      activePair = pairKey(a.text, b.text);
      responseForPair = null;
      const crafted = game ? await game.craft(
        { text: a.text, emoji: a.emoji, itemId: a.id },
        { text: b.text, emoji: b.emoji, itemId: b.id }
      ) : await IC.craft(a.text, b.text);
      const result = game ? crafted && crafted.instance : crafted;
      const response = responseForPair ? await responseForPair : null;
      if (closed) return;
      if (response && response.error) throw new Error(response.error);
      if (!result && (!response || response.name !== 'Nothing')) {
        throw new Error('No confirmed result from the game; the pair was not marked as tried.');
      }
      const key = pairKey(a.text, b.text);
      tried.add(key); count++;
      const name = result && result.text;
      const isNew = name && !items.some(x => x.text === name);
      learnPair(a.text, b.text, !!isNew);
      if (isNew) { discoveries++; recent = [name, ...recent.filter(x => x !== name)].slice(0, 30); }
      log(`${a.text} + ${b.text} → ${name ? (result.emoji || '') + ' ' + name : 'Nothing / no result'}${isNew ? ' ✨' : ''}`);
      persist(); stats();
      if (target && name && name.toLowerCase() === target.toLowerCase()) pause(`Found ${name}!`);
      else if (running) status('Running — waiting 3 seconds before the next combination.');
    } catch (error) {
      if (!closed) { console.error('Infinity Explorer:', error); pause(`Craft failed: ${error.message || 'unknown error'}. Paused; try again later.`); }
    } finally {
      activePair = null; responseForPair = null;
      busy = false;
      if (running && !closed) timer = setTimeout(tick, 3000);
    }
  }
  // Explicit opt-in: only the target text goes to Wikipedia, never the save.
  button('research').onclick = async () => {
    const target = field('target').value.trim();
    if (!target) { field('research').textContent = 'Enter a target first.'; return; }
    const version = ++researchVersion;
    research = { target: '', terms: [] };
    button('research').disabled = true;
    field('research').textContent = 'Looking up the target on Wikipedia…';
    try {
      const params = new URLSearchParams({ action: 'query', format: 'json', formatversion: '2',
        prop: 'extracts', exintro: '1', explaintext: '1', redirects: '1', titles: target, origin: '*' });
      const response = await window.fetch('https://en.wikipedia.org/w/api.php?' + params);
      if (!response.ok) throw new Error('Wikipedia returned HTTP ' + response.status);
      const data = await response.json();
      const page = data && data.query && data.query.pages && data.query.pages[0];
      if (!page || page.missing || typeof page.extract !== 'string' || !page.extract.trim()) throw new Error('No article found');
      const stop = new Set(('about after also an and are as at be been being by can for from had has have in into is it its may more most not of on or other such than that the their there these this to was were which who will with would').split(' '));
      const targetWords = new Set(target.toLowerCase().match(/[a-z]{3,}/g) || []);
      const counts = new Map();
      for (const word of (page.extract.slice(0, 4000).toLowerCase().match(/[a-z]{4,}/g) || [])) {
        if (!stop.has(word) && !targetWords.has(word)) counts.set(word, (counts.get(word) || 0) + 1);
      }
      const terms = [...counts].sort((a, b) => b[1] - a[1]).slice(0, 12).map(x => x[0]);
      if (closed || version !== researchVersion) return;
      if (field('target').value.trim().toLowerCase() !== target.toLowerCase()) {
        field('research').textContent = 'Target changed; research again for the new target.'; return;
      }
      research = { target, terms };
      field('research').textContent = terms.length ? `Ideas from ${page.title}: ${terms.join(', ')}` : 'Article found, but no useful words were extracted.';
    } catch (error) {
      if (!closed && version === researchVersion) field('research').textContent = `Research unavailable: ${error.message || 'network error'}. Crafting can continue.`;
    } finally {
      if (!closed && version === researchVersion) button('research').disabled = false;
    }
  };
  button('toggle').onclick = () => {
    if (running) { pause(); return; }
    running = true; button('toggle').textContent = '⏸ Pause';
    if (!busy) tick(); else status('Finishing the current combination…');
  };
  button('clear').onclick = () => {
    if (!confirm('Forget the helper’s tried pairs for this save? Your game collection will not be deleted.')) return;
    tried.clear(); persist(); stats();
  };
  function close() { closed = true; pause(); if (window.fetch === wrappedFetch) window.fetch = originalFetch; panel.remove(); if (window.infinityExplorer === api) delete window.infinityExplorer; }
  button('close').onclick = close;
  const api = { close, pause, start: () => { if (!running) button('toggle').click(); } };
  window.infinityExplorer = api;
  stats();
  button('toggle').click();
})();
