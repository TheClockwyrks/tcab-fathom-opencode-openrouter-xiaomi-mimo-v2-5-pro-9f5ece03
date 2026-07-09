import {
  STAGE_W, STAGE_H, TILE, COLS, ROWS, MAZE_X, MAZE_Y,
  HUD_TOP_H, HUD_BOT_Y, HUD_BOT_H,
  FORAGER_SPEED, LURE_SPEED, LISTENER_PATROL_SPEED, LISTENER_CHASE_SPEED,
  LISTENER_ACCEL, LISTENER_TURN_THRESHOLD, FLAREFISH_SPEED, DRIFTER_SPEED,
  VISION_BASE, VISION_BONUS, BRIGHTNESS_GAIN, BRIGHTNESS_HALF_LIFE,
  SONAR_COOLDOWN, SONAR_RANGE, SONAR_MARK_DURATION,
  INK_COOLDOWN, INK_RADIUS, INK_DURATION,
  LURE_LINGER, LURE_TELL_RANGE, LISTENER_HEAR_RANGE,
  FLARE_INTERVAL, FLARE_CHARGE, FLARE_BLOOM, FLARE_RADIUS, FLARE_HUNT_DURATION,
  LISTENER_PULSE_INTERVAL, DRIFTER_INTERVAL, DRIFTER_LIFETIME,
  STARTING_LIVES, PLANKTON_SCORE, DRIFTER_SCORE, TRENCH_CLEAR_SCORE,
  CHOMP_FPS, SWIM_FPS, SIM_DT, DIVE_COUNTDOWN,
  COLOR, DIR, DX, DY, OPPOSITE, GameState,
  type Dir,
} from './constants';
import type {
  Entity, Predator, InkCloud, Drifter, SonarPulse, FlareBloom, SpriteSheet,
} from './types';
import { PredatorState } from './types';

const canvas = document.getElementById('game') as HTMLCanvasElement;
const ctx = canvas.getContext('2d')!;
canvas.width = STAGE_W;
canvas.height = STAGE_H;

function resize() {
  const w = window.innerWidth, h = window.innerHeight;
  const scale = Math.min(w / STAGE_W, h / STAGE_H);
  canvas.style.width = (STAGE_W * scale) + 'px';
  canvas.style.height = (STAGE_H * scale) + 'px';
}
window.addEventListener('resize', resize);
resize();

const keys: Record<string, boolean> = {};
const justPressed: Record<string, boolean> = {};
window.addEventListener('keydown', e => {
  if (!keys[e.code]) justPressed[e.code] = true;
  keys[e.code] = true;
  e.preventDefault();
});
window.addEventListener('keyup', e => { keys[e.code] = false; });

function loadSheet(folder: string, count: number, w: number, h: number): SpriteSheet {
  const frames: HTMLImageElement[] = [];
  for (let i = 0; i < count; i++) {
    const img = new Image();
    img.src = `assets/${folder}/${i}.png`;
    frames.push(img);
  }
  return { frames, frameW: w, frameH: h };
}

const sheets = {
  glimmerfin: loadSheet('glimmerfin', 8, 32, 32),
  lanternjaw: loadSheet('lanternjaw', 16, 32, 32),
  gloamfin: loadSheet('gloamfin', 8, 32, 32),
  flarefish: loadSheet('flarefish', 8, 32, 32),
  sonarPulse: loadSheet('sonar-pulse', 8, 128, 128),
  flareBloom: loadSheet('flare-bloom', 8, 128, 128),
  trench: loadSheet('trench-walls', 19, 32, 32),
};

const TILE_FLOOR = 16;
const TILE_FOG = 17;
const TILE_GATE = 18;

function tileOk(c: number, r: number): boolean {
  return c >= 0 && c < COLS && r >= 0 && r < ROWS;
}

function isDirKey(code: string): Dir {
  if (code === 'ArrowUp' || code === 'KeyW') return DIR.up;
  if (code === 'ArrowDown' || code === 'KeyS') return DIR.down;
  if (code === 'ArrowLeft' || code === 'KeyA') return DIR.left;
  if (code === 'ArrowRight' || code === 'KeyD') return DIR.right;
  return DIR.none;
}

class Game {
  state: GameState = GameState.Title;
  menuSel = 0;

  maze: boolean[][] = [];
  gates: boolean[][] = [];
  plankton: boolean[][] = [];
  revealed: boolean[][] = [];

  player!: Entity;
  brightness = 0;
  sonarCooldown = 0;
  inkCooldown = 0;
  score = 0;
  lives = STARTING_LIVES;
  depth = 1;
  planktonLeft = 0;

  predators: Predator[] = [];
  inkClouds: InkCloud[] = [];
  drifters: Drifter[] = [];
  sonarPulses: SonarPulse[] = [];
  flareBlooms: FlareBloom[] = [];
  releaseTimer = 0;
  drifterTimer = 0;

  diveTimer = 0;
  animTime = 0;
  pausedSel = 0;
  overSel = 0;
  speedMult = 1;
  sonarRange = SONAR_RANGE;

  private buildMaze() {
    const m: boolean[][] = Array.from({ length: ROWS }, () => Array(COLS).fill(false));
    const g: boolean[][] = Array.from({ length: ROWS }, () => Array(COLS).fill(false));

    const open = (c: number, r: number) => { if (tileOk(c, r)) m[r][c] = true; };
    const gate = (c: number, r: number) => { if (tileOk(c, r)) { m[r][c] = true; g[r][c] = true; } };

    // Den: cols 15-20, rows 7-9
    for (let c = 15; c <= 20; c++) for (let r = 7; r <= 9; r++) open(c, r);
    // Den gates on row 6
    gate(16, 6); gate(19, 6); gate(17, 6); gate(18, 6);

    // Wrap tunnel: row 12 full width + edge verticals
    for (let c = 0; c < COLS; c++) open(c, 12);
    open(0, 11); open(35, 11);

    // Left half corridors
    const left: [number, number][] = [
      // Row 2 horizontal
      [2, 2], [3, 2], [4, 2], [5, 2], [6, 2],
      [8, 2], [9, 2], [10, 2], [11, 2], [12, 2],
      // Vertical cols 5, 10, 14
      [5, 3], [5, 4], [5, 5], [5, 6], [5, 7], [5, 8], [5, 9],
      [10, 3], [10, 4], [10, 5], [10, 6], [10, 7], [10, 8], [10, 9],
      [14, 3], [14, 4], [14, 5], [14, 6], [14, 7], [14, 8], [14, 9],
      // Row 4 cross-connections
      [6, 4], [7, 4], [8, 4],
      [11, 4], [12, 4], [13, 4],
      // Row 6 cross-connections
      [6, 6], [7, 6], [8, 6], [9, 6],
      [11, 6], [12, 6], [13, 6],
      // Row 10 spine
      [1, 10], [2, 10], [3, 10], [4, 10], [5, 10],
      [6, 10], [7, 10], [8, 10], [9, 10], [10, 10],
      [11, 10], [12, 10], [13, 10], [14, 10],
      // Row 14 cross-connections
      [6, 14], [7, 14], [8, 14],
      [11, 14], [12, 14], [13, 14],
      // Row 16 horizontal
      [2, 16], [3, 16], [4, 16], [5, 16],
      [6, 16], [7, 16], [8, 16], [9, 16], [10, 16],
      [11, 16], [12, 16], [13, 16], [14, 16],
      // Vertical cols 4, 9 from row 10 down
      [4, 11], [4, 12], [4, 13], [4, 14], [4, 15],
      [9, 11], [9, 12], [9, 13], [9, 14], [9, 15],
      // Vertical col 14 down
      [14, 11], [14, 12], [14, 13], [14, 15],
      // Row 1 connectors
      [5, 1], [9, 1],
      // Dead-end fixes
      [9, 5], [14, 7], [4, 7], [8, 5], [7, 5],
    ];
    for (const [c, r] of left) open(c, r);

    // Mirror left half → right half
    for (let c = 0; c < 18; c++) {
      for (let r = 0; r < ROWS; r++) {
        if (m[r][c]) m[r][35 - c] = true;
        if (g[r][c]) g[r][35 - c] = true;
      }
    }

    this.maze = m;
    this.gates = g;
  }

