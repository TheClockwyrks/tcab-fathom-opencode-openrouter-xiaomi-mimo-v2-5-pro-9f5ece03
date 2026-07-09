export const STAGE_W = 1280;
export const STAGE_H = 720;
export const TILE = 32;
export const COLS = 36;
export const ROWS = 18;
export const MAZE_X = 64;
export const MAZE_Y = 80;
export const HUD_TOP_H = 80;
export const HUD_BOT_Y = 656;
export const HUD_BOT_H = 64;

export const FORAGER_SPEED = 128;
export const LURE_SPEED = 116;
export const LISTENER_PATROL_SPEED = 120;
export const LISTENER_CHASE_SPEED = 184;
export const LISTENER_ACCEL = 50;
export const LISTENER_TURN_THRESHOLD = 130;
export const FLAREFISH_SPEED = 116;
export const DRIFTER_SPEED = 64;

export const VISION_BASE = 96;
export const VISION_BONUS = 64;
export const BRIGHTNESS_GAIN = 0.34;
export const BRIGHTNESS_HALF_LIFE = 0.9;

export const SONAR_COOLDOWN = 3.5;
export const SONAR_RANGE = 9;
export const SONAR_MARK_DURATION = 1.5;

export const INK_COOLDOWN = 8;
export const INK_RADIUS = 80;
export const INK_DURATION = 3;

export const LURE_LINGER = 2;
export const LURE_TELL_RANGE = 96;
export const LISTENER_HEAR_RANGE = 64;

export const FLARE_INTERVAL = 7;
export const FLARE_CHARGE = 0.5;
export const FLARE_BLOOM = 1;
export const FLARE_RADIUS = 192;
export const FLARE_HUNT_DURATION = 4;

export const LISTENER_PULSE_INTERVAL = 3;

export const DRIFTER_INTERVAL = 25;
export const DRIFTER_LIFETIME = 12;

export const STARTING_LIVES = 3;
export const PLANKTON_SCORE = 10;
export const DRIFTER_SCORE = 200;
export const TRENCH_CLEAR_SCORE = 500;

export const CHOMP_FPS = 9;
export const SWIM_FPS = 7;

export const SIM_RATE = 120;
export const SIM_DT = 1 / SIM_RATE;

export const DIVE_COUNTDOWN = 3;

export const COLOR = {
  bg: '#03060c',
  floor: '#0a1422',
  wall: '#16293d',
  wallEdge: '#24506b',
  player: '#46f0e0',
  plankton: '#b8f5c8',
  sonar: '#5ef2ff',
  lure: '#ffd166',
  listener: '#c46bff',
  flarefish: '#ff7a59',
  ink: '#0b0a1f',
  text: '#e6edf3',
  textDim: '#8a94a6',
} as const;

export const DIR = {
  none: -1,
  up: 0,
  down: 1,
  left: 2,
  right: 3,
} as const;

export type Dir = typeof DIR[keyof typeof DIR];

export const DX = [0, 0, -1, 1];
export const DY = [-1, 1, 0, 0];
export const OPPOSITE = [1, 0, 3, 2];

export enum GameState {
  Title = 0,
  HowToPlay = 1,
  InTrench = 2,
  DiveCountdown = 3,
  Paused = 4,
  TrenchCleared = 5,
  GameOver = 6,
}
