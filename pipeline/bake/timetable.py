"""How many buses an hour each line sends through the map on a weekday, from the published timetables.

timetable.json holds, per line and direction, the stops inside the map in driving order and the buses per hour of the day:
- AC Transit: its GTFS feed of August 2026 to April 2027, counted for Thursday 3 December 2026. `uv run python -m bake.timetable
  <gtfs.zip>` reads the feed (https://files.mobilitydatabase.org/mdb-2455/latest.zip) and writes the file anew.
- Bear Transit: the timetables on https://pt.berkeley.edu/CampusShuttles (C and H by their tables of 9 October 2025, the others by
  their first and last trips and their 30 minutes). See BEAR.
"""
import csv
import io
import json
import math
import sys
import zipfile
from collections import defaultdict
from datetime import date

from shapely.geometry import LineString, Point

from . import config

PATH = config.PIPELINE / "timetable.json"
DAY = date(2026, 12, 3)
NEAR = 45.0  # m from a line to a stop of its own kerb


def hours(*spans) -> list:
    """Buses per hour from (first departure, last departure, minutes between) in hours."""
    out = [0] * 24
    for first, last, every in spans:
        for k in range(int(round((last - first) * 60 / every)) + 1):
            out[int(first + k * every / 60 + 1e-6) % 24] += 1
    return out


# Departures from the line's first stop: 45 past six is 6.75.
BEAR = [
    {"ref": "C", "to": "Central Campus", "hours": hours((6.75, 10.75, 20), (16 + 35 / 60, 18 + 35 / 60, 20))},
    {"ref": "H", "to": "Space Sciences Lab", "hours": hours((7 + 40 / 60, 18 + 10 / 60, 30), (19, 19, 30))},
    {"ref": "H", "to": "Hearst Mining Circle", "hours": hours((7 + 55 / 60, 18 + 25 / 60, 30), (19.25, 19.25, 30))},
    {"ref": "P", "to": "Perimeter", "hours": hours((7, 19, 30))},
    {"ref": "R", "to": "Reverse Perimeter", "hours": hours((7.25, 18.25, 30))},
    {"ref": "N", "to": "Night Safety North", "hours": hours((19.75, 25.75, 30))},
    {"ref": "S", "to": "Night Safety South", "hours": hours((19.5, 26.5, 30))},
]


def load(path=PATH) -> list:
    return json.loads(path.read_text())["lines"] if path.exists() else []


def read_gtfs(path, day: date) -> list:
    z = zipfile.ZipFile(path)

    def rows(name):
        return csv.DictReader(io.TextIOWrapper(z.open(name), "utf-8-sig"))

    ymd, weekday = day.strftime("%Y%m%d"), day.strftime("%A").lower()
    active = {r["service_id"] for r in rows("calendar.txt") if r[weekday] == "1" and r["start_date"] <= ymd <= r["end_date"]}
    for r in rows("calendar_dates.txt"):
        if r["date"] == ymd:
            (active.add if r["exception_type"] == "1" else active.discard)(r["service_id"])
    stops = {r["stop_id"]: (float(r["stop_lat"]), float(r["stop_lon"])) for r in rows("stops.txt")}
    inside = {k for k, (a, o) in stops.items() if config.SOUTH <= a <= config.NORTH and config.WEST <= o <= config.EAST}
    names = {r["route_id"]: r["route_short_name"] for r in rows("routes.txt")}
    trips = {r["trip_id"]: r for r in rows("trips.txt") if r["service_id"] in active}
    calls = defaultdict(list)
    for r in rows("stop_times.txt"):
        if r["trip_id"] in trips and r["stop_id"] in inside:
            h, m, s = (int(v) for v in r["departure_time"].split(":"))
            calls[r["trip_id"]].append((int(r["stop_sequence"]), r["stop_id"], h * 60 + m + s / 60))
    lines = {}
    for tid, seq in calls.items():
        seq.sort()
        t = trips[tid]
        ln = lines.setdefault((names[t["route_id"]], t["direction_id"]), {"to": defaultdict(int), "seqs": defaultdict(int), "hours": [0] * 24, "min": []})
        ln["to"][t["trip_headsign"]] += 1
        ln["seqs"][tuple(s for _, s, _ in seq)] += 1
        ln["hours"][int(seq[0][2] // 60) % 24] += 1
        ln["min"].append((len(seq), seq[-1][2] - seq[0][2]))
    out = []
    for (ref, _), ln in sorted(lines.items(), key=lambda kv: (len(kv[0][0]), kv[0])):
        best = max(ln["seqs"], key=lambda s: (ln["seqs"][s], len(s)))
        out.append({"ref": ref, "to": max(ln["to"], key=ln["to"].get), "hours": ln["hours"],
                    "stops": [[round(stops[s][0], 5), round(stops[s][1], 5)] for s in best],
                    "minutes": round(sorted(m for n, m in ln["min"] if n == len(best))[sum(n == len(best) for n, _ in ln["min"]) // 2], 1)})
    return out


def in_order(line: LineString, pts) -> int:
    """How many of the points lie along the line in driving order."""
    best = []  # best[i] = longest rising run that ends at point i
    for p in pts:
        q = Point(p)
        if line.distance(q) > NEAR:
            continue
        s = line.project(q)
        best.append((s, 1 + max((n for t, n in best if t < s - 5), default=0)))
    return max((n for _, n in best), default=0)


def assign(routes: list, lines: list, frame) -> None:
    """Writes `trips`, buses per hour of a weekday, into each route piece ({"ref", "line", "relations", ...}) whose line is in a timetable.
    A direction goes to the piece that passes its stops in order, and to the other pieces of the same relation."""
    known = {ln["ref"] for ln in lines}
    for r in routes:
        if r["ref"] in known:
            r["trips"] = [0] * 24
    for ref in known:
        own = [r for r in routes if r["ref"] == ref]
        if not own:
            continue
        for k, ln in enumerate([ln for ln in lines if ln["ref"] == ref]):
            if ln.get("stops"):
                pts = [tuple(float(v) for v in frame.lonlat_to_xz(lon, lat)) for lat, lon in ln["stops"]]
                score = [in_order(r["line"], pts) for r in own]
                if max(score) < 2:
                    continue  # it only touches the map
                top = own[score.index(max(score))]
            else:  # a table without stops: the relation with that end, or the line's only way round
                top = next((r for r in own if any(ln["to"].lower() in n.lower().split("=>")[-1] for n in r["names"])), own[min(k, len(own) - 1)])
            for r in own:
                if r["relations"] & top["relations"]:
                    r["trips"] = [a + b for a, b in zip(r["trips"], ln["hours"])]


def main() -> None:
    lines = read_gtfs(sys.argv[1], DAY) + BEAR
    body = ",\n".join("  " + json.dumps(ln) for ln in lines)
    PATH.write_text('{"source": "AC Transit GTFS feed of 9 August 2026 to 3 April 2027, weekday; Bear Transit timetables, pt.berkeley.edu/CampusShuttles",\n'
                    f'"day": "{DAY}",\n"lines": [\n{body}\n]}}\n')
    print(f"{PATH}: {len(lines)} lines and directions, {sum(sum(ln['hours']) for ln in lines)} buses a day")


if __name__ == "__main__":
    main()