  startTrench(resetFog: boolean) {
    this.buildMaze();
    this.plankton = Array.from({ length: ROWS }, (_, r) =>
      Array.from({ length: COLS }, (_, c) => this.maze[r][c] && !this.gates[r][c])
    );
    if (resetFog) {
      this.revealed = Array.from({ length: ROWS }, () => Array(COLS).fill(false));
    }
    this.planktonLeft = this.countPlankton();
    this.player = {
      col: 17, row: 15, x: 0, y: 0,
      dir: DIR.none as Dir, speed: FORAGER_SPEED,
      desiredDir: DIR.none as Dir, moving: false,
    };
    this.player.x = MAZE_X + this.player.col * TILE + TILE / 2;
    this.player.y = MAZE_Y + this.player.row * TILE + TILE / 2;
    this.brightness = 0;
    this.sonarCooldown = 0;
    this.inkCooldown = 0;
    this.inkClouds = [];
    this.drifters = [];
    this.sonarPulses = [];
    this.flareBlooms = [];
    this.releaseTimer = 0;
    this.drifterTimer = DRIFTER_INTERVAL;
    this.speedMult = Math.min(1.4, 1 + 0.08 * (this.depth - 1));
    this.sonarRange = Math.max(5, SONAR_RANGE - (this.depth - 1));
    this.predators = [
      this.makePredator(17, 8, LURE_SPEED, LURE_SPEED, 0),
      this.makePredator(18, 8, LISTENER_PATROL_SPEED, LISTENER_CHASE_SPEED, 5),
      this.makePredator(16, 8, FLAREFISH_SPEED, FLAREFISH_SPEED, 10),
    ];
    this.state = GameState.DiveCountdown;
    this.diveTimer = DIVE_COUNTDOWN;
  }

  private countPlankton(): number {
    let n = 0;
    for (let r = 0; r < ROWS; r++)
      for (let c = 0; c < COLS; c++)
        if (this.plankton[r][c]) n++;
    return n;
  }

  private makePredator(col: number, row: number, patrol: number, chase: number, releaseT: number): Predator {
    return {
      col, row,
      x: MAZE_X + col * TILE + TILE / 2,
      y: MAZE_Y + row * TILE + TILE / 2,
      dir: DIR.none as Dir, speed: patrol * this.speedMult,
      desiredDir: DIR.none as Dir, moving: false,
      state: PredatorState.InDen,
      fixCol: 0, fixRow: 0, lingerTimer: 0,
      releaseTimer: releaseT, released: false,
      huntSpeed: chase * this.speedMult,
      patrolSpeed: patrol * this.speedMult,
      currentSpeed: patrol * this.speedMult,
      animFrame: 0, animTimer: 0, tellTimer: 0,
      flareTimer: FLARE_INTERVAL, flarePhase: 0,
      marked: false, markTimer: 0,
    };
  }

  private passable(c: number, r: number, forager: boolean): boolean {
    if (!tileOk(c, r)) {
      if (r === 12) return true; // wrap tunnel
      return false;
    }
    if (!this.maze[r][c]) return false;
    if (forager && this.gates[r][c]) return false;
    return true;
  }

  private isWall(c: number, r: number): boolean {
    if (!tileOk(c, r)) return false;
    return !this.maze[r][c];
  }

  private wallFrame(c: number, r: number): number {
    let bits = 0;
    if (this.isWall(c, r - 1)) bits |= 1;
    if (this.isWall(c + 1, r)) bits |= 2;
    if (this.isWall(c, r + 1)) bits |= 4;
    if (this.isWall(c - 1, r)) bits |= 8;
    return bits;
  }

  private moveEntity(e: Entity, dt: number, isForager: boolean) {
    if (e.dir === (DIR.none as Dir)) return;
    const spd = e.speed * dt;
    let nx = e.x + DX[e.dir] * spd;
    let ny = e.y + DY[e.dir] * spd;

    // Wrap
    const minX = MAZE_X - TILE / 2;
    const maxX = MAZE_X + (COLS - 1) * TILE + TILE / 2;
    if (nx < minX) { nx += COLS * TILE; }
    else if (nx > maxX) { nx -= COLS * TILE; }

    const oldCC = Math.round((e.x - MAZE_X - TILE / 2) / TILE);
    const oldRC = Math.round((e.y - MAZE_Y - TILE / 2) / TILE);
    const newCC = Math.round((nx - MAZE_X - TILE / 2) / TILE);
    const newRC = Math.round((ny - MAZE_Y - TILE / 2) / TILE);

    if (newCC !== oldCC || newRC !== oldRC) {
      let dc = newCC - oldCC;
      let dr = newRC - oldRC;
      if (dc > 1) dc = -1;
      if (dc < -1) dc = 1;
      const nc = oldCC + dc;
      const nr = oldRC + dr;
      if (!this.passable(nc, nr, isForager)) {
        nx = MAZE_X + oldCC * TILE + TILE / 2;
        ny = MAZE_Y + oldRC * TILE + TILE / 2;
        if (!isForager) {
          e.dir = (DIR.none as Dir);
          e.moving = false;
        } else {
          e.moving = false;
        }
      }
    }

    e.x = nx;
    e.y = ny;
    e.col = Math.round((e.x - MAZE_X - TILE / 2) / TILE);
    e.row = Math.round((e.y - MAZE_Y - TILE / 2) / TILE);
    if (e.col < 0) e.col = 0;
    if (e.col >= COLS) e.col = COLS - 1;
    if (e.row < 0) e.row = 0;
    if (e.row >= ROWS) e.row = ROWS - 1;
  }

  private atCenter(e: Entity): boolean {
    const cx = MAZE_X + e.col * TILE + TILE / 2;
    const cy = MAZE_Y + e.row * TILE + TILE / 2;
    return Math.abs(e.x - cx) < 2 && Math.abs(e.y - cy) < 2;
  }

