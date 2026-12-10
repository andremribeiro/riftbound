"""Checks meta.decks, which turns TopDeck.gg's tournament results into meta.json lists.
Run: python3 -I test/test_meta.py (test/run.sh runs it too)."""
import pathlib
import sys

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent.parent))
import meta  # noqa: E402

cards = [{"name": n} for n in (  # as cards.json names them: " - " where TopDeck writes ", "
    "Fiora - Grand Duelist", "Fiora - Other Legend", "Fiora - Victorious", "Body Rune", "Sunken Temple", "Riposte")]


def row(name="P", legend="Fiora, Grand Duelist", main="Riposte", champion=True):
    return {"name": name, "deckObj": {
        "Legend": {legend: {"id": "SFD-205", "count": 1}},
        "Champion": {"Fiora, Victorious": {"id": "OGN-232", "count": 1}} if champion else {},
        "Runes": {"Body Rune": {"id": "OGN-126", "count": 12}},
        "Battlefields": {"Sunken Temple": {"id": "SFD-218", "count": 1}},
        "Mainboard": {main: {"id": "SFD-206", "count": 3}},
        "Sideboard": {"Brand New Card": {"id": "NEW-001", "count": 2}},
        "metadata": {}}}


rows = [row(f"P{i}") for i in range(1, 18)]
rows[1] = {"name": "P2", "deckObj": None}  # no public list
rows[3] = row("P4", main="Brand New Card")  # a card newer than our catalogue: the page couldn't show it
rows[4] = row("P5", champion=False)  # every deck needs a champion; the page can't build one without
event = {"TID": "ev", "tournamentName": "Event", "startDate": 1796573700, "standings": rows}  # online: no eventData
got = meta.decks([event], cards)
assert [d["player"] for d in got] == ["P1", "P3"] + [f"P{i}" for i in range(6, 17)], [d["player"] for d in got]
print("PASS the top 16 standings with a list of known cards become meta decks")

d = got[1]
assert (got[0]["placement"], d["placement"], got[-1]["placement"]) == ("1st", "3rd", "16th"), d
assert d == {"name": "Fiora", "player": "P3", "event": "Event", "placement": "3rd", "date": "2026-12-06",
             "source": "https://topdeck.gg/event/ev", "legend": "Fiora, Grand Duelist", "champion": "Fiora, Victorious",
             "cards": {"Body Rune": 12, "Sunken Temple": 1, "Riposte": 3}}, d
print("PASS a list keeps its runes, battlefields and main deck, not its sideboard")

# Manila started at 23:00 UTC on 27 Nov, which was the morning of the 28th there.
manila = {**event, "TID": "mnl", "startDate": 1795820400, "eventData": {"lat": 14.6, "lng": 121.0}, "standings": [row()]}
assert meta.decks([manila], cards)[0]["date"] == "2026-11-28", meta.decks([manila], cards)
print("PASS an event is dated by its own day where it was played")

other = {**event, "TID": "ev2", "standings": [row(legend="Fiora, Other Legend")]}
names = {d["legend"]: d["name"] for d in meta.decks([event, other], cards)}
assert names == {"Fiora, Grand Duelist": "Fiora, Grand Duelist", "Fiora, Other Legend": "Fiora, Other Legend"}, names
print("PASS two legends of one champion are told apart by their full names")
