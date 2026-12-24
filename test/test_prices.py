"""Checks prices.pair on the case that swapped prices: a signature (299*) and
its overnumbered twin (299) share a collector number, so collector order puts
the signature first, while Cardmarket lists them overnumbered, then signature.
Run: python3 -I test/test_prices.py (test/run.sh runs it too)."""
import pathlib
import sys

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent.parent))
import prices  # noqa: E402

cards = [  # in collector order, as cards.json lists them
    {"id": "ogn-247-298", "name": "Kai'Sa - Daughter of the Void", "variant": ""},
    {"id": "ogn-299*-298", "name": "Kai'Sa - Daughter of the Void (Signature)", "variant": "Signature"},
    {"id": "ogn-299-298", "name": "Kai'Sa - Daughter of the Void (Overnumbered)", "variant": "Overnumbered"},
]
products = [{"idProduct": i, "name": "Kai'Sa, Daughter of the Void"} for i in (10, 11, 12)]  # standard, overnumbered, signature
got = prices.pair(cards, products, {10: 0.32, 11: 95.0, 12: 1100.0})
assert got == {"ogn-247-298": 10, "ogn-299-298": 11, "ogn-299*-298": 12}, got
print("PASS printings pair with Cardmarket products in rarity order")

# Cardmarket keeps adding printings to a set's expansion (Ahri, Nine-Tailed Fox
# has five in Origins, three from release), so it can list more products than
# we have printings: then ours must match the ones added at release.
cards = [
    {"id": "ogn-255-298", "name": "Ahri - Nine-Tailed Fox", "variant": ""},
    {"id": "ogn-303*-298", "name": "Ahri - Nine-Tailed Fox (Signature)", "variant": "Signature"},
    {"id": "ogn-303-298", "name": "Ahri - Nine-Tailed Fox (Overnumbered)", "variant": "Overnumbered"},
]
products = [{"idProduct": i, "name": "Ahri, Nine-Tailed Fox", "dateAdded": d} for i, d in (
    (847455, "2025-09-08 09:28:01"), (847507, "2025-09-08 09:30:00"), (847508, "2025-09-08 09:31:00"),
    (907588, "2026-09-09 10:00:00"), (916878, "2026-10-13 10:00:00"))]
got = prices.pair(cards, products, {847455: 0.7, 847507: 144.0, 847508: 2572.24, 907588: 6850.0, 916878: 1500.0})
assert got == {"ogn-255-298": 847455, "ogn-303-298": 847507, "ogn-303*-298": 847508}, got
print("PASS with printings Cardmarket added later, ours pair with the ones from release")

# Our data names some printings inconsistently, so a group can miss one: here
# only Kennen's signature is in it, while Cardmarket has standard, overnumbered
# and signature. Pairing with the earliest would price the signature as the
# common; it must stay unpriced.
cards = [{"id": "ven-197*-166", "name": "Kennen, Heart of the Tempest", "variant": "Signature"}]
products = [{"idProduct": i, "name": "Kennen, Heart of the Tempest", "dateAdded": "2026-07-10 10:00:00"} for i in (1, 2, 3)]
got = prices.pair(cards, products, {1: 0.07, 2: 40.0, 3: 300.0})
assert got == {}, got
print("PASS a group missing some printings stays unpriced instead of taking the wrong product")

# Cardmarket names carry no brackets; a suffix like "(Ultimate)" only hides a printing from its group.
cards = [
    {"id": "unl-147-219", "name": "Baron Nashor", "variant": ""},
    {"id": "unl-147a-219", "name": "Baron Nashor (Alternate Art)", "variant": "Alt art"},
    {"id": "unl-238-219", "name": "Baron Nashor (Ultimate)", "variant": "Overnumbered"},
]
products = [{"idProduct": i, "name": "Baron Nashor", "dateAdded": "2026-04-17 10:00:00"} for i in (884131, 884132, 884237)]
got = prices.pair(cards, products, {884131: 16.33, 884132: 23.32, 884237: 1321.32})
assert got == {"unl-147-219": 884131, "unl-147a-219": 884132, "unl-238-219": 884237}, got
print("PASS a bracketed name suffix doesn't keep a printing out of its group")

# Rares and up are printed only as foils. The guide still carries a non-foil trend
# for them, left from mislabelled sales, but no current non-foil average.
hook = {"idProduct": 847425, "avg": None, "low": 3.44, "trend": 31.28, "avg30": 30.92, "trend-foil": 5.43}
assert prices.price(hook) == 5.43, prices.price(hook)
assert prices.price({"avg": 1.29, "trend": 1.32, "trend-foil": 2.81}) == 1.32
assert prices.price({"avg": 14.99, "trend": 14.99, "trend-foil": 0}) == 14.99
assert not prices.price({"avg": None, "trend": 9.0, "trend-foil": 0})
print("PASS a foil-only card takes its foil trend, not the stale non-foil one")
