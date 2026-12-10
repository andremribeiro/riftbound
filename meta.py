"""Fetch recent top Riftbound decklists from TopDeck.gg into meta.json.

Run:  TOPDECK_API_KEY=... python3 meta.py [site_dir]   (stdlib only; the deploy workflow runs it daily)
Writes <site_dir>/meta.json: {"updated": newest event's date, "decks": [...]}, a list for each of
the top TOP standings, where public, of every Constructed event of MIN_PLAYERS or more since
the last ban list. Lists keep TopDeck's card names ("Fiora, Grand Duelist"), which the page
matches to ours ("Fiora - Grand Duelist") the way it matches Cardmarket's.

TopDeck's developer terms forbid scraping its pages and require a visible credit wherever the
lists show (the Meta view has it), so this uses the API with a free account's key.
"""

import json
import os
import re
import sys
import urllib.request
from datetime import datetime, timezone
from pathlib import Path

from prices import norm

API = "https://topdeck.gg/api/v2/tournaments"
SINCE = "2026-11-23"  # the last Standard ban list (BANNED in index.html); move both together, older lists may hold banned cards
MIN_PLAYERS = 64
TOP = 16
SECTIONS = ("Runes", "Battlefields", "Mainboard")  # a deck as the page keeps it: legend and champion apart, no sideboard


def ordinal(n):
    return f"{n}{'th' if 10 <= n % 100 <= 20 else {1: 'st', 2: 'nd', 3: 'rd'}.get(n % 10, 'th')}"


def decks(events, cards):
    """meta.json's decks from TopDeck's tournaments, standings in finishing order. A list
    with a card we don't have (a set newer than cards.json) is left out: the page couldn't
    show or check it, and an unknown legend would merge with other unknown ones."""
    known = {norm(c["name"]) for c in cards}
    out = []
    for e in events:
        # The day where it was played: TopDeck gives UTC, which puts a morning start in Manila
        # on the day before. Online events have no place, so they keep UTC.
        # ponytail: solar time from longitude, a tz database if an event ever lands on the wrong day
        lng = (e.get("eventData") or {}).get("lng")
        local = e["startDate"] + (round(lng / 15) * 3600 if lng is not None else 0)
        date = datetime.fromtimestamp(local, timezone.utc).date().isoformat()
        for place, s in enumerate(e.get("standings", [])[:TOP], 1):
            deck = s.get("deckObj") or {}
            legend, champion = next(iter(deck.get("Legend", {})), None), next(iter(deck.get("Champion", {})), None)
            listed = {}
            for section in SECTIONS:
                for n, v in deck.get(section, {}).items():
                    listed[n] = listed.get(n, 0) + v["count"]
            if not (legend and champion) or any(norm(n) not in known for n in (legend, champion, *listed)):
                continue
            out.append({"name": re.split(r" - |, ", legend)[0], "player": s["name"], "event": e["tournamentName"],
                        "placement": ordinal(place), "date": date, "source": f"https://topdeck.gg/event/{e['TID']}",
                        "legend": legend, "champion": champion, "cards": listed})
    # The page heads a legend's lists with this name; two legends of one champion would read alike.
    legends = {}
    for d in out:
        legends.setdefault(d["name"], set()).add(d["legend"])
    for d in out:
        if len(legends[d["name"]]) > 1:
            d["name"] = d["legend"]
    return out


def main(site):
    key = os.environ.get("TOPDECK_API_KEY") or sys.exit("TOPDECK_API_KEY is not set")
    since = int(datetime.fromisoformat(SINCE).replace(tzinfo=timezone.utc).timestamp())
    # ponytail: every event since the ban list; add "last" (days) if the list grows too long between ban lists
    body = {"game": "Riftbound", "format": "Constructed", "start": since, "participantMin": MIN_PLAYERS, "columns": ["name", "decklist"]}
    req = urllib.request.Request(API, data=json.dumps(body).encode(), headers={
        "Authorization": key, "Content-Type": "application/json", "User-Agent": "riftbound-collection-meta"})
    with urllib.request.urlopen(req, timeout=120) as r:
        events = json.load(r)
    out = decks(events, json.loads((site / "cards.json").read_text(encoding="utf-8"))["cards"])
    if not out:
        sys.exit("TopDeck returned no decklists of known cards; keeping meta.json")
    # The newest event's date, not today's, so a day without new events leaves the file unchanged.
    updated = max(d["date"] for d in out)
    tmp = site / "meta.json.tmp"  # written whole, then swapped in, so a failure can't leave half a file to commit
    tmp.write_text(json.dumps({"updated": updated, "decks": out}, indent=1, ensure_ascii=False) + "\n", encoding="utf-8")
    os.replace(tmp, site / "meta.json")
    print(f"{len(out)} decks from {len(events)} events, newest {updated}")


if __name__ == "__main__":
    main(Path(sys.argv[1] if len(sys.argv) > 1 else Path(__file__).parent / "docs"))
