# Infinite Craft Explorer

A paste-in console helper for [Infinite Craft](https://neal.fun/infinite-craft/). It uses the game's own crafting function to try pairs from your collection, shows what happened, and remembers tried pairs separately for each game save. It starts **automatically** after you paste it and makes at most one request at a time, with a 3-second wait between attempts.

## Use it

1. Open Infinite Craft and wait for it to load. Back up your game save first if it matters to you.
2. Open `infinity-helper.js` in this repository and copy **the entire file** (use the Raw view on GitHub).
3. On the game page, open developer tools: **F12** or **Ctrl+Shift+J** on Windows/Linux, **Cmd+Option+J** on Mac. Select **Console**.
4. Paste the code, press Enter, and the panel will start combining items automatically. Only paste console code you have read and trust. Chrome may require you to type `allow pasting` first.
5. Optionally enter a target such as `Dragon`. The helper favors items whose names share whole words with the target and stops if it finds an exact match. It also learns which ingredients have produced new items before, favors recent discoveries, and still tries random pairs to explore. Its per-ingredient results are stored separately for each save in browser storage; clearing tried pairs does not reset this learning. It does **not** know every recipe or guarantee it can find a target or everything.

Use **Pause** to stop scheduling new combinations, or **✕** to remove the panel. An already running craft may still finish and be saved. Reloading the page also removes the panel. **Forget tried pairs** clears only the helper's pair history for the current save, not the game's items. Browser storage must be available for history to survive a reload. Switching saves requires pasting the script again.

The panel shows your current game collection and logs recent attempts and counts items that were new to your collection, not necessarily worldwide first discoveries. Confirmed “Nothing” results and recipes already in your save are remembered. Unconfirmed results are not marked as tried; the helper pauses on errors. If crafting throws an error, the helper pauses rather than repeatedly retrying. If the site rate-limits you or the game changes its internal interface, stop and try later; this helper does not bypass protections. Since the helper uses undocumented game internals, it may stop working after a game update.

## Research and smart choices

Enter a target and optionally click **Research target**. This sends that target text to the public English Wikipedia API (not your game collection or save); its privacy policy applies. The helper extracts a few words from the matching article and uses whole-word matches to them as extra hints when scoring ingredients; a partial word such as “cat” in “caterpillar” does not count. It still explores some other untried combinations, since useful ingredients may have unrelated names. If Wikipedia has no exact article, is blocked, or is offline, crafting can continue without research. Research is not saved, and changing the target discards its influence. Don't enter private information as a target.

The built-in decision maker is a lightweight heuristic, **not a large AI model**: it learns ingredient success rates and uses recent discoveries, whole-word target matches, and optional research words to rank sampled pairs. It cannot understand recipes like a person, predict results reliably, or guarantee finding the target. The game still decides every actual result.
