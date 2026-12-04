"""Which buildings stand on the map (buildings.belongs), and how high the ones at its edge are."""
import numpy as np
from shapely.geometry import box

from bake import changes as C
from bake.buildings import Bldg, belongs, measure
from bake.grids import Grid

BOUNDS = (0.0, 100.0, 0.0, 100.0)


def test_buildings_at_the_edge_of_the_map():
    assert belongs(box(90, 40, 105, 60), BOUNDS)  # its middle is inside
    assert belongs(box(92, 40, 122, 60), BOUNDS)  # 27 % of it
    assert belongs(box(95, 0, 195, 100), BOUNDS)  # 5 %, but 500 m2
    assert not belongs(box(98, 40, 118, 60), BOUNDS)  # 10 %, 40 m2
    assert not belongs(box(97, 40, 104, 46), BOUNDS) and belongs(box(94, 40, 110, 46), BOUNDS)  # a shed: 18 m2, 36 m2
    assert not belongs(box(120, 40, 140, 60), BOUNDS)


def test_mostly_past_the_survey_the_mapped_storeys_count():
    core, fine = Grid(0.0, 0.0, 1.0, 101, 101), Grid(-0.25, -0.25, 0.5, 202, 202)
    dtm, gcnt = np.full(core.shape, 10.0), np.zeros(core.shape, int)
    dsm = np.full(fine.shape, 10.0)
    dsm[:, 150:] = 16.0
    far = lambda levels: Bldg("w1", {"building": "apartments", "building:levels": levels}, box(90, 20, 130, 60), None)  # noqa: E731
    six, two = far("6"), far("2")
    assert measure(six, dtm, core, dsm, fine, gcnt) and six.source == "osm" and 17 < six.eave - six.base < 24
    assert measure(two, dtm, core, dsm, fine, gcnt) and two.source == "lidar" and abs(two.eave - 16) < 0.5
    near = Bldg("w2", {"building": "apartments", "building:levels": "6"}, box(80, 20, 105, 60), None)
    assert measure(near, dtm, core, dsm, fine, gcnt) and near.source == "lidar"


def test_a_building_added_from_drawings_replaces_its_outline():
    """Otherwise an outline at the edge of the map (the Lawrence Hall of Science) is there twice."""
    cs = C.load()
    assert "w24026035" in C.gone(cs)
    assert all(o in C.gone(cs) for c in cs if c.action == "add" and c.parts for o in c.osm)
