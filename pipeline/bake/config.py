"""Fixed settings for the bake: the playable box, sources, cache and output folders."""
import os
from pathlib import Path

PIPELINE = Path(__file__).resolve().parent.parent
REPO = PIPELINE.parent
CACHE = PIPELINE / "cache"
# BAKE_OUT=<dir> writes the packs somewhere else (to try a change without touching the shipped data).
OUT = Path(os.environ["BAKE_OUT"]).resolve() if os.environ.get("BAKE_OUT") else REPO / "public" / "data"

# Playable box (WGS84): Oxford St / downtown BART to the Big C and Strawberry Canyon, Hearst Ave to Dwight Way.
SOUTH, NORTH = 37.8635, 37.8790
WEST, EAST = -122.2700, -122.2420

# Extra margin (degrees) fetched from OSM so roads and footprints crossing the box edge stay whole.
OSM_MARGIN = 0.0015

USER_AGENT = "campus-map-build/0.1"
OVERPASS_URL = "https://overpass-api.de/api/interpreter"

# USGS 3DEP lidar as Entwine Point Tiles (EPSG:3857). AlamedaCo_3_2021 covers almost the whole box;
# AlamedaCo_2_2021 stops at lat 37.8744 (mid-campus) but fills the south-east corner that _3 lacks.
EPT_BASE = "https://s3-us-west-2.amazonaws.com/usgs-lidar-public"
EPT_PRIMARY = "CA_AlamedaCo_3_2021"
EPT_FILL = "CA_AlamedaCo_2_2021"
# Deepest octree level fetched (~25 points/m2 over the box, ~1 GB). Each level roughly quadruples density;
# EPT's coarse levels sample per 3D voxel, so ground needs the deeper levels.
EPT_MAX_DEPTH = 10

TERRARIUM_URL = "https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png"
TERRARIUM_ZOOM = 12  # ~30 m per pixel at this latitude

# Outer DEM extent in world metres (x east, z south) and cell size.
OUTER_MIN_X, OUTER_MAX_X = -36000.0, 18000.0
OUTER_MIN_Z, OUTER_MAX_Z = -24000.0, 24000.0
OUTER_CELL = 60.0

# Core grid cell (m).
CORE_CELL = 1.0

ORIGIN_NAME = "Sather Tower"