  private snapToCenter(e: Entity) {
    e.x = MAZE_X + e.col * TILE + TILE / 2;
    e.y = MAZE_Y + e.row * TILE + TILE / 2;
  }

  private isJunction(c: number, r: number, forager: boolean): boolean {
    let open = 0;
    if (this.passable(c, r - 1, forager)) open++;
    if (this.passable(c, r + 1, forager)) open++;
    if (this.passable(c - 1, r, forager)) open++;
    if (this.passable(c + 1, r, forager)) open++;
    return open > 2;
  }

  private gridDist(c1: number, r1: number, c2: number, r2: number): number {
    return Math.abs(c1 - c2) + Math.abs(r1 - r2);
  }

  private floodReveal(cc: number, rc: number, range: number): Set<string> {
    const visited = new Set<string>();
    const queue: [number, number, number][] = [[cc, rc, 0]];
    visited.add(`${cc},${rc}`);
    while (queue.length) {
      const [c, r, d] = queue.shift()!;
      if (d >= range) continue;
      for (let dir = 0; dir < 4; dir++) {
        let nc = c + DX[dir], nr = r + DY[dir];
        if (nc < 0) nc = COLS - 1;
        if (nc >= COLS) nc = 0;
        if (!tileOk(nc, nr)) continue;
        const key = `${nc},${nr}`;
        if (visited.has(key)) continue;
        if (!this.maze[nr][nc]) continue;
        visited.add(key);
        queue.push([nc, nr, d + 1]);
      }
    }
    // Include walls adjacent to any revealed open tile
    const all = new Set(visited);
    for (const key of visited) {
      const [c, r] = key.split(',').map(Number);
      for (let dir = 0; dir < 4; dir++) {
        const nc = c + DX[dir], nr = r + DY[dir];
        if (tileOk(nc, nr) && !this.maze[nr][nc]) {
          all.add(`${nc},${nr}`);
        }
      }
    }
    return all;
  }

  private losBlocked(c1: number, r1: number, c2: number, r2: number): boolean {
    const steps = Math.max(Math.abs(c2 - c1), Math.abs(r2 - r1));
    if (steps === 0) return false;
    for (let i = 1; i < steps; i++) {
      const t = i / steps;
      const checkC = Math.round(c1 + (c2 - c1) * t);
      const checkR = Math.round(r1 + (r2 - r1) * t);
      if (checkC === c2 && checkR === r2) break;
      if (tileOk(checkC, checkR) && !this.maze[checkR][checkC]) return true;
    }
    return false;
  }

  private isTileLit(col: number, row: number): boolean {
    const V = VISION_BASE + VISION_BONUS * this.brightness;
    const pc = this.player.col, pr = this.player.row;
    const dx = (col - pc) * TILE, dy = (row - pr) * TILE;
    const dist = Math.sqrt(dx * dx + dy * dy);
    if (dist <= V && !this.losBlocked(pc, pr, col, row)) return true;
    for (const fb of this.flareBlooms) {
      const fc = Math.round((fb.x - MAZE_X - TILE / 2) / TILE);
      const fr = Math.round((fb.y - MAZE_Y - TILE / 2) / TILE);
      const fdx = (col - fc) * TILE, fdy = (row - fr) * TILE;
      if (Math.sqrt(fdx * fdx + fdy * fdy) < FLARE_RADIUS) return true;
    }
    for (const sp of this.sonarPulses) {
      const sc = Math.round((sp.x - MAZE_X - TILE / 2) / TILE);
      const sr = Math.round((sp.y - MAZE_Y - TILE / 2) / TILE);
      const sdx = (col - sc) * TILE, sdy = (row - sr) * TILE;
      const progress = 1 - sp.timer / 0.8;
      if (Math.sqrt(sdx * sdx + sdy * sdy) < this.sonarRange * TILE * progress) return true;
    }
    return false;
  }

  private isPredatorLit(p: Predator): boolean {
    const V = VISION_BASE + VISION_BONUS * this.brightness;
    const dx = p.x - this.player.x, dy = p.y - this.player.y;
    const dist = Math.sqrt(dx * dx + dy * dy);
    if (dist <= V && !this.losBlocked(this.player.col, this.player.row, p.col, p.row)) return true;
    // Lure tell
    if (p === this.predators[0] && dist < LURE_TELL_RANGE &&
      !this.losBlocked(this.player.col, this.player.row, p.col, p.row)) return true;
    for (const fb of this.flareBlooms) {
      const fdx = p.x - fb.x, fdy = p.y - fb.y;
      if (Math.sqrt(fdx * fdx + fdy * fdy) < FLARE_RADIUS) return true;
    }
    return false;
  }

  private isDrifterLit(d: Drifter): boolean {
    const V = VISION_BASE + VISION_BONUS * this.brightness;
    const dx = d.x - this.player.x, dy = d.y - this.player.y;
    return Math.sqrt(dx * dx + dy * dy) <= V &&
      !this.losBlocked(this.player.col, this.player.row, d.col, d.row);
  }

  private isBlindedByInk(predX: number, predY: number): boolean {
    for (const ink of this.inkClouds) {
      const dx = predX - ink.x, dy = predY - ink.y;
      if (Math.sqrt(dx * dx + dy * dy) < INK_RADIUS) return true;
      const steps = Math.max(1, Math.floor(Math.sqrt(
        (this.player.x - predX) ** 2 + (this.player.y - predY) ** 2) / 16));
      for (let s = 0; s <= steps; s++) {
        const t = s / steps;
        const cx = predX + (this.player.x - predX) * t;
        const cy = predY + (this.player.y - predY) * t;
        if (Math.sqrt((cx - ink.x) ** 2 + (cy - ink.y) ** 2) < INK_RADIUS) return true;
      }
    }
    return false;
  }

  private updatePlayer(dt: number) {
    let desired: Dir = DIR.none as Dir;
    for (const code of ['ArrowUp', 'KeyW', 'ArrowDown', 'KeyS', 'ArrowLeft', 'KeyA', 'ArrowRight', 'KeyD']) {
      if (keys[code]) { desired = isDirKey(code); break; }
    }

    // Reversal at any time
    if (desired !== (DIR.none as Dir) && this.player.dir !== (DIR.none as Dir) &&
      desired === OPPOSITE[this.player.dir]) {
      this.player.dir = desired;
      this.player.desiredDir = desired;
      this.player.moving = true;
      return;
    }
    this.player.desiredDir = desired;

    if (this.atCenter(this.player)) {
      this.snapToCenter(this.player);
      if (this.player.desiredDir !== (DIR.none as Dir) &&
        this.passable(this.player.col + DX[this.player.desiredDir],
          this.player.row + DY[this.player.desiredDir], true)) {
        this.player.dir = this.player.desiredDir;
        this.player.moving = true;
      } else if (this.player.dir !== (DIR.none as Dir) &&
        this.passable(this.player.col + DX[this.player.dir],
          this.player.row + DY[this.player.dir], true)) {
        this.player.moving = true;
      } else {
        this.player.moving = false;
      }
    }

    if (this.player.moving && this.player.dir !== (DIR.none as Dir)) {
      this.moveEntity(this.player, dt, true);
    }

    // Eat plankton
    const pc = this.player.col, pr = this.player.row;
    if (tileOk(pc, pr) && this.plankton[pr][pc]) {
      this.plankton[pr][pc] = false;
      this.planktonLeft--;
      this.score += PLANKTON_SCORE;
      this.brightness = Math.min(1, this.brightness + BRIGHTNESS_GAIN);
      if (this.planktonLeft <= 0) {
        this.score += TRENCH_CLEAR_SCORE;
        this.state = GameState.TrenchCleared;
        this.diveTimer = 2;
        return;
      }
    }

    // Eat drifter
    for (let i = this.drifters.length - 1; i >= 0; i--) {
      const d = this.drifters[i];
      if (d.col === pc && d.row === pr) {
        this.score += DRIFTER_SCORE;
        this.drifters.splice(i, 1);
      }
    }
  }

