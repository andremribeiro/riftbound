"""Match Cardmarket's daily Riftbound price guide to the cards in cards.json.

Run:  python3 prices.py [site_dir]      (stdlib only; the deploy workflow runs it daily)
Writes <site_dir>/prices.json: {"updated": ..., "trend": {card id: euros}}: the
non-foil trend price, or the foil trend for cards sold only as foils.

Cardmarket publishes the price guide once a day and its files carry no CORS
headers, so the page can't fetch them itself. The product list has names and
expansions but no collector numbers, so cards are matched by name within the
expansion that shares the most names with each set. Alternate printings share a
name, so they are paired in rarity order against product ids, which follow the
order Cardmarket added them. Cardmarket keeps adding printings to a set's
expansion after release (Origins' Ahri, Nine-Tailed Fox has five, three from
release), so when the counts differ, ours are matched against the products
added at release instead (within RELEASE_DAYS of that name's first product),
again only when the counts agree. A group our data names inconsistently can
miss a printing, so "the earliest products" is not enough on its own. A
pairing that prices the standard card far above its variants is dropped too:
anything ambiguous is left without a price rather than given a wrong one.
"""

import json
import re
import sys
import time
import urllib.request
from collections import defaultdict
from datetime import datetime
from pathlib import Path

CM = "https://downloads.s3.cardmarket.com/productCatalog"
GAME = 22  # Riftbound's game id on Cardmarket
RANK = {"": 0, "Alt art": 1, "Overnumbered": 2, "Signature": 3, "Top 8": 4, "Champion": 5,
        # Not rarity but the order Cardmarket added them: the player bundle came out last.
        "T1 Worlds Champion Signature Edition Bundle": 6, "Serial Numbered": 7, "T1 Worlds Champion Player Bundle": 8}
# The six runes are printed again in every set, so names can't tell them apart. Each
# series was listed on one day: set -> letter after the rune's number -> (expansion, day).
RUNES = {
    "sfd": {"": (6399, "2026-02-10"), "a": (6399, "2026-02-07"), "b": (6483, "2026-02-24")},
    "unl": {"": (6491, "2026-05-21"), "a": (6491, "2026-04-29"), "b": (6567, "2026-06-08"), "c": (6567, "2026-08-25")},
    "ven": {"": (6587, "2026-07-20"), "a": (6587, "2026-07-21"), "b": (6588, "2026-07-21")},
    "rad": {"": (6659, "2026-10-14"), "a": (6659, "2026-10-14"), "b": (6921, "2026-10-17")},
    "grft": {"c": (6921, "2026-12-08")},
}
# Cards the order-based pairing can't settle, checked by hand against TCGplayer's prices.
PINNED = {
    "rad-045-167": 917250, "rad-045a-167": 917249,  # K'Sante, Dauntless: listed alt art first
    "rad-151-167": 917352, "rad-174-167": 917374, "rad-174*-167": 917490,  # Seraphine: two later promos in the same expansion
}
RELEASE_DAYS = 30  # a set's printings are listed within days of release; reprints come months later


def get_json(url, tries=3):
    req = urllib.request.Request(url, headers={"User-Agent": "riftbound-collection-prices"})
    for attempt in range(1, tries + 1):
        try:
            with urllib.request.urlopen(req, timeout=60) as r:
                return json.load(r)
        except OSError:
            if attempt == tries:
                raise
            time.sleep(10 * attempt)


def norm(name):
    # Cardmarket's names carry no brackets, so a bracketed suffix on ours
    # ("(Signature)", "(Ultimate)") can only keep a printing out of its group.
    name = re.sub(r"(\s*\([^)]*\))+\s*$", "", name.lower())
    # They also differ in punctuation: "Lillia Fae Fawn", "Ziggs, Short Fused".
    return re.sub(r"[\s,-]+", " ", name).strip()


def price(g):
    # Rares and up are printed only as foils, yet the guide keeps a non-foil trend
    # for them (Baited Hook: 31.28, while its foils sell for 5.43). Only "avg" tells:
    # it is empty when the card has no non-foil version on sale.
    return g.get("trend") if g.get("avg") else g.get("trend-foil")


