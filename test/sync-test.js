const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// Headless Chromium may report the page as hidden; the resume handler needs "visible".
Object.defineProperty(document, "visibilityState", { get: () => "visible", configurable: true });
const resume = () => document.dispatchEvent(new Event("visibilitychange"));

// A legal deck built from the real card data, so checkDeck is tested on real cards.
function legalDeck() {
  const reps = Object.values(firstOf);
  for (const L of reps.filter((c) => c.type === "Legend" && c.tags.length)) {
    const champ = reps.find((c) => isChampionFor(c, L) && !BANNED.has(nameKey(c.name)));
    if (!champ) continue;
    const ok = (c) => allowedIn(c, L) && !BANNED.has(nameKey(c.name)) && c !== champ;
    const main = reps.filter((c) => ok(c) && MAIN_TYPES.has(c.type) && c.super !== "Signature" && !isChampionFor(c, L)).slice(0, 13);
    const rune = reps.find((c) => ok(c) && c.type === "Rune");
    const fields = reps.filter((c) => ok(c) && c.type === "Battlefield").slice(0, 3);
    if (main.length < 13 || !rune || fields.length < 3) continue;
    return { L, champ, deck: { id: "t", name: "Test", legend: L.id, champion: champ.id,
      cards: Object.fromEntries([...main.map((c) => [c.id, 3]), [rune.id, 12], ...fields.map((c) => [c.id, 1])]) } };
  }
  throw new Error("no legend in the data can make a legal test deck");
}

