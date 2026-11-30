"""Checks build.tcg_cards on the case that hid Kai'Sa, Rebel's price: TCGplayer
lists Radiance's K/DA special art as "Kai'Sa, Rebel (K/DA Special Art Card)",
the only product numbered SP4, while Riot's gallery already has it as
rad-sp4-005. That is one card, not two; a stamped promo next to an unstamped
product with the same number (OPP Top 8) is a real second printing.
Run: uv run --with pillow python -I test/test_build.py (test/run.sh runs it too)."""
import pathlib
import sys

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent.parent))
import build  # noqa: E402


def product(pid, name, number, card_type="Unit"):
    return {"productId": pid, "name": name, "imageUrl": f"https://img/{pid}_200w.jpg",
            "extendedData": [{"name": "Number", "value": number}, {"name": "Card Type", "value": card_type}]}


CATALOGUE = {
    "groups": [{"groupId": 1, "abbreviation": "RAD", "name": "Radiance", "publishedOn": "2026-10-16T00:00:00"},
               {"groupId": 2, "abbreviation": "OPP", "name": "Organized Play", "publishedOn": "2025-10-31T00:00:00"}],
    1: [product(10, "Kai'Sa, Rebel (K/DA Special Art Card)", "SP4/005")],
    2: [product(20, "Edge of Night", "139/221", "Gear"), product(21, "Edge of Night (Top 8)", "139/221", "Gear"),
        product(22, "Edge of Night (Champion)", "139/221", "Gear"),
        # Riftcodex already has the plain and metal printings (by TCGplayer id); the Prize Wall stamp is a third one.
        product(30, "Kai'Sa, Daughter of the Void", "247/298"), product(31, "Kai'Sa, Daughter of the Void (Metal)", "247/298"),
        product(32, "Kai'Sa, Daughter of the Void (Prize Wall)", "247/298")],
}
fetch = lambda url: {"results": CATALOGUE["groups"] if url.endswith("/groups") else CATALOGUE[int(url.split("/")[-2])]}

cards, sets, aliases = build.tcg_cards({"rad-sp4-005", "opp-139-221", "opp-247-298", "opp-247-298|metal"}, {"30", "31"}, fetch=fetch)
keys = sorted(c["key"] for c in cards)
assert keys == ["opp-139-221|champion", "opp-139-221|top-8", "opp-247-298|prize-wall"], keys
assert aliases == {"rad-sp4-005|k-da-special-art-card": "rad-sp4-005"}, aliases
print("PASS a card TCGplayer lists once under a label isn't added twice, and its old id points to the card")
print("PASS stamped promos beside an unstamped printing are still added, even when we already have that printing")