  private updatePredators(dt: number) {
    this.releaseTimer += dt;

    for (let i = 0; i < 3; i++) {
      const p = this.predators[i];

      if (p.state === PredatorState.InDen) {
        if (!p.released && this.releaseTimer >= p.releaseTimer) {
          p.released = true;
          p.state = PredatorState.Patrol;
          p.dir = DIR.up as Dir;
          p.moving = true;
          p.currentSpeed = p.patrolSpeed;
        }
        continue;
      }

      // Mark timer
      if (p.marked) {
        p.markTimer -= dt;
        if (p.markTimer <= 0) p.marked = false;
      }

      // Linger
      if (p.state === PredatorState.Hunt) {
        p.lingerTimer -= dt;
        if (p.lingerTimer <= 0) {
          p.state = PredatorState.Patrol;
          p.currentSpeed = p.patrolSpeed;
        }
      }

      // Listener acceleration
      if (i === 1) {
        if (p.state === PredatorState.Hunt) {
          p.currentSpeed = Math.min(p.huntSpeed, p.currentSpeed + LISTENER_ACCEL * dt);
        } else {
          p.currentSpeed = p.patrolSpeed;
        }
      }
      p.speed = p.currentSpeed;

      // Junction logic
      if (this.atCenter(p)) {
        this.snapToCenter(p);
        const atJunction = this.isJunction(p.col, p.row, false);

        if (p.state === PredatorState.Hunt) {
          let bestDir = -1, bestDist = Infinity;
          for (let d = 0; d < 4; d++) {
            if (d === OPPOSITE[p.dir] && p.dir !== (DIR.none as Dir)) continue;
            const nc = p.col + DX[d], nr = p.row + DY[d];
            if (!this.passable(nc, nr, false)) continue;
            const dist = this.gridDist(nc, nr, p.fixCol, p.fixRow);
            if (dist < bestDist) { bestDist = dist; bestDir = d; }
          }
          if (i === 1 && p.currentSpeed > LISTENER_TURN_THRESHOLD && atJunction) {
            if (bestDir !== (p.dir as number) && bestDir !== -1) {
              if (this.passable(p.col + DX[p.dir], p.row + DY[p.dir], false)) {
                bestDir = p.dir as number;
              }
            }
          }
          if (bestDir >= 0) {
            p.dir = bestDir as Dir;
            p.moving = true;
          } else {
            p.moving = false;
            p.dir = (DIR.none as Dir);
          }
        } else {
          if (atJunction || p.dir === (DIR.none as Dir) ||
            !this.passable(p.col + DX[p.dir], p.row + DY[p.dir], false)) {
            const opts: Dir[] = [];
            for (let d = 0; d < 4; d++) {
              if (d === OPPOSITE[p.dir] && p.dir !== (DIR.none as Dir)) continue;
              if (this.passable(p.col + DX[d], p.row + DY[d], false)) opts.push(d as Dir);
            }
            if (opts.length) {
              p.dir = opts[Math.floor(Math.random() * opts.length)];
              p.moving = true;
            } else {
              p.moving = false;
            }
          }
        }
      }

      if (p.moving && p.dir !== (DIR.none as Dir)) {
        this.moveEntity(p, dt, false);
      }
    }
  }

