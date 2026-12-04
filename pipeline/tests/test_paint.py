import math

import numpy as np
import shapely
from shapely.geometry import LineString, box

from bake import paint


def test_stalls_come_with_a_car_in_the_middle_of_each():
    lot = box(0, 0, 40, 17)
    lines, bays = paint.stalls([lot], [LineString([(0, 8.5), (40, 8.5)])], lot, shapely.Point())
    assert len(bays) >= 20 and len(lines) > len(bays)
    strokes = [LineString([ln[:2], ln[2:4]]).buffer(ln[4] / 2) for ln in lines]
    for x, z, yaw in bays:
        assert lot.contains(shapely.Point(x, z))
        assert not any(s.intersects(box(x - 0.9, z - 2.2, x + 0.9, z + 2.2)) for s in strokes)
        # nose in: a car north of the aisle points north (yaw 0), one south of it south
        assert abs(math.cos(yaw) - (1 if z < 8.5 else -1)) < 1e-6


def test_rows_drawn_by_hand_take_the_place_of_the_ones_made_up():
    lot = box(0, 0, 40, 17)
    row = {"from": [5, 3], "to": [17, 3], "line": [1.5, 5], "pitch": 3.0}
    places = [{"place": "lot", "stalls": [row], "paint": [{"line": [[0, -5], [10, -5]], "pair": 3}, {"color": "b23a2e", "width": 0.15, "line": [[0, 20], [5, 20], [9, 21]]}]}]
    out, stats, bays = paint.paint([], [lot], [LineString([(0, 8.5), (40, 8.5)])], lot, shapely.Point(), places=places)
    assert stats["stalls"] == 4 and len(bays) == 12
    white, red = out
    w = np.reshape(white["lines"], (-1, 5))
    assert len(w) == 5 + 2 and sorted(w[-2:, 1].tolist() + w[:2, 1].tolist())  # five lines for four stalls, a crosswalk's two
    assert {-5.0, -2.0} <= set(w[:, 1])
    assert red["color"] == 0xB23A2E and len(red["lines"]) == 10
    x, z, yaw = bays[:3]
    assert (x, z) == (7.25, 5.5) and abs(yaw - round(math.atan2(-1.5, -5), 2)) < 0.011
