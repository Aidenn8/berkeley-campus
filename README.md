# Berkeley

Walk the UC Berkeley campus at true scale, in your browser.

**Play: https://aidenn8.github.io/berkeley-campus/**

![Looking east up Campanile Way at golden hour: California Hall, Doe Library, Wheeler Hall and the Campanile, with Memorial Stadium and the hills behind](media/hero.jpg)

All 2,443 buildings on and around campus stand on their real footprints at their real heights, with their real
wings, courtyards and roof shapes. The ground has the real shape of the hills, and 19,000 trees sit where they
actually grow. More than a hundred places are modelled by hand from photos and measurements, among them Sather Tower,
Sather Gate, Sproul, Doe, Dwinelle, Evans, Wurster, the Gateway, Haas, Memorial Stadium, the Greek Theatre, the
Big C and the Downtown Berkeley station. Paving, lawns, wall colours and roofs follow aerial photos and photographs,
and what was built or torn down since the surveys is drawn as it stands now. The sky follows the real time in
Berkeley, sunrise to stars, and the Campanile strikes the hour.

Campus is alive: students pour out of buildings ten minutes before the hour and cross at the walk signal,
cyclists ride the paths, and cars and buses run the real streets around campus, keeping to their lanes,
stopping at real traffic lights and stop signs, and waiting for people on the crosswalks. Buses run the real
route numbers between real stops. Rush hour is busy; at 3 a.m. it's quiet.

![Students walking through Sather Gate at the class change](media/rush.jpg)

Unofficial fan project, not affiliated with UC Berkeley.

## What you can do

- Walk, run, jump and ride a bike anywhere on campus. Climb any wall, including all 307 feet of the Campanile,
  and look out from its observation deck.
- Find 60 places, each with a short checked fact. Found places go on your map, and you can travel back to them.
- **Berkeley Time**: classes start ten minutes after the hour. Get to a random building across campus before
  the bell.
- Photo mode: hide the interface, fly the camera and pick the time of day.
- Customise your student.

## Controls

| | Keyboard and mouse | Touch |
|---|---|---|
| Move | W A S D | Left joystick |
| Look | Mouse (click to capture) | Drag on the right |
| Run | Shift | Run button |
| Jump, climb | Space (against a wall to climb) | Jump button |
| Bike | E | Bike button |
| Map | M | Pause → Map |
| Berkeley Time | T | Pause → Berkeley Time |
| Photo mode | P | Pause → Photo |
| Pause | Esc | Pause button |

Needs a browser with WebGL 2: recent Chrome, Edge, Firefox or Safari (iOS 16.4 or later).

## How it's made

- **Data.** An offline Python pipeline (`pipeline/`) reads OpenStreetMap for footprints, paths, lawns and
  places; the USGS 3DEP 2021 lidar survey for the ground, building heights and roof shapes, and tree positions;
  and terrain tiles for the hills and the Bay. A 2022 aerial survey (30 cm, with infrared) gives what the ground
  and the roofs are made of, the lidar also gives kerbs and lamp posts, and hand-kept lists (`pipeline/*.json`) hold
  what photos show and what changed since: each entry names its source. It bakes all of it into about 13 MB of
  compressed packs (`public/data/`).
- **Engine.** TypeScript and three.js: sun and moon positions from Berkeley's real date and time, sky, fog,
  shadows, a kinematic character controller with climbing and biking, and a procedural character with its own
  skeleton and animation.
- **World.** Terrain with level of detail, building facades drawn in shaders by material with window frames,
  sills, cornices and doors up close, instanced trees by species, hedges, shrubs and flower beds, lamps that
  light the paths at night, Strawberry Creek, the Bay, fog over the Golden Gate, and the San Francisco skyline
  at its true distance.
- **Streets and traffic.** The road network from OpenStreetMap (lanes, one-way streets, signals, signed stops,
  crosswalks, bus routes) drives a lane-following traffic simulation with car-following, signal phases and
  right of way. Kerbs, markings, signs with the real street names and the signal heads are built from the same
  lane geometry the cars use. People walk the real paths and generated sidewalks, following a campus schedule.
- **Shops and flats.** `pipeline/fronts.json` describes the street fronts people know, wall by wall, with a source for
  each; shops come from OpenStreetMap and the city's lists, and units with no known tenant are drawn shut. The other
  blocks of flats get a Berkeley type (stucco over parking, walk-up, bay-windowed, Mediterranean, infill) from their
  lot, roof, height and year.
- **Landmarks.** One module each in `src/landmarks/`, modelled from photos, published dimensions and the lidar.
  The sources for every number are noted at the top of each module. At run time they share one set of buffers, so a
  hundred of them cost a few draw calls.
- **Checking.** `pipeline/audit/` compares the model with the lidar and finds photographs by place and direction;
  `dev/accuracy.html` draws the model from a photo's own position, to look at the two side by side. Photos are only
  looked at, never shipped. Still approximate: the backs of buildings nobody photographed, the species of most trees,
  and shops whose tenants no public source names.

Design notes: `notes/DESIGN.md`.

## Run it locally

```sh
npm install
npm run dev        # http://127.0.0.1:5300
npm test
npm run build      # static site in docs/
```

Rebuild the data (downloads about 1 GB into `pipeline/cache/` on the first run):

```sh
cd pipeline
uv run python run.py
```

## Credits

- Map data © OpenStreetMap contributors, available under the Open Database License (ODbL).
- Elevation and lidar: U.S. Geological Survey 3D Elevation Program (public domain).
- Aerial imagery: National Agriculture Imagery Program, USDA and USGS, 2022 (public domain).
- Street trees: City of Berkeley tree inventory 2013, from UC Berkeley Library GeoData; some campus trees: iNaturalist
  observers.
- Lots, open-front buildings and places to eat: City of Berkeley open data. Years of buildings north of campus: the
  map of the 1923 fire by the UC Berkeley Archaeological Research Facility.
- Buses an hour: AC Transit schedule data (CC BY 3.0), August 2026 to April 2027, and the Bear Transit timetables.
- Outer terrain: AWS Terrain Tiles (Mapzen), from SRTM, USGS and other public sources.
- Typefaces: Cormorant Garamond, EB Garamond and Source Sans 3 (SIL Open Font License).

Building names, dates and heights come from public sources (Wikipedia, berkeley.edu, the National Register of
Historic Places and others). If you spot a mistake, open an issue.
