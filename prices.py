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
RANK = {"": 0, "Alt art": 1, "Overnumbered": 2, "Signature": 3}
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
    return re.sub(r"\s+", " ", name.replace(" - ", ", ")).strip()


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
        # overnumbered, signature), so ours are put in that order too; collector
        # order alone puts a signature (229*) before its overnumbered twin (229).
        cs = sorted(cs, key=lambda c: RANK.get(c["variant"], len(RANK)))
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
    by_set = defaultdict(list)
    for c in data["cards"]:  # list order is collector order
        by_set[c["set"]].append(c)

    promo = {s["id"] for s in data["sets"] if "Promotional" in s["name"]}
    product_of, claimed, shared = {}, set(), set()
    for s in sorted(set(by_set) - promo, key=lambda s: -len(by_set[s])):
        names = {norm(c["name"]) for c in by_set[s]}
        overlap = lambda e: len(names & {norm(p["name"]) for p in by_exp[e]})
        exp = max((e for e in by_exp if e not in claimed), key=overlap, default=None)
        if exp is None or overlap(exp) < len(names) / 2:
            print(f"WARN {s}: no Cardmarket expansion shares half its card names; left unpriced")
            continue
        claimed.add(exp)
        # A bundle's few cards can sit in a promo expansion (Gift of the Rift's 6 among
        # the 81 Origins promos): the products it doesn't take are the promo sets'.
        if overlap(exp) < len({norm(p["name"]) for p in by_exp[exp]}) / 2:
            shared.add(exp)
        product_of.update(pair(by_set[s], by_exp[exp], trend))
    # Promo cards are spread over many small expansions: match them against
    # everything the main sets didn't claim, all promo sets at once, since one set
    # tried before another would take the other's product of the same name.
    used = set(product_of.values())
    rest = [p for e, ps in by_exp.items() if e not in claimed or e in shared for p in ps if p["idProduct"] not in used]
    # A judge promo comes after a card's other promos and is dearer, so it goes behind them.
    judge = lambda c: {**c, "variant": c["variant"] or "Judge"} if c["set"] == "JDG" else c
    product_of.update(pair([judge(c) for c in data["cards"] if c["set"] in promo], rest, trend))

    prices = {cid: trend[pid] for cid, pid in product_of.items() if pid in trend}
    # Cardmarket writes the offset as +0100, which Safari's date parser rejects.
    updated = datetime.strptime(guide["createdAt"], "%Y-%m-%dT%H:%M:%S%z").isoformat()
    (site / "prices.json").write_text(json.dumps({"updated": updated, "trend": prices}, separators=(",", ":")))
    for s in by_set:
        n = sum(1 for c in by_set[s] if c["id"] in prices)
        print(f"{s}: {n}/{len(by_set[s])} priced")
    print(f"{len(prices)}/{len(data['cards'])} cards priced, guide of {updated}")


if __name__ == "__main__":
    main(Path(sys.argv[1] if len(sys.argv) > 1 else Path(__file__).parent / "docs"))
