/** Player movement constants (metres, seconds). */
export const SPEED = { walk: 4.5, sprint: 8.5, bike: 12, climb: 2, swim: 2.2, swimSprint: 3.4 } as const;
export const PLAYER_RADIUS = 0.35;
export const PLAYER_HEIGHT = 1.75;
/** Highest ledge the player walks onto without jumping. */
export const STEP_UP = 0.45;
/** Water deeper than this is swum. */
export const SWIM_DEPTH = 1.2;
/** Longest simulated frame; longer frames (background tab, hitch) are cut to this. */
export const MAX_DT = 0.1;
export const GRAVITY = 22;
export const JUMP_SPEED = 7.2;
export const BIKE_HOP = 4.5;