def pair(cards, products, trend):
    """{card id: product id} for every name both sides list the same number of
    times, counting either all of Cardmarket's products or the ones from release."""
    ours, theirs, out = defaultdict(list), defaultdict(list), {}
    for c in cards:
        ours[norm(c["name"])].append(c)
    for p in products:
        theirs[norm(p["name"])].append(p)
    for name, cs in ours.items():
        # Cardmarket adds a card's printings in rarity order (standard, alt art,
        # special art, overnumbered, signature), so ours are put in that order too; collector
        # order alone puts a signature (229*) before its overnumbered twin (229).
        cs = sorted(cs, key=lambda c: 1.5 if "-sp" in c["id"] else RANK.get(c["variant"], len(RANK)))
        ps = sorted(theirs.get(name, []), key=lambda p: p["idProduct"])
        if len(ps) != len(cs) and ps:
            added = lambda p: datetime.fromisoformat(p["dateAdded"])
            first = min(added(p) for p in ps)
            ps = [p for p in ps if (added(p) - first).days <= RELEASE_DAYS]
        if len(ps) != len(cs):
            continue
        pairs = list(zip(cs, ps))
        # Variants are rarer and dearer; a standard printing priced well above
        # one of its variants means the order-based pairing is probably swapped.
        std = [trend[p["idProduct"]] for c, p in pairs if not c["variant"] and p["idProduct"] in trend]
        var = [trend[p["idProduct"]] for c, p in pairs if c["variant"] and p["idProduct"] in trend]
        if std and var and std[0] > 2 * min(var) and std[0] - min(var) > 1:
            print(f"WARN {name}: standard printing priced above its variants; left unpriced")
            continue
        out.update({c["id"]: p["idProduct"] for c, p in pairs})
    return out


def main(site):
    data = json.loads((site / "cards.json").read_text())
    products = get_json(f"{CM}/productList/products_singles_{GAME}.json")["products"]
    guide = get_json(f"{CM}/priceGuide/price_guide_{GAME}.json")
    trend = {g["idProduct"]: price(g) for g in guide["priceGuides"] if price(g)}

    by_exp = defaultdict(list)
    for p in products:
        by_exp[p["idExpansion"]].append(p)
    product_of = {c["id"]: PINNED[c["id"]] for c in data["cards"] if c["id"] in PINNED}
    by_set, runes = defaultdict(list), defaultdict(list)
    for c in data["cards"]:  # list order is collector order
        rune = re.fullmatch(r"([a-z]+)-r\d\d([a-c]?)", c["id"])
        if rune and rune[1] in RUNES:
            runes[RUNES[rune[1]][rune[2]]].append(c)
        # Cardmarket doesn't mark a listing as oversized, so such a card would take the
        # price of the normal-sized promo it copies.
        elif not c["id"].endswith("|oversized") and c["id"] not in PINNED:
            by_set[c["set"]].append(c)

    promo = {s["id"] for s in data["sets"] if "Promotional" in s["name"]}
    claimed = set()
    for (exp, day), cs in runes.items():
        product_of.update(pair(cs, [p for p in by_exp[exp] if p["dateAdded"].startswith(day)], trend))
    for s in sorted(set(by_set) - promo, key=lambda s: -len(by_set[s])):
        names = {norm(c["name"]) for c in by_set[s]}
        overlap = lambda e: len(names & {norm(p["name"]) for p in by_exp[e]})
        exp = max((e for e in by_exp if e not in claimed), key=overlap, default=None)
        if exp is None or overlap(exp) < len(names) / 2:
            print(f"WARN {s}: no Cardmarket expansion shares half its card names; left unpriced")
            continue
        claimed.add(exp)
        product_of.update(pair(by_set[s], by_exp[exp], trend))
    # Promo cards are spread over many small expansions: match them against
    # everything the main sets didn't claim, all promo sets at once, since one set
    # tried before another would take the other's product of the same name.
    used = set(product_of.values())
    rest = [p for e, ps in by_exp.items() if e not in claimed for p in ps if p["idProduct"] not in used]
    # A judge promo comes after a card's other promos and is dearer, so it goes behind them.
    judge = lambda c: {**c, "variant": c["variant"] or "Judge"} if c["set"] == "JDG" else c
    product_of.update(pair([judge(c) for s in sorted(promo & set(by_set)) for c in by_set[s]], rest, trend))

    prices = {cid: trend[pid] for cid, pid in product_of.items() if pid in trend}
    # Cardmarket writes the offset as +0100, which Safari's date parser rejects.
    updated = datetime.strptime(guide["createdAt"], "%Y-%m-%dT%H:%M:%S%z").isoformat()
    (site / "prices.json").write_text(json.dumps({"updated": updated, "trend": prices}, separators=(",", ":")))
    for s in data["sets"]:
        ids = [c["id"] for c in data["cards"] if c["set"] == s["id"]]
        print(f"{s['id']}: {sum(i in prices for i in ids)}/{len(ids)} priced")
    print(f"{len(prices)}/{len(data['cards'])} cards priced, guide of {updated}")


if __name__ == "__main__":
    main(Path(sys.argv[1] if len(sys.argv) > 1 else Path(__file__).parent / "docs"))
