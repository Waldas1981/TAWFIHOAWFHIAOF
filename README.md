# Infinite Craft Explorer

A paste-in helper for [Infinite Craft](https://neal.fun/infinite-craft/) that uses the game's own crafting function. It reads the current collection, starts exploring automatically, and uses at most one craft at a time with a two-second wait between attempts by default. The **Speed** menu offers Fast (one second) and Gentle (five seconds); the wait starts after each craft completes.

## Use it

1. Open Infinite Craft and wait for it to load. Back up your game save first if it matters to you.
2. Open `infinity-helper.js` in this repository and copy **the entire file** (use Raw on GitHub).
3. On the game page open developer tools: **F12** or **Ctrl+Shift+J** on Windows/Linux, **Cmd+Option+J** on Mac. Select **Console**.
4. Paste the code and press Enter. Only paste console code you have read and trust. Chrome may require you to type `allow pasting` first.
5. The helper starts exploring. To look for a specific item, enter its name and click **Find recipe**. To return to exploring new combinations, click **New discoveries**. If a craft is in progress, wait for it to finish before switching modes.

**Find recipe** sends only the target name to the community [Infinite Craft Browser](https://infinibrowser.wiki/) recipe service. If it returns a valid lineage, the helper skips items you already have and crafts the missing steps. If no target recipe is found, it checks Wikipedia for linked topics, looks up recipes for up to three related names, and may craft one related item before exploring toward the target. It uses those linked names and its past attempts as hints, not as proof that a combination will work. The target is sent to Wikipedia and related names may also be sent to Infinite Craft Browser; your collection and save are not sent. It pauses if an ingredient is missing or the game's actual result differs from the recipe. Wikipedia links may be irrelevant. If either research service is unavailable, the helper can still explore toward the target using the hints it has; it does not treat service errors as proof the target is undiscovered. A missing recipe does not mean the item has never been made. Recipe data can be incomplete or outdated, and the game or browser may block cross-site requests, in which case lookup cannot work. The service's privacy policy applies; don't use private information as a target.

**New discoveries** explores untried pairs in your current collection, prioritizing recent items, longer multiword ingredients, existing first discoveries, and ingredients that previously produced new items or first discoveries while still exploring other combinations. After 12 attempts without an item new to your collection, it temporarily favors less-used ingredients to escape a dry spell; the counter resets when a new item is found. This does not guarantee a worldwide first discovery. It can find items new to your collection; a worldwide first discovery means the game says nobody has made the item before. The panel counts those separately from items merely new to your own collection. It reports first discoveries only when it can observe the game confirming one; otherwise the status is unknown, not proof the item is old. Infinite Craft has effectively limitless combinations, so finding *everything* or any first discovery cannot be guaranteed. These are only heuristics: unusual-looking ingredients can still produce ordinary results or Nothing. It cannot know whether an item is a worldwide first until the game says so. This is a lightweight heuristic, not a full AI model.

The **First discovery history** panel records confirmed first discoveries made while the helper is running, including the two ingredients. It keeps the latest 1,000 per game save in browser storage and has a **Download history** button for a JSON backup. It does not reconstruct older discoveries or record unconfirmed results.

Use **Pause** to stop scheduling new combinations, or **✕** to remove the panel. An already running craft may still finish and be saved. Reloading also removes the panel. **Forget tried pairs** clears the helper's pair history for the current save, not the game's items or learned success rates; recipes already recorded in the game are still skipped during exploration. Browser storage must be available for history and learning to survive a reload. Switching saves requires pasting the script again.

Confirmed “Nothing” results are remembered. Unconfirmed results are not marked as tried. For game-server HTTP 500, 502, 503 or 504, the helper retries the same pair at most twice, after 10 and 30 seconds, then pauses if it still fails. Other errors, including rate limits, pause immediately. A server error does not mean the word is a first discovery. If the site rate-limits you, the helper pauses; wait before restarting and consider Gentle speed. If the game changes its internal interface, stop and try later; the helper does not bypass protections. It uses undocumented game internals, so it may stop working after an update.

## Tests

Run `node --test tests/explorer.test.cjs`. The tests use a simulated game; they do not verify the live game or cross-origin access to the recipe service.

## Smart controls

Open **Smart controls** in the panel to set automatic stop limits for attempts, items new to your collection, confirmed worldwide first discoveries, elapsed minutes, or attempts since the last item new to your collection. Zero disables a limit. Limits are checked before and after each craft; they do not cancel a request already in flight. Minutes are measured from opening the helper, including paused time. To continue after a limit, raise or clear it and press Start.

You can exclude exact ingredient names (comma-separated) from exploration without deleting them; known recipe steps ignore exclusions. **Reset learning** clears success-rate learning only; **Clear log** clears the visible session log. Alt+Shift+P pauses or resumes. Speed, goal, exclusions and stop limits are saved separately for each game save when you change them; counters and elapsed time reset when the helper is reloaded.

Use **Goal** to favor first discoveries or items new to your collection, or leave it on Balanced. This changes the selection heuristic, not the game’s results. Search the collection in the panel or download a JSON list of the full visible collection; that list is not a complete game-save backup.

While paused, **One step** performs one combination and pauses again. In Smart controls, choose **After first discovery → Pause** to stop whenever the game confirms a worldwide first. The Activity filter can show first discoveries, new-to-you items, or Nothing results; **Download activity** exports up to the latest 300 session entries (regardless of the filter). The panel displays up to 50 matching entries. Clearing the log also clears the session activity available to download, but not saved first-discovery history.

## How the learning works

The selection heuristic combines observed ingredient outcomes with a bounded uncertainty bonus, giving less-tested ingredients a chance alongside previously productive ones. This is inspired by the exploration/exploitation idea in [upper-confidence-bound bandits](https://www.stats.ox.ac.uk/~rebeschi/teaching/AFoL/22/material/lecture15.pdf), but this game's changing ingredient pool and pair interactions mean it is **not** a standard UCB algorithm and its theoretical guarantees do not apply. Only observed results train it; server failures do not. An unknown first-discovery status is not treated as a confirmed negative. Older learning data did not track that distinction, so its unknown history is conservatively excluded from first-discovery negative counts.

This is a small local decision heuristic, not a language model or a general intelligence. It has not been benchmarked against other strategies, and neither better results nor a particular target are guaranteed. [Google's ML guidance](https://developers.google.com/machine-learning/guides/rules-of-ml) discusses why feedback loops and representative evaluation matter; the simulated tests here check functionality, not discovery effectiveness.
