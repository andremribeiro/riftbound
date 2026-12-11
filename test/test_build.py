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

# A printing without a picture is looked up in Riot's gallery under the gallery's own id for it.
keys = [build.gallery_key(r) for r in ["unl-t02-t05", "unl-t01", "rad-008-167", "unl-229*-219", "unl-r03b"]]
assert keys == ["unl-t02", "unl-t01", "rad-008-167", "unl-229-star-219", "unl-r03b"], keys
print("PASS a double-sided token is looked up by its front in Riot's gallery, and a signature by its spelled-out star")

# Errors in the sources are corrected by card key; one a source has since fixed is reported, so it can be removed.
raw = [{"key": "ven-155-166", "name": "Yordle, Kennen - Heart of the Tempest", "classification": {"domain": ["Order", "Chaos"]}},
       {"key": "rad-003-167", "name": "Bilgewater Tracker", "classification": {"domain": ["Body"]}},
       {"key": "rad-106-167", "name": "The Good Stuff", "classification": {"domain": ["Chaos"]}}]
stale = build.correct(raw, {"ven-155-166": {"name": "Kennen - Heart of the Tempest"}, "rad-003-167": {"domain": ["Fury"]},
                            "rad-106-167": {"domain": ["Chaos"]}})
assert raw[0]["name"] == "Kennen - Heart of the Tempest" and raw[0]["classification"]["domain"] == ["Order", "Chaos"], raw[0]
assert raw[1]["classification"]["domain"] == ["Fury"], raw[1]
assert stale == ["rad-106-167"], stale
print("PASS a correction replaces the source's name or domain, and one the source already has is reported")
for bad, why in [({"ven-999-166": {"name": "Gone"}}, "a card no source has any more"),
                 ({"rad-003-167": {"domains": ["Fury"]}}, "a field it can't set")]:
    try:
        build.correct(raw, bad)
    except AssertionError:
        print(f"PASS a correction for {why} stops the build")
    else:
        raise SystemExit(f"FAIL a correction for {why} was ignored")

# Main sets are the booster expansions; the source has no set type, so promos and starter boxes are named.
kinds = {s["set_id"]: build.is_main(s) for s in [{"set_id": "VEN", "name": "Vendetta"},
         {"set_id": "OGS", "name": "Origins: Proving Grounds"}, {"set_id": "PR", "name": "Riftbound Promotional Cards"}]}
assert kinds == {"VEN": True, "OGS": False, "PR": False}, kinds
print("PASS only booster expansions are main sets, not promos or the Proving Grounds starter box")

# Printings without a picture borrow one only from a printing that looks the same.
def rec(rid, name, kind="Unit", label="", key=None):
    m = {"clean_name": name, "alternate_art": False, "overnumbered": False, "signature": False, **({"label": label} if label else {})}
    return {"riftbound_id": rid, "key": key or rid, "name": name, "set": {"set_id": rid.split("-")[0].upper()}, "metadata": m,
            "classification": {"type": kind}}
raw = [rec("ogn-007-298", "Fury Rune", "Rune"), rec("rad-008-167", "War Scout"), rec("rad-120-167", "Jarvan IV, Exemplar of Demacia"),
       rec("rad-139-167", "Ekko, Boy Who Shattered Time"), rec("rad-168-167", "Ekko, Boy Who Shattered Time"),
       rec("rad-176-167", "Jarvan IV, Exemplar of Demacia"), rec("rad-050-167", "Orianna, Lady of Clockwork"),
       # the rest have no picture
       rec("sfd-r01", "Fury Rune", "Rune"), rec("sfd-r01a", "Fury Rune", "Rune"), rec("rad-168*-167", "Ekko, Boy Who Shattered Time"),
       rec("rad-179*-167", "Jarvan IV, Exemplar of Demacia", label="Heartsteel Signature", key="rad-179*-167|heartsteel-signature"),
       rec("rad-171*-167", "Orianna, Lady of Clockwork"), rec("rad-171-167", "Orianna, Lady of Clockwork"),
       rec("rad-008-167", "War Scout (Metal)", key="rad-008-167|metal"),
       rec("opp-008-167", "War Scout", label="Prize Wall", key="opp-008-167|prize-wall"), rec("opp-014-167", "Shimmering Swimmer"),
       rec("rad-010a-167", "War Scout")]
images = ["fury", "scout", "jarvan", "ekko", "ekko-over", "jarvan-over", "orianna"] + [None] * 10
got = {k: d["key"] for k, d in build.borrow_art(raw, images).items()}
assert got == {"sfd-r01": "ogn-007-298", "rad-168*-167": "rad-168-167", "rad-179*-167|heartsteel-signature": "rad-176-167",
               "opp-008-167|prize-wall": "rad-008-167"}, got
assert images[7:] == ["fury", None, "ekko-over", "jarvan-over", None, None, None, "scout", None, None], images
print("PASS a standard rune takes the same rune's picture from another set, but an alt-art rune doesn't")
print("PASS a signature takes its unsigned twin's picture, else its set's overnumbered printing's, never the plain printing's")
print("PASS a stamped promo still takes the printing it stamps; unlabelled promos, alt arts, overnumbered and metal printings stay without")