(async () => {
  const out = [], ok = (name, cond) => out.push((cond ? "PASS " : "FAIL ") + name);
  try {
    while (!cards.length) await sleep(100);  // cards.json is real I/O, not virtual time
    await sleep(300);
    const c = byId["ogn-001-298"], add = c.t.add;
    const server = () => __db.find((r) => r.card_id === c.id && r.user_id === "u1")?.n;
    const queued = () => JSON.parse(localStorage.getItem("rb-pending") || "{}");
    const removeOne = (x = c) => { x.t.tile.querySelector(".art").click(); $("#card-body .stepper button").click(); $("#card").close(); };

    if (location.search.includes("nodecks")) {
      $("#email").value = "me@example.com"; $("#password").value = "pw"; $("#login").requestSubmit();
      await sleep(1000);
      add.click();
      await sleep(1000);
      ok("a missing decks table doesn't stop the collection saving", server() === 3 && editable());
      location.hash = "decks"; await sleep(100);
      ok("with no decks table, New deck is off and the reason is shown", $("#new-deck").disabled && !$("#no-decks").hidden
        && $("#no-decks").textContent.includes("public.decks"));
    } else if (location.search.includes("restart")) {
      await sleep(1000);
      ok("a deck link opened before the decks load shows the deck", location.hash === "#deck-33333333-3333-4333-8333-333333333333"
        && !$("#view-deck").hidden && $("#deck-name").value === "Linked deck");
      __recover(); await sleep(50);
      ok("a reset link opens the new-password form", !$("#login").hidden && $("#email").hidden && $("#login-go").textContent === "Save password");
      $("#password").value = "evenlonger"; $("#login").requestSubmit(); await sleep(100);
      ok("the new password is saved and the form closes", __newPassword === "evenlonger" && $("#login").hidden);
      ok("a change queued before closing the app saves on the next start", server() === 5 && qty(c) === 5 && !Object.keys(queued()).length);
      location.hash = "collection"; await sleep(100);
      ok("the Per row picked before closing the app applies on the next start", getComputedStyle($("#grid")).gridTemplateColumns.split(" ").length === 5
        && [...document.querySelectorAll("select.per-row")].every((s) => s.value === "5"));
    } else {
      // Deck rules on real cards
      const { L, champ, deck } = legalDeck();
      const chk = (d) => checkDeck(d);
      ok("a 40-card deck with 12 runes and 3 battlefields is legal", chk(deck).legal && chk(deck).main === 40);
      const four = structuredClone(deck); four.cards[Object.keys(deck.cards)[0]] = 4;
      ok("four copies of one card is flagged", chk(four).issues.some((t) => t.includes("limit is 3")));
      const outside = Object.values(firstOf).find((x) => x.type === "Unit" && !fitsDomains(x, L));
      const off = structuredClone(deck); off.cards[outside.id] = 1;
      ok("a card outside the legend's domains is flagged", chk(off).issues.some((t) => t.includes("is outside")));
      const runeId = Object.keys(deck.cards).find((id) => byId[id].type === "Rune");
      const shortRunes = structuredClone(deck); shortRunes.cards[runeId] = 11;
      ok("11 runes is flagged", chk(shortRunes).issues.some((t) => t.includes("exactly 12")));
      const fieldId = Object.keys(deck.cards).find((id) => byId[id].type === "Battlefield");
      const twice = structuredClone(deck); twice.cards[fieldId] = 2;
      ok("a repeated battlefield is flagged", chk(twice).issues.some((t) => t.includes("all be different")));
      const otherSig = Object.values(firstOf).find((x) => x.super === "Signature" && !x.tags.some((t) => L.tags.includes(t)));
      const sig = structuredClone(deck); sig.cards[otherSig.id] = 1;
      ok("another champion's Signature card is flagged", chk(sig).issues.some((t) => t.includes("another champion")));
      const noChamp = structuredClone(deck); noChamp.champion = null;
      ok("a deck without a Chosen Champion is flagged", chk(noChamp).issues.some((t) => t.includes("Chosen Champion")));
      const starter = byId["ogs-019-024"], promo = byId["opp-019-024"];  // Master Yi - Wuju Bladesman (Starter), and without the label
      ok("a starter printing is the same card as its other printings", nameKey(starter.name) === nameKey(promo.name)
        && printings[nameKey(promo.name)].includes(starter) && plainName(starter) === plainName(promo));
      const plain = (x) => !x.variant && !LABEL.test(x.name);
      ok("decks use a printing without a label whenever the card has one",
        Object.entries(printings).every(([k, ps]) => !ps.some(plain) || plain(firstOf[k])));

      ok("signed-out view is read-only", document.body.classList.contains("ro") && !$("#login").hidden);
      const mode = (m) => document.querySelector(`.login-alt [data-mode="${m}"]`).click();
      mode("signup"); $("#email").value = "new@example.com"; $("#password").value = "longenough"; $("#login").requestSubmit();
      await sleep(100);
      ok("Create account signs up and asks to confirm by email", __signups.includes("new@example.com")
        && $("#status").textContent.includes("confirmation link") && $("#login-go").textContent === "Sign in");
      mode("reset");
      ok("the reset form asks only for an email", $("#password").hidden && !$("#email").hidden);
      $("#email").value = "me@example.com"; $("#login").requestSubmit();
      await sleep(100);
      ok("Forgot password sends a reset link", __resets.includes("me@example.com") && $("#status").textContent.includes("on its way"));
      $("#email").value = "me@example.com"; $("#password").value = "pw"; $("#login").requestSubmit();
      await sleep(10);
      add.click();
      await sleep(1000);
      ok("taps before the first load on a new device are ignored", qty(c) === 2 && server() === 2 && __calls === 0);
      ok("loads all 1202 saved rows across 1000-row pages", Object.keys(saved).length === 1202);
      const kda = byId["rad-sp4-005"], oldRow = () => __db.find((r) => r.card_id === "rad-sp4-005|k-da-special-art-card");
      ok("a count saved under an old duplicate id shows on the real card, and loading writes nothing",
        qty(kda) === 1 && oldRow().n === 1 && !__db.some((r) => r.card_id === "rad-sp4-005") && __calls === 0);

      add.click(); add.click(); add.click();
      await sleep(1000);
      ok("three quick taps saved in one request", __calls === 1 && server() === 5);
      ok("the tile shows the count", c.t.qty.textContent === "5" && !c.t.tile.classList.contains("missing"));
      const expected = cards.reduce((sum, x) => sum + qty(x) * (prices[x.id] || 0), 0);
      location.hash = "stats"; await sleep(50);
      ok("the value counter is on Stats, copies times trend price", $("#view-stats")?.hidden === false
        && prices[c.id] > 0 && !$("#worth").hidden && $("#worth-value").textContent === euro(expected)
        && Math.abs(expected - 5 * prices[c.id] - prices[kda.id]) < 1e-9);  // plus the K/DA card saved under its old id
      ok("the shown count follows taps", $("#count").textContent.endsWith(", 2 owned"));  // this card and the K/DA one
      const chip = (key, value) => document.querySelector(`#filter-groups .chip[data-key="${key}"][data-value="${value}"]`).click();
      chip("show", "spares");
      ok("Spares shows copies beyond a playset", !c.t.tile.hidden && kda.t.tile.hidden && $("#count").textContent.startsWith("1 card with spares, 2 spare copies"));
      chip("show", "missing");
      $("#export-wants").click();
      const parts = [...document.querySelectorAll("#export-body textarea")].map((t) => t.value.split("\n"));
      const wantLines = parts.flat();
      ok("the missing cards copy as a Cardmarket wants list", $("#export").open && wantLines.length > 1000
        && wantLines.every((l) => /^1x \S/.test(l) && !l.includes(" - ")) && parts.every((x) => x.length <= 150) && parts.length > 1);
      $("#export").close();
      ok("with every owned card priced, there's nothing to show", $("#show-unpriced").hidden);
      const token = cards.find((x) => x.super === "Token" && prices[x.id] == null);
      token.t.add.click(); await sleep(50);
      // Filters left on Collection must not hide what Show which promises.
      $("#q").value = "zzz"; $("#q").dispatchEvent(new Event("input"));
      document.querySelector(`#sets [data-set="${sets.find((x) => x.id !== token.set).id}"]`).click();
      chip("domain", DOMAINS[0]);
      $("#show-unpriced").focus(); $("#show-unpriced").click(); await sleep(50);
      ok("after 'Show which' the keyboard focus is on the Collection heading, not lost", document.activeElement === $("#view-collection h1"));
      const visible = cards.filter((x) => !x.t.tile.hidden);
      ok("'Show which' on Stats opens Collection with exactly the owned cards without a price", !$("#view-collection").hidden
        && visible.length === 1 && visible[0] === token
        && $("#worth-label").textContent.includes("1 owned card has no price"));
      ok("'Show which' clears the search and set left on Collection, and says so", $("#q").value === ""
        && document.querySelector('#sets [data-set="all"]').getAttribute("aria-pressed") === "true"
        && [...$("#sets").querySelectorAll(".chip")].filter((x) => x.getAttribute("aria-pressed") === "true").length === 1);
      token.t.tile.querySelector(".art").click(); $("#card-body .stepper button").click(); $("#card").close(); await sleep(50);
      chip("show", "all"); chip("sort", "price-desc");
      // The main sets get the strip; promos, bundles and the starter box sit behind one Other sets chip.
      const pressed = (sel) => document.querySelector(sel)?.getAttribute("aria-pressed") === "true";
      const extras = new Set(sets.filter((x) => !x.main).map((x) => x.id));
      const strip = [...document.querySelectorAll("#main-sets .chip")].map((b) => b.dataset.set);
      ok("the set strip holds All sets, the main sets newest first and Other sets", strip.join() === ["all", ...sets.filter((x) => x.main).map((x) => x.id), "other"].join()
        && !strip.includes("OGS") && $("#other-sets")?.hidden === true);
      document.querySelector('#sets [data-set="other"]')?.click();
      const others = cards.filter((x) => !x.t.tile.hidden);
      ok("Other sets shows every card outside the main sets and opens their own strip", others.length === cards.filter((x) => extras.has(x.set)).length
        && others.every((x) => extras.has(x.set)) && !$("#other-sets").hidden
        && [...$("#other-sets").children].map((b) => b.dataset.set).join() === [...extras].join());
      document.querySelector('#other-sets [data-set="PR"]')?.click();
      ok("picking one of the other sets keeps their strip open and marks both chips", cards.filter((x) => !x.t.tile.hidden).every((x) => x.set === "PR")
        && !$("#other-sets").hidden && pressed('#sets [data-set="other"]') && pressed('#other-sets [data-set="PR"]'));
      document.querySelector('#sets [data-set="all"]').click();
      ok("All sets closes the other sets' strip", $("#other-sets").hidden && !pressed('#sets [data-set="other"]'));
      // Per row: one choice for every card grid, from any view's picker, kept on this device; auto fits the width again.
      const perRow = () => [...document.querySelectorAll("select.per-row")], cols = () => getComputedStyle($("#grid")).gridTemplateColumns.split(" ").length;
      const pickRow = (s, v) => { s.value = v; s.dispatchEvent(new Event("change")); }, autoCols = cols();
      pickRow(perRow()[1], "2"); await sleep(50);
      ok("Per row, picked in another view, sets the collection's columns and every picker, and is kept",
        perRow().length === 4 && autoCols !== 2 && cols() === 2 && perRow().every((s) => s.value === "2") && local.get("rb-per-row") === 2);
      pickRow(perRow()[0], ""); await sleep(50);
      ok("Per row: auto fits the width again", cols() === autoCols && perRow().every((s) => s.value === "") && local.get("rb-per-row") === 0);
      // A signature shown with its unsigned printing's picture says it's the signed card, on its tile and in its details.
      // Made from a real signature, so the check holds whichever pictures the sources lack today.
      const signedCard = cards.find((x) => x.variant === "Signature" && cards.some((y) => y.name === x.name && y.variant === "Overnumbered"));
      const twin = cards.find((x) => x.name === signedCard.name && x.variant === "Overnumbered");
      const lent = { ...signedCard, art: true, artFrom: twin.id }, own = { ...signedCard, art: true, artFrom: undefined };
      openCard(lent); await sleep(50);
      ok("a signature shown with its unsigned printing's picture is marked Signed, and its details say the picture lacks the signature",
        makeTile(lent).tile.querySelector(".signed")?.textContent === "Signed" && !makeTile(own).tile.querySelector(".signed")
        && $("#card-body").textContent.includes(`No picture of the signed card yet; this one is ${shortSet(sets.find((s) => s.id === twin.set))} ${twin.no}, without the signature.`));
      $("#card").close();
      const first = byId[$("#grid").querySelector(".tile:not([hidden]) .art").dataset.id];
      ok("sorting by price puts the dearest card first", prices[first.id] === Math.max(...Object.values(prices)));
      chip("sort", "cost");
      const costs = [...$("#grid").querySelectorAll(".tile")].slice(0, 300).map((t) => byId[t.querySelector(".art").dataset.id].cost ?? 99);
      ok("sorting by energy cost orders the grid", costs.every((x, i) => i === 0 || costs[i - 1] <= x));
      chip("sort", "set");

      add.click(); await sleep(620); add.click();  // second tap lands while the first save is in flight
      await sleep(1000);
      ok("a tap during a save is not lost", server() === 7 && qty(c) === 7 && !Object.keys(queued()).length);

      removeOne();
      await sleep(1000);
      ok("the card sheet removes a copy", server() === 6);
      const hook = byId["ogn-242-298"];
      hook.t.tile.querySelector(".art").click();
      ok("a banned card says so on its tile and in its details", !!hook.t.tile.querySelector(".ban") && !!$("#card-body .banned") && !c.t.tile.querySelector(".ban"));
      $("#card").close();
      ok("every name on the ban list is a card", [...BANNED].every((k) => firstOf[k]));
      c.t.tile.querySelector(".art").click();
      const link = document.querySelector('#card-body a[href*="cardmarket.com"]');
      const term = (a) => new URL(a.href).searchParams.get("searchString");
      ok("the card sheet links to a Cardmarket search for the card", term(link) === "Blazing Scorcher" && link.target === "_blank");
      $("#card").close();
      const legend = Object.values(firstOf).find((x) => x.type === "Legend" && x.name.includes(" - "));
      openCard(legend);
      ok("legend names are searched the way Cardmarket writes them",
        term(document.querySelector('#card-body a[href*="cardmarket.com"]')) === plainName(legend).replace(/ - /g, ", ") && !term(document.querySelector('#card-body a[href*="cardmarket.com"]')).includes(" - "));
      $("#card").close();

      __latency = 700;  // a slow load; the save below would finish first without serialising
      resume(); await sleep(10); add.click();
      await sleep(4000);
      __latency = 50;
      ok("a load running during a save doesn't bring back old counts", server() === 7 && qty(c) === 7);

      __fail = true; add.click();
      await sleep(1000);
      ok("a failed save keeps the change on the device and says so", queued()[c.id] === 8 && server() === 7 && $("#status").classList.contains("err"));
      __fail = false; resume();
      await sleep(500);
      ok("the queued change saves when the app comes back", server() === 8 && !Object.keys(queued()).length);

      // Deck builder flow
      location.hash = "decks"; await sleep(100);
      $("#new-deck").click(); await sleep(100);
      const id = location.hash.slice(6);
      ok("New deck opens the legend picker", location.hash.startsWith("#deck-") && !$("#legend-pick").hidden);
      document.querySelector(`#legend-grid .art[data-id="${L.id}"]`).click(); await sleep(50);
      ok("picking a legend shows only cards that fit it", !$("#editor").hidden && pool.tiles.size > 0
        && [...pool.tiles.keys()].every((k) => allowedIn(firstOf[k], L)));
      pool.tiles.get(nameKey(champ.name)).add.click(); await sleep(50);
      ok("the first champion added becomes the Chosen Champion", deckOf(id).champion === champ.id);
      [...document.querySelectorAll("#decklist button")].find((x) => x.textContent === "Copy missing cards for Cardmarket").click();
      ok("a deck's missing cards copy as a wants list with counts", $("#export").open
        && $("#export-body textarea").value.split("\n").includes(`1x ${cmName(L)}`));
      $("#export").close();
      await sleep(1000);
      ok("the deck saves to the database", __decks.find((x) => x.id === id)?.legend === L.id);
      window.confirm = () => true;
      $("#delete-deck").click(); await sleep(1000);
      ok("deleting a deck removes it", !__decks.some((x) => x.id === id) && location.hash === "#decks" && !deckOf(id));

      // Stats: set completion counts cards, whichever printing of a card you own
      const alt = cards.find((x) => x.set === "RAD" && x.variant === "Alt art" && !ownedByName(nameKey(x.name)));
      const base = printings[nameKey(alt.name)].find((x) => x.set === "RAD" && !x.variant);
      const nums = () => {
        const m = (document.querySelector('#stat-sets [data-set="RAD"]')?.textContent ?? "").match(/(\d+) of (\d+) cards.*?(\d+) of (\d+) printings/s);
        return m ? [+m[1], +m[3]] : [NaN, NaN];
      };
      location.hash = "stats"; await sleep(50);
      const [x0, a0] = nums();
      alt.t.add.click(); await sleep(50);
      const [x1, a1] = nums();
      base.t.add.click(); await sleep(50);
      const [x2, a2] = nums();
      ok("set completion counts a card once whichever printing you own", x1 === x0 + 1 && a1 === a0 + 1 && x2 === x1 && a2 === a1 + 1);
      const topCards = [...document.querySelectorAll("#stat-top .nm")].map((b) => byId[b.dataset.id]);
      const ownedPriced = cards.filter((x) => qty(x) > 0 && prices[x.id] != null).sort((a, b) => prices[b.id] - prices[a.id]);
      ok("Most valuable lists your dearest owned printings, at most 10, dearest first", topCards.length > 0
        && topCards.length === Math.min(10, ownedPriced.length) && topCards.every((x, i) => prices[x.id] === prices[ownedPriced[i].id]));
      const topLines = [...document.querySelectorAll("#stat-top .trade-line")];
      ok("a printing you own several copies of shows how many", topLines.some((l) => l.querySelector(".num").textContent.startsWith("×"))
        && topLines.every((l) => { const x = byId[l.querySelector(".nm").dataset.id]; return l.querySelector(".num").textContent === (qty(x) > 1 ? `×${qty(x)}` : ""); }));
      // The dearest printings are often an overnumbered and a signature under the very same name.
      const byName = new Map();
      for (const x of cards.filter((x) => prices[x.id] != null)) byName.set(x.name, [...(byName.get(x.name) || []), x]);
      const twins = [...byName.values()].filter((g) => g.length > 1)
        .sort((a, b) => Math.min(...b.map((x) => prices[x.id])) - Math.min(...a.map((x) => prices[x.id])))[0].slice(0, 2);
      for (const x of twins) x.t.add.click();
      await sleep(50);
      const label = (row) => row && [...row.children].filter((e) => !e.matches(".price, .num")).map((e) => e.textContent).join(" ");
      const twinRows = twins.map((x) => label(document.querySelector(`#stat-top .nm[data-id="${x.id}"]`)?.closest(".trade-line")));
      ok("Most valuable tells apart two printings with the same name", twinRows.every(Boolean) && twinRows[0] !== twinRows[1]);
      for (const x of twins) { x.t.tile.querySelector(".art").click(); $("#card-body .stepper button").click(); $("#card").close(); }
      await sleep(50);
      const [heldPrices, heldDate] = [prices, pricesDate];
      prices = {}; pricesDate = null; renderAll();  // what a failed prices.json load leaves
      ok("without prices, Stats hides the value and says prices aren't loaded", $("#worth").hidden
        && $("#stat-top").textContent === "Prices aren't loaded.");
      prices = heldPrices; pricesDate = heldDate; renderAll();

      // Meta decks: the real meta.json, checked against the real cards
      const metaProblems = (d) => {
        const L = byId[d.legend], chk = checkDeck(d);
        const misfits = L ? Object.keys(d.cards).filter((id) => !allowedIn(byId[id], L)) : [];
        return [...d.unknown, ...chk.issues, ...chk.warnings, ...misfits.map((id) => `${byId[id].name} can't go in this deck`),
          ...(/^https:\/\//.test(d.source) ? [] : [`source isn't an https link: ${d.source}`])];
      };
      const badMeta = meta.decks.map((d) => [d.name, metaProblems(d)]).filter(([, why]) => why.length);
      ok(`every meta deck names real cards, is legal and unbanned, and links to its source${badMeta.length ? `: ${JSON.stringify(badMeta)}` : ""}`,
        meta.decks.length > 0 && !!meta.updated && !badMeta.length);
      location.hash = "decks"; await sleep(50);
      const toMeta = document.querySelector('#view-decks .view-switch a[href="#meta"]');
      toMeta.focus(); toMeta.click(); await sleep(50);
      ok("the Decks/Meta switch keeps keyboard focus on itself", document.activeElement === document.querySelector('#view-meta .view-switch a[href="#meta"]'));
      location.hash = "meta"; await sleep(100);
      ok("Meta sits under Decks: the Decks tab and the Meta switch are current",
        document.querySelector(".tabbar [data-tab=decks]").getAttribute("aria-current") === "page"
        && document.querySelector('#view-meta .view-switch a[href="#meta"]')?.getAttribute("aria-current") === "page"
        && !document.querySelector('[data-tab="meta"]') && !!document.querySelector('[data-tab="stats"]'));
      // A second, cheaper list for one legend, so the grouping is exercised whatever meta.json holds.
      const [d0] = meta.decks, [k0] = Object.keys(d0.cards);
      meta.decks.push({ ...d0, id: "meta-test", player: "Test", cards: { [k0]: 1 } }); renderAll();
      const deckFor = (id) => meta.decks.find((d) => d.id === id), cost = (d) => deckNeeds(d).cost;
      const tiles = [...$("#meta-list").children].map((t) => ({ t, ds: [t, ...t.querySelectorAll("[data-id]")].map((x) => deckFor(x.dataset.id)) }));
      const ids = tiles.flatMap(({ ds }) => ds.map((d) => d?.id)).sort(), firstCost = tiles.map(({ ds }) => cost(ds[0]));
      const t0 = tiles.find(({ ds }) => ds[0].legend === d0.legend);
      ok("the Meta tab shows one tile per legend with every list once, cheapest to finish first",
        JSON.stringify(ids) === JSON.stringify(meta.decks.map((d) => d.id).sort())
        && tiles.every(({ ds }) => ds.every((d) => d.legend === ds[0].legend) && ds.every((d, i) => i === 0 || cost(ds[i - 1]) <= cost(d)))
        && new Set(tiles.map(({ ds }) => ds[0].legend)).size === tiles.length && firstCost.every((x, i) => i === 0 || firstCost[i - 1] <= x)
        && t0.ds[0].id === "meta-test" && t0.t.querySelector("details.more > summary")?.textContent === `${t0.ds.length - 1} more list${t0.ds.length > 2 ? "s" : ""}`
        && t0.t.querySelector(`details.more [data-id="${d0.id}"]`) !== null);
      const fold = () => $("#meta-list").querySelector('[data-id="meta-test"] details.more');
      fold().open = true; await sleep(50); renderAll();
      ok("a legend's other lists stay open when the page redraws", fold().open);
      const builds = [...$("#meta-list").querySelectorAll("button")].filter((b) => b.textContent === "Build this deck");
      const labels = builds.map((b) => b.getAttribute("aria-label") || "");
      ok("each Build this deck button says which list it builds", labels.every((x) => x.startsWith("Build this deck: "))
        && new Set(labels).size === labels.length && labels.length === meta.decks.length);
      meta.decks.pop(); renderAll();
      // One list missing 12 cheap runes, one missing a single dear card, so the two orders disagree.
      const [dx] = meta.decks, dy = meta.decks.find((d) => d.legend !== dx.legend);
      const price = (id) => cheapest(nameKey(byId[id].name)) ?? 0;
      const rune = Object.keys(dx.cards).find((id) => byId[id].type === "Rune");
      const dear = meta.decks.flatMap((d) => Object.keys(d.cards)).sort((a, b) => price(b) - price(a))[0];
      meta.decks.push({ ...dx, id: "meta-runes", cards: { [rune]: 12 } }, { ...dy, id: "meta-dear", cards: { [dear]: 1 } }); renderAll();
      const lacks = (id) => { const o = deckNeeds(deckFor(id)); return o.total - o.have; };
      const leadAt = (id) => [...$("#meta-list").children].findIndex((t) => t.dataset.id === id);
      const ahead = (a, b) => leadAt(a) >= 0 && leadAt(a) < leadAt(b);  // both lead their legend's tile, a first
      const sortBy = async (k) => { document.querySelector(`#meta-tools [data-sort="${k}"]`).click(); await sleep(50); };
      const fair = deckNeeds(deckFor("meta-runes")).cost < deckNeeds(deckFor("meta-dear")).cost && lacks("meta-runes") > lacks("meta-dear");
      await sortBy("missing");
      const leadLacks = [...$("#meta-list").children].map((t) => lacks(t.dataset.id));
      ok("Fewest missing puts the lists you lack the fewest cards of first", fair && ahead("meta-dear", "meta-runes")
        && leadLacks.every((x, i) => i === 0 || leadLacks[i - 1] <= x)
        && document.querySelector('#meta-tools [data-sort="missing"]').getAttribute("aria-pressed") === "true"
        && document.querySelector('#meta-tools [data-sort="cost"]').getAttribute("aria-pressed") === "false");
      $("#ignore-runes").click(); await sleep(50);  // once runes don't count, the rune list lacks only its legend and champion
      const runeTile = $("#meta-list").querySelector('[data-id="meta-runes"]');
      ok("Ignore runes leaves runes out of what you own, what's missing and the order", $("#ignore-runes").getAttribute("aria-pressed") === "true"
        && deckNeeds(deckFor("meta-runes"), false).total === deckNeeds(deckFor("meta-runes")).total - 12
        && runeTile.textContent.includes(`of ${deckNeeds(deckFor("meta-runes"), false).total} cards`)
        && ![...$("#meta-list").querySelectorAll(".trade-line .nm")].some((x) => / Rune$/.test(x.textContent))
        && ahead("meta-runes", "meta-dear"));
      $("#ignore-runes").click(); await sleep(50);
      await sortBy("cost");
      ok("Cheapest to finish puts them back in order of cost", ahead("meta-runes", "meta-dear") && $("#ignore-runes").getAttribute("aria-pressed") === "false");
      meta.decks.splice(-2); renderAll();
      const top = deckFor($("#meta-list").firstElementChild.dataset.id);
      const firstTile = () => $("#meta-list").firstElementChild;  // the list is rebuilt on redraws; always use the live tile
      const missing = () => firstTile().querySelector(":scope > details:not(.more, .cards)");  // the lead list's, not the folds
      missing().open = true; await sleep(50); renderAll();
      const setNo = (c) => `${c.set} ${c.no}`, texts = (root, sel) => [...root.querySelectorAll(sel)].map((x) => x.textContent);
      ok("a meta deck lists its missing cards with set and number, and stays open when the page redraws", missing().open
        && JSON.stringify(texts(missing(), ".trade-line .muted")) === JSON.stringify(deckNeeds(top).wants.map(([k]) => setNo(firstOf[k]))));
      // Every card of the list, legend first, in the editor's sections; lines by default, tiles behind the switch.
      const home = () => $("#meta-list").querySelector(`[data-id="${top.id}"]`);  // owning cards below can reorder the lists
      const all = () => home().querySelector(":scope > details.cards");
      const want = [[byId[top.legend], 1], ...deckSections(top).flatMap(([, rows]) => rows)];
      const raw = [[top.legend, 1], [top.champion, 1], ...Object.entries(top.cards)].map(([id, n]) => `${id}:${n}`).sort();
      ok("All cards holds the legend, the champion and every card of the list, and is empty until opened", all().children.length === 1
        && JSON.stringify(want.map(([c, n]) => `${c.id}:${n}`).sort()) === JSON.stringify(raw)
        && all().querySelector("summary").textContent === `All cards (${2 + Object.values(top.cards).reduce((x, n) => x + n, 0)})`);
      // Own all copies of one card and all but one of another, so owned, partly owned and missing rows are each checked.
      const once = (c) => want.filter(([x]) => nameKey(x.name) === nameKey(c.name)).length === 1;
      const fresh = want.slice(2).filter(([c]) => once(c) && !ownedByName(nameKey(c.name)));
      const part = fresh.find(([, n]) => n > 1), full = fresh.find((r) => r !== part), none = fresh.find((r) => r !== part && r !== full);
      const owning = [...Array(full[1]).fill(full[0]), ...Array(part[1] - 1).fill(part[0])];
      for (const x of owning) x.t.add.click();
      await sleep(50);
      all().open = true; await sleep(50);
      const lineOf = (c) => [...all().querySelectorAll(".trade-line")][want.findIndex(([x]) => x === c)];
      const o = deckNeeds(top), needSum = texts(all(), ".trade-line .need").reduce((x, t) => x + (+t.replace("need ", "") || 0), 0);
      ok("All cards lists every card with its copies, set and number, and how many you're short of",
        JSON.stringify(texts(all(), ".trade-line .num")) === JSON.stringify(want.map(([, n]) => `${n}×`))
        && JSON.stringify(texts(all(), ".trade-line .muted")) === JSON.stringify(want.map(([c]) => setNo(c)))
        && lineOf(full[0]).querySelector(".need").textContent === "" && lineOf(part[0]).querySelector(".need").textContent === "need 1"
        && lineOf(none[0]).querySelector(".need").textContent === `need ${none[1]}` && needSum === o.total - o.have);
      $("#as-tiles").click(); await sleep(50);
      const cardTiles = [...all().querySelectorAll(".tile")], tileOf = (c) => all().querySelector(`.art[data-id="${c.id}"]`).closest(".tile");
      ok("Cards as tiles shows the open list as tiles with copies, set and number and a need badge, dimming what you own none of, and a Per row picker",
        $("#as-tiles").getAttribute("aria-pressed") === "true" && all().open && !all().querySelector(".trade-line, .add") && !$("#meta-tools .per-row").hidden
        && JSON.stringify(cardTiles.map((t) => [t.querySelector(".art").dataset.id, t.querySelector(".qty").textContent, t.querySelector(".meta span").textContent]))
          === JSON.stringify(want.map(([c, n]) => [c.id, String(n), setNo(c)]))
        && !tileOf(full[0]).classList.contains("missing") && !tileOf(full[0]).querySelector(".need")
        && !tileOf(part[0]).classList.contains("missing") && tileOf(part[0]).querySelector(".need")?.textContent === "need 1"
        && tileOf(part[0]).querySelector(".art").getAttribute("aria-label") === `${part[1]} ${plainName(part[0])}, need 1, details`
        && tileOf(none[0]).classList.contains("missing") && tileOf(none[0]).querySelector(".need")?.textContent === `need ${none[1]}`);
      cardTiles[1].querySelector(".art").click(); await sleep(50);
      ok("a meta deck's tile opens its card", $("#card").open && sheetCard === want[1][0]);
      $("#card").close();
      const listW = () => $("#meta-list").getBoundingClientRect().width, wide = () => home().getBoundingClientRect().width === listW();
      ok("a list open as tiles takes the page's width while closed ones keep their column",
        wide() && [...$("#meta-list").children].some((t) => t.getBoundingClientRect().width < listW()));
      // Tapped open in the second column, a list moves to a row of its own, so the page scrolls it back into view.
      const listX = $("#meta-list").getBoundingClientRect().left, right = [...$("#meta-list").children].find((t) => t.getBoundingClientRect().left > listX + 1);
      const rightSum = right.querySelector(":scope > details.cards > summary");
      scrollTo(0, 0); rightSum.click(); await sleep(100);
      ok("tapping All cards as tiles on a list in the second column opens it full width at the top of the screen",
        right.getBoundingClientRect().width === listW() && Math.abs(rightSum.getBoundingClientRect().top) < 2);
      rightSum.click(); await sleep(50);
      // A legend's other list, open as tiles inside its fold, widens the tile too.
      const host = [...$("#meta-list").children].find((t) => t !== home() && t.querySelector(":scope > details.more"));
      const more = host.querySelector(":scope > details.more"), altCards = more.querySelector(".meta-alt > details.cards"), narrow = host.getBoundingClientRect().width < listW();
      more.open = true; altCards.open = true; await sleep(50);
      ok("a legend's other list open as tiles also takes the page's width", narrow && host.getBoundingClientRect().width === listW());
      altCards.open = false; more.open = false; await sleep(50);
      $("#as-tiles").click(); await sleep(50);
      ok("switching tiles off shows lines again, in the list's own column, and hides Per row", $("#as-tiles").getAttribute("aria-pressed") === "false" && !all().querySelector(".tile")
        && !wide() && $("#meta-tools .per-row").hidden
        && all().querySelectorAll(".trade-line").length === want.length);
      for (const x of owning) { x.t.tile.querySelector(".art").click(); $("#card-body .stepper button").click(); $("#card").close(); }
      await sleep(50);
      // A name on two lines (the Chosen Champion, and more copies in Units) splits what's missing between them.
      // Owning one copy is the case that shows it: 2 missing, not 2 on each line.
      const chosen = byId[top.champion], dup = { ...top, id: "meta-dup", cards: { [chosen.id]: 2 } };
      chosen.t.add.click(); await sleep(50);
      meta.open.add("cards-meta-dup");
      const dupNeeds = texts(allCards(dup, deckNeeds(dup)), ".trade-line .need").slice(1);  // after the legend's line
      meta.open.delete("cards-meta-dup");
      const s = 3 - ownedByName(nameKey(chosen.name)), a = Math.min(1, s), nd = (x) => (x ? `need ${x}` : "");
      ok("a card that is both the Chosen Champion and in Units splits what you need between its two lines",
        s > 0 && s < 3 && JSON.stringify(dupNeeds) === JSON.stringify([nd(a), nd(s - a)]));
      chosen.t.tile.querySelector(".art").click(); $("#card-body .stepper button").click(); $("#card").close(); await sleep(50);
      [...firstTile().querySelectorAll("button")].find((x) => x.textContent === "Build this deck").click(); await sleep(100);
      const built = deckOf(location.hash.slice(6));
      ok("Build this deck copies the list into your decks, named for its player, and opens it", location.hash.startsWith("#deck-") && !!built
        && built.name === `${top.name} (${top.player})` && built.legend === top.legend && built.champion === top.champion
        && JSON.stringify(built.cards) === JSON.stringify(top.cards));
      await sleep(1000);
      ok("the copied deck saves to the database", __decks.some((x) => x.id === built.id));

      kda.t.add.click(); await sleep(1000);
      ok("changing that card keeps the total and folds the old row in once",
        qty(kda) === 2 && __db.find((r) => r.card_id === "rad-sp4-005" && r.user_id === "u1")?.n === 2 && oldRow().n === 0);

      // Friends and trades
      location.hash = "friends"; await sleep(300);
      ok("the Friends tab asks for a display name first", !!$("#my-name") && !social.me);
      $("#my-name").value = "Ana"; $("#my-name").dispatchEvent(new Event("input")); $("#my-name").form.requestSubmit(); await sleep(400);
      ok("saving a name shows a friend code", social.me?.code === "ANA45678" && $("#friends-body").textContent.includes("ANA45678"));
      $("#add-code").value = "bruno123 "; $("#add-code").form.requestSubmit(); await sleep(400);
      ok("a friend code sends a request", __friendships.some((f) => f.requester === "u1" && f.addressee === "u2" && !f.accepted)
        && $("#status").textContent.includes("Bruno"));
      __friendships[0].accepted = true;  // Bruno accepts
      await serial(loadSocial);
      ok("an accepted friend is listed with a link to their collection", !!document.querySelector('#friends-body a[href="#friend-u2"]'));
      location.hash = "friend-u2"; await sleep(500);
      ok("a friend's collection lists the cards they have that you're missing",
        $("#friend-grid").children.length === 2 && $("#friend-summary").textContent.startsWith("Bruno owns 2 of"));
      $("#friend-grid .add").click(); $("#friend-grid .add").click(); $("#friend-grid .add").click(); await sleep(50);
      ok("asking for a card is capped at how many they have", offer.get.get("ogn-002-298") === 2 && !$("#tradebar").hidden);
      document.querySelector('#friend-modes [data-mode="mine"]').click(); await sleep(50);
      document.querySelector(`#friend-grid .add[data-id="${c.id}"]`).click(); await sleep(50);
      ok("your cards they're missing can go in the offer", offer.give.get(c.id) === 1 && $("#tradebar-text").textContent === "You get 2, give 1");
      $("#tradebar-review").click(); await sleep(50);
      $("#offer-note").value = "deal?"; $("#offer-note").dispatchEvent(new Event("input"));
      $("#offer-send").click(); await sleep(400);
      const sentTrade = __trades.find((t) => t.from_user === "u1");
      ok("sending an offer saves both sides and clears the tray", !!sentTrade && sentTrade.get["ogn-002-298"] === 2 && sentTrade.give[c.id] === 1
        && sentTrade.note === "deal?" && sentTrade.to_user === "u2" && $("#tradebar").hidden && !$("#offer").open);
      // A friend's collection by set: the chips count their cards, and picking one lists only that set.
      const elsewhere = cards.find((x) => x.set !== "OGN" && sets.find((s) => s.id === x.set)?.main && !qty(x));
      __db.push({ user_id: "u2", card_id: elsewhere.id, n: 1 });
      location.hash = "friends"; await sleep(50); location.hash = "friend-u2"; await sleep(500);
      document.querySelector('#friend-modes [data-mode="theirs"]').click(); await sleep(50);
      const fchip = (s) => document.querySelector(`#friend-sets [data-set="${s}"]`), small = (s) => fchip(s).querySelector("small").textContent;
      const ofSet = (s) => fmt(cards.filter((x) => inSet(x, s)).length), listed = () => [...$("#friend-grid").querySelectorAll(".art")].map((a) => a.dataset.id);
      ok("a friend's set chips count the cards they own in each set", !$("#friend-sets").hidden && small("all") === `3 / ${ofSet("all")}`
        && small("OGN") === `2 / ${ofSet("OGN")}` && small(elsewhere.set) === `1 / ${ofSet(elsewhere.set)}` && listed().length === 3);
      fchip(elsewhere.set).click(); await sleep(50);
      ok("picking a set lists only their cards from it", listed().join() === elsewhere.id
        && fchip(elsewhere.set).getAttribute("aria-pressed") === "true" && fchip("all").getAttribute("aria-pressed") === "false");
      fchip("all").click(); await sleep(50);
      ok("All sets lists their cards from every set again", listed().length === 3);
      __trades.push({ id: "t-in", from_user: "u2", to_user: "u1", give: { "ogn-003-298": 1 }, get: {}, note: null, status: "open", created_at: new Date().toISOString() });
      location.hash = "friends"; await sleep(100); await serial(loadSocial); await sleep(100);
      ok("an offer for you shows a count on the Friends tab", document.querySelector("[data-tab=friends] .badge").textContent === "1");
      const loadsBefore = __loads;
      [...document.querySelectorAll("#friends-body button")].find((b) => b.textContent === "Accept").click(); await sleep(800);
      ok("accepting asks the database to do the trade, then reloads your cards",
        __rpc.some((r) => r.name === "answer_trade" && r.args.trade_id === "t-in" && r.args.answer === "accepted") && __loads > loadsBefore);

      // Collection UI: undo, filter chips, set headings, list view, paging through details, adding a pack.
      location.hash = "collection"; await sleep(50);
      $("#clear-filters").click(); $("#q").value = ""; $("#q").dispatchEvent(new Event("input"));
      document.querySelector('#sets [data-set="all"]').click(); chip("sort", "set");
      const shownNow = () => cards.filter((x) => !x.t.tile.hidden);
      const rowOf = (x) => __db.find((r) => r.card_id === x.id && r.user_id === "u1")?.n ?? 0;
      const sk = byId["ogn-010-298"], skBefore = qty(sk);
      sk.t.add.click(); await sleep(50);
      ok("a tap says what changed, with Undo", !$("#toast").hidden && !$("#toast-undo").hidden
        && $("#toast-text").textContent === `Added ${plainName(sk)}. You have ${skBefore + 1}.`);
      ok("the message is read out from a live region that's always there", $("#toast-live").textContent === $("#toast-text").textContent
        && !$("#toast-live").closest("[hidden]") && !$("#toast").hasAttribute("role"));
      await sleep(1000);
      const savedTap = rowOf(sk);
      $("#toast-undo").click(); await sleep(1000);
      ok("Undo puts the count back and saves it", savedTap === skBefore + 1 && qty(sk) === skBefore && rowOf(sk) === skBefore && $("#toast").hidden);
      sk.t.add.click(); sk.t.tile.querySelector(".art").click(); $("#card-body .stepper button:last-of-type").click(); $("#card").close();
      $("#toast-undo").click(); await sleep(50);
      ok("Undo leaves a card alone once it has changed again", qty(sk) === skBefore + 2);
      removeOne(sk); removeOne(sk); await sleep(50);

      const activeChips = () => [...document.querySelectorAll("#active-filters .chip")].map((b) => b.textContent.replace("×", "").trim());
      ok("with no filters on, there are no filter chips", $("#active-filters").hidden && !activeChips().length);
      chip("show", "owned"); chip("domain", "Fury");
      ok("each active filter shows as a chip, with Clear all", !$("#active-filters").hidden && activeChips().join() === "Owned,Fury"
        && !!document.querySelector("#active-filters [data-clear]"));
      ok("a filter chip is a button that removes, not a toggle", !document.querySelector("#active-filters [aria-pressed]"));
      document.querySelector('#active-filters .chip[data-key="domain"]').focus();
      document.querySelector('#active-filters .chip[data-key="domain"]').click();
      ok("after removing a filter, the focus stays on the filter chips", $("#active-filters").contains(document.activeElement));
      ok("a chip's × removes just that filter", f.domain === "" && f.show === "owned" && activeChips().join() === "Owned"
        && !document.querySelector("#active-filters [data-clear]") && shownNow().every((x) => qty(x) > 0));
      chip("variant", "Alt art"); document.querySelector("#active-filters [data-clear]").click();
      ok("Clear all removes every filter", f.show === "all" && f.variant === "" && $("#active-filters").hidden && shownNow().length === cards.length);

      const heads = () => [...document.querySelectorAll("#grid .set-h")].filter((h) => !h.hidden);
      const cardOf = (e) => byId[e?.querySelector(".art")?.dataset.id];
      ok("sorted by set, each set starts with a heading and its count", heads().length === new Set(cards.map((x) => x.set)).size && heads().every((h) => {
        let e = h.nextElementSibling; while (e && e.hidden) e = e.nextElementSibling;
        const s = sets.find((x) => x.id === h.dataset.set), pool = cards.filter((x) => x.set === s.id);
        return cardOf(e)?.set === s.id && h.textContent.includes(shortSet(s))
          && h.textContent.includes(`${fmt(pool.filter((x) => qty(x) > 0).length)} of ${fmt(pool.length)} owned`);
      }));
      ok("set headings sit one level below the page heading", heads().every((h) => h.querySelector("h2")));
      chip("sort", "price-desc");
      ok("other sorts have no set headings", heads().length === 0);
      chip("sort", "set"); document.querySelector('#sets [data-set="OGN"]').click();
      ok("one set shown needs no heading", heads().length === 0);
      document.querySelector('#sets [data-set="all"]').click();

      const deckNav = getComputedStyle(document.querySelector("nav.view-switch"));
      ok("the Decks and Meta switch keeps its own look", deckNav.paddingBottom === "14px" && deckNav.display !== "inline-flex");
      const viewBtn = (v) => document.querySelector(`#layout-switch [data-view="${v}"]`);
      ok("the collection starts as a grid", viewBtn("grid").getAttribute("aria-pressed") === "true" && !$("#grid").classList.contains("list"));
      viewBtn("list").click();
      const lt = sk.t.tile.getBoundingClientRect();
      ok("List shows one card per row and is kept", $("#grid").classList.contains("list") && local.get("rb-view") === "list"
        && lt.width > $("#grid").getBoundingClientRect().width * 0.9 && lt.height < 90 && $("#view-collection select.per-row").hidden);
      const skNow = qty(sk);
      sk.t.add.click(); await sleep(50);
      ok("a row's round button adds a copy", qty(sk) === skNow + 1 && sk.t.qty.textContent === String(skNow + 1));
      $("#toast-undo").click(); await sleep(50);
      viewBtn("grid").click();
      ok("Grid brings the tiles back", !$("#grid").classList.contains("list") && local.get("rb-view") === "grid"
        && sk.t.tile.getBoundingClientRect().height > 90);

      chip("sort", "price-desc");
      const order = [...$("#grid").querySelectorAll(".tile:not([hidden]) .art")].map((a) => byId[a.dataset.id]);
      const pos = () => $("#card-pos")?.textContent, title = () => $("#card-body h2").textContent;
      order[0].t.tile.querySelector(".art").click();
      ok("details from the grid say where the card is among those shown", pos() === `1 of ${fmt(order.length)}` && $("#card-prev").disabled);
      $("#card-next").click();
      ok("Next shows the next card shown, in the grid's order", title() === plainName(order[1]) && pos() === `2 of ${fmt(order.length)}`);
      document.activeElement.blur();
      document.body.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }));
      ok("the right arrow key goes on, wherever the focus is", title() === plainName(order[2]));
      document.body.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", altKey: true, bubbles: true }));
      ok("Alt with an arrow is left to the browser", title() === plainName(order[2]));
      $("#card-body .pager").dispatchEvent(new PointerEvent("pointerdown", { clientX: 300, clientY: 200, isPrimary: true, bubbles: true }));
      $("#card-body .pager").dispatchEvent(new PointerEvent("pointerup", { clientX: 120, clientY: 210, isPrimary: true, bubbles: true }));
      ok("swiping left goes on", title() === plainName(order[3]));
      const pinch = $("#card-body .pager");
      pinch.dispatchEvent(new PointerEvent("pointerdown", { clientX: 150, clientY: 200, isPrimary: true, bubbles: true }));
      pinch.dispatchEvent(new PointerEvent("pointerdown", { clientX: 300, clientY: 200, isPrimary: false, bubbles: true }));
      pinch.dispatchEvent(new PointerEvent("pointerup", { clientX: 150, clientY: 200, isPrimary: true, bubbles: true }));
      ok("a pinch on the picture isn't a swipe", title() === plainName(order[3]));
      ok("the picture can't be dragged off, which would stop a mouse swipe", [...document.querySelectorAll("#card-body .shot img")].every((i) => !i.draggable));
      $("#card-body .pager").dispatchEvent(new PointerEvent("pointerdown", { clientX: 100, clientY: 200, isPrimary: true, bubbles: true }));
      $("#card-body .pager").dispatchEvent(new PointerEvent("pointerup", { clientX: 280, clientY: 190, isPrimary: true, bubbles: true }));
      ok("swiping right goes back", title() === plainName(order[2]));
      $("#card").close(); order[1].t.tile.querySelector(".art").click(); $("#card-prev").focus(); $("#card-prev").click();
      ok("at the first card the focus moves to Next instead of being lost", title() === plainName(order[0]) && document.activeElement === $("#card-next"));
      $("#card").close(); chip("sort", "set");
      location.hash = "stats"; await sleep(50);
      document.querySelector("#stat-top .nm").click();
      ok("details opened from Stats show just that card", $("#card").open && !$("#card-pos") && !$("#card-next"));
      $("#card").close(); location.hash = "collection"; await sleep(50);

      const typed = (v) => { $("#pack-nos").value = v; $("#pack-nos").dispatchEvent(new Event("input")); };
      const packRows = () => [...document.querySelectorAll("#pack-list .pack-row")];
      const packed = () => document.querySelector('#pack-sets [aria-pressed="true"]')?.dataset.set;
      $("#open-pack").click();
      ok("Add a pack starts on the newest set when All sets is picked", $("#pack").open && packed() === sets[0].id && $("#pack-add").disabled);
      $("#pack").close(); document.querySelector('#sets [data-set="OGN"]').click(); $("#open-pack").click();
      ok("Add a pack starts on the set picked in the strip", packed() === "OGN");
      const [pa, pb, pr] = ["ogn-002-298", "ogn-007-298", "ogn-007a-298"].map((id) => byId[id]), was = [pa, pb, pr].map(qty);
      typed("2");
      pa.t.add.click(); await sleep(50);
      ok("the pack's counts follow a change made while it's open", packRows()[0].querySelector(".n").textContent.startsWith(`have ${was[0] + 1}`));
      $("#toast-undo").click(); await sleep(1000);
      const calls0 = __calls;
      typed("2, 007 7a 2 zz9");
      ok("each typed number lists its card; a repeat counts twice, an unknown number says so",
        packRows().map((r) => r.dataset.id ?? "miss").join() === `${pa.id},${pb.id},${pr.id},miss`
        && packRows()[0].querySelector(".n strong").textContent === "+2" && packRows()[3].textContent.includes("zz9")
        && $("#pack-add").textContent === "Add 4 cards" && !$("#pack-add").disabled);
      $("#pack-add").click(); await sleep(1000);
      ok("Add puts the pack in, in one save, and says so", !$("#pack").open && [pa, pb, pr].map(qty).join() === `${was[0] + 2},${was[1] + 1},${was[2] + 1}`
        && rowOf(pa) === was[0] + 2 && rowOf(pb) === was[1] + 1 && rowOf(pr) === was[2] + 1 && __calls - calls0 === 1 && $("#toast-text").textContent === "Added 4 cards from Origins.");
      $("#toast-undo").click(); await sleep(1000);
      ok("Undo takes the whole pack back out", [pa, pb, pr].map(qty).join() === was.join() && rowOf(pa) === was[0] && rowOf(pb) === was[1] && rowOf(pr) === was[2]);
      $("#open-pack").click(); typed("002/298 0007"); $("#pack").close(); $("#open-pack").click();
      ok("closing the pack clears what was typed", $("#pack-nos").value === "" && !packRows().length);
      typed("002/298 0007");
      ok("numbers typed as printed, with the set's total or extra zeros, still match", packRows().map((r) => r.dataset.id).join() === `${pa.id},${pb.id}`);
      $("#pack").close();
      $("#open-pack").click(); document.querySelector('#pack-sets [data-set="SFD"]').click(); typed("t01");
      ok("a number two cards share is listed and left out", packRows().length === 1 && packRows()[0].classList.contains("miss")
        && packRows()[0].textContent.includes("Several cards") && $("#pack-add").disabled);
      typed("r1a R01");
      ok("zeros after a letter are optional too", packRows().map((r) => r.dataset.id).join() === "sfd-r01a,sfd-r01");
      $("#pack").close(); document.querySelector(`#sets [data-set="${sets.at(-1).id}"]`).click(); $("#open-pack").click();
      const packStrip = $("#pack-sets").getBoundingClientRect(), picked = document.querySelector('#pack-sets [aria-pressed="true"]').getBoundingClientRect();
      ok("the picked set's chip is scrolled into view", packed() === sets.at(-1).id && picked.left >= packStrip.left && picked.right <= packStrip.right + 1);
      $("#pack").close(); document.querySelector('#sets [data-set="all"]').click();

      location.hash = "%E0%A4%A"; await sleep(50);
      ok("a malformed address opens the collection instead of breaking the page", !$("#view-collection").hidden);

      __signOutFail = true; $("#signout").click();
      await sleep(300);
      ok("a failed sign-out keeps the device copy", JSON.parse(localStorage.getItem("rb-saved"))[c.id] === 8 && editable());
      __signOutFail = false;
      const quickSignOut = sb.auth.signOut;
      sb.auth.signOut = async () => { await sleep(100); return quickSignOut.call(sb.auth); };  // a slow network
      $("#signout").click(); await sleep(30);
      sk.t.add.click(); await sleep(300);
      sb.auth.signOut = quickSignOut;
      ok("a tap while signing out isn't kept for the next account", !pending.size && !Object.keys(queued()).length);
      ok("signing out drops the Undo", $("#toast").hidden);
      ok("signed out, there's no Add a pack", $("#open-pack").hidden);
      ok("sign-out clears the device copy", !localStorage.getItem("rb-saved").includes(c.id) && document.body.classList.contains("ro"));
      location.hash = "stats"; await sleep(50);
      ok("with nothing owned, Most valuable says so", ($("#stat-top")?.textContent ?? "").includes("Cards you own with a price show up here."));
    }
  } catch (e) {
    out.push(`FAIL test crashed: ${e.message}`);
  }
  const pre = document.createElement("pre"); pre.id = "result"; pre.textContent = out.join("\n"); document.body.append(pre);
})();