  private updateSensing(dt: number) {
    const V = VISION_BASE + VISION_BONUS * this.brightness;
    const pc = this.player.col, pr = this.player.row;

    // Passive light
    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        if (!this.maze[r][c]) continue;
        const dx = (c - pc) * TILE, dy = (r - pr) * TILE;
        if (Math.sqrt(dx * dx + dy * dy) > V) continue;
        if (!this.losBlocked(pc, pr, c, r)) {
          this.revealed[r][c] = true;
        }
      }
    }

    // Brightness decay
    this.brightness *= Math.pow(0.5, dt / BRIGHTNESS_HALF_LIFE);
    if (this.brightness < 0.01) this.brightness = 0;
  }

  private updateInk(dt: number) {
    for (let i = this.inkClouds.length - 1; i >= 0; i--) {
      this.inkClouds[i].timer -= dt;
      if (this.inkClouds[i].timer <= 0) this.inkClouds.splice(i, 1);
    }
  }

  private updateDrifter(dt: number) {
    this.drifterTimer -= dt;
    if (this.drifterTimer <= 0 && this.drifters.length === 0 && this.planktonLeft > 0) {
      this.drifterTimer = DRIFTER_INTERVAL;
      this.drifters.push({
        col: 17, row: 6,
        x: MAZE_X + 17 * TILE + TILE / 2,
        y: MAZE_Y + 6 * TILE + TILE / 2,
        dir: DIR.none as Dir, speed: DRIFTER_SPEED,
        desiredDir: DIR.none as Dir, moving: false,
        timer: DRIFTER_LIFETIME, animFrame: 0, animTimer: 0,
        marked: false, markTimer: 0,
      });
    }

    for (const d of this.drifters) {
      d.timer -= dt;
      if (d.timer <= 0) { d.col = -1; continue; }
      if (d.marked) { d.markTimer -= dt; if (d.markTimer <= 0) d.marked = false; }

      if (this.atCenter(d)) {
        this.snapToCenter(d);
        if (this.isJunction(d.col, d.row, false) || d.dir === (DIR.none as Dir) ||
          !this.passable(d.col + DX[d.dir], d.row + DY[d.dir], false)) {
          const opts: Dir[] = [];
          for (let dir = 0; dir < 4; dir++) {
            if (dir === OPPOSITE[d.dir] && d.dir !== (DIR.none as Dir)) continue;
            if (this.passable(d.col + DX[dir], d.row + DY[dir], false)) opts.push(dir as Dir);
          }
          if (opts.length) {
            d.dir = opts[Math.floor(Math.random() * opts.length)];
            d.moving = true;
          } else {
            d.moving = false;
          }
        }
      }
      if (d.moving) this.moveEntity(d, dt, false);
    }
    this.drifters = this.drifters.filter(d => d.col >= 0);
  }

  private updateEffects(dt: number) {
    for (let i = this.sonarPulses.length - 1; i >= 0; i--) {
      const sp = this.sonarPulses[i];
      sp.timer -= dt;
      sp.frame = Math.min(7, Math.floor((1 - sp.timer / 0.8) * 8));
      if (sp.timer <= 0) this.sonarPulses.splice(i, 1);
    }
    for (let i = this.flareBlooms.length - 1; i >= 0; i--) {
      const fb = this.flareBlooms[i];
      fb.timer -= dt;
      const totalDur = FLARE_CHARGE + FLARE_BLOOM + 0.5;
      const elapsed = totalDur - fb.timer;
      if (elapsed < FLARE_CHARGE) {
        fb.frame = Math.min(2, Math.floor((elapsed / FLARE_CHARGE) * 3));
      } else if (elapsed < FLARE_CHARGE + FLARE_BLOOM) {
        fb.frame = 3 + Math.min(2, Math.floor(((elapsed - FLARE_CHARGE) / FLARE_BLOOM) * 3));
      } else {
        fb.frame = 6 + Math.min(1, Math.floor(((elapsed - FLARE_CHARGE - FLARE_BLOOM) / 0.5) * 2));
      }
      if (fb.timer <= 0) this.flareBlooms.splice(i, 1);
    }
  }

  private checkContacts() {
    for (const p of this.predators) {
      if (p.state === PredatorState.InDen) continue;
      const dx = Math.abs(p.x - this.player.x);
      const dy = Math.abs(p.y - this.player.y);
      if (dx < TILE * 0.6 && dy < TILE * 0.6) {
        this.loseLife();
        return;
      }
    }
  }

  private loseLife() {
    this.lives--;
    if (this.lives <= 0) {
      this.state = GameState.GameOver;
      this.overSel = 0;
    } else {
      this.player.x = MAZE_X + 17 * TILE + TILE / 2;
      this.player.y = MAZE_Y + 15 * TILE + TILE / 2;
      this.player.col = 17; this.player.row = 15;
      this.player.dir = (DIR.none as Dir);
      this.player.desiredDir = (DIR.none as Dir);
      this.player.moving = false;
      this.brightness = 0;
      this.inkClouds = [];
      this.drifters = [];
      this.releaseTimer = 0;
      for (const p of this.predators) {
        p.state = PredatorState.InDen;
        p.released = false;
        p.col = 17; p.row = 8;
        p.x = MAZE_X + 17 * TILE + TILE / 2;
        p.y = MAZE_Y + 8 * TILE + TILE / 2;
        p.dir = (DIR.none as Dir);
        p.moving = false;
        p.currentSpeed = p.patrolSpeed;
        p.marked = false;
      }
      this.state = GameState.DiveCountdown;
      this.diveTimer = DIVE_COUNTDOWN;
    }
  }

  private updateLure(dt: number) {
    const lure = this.predators[0];
    if (lure.state === PredatorState.InDen) return;
    if (this.isBlindedByInk(lure.x, lure.y)) return;
    const R = 128 + 192 * this.brightness;
    const dx = lure.x - this.player.x, dy = lure.y - this.player.y;
    const dist = Math.sqrt(dx * dx + dy * dy);
    if (dist < R && !this.losBlocked(lure.col, lure.row, this.player.col, this.player.row)) {
      lure.fixCol = this.player.col;
      lure.fixRow = this.player.row;
      lure.state = PredatorState.Hunt;
      lure.lingerTimer = LURE_LINGER;
    }
  }

  private updateListener(dt: number) {
    const listener = this.predators[1];
    if (listener.state === PredatorState.InDen) return;

    // Close-range hearing
    const dx = listener.x - this.player.x, dy = listener.y - this.player.y;
    const dist = Math.sqrt(dx * dx + dy * dy);
    if (dist < LISTENER_HEAR_RANGE) {
      listener.fixCol = this.player.col;
      listener.fixRow = this.player.row;
      listener.state = PredatorState.Hunt;
      listener.lingerTimer = 5;
    }

    // Listener tell: periodic sonar pulse
    listener.tellTimer += dt;
    if (listener.tellTimer >= LISTENER_PULSE_INTERVAL) {
      listener.tellTimer = 0;
      this.sonarPulses.push({
        x: listener.x, y: listener.y,
        timer: 0.8, frame: 0, isListener: true,
      });
      // Reveal area around listener
      const flooded = this.floodReveal(listener.col, listener.row, 5);
      for (const key of flooded) {
        const [c, r] = key.split(',').map(Number);
        if (tileOk(c, r)) this.revealed[r][c] = true;
      }
    }
  }

  private updateFlarefish(dt: number) {
    const ff = this.predators[2];
    if (ff.state === PredatorState.InDen) return;

    ff.flareTimer -= dt;
    if (ff.flareTimer <= 0) {
      ff.flareTimer = FLARE_INTERVAL;
      const bloomDist = Math.sqrt(
        (ff.x - this.player.x) ** 2 + (ff.y - this.player.y) ** 2
      );
      this.flareBlooms.push({
        x: ff.x, y: ff.y,
        timer: FLARE_CHARGE + FLARE_BLOOM + 0.5, frame: 0,
      });
      // Reveal area
      for (let r = 0; r < ROWS; r++) {
        for (let c = 0; c < COLS; c++) {
          const dx = (c - ff.col) * TILE, dy = (r - ff.row) * TILE;
          if (Math.sqrt(dx * dx + dy * dy) < FLARE_RADIUS) {
            if (tileOk(c, r)) this.revealed[r][c] = true;
          }
        }
      }
      // Check acquisition
      if (bloomDist < FLARE_RADIUS &&
        !this.losBlocked(ff.col, ff.row, this.player.col, this.player.row) &&
        !this.isBlindedByInk(ff.x, ff.y)) {
        ff.fixCol = this.player.col;
        ff.fixRow = this.player.row;
        ff.state = PredatorState.Hunt;
        ff.lingerTimer = FLARE_HUNT_DURATION;
      }
    }
  }

  private updateAnimations(dt: number) {
    this.animTime += dt;
    // Predator animation
    for (const p of this.predators) {
      if (p.state === PredatorState.InDen) continue;
      const f = p.dir as number;
      if (f >= 0) {
        p.animTimer += dt;
        if (p.animTimer > 1 / SWIM_FPS) {
          p.animTimer -= 1 / SWIM_FPS;
          p.animFrame = (p.animFrame + 1) % 2 + f * 2;
          if (p.animFrame >= (f * 2 + 2)) p.animFrame = f * 2;
        }
      }
    }
  }

  private update(dt: number) {
    if (this.state === GameState.DiveCountdown) {
      this.diveTimer -= dt;
      if (this.diveTimer <= 0) this.state = GameState.InTrench;
      return;
    }
    if (this.state !== GameState.InTrench) return;

    // Cooldowns
    if (this.sonarCooldown > 0) this.sonarCooldown -= dt;
    if (this.inkCooldown > 0) this.inkCooldown -= dt;

    // Sonar pulse
    if (justPressed['Space'] && this.sonarCooldown <= 0) {
      this.sonarCooldown = SONAR_COOLDOWN;
      const flooded = this.floodReveal(this.player.col, this.player.row, this.sonarRange);
      for (const key of flooded) {
        const [c, r] = key.split(',').map(Number);
        if (tileOk(c, r)) this.revealed[r][c] = true;
      }
      for (const pred of this.predators) {
        if (pred.state === PredatorState.InDen) continue;
        if (flooded.has(`${pred.col},${pred.row}`)) {
          pred.marked = true;
          pred.markTimer = SONAR_MARK_DURATION;
        }
      }
      for (const dr of this.drifters) {
        if (flooded.has(`${dr.col},${dr.row}`)) {
          dr.marked = true;
          dr.markTimer = SONAR_MARK_DURATION;
        }
      }
      this.sonarPulses.push({
        x: this.player.x, y: this.player.y,
        timer: 0.8, frame: 0, isListener: false,
      });
      // Alert Listener
      const listener = this.predators[1];
      if (listener.state !== PredatorState.InDen) {
        listener.fixCol = this.player.col;
        listener.fixRow = this.player.row;
        listener.state = PredatorState.Hunt;
        listener.lingerTimer = 5;
        listener.currentSpeed = LISTENER_PATROL_SPEED * this.speedMult;
      }
    }

    // Ink
    if ((justPressed['ShiftLeft'] || justPressed['ShiftRight']) && this.inkCooldown <= 0) {
      this.inkCooldown = INK_COOLDOWN;
      this.inkClouds.push({ x: this.player.x, y: this.player.y, timer: INK_DURATION });
    }

    this.updatePlayer(dt);
    this.updateSensing(dt);
    this.updatePredators(dt);
    this.updateInk(dt);
    this.updateDrifter(dt);
    this.updateEffects(dt);
    this.updateAnimations(dt);
    this.updateLure(dt);
    this.updateListener(dt);
    this.updateFlarefish(dt);
    this.checkContacts();
  }

  // --- RENDERING ---

  private drawTile(col: number, row: number) {
    const x = MAZE_X + col * TILE;
    const y = MAZE_Y + row * TILE;
    if (!tileOk(col, row)) return;
    if (!this.revealed[row][col]) {
      const fog = sheets.trench.frames[TILE_FOG];
      if (fog?.complete) ctx.drawImage(fog, x, y, TILE, TILE);
      else { ctx.fillStyle = COLOR.bg; ctx.fillRect(x, y, TILE, TILE); }
      return;
    }
    const lit = this.isTileLit(col, row);
    ctx.globalAlpha = lit ? 1 : 0.4;
    if (this.maze[row][col]) {
      const frame = this.gates[row][col] ? TILE_GATE : TILE_FLOOR;
      const img = sheets.trench.frames[frame];
      if (img?.complete) ctx.drawImage(img, x, y, TILE, TILE);
      else { ctx.fillStyle = COLOR.floor; ctx.fillRect(x, y, TILE, TILE); }
    } else {
      const frame = this.wallFrame(col, row);
      const img = sheets.trench.frames[frame];
      if (img?.complete) ctx.drawImage(img, x, y, TILE, TILE);
      else { ctx.fillStyle = COLOR.wall; ctx.fillRect(x, y, TILE, TILE); }
    }
    ctx.globalAlpha = 1;
  }

  private drawGlow(x: number, y: number, radius: number, color: string, alpha: number) {
    const grad = ctx.createRadialGradient(x, y, 0, x, y, radius);
    grad.addColorStop(0, color + Math.floor(Math.min(1, alpha) * 255).toString(16).padStart(2, '0'));
    grad.addColorStop(1, color + '00');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, Math.PI * 2);
    ctx.fill();
  }

  private drawMaze() {
    ctx.fillStyle = COLOR.bg;
    ctx.fillRect(MAZE_X, MAZE_Y, COLS * TILE, ROWS * TILE);
    for (let r = 0; r < ROWS; r++)
      for (let c = 0; c < COLS; c++)
        this.drawTile(c, r);
  }

  private drawForager() {
    const f = this.player.dir as number;
    const pair = f >= 0 ? [f * 2, f * 2 + 1] : [0, 1];
    const idx = this.player.moving ?
      pair[Math.floor(this.animTime * CHOMP_FPS) % 2] : pair[0];
    const img = sheets.glimmerfin.frames[idx];
    const litR = VISION_BASE + VISION_BONUS * this.brightness;
    this.drawGlow(this.player.x, this.player.y, litR, '#46f0e0', 0.15 + this.brightness * 0.1);
    if (img?.complete) {
      ctx.drawImage(img, this.player.x - TILE / 2, this.player.y - TILE / 2, TILE, TILE);
    } else {
      ctx.fillStyle = COLOR.player;
      ctx.beginPath();
      ctx.arc(this.player.x, this.player.y, 10, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  private drawPredator(idx: number) {
    const p = this.predators[idx];
    if (p.state === PredatorState.InDen && !p.marked) return;
    if (!p.marked && !this.isPredatorLit(p)) return;

    const colors = [COLOR.lure, COLOR.listener, COLOR.flarefish];
    const sheetKeys: (keyof typeof sheets)[] = ['lanternjaw', 'gloamfin', 'flarefish'];
    const sheet = sheets[sheetKeys[idx]];
    let frameIdx = p.animFrame;
    if (idx === 0 && !p.moving) {
      frameIdx = 8 + Math.floor(this.animTime * 3) % 6;
    }
    if (frameIdx >= sheet.frames.length) frameIdx = 0;
    const img = sheet.frames[frameIdx];

    ctx.save();
    if (p.marked) ctx.globalAlpha = Math.max(0.3, p.markTimer / SONAR_MARK_DURATION);
    if (img?.complete) {
      ctx.drawImage(img, p.x - TILE / 2, p.y - TILE / 2, TILE, TILE);
    } else {
      ctx.fillStyle = colors[idx];
      ctx.beginPath();
      ctx.arc(p.x, p.y, 10, 0, Math.PI * 2);
      ctx.fill();
    }
    this.drawGlow(p.x, p.y, TILE * 0.8, colors[idx], 0.15);
    ctx.restore();
  }

  private drawDrifter(d: Drifter) {
    if (!d.marked && !this.isDrifterLit(d)) return;
    ctx.save();
    if (d.marked) ctx.globalAlpha = Math.max(0.3, d.markTimer / SONAR_MARK_DURATION);
    const pulse = 8 + Math.sin(this.animTime * 3) * 2;
    ctx.fillStyle = '#88ffee';
    ctx.beginPath();
    ctx.arc(d.x, d.y, pulse, 0, Math.PI * 2);
    ctx.fill();
    this.drawGlow(d.x, d.y, 24, '#88ffee', 0.3);
    ctx.restore();
  }

  private drawInk() {
    for (const ink of this.inkClouds) {
      const alpha = Math.min(1, ink.timer / 0.5);
      const grad = ctx.createRadialGradient(ink.x, ink.y, 0, ink.x, ink.y, INK_RADIUS);
      grad.addColorStop(0, COLOR.ink + Math.floor(alpha * 204).toString(16).padStart(2, '0'));
      grad.addColorStop(0.7, COLOR.ink + Math.floor(alpha * 136).toString(16).padStart(2, '0'));
      grad.addColorStop(1, COLOR.ink + '00');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(ink.x, ink.y, INK_RADIUS, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  private drawSonarPulse(sp: SonarPulse) {
    const maxR = this.sonarRange * TILE;
    const progress = 1 - sp.timer / 0.8;
    const r = maxR * progress * 1.2;
    const color = sp.isListener ? COLOR.listener : COLOR.sonar;

    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const frame = Math.min(7, Math.max(0, sp.frame));
    const img = sheets.sonarPulse.frames[frame];
    if (img?.complete) {
      ctx.globalAlpha = 0.5 * (1 - progress);
      const sz = r * 2;
      ctx.drawImage(img, sp.x - sz / 2, sp.y - sz / 2, sz, sz);
    }
    ctx.strokeStyle = color + Math.floor(100 * (1 - progress)).toString(16).padStart(2, '0');
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(sp.x, sp.y, r, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  private drawFlareBloom(fb: FlareBloom) {
    const frame = Math.min(7, Math.max(0, fb.frame));
    const img = sheets.flareBloom.frames[frame];
    if (img?.complete) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = 0.6;
      const sz = FLARE_RADIUS * 2;
      ctx.drawImage(img, fb.x - sz / 2, fb.y - sz / 2, sz, sz);
      ctx.restore();
    }
  }

  private drawPlankton() {
    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        if (!this.plankton[r][c] || !this.revealed[r][c]) continue;
        const lit = this.isTileLit(c, r);
        const x = MAZE_X + c * TILE + TILE / 2;
        const y = MAZE_Y + r * TILE + TILE / 2;
        ctx.globalAlpha = lit ? 1 : 0.4;
        this.drawGlow(x, y, 8, COLOR.plankton, lit ? 0.5 : 0.2);
        ctx.fillStyle = COLOR.plankton;
        ctx.beginPath();
        ctx.arc(x, y, 3, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = 1;
      }
    }
  }

  private drawHUD() {
    ctx.fillStyle = COLOR.bg;
    ctx.fillRect(0, 0, STAGE_W, HUD_TOP_H);
    ctx.font = 'bold 48px monospace';
    ctx.fillStyle = COLOR.text;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(this.score.toString().padStart(6, '0'), 20, HUD_TOP_H / 2);
    ctx.font = '16px monospace';
    ctx.fillStyle = COLOR.textDim;
    ctx.textAlign = 'right';
    ctx.fillText('TRENCH', STAGE_W - 20, HUD_TOP_H / 2);

    ctx.fillStyle = COLOR.bg;
    ctx.fillRect(0, HUD_BOT_Y, STAGE_W, HUD_BOT_H);
    // Lives
    for (let i = 0; i < this.lives; i++) {
      const img = sheets.glimmerfin.frames[0];
      if (img?.complete) {
        ctx.drawImage(img, 20 + i * 28, HUD_BOT_Y + 16, 24, 24);
      } else {
        ctx.fillStyle = COLOR.player;
        ctx.beginPath();
        ctx.arc(32 + i * 28, HUD_BOT_Y + 28, 8, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    // Depth
    ctx.font = '20px monospace';
    ctx.fillStyle = COLOR.text;
    ctx.textAlign = 'right';
    ctx.fillText(`DEPTH ${this.depth}`, STAGE_W - 20, HUD_BOT_Y + 32);

    // Sonar gauge
    const sonarFill = this.sonarCooldown <= 0 ? 1 : 1 - this.sonarCooldown / SONAR_COOLDOWN;
    ctx.fillStyle = '#1a2a3a';
    ctx.fillRect(STAGE_W / 2 - 80, HUD_BOT_Y + 20, 60, 24);
    ctx.fillStyle = COLOR.sonar;
    ctx.fillRect(STAGE_W / 2 - 80, HUD_BOT_Y + 20, 60 * sonarFill, 24);
    ctx.strokeStyle = COLOR.textDim;
    ctx.lineWidth = 1;
    ctx.strokeRect(STAGE_W / 2 - 80, HUD_BOT_Y + 20, 60, 24);
    ctx.font = '11px monospace';
    ctx.fillStyle = COLOR.text;
    ctx.textAlign = 'center';
    ctx.fillText('SONAR', STAGE_W / 2 - 50, HUD_BOT_Y + 33);

    // Ink gauge
    const inkFill = this.inkCooldown <= 0 ? 1 : 1 - this.inkCooldown / INK_COOLDOWN;
    ctx.fillStyle = '#1a2a3a';
    ctx.fillRect(STAGE_W / 2 + 20, HUD_BOT_Y + 20, 60, 24);
    ctx.fillStyle = COLOR.listener;
    ctx.fillRect(STAGE_W / 2 + 20, HUD_BOT_Y + 20, 60 * inkFill, 24);
    ctx.strokeStyle = COLOR.textDim;
    ctx.strokeRect(STAGE_W / 2 + 20, HUD_BOT_Y + 20, 60, 24);
    ctx.fillStyle = COLOR.text;
    ctx.fillText('INK', STAGE_W / 2 + 50, HUD_BOT_Y + 33);
  }

  private drawTitle() {
    ctx.fillStyle = COLOR.bg;
    ctx.fillRect(0, 0, STAGE_W, STAGE_H);
    ctx.font = 'bold 80px monospace';
    ctx.fillStyle = COLOR.player;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('FATHOM', STAGE_W / 2, 180);
    ctx.font = '24px monospace';
    ctx.fillStyle = COLOR.textDim;
    ctx.fillText('HUNT IN THE DARK', STAGE_W / 2, 240);
    const items = ['DIVE', 'HOW TO PLAY'];
    for (let i = 0; i < items.length; i++) {
      ctx.font = '28px monospace';
      ctx.fillStyle = i === this.menuSel ? COLOR.player : COLOR.text;
      ctx.fillText((i === this.menuSel ? '> ' : '  ') + items[i], STAGE_W / 2, 380 + i * 50);
    }
    ctx.font = '14px monospace';
    ctx.fillStyle = COLOR.textDim;
    ctx.fillText('Arrow keys / WASD to navigate  \u2022  Enter / Space to select', STAGE_W / 2, 560);
  }

  private drawHowToPlay() {
    ctx.fillStyle = COLOR.bg;
    ctx.fillRect(0, 0, STAGE_W, STAGE_H);
    ctx.font = 'bold 36px monospace';
    ctx.fillStyle = COLOR.player;
    ctx.textAlign = 'center';
    ctx.fillText('HOW TO PLAY', STAGE_W / 2, 60);
    ctx.font = '16px monospace';
    ctx.fillStyle = COLOR.text;
    ctx.textAlign = 'left';
    const lines = [
      'CONTROLS:',
      '  Arrow keys / WASD \u2014 Move',
      '  Space \u2014 Sonar pulse (reveals around corners)',
      '  Shift \u2014 Ink cloud (blinds sight-based predators)',
      '  Esc / P \u2014 Pause',
      '',
      'THE THREE PREDATORS:',
      '  The Lure (amber) \u2014 Hunts your light. Go dim or use ink.',
      '  The Listener (violet) \u2014 Hunts sound. Juke it at corners.',
      '  The Flarefish (orange) \u2014 Hunts in its flare. Stay out of the light.',
      '',
      'SENSING:',
      '  Your light reveals tiles in line of sight (3\u20135 tiles).',
      '  Sonar pulses flood through corridors (bends around corners).',
      '  Eating plankton makes you brighter but easier to find.',
      '',
      '  Press Enter or Space to return...',
    ];
    for (let i = 0; i < lines.length; i++) {
      ctx.fillText(lines[i], 100, 120 + i * 28);
    }
  }

  private drawPaused() {
    this.drawMaze();
    this.drawPlankton();
    for (let i = 0; i < 3; i++) this.drawPredator(i);
    for (const d of this.drifters) this.drawDrifter(d);
    this.drawForager();
    this.drawInk();
    this.drawHUD();
    ctx.fillStyle = 'rgba(3,6,12,0.7)';
    ctx.fillRect(0, 0, STAGE_W, STAGE_H);
    ctx.font = 'bold 48px monospace';
    ctx.fillStyle = COLOR.text;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('PAUSED', STAGE_W / 2, 250);
    const items = ['RESUME', 'RESTART', 'QUIT TO MENU'];
    for (let i = 0; i < items.length; i++) {
      ctx.font = '24px monospace';
      ctx.fillStyle = i === this.pausedSel ? COLOR.player : COLOR.text;
      ctx.fillText((i === this.pausedSel ? '> ' : '  ') + items[i], STAGE_W / 2, 350 + i * 50);
    }
  }

  private drawTrenchCleared() {
    ctx.fillStyle = COLOR.bg;
    ctx.fillRect(0, 0, STAGE_W, STAGE_H);
    ctx.font = 'bold 48px monospace';
    ctx.fillStyle = COLOR.player;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(`DEPTH ${this.depth} CLEARED`, STAGE_W / 2, STAGE_H / 2 - 20);
    ctx.font = '24px monospace';
    ctx.fillStyle = COLOR.textDim;
    ctx.fillText('Descending...', STAGE_W / 2, STAGE_H / 2 + 30);
  }

  private drawGameOver() {
    ctx.fillStyle = COLOR.bg;
    ctx.fillRect(0, 0, STAGE_W, STAGE_H);
    ctx.font = 'bold 64px monospace';
    ctx.fillStyle = COLOR.flarefish;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('GAME OVER', STAGE_W / 2, 200);
    ctx.font = '32px monospace';
    ctx.fillStyle = COLOR.text;
    ctx.fillText(`SCORE: ${this.score}`, STAGE_W / 2, 300);
    ctx.fillText(`DEPTH: ${this.depth}`, STAGE_W / 2, 350);
    const items = ['PLAY AGAIN', 'MENU'];
    for (let i = 0; i < items.length; i++) {
      ctx.font = '24px monospace';
      ctx.fillStyle = i === this.overSel ? COLOR.player : COLOR.text;
      ctx.fillText((i === this.overSel ? '> ' : '  ') + items[i], STAGE_W / 2, 450 + i * 50);
    }
  }

  private drawDiveCountdown() {
    this.drawMaze();
    this.drawHUD();
    ctx.fillStyle = 'rgba(3,6,12,0.5)';
    ctx.fillRect(MAZE_X, MAZE_Y, COLS * TILE, ROWS * TILE);
    ctx.font = 'bold 64px monospace';
    ctx.fillStyle = COLOR.player;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(`DIVE ${Math.ceil(this.diveTimer)}`, STAGE_W / 2, STAGE_H / 2);
  }

  private handleInput() {
    const up = justPressed['ArrowUp'] || justPressed['KeyW'];
    const down = justPressed['ArrowDown'] || justPressed['KeyS'];
    const enter = justPressed['Enter'] || justPressed['Space'];
    const esc = justPressed['Escape'] || justPressed['KeyP'];

    if (this.state === GameState.Title) {
      if (up || down) this.menuSel = (this.menuSel + 1) % 2;
      if (enter) {
        if (this.menuSel === 0) {
          this.score = 0; this.lives = STARTING_LIVES; this.depth = 1;
          this.startTrench(true);
        } else {
          this.state = GameState.HowToPlay;
        }
      }
    } else if (this.state === GameState.HowToPlay) {
      if (enter || esc) this.state = GameState.Title;
    } else if (this.state === GameState.InTrench) {
      if (esc) { this.state = GameState.Paused; this.pausedSel = 0; }
    } else if (this.state === GameState.Paused) {
      if (up) this.pausedSel = (this.pausedSel + 2) % 3;
      if (down) this.pausedSel = (this.pausedSel + 1) % 3;
      if (enter) {
        if (this.pausedSel === 0) this.state = GameState.InTrench;
        else if (this.pausedSel === 1) {
          this.score = 0; this.lives = STARTING_LIVES; this.depth = 1;
          this.startTrench(true);
        } else this.state = GameState.Title;
      }
      if (esc) this.state = GameState.InTrench;
    } else if (this.state === GameState.GameOver) {
      if (up || down) this.overSel = (this.overSel + 1) % 2;
      if (enter) {
        if (this.overSel === 0) {
          this.score = 0; this.lives = STARTING_LIVES; this.depth = 1;
          this.startTrench(true);
        } else this.state = GameState.Title;
      }
    }
  }

  private render() {
    ctx.fillStyle = COLOR.bg;
    ctx.fillRect(0, 0, STAGE_W, STAGE_H);
    switch (this.state) {
      case GameState.Title: this.drawTitle(); break;
      case GameState.HowToPlay: this.drawHowToPlay(); break;
      case GameState.DiveCountdown: this.drawDiveCountdown(); break;
      case GameState.InTrench:
        this.drawMaze();
        this.drawPlankton();
        for (const fb of this.flareBlooms) this.drawFlareBloom(fb);
        for (const sp of this.sonarPulses) this.drawSonarPulse(sp);
        for (const d of this.drifters) this.drawDrifter(d);
        for (let i = 0; i < 3; i++) this.drawPredator(i);
        this.drawForager();
        this.drawInk();
        this.drawHUD();
        break;
      case GameState.Paused: this.drawPaused(); break;
      case GameState.TrenchCleared: this.drawTrenchCleared(); break;
      case GameState.GameOver: this.drawGameOver(); break;
    }
  }

  run() {
    let last = performance.now();
    let accum = 0;
    const loop = (now: number) => {
      const dt = Math.min((now - last) / 1000, 0.1);
      last = now;
      accum += dt;
      this.handleInput();
      for (const k in justPressed) justPressed[k] = false;

      if (this.state === GameState.TrenchCleared) {
        this.diveTimer -= dt;
        if (this.diveTimer <= 0) { this.depth++; this.startTrench(true); }
      }

      while (accum >= SIM_DT) { this.update(SIM_DT); accum -= SIM_DT; }
      this.render();
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
  }
}

const game = new Game();
game.run();
