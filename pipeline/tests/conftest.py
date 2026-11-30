import sys
from pathlib import Path

import numpy as np
import pytest

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from bake import config  # noqa: E402


@pytest.fixture(scope="session")
def osm():
    if not (config.CACHE / "osm" / "box.json").exists():
        pytest.skip("OSM cache missing: run `uv run python run.py` first")
    from bake.osm import OSM, fetch_osm

    o = OSM(fetch_osm())
    return o


@pytest.fixture(scope="session")
def frame(osm):
    from bake.origin import make_frame

    f = make_frame(osm)
    osm.set_frame(f)
    return f


@pytest.fixture(scope="session")
def survey(frame):
    """Cached outputs of the last run (DTM, DSM, ground counts) on the core grid."""
    if not (config.CACHE / "survey.npz").exists() or not (config.CACHE / "dtm.npy").exists():
        pytest.skip("survey cache missing: run `uv run python run.py` first")
    from bake.grids import core_grid

    g = core_grid(frame)
    d = np.load(config.CACHE / "survey.npz")
    return {"grid": g, "fine": g.sub(2), "dtm": np.load(config.CACHE / "dtm.npy"), "dsm": d["dsm"], "gcnt": d["gcnt"],
            "gsum": d["gsum"]}
