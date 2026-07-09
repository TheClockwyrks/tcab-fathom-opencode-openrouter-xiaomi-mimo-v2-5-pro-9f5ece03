import { Dir } from './constants';

export interface Vec2 {
  x: number;
  y: number;
}

export interface Entity {
  col: number;
  row: number;
  x: number;
  y: number;
  dir: Dir;
  speed: number;
  desiredDir: Dir;
  moving: boolean;
}

export enum PredatorState {
  InDen = 0,
  Patrol = 1,
  Hunt = 2,
}

export interface Predator extends Entity {
  state: PredatorState;
  fixCol: number;
  fixRow: number;
  lingerTimer: number;
  releaseTimer: number;
  released: boolean;
  huntSpeed: number;
  patrolSpeed: number;
  currentSpeed: number;
  animFrame: number;
  animTimer: number;
  tellTimer: number;
  flareTimer: number;
  flarePhase: number;
  marked: boolean;
  markTimer: number;
}

export interface InkCloud {
  x: number;
  y: number;
  timer: number;
}

export interface Drifter extends Entity {
  timer: number;
  animFrame: number;
  animTimer: number;
  marked: boolean;
  markTimer: number;
}

export interface SonarPulse {
  x: number;
  y: number;
  timer: number;
  frame: number;
  isListener: boolean;
}

export interface FlareBloom {
  x: number;
  y: number;
  timer: number;
  frame: number;
}

export interface SpriteSheet {
  frames: HTMLImageElement[];
  frameW: number;
  frameH: number;
}
