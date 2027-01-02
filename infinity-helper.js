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
  const targetLearningKey = 'infinity-explorer-target-learning-v1-' + save;
  const firstsKey = 'infinity-explorer-firsts-v1-' + save;
  const settingsKey = 'infinity-explorer-settings-v1-' + save;
  let firstHistory = [];
  try {
    const saved = JSON.parse(localStorage.getItem(firstsKey) || '[]');
    if (Array.isArray(saved)) firstHistory = saved.filter(row => row && [row.result, row.a, row.b, row.time].every(x => typeof x === 'string')).slice(-1000);
  } catch (_) { /* Use an in-memory history if storage is unavailable. */ }
  const learning = new Map();
  try {
    const saved = JSON.parse(localStorage.getItem(learningKey) || '[]');
    if (Array.isArray(saved)) for (const row of saved) {
      if (Array.isArray(row) && typeof row[0] === 'string' && Number.isFinite(row[1]) && Number.isFinite(row[2]) && row[1] >= 0 && row[2] >= 0 && row[2] <= row[1]) {
        const firsts = Number.isFinite(row[3]) && row[3] >= 0 && row[3] <= row[1] ? row[3] : 0;
        // Older versions did not track whether first-discovery status was observed.
        const firstObserved = Number.isFinite(row[4]) && row[4] >= firsts && row[4] <= row[1] ? row[4] : firsts;
        learning.set(row[0], { tries: row[1], hits: row[2], firsts, firstObserved });
      }
    }
  } catch (_) { /* Learning will remain in memory. */ }
  // Feedback is local to this game save and target; only confirmed results
  // are used. Limit stored records to keep console storage bounded.
  const targetLearning = new Map();
  try {
    const rows = JSON.parse(localStorage.getItem(targetLearningKey) || '[]');
    if (Array.isArray(rows)) for (const row of rows.slice(-2000)) {
      if (Array.isArray(row) && typeof row[0] === 'string' && row[0].length < 500 &&
          Number.isFinite(row[1]) && row[1] > 0 && row[1] <= 100) targetLearning.set(row[0], row[1]);
    }
  } catch (_) { /* Use memory if storage is unavailable. */ }
  let tried = new Set();
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey) || '[]');
    if (Array.isArray(saved)) tried = new Set(saved.filter(x => typeof x === 'string'));
  } catch (_) { /* Private browsing or unavailable storage: use memory only. */ }
  const pairKey = (a, b) => JSON.stringify([a, b].sort());
  let running = false, closed = false, busy = false, timer = null, count = 0, newItems = 0, firstDiscoveries = 0;
  let recent = [];
  let dryStreak = 0, singleStep = false, consecutiveServerFailures = 0, recoveryUsed = false;
  const temporarilyBlocked = new Map();
  let sessionLog = [];
  const sessionStarted = Date.now();
  let plan = null, focus = null, choiceReason = '';
  let systematic = null;
  let researchVersion = 0, searching = false, pendingSpiderSearch = false;
  const spiderTarget = 'Spider-Man: Brand New Day';
  const panel = document.createElement('div');
  panel.id = 'infinity-explorer-panel';
  panel.style.cssText = 'position:fixed;z-index:2147483647;top:12px;left:12px;width:310px;max-width:calc(100vw - 40px);max-height:calc(100vh - 52px);overflow:auto;background:#172033;color:#fff;border:1px solid #64748b;border-radius:12px;padding:14px;font:14px/1.4 system-ui,sans-serif;box-shadow:0 8px 30px #0006';
  panel.innerHTML = `<div style="display:flex;justify-content:space-between;align-items:center"><strong>🔎 Infinity Explorer</strong><button data-action="close" title="Close">✕</button></div>
    <p style="margin:8px 0">Automatically combines items from your game collection.</p>
    <label>Optional target <input data-field="target" placeholder="e.g. Dragon" style="box-sizing:border-box;width:100%;margin:4px 0 8px;padding:6px"></label>
    <div style="display:flex;gap:6px;margin-bottom:6px"><button data-action="research">Find recipe</button><button data-action="discoveries">New discoveries</button></div>
    <button data-action="spider" style="margin-bottom:6px;width:100%">Spider-Man: Brand New Day</button><div data-field="research" aria-live="polite" style="color:#cbd5e1;font-size:12px">Find recipe sends your target to Infinite Craft Browser and Wikipedia. Related people, characters and topics may be looked up on Wikidata and Infinite Craft Browser.</div>
    <details style="margin:6px 0"><summary>Smart controls</summary>
      <label>Stop after attempts <input data-field="maxAttempts" type="number" min="0" value="0" style="width:60px"></label><br>
      <label>Stop after new items <input data-field="maxNew" type="number" min="0" value="0" style="width:60px"></label><br>
      <label>Stop after first discoveries <input data-field="maxFirst" type="number" min="0" value="0" style="width:60px"></label><br>
      <label>Stop after minutes <input data-field="maxMinutes" type="number" min="0" value="0" style="width:60px"></label><br>
      <label>Stop after dry attempts <input data-field="maxDry" type="number" min="0" value="0" style="width:60px"></label><br>
      <small>Zero means no limit. Time is measured since the helper opened.</small><br>
      <label>Exclude ingredients from exploration (comma-separated)<input data-field="exclude" placeholder="e.g. Water, Fire" style="box-sizing:border-box;width:100%"></label>
      <button data-action="resetLearning">Reset learning</button> <button data-action="clearLog">Clear log</button>
      <label>Related research focus <select data-field="researchFocus"><option value="auto">Automatic</option><option value="people">People</option><option value="stories">Stories &amp; characters</option><option value="games">Games &amp; technology</option><option value="music">Music</option><option value="places">Places</option><option value="books">Books</option><option value="nature">Nature</option><option value="science">Science &amp; space</option><option value="sports">Sports</option></select></label><br>
      <label>Related recipe searches <select data-field="researchDepth"><option value="3">3 (balanced)</option><option value="1">1 (light)</option><option value="5">5 (thorough)</option></select></label><br>
      <label>On craft error <select data-field="serverErrorAction"><option value="skip">Try another pair once</option><option value="pause">Pause</option></select></label><br>
      <label>After first discovery <select data-field="firstAction"><option value="continue">Keep going</option><option value="pause">Pause</option></select></label><br>
      <small>Shortcut: Alt+Shift+P pauses or resumes.</small>
    </details>
    <label>Target search <select data-field="targetMode"><option value="all">Try all pairs</option><option value="smart">Prioritize hints</option></select></label><br>
    <label>Goal <select data-field="goal"><option value="balanced">Balanced</option><option value="first">First discoveries</option><option value="new">New to my collection</option></select></label>
    <label style="display:block;margin:6px 0">Speed <select data-field="speed"><option value="1000">Fast (1 sec)</option><option value="2000">Balanced (2 sec)</option><option value="5000">Gentle (5 sec)</option></select></label>
    <div style="display:flex;gap:6px"><button data-action="toggle">▶ Start</button><button data-action="step" title="Try one pair while paused">One step</button><button data-action="clear" title="Forget tried pairs for this save">Forget tried pairs</button></div>
    <p data-field="status" role="status" style="margin:9px 0">Paused.</p>
    <div data-field="stats" style="color:#cbd5e1"></div><details style="margin-top:6px"><summary>🏆 First discovery history</summary><button data-action="export">Download history</button><div data-field="firsts" style="max-height:120px;overflow:auto;overflow-wrap:anywhere"></div></details><details style="margin-top:6px"><summary>Your collection</summary><input data-field="collectionSearch" placeholder="Search collection" style="box-sizing:border-box;width:100%"><button data-action="exportCollection">Download collection</button><div data-field="collection" style="max-height:100px;overflow:auto;overflow-wrap:anywhere"></div></details><div style="margin-top:8px"><label>Activity <select data-field="logFilter"><option value="all">All</option><option value="first">First discoveries</option><option value="new">New items</option><option value="nothing">Nothing</option><option value="error">Server errors</option></select></label> <button data-action="exportLog">Download activity</button></div><div data-field="log" style="margin-top:8px;max-height:150px;overflow:auto;overflow-wrap:anywhere;color:#dbeafe"></div>`;
  document.body.appendChild(panel);
  const field = name => panel.querySelector(`[data-field="${name}"]`);
  const button = action => panel.querySelector(`[data-action="${action}"]`);
  const status = text => { field('status').textContent = text; };
  const stats = () => {
    const items = getItems();
    field('stats').textContent = `${items.length} items in your game · ${count} tried this session · ${newItems} new to you · ${firstDiscoveries} confirmed first discoveries · ${learning.size} ingredients learned · ${tried.size} pairs remembered · ${dryStreak} attempts since a new item`;
    const query = field('collectionSearch').value.trim().toLowerCase();
    const shown = query ? items.filter(i => i.text.toLowerCase().includes(query)) : items;
    field('collection').textContent = shown.length ? shown.map(i => `${i.emoji || ''} ${i.text}`).join(' · ') : 'No matching items.';
    field('firsts').textContent = firstHistory.length ? firstHistory.slice().reverse().map(row => `${row.a} + ${row.b} → ${row.result}`).join(' · ') : 'No confirmed first discoveries recorded by this helper yet.';
  };
  function renderLog() {
    const filter = field('logFilter').value || 'all';
    const entries = sessionLog.filter(entry => filter === 'all' || entry.kind === filter).slice(-50);
    field('log').replaceChildren();
    for (const entry of entries) {
      const line = document.createElement('div');
      line.textContent = entry.text;
      field('log').prepend(line);
    }
  }
  function log(text, kind = 'info') {
    sessionLog.push({ time: new Date().toISOString(), kind, text });
    if (sessionLog.length > 300) sessionLog.shift();
    renderLog();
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
      localStorage.setItem(learningKey, JSON.stringify([...learning].map(([name, value]) => [name, value.tries, value.hits, value.firsts, value.firstObserved])));
      localStorage.setItem(targetLearningKey, JSON.stringify([...targetLearning]));
      localStorage.setItem(firstsKey, JSON.stringify(firstHistory));
    }
    catch (_) { status('Storage unavailable: tried pairs will be forgotten on reload.'); }
  }
  function getItems() { return IC.getItems().filter(x => x && typeof x.text === 'string' && !x.hidden); }
  function words(text) {
    return (text.toLowerCase().match(/[\p{L}\p{N}]+/gu) || []);
  }
  function relevance(name, phrase) {
    // Compare whole words, never substrings: "cat" must not match "caterpillar".
    const nameWords = words(name), queryWords = words(phrase);
    if (!nameWords.length || !queryWords.length) return 0;
    const nameSet = new Set(nameWords);
    const matched = queryWords.filter(word => nameSet.has(word)).length;
    return matched / queryWords.length;
  }
  function embeddedExcess(name, target) {
    // Only whole, consecutive target words count; do not treat "cat" inside
    // "caterpillar" as a match. Lower is closer; Infinity means no match.
    const nameWords = words(name), targetWords = words(target);
    if (!targetWords.length || nameWords.length <= targetWords.length) return Infinity;
    for (let i = 0; i <= nameWords.length - targetWords.length; i++) {
      if (targetWords.every((word, offset) => nameWords[i + offset] === word)) return nameWords.length - targetWords.length;
    }
    return Infinity;
  }
  function similarName(candidate, target) {
    const a = words(candidate), b = words(target);
    if (!a.length || !b.length || candidate.toLowerCase() === target.toLowerCase()) return false;
    const generic = new Set(['the', 'and', 'film', 'movie', 'series', 'story', 'game', 'part']);
    const significant = b.filter(word => word.length >= 4 && !generic.has(word));
    if (!significant.length) return false;
    const shared = significant.filter(word => a.includes(word));
    if (shared.length && shared.length / significant.length >= 0.5) return true;
    // Allow a single insertion, deletion or substitution for long single words.
    if (a.length !== 1 || b.length !== 1 || a[0].length < 5 || b[0].length < 5 || Math.abs(a[0].length - b[0].length) > 1) return false;
    const left = a[0], right = b[0];
    let i = 0, j = 0, edits = 0;
    while (i < left.length && j < right.length) {
      if (left[i] === right[j]) { i++; j++; continue; }
      if (++edits > 1) return false;
      if (left.length >= right.length) i++;
      if (right.length >= left.length) j++;
    }
    return edits + (i < left.length || j < right.length ? 1 : 0) <= 1;
  }
  function learnPair(a, b, isNew, isFirst) {
    for (const name of new Set([a, b])) {
      const record = learning.get(name) || { tries: 0, hits: 0, firsts: 0, firstObserved: 0 };
      record.tries++;
      if (isNew) record.hits++;
      if (isFirst !== null) record.firstObserved++;
      if (isFirst === true) record.firsts++;
      learning.set(name, record);
    }
  }
  function targetSignal(name, target) {
    const significant = [...new Set(words(target).filter(w => w.length >= 4 && !['the', 'film', 'movie'].includes(w)))];
    if (!name || !significant.length) return 0;
    const got = new Set(words(name));
    return significant.filter(w => got.has(w)).length / significant.length;
  }
  const targetLearningId = (target, name) => JSON.stringify([target.toLowerCase(), name.toLowerCase()]);
  function learnTargetResult(target, a, b, result) {
    if (!target || !result || result.toLowerCase() === 'nothing') return;
    const gain = targetSignal(result, target) - Math.max(targetSignal(a, target), targetSignal(b, target));
    if (gain <= 0) return;
    for (const name of new Set([a, b])) {
      const key = targetLearningId(target, name);
      const value = Math.min(100, (targetLearning.get(key) || 0) + gain);
      targetLearning.delete(key); targetLearning.set(key, value);
    }
    while (targetLearning.size > 2000) targetLearning.delete(targetLearning.keys().next().value);
  }
  function chooseLearnedPair(items, target) {
    const ranked = items.map(item => ({ item, score: targetLearning.get(targetLearningId(target, item.text)) || 0 }))
      .filter(row => row.score > 0).sort((a, b) => b.score - a.score || a.item.text.localeCompare(b.item.text));
    for (const row of ranked) {
      const partners = items.filter(item => item.text !== row.item.text && !unavailablePair(row.item.text, item.text));
      partners.sort((a, b) => (learning.get(a.text)?.tries || 0) - (learning.get(b.text)?.tries || 0) || a.text.localeCompare(b.text));
      if (partners.length) { choiceReason = 'Using target feedback'; return [row.item, partners[0]]; }
    }
    return null;
  }
  function discoveryPotential(item) {
    // Specific-looking multiword names are only a heuristic, not proof that a
    // combination or its result will be a worldwide first discovery.
    const parts = words(item.text);
    if (!parts.length) return 0;
    const starters = new Set(['fire', 'water', 'earth', 'wind']);
    if (parts.length === 1 && starters.has(parts[0])) return -0.25;
    const multiword = Math.min(3, parts.length - 1) * 0.18;
    const specificity = Math.min(24, parts.join('').length) / 24 * 0.16;
    return multiword + specificity + (item.discovery ? 0.25 : 0);
  }
  function explorationBonus(name, streak) {
    // After a dry spell, try less-used ingredients instead of repeatedly
    // selecting the same historically successful ones. Not a first-discovery predictor.
    if (streak < 12) return 0;
    const record = learning.get(name);
    return 1 / (1 + (record ? record.tries : 0));
  }
  // UCB-inspired uncertainty bonus: favor less-tested ingredients as well as
  // high observed hit rates. This is a heuristic, not a statistical guarantee.
  function confidenceBonus(tries, total) {
    return Math.min(0.8, 0.18 * Math.sqrt(Math.log(total + 2) / (tries + 1)));
  }
  function unavailablePair(a, b) {
    const key = pairKey(a, b), until = temporarilyBlocked.get(key);
    if (until && until <= Date.now()) temporarilyBlocked.delete(key);
    return tried.has(key) || temporarilyBlocked.has(key);
  }
  function choose(items, target) {
    choiceReason = '';
    const random = list => list[Math.floor(Math.random() * list.length)];
    const recentSet = new Set(recent);
    const hints = focus && focus.target.toLowerCase() === target.toLowerCase() ? focus.terms : [];
    const similarities = new Map(items.map(item => [item.text, Math.max(relevance(item.text, target), ...hints.map(h => (relevance(item.text, h) === 1 ? 0.6 : 0)))]));
    // Include all names with any similarity, but retain random exploration even
    // when none match: useful ingredients often don't resemble the target.
    const matches = target ? items.filter(i => similarities.get(i.text) > 0.15) : [];
    const fresh = recent.length ? items.filter(i => recentSet.has(i.text)) : [];
    const unusual = !target ? items.filter(item => discoveryPotential(item) >= 0.3) : [];
    const totalTrials = [...learning.values()].reduce((sum, value) => sum + value.tries, 0);
    const rate = name => {
      const value = learning.get(name) || { tries: 0, hits: 0 };
      return (value.hits + 1) / (value.tries + 2) + confidenceBonus(value.tries, totalTrials); // smooth rewards and explore uncertainty
    };
    // If distinct meaningful words of the target already exist in the save,
    // try joining them before falling back to broad exploration. This is a
    // hypothesis, not a known recipe; only the real game can confirm it.
    const generic = new Set(['the', 'and', 'with', 'from', 'movie', 'film', 'series', 'game', 'part']);
    const targetWords = [...new Set(words(target).filter(word => word.length >= 4 && !generic.has(word)))];
    if (targetWords.length >= 2) {
      const parts = items.map(item => ({ item, matched: new Set(words(item.text).filter(word => targetWords.includes(word))) }))
        .filter(row => row.matched.size).slice(0, 40);
      const choices = [];
      for (let i = 0; i < parts.length; i++) for (let j = i + 1; j < parts.length; j++) {
        const a = parts[i], b = parts[j];
        if ([...a.matched].some(word => !b.matched.has(word)) && [...b.matched].some(word => !a.matched.has(word)) &&
            !unavailablePair(a.item.text, b.item.text)) choices.push([a.item, b.item]);
      }
      if (choices.length) { choiceReason = 'Trying different words from your target'; return random(choices); }
    }
    // After crafting a related item, deliberately test it with other owned
    // ingredients rather than immediately moving on to unrelated pairs.
    const anchor = target && focus && focus.anchorRemaining > 0 && items.find(i => i.text === focus.anchor);
    if (anchor) {
      const options = items.filter(item => !unavailablePair(anchor.text, item.text));
      if (options.length) {
        const trimMode = Number.isFinite(embeddedExcess(anchor.text, target));
        const modifiers = new Set(['water', 'fire', 'earth', 'wind', 'remove', 'delete', 'clean', 'subtract', 'undo']);
        const bonus = item => trimMode && modifiers.has(item.text.toLowerCase()) ? 2 : 0;
        options.sort((a, b) => (bonus(b) + similarities.get(b.text) + rate(b.text)) - (bonus(a) + similarities.get(a.text) + rate(a.text)));
        choiceReason = trimMode ? 'Trying to remove extra words' : 'Combining a related item with your collection';
        return [anchor, options[Math.floor(Math.random() * Math.min(options.length, 5))]];
      }
      focus.anchorRemaining = 0;
    }
    let best = null, bestScore = -Infinity;
    for (let i = 0; i < 160; i++) {
      const roll = Math.random();
      const focus = roll < 0.35 && matches.length ? matches :
        roll < 0.45 && unusual.length ? unusual : roll < 0.7 && fresh.length ? fresh : items;
      const a = random(focus), b = random(items);
      if (unavailablePair(a.text, b.text)) continue;
      const targetScore = Math.max(similarities.get(a.text), similarities.get(b.text));
      // Prefer ingredients with past first discoveries, but smooth the score so
      // unfamiliar ingredients still get explored; first discoveries are rare.
      const firstRate = name => {
        const value = learning.get(name) || { firstObserved: 0, firsts: 0 };
        return (value.firsts + 0.25) / (value.firstObserved + 5);
      };
      const goal = field('goal').value;
      const firstWeight = goal === 'first' ? 5 : goal === 'new' ? 0.5 : 2;
      const newWeight = goal === 'first' ? 0.6 : 1;
      const score = (rate(a.text) + rate(b.text)) * newWeight + targetScore * 3 +
        (firstRate(a.text) + firstRate(b.text)) * firstWeight +
        (target ? 0 : (discoveryPotential(a) + discoveryPotential(b) +
          explorationBonus(a.text, dryStreak) + explorationBonus(b.text, dryStreak))) +
        (recentSet.has(a.text) || recentSet.has(b.text) ? 0.2 : 0);
      if (score > bestScore) { best = [a, b]; bestScore = score; }
    }
    if (best) return best;
    // Fall back to a complete sweep when random sampling misses remaining pairs.
    for (let i = 0; i < items.length; i++) for (let j = i; j < items.length; j++) {
      if (!unavailablePair(items[i].text, items[j].text)) return [items[i], items[j]];
    }
    return null;
  }
  // Generate each unordered pair of a fixed collection snapshot once, with
  // each item used at most once per round (apart from its initial self-pair).
  // New items join the next snapshot, so a growing collection cannot starve
  // older pairs. Only names are stored; no quadratic list is built.
  function* pairRounds(names) {
    for (const name of names) yield [name, name];
    const ring = names.slice();
    if (ring.length % 2) ring.push(null);
    if (ring.length < 2) return;
    for (let round = 0; round < ring.length - 1; round++) {
      for (let i = 0; i < ring.length / 2; i++) {
        const a = ring[i], b = ring[ring.length - 1 - i];
        if (a !== null && b !== null) yield [a, b];
      }
      ring.splice(1, 0, ring.pop());
    }
  }
  function chooseSystematically(items, target) {
    const byName = new Map(items.map(item => [item.text, item]));
    const names = [...byName.keys()];
    const signature = JSON.stringify([...names].sort());
    if (!systematic || systematic.target !== target) systematic = { target, signature, pairs: pairRounds(names) };
    while (true) {
      const next = systematic.pairs.next();
      if (next.done) {
        if (signature === systematic.signature) {
          // Temporarily failed pairs must be reconsidered on a later Start.
          if (temporarilyBlocked.size) systematic = null;
          return null;
        }
        systematic = { target, signature, pairs: pairRounds(names) };
        continue;
      }
      const [a, b] = next.value;
      if (byName.has(a) && byName.has(b) && !unavailablePair(a, b)) {
        choiceReason = 'Trying all pairs';
        return [byName.get(a), byName.get(b)];
      }
    }
  }
  // A longer owned name containing the exact target can be a useful anchor.
  // Combining is only a guess: the game does not provide a text-removal API.
  function chooseLongerSpiderPair(items, target) {
    if (!focus || !marvelRoadmap(target).length) return null;
    const attempts = focus.longerTrials || (focus.longerTrials = new Map());
    const anchors = items.filter(item => Number.isFinite(embeddedExcess(item.text, target)) && (attempts.get(item.text) || 0) < 5)
      .sort((a, b) => embeddedExcess(a.text, target) - embeddedExcess(b.text, target) ||
        Number(b.text.toLowerCase() === 'hi spider-man: brand new day') - Number(a.text.toLowerCase() === 'hi spider-man: brand new day') || a.text.localeCompare(b.text));
    const preferences = ['remove', 'delete', 'erase', 'subtract', 'undo', 'clean', 'goodbye', 'bye', 'hi', 'hello', 'water', 'fire', 'earth', 'wind'];
    for (const anchor of anchors) {
      const options = items.filter(item => item.text !== anchor.text && !unavailablePair(anchor.text, item.text));
      options.sort((a, b) => {
        const rank = item => { const n = preferences.indexOf(item.text.toLowerCase()); return n < 0 ? preferences.length : n; };
        return rank(a) - rank(b) || a.text.localeCompare(b.text);
      });
      if (options.length) {
        attempts.set(anchor.text, (attempts.get(anchor.text) || 0) + 1);
        choiceReason = 'Trying a longer name containing the target';
        return [anchor, options[0]];
      }
    }
    return null;
  }
  // Interleave a bounded, fair sweep of target-related pairs with the full
  // collection sweep. Whole-word matching avoids unrelated substring matches.
  function chooseMarvelPair(items, target) {
    if (!focus) return null;
    const roadmap = marvelRoadmap(target);
    if (!roadmap.length) return null;
    const hints = roadmap.map(words);
    const scored = items.map(item => {
      const itemWords = new Set(words(item.text));
      const spider = (itemWords.has('spider') && itemWords.has('man')) || itemWords.has('spiderman');
      const titleWords = ['brand', 'new', 'day'].filter(w => itemWords.has(w)).length;
      const title = titleWords >= 2 || (titleWords === 1 && itemWords.size === 1) ? titleWords : 0;
      const match = hints.some(parts => {
        return parts.length > 0 && !(parts.length === 1 && ['new', 'day'].includes(parts[0]) && itemWords.size > 1) && parts.every(part => itemWords.has(part));
      });
      return { item, score: (spider ? 4 : 0) + title * 2 + (match ? 1 : 0) };
    }).filter(row => row.score > 0).sort((a, b) => b.score - a.score || a.item.text.localeCompare(b.item.text)).slice(0, 48);
    const names = scored.map(row => row.item.text);
    if (names.length < 2) return null;
    const signature = JSON.stringify([...names].sort());
    const byName = new Map(scored.map(row => [row.item.text, row.item]));
    let sweep = focus.marvelSweep;
    if (!sweep) sweep = focus.marvelSweep = { signature, pairs: pairRounds(names) };
    while (true) {
      const next = sweep.pairs.next();
      if (next.done) {
        if (signature === sweep.signature) return null;
        sweep = focus.marvelSweep = { signature, pairs: pairRounds(names) };
        continue;
      }
      const [a, b] = next.value;
      if (a !== b && byName.has(a) && byName.has(b) && !unavailablePair(a, b)) {
        choiceReason = 'Trying Spider-Man and Marvel clues';
        return [byName.get(a), byName.get(b)];
      }
    }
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
          if (!response.ok) return { error: `Server returned HTTP ${response.status}`, status: response.status };
          const data = await response.clone().json();
          if (typeof data.result !== 'string' || !data.result.trim()) return { error: 'Unexpected server response' };
          return { name: data.result, first: data.isNew === true, firstKnown: typeof data.isNew === 'boolean' };
        }).catch(() => ({ error: 'Could not read the game response' }));
      }
    } catch (_) { /* An unrelated request. */ }
    return result;
  };
  window.fetch = wrappedFetch;

  function delay() {
    const value = Number(field('speed').value);
    return [1000, 2000, 5000].includes(value) ? value : 1000;
  }

  function stopReason() {
    const limit = name => {
      const value = Number(field(name).value);
      return Number.isFinite(value) && value > 0 ? value : Infinity;
    };
    if (count >= limit('maxAttempts')) return 'attempt limit';
    if (newItems >= limit('maxNew')) return 'new-item limit';
    if (firstDiscoveries >= limit('maxFirst')) return 'first-discovery limit';
    if (dryStreak >= limit('maxDry')) return 'dry-attempt limit';
    if ((Date.now() - sessionStarted) / 60000 >= limit('maxMinutes')) return 'time limit';
    return null;
  }
  function checkStop() {
    const reason = stopReason();
    if (reason) { pause(`Paused: ${reason} reached. Change the limit to continue.`); return true; }
    return false;
  }

  async function tick() {
    if (!running || closed || busy) return;
    if (checkStop()) return;
    if (String(IC.getCurrentSave ? IC.getCurrentSave() : 'default') !== save) {
      pause('Save changed. Close and paste the script again for this save.'); return;
    }
    const items = getItems();
    if (!items.length) { pause('No elements found. Is the game fully loaded?'); return; }
    syncRecipes(items);
    stats();
    const target = plan ? plan.target : (focus ? focus.target : '');
    let expected = null;
    let pair;
    if (target && field('target').value.trim().toLowerCase() !== target.toLowerCase()) {
      pause('Target changed. Find its recipe again or choose New discoveries.'); return;
    }
    if (target && items.some(item => item.text.toLowerCase() === target.toLowerCase())) { focus = null; plan = null; pause(`Found ${target}!`); return; }
    const research = focus && focus.marvelResearch;
    if (!plan && research && !focus.recipeQueue.length && !research.disabled &&
        Date.now() >= research.retryAt && (research.force || count >= research.nextAt)) {
      const owned = new Set(items.map(item => item.text.toLowerCase()));
      while (research.index < research.names.length && owned.has(research.names[research.index].toLowerCase())) research.index++;
      if (research.index < research.names.length) {
        const name = research.names[research.index], activeFocus = focus;
        research.force = false;
        status(`Researching related item ${name} (${research.index + 1}/${research.names.length})…`);
        busy = true;
        let steps, error;
        try { steps = await lookupMarvelRecipe(name); } catch (err) { error = err; }
        finally { busy = false; }
        if (pendingSpiderSearch && !closed) {
          pendingSpiderSearch = false; startSpiderSearch(); return;
        }
        if (closed || !running || focus !== activeFocus) return;
        if (field('target').value.trim().toLowerCase() !== target.toLowerCase()) {
          pause('Target changed. Find its recipe again or choose New discoveries.'); return;
        }
        if (error) {
          // Respect explicit access denial and rate limits; do not hammer the
          // research service. Game exploration may continue independently.
          research.disabled = [401, 403].includes(error.status);
          research.retryAt = Date.now() + (error.status === 429 ? 300000 : 60000);
          log(`Related recipe lookup for ${name} failed (${error.message}); ${research.disabled ? 'research stopped' : 'research cooling down'}.`);
        } else {
          research.index++;
          if (steps) {
            focus.recipeQueue.push({ target, goal: name, steps, related: true, relationship: 'Marvel franchise hint' });
            log(`Found a related recipe for ${name}; queued it toward ${target}.`);
          }
          if (research.index === research.names.length) log('Finished checking the available Spider-Man related-item list.');
        }
        research.nextAt = count + 3;
        if (running && !closed) timer = setTimeout(tick, 0);
        return;
      }
    }
    // Advance through queued recipes without getting stuck on one whose
    // ingredients are missing or whose result was already crafted.
    while (true) {
      if (!plan && focus && focus.recipeQueue && focus.recipeQueue.length) {
        plan = focus.recipeQueue.shift();
        log(`Trying related recipe for ${plan.goal} toward ${target}.`);
      }
      if (!plan) break;
      const have = new Map(items.map(item => [item.text.toLowerCase(), item]));
      while (plan.steps.length && have.has(plan.steps[0].result.toLowerCase())) plan.steps.shift();
      if (!plan.steps.length) {
        if (plan.related && have.has(plan.goal.toLowerCase())) {
          log(`Related item ${plan.goal} is ready; combining it with other items toward ${target}.`);
          focus.anchor = have.get(plan.goal.toLowerCase()).text;
          focus.anchorRemaining = 5;
        } else log('Recipe ended without its result; continuing target exploration.');
        plan = null;
        continue;
      }
      const step = plan.steps[0];
      const a = have.get(step.a.toLowerCase()), b = have.get(step.b.toLowerCase());
      if (!a || !b) {
        log(`Recipe needs ${!a ? step.a : step.b}, which is missing; continuing target exploration.`);
        plan = null;
        continue;
      }
      pair = [a, b]; expected = step.result;
      break;
    }
    if (!plan) {
      const excluded = new Set(field('exclude').value.split(',').map(s => s.trim().toLowerCase()).filter(Boolean));
      const pool = items.filter(item => !excluded.has(item.text.toLowerCase()));
      if (!pool.length) { pause('No ingredients available after exclusions.'); return; }
      // Interleave target clues with broad exploration so a longer item does
      // not monopolize the search. Smart mode keeps its existing heuristic.
      const guideTurn = focus ? (focus.guideTurn || 0) : 0;
      if (focus) focus.guideTurn = guideTurn + 1;
      if (target && guideTurn % 3 === 0) pair = chooseLongerSpiderPair(pool, target);
      if (!pair && target && guideTurn % 6 === 1) pair = chooseLearnedPair(pool, target);
      if (!pair && target && field('targetMode').value !== 'smart') {
        pair = guideTurn % 3 === 0 ? chooseMarvelPair(pool, target) : null;
        if (!pair) pair = chooseSystematically(pool, target);
      } else if (!pair) pair = choose(pool, target);
      if (!pair) {
        if (research && !research.disabled && research.index < research.names.length && Date.now() >= research.retryAt) {
          research.force = true;
          status('No untried pairs right now; continuing related recipe research.');
          timer = setTimeout(tick, delay());
        } else {
          pause(temporarilyBlocked.size ? 'No allowed pairs available right now; failed pairs will be available later.' :
            research && !research.disabled && research.index < research.names.length ? 'No untried pairs; related research is cooling down. Start again later.' : 'All allowed pairs in this collection have been tried.');
        }
        return;
      }
    }
    const [a, b] = pair;
    status(`${!plan && choiceReason ? choiceReason + ': ' : 'Trying '}${a.text} + ${b.text}…`);
    busy = true;
    let recoveryWait = 0;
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
      if (response && response.error) { const error = new Error(response.error); error.status = response.status; throw error; }
      if (!result && (!response || response.name !== 'Nothing')) {
        throw new Error('No confirmed result from the game; the pair was not marked as tried.');
      }
      consecutiveServerFailures = 0; recoveryUsed = false;
      if (!plan && focus && focus.anchorRemaining > 0 && (a.text === focus.anchor || b.text === focus.anchor)) focus.anchorRemaining--;
      const key = pairKey(a.text, b.text);
      tried.add(key); count++;
      const name = result && result.text;
      const isNew = name && !items.some(x => x.text === name);
      const isFirst = !!(response && response.first);
      learnPair(a.text, b.text, !!isNew, response && response.firstKnown ? isFirst : null);
      learnTargetResult(target, a.text, b.text, name);
      if (isFirst && name) {
        firstDiscoveries++;
        firstHistory.push({ result: name, a: a.text, b: b.text, time: new Date().toISOString() });
        if (firstHistory.length > 1000) firstHistory.shift();
      }
      dryStreak = isNew ? 0 : dryStreak + 1;
      if (isNew) { newItems++; recent = [name, ...recent.filter(x => x !== name)].slice(0, 30); }
      // If the game produced a closer name that still contains the target,
      // explore from that new item instead of repeatedly using the older one.
      if (!plan && focus && focus.anchor && name &&
          embeddedExcess(name, target) < embeddedExcess(focus.anchor, target)) {
        focus.anchor = name; focus.anchorRemaining = 5;
        log(`Closer name found: ${name}. Trying it next.`);
      }
      log(`${a.text} + ${b.text} → ${name ? (result.emoji || '') + ' ' + name : 'Nothing / no result'}${isNew ? ' ✨ new item' : ''}${isFirst ? ' 🏆 first discovery' : ''}`, isFirst ? 'first' : isNew ? 'new' : !name ? 'nothing' : 'other');
      persist(); stats();
      if (target && name && name.toLowerCase() === target.toLowerCase()) { plan = null; focus = null; pause(`Found ${name}!`); }
      else if (expected && (!name || name.toLowerCase() !== expected.toLowerCase())) {
        log(`Recipe expected ${expected}, but got ${name || 'Nothing'}. Continuing target exploration.`);
        plan = null;
        if (isFirst && field('firstAction').value === 'pause') pause('Paused after a confirmed first discovery.');
        else if (singleStep) pause('One step complete; recipe differed.');
        else if (running && !checkStop()) status(`Recipe differed; continuing to search for ${target}.`);
      }
      else if (isFirst && field('firstAction').value === 'pause') pause('Paused after a confirmed first discovery.');
      else if (singleStep) pause('One step complete.');
      else if (running && !checkStop()) status(`Running${!target && dryStreak >= 12 ? ' — trying less-used ingredients after a dry spell' : ''}. Waiting ${delay() / 1000} seconds.`);
    } catch (error) {
      if (!closed) {
        // Some game versions throw before returning the observed HTTP response.
        const observed = responseForPair ? await responseForPair : null;
        if (closed) return;
        const code = error.status || (observed && observed.status);
        const issue = code ? `Server HTTP ${code}` : 'Craft error';
        log(`${issue} for ${a.text} + ${b.text}${target ? ' while looking for ' + target : ''}. No result was recorded.`, 'error');
        // Do not continue on access-denied or rate-limit responses.
        const maySkip = ![401, 403, 429].includes(code);
        if (running && !singleStep && maySkip &&
            field('serverErrorAction').value !== 'pause' && consecutiveServerFailures === 0) {
          // A server failure is not Nothing and is not saved as a tried pair.
          // Set it aside temporarily; stop if the next pair fails as well.
          temporarilyBlocked.set(pairKey(a.text, b.text), Date.now() + 10 * 60000);
          consecutiveServerFailures++;
          if (plan) {
            // A required recipe step failed: preserve the original goal and
            // switch to searching alternatives, rather than pretending it worked.
            plan = null;
            if (target) {
              focus = focus || { target, terms: [] };
              const close = getItems().filter(item => Number.isFinite(embeddedExcess(item.text, target)) || similarName(item.text, target))
                .sort((x, y) => embeddedExcess(x.text, target) - embeddedExcess(y.text, target))[0];
              if (close) { focus.anchor = close.text; focus.anchorRemaining = 5; }
            }
            status(`Game ${issue} for ${a.text} + ${b.text}. Recipe step failed; searching alternatives for ${target} after ${delay() / 1000} seconds.`);
          } else {
            status(`Game ${issue} for ${a.text} + ${b.text}. Trying another pair after ${delay() / 1000} seconds.`);
          }
        } else if (running && !singleStep && maySkip &&
                   field('serverErrorAction').value !== 'pause' && consecutiveServerFailures === 1 && !recoveryUsed) {
          // One bounded recovery attempt, not a loop against an unhealthy server.
          temporarilyBlocked.set(pairKey(a.text, b.text), Date.now() + 10 * 60000);
          consecutiveServerFailures++; recoveryUsed = true; recoveryWait = 60000;
          status(`Game ${issue} for ${a.text} + ${b.text} again. Cooling down for 60 seconds, then trying once more.`);
        } else {
          console.error('Infinity Explorer:', error);
          pause(code ? `Game server HTTP ${code} for ${a.text} + ${b.text}. Paused after repeated errors. Check Activity → Server errors for failed pairs.` : `Craft failed: ${error.message || 'unknown error'}. Paused; try again later.`);
        }
      }
    } finally {
      activePair = null; responseForPair = null;
      busy = false; singleStep = false;
      if (pendingSpiderSearch && !closed) {
        pendingSpiderSearch = false;
        startSpiderSearch();
      } else if (running && !closed) timer = setTimeout(tick, recoveryWait || delay());
    }
  }
  // A curated set of franchise hints, not a complete or verified game timeline.
  // Applied only to this specific target; external recipe availability varies.
  function marvelRoadmap(target) {
    if (!/^spider[ -]?man\s*:\s*brand new day$/i.test(target.trim())) return [];
    return [...new Set([
      'hi Spider-Man: Brand New Day', 'Hi Spider-Man: Brand New Day',
      'Spider-Man', 'Brand New Day', 'New Day', 'Spider-Man 4', 'Spider-Man Brand New Day',
      'Marvel', 'Marvel Cinematic Universe', 'Peter Parker', 'Tom Holland',
      'Spider-Man: Homecoming', 'Spider-Man: Far From Home', 'Spider-Man: No Way Home',
      'Avengers', 'Avengers: Endgame', 'Avengers: Infinity War', 'Iron Man', 'Captain America', 'Thor', 'Hulk', 'Black Widow',
      'Doctor Strange', 'Captain America: Civil War',
      'The Avengers', 'Guardians of the Galaxy', 'Black Panther', 'Ant-Man',
      'Wong', 'Daredevil', 'Kingpin', 'Venom', 'Green Goblin',
      'Captain Marvel', 'Shang-Chi', 'Eternals', 'Deadpool', 'Fantastic Four',
      'Wolverine', 'X-Men', 'Spider-Verse', 'Miles Morales', 'Mary Jane Watson', 'New York City',
      'Spider-Man: Into the Spider-Verse', 'Spider-Man: Across the Spider-Verse', 'Spider-Gwen',
      'Gwen Stacy', 'Aunt May', 'Uncle Ben', 'Ned Leeds', 'Michelle Jones', 'Happy Hogan',
      'J. Jonah Jameson', 'Daily Bugle', 'Flash Thompson', 'Liz Allan', 'Betty Brant',
      'Harry Osborn', 'Norman Osborn', 'Otto Octavius', 'Doctor Octopus', 'Mysterio',
      'Vulture', 'Sandman', 'Electro', 'Lizard', 'Rhino', 'Scorpion', 'Shocker',
      'Kraven the Hunter', 'Black Cat', 'Felicia Hardy', 'Carnage', 'Eddie Brock',
      'Symbiote', 'Sinister Six', 'Hobgoblin', 'Morbius', 'Tombstone', 'Hammerhead',
      'Prowler', 'Silk', 'Spider-Woman', 'Spider-Man 2099', "Miguel O'Hara",
      'Web', 'Spider Web', 'Web Shooter', 'Spider Suit', 'Spider Sense', 'Superhero',
      'Spider', 'Radioactive Spider', 'Science', 'Physics', 'Chemistry', 'Invention',
      'Multiverse', 'Alternate Universe', 'Portal', 'Magic', 'Spell', 'Memory',
      'Identity', 'Secret Identity', 'Mask', 'Supervillain', 'Hero', 'Day', 'New',
      'Queens', 'Manhattan', 'Brooklyn', 'New York', 'Empire State Building',
      'Statue of Liberty', 'Sanctum Sanctorum', 'Avengers Tower', 'Oscorp',
      'Stark Industries', 'High School', 'School', 'College', 'University',
      'Spider-Man: One More Day', 'Spider-Man: No Way Home', 'Spider-Man: Homecoming',
      'Spider-Man: Far From Home', 'Spider-Man', 'Spider-Man 2', 'Spider-Man 3',
      'The Amazing Spider-Man', 'The Amazing Spider-Man 2', 'Marvel Comics', 'Comic Book',
      'Stan Lee', 'Steve Ditko', 'John Romita Sr.', 'Kevin Feige', 'Jon Watts',
      'Iron Man 2', 'The Incredible Hulk', 'Thor: The Dark World', 'Captain America: The First Avenger',
      'Captain America: The Winter Soldier', 'Avengers: Age of Ultron', 'Ant-Man and the Wasp',
      'Thor: Ragnarok', 'Doctor Strange in the Multiverse of Madness', 'Black Panther: Wakanda Forever',
      'Guardians of the Galaxy Vol. 2', 'Guardians of the Galaxy Vol. 3', 'The Marvels',
      'The Falcon and the Winter Soldier', 'WandaVision', 'Loki', 'Hawkeye', 'Daredevil: Born Again',
      'Nick Fury', 'Maria Hill', 'S.H.I.E.L.D.', 'Tony Stark', 'Steve Rogers', 'Bruce Banner',
      'Natasha Romanoff', 'Clint Barton', 'Wanda Maximoff', 'Vision', 'Sam Wilson',
      'Bucky Barnes', 'Stephen Strange', 'Thanos', 'Infinity Stones', 'Time Stone',
      'Iron Spider', 'Iron Spider Suit', 'Nanotechnology', 'Artificial Intelligence',
      'Friendship', 'Family', 'Responsibility', 'New Beginning', 'Sunrise', 'Tomorrow', 'Future'
    ])];
  }
  function parseRecipe(data, name) {
    if (!data || !Array.isArray(data.steps) || data.steps.length > 500) return null;
    const steps = data.steps.map(step => ({ a: step && step.a && step.a.id, b: step && step.b && step.b.id, result: step && step.result && step.result.id }));
    if (!steps.length || steps.some(step => [step.a, step.b, step.result].some(x => typeof x !== 'string' || !x.trim())) ||
        !steps.some(step => step.result.toLowerCase() === name.toLowerCase())) return null;
    return steps;
  }
  // One bounded request at a time between crafts; this does not block the
  // game indefinitely if the community service is slow or unavailable.
  async function lookupMarvelRecipe(name) {
    const url = new URL('https://infinibrowser.wiki/api/recipe');
    url.searchParams.set('id', name);
    const controller = new AbortController();
    let timeout;
    try {
      return await Promise.race([
        (async () => {
          const response = await window.fetch(url.href, { credentials: 'omit', signal: controller.signal });
          if (response.status === 404) return null;
          if (!response.ok) { const error = new Error('HTTP ' + response.status); error.status = response.status; throw error; }
          return parseRecipe(await response.json(), name);
        })(),
        new Promise((_, reject) => { timeout = setTimeout(() => { controller.abort(); reject(new Error('timed out')); }, 3000); })
      ]);
    } finally { clearTimeout(timeout); }
  }
  // Recipe service receives only the requested item name, not the save.
  button('research').onclick = async () => {
    pendingSpiderSearch = false;
    const target = field('target').value.trim();
    if (!target) { field('research').textContent = 'Enter a target first.'; return; }
    if (busy) { field('research').textContent = 'Wait for the current craft to finish, then try again.'; return; }
    pause('Looking up a recipe…');
    plan = null; focus = null; systematic = null;
    const version = ++researchVersion;
    button('research').disabled = true;
    searching = true;
    field('research').textContent = 'Checking Infinite Craft Browser…';
    try {
      // All external research shares a fixed time budget. Slow or unavailable
      // services must not prevent target exploration from starting.
      const researchDeadline = Date.now() + 12000;
      async function researchJSON(url) {
        const remaining = researchDeadline - Date.now();
        if (remaining <= 0) throw new Error('Research timed out');
        const controller = new AbortController();
        let deadlineTimer;
        try {
          return await Promise.race([
            (async () => {
              const response = await window.fetch(url, { credentials: 'omit', signal: controller.signal });
              return { ok: response.ok, status: response.status, data: response.ok ? await response.json() : null };
            })(),
            new Promise((_, reject) => { deadlineTimer = setTimeout(() => { controller.abort(); reject(new Error('Research timed out')); }, remaining); })
          ]);
        } finally { clearTimeout(deadlineTimer); }
      }
      async function recipeFor(name) {
        const url = new URL('https://infinibrowser.wiki/api/recipe');
        url.searchParams.set('id', name);
        const response = await researchJSON(url.href);
        if (response.status === 404) return null;
        if (!response.ok) { const error = new Error('Recipe service returned HTTP ' + response.status); error.status = response.status; throw error; }
        const data = response.data;
        return parseRecipe(data, name);
      }
      let steps = null, recipeUnavailable = false, recipeErrorStatus = null;
      try { steps = await recipeFor(target); } catch (error) { recipeUnavailable = true; recipeErrorStatus = error.status; }
      if (closed || version !== researchVersion) return;
      if (field('target').value.trim().toLowerCase() !== target.toLowerCase()) throw new Error('Target changed; search again');
      // Check the reported longer-name lead before optional encyclopedia calls,
      // so an unavailable or slow wiki cannot consume its research budget.
      const leadName = 'hi Spider-Man: Brand New Day';
      let leadSteps = null, leadChecked = false;
      if (!steps && !recipeUnavailable && marvelRoadmap(target).length &&
          !getItems().some(item => item.text.toLowerCase() === leadName.toLowerCase())) {
        try { leadSteps = await recipeFor(leadName); leadChecked = true; }
        catch (error) { recipeUnavailable = true; recipeErrorStatus = error.status; }
        if (closed || version !== researchVersion) return;
        if (field('target').value.trim().toLowerCase() !== target.toLowerCase()) throw new Error('Target changed; search again');
      }
      if (steps) {
        plan = { target, goal: target, steps, related: false };
        const roadmap = marvelRoadmap(target);
        focus = { target, terms: roadmap.slice(0, 20), recipeQueue: [] };
        if (roadmap.length) focus.marvelResearch = { names: roadmap, index: 0, nextAt: count + 3, retryAt: 0, disabled: false, force: false };
        field('research').textContent = `Found ${steps.length} recipe steps. Crafting missing items.`;
      } else {
        // Wikipedia links are contextual hints, not evidence of a game recipe.
        const params = new URLSearchParams({ action: 'query', format: 'json', formatversion: '2',
          prop: 'links|pageprops', ppprop: 'wikibase_item', plnamespace: '0', pllimit: '20', redirects: '1', titles: target, origin: '*' });
        let data = null, wikiUnavailable = false;
        try {
          const wiki = await researchJSON('https://en.wikipedia.org/w/api.php?' + params);
          if (!wiki.ok) throw new Error('Related-word research unavailable');
          data = wiki.data;
        } catch (_) { wikiUnavailable = true; }
        if (closed || version !== researchVersion) return;
        if (field('target').value.trim().toLowerCase() !== target.toLowerCase()) throw new Error('Target changed; search again');
        const page = data && data.query && data.query.pages && data.query.pages[0];
        const links = page && Array.isArray(page.links) ? page.links : [];
        const have = new Set(getItems().map(i => i.text.toLowerCase()));
        let related = [];
        const entityId = page && page.pageprops && page.pageprops.wikibase_item;
        if (typeof entityId === 'string' && /^Q[1-9]\d*$/.test(entityId)) {
          try {
            async function wikidata(params) {
              const query = new URLSearchParams({ action: 'wbgetentities', format: 'json', origin: '*', ...params });
              const response = await researchJSON('https://www.wikidata.org/w/api.php?' + query);
              if (!response.ok) throw new Error('Wikidata unavailable');
              return response.data;
            }
            const info = await wikidata({ ids: entityId, props: 'claims' });
            if (closed || version !== researchVersion) return;
            if (field('target').value.trim().toLowerCase() !== target.toLowerCase()) throw new Error('Target changed');
            const claims = info && info.entities && info.entities[entityId] && info.entities[entityId].claims || {};
            // At most one name per relationship. Focus changes priority, not
            // the actual game results. All Wikidata assertions are only hints.
            const catalog = [
              ['P57', 'director', 'people'], ['P161', 'cast', 'people'], ['P674', 'character', 'stories'],
              ['P50', 'author', 'books'], ['P170', 'creator', 'people'], ['P179', 'series', 'stories'],
              ['P136', 'genre', 'stories'], ['P840', 'setting', 'places'], ['P58', 'screenwriter', 'people'],
              ['P162', 'producer', 'people'], ['P86', 'composer', 'music'], ['P175', 'performer', 'music'],
              ['P676', 'lyricist', 'music'], ['P144', 'based on', 'stories'], ['P155', 'previous work', 'stories'],
              ['P156', 'next work', 'stories'], ['P921', 'subject', 'stories'], ['P123', 'publisher', 'books'],
              ['P407', 'language', 'books'], ['P178', 'developer', 'games'], ['P400', 'platform', 'games'],
              ['P176', 'manufacturer', 'games'], ['P272', 'studio', 'games'], ['P277', 'programming language', 'games'],
              ['P306', 'operating system', 'games'], ['P276', 'location', 'places'], ['P495', 'country of origin', 'places'],
              ['P17', 'country', 'places'], ['P131', 'administrative region', 'places'], ['P30', 'continent', 'places'],
              ['P36', 'capital', 'places'], ['P19', 'birthplace', 'people'], ['P27', 'citizenship', 'people'],
              ['P106', 'occupation', 'people'], ['P101', 'field', 'people'], ['P138', 'named after', 'stories'],
              ['P361', 'part of', 'stories'], ['P527', 'has part', 'stories'], ['P31', 'type', 'stories'],
              ['P279', 'subclass', 'stories'], ['P166', 'award', 'stories'], ['P750', 'distributor', 'stories'],
              ['P20', 'place of death', 'people'], ['P22', 'father', 'people'], ['P25', 'mother', 'people'],
              ['P26', 'spouse', 'people'], ['P37', 'official language', 'places'], ['P38', 'currency', 'places'],
              ['P39', 'position held', 'people'], ['P40', 'child', 'people'], ['P47', 'neighbor', 'places'],
              ['P53', 'family', 'people'], ['P54', 'sports team', 'sports'], ['P59', 'constellation', 'science'],
              ['P61', 'discoverer or inventor', 'science'], ['P65', 'discovery site', 'science'], ['P66', 'ancestral home', 'people'],
              ['P69', 'education', 'people'], ['P84', 'architect', 'places'], ['P85', 'anthem', 'music'],
              ['P87', 'librettist', 'music'], ['P88', 'commissioned by', 'stories'], ['P97', 'title', 'people'],
              ['P98', 'editor', 'books'], ['P103', 'native language', 'people'], ['P108', 'employer', 'people'],
              ['P110', 'illustrator', 'books'], ['P112', 'founder', 'people'], ['P115', 'home venue', 'sports'],
              ['P118', 'league', 'sports'], ['P119', 'burial place', 'people'], ['P121', 'item operated', 'games'],
              ['P122', 'form of government', 'places'], ['P126', 'maintained by', 'games'], ['P127', 'owner', 'games'],
              ['P129', 'interacts with', 'science'], ['P135', 'artistic movement', 'stories'], ['P137', 'operator', 'games'],
              ['P140', 'religion', 'people'], ['P141', 'conservation status', 'nature'], ['P149', 'architectural style', 'places'],
              ['P150', 'subdivision', 'places'], ['P159', 'headquarters', 'places'], ['P169', 'chief executive', 'people'],
              ['P171', 'parent taxon', 'nature'], ['P180', 'depicts', 'stories'], ['P183', 'endemic to', 'nature'],
              ['P184', 'doctoral advisor', 'science'], ['P185', 'doctoral student', 'science'], ['P186', 'made from', 'science'],
              ['P189', 'location of discovery', 'science'], ['P190', 'sister city', 'places'], ['P193', 'building contractor', 'places'],
              ['P195', 'collection', 'stories'], ['P196', 'minor planet group', 'science'], ['P199', 'organizational division', 'games'],
              ['P200', 'inflow', 'nature'], ['P201', 'outflow', 'nature'], ['P205', 'basin country', 'nature'],
              ['P206', 'near body of water', 'nature'], ['P237', 'coat of arms', 'places'], ['P241', 'military branch', 'people'],
              ['P263', 'official residence', 'places'], ['P264', 'record label', 'music'], ['P275', 'license', 'games'],
              ['P282', 'writing system', 'books'], ['P286', 'head coach', 'sports'], ['P287', 'designer', 'games'],
              ['P291', 'publication place', 'books'], ['P344', 'cinematographer', 'people'], ['P355', 'child organization', 'games'],
              ['P358', 'discography', 'music'], ['P360', 'list topic', 'stories'], ['P366', 'use', 'science'],
              ['P371', 'presenter', 'people'], ['P375', 'launch vehicle', 'science'], ['P376', 'astronomical location', 'science'],
              ['P397', 'parent astronomical body', 'science'], ['P398', 'child astronomical body', 'science'], ['P399', 'astronomical companion', 'science'],
              ['P403', 'watercourse mouth', 'nature'], ['P404', 'game mode', 'games'], ['P405', 'taxon author', 'nature'],
              ['P406', 'soundtrack release', 'music'], ['P408', 'software engine', 'games'], ['P412', 'voice type', 'music'],
              ['P413', 'team position', 'sports'], ['P414', 'stock exchange', 'games'], ['P417', 'patron saint', 'places'],
              ['P418', 'badge or sigil', 'stories'], ['P421', 'time zone', 'places'], ['P425', 'occupation field', 'people'],
              ['P427', 'taxonomic type', 'nature'], ['P488', 'chairperson', 'people'], ['P500', 'exclave of', 'places'],
              ['P501', 'enclave within', 'places'], ['P512', 'academic degree', 'people'], ['P516', 'powered by', 'science'],
              ['P520', 'armament', 'games'], ['P551', 'residence', 'people'], ['P607', 'conflict', 'stories'],
              ['P608', 'exhibition', 'stories'],
            ];
            const preferred = field('researchFocus').value;
            const properties = catalog.slice().sort((a, b) => (b[2] === preferred) - (a[2] === preferred));
            const records = [];
            for (const [property, relationship] of properties) {
              const values = Array.isArray(claims[property]) ? claims[property] : [];
              for (const claim of values.slice(0, 8)) {
                const value = claim && claim.mainsnak && claim.mainsnak.datavalue && claim.mainsnak.datavalue.value;
                const id = value && value.id;
                if (claim && claim.rank !== 'deprecated' && typeof id === 'string' && /^Q[1-9]\d*$/.test(id) && !records.some(row => row.id === id)) {
                  records.push({ id, relationship }); break;
                }
              }
              if (records.length >= 16) break;
            }
            if (records.length) {
              const labels = await wikidata({ ids: records.map(row => row.id).join('|'), props: 'labels', languages: 'en' });
              if (closed || version !== researchVersion) return;
              if (field('target').value.trim().toLowerCase() !== target.toLowerCase()) throw new Error('Target changed');
              related = records.map(row => ({ relationship: row.relationship,
                name: labels && labels.entities && labels.entities[row.id] && labels.entities[row.id].labels && labels.entities[row.id].labels.en && labels.entities[row.id].labels.en.value }))
                .filter(row => typeof row.name === 'string' && row.name.length > 0 && row.name.length <= 60);
            }
          } catch (_) { /* Fall back to article links when Wikidata is unavailable. */ }
        }
        if (closed || version !== researchVersion) return;
        if (field('target').value.trim().toLowerCase() !== target.toLowerCase()) throw new Error('Target changed; search again');
        // Search for close titles as well as relationships. Search results are
        // only candidates: a missing recipe or close spelling proves nothing.
        let similar = [];
        try {
          const search = new URLSearchParams({ action: 'query', list: 'search', srsearch: target,
            srlimit: '5', format: 'json', formatversion: '2', origin: '*' });
          const response = await researchJSON('https://en.wikipedia.org/w/api.php?' + search);
          if (response.ok) {
            const body = response.data;
            const results = body && body.query && Array.isArray(body.query.search) ? body.query.search : [];
            similar = results.map(row => row && row.title).filter(name => typeof name === 'string' && name.length <= 60 && similarName(name, target)).slice(0, 3);
          }
        } catch (_) { /* Continue with relationship hints. */ }
        if (closed || version !== researchVersion) return;
        if (field('target').value.trim().toLowerCase() !== target.toLowerCase()) throw new Error('Target changed; search again');
        const relationshipByName = new Map(related.map(row => [row.name.toLowerCase(), row.relationship]));
        for (const name of similar) if (!relationshipByName.has(name.toLowerCase())) relationshipByName.set(name.toLowerCase(), 'similar name');
        const roadmap = marvelRoadmap(target);
        const candidates = [...roadmap.slice(0, 6), ...similar, ...related.map(row => row.name), ...links.map(link => link.title), ...roadmap.slice(6)];
        const terms = [...new Set(candidates.filter(name => typeof name === 'string' && name.length <= 60 &&
          !name.includes('(') && name.toLowerCase() !== target.toLowerCase()))].slice(0, roadmap.length ? 20 : 12);
        focus = { target, terms, recipeQueue: [] };
        if (leadSteps) plan = { target, goal: leadName, steps: leadSteps, related: true, relationship: 'reported longer-name lead' };
        // Prefer a close item already in the player's collection. This also
        // works when the external research services cannot be reached.
        const excluded = new Set(field('exclude').value.split(',').map(x => x.trim().toLowerCase()).filter(Boolean));
        const localMatches = getItems().filter(item => !excluded.has(item.text.toLowerCase()) && (Number.isFinite(embeddedExcess(item.text, target)) || similarName(item.text, target)));
        localMatches.sort((a, b) => {
          const aExtra = embeddedExcess(a.text, target), bExtra = embeddedExcess(b.text, target);
          if (Number.isFinite(aExtra) || Number.isFinite(bExtra)) return aExtra - bExtra;
          return relevance(b.text, target) - relevance(a.text, target);
        });
        const localSimilar = localMatches[0] || null;
        // Keep community requests bounded even in thorough mode.
        const configuredDepth = Number(field('researchDepth').value);
        const depth = [1, 3, 5].includes(configuredDepth) ? configuredDepth : 3;
        const recipeCandidates = roadmap.length ? roadmap : terms;
        const lookupLimit = roadmap.length ? 20 : depth;
        const checkedRoadmap = new Set(leadChecked ? [leadName.toLowerCase()] : []);
        for (const name of (recipeUnavailable || (!roadmap.length && localSimilar) ? [] : [...new Set(recipeCandidates.filter(name => !have.has(name.toLowerCase()) && !checkedRoadmap.has(name.toLowerCase())))].slice(0, lookupLimit - checkedRoadmap.size))) {
          let relatedSteps;
          try { relatedSteps = await recipeFor(name); } catch (error) { recipeUnavailable = true; recipeErrorStatus = error.status; break; }
          if (closed || version !== researchVersion) return;
          if (field('target').value.trim().toLowerCase() !== target.toLowerCase()) throw new Error('Target changed; search again');
          checkedRoadmap.add(name.toLowerCase());
          if (relatedSteps) {
            const candidatePlan = { target, goal: name, steps: relatedSteps, related: true, relationship: relationshipByName.get(name.toLowerCase()) || (roadmap.length ? 'Marvel franchise hint' : 'linked topic') };
            if (!plan) plan = candidatePlan; else focus.recipeQueue.push(candidatePlan);
            if (!roadmap.length) break;
          }
        }
        if (roadmap.length) focus.marvelResearch = {
          names: roadmap.filter(name => !checkedRoadmap.has(name.toLowerCase())), index: 0,
          nextAt: count + 3, retryAt: recipeUnavailable ? Date.now() + (recipeErrorStatus === 429 ? 300000 : 60000) : 0,
          disabled: [401, 403].includes(recipeErrorStatus), force: false
        };
        const ownedSimilar = !plan && localSimilar;
        if (ownedSimilar) { focus.anchor = ownedSimilar.text; focus.anchorRemaining = 5; }
        const note = recipeUnavailable ? 'Recipe service unavailable' : 'No target recipe found';
        field('research').textContent = plan ? `${note}. Making related item ${plan.goal} (${plan.relationship})${focus.recipeQueue.length ? `; ${focus.recipeQueue.length} more related recipes queued` : ''}, then exploring toward ${target}.` :
          ownedSimilar ? `${note}. Combining ${ownedSimilar.text}, a close item you already have, toward ${target}.` :
          `${note}. Exploring toward ${target}${terms.length ? ' using related words: ' + terms.join(', ') : wikiUnavailable ? ' (related-word research unavailable)' : ' (no related words found)'}.`;

      }
      searching = false;
      button('toggle').click();
    } catch (error) {
      if (!closed && version === researchVersion) {
        field('research').textContent = `Recipe lookup failed: ${error.message || 'network error'}. Browser restrictions may block the service. Choose New discoveries to explore instead.`;
        pause('Recipe unavailable.');
      }
    } finally {
      if (!closed && version === researchVersion) { searching = false; button('research').disabled = false; }
    }
  };
  function startSpiderSearch() {
    // Do not change the target until an in-flight craft has finished: tick
    // must be able to attribute that result to its original target.
    if (busy) {
      pendingSpiderSearch = true;
      pause('Finishing this combination, then starting Spider-Man: Brand New Day.');
      field('research').textContent = 'Spider-Man search queued until the current craft finishes.';
      return;
    }
    pendingSpiderSearch = false;
    field('target').value = spiderTarget;
    // Invoke the existing research flow, including its target/recipe fallback
    // and request-version guard, even if a prior lookup is still pending.
    button('research').onclick();
  }
  button('spider').onclick = startSpiderSearch;
  button('discoveries').onclick = () => {
    pendingSpiderSearch = false;
    if (busy) { field('research').textContent = 'Wait for the current craft to finish, then try again.'; return; }
    researchVersion++;
    searching = false;
    button('research').disabled = false;
    plan = null; focus = null; systematic = null;
    field('research').textContent = 'Exploring untried combinations for new items.';
    if (!running) button('toggle').click();
  };
  button('toggle').onclick = () => {
    if (pendingSpiderSearch) { pendingSpiderSearch = false; pause('Queued Spider-Man search cancelled.'); return; }
    if (searching) { status('Wait for the recipe lookup to finish.'); return; }
    if (running) { pause(); return; }
    singleStep = false; running = true; button('toggle').textContent = '⏸ Pause';
    if (!busy) tick(); else status('Finishing the current combination…');
  };
  button('step').onclick = () => {
    if (running || busy || searching) { status('Pause and wait for the current task before using One step.'); return; }
    singleStep = true; running = true; button('toggle').textContent = '⏸ Pause';
    tick();
  };
  function downloadJSON(name, data) {
    const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
    const link = document.createElement('a');
    link.href = url; link.download = name; link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  button('exportLog').onclick = () => {
    if (!sessionLog.length) { status('No activity to download yet.'); return; }
    downloadJSON('infinite-craft-activity.json', { save, activity: sessionLog });
  };
  button('exportCollection').onclick = () => {
    downloadJSON('infinite-craft-collection.json', {
      save, exportedAt: new Date().toISOString(),
      items: getItems().map(item => ({ text: item.text, emoji: item.emoji || '', firstDiscovery: item.discovery === true }))
    });
  };
  button('export').onclick = () => {
    if (!firstHistory.length) { status('No confirmed first discoveries to download yet.'); return; }
    downloadJSON('infinite-craft-first-discoveries.json', { save, firstDiscoveries: firstHistory });
  };
  button('resetLearning').onclick = () => {
    if (!confirm('Reset ingredient success rates for this save? Your items, discoveries and tried pairs will be kept.')) return;
    learning.clear(); targetLearning.clear(); persist();
    status('Ingredient learning reset.');
  };
  button('clearLog').onclick = () => { sessionLog = []; renderLog(); };
  function onKey(event) {
    if (event.altKey && event.shiftKey && !event.ctrlKey && !event.metaKey && event.key.toLowerCase() === 'p' && !event.repeat) {
      event.preventDefault();
      button('toggle').click();
    }
  }
  document.addEventListener('keydown', onKey);
  button('clear').onclick = () => {
    if (!confirm('Forget the helper’s tried pairs for this save? Your game collection will not be deleted.')) return;
    tried.clear(); systematic = null; persist(); stats();
  };
  function close() { closed = true; pendingSpiderSearch = false; pause(); document.removeEventListener('keydown', onKey); if (window.fetch === wrappedFetch) window.fetch = originalFetch; panel.remove(); if (window.infinityExplorer === api) delete window.infinityExplorer; }
  button('close').onclick = close;
  // Save only helper controls, not the target or collection, separately per save.
  const settingsFields = ['speed', 'goal', 'targetMode', 'researchFocus', 'researchDepth', 'firstAction', 'serverErrorAction', 'maxAttempts', 'maxNew', 'maxFirst', 'maxMinutes', 'maxDry', 'exclude'];
  try {
    const saved = JSON.parse(localStorage.getItem(settingsKey) || '{}');
    for (const name of settingsFields) {
      const value = saved[name];
      if (typeof value !== 'string' || value.length > 500) continue;
      if (name === 'speed' && !['1000', '2000', '5000'].includes(value)) continue;
      if (name === 'targetMode' && !['all', 'smart'].includes(value)) continue;
      if (name === 'goal' && !['balanced', 'first', 'new'].includes(value)) continue;
      if (name === 'serverErrorAction' && !['skip', 'pause'].includes(value)) continue;
      if (name === 'researchDepth' && !['1', '3', '5'].includes(value)) continue;
      if (name === 'firstAction' && !['continue', 'pause'].includes(value)) continue;
      if (name === 'researchFocus' && !['auto', 'people', 'stories', 'games', 'music', 'places', 'books', 'nature', 'science', 'sports'].includes(value)) continue;
      if (name.startsWith('max') && value !== '' && (!Number.isFinite(Number(value)) || Number(value) < 0)) continue;
      field(name).value = value;
    }
  } catch (_) { /* Defaults are safe when storage is unavailable. */ }
  function saveSettings() {
    try {
      localStorage.setItem(settingsKey, JSON.stringify(Object.fromEntries(settingsFields.map(name => [name, field(name).value]))));
    } catch (_) { status('Unable to save controls; they will reset on reload.'); }
  }
  for (const name of settingsFields) field(name).addEventListener('change', saveSettings);
  field('collectionSearch').addEventListener('input', stats);
  field('logFilter').addEventListener('change', renderLog);
  const api = { close, pause, start: () => { if (!running) button('toggle').click(); } };
  window.infinityExplorer = api;
  stats();
  button('toggle').click();
})();
