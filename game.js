'use strict';

/**
 * Core configuration for the HTML5 Canvas game framework.
 */
const CONFIG = Object.freeze({
  virtualWidth: 1280,
  virtualHeight: 720,
  fixedTimeStep: 1 / 60,
  maxFrameDelta: 0.1,
  maxDevicePixelRatio: 2,
  loadingDuration: 1.4,
  title: 'OBSIDIAN',
  subtitle: 'BIMETALLIC • INDUSTRIAL EDITION',
  developer: 'sasivarnan',
  colors: Object.freeze({
    background: '#09070a',
    backgroundAccent: '#1c1210',
    frameBorder: '#433128',
    grid: 'rgba(255, 138, 61, 0.045)',
    panelBg: 'rgba(21, 20, 24, 0.94)',
    panelBorder: '#474247',
    overlay: 'rgba(6, 4, 5, 0.78)',
    textPrimary: '#f5ece1',
    textSecondary: '#b9aea4',
    textMuted: '#7d736b',
    accent: '#ff7a22',
    accentHover: '#ffbe66',
    accentCore: '#fff1c9',
    accentDeep: '#b82908',
    accentSoft: 'rgba(255, 122, 34, 0.18)',
    steelLight: '#4e525b',
    steelMid: '#26282f',
    steelDark: '#121317',
    steelEdge: '#6d727d',
    buttonBg: '#1c1d22',
    buttonBgHover: '#2b221e',
    buttonBgPressed: '#151110',
    buttonBorder: '#484c56',
    buttonBorderActive: '#ff8a2b',
    hazardAmber: '#d97706',
    hazardDark: '#141110',
    success: '#34d399',
    danger: '#f87171',
  }),
  fonts: Object.freeze({
    sans: 'system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif',
    mono: 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace',
  }),
  debug: true,
});

/**
 * Canonical game state identifiers.
 */
const STATES = Object.freeze({
  LOADING: 'loading',
  MENU: 'menu',
  INSTRUCTIONS: 'instructions',
  CREDITS: 'credits',
  PLAYING: 'playing',
  PAUSE: 'pause',
});

/**
 * Explicit state transition graph. Any transition not listed here is rejected.
 */
const ALLOWED_TRANSITIONS = Object.freeze({
  [STATES.LOADING]: Object.freeze([STATES.MENU]),
  [STATES.MENU]: Object.freeze([STATES.PLAYING, STATES.INSTRUCTIONS, STATES.CREDITS]),
  [STATES.INSTRUCTIONS]: Object.freeze([STATES.MENU]),
  [STATES.CREDITS]: Object.freeze([STATES.MENU]),
  [STATES.PLAYING]: Object.freeze([STATES.PAUSE, STATES.MENU]),
  [STATES.PAUSE]: Object.freeze([STATES.PLAYING, STATES.MENU]),
});

/**
 * Default semantic input action bindings.
 */
const DEFAULT_ACTIONS = Object.freeze({
  up: ['ArrowUp', 'KeyW'],
  down: ['ArrowDown', 'KeyS'],
  left: ['ArrowLeft', 'KeyA'],
  right: ['ArrowRight', 'KeyD'],
  confirm: ['Enter', 'Space'],
  back: ['Escape', 'Backspace'],
  pause: ['Escape', 'KeyP'],
});

const PREVENT_DEFAULT_KEYS = new Set([
  'ArrowUp',
  'ArrowDown',
  'ArrowLeft',
  'ArrowRight',
  'Space',
]);

/**
 * Manages responsive sizing, aspect-ratio scaling, and high-DPI canvas setup.
 */
class Viewport {
  constructor(canvas, container, config) {
    this.canvas = canvas;
    this.container = container;
    this.virtualWidth = config.virtualWidth;
    this.virtualHeight = config.virtualHeight;
    this.maxDpr = config.maxDevicePixelRatio;

    this.cssWidth = config.virtualWidth;
    this.cssHeight = config.virtualHeight;
    this.dpr = 1;
    this.scale = 1;

    this.resizeObserver = null;
    this.onResizeBound = () => this.resize();
  }

  attach() {
    this.resize();
    window.addEventListener('resize', this.onResizeBound);
    window.addEventListener('orientationchange', this.onResizeBound);

    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver(this.onResizeBound);
      this.resizeObserver.observe(this.container);
    }
  }

  detach() {
    window.removeEventListener('resize', this.onResizeBound);
    window.removeEventListener('orientationchange', this.onResizeBound);

    if (this.resizeObserver) {
      this.resizeObserver.disconnect();
      this.resizeObserver = null;
    }
  }

  resize() {
    const rect = this.container.getBoundingClientRect();
    const availableWidth = Math.max(1, rect.width);
    const availableHeight = Math.max(1, rect.height);
    const targetAspect = this.virtualWidth / this.virtualHeight;
    const containerAspect = availableWidth / availableHeight;

    if (containerAspect > targetAspect) {
      this.cssHeight = availableHeight;
      this.cssWidth = Math.floor(availableHeight * targetAspect);
    } else {
      this.cssWidth = availableWidth;
      this.cssHeight = Math.floor(availableWidth / targetAspect);
    }

    this.dpr = Math.min(window.devicePixelRatio || 1, this.maxDpr);
    this.scale = this.cssWidth / this.virtualWidth;

    this.canvas.style.width = `${this.cssWidth}px`;
    this.canvas.style.height = `${this.cssHeight}px`;

    const backingWidth = Math.max(1, Math.round(this.cssWidth * this.dpr));
    const backingHeight = Math.max(1, Math.round(this.cssHeight * this.dpr));

    if (this.canvas.width !== backingWidth || this.canvas.height !== backingHeight) {
      this.canvas.width = backingWidth;
      this.canvas.height = backingHeight;
    }
  }

  clientToWorld(clientX, clientY) {
    const rect = this.canvas.getBoundingClientRect();
    const x = ((clientX - rect.left) / Math.max(1, rect.width)) * this.virtualWidth;
    const y = ((clientY - rect.top) / Math.max(1, rect.height)) * this.virtualHeight;
    return { x, y };
  }

  getBackingScale() {
    return this.scale * this.dpr;
  }
}

/**
 * Centralized mutable game state data shared across subsystems and states.
 */
class GameState {
  constructor() {
    this.reset();
  }

  reset() {
    this.phase = STATES.LOADING;
    this.elapsedTime = 0;
    this.frameCount = 0;
    this.fps = 0;
    this.loadingProgress = 0;
    this.sessionTime = 0;
    this.sessionFrames = 0;
    this.sessionCount = 0;
    this.lastTransition = null;
  }

  resetSession() {
    this.sessionTime = 0;
    this.sessionFrames = 0;
    this.sessionCount += 1;
  }
}

/**
 * Reusable input system supporting keyboard, action bindings, and pointer coordinates.
 * Call endFrame() at the end of each fixed update step so edge events are never dropped.
 */
class InputSystem {
  constructor({
    keyboardTarget = typeof window !== 'undefined' ? window : null,
    pointerTarget = null,
    viewport = null,
    actions = DEFAULT_ACTIONS,
  } = {}) {
    this.keyboardTarget = keyboardTarget;
    this.pointerTarget = pointerTarget;
    this.viewport = viewport;

    this.keysDown = new Set();
    this.keysPressed = new Set();
    this.keysReleased = new Set();

    this.actions = new Map();
    this.setActions(actions);

    this.pointer = {
      x: -1,
      y: -1,
      inside: false,
      isDown: false,
      justPressed: false,
      justReleased: false,
      moved: false,
    };

    this.onKeyDownBound = (event) => this.handleKeyDown(event);
    this.onKeyUpBound = (event) => this.handleKeyUp(event);
    this.onBlurBound = () => this.clear();
    this.onPointerMoveBound = (event) => this.handlePointerMove(event);
    this.onPointerDownBound = (event) => this.handlePointerDown(event);
    this.onPointerUpBound = (event) => this.handlePointerUp(event);
    this.onPointerLeaveBound = () => this.handlePointerLeave();
  }

  setActions(actionsMap) {
    this.actions.clear();
    if (!actionsMap) return;
    for (const [name, codes] of Object.entries(actionsMap)) {
      this.bindAction(name, codes);
    }
  }

  bindAction(name, codes) {
    this.actions.set(name, new Set(Array.isArray(codes) ? codes : [codes]));
  }

  attach() {
    if (this.keyboardTarget) {
      this.keyboardTarget.addEventListener('keydown', this.onKeyDownBound);
      this.keyboardTarget.addEventListener('keyup', this.onKeyUpBound);
      this.keyboardTarget.addEventListener('blur', this.onBlurBound);
    }
    if (this.pointerTarget) {
      this.pointerTarget.addEventListener('pointermove', this.onPointerMoveBound);
      this.pointerTarget.addEventListener('pointerdown', this.onPointerDownBound);
      this.pointerTarget.addEventListener('pointerleave', this.onPointerLeaveBound);
    }
    if (typeof window !== 'undefined') {
      window.addEventListener('pointerup', this.onPointerUpBound);
      window.addEventListener('pointercancel', this.onPointerUpBound);
    }
  }

  detach() {
    if (this.keyboardTarget) {
      this.keyboardTarget.removeEventListener('keydown', this.onKeyDownBound);
      this.keyboardTarget.removeEventListener('keyup', this.onKeyUpBound);
      this.keyboardTarget.removeEventListener('blur', this.onBlurBound);
    }
    if (this.pointerTarget) {
      this.pointerTarget.removeEventListener('pointermove', this.onPointerMoveBound);
      this.pointerTarget.removeEventListener('pointerdown', this.onPointerDownBound);
      this.pointerTarget.removeEventListener('pointerleave', this.onPointerLeaveBound);
    }
    if (typeof window !== 'undefined') {
      window.removeEventListener('pointerup', this.onPointerUpBound);
      window.removeEventListener('pointercancel', this.onPointerUpBound);
    }
    this.clear();
  }

  handleKeyDown(event) {
    const code = event.code;
    if (PREVENT_DEFAULT_KEYS.has(code) && typeof event.preventDefault === 'function') {
      event.preventDefault();
    }
    if (event.repeat) return;
    if (!this.keysDown.has(code)) {
      this.keysPressed.add(code);
    }
    this.keysDown.add(code);
  }

  handleKeyUp(event) {
    const code = event.code;
    if (this.keysDown.has(code)) {
      this.keysReleased.add(code);
    }
    this.keysDown.delete(code);
  }

  updatePointerPosition(event) {
    if (this.viewport && typeof this.viewport.clientToWorld === 'function') {
      const world = this.viewport.clientToWorld(event.clientX, event.clientY);
      this.pointer.x = world.x;
      this.pointer.y = world.y;
    } else {
      this.pointer.x = event.clientX;
      this.pointer.y = event.clientY;
    }
    this.pointer.inside = true;
    this.pointer.moved = true;
  }

  handlePointerMove(event) {
    this.updatePointerPosition(event);
  }

  handlePointerDown(event) {
    this.updatePointerPosition(event);
    if (!this.pointer.isDown) {
      this.pointer.justPressed = true;
    }
    this.pointer.isDown = true;
  }

  handlePointerUp(event) {
    if (!this.pointer.isDown && !this.pointer.inside) return;
    if (typeof event.clientX === 'number' && typeof event.clientY === 'number') {
      this.updatePointerPosition(event);
    }
    if (this.pointer.isDown) {
      this.pointer.justReleased = true;
    }
    this.pointer.isDown = false;
  }

  handlePointerLeave() {
    this.pointer.inside = false;
  }

  isKeyDown(code) {
    return this.keysDown.has(code);
  }

  wasKeyPressed(code) {
    return this.keysPressed.has(code);
  }

  wasKeyReleased(code) {
    return this.keysReleased.has(code);
  }

  isActionDown(actionName) {
    const codes = this.actions.get(actionName);
    if (!codes) return false;
    for (const code of codes) {
      if (this.keysDown.has(code)) return true;
    }
    return false;
  }

  wasActionPressed(actionName) {
    const codes = this.actions.get(actionName);
    if (!codes) return false;
    for (const code of codes) {
      if (this.keysPressed.has(code)) return true;
    }
    return false;
  }

  wasActionReleased(actionName) {
    const codes = this.actions.get(actionName);
    if (!codes) return false;
    for (const code of codes) {
      if (this.keysReleased.has(code)) return true;
    }
    return false;
  }

  clearEdgeEvents() {
    this.keysPressed.clear();
    this.keysReleased.clear();
    this.pointer.justPressed = false;
    this.pointer.justReleased = false;
    this.pointer.moved = false;
  }

  endFrame() {
    this.clearEdgeEvents();
  }

  clear() {
    this.keysDown.clear();
    this.pointer.isDown = false;
    this.clearEdgeEvents();
  }
}

/**
 * Reusable atmospheric particle system for rising molten embers and furnace smoke.
 */
class EmberSystem {
  constructor(width, height, { emberCount = 62, smokeCount = 14 } = {}) {
    this.width = width;
    this.height = height;
    this.embers = [];
    this.smoke = [];
    this.seed = 1337;

    for (let i = 0; i < emberCount; i += 1) {
      this.embers.push(this.createEmber(true));
    }
    for (let i = 0; i < smokeCount; i += 1) {
      this.smoke.push(this.createSmoke(true));
    }
  }

  rand() {
    this.seed = (this.seed * 1664525 + 1013904223) >>> 0;
    return this.seed / 4294967296;
  }

  createEmber(randomY = false) {
    const foreground = this.rand() > 0.72;
    return {
      x: this.rand() * this.width,
      y: randomY ? this.rand() * this.height : this.height + 12 + this.rand() * 50,
      vx: (this.rand() - 0.5) * (foreground ? 28 : 16),
      vy: -(foreground ? 68 + this.rand() * 88 : 28 + this.rand() * 52),
      size: foreground ? 2.4 + this.rand() * 2.8 : 1.1 + this.rand() * 2.0,
      life: randomY ? this.rand() : 0,
      maxLife: 2.2 + this.rand() * 3.8,
      phase: this.rand() * Math.PI * 2,
      swayAmp: 12 + this.rand() * 26,
      swayFreq: 0.9 + this.rand() * 1.8,
      foreground,
    };
  }

  createSmoke(randomY = false) {
    return {
      x: this.rand() * this.width,
      y: randomY ? this.rand() * this.height : this.height + 90 + this.rand() * 90,
      vy: -(12 + this.rand() * 18),
      vx: (this.rand() - 0.5) * 14,
      radius: 75 + this.rand() * 115,
      alpha: 0.04 + this.rand() * 0.055,
      phase: this.rand() * Math.PI * 2,
    };
  }

  resetEmber(e) {
    const fresh = this.createEmber(false);
    Object.assign(e, fresh);
  }

  resetSmoke(s) {
    const fresh = this.createSmoke(false);
    Object.assign(s, fresh);
  }

  update(dt, time = 0) {
    for (let i = 0; i < this.embers.length; i += 1) {
      const e = this.embers[i];
      e.life += dt;
      e.x += (e.vx + Math.sin(time * e.swayFreq + e.phase) * e.swayAmp) * dt;
      e.y += e.vy * dt;

      if (e.x < -20) e.x = this.width + 20;
      if (e.x > this.width + 20) e.x = -20;

      if (e.y < -20 || e.life >= e.maxLife) {
        this.resetEmber(e);
      }
    }

    for (let i = 0; i < this.smoke.length; i += 1) {
      const s = this.smoke[i];
      s.x += (s.vx + Math.sin(time * 0.3 + s.phase) * 8) * dt;
      s.y += s.vy * dt;
      if (s.y < -s.radius - 40) {
        this.resetSmoke(s);
      }
    }
  }
}

/**
 * Reusable 2D rendering system with layered volcanic-industrial metallic UI
 * primitives drawn in logical virtual coordinates.
 */
class Renderer {
  constructor(canvas, viewport, config = CONFIG) {
    const context = canvas.getContext('2d');
    if (!context) {
      throw new Error('Failed to acquire 2D rendering context.');
    }

    this.canvas = canvas;
    this.ctx = context;
    this.viewport = viewport;
    this.config = config;
    this.industrialSkyline = this.buildSkylineData();
    this.lavaFissures = this.buildLavaFissures();
  }

  buildSkylineData() {
    return [
      { x: 0, w: 92, h: 250, stack: true, stackX: 24, stackW: 24, stackH: 96, win: true },
      { x: 88, w: 120, h: 170, stack: false, win: true },
      { x: 196, w: 74, h: 290, stack: true, stackX: 22, stackW: 20, stackH: 74, win: false },
      { x: 266, w: 110, h: 138, stack: false, win: true },
      { x: 904, w: 108, h: 145, stack: false, win: true },
      { x: 1006, w: 78, h: 278, stack: true, stackX: 28, stackW: 22, stackH: 82, win: true },
      { x: 1078, w: 110, h: 185, stack: false, win: true },
      { x: 1180, w: 104, h: 262, stack: true, stackX: 48, stackW: 26, stackH: 92, win: true },
    ];
  }

  buildLavaFissures() {
    return [
      [
        [30, 682], [118, 668], [202, 690], [295, 672], [380, 694],
      ],
      [
        [435, 698], [520, 676], [640, 692], [755, 674], [860, 700],
      ],
      [
        [910, 684], [1005, 664], [1096, 688], [1185, 668], [1262, 686],
      ],
    ];
  }

  beginFrame() {
    const ctx = this.ctx;
    const scale = this.viewport.getBackingScale();

    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);

    ctx.setTransform(scale, 0, 0, scale, 0, 0);
  }

  endFrame() {
    // Reserved for post-frame hooks if needed.
  }

  drawSmokeLayer(smokeList = []) {
    const ctx = this.ctx;
    ctx.save();
    for (let i = 0; i < smokeList.length; i += 1) {
      const s = smokeList[i];
      const grad = ctx.createRadialGradient(s.x, s.y, 4, s.x, s.y, s.radius);
      grad.addColorStop(0, `rgba(28, 18, 16, ${s.alpha})`);
      grad.addColorStop(0.55, `rgba(14, 10, 10, ${s.alpha * 0.55})`);
      grad.addColorStop(1, 'rgba(8, 6, 8, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.radius, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  drawEmbers(emberList = [], time = 0, foregroundOnly = false) {
    const ctx = this.ctx;
    ctx.save();
    for (let i = 0; i < emberList.length; i += 1) {
      const e = emberList[i];
      if (foregroundOnly && !e.foreground) continue;
      if (!foregroundOnly && e.foreground) continue;

      const lifeRatio = e.life / e.maxLife;
      const fadeIn = Math.min(1, lifeRatio * 6);
      const fadeOut = Math.max(0, 1 - Math.max(0, lifeRatio - 0.55) / 0.45);
      const flicker = 0.7 + 0.3 * Math.sin(time * 11 + e.phase);
      const alpha = fadeIn * fadeOut * flicker;
      if (alpha <= 0.02) continue;

      const haloRadius = e.size * (foregroundOnly ? 4.8 : 3.6);
      const halo = ctx.createRadialGradient(e.x, e.y, 0.2, e.x, e.y, haloRadius);
      halo.addColorStop(0, `rgba(255, 224, 148, ${alpha * 0.92})`);
      halo.addColorStop(0.32, `rgba(255, 114, 28, ${alpha * 0.55})`);
      halo.addColorStop(1, 'rgba(184, 41, 8, 0)');
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(e.x, e.y, haloRadius, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = `rgba(255, 245, 214, ${alpha})`;
      ctx.beginPath();
      ctx.arc(e.x, e.y, e.size * 0.58, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  drawIndustrialBackdrop(time = 0, parallaxX = 0, parallaxY = 0) {
    const { virtualWidth, virtualHeight, colors } = this.config;
    const ctx = this.ctx;
    const pulse = 0.5 + 0.5 * Math.sin(time * 1.6);

    ctx.save();
    ctx.translate(parallaxX * 0.45, parallaxY * 0.35);

    // Distant volcanic ridge silhouette
    ctx.fillStyle = '#120b0d';
    ctx.beginPath();
    ctx.moveTo(-40, virtualHeight);
    ctx.lineTo(-40, 505);
    ctx.lineTo(130, 448);
    ctx.lineTo(295, 518);
    ctx.lineTo(445, 430);
    ctx.lineTo(640, 388);
    ctx.lineTo(835, 435);
    ctx.lineTo(975, 512);
    ctx.lineTo(1145, 442);
    ctx.lineTo(virtualWidth + 40, 496);
    ctx.lineTo(virtualWidth + 40, virtualHeight);
    ctx.closePath();
    ctx.fill();

    // Soft caldera rim glow behind central ridge
    const caldera = ctx.createRadialGradient(
      virtualWidth / 2,
      440,
      16,
      virtualWidth / 2,
      465,
      360
    );
    caldera.addColorStop(0, `rgba(255, 118, 34, ${0.2 + pulse * 0.08})`);
    caldera.addColorStop(0.45, `rgba(184, 41, 8, ${0.1 + pulse * 0.04})`);
    caldera.addColorStop(1, 'rgba(18, 10, 10, 0)');
    ctx.fillStyle = caldera;
    ctx.fillRect(160, 140, virtualWidth - 320, 460);

    // Subtle overhead steel gantry crane truss
    ctx.strokeStyle = 'rgba(42, 34, 34, 0.72)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(-30, 118);
    ctx.lineTo(virtualWidth + 30, 118);
    ctx.moveTo(-30, 142);
    ctx.lineTo(virtualWidth + 30, 142);
    for (let x = -20; x < virtualWidth + 40; x += 48) {
      ctx.moveTo(x, 118);
      ctx.lineTo(x + 24, 142);
      ctx.lineTo(x + 48, 118);
    }
    ctx.stroke();

    ctx.restore();

    // Foreground industrial foundry skyline
    ctx.save();
    ctx.translate(parallaxX, parallaxY * 0.65);

    const floorY = virtualHeight - 54;
    for (let i = 0; i < this.industrialSkyline.length; i += 1) {
      const b = this.industrialSkyline[i];
      const topY = floorY - b.h;
      const bGrad = ctx.createLinearGradient(b.x, topY, b.x, floorY);
      bGrad.addColorStop(0, '#161417');
      bGrad.addColorStop(1, '#0b090a');
      ctx.fillStyle = bGrad;
      ctx.fillRect(b.x, topY, b.w, b.h + 60);

      // Subtle rim light from molten horizon
      ctx.strokeStyle = `rgba(255, 112, 36, ${0.12 + pulse * 0.05})`;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(b.x, topY);
      ctx.lineTo(b.x + b.w, topY);
      ctx.stroke();

      if (b.stack) {
        const sx = b.x + b.stackX;
        ctx.fillStyle = '#120f12';
        ctx.fillRect(sx, topY - b.stackH, b.stackW, b.stackH);
        // Glowing stack lip
        ctx.fillStyle = `rgba(255, 108, 28, ${0.28 + pulse * 0.2})`;
        ctx.fillRect(sx - 2, topY - b.stackH, b.stackW + 4, 4);
      }

      if (b.win) {
        const winGlow = 0.25 + 0.14 * Math.sin(time * 2.1 + i * 1.4);
        ctx.fillStyle = `rgba(255, 130, 42, ${winGlow})`;
        for (let wy = topY + 26; wy < floorY - 30; wy += 32) {
          ctx.fillRect(b.x + 14, wy, 14, 10);
          if (b.w > 86) {
            ctx.fillRect(b.x + b.w - 28, wy, 14, 10);
          }
        }
      }
    }

    // Molten lava horizon floor
    const magmaGrad = ctx.createLinearGradient(0, floorY - 12, 0, virtualHeight);
    magmaGrad.addColorStop(0, '#100c0d');
    magmaGrad.addColorStop(0.45, '#1d100c');
    magmaGrad.addColorStop(0.82, `rgba(176, 46, 12, ${0.58 + pulse * 0.14})`);
    magmaGrad.addColorStop(1, `rgba(255, 124, 28, ${0.72 + pulse * 0.16})`);
    ctx.fillStyle = magmaGrad;
    ctx.fillRect(-40, floorY - 12, virtualWidth + 80, virtualHeight - floorY + 28);

    // Glowing basalt lava fissures
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (let i = 0; i < this.lavaFissures.length; i += 1) {
      const pts = this.lavaFissures[i];
      const fPulse = 0.55 + 0.45 * Math.sin(time * 2.3 + i * 2.1);

      ctx.save();
      ctx.shadowColor = colors.accent;
      ctx.shadowBlur = 14 + fPulse * 10;
      ctx.strokeStyle = `rgba(255, 118, 30, ${0.42 + fPulse * 0.35})`;
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(pts[0][0], pts[0][1]);
      for (let j = 1; j < pts.length; j += 1) {
        ctx.lineTo(pts[j][0], pts[j][1]);
      }
      ctx.stroke();

      ctx.strokeStyle = `rgba(255, 232, 168, ${0.45 + fPulse * 0.35})`;
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.restore();
    }

    ctx.restore();
  }

  drawFrameBezel(time = 0) {
    const { virtualWidth, virtualHeight, colors } = this.config;
    const ctx = this.ctx;
    const pulse = 0.5 + 0.5 * Math.sin(time * 2.2);

    // Subtle dark outer metal border
    ctx.save();
    ctx.strokeStyle = '#332b29';
    ctx.lineWidth = 6;
    ctx.strokeRect(3, 3, virtualWidth - 6, virtualHeight - 6);

    ctx.strokeStyle = `rgba(255, 122, 34, ${0.22 + pulse * 0.14})`;
    ctx.lineWidth = 1.25;
    ctx.strokeRect(7, 7, virtualWidth - 14, virtualHeight - 14);

    // Diagonal hazard corner strips
    this.drawHazardStripeBar(18, 12, 92, 7, 10);
    this.drawHazardStripeBar(virtualWidth - 110, 12, 92, 7, 10);
    this.drawHazardStripeBar(18, virtualHeight - 19, 92, 7, 10);
    this.drawHazardStripeBar(virtualWidth - 110, virtualHeight - 19, 92, 7, 10);

    // Corner rivets
    this.drawRivets(
      [
        [14, 14],
        [virtualWidth - 14, 14],
        [14, virtualHeight - 14],
        [virtualWidth - 14, virtualHeight - 14],
      ],
      3.5
    );
    ctx.restore();
  }

  drawBackground(time = 0, parallaxX = 0, parallaxY = 0) {
    const { virtualWidth, virtualHeight, colors } = this.config;
    const ctx = this.ctx;
    const pulse = 0.5 + 0.5 * Math.sin(time * 1.4);

    // Base volcanic obsidian gradient
    const sky = ctx.createRadialGradient(
      virtualWidth / 2 + parallaxX * 0.4,
      virtualHeight * 0.96 + parallaxY * 0.25,
      60,
      virtualWidth / 2,
      virtualHeight * 0.46,
      virtualWidth * 0.78
    );
    sky.addColorStop(0, `rgba(214, 68, 14, ${0.34 + pulse * 0.1})`);
    sky.addColorStop(0.28, '#241310');
    sky.addColorStop(0.62, '#100c0f');
    sky.addColorStop(1, colors.background);
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, virtualWidth, virtualHeight);

    // Subtle industrial Blueprint/forge grid
    ctx.save();
    ctx.strokeStyle = colors.grid;
    ctx.lineWidth = 1;
    const step = 64;
    const offset = (time * 6) % step;
    ctx.beginPath();
    for (let x = offset; x < virtualWidth; x += step) {
      ctx.moveTo(x, 0);
      ctx.lineTo(x, virtualHeight);
    }
    for (let y = offset; y < virtualHeight; y += step) {
      ctx.moveTo(0, y);
      ctx.lineTo(virtualWidth, y);
    }
    ctx.stroke();
    ctx.restore();

    this.drawIndustrialBackdrop(time, parallaxX, parallaxY);
    this.drawFrameBezel(time);
  }

  drawOverlay(color = this.config.colors.overlay) {
    const { virtualWidth, virtualHeight } = this.config;
    this.ctx.fillStyle = color;
    this.ctx.fillRect(0, 0, virtualWidth, virtualHeight);
  }

  buildChamferedRectPath(x, y, width, height, cut = 12) {
    const ctx = this.ctx;
    const c = Math.max(0, Math.min(cut, width / 2, height / 2));

    ctx.beginPath();
    ctx.moveTo(x + c, y);
    ctx.lineTo(x + width - c, y);
    ctx.lineTo(x + width, y + c);
    ctx.lineTo(x + width, y + height - c);
    ctx.lineTo(x + width - c, y + height);
    ctx.lineTo(x + c, y + height);
    ctx.lineTo(x, y + height - c);
    ctx.lineTo(x, y + c);
    ctx.closePath();
  }

  buildRoundedRectPath(x, y, width, height, radius = 10) {
    const ctx = this.ctx;
    const r = Math.max(0, Math.min(radius, width / 2, height / 2));

    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + width - r, y);
    ctx.quadraticCurveTo(x + width, y, x + width, y + r);
    ctx.lineTo(x + width, y + height - r);
    ctx.quadraticCurveTo(x + width, y + height, x + width - r, y + height);
    ctx.lineTo(x + r, y + height);
    ctx.quadraticCurveTo(x, y + height, x, y + height - r);
    ctx.lineTo(x, y + r);
    ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.closePath();
  }

  drawRoundedRect(x, y, width, height, radius = 10, options = {}) {
    const ctx = this.ctx;
    ctx.save();
    this.buildRoundedRectPath(x, y, width, height, radius);

    if (options.fill) {
      ctx.fillStyle = options.fill;
      ctx.fill();
    }
    if (options.stroke) {
      ctx.strokeStyle = options.stroke;
      ctx.lineWidth = options.lineWidth ?? 1;
      ctx.stroke();
    }
    ctx.restore();
  }

  drawRivets(points, radius = 3) {
    const ctx = this.ctx;
    ctx.save();
    for (let i = 0; i < points.length; i += 1) {
      const [rx, ry] = points[i];
      // Socket shadow
      ctx.fillStyle = '#09090b';
      ctx.beginPath();
      ctx.arc(rx, ry, radius + 1.1, 0, Math.PI * 2);
      ctx.fill();

      // Metallic cap gradient
      const rg = ctx.createRadialGradient(
        rx - radius * 0.35,
        ry - radius * 0.35,
        0.3,
        rx,
        ry,
        radius
      );
      rg.addColorStop(0, '#9ba2ad');
      rg.addColorStop(0.55, '#474c54');
      rg.addColorStop(1, '#1d1f24');
      ctx.fillStyle = rg;
      ctx.beginPath();
      ctx.arc(rx, ry, radius, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  drawHazardStripeBar(x, y, width, height, stripeWidth = 10) {
    const { colors } = this.config;
    const ctx = this.ctx;
    ctx.save();
    ctx.beginPath();
    ctx.rect(x, y, width, height);
    ctx.clip();

    ctx.fillStyle = colors.hazardDark;
    ctx.fillRect(x, y, width, height);

    ctx.fillStyle = 'rgba(217, 119, 6, 0.72)';
    for (let sx = x - height; sx < x + width + height; sx += stripeWidth * 2) {
      ctx.beginPath();
      ctx.moveTo(sx, y + height);
      ctx.lineTo(sx + stripeWidth, y + height);
      ctx.lineTo(sx + stripeWidth + height, y);
      ctx.lineTo(sx + height, y);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }

  drawMetallicPlate(x, y, width, height, options = {}) {
    const { colors } = this.config;
    const ctx = this.ctx;
    const cut = options.cut ?? 16;

    ctx.save();

    if (options.glowColor) {
      ctx.shadowColor = options.glowColor;
      ctx.shadowBlur = options.glowBlur ?? 24;
    }

    // Outer metallic drop shadow plate
    this.buildChamferedRectPath(x, y, width, height, cut);
    const bodyGrad = ctx.createLinearGradient(x, y, x, y + height);
    bodyGrad.addColorStop(0, options.topColor ?? 'rgba(42, 44, 51, 0.96)');
    bodyGrad.addColorStop(0.18, options.midColor ?? 'rgba(26, 27, 32, 0.96)');
    bodyGrad.addColorStop(0.84, options.lowColor ?? 'rgba(18, 19, 23, 0.97)');
    bodyGrad.addColorStop(1, options.bottomColor ?? 'rgba(12, 11, 13, 0.98)');
    ctx.fillStyle = bodyGrad;
    ctx.fill();

    // Reset shadow for crisp internal details
    ctx.shadowBlur = 0;
    ctx.shadowColor = 'transparent';

    // Clip to plate for brushed-steel texture streaks and top specular sheen
    ctx.save();
    this.buildChamferedRectPath(x, y, width, height, cut);
    ctx.clip();

    ctx.fillStyle = 'rgba(255, 255, 255, 0.025)';
    for (let sy = y + 6; sy < y + height; sy += 6) {
      ctx.fillRect(x, sy, width, 1);
    }

    // Top metallic sheen
    const sheen = ctx.createLinearGradient(x, y, x, y + 28);
    sheen.addColorStop(0, 'rgba(255, 255, 255, 0.09)');
    sheen.addColorStop(1, 'rgba(255, 255, 255, 0)');
    ctx.fillStyle = sheen;
    ctx.fillRect(x, y, width, 28);

    // Subtle warm magma reflection along bottom edge
    const heat = ctx.createLinearGradient(x, y + height - 36, x, y + height);
    heat.addColorStop(0, 'rgba(255, 102, 24, 0)');
    heat.addColorStop(1, options.bottomHeat ?? 'rgba(255, 102, 24, 0.14)');
    ctx.fillStyle = heat;
    ctx.fillRect(x, y + height - 36, width, 36);

    ctx.restore();

    // Outer steel bevel stroke
    this.buildChamferedRectPath(x, y, width, height, cut);
    ctx.strokeStyle = options.stroke ?? colors.steelEdge;
    ctx.lineWidth = options.lineWidth ?? 1.8;
    ctx.stroke();

    // Inner engraved bevel line
    this.buildChamferedRectPath(x + 4, y + 4, width - 8, height - 8, Math.max(2, cut - 3));
    ctx.strokeStyle = options.innerStroke ?? 'rgba(255, 138, 61, 0.24)';
    ctx.lineWidth = 1;
    ctx.stroke();

    if (options.rivets !== false) {
      const inset = Math.max(12, cut * 0.88);
      this.drawRivets(
        [
          [x + inset, y + inset],
          [x + width - inset, y + inset],
          [x + inset, y + height - inset],
          [x + width - inset, y + height - inset],
        ],
        options.rivetRadius ?? 3.4
      );
    }

    ctx.restore();
  }

  drawPanel(x, y, width, height, options = {}) {
    this.drawMetallicPlate(x, y, width, height, {
      cut: options.cut ?? 18,
      stroke: options.stroke ?? '#625a58',
      innerStroke: 'rgba(255, 122, 34, 0.22)',
      glowColor: 'rgba(0, 0, 0, 0.65)',
      glowBlur: 28,
      rivets: options.rivets !== false,
    });
  }

  drawDivider(x, y, width, color = 'rgba(255, 122, 34, 0.35)') {
    const ctx = this.ctx;
    ctx.save();
    const grad = ctx.createLinearGradient(x, y, x + width, y);
    grad.addColorStop(0, 'rgba(255, 122, 34, 0)');
    grad.addColorStop(0.5, color);
    grad.addColorStop(1, 'rgba(255, 122, 34, 0)');
    ctx.strokeStyle = grad;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + width, y);
    ctx.stroke();
    ctx.restore();
  }

  drawText(text, x, y, options = {}) {
    const { colors, fonts } = this.config;
    const ctx = this.ctx;
    const weight = options.weight ?? '400';
    const size = options.size ?? 16;
    const family = options.mono ? fonts.mono : (options.family ?? fonts.sans);

    ctx.save();
    ctx.fillStyle = options.color ?? colors.textPrimary;
    ctx.font = `${weight} ${size}px ${family}`;
    ctx.textAlign = options.align ?? 'left';
    ctx.textBaseline = options.baseline ?? 'top';
    ctx.fillText(text, x, y);
    ctx.restore();
  }

  drawGlowingText(text, x, y, options = {}) {
    const { colors, fonts } = this.config;
    const ctx = this.ctx;
    const weight = options.weight ?? '800';
    const size = options.size ?? 48;
    const family = options.mono ? fonts.mono : (options.family ?? fonts.sans);

    ctx.save();
    ctx.font = `${weight} ${size}px ${family}`;
    ctx.textAlign = options.align ?? 'center';
    ctx.textBaseline = options.baseline ?? 'middle';

    // Deep drop shadow for forged depth
    if (options.dropShadow !== false) {
      ctx.fillStyle = 'rgba(0, 0, 0, 0.85)';
      ctx.fillText(text, x, y + (options.shadowOffsetY ?? 4));
    }

    // Outer molten glow pass
    ctx.shadowColor = options.glowColor ?? colors.accent;
    ctx.shadowBlur = options.glowBlur ?? 22;

    if (options.metallic !== false) {
      const grad = ctx.createLinearGradient(x, y - size * 0.52, x, y + size * 0.52);
      grad.addColorStop(0, options.topColor ?? '#fff7e6');
      grad.addColorStop(0.42, options.midColor ?? '#d9cfc5');
      grad.addColorStop(0.75, options.lowColor ?? '#9e8c7f');
      grad.addColorStop(1, options.bottomColor ?? '#ff9138');
      ctx.fillStyle = grad;
    } else {
      ctx.fillStyle = options.color ?? colors.textPrimary;
    }
    ctx.fillText(text, x, y);

    if (options.strokeColor) {
      ctx.shadowBlur = 0;
      ctx.strokeStyle = options.strokeColor;
      ctx.lineWidth = options.strokeWidth ?? 1.5;
      ctx.strokeText(text, x, y);
    }

    ctx.restore();
  }

  drawProgressBar(x, y, width, height, progress, options = {}) {
    const { colors } = this.config;
    const ctx = this.ctx;
    const clamped = Math.max(0, Math.min(1, progress));
    const cut = options.cut ?? Math.min(6, height / 2);

    ctx.save();
    this.buildChamferedRectPath(x, y, width, height, cut);
    ctx.fillStyle = options.trackColor ?? '#0d0a0c';
    ctx.fill();
    ctx.strokeStyle = options.borderColor ?? '#524947';
    ctx.lineWidth = 1.4;
    ctx.stroke();

    if (clamped > 0) {
      const innerW = Math.max(cut * 2, (width - 4) * clamped);
      const fillW = Math.min(innerW, width - 4);
      const fillGrad = ctx.createLinearGradient(x + 2, y, x + 2 + fillW, y);
      fillGrad.addColorStop(0, colors.accentDeep);
      fillGrad.addColorStop(0.7, colors.accent);
      fillGrad.addColorStop(1, colors.accentCore);

      ctx.shadowColor = colors.accent;
      ctx.shadowBlur = 14;
      this.buildChamferedRectPath(x + 2, y + 2, fillW, height - 4, Math.max(1, cut - 2));
      ctx.fillStyle = options.fillColor ?? fillGrad;
      ctx.fill();
    }
    ctx.restore();
  }

  drawButton(button, interaction = {}) {
    const { colors } = this.config;
    const ctx = this.ctx;
    const { selected = false, hovered = false, pressed = false, time = 0 } = interaction;
    const active = selected || hovered;
    const isPrimary = button.variant === 'primary';
    const cut = button.cut ?? 12;
    const pressOffset = pressed ? 2 : 0;
    const bx = button.x;
    const by = button.y + pressOffset;
    const bw = button.w;
    const bh = button.h;
    const pulse = 0.5 + 0.5 * Math.sin(time * 4.5);

    ctx.save();

    // Outer molten glow bloom when active or primary idle
    if (active) {
      ctx.shadowColor = pressed ? colors.accentCore : colors.accent;
      ctx.shadowBlur = pressed ? 16 : (22 + pulse * 14);
    } else if (isPrimary) {
      ctx.shadowColor = 'rgba(255, 110, 24, 0.55)';
      ctx.shadowBlur = 10 + pulse * 6;
    }

    // Main chamfered forged-metal button body
    this.buildChamferedRectPath(bx, by, bw, bh, cut);
    const bodyGrad = ctx.createLinearGradient(bx, by, bx, by + bh);
    if (pressed) {
      bodyGrad.addColorStop(0, '#1e130e');
      bodyGrad.addColorStop(1, '#3a1b0c');
    } else if (active) {
      bodyGrad.addColorStop(0, isPrimary ? '#5c2c14' : '#3d2c24');
      bodyGrad.addColorStop(0.5, isPrimary ? '#3b1c0e' : '#261e1b');
      bodyGrad.addColorStop(1, '#1a110d');
    } else if (isPrimary) {
      bodyGrad.addColorStop(0, '#3a241b');
      bodyGrad.addColorStop(0.52, '#251915');
      bodyGrad.addColorStop(1, '#161110');
    } else {
      bodyGrad.addColorStop(0, '#34363e');
      bodyGrad.addColorStop(0.5, '#202127');
      bodyGrad.addColorStop(1, '#141519');
    }
    ctx.fillStyle = bodyGrad;
    ctx.fill();

    ctx.shadowBlur = 0;
    ctx.shadowColor = 'transparent';

    // Clipped internal sheen & animated diagonal specular sweep
    ctx.save();
    this.buildChamferedRectPath(bx, by, bw, bh, cut);
    ctx.clip();

    // Subtle metallic top highlight
    const topSheen = ctx.createLinearGradient(bx, by, bx, by + bh * 0.45);
    topSheen.addColorStop(0, active ? 'rgba(255, 224, 178, 0.22)' : 'rgba(255, 255, 255, 0.08)');
    topSheen.addColorStop(1, 'rgba(255, 255, 255, 0)');
    ctx.fillStyle = topSheen;
    ctx.fillRect(bx, by, bw, bh * 0.45);

    // Animated diagonal light sweep on active button
    if (active && !pressed) {
      const sweepPos = ((time * 0.85) % 1.8) - 0.4;
      const sx = bx + sweepPos * bw;
      const sweepGrad = ctx.createLinearGradient(sx - 44, by, sx + 44, by + bh);
      sweepGrad.addColorStop(0, 'rgba(255, 232, 180, 0)');
      sweepGrad.addColorStop(0.5, 'rgba(255, 210, 130, 0.2)');
      sweepGrad.addColorStop(1, 'rgba(255, 232, 180, 0)');
      ctx.fillStyle = sweepGrad;
      ctx.fillRect(sx - 60, by, 120, bh);
    }

    // Bottom molten seam highlight
    if (active || isPrimary) {
      const seam = ctx.createLinearGradient(bx, by + bh - 4, bx + bw, by + bh - 4);
      seam.addColorStop(0, 'rgba(255, 110, 24, 0)');
      seam.addColorStop(0.5, active ? `rgba(255, 186, 82, ${0.65 + pulse * 0.3})` : 'rgba(255, 122, 34, 0.4)');
      seam.addColorStop(1, 'rgba(255, 110, 24, 0)');
      ctx.fillStyle = seam;
      ctx.fillRect(bx, by + bh - 3, bw, 3);
    }

    ctx.restore();

    // Heated steel border stroke
    this.buildChamferedRectPath(bx, by, bw, bh, cut);
    if (active) {
      const borderGrad = ctx.createLinearGradient(bx, by, bx + bw, by + bh);
      borderGrad.addColorStop(0, colors.accentCore);
      borderGrad.addColorStop(0.5, colors.accent);
      borderGrad.addColorStop(1, colors.accentHover);
      ctx.strokeStyle = borderGrad;
      ctx.lineWidth = 2.2;
    } else if (isPrimary) {
      ctx.strokeStyle = '#9a4f24';
      ctx.lineWidth = 1.8;
    } else {
      ctx.strokeStyle = colors.buttonBorder;
      ctx.lineWidth = 1.5;
    }
    ctx.stroke();

    // Side rivets for authentic forged-plate detail
    this.drawRivets(
      [
        [bx + 14, by + bh / 2],
        [bx + bw - 14, by + bh / 2],
      ],
      2.2
    );

    // Twin glowing chevron brackets on active buttons
    if (active && button.showAccentBar !== false) {
      const inset = 24 + (pressed ? 2 : 0);
      ctx.save();
      ctx.shadowColor = colors.accent;
      ctx.shadowBlur = 10;
      ctx.strokeStyle = colors.accentCore;
      ctx.lineWidth = 2.2;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';

      ctx.beginPath();
      ctx.moveTo(bx + inset, by + bh / 2 - 7);
      ctx.lineTo(bx + inset + 6, by + bh / 2);
      ctx.lineTo(bx + inset, by + bh / 2 + 7);
      ctx.moveTo(bx + bw - inset, by + bh / 2 - 7);
      ctx.lineTo(bx + bw - inset - 6, by + bh / 2);
      ctx.lineTo(bx + bw - inset, by + bh / 2 + 7);
      ctx.stroke();
      ctx.restore();
    }

    // Button label with subtle ember glow when active
    if (active) {
      this.drawGlowingText(button.label, bx + bw / 2, by + bh / 2, {
        size: button.fontSize ?? 19,
        weight: '700',
        metallic: false,
        color: colors.accentCore,
        glowColor: colors.accent,
        glowBlur: 12 + pulse * 6,
        shadowOffsetY: 2,
      });
    } else {
      this.drawText(button.label, bx + bw / 2, by + bh / 2, {
        size: button.fontSize ?? 18,
        weight: isPrimary ? '700' : '600',
        color: isPrimary ? '#f6d8b8' : colors.textSecondary,
        align: 'center',
        baseline: 'middle',
      });
    }

    ctx.restore();
  }

  hitTestRect(rect, x, y) {
    return x >= rect.x && x <= rect.x + rect.w && y >= rect.y && y <= rect.y + rect.h;
  }

  drawDebugHud(state, activeStateName) {
    if (!this.config.debug) return;
    const { colors } = this.config;
    const line =
      `STATE: ${activeStateName.toUpperCase()} | FPS: ${state.fps.toFixed(0)} | ` +
      `VP: ${Math.round(this.viewport.cssWidth)}×${Math.round(this.viewport.cssHeight)} | ` +
      `DPR: ${this.viewport.dpr.toFixed(2)}`;
    this.drawText(line, 24, this.config.virtualHeight - 38, {
      size: 11,
      mono: true,
      color: 'rgba(185, 174, 164, 0.45)',
      align: 'left',
      baseline: 'top',
    });
  }
}

/**
 * Reusable interactive button group supporting both pointer and keyboard navigation.
 */
class UIButtonGroup {
  constructor(buttons = [], { keyboardNav = true, initialSelected = 0 } = {}) {
    this.buttons = buttons;
    this.keyboardNav = keyboardNav;
    this.selectedIndex = keyboardNav && buttons.length > 0 ? Math.max(0, Math.min(initialSelected, buttons.length - 1)) : -1;
    this.hoveredId = null;
    this.pressedId = null;
  }

  reset() {
    this.hoveredId = null;
    this.pressedId = null;
    if (this.keyboardNav && this.buttons.length > 0) {
      this.selectedIndex = 0;
    }
  }

  hitTest(x, y) {
    for (let i = 0; i < this.buttons.length; i += 1) {
      const btn = this.buttons[i];
      if (x >= btn.x && x <= btn.x + btn.w && y >= btn.y && y <= btn.y + btn.h) {
        return { button: btn, index: i };
      }
    }
    return null;
  }

  update(input) {
    let triggered = false;
    const count = this.buttons.length;
    if (count === 0) return { hasHover: false, triggered: false };

    if (this.keyboardNav) {
      if (input.wasActionPressed('down')) {
        this.selectedIndex = (this.selectedIndex + 1 + count) % count;
      } else if (input.wasActionPressed('up')) {
        this.selectedIndex = (this.selectedIndex - 1 + count) % count;
      }
    }

    const hit = input.pointer.inside ? this.hitTest(input.pointer.x, input.pointer.y) : null;
    this.hoveredId = hit ? hit.button.id : null;
    if (hit && input.pointer.moved && this.keyboardNav) {
      this.selectedIndex = hit.index;
    }

    if (input.pointer.justPressed && hit) {
      this.pressedId = hit.button.id;
    }

    if (input.pointer.justReleased) {
      if (hit && this.pressedId === hit.button.id) {
        this.pressedId = null;
        if (typeof hit.button.onClick === 'function') {
          hit.button.onClick();
          triggered = true;
        }
      } else {
        this.pressedId = null;
      }
    }

    if (!triggered && this.keyboardNav && this.selectedIndex >= 0 && input.wasActionPressed('confirm')) {
      const selected = this.buttons[this.selectedIndex];
      if (selected && typeof selected.onClick === 'function') {
        selected.onClick();
        triggered = true;
      }
    }

    return { hasHover: this.hoveredId !== null, triggered };
  }

  render(renderer, time = 0) {
    for (let i = 0; i < this.buttons.length; i += 1) {
      const btn = this.buttons[i];
      renderer.drawButton(btn, {
        selected: this.keyboardNav && i === this.selectedIndex,
        hovered: btn.id === this.hoveredId,
        pressed: btn.id === this.pressedId,
        time,
      });
    }
  }
}

/**
 * Base class for all game states.
 */
class BaseState {
  constructor(name) {
    this.name = name;
  }

  onEnter(/* game, payload */) {}
  onExit(/* game, nextStateName */) {}
  update(/* game, dt */) {}
  render(/* game, renderer, alpha */) {}
}

/**
 * Finite state machine enforcing ALLOWED_TRANSITIONS and lifecycle hooks.
 */
class StateManager {
  constructor({ game, allowedTransitions = ALLOWED_TRANSITIONS, onTransition = null } = {}) {
    this.game = game;
    this.allowedTransitions = allowedTransitions;
    this.onTransition = onTransition;
    this.states = new Map();
    this.current = null;
    this.previousName = null;
    this.history = [];
  }

  register(state) {
    if (!state || !state.name) {
      throw new Error('State must have a valid name.');
    }
    this.states.set(state.name, state);
    return this;
  }

  get currentName() {
    return this.current ? this.current.name : null;
  }

  getState(name) {
    return this.states.get(name) || null;
  }

  canTransitionTo(targetName) {
    if (!this.states.has(targetName)) return false;
    if (!this.current) return true;
    const allowed = this.allowedTransitions[this.current.name];
    return Array.isArray(allowed) && allowed.includes(targetName);
  }

  goTo(targetName, payload = undefined) {
    if (!this.states.has(targetName)) {
      console.error(`Unknown state: "${targetName}"`);
      return false;
    }

    const fromName = this.current ? this.current.name : null;
    if (fromName !== null && !this.canTransitionTo(targetName)) {
      console.warn(`Disallowed state transition: "${fromName}" -> "${targetName}"`);
      return false;
    }

    const nextState = this.states.get(targetName);
    if (this.current) {
      this.current.onExit(this.game, targetName);
    }

    this.previousName = fromName;
    this.current = nextState;

    const record = { from: fromName, to: targetName, payload: payload ?? null };
    this.history.push(record);
    if (this.game && this.game.state) {
      this.game.state.phase = targetName;
      this.game.state.lastTransition = record;
    }
    if (this.game && this.game.input) {
      this.game.input.clearEdgeEvents();
    }
    if (this.game && typeof this.game.setCursor === 'function') {
      this.game.setCursor('default');
    }

    nextState.onEnter(this.game, payload);

    if (typeof this.onTransition === 'function') {
      this.onTransition(record);
    }
    return true;
  }

  update(dt) {
    if (this.current) {
      this.current.update(this.game, dt);
    }
  }

  render(renderer, alpha) {
    if (this.current) {
      this.current.render(this.game, renderer, alpha);
    }
  }
}

/**
 * Loading state: progresses through initialization steps then transitions to Menu.
 */
class LoadingState extends BaseState {
  constructor() {
    super(STATES.LOADING);
    this.timer = 0;
    this.steps = [
      'Initializing viewport',
      'Preparing input system',
      'Setting up renderer',
      'Registering game states',
    ];
  }

  onEnter(game) {
    this.timer = 0;
    game.state.loadingProgress = 0;
  }

  update(game, dt) {
    const duration = Math.max(0.05, game.config.loadingDuration);
    this.timer += dt;
    game.state.loadingProgress = Math.min(1, this.timer / duration);

    if (this.timer >= duration) {
      game.stateManager.goTo(STATES.MENU);
    }
  }

  render(game, renderer) {
    const { virtualWidth, virtualHeight, colors } = game.config;
    const progress = game.state.loadingProgress;
    const cx = virtualWidth / 2;
    const cy = virtualHeight / 2;

    renderer.drawBackground(game.state.elapsedTime);
    renderer.drawText('LOADING', cx, cy - 56, {
      size: 32,
      weight: '700',
      color: colors.textPrimary,
      align: 'center',
      baseline: 'middle',
    });

    const stepIndex = Math.min(this.steps.length - 1, Math.floor(progress * this.steps.length));
    renderer.drawText(this.steps[stepIndex], cx, cy - 16, {
      size: 15,
      mono: true,
      color: colors.textMuted,
      align: 'center',
      baseline: 'middle',
    });

    const barWidth = 420;
    renderer.drawProgressBar(cx - barWidth / 2, cy + 16, barWidth, 16, progress);

    renderer.drawText(`${Math.round(progress * 100)}%`, cx, cy + 52, {
      size: 14,
      mono: true,
      color: colors.accent,
      align: 'center',
      baseline: 'middle',
    });
  }
}

/**
 * Premium volcanic-industrial main menu with metallic UI, glowing buttons,
 * rising embers, subtle parallax, and developer attribution.
 */
class MenuState extends BaseState {
  constructor() {
    super(STATES.MENU);
    this.buttonGroup = null;
    this.embers = null;
    this.enterProgress = 0;
    this.parallaxX = 0;
    this.parallaxY = 0;
  }

  onEnter(game) {
    const { virtualWidth, virtualHeight } = game.config;
    const btnW = 336;
    const btnH = 56;
    const btnX = virtualWidth / 2 - btnW / 2;
    const startY = virtualHeight / 2 - 42;
    const gap = 16;

    this.enterProgress = 0;
    this.parallaxX = 0;
    this.parallaxY = 0;
    this.embers = new EmberSystem(virtualWidth, virtualHeight, {
      emberCount: 64,
      smokeCount: 14,
    });

    this.buttonGroup = new UIButtonGroup([
      {
        id: 'play',
        label: 'PLAY',
        variant: 'primary',
        x: btnX,
        y: startY,
        w: btnW,
        h: btnH,
        cut: 13,
        fontSize: 20,
        onClick: () => game.stateManager.goTo(STATES.PLAYING, { restart: true }),
      },
      {
        id: 'instructions',
        label: 'INSTRUCTIONS',
        x: btnX,
        y: startY + (btnH + gap),
        w: btnW,
        h: btnH,
        cut: 13,
        fontSize: 17,
        onClick: () => game.stateManager.goTo(STATES.INSTRUCTIONS),
      },
      {
        id: 'credits',
        label: 'CREDITS',
        x: btnX,
        y: startY + (btnH + gap) * 2,
        w: btnW,
        h: btnH,
        cut: 13,
        fontSize: 17,
        onClick: () => game.stateManager.goTo(STATES.CREDITS),
      },
    ]);
  }

  update(game, dt) {
    const time = game.state.elapsedTime;
    this.enterProgress = Math.min(1, this.enterProgress + dt / 0.65);

    if (this.embers) {
      this.embers.update(dt, time);
    }

    // Smooth pointer parallax
    let targetPx = 0;
    let targetPy = 0;
    if (game.input.pointer.inside) {
      const { virtualWidth, virtualHeight } = game.config;
      targetPx = -((game.input.pointer.x / virtualWidth) - 0.5) * 18;
      targetPy = -((game.input.pointer.y / virtualHeight) - 0.5) * 10;
    }
    const lerp = Math.min(1, dt * 5);
    this.parallaxX += (targetPx - this.parallaxX) * lerp;
    this.parallaxY += (targetPy - this.parallaxY) * lerp;

    if (!this.buttonGroup) return;
    const { hasHover, triggered } = this.buttonGroup.update(game.input);
    if (!triggered && game.stateManager.current === this) {
      game.setCursor(hasHover ? 'pointer' : 'default');
    }
  }

  render(game, renderer) {
    const { virtualWidth, virtualHeight, colors, title, subtitle, developer } = game.config;
    const ctx = renderer.ctx;
    const t = game.state.elapsedTime;
    const cx = virtualWidth / 2;
    const ease = 1 - Math.pow(1 - this.enterProgress, 3);
    const slideOffset = (1 - ease) * 22;
    const pulse = 0.5 + 0.5 * Math.sin(t * 2.4);

    // Layered volcanic industrial scene
    renderer.drawBackground(t, this.parallaxX, this.parallaxY);
    if (this.embers) {
      renderer.drawSmokeLayer(this.embers.smoke);
      renderer.drawEmbers(this.embers.embers, t, false);
    }

    ctx.save();
    ctx.globalAlpha = ease;

    // Top metallic status tag
    const badgeW = 246;
    const badgeH = 28;
    const badgeY = 82 - slideOffset * 0.4;
    renderer.drawMetallicPlate(cx - badgeW / 2, badgeY, badgeW, badgeH, {
      cut: 8,
      stroke: '#6e4e3a',
      innerStroke: 'rgba(255, 138, 61, 0.3)',
      rivets: false,
      glowColor: 'rgba(255, 110, 24, 0.25)',
      glowBlur: 12,
    });
    // Pulsing forge status LED
    ctx.save();
    ctx.shadowColor = colors.accent;
    ctx.shadowBlur = 8 + pulse * 6;
    ctx.fillStyle = colors.accentHover;
    ctx.beginPath();
    ctx.arc(cx - badgeW / 2 + 20, badgeY + badgeH / 2, 3.6, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    renderer.drawText('FORGE SYSTEM ONLINE', cx + 8, badgeY + badgeH / 2, {
      size: 11,
      weight: '700',
      mono: true,
      color: '#f2ccb0',
      align: 'center',
      baseline: 'middle',
    });

    // Forged metallic title lockup
    const titleY = 170 - slideOffset * 0.55;
    // Soft ambient magma halo behind title
    const titleHalo = ctx.createRadialGradient(cx, titleY + 12, 18, cx, titleY + 12, 300);
    titleHalo.addColorStop(0, `rgba(255, 114, 28, ${0.24 + pulse * 0.1})`);
    titleHalo.addColorStop(0.55, 'rgba(184, 41, 8, 0.08)');
    titleHalo.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = titleHalo;
    ctx.fillRect(cx - 320, titleY - 80, 640, 180);

    renderer.drawGlowingText(title || 'OBSIDIAN', cx, titleY, {
      size: 82,
      weight: '900',
      topColor: '#fff9eb',
      midColor: '#ded4ca',
      lowColor: '#9c8b7f',
      bottomColor: '#ff8a2b',
      glowColor: colors.accent,
      glowBlur: 24 + pulse * 14,
      strokeColor: '#3a2216',
      strokeWidth: 1.5,
      shadowOffsetY: 6,
    });

    // Subtitle with side steel rails
    const subY = 232 - slideOffset * 0.45;
    renderer.drawText(subtitle || 'BIMETALLIC • INDUSTRIAL EDITION', cx, subY, {
      size: 14,
      weight: '700',
      mono: true,
      color: colors.accentHover,
      align: 'center',
      baseline: 'middle',
    });

    // Animated molten energy divider bar under title
    const lineW = 460;
    const lineX = cx - lineW / 2;
    const lineY = 262 - slideOffset * 0.35;
    renderer.drawDivider(lineX, lineY, lineW, 'rgba(255, 122, 34, 0.55)');
    // Traveling spark flare along divider
    const sparkPos = ((t * 0.38) % 1);
    const sparkX = lineX + sparkPos * lineW;
    ctx.save();
    ctx.shadowColor = colors.accent;
    ctx.shadowBlur = 14;
    ctx.fillStyle = colors.accentCore;
    ctx.beginPath();
    ctx.arc(sparkX, lineY, 2.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // Metallic Command Console housing the 3 glowing buttons
    const consoleW = 436;
    const consoleH = 264;
    const consoleX = cx - consoleW / 2;
    const consoleY = virtualHeight / 2 - 72 + slideOffset * 0.65;

    renderer.drawMetallicPlate(consoleX, consoleY, consoleW, consoleH, {
      cut: 22,
      stroke: '#6c5a52',
      innerStroke: 'rgba(255, 130, 42, 0.3)',
      glowColor: `rgba(255, 96, 20, ${0.22 + pulse * 0.08})`,
      glowBlur: 34,
      bottomHeat: 'rgba(255, 102, 24, 0.2)',
    });

    // Console corner hazard accent bars
    renderer.drawHazardStripeBar(consoleX + 34, consoleY + 6, 72, 6, 8);
    renderer.drawHazardStripeBar(consoleX + consoleW - 106, consoleY + 6, 72, 6, 8);

    // Side industrial heat vents on console housing
    for (let v = 0; v < 5; v += 1) {
      const vy = consoleY + 90 + v * 18;
      ctx.fillStyle = 'rgba(10, 9, 11, 0.9)';
      ctx.fillRect(consoleX + 16, vy, 14, 7);
      ctx.fillRect(consoleX + consoleW - 30, vy, 14, 7);
      ctx.fillStyle = `rgba(255, 108, 28, ${0.25 + pulse * 0.22})`;
      ctx.fillRect(consoleX + 18, vy + 2, 10, 3);
      ctx.fillRect(consoleX + consoleW - 28, vy + 2, 10, 3);
    }

    // Offset buttons softly during entrance animation
    ctx.save();
    ctx.translate(0, slideOffset * 0.65);
    if (this.buttonGroup) {
      this.buttonGroup.render(renderer, t);
    }
    ctx.restore();

    // Navigation hint
    renderer.drawText('W / S  or  ↑ / ↓  to select   •   ENTER / CLICK  to confirm', cx, consoleY + consoleH + 26, {
      size: 12,
      mono: true,
      color: 'rgba(196, 180, 166, 0.62)',
      align: 'center',
      baseline: 'middle',
    });

    // Developer attribution steel plaque
    const devText = `Developed by ${developer || 'sasivarnan'}`;
    const devW = 310;
    const devH = 38;
    const devX = cx - devW / 2;
    const devY = virtualHeight - 76;

    renderer.drawMetallicPlate(devX, devY, devW, devH, {
      cut: 10,
      stroke: '#70513c',
      innerStroke: 'rgba(255, 140, 56, 0.28)',
      rivets: true,
      rivetRadius: 2.1,
      glowColor: 'rgba(255, 104, 24, 0.2)',
      glowBlur: 14,
    });

    // Flanking molten diamond accents
    ctx.save();
    ctx.shadowColor = colors.accent;
    ctx.shadowBlur = 8 + pulse * 5;
    ctx.fillStyle = colors.accentHover;
    const drawDiamond = (dx, dy, r) => {
      ctx.beginPath();
      ctx.moveTo(dx, dy - r);
      ctx.lineTo(dx + r, dy);
      ctx.lineTo(dx, dy + r);
      ctx.lineTo(dx - r, dy);
      ctx.closePath();
      ctx.fill();
    };
    drawDiamond(devX + 26, devY + devH / 2, 4);
    drawDiamond(devX + devW - 26, devY + devH / 2, 4);
    ctx.restore();

    renderer.drawText(devText, cx, devY + devH / 2, {
      size: 14,
      weight: '700',
      color: '#ffe8c9',
      align: 'center',
      baseline: 'middle',
    });

    ctx.restore();

    // Foreground bright embers drifting across the menu console
    if (this.embers) {
      renderer.drawEmbers(this.embers.embers, t, true);
    }
  }
}

/**
 * Instructions screen detailing controls and navigation shortcuts.
 */
class InstructionsState extends BaseState {
  constructor() {
    super(STATES.INSTRUCTIONS);
    this.buttonGroup = null;
    this.rows = [
      ['W / S  or  ↑ / ↓', 'Navigate menu options'],
      ['Enter  or  Space', 'Confirm selected button'],
      ['P  or  Escape', 'Pause / resume active session'],
      ['Escape  or  Backspace', 'Return to main menu'],
      ['Mouse / Touch', 'Hover and click buttons'],
    ];
  }

  onEnter(game) {
    const { virtualWidth, virtualHeight } = game.config;
    const btnW = 240;
    const btnH = 48;

    this.buttonGroup = new UIButtonGroup([
      {
        id: 'back',
        label: 'Back to Menu',
        x: virtualWidth / 2 - btnW / 2,
        y: virtualHeight / 2 + 150,
        w: btnW,
        h: btnH,
        onClick: () => game.stateManager.goTo(STATES.MENU),
      },
    ]);
  }

  update(game) {
    if (game.input.wasActionPressed('back')) {
      game.stateManager.goTo(STATES.MENU);
      return;
    }
    if (this.buttonGroup) {
      const { hasHover, triggered } = this.buttonGroup.update(game.input);
      if (!triggered && game.stateManager.current === this) {
        game.setCursor(hasHover ? 'pointer' : 'default');
      }
    }
  }

  render(game, renderer) {
    const { virtualWidth, virtualHeight, colors } = game.config;
    const cx = virtualWidth / 2;
    const panelW = 680;
    const panelH = 460;
    const panelX = cx - panelW / 2;
    const panelY = virtualHeight / 2 - panelH / 2;

    renderer.drawBackground(game.state.elapsedTime);
    renderer.drawPanel(panelX, panelY, panelW, panelH);

    renderer.drawText('INSTRUCTIONS', cx, panelY + 52, {
      size: 30,
      weight: '700',
      color: colors.textPrimary,
      align: 'center',
      baseline: 'middle',
    });

    renderer.drawDivider(panelX + 48, panelY + 90, panelW - 96);

    const startY = panelY + 132;
    const rowStep = 46;
    for (let i = 0; i < this.rows.length; i += 1) {
      const [keyLabel, description] = this.rows[i];
      const y = startY + i * rowStep;
      renderer.drawText(keyLabel, panelX + 64, y, {
        size: 15,
        mono: true,
        color: colors.accent,
        align: 'left',
        baseline: 'middle',
      });
      renderer.drawText(description, panelX + panelW - 64, y, {
        size: 16,
        color: colors.textSecondary,
        align: 'right',
        baseline: 'middle',
      });
    }

    if (this.buttonGroup) {
      this.buttonGroup.render(renderer, game.state.elapsedTime);
    }
  }
}

/**
 * Credits screen listing core architecture and contributors.
 */
class CreditsState extends BaseState {
  constructor() {
    super(STATES.CREDITS);
    this.buttonGroup = null;
    this.entries = [
      ['Developed By', 'sasivarnan'],
      ['Core Architecture', 'Volcanic Industrial Canvas Framework'],
      ['Rendering System', 'DPR-Aware 2D Metallic & Glow Primitives'],
      ['Input System', 'Keyboard, Action Map & Pointer Manager'],
      ['State Machine', 'Guarded Finite State Transitions'],
    ];
  }

  onEnter(game) {
    const { virtualWidth, virtualHeight } = game.config;
    const btnW = 240;
    const btnH = 48;

    this.buttonGroup = new UIButtonGroup([
      {
        id: 'back',
        label: 'Back to Menu',
        x: virtualWidth / 2 - btnW / 2,
        y: virtualHeight / 2 + 150,
        w: btnW,
        h: btnH,
        onClick: () => game.stateManager.goTo(STATES.MENU),
      },
    ]);
  }

  update(game) {
    if (game.input.wasActionPressed('back')) {
      game.stateManager.goTo(STATES.MENU);
      return;
    }
    if (this.buttonGroup) {
      const { hasHover, triggered } = this.buttonGroup.update(game.input);
      if (!triggered && game.stateManager.current === this) {
        game.setCursor(hasHover ? 'pointer' : 'default');
      }
    }
  }

  render(game, renderer) {
    const { virtualWidth, virtualHeight, colors } = game.config;
    const cx = virtualWidth / 2;
    const panelW = 680;
    const panelH = 460;
    const panelX = cx - panelW / 2;
    const panelY = virtualHeight / 2 - panelH / 2;

    renderer.drawBackground(game.state.elapsedTime);
    renderer.drawPanel(panelX, panelY, panelW, panelH);

    renderer.drawText('CREDITS', cx, panelY + 52, {
      size: 30,
      weight: '700',
      color: colors.textPrimary,
      align: 'center',
      baseline: 'middle',
    });

    renderer.drawDivider(panelX + 48, panelY + 90, panelW - 96);

    const startY = panelY + 132;
    const rowStep = 46;
    for (let i = 0; i < this.entries.length; i += 1) {
      const [role, value] = this.entries[i];
      const y = startY + i * rowStep;
      renderer.drawText(role, panelX + 64, y, {
        size: 15,
        weight: '600',
        color: colors.textMuted,
        align: 'left',
        baseline: 'middle',
      });
      renderer.drawText(value, panelX + panelW - 64, y, {
        size: 16,
        color: colors.textPrimary,
        align: 'right',
        baseline: 'middle',
      });
    }

    if (this.buttonGroup) {
      this.buttonGroup.render(renderer, game.state.elapsedTime);
    }
  }
}

/**
 * Active playing state placeholder. Tracks live session time and supports pausing.
 */
class PlayingState extends BaseState {
  constructor() {
    super(STATES.PLAYING);
    this.buttonGroup = null;
  }

  onEnter(game, payload) {
    const shouldReset =
      (payload && payload.restart === true) ||
      game.stateManager.previousName !== STATES.PAUSE;

    if (shouldReset) {
      game.state.resetSession();
    }

    const { virtualWidth } = game.config;
    this.buttonGroup = new UIButtonGroup(
      [
        {
          id: 'pause',
          label: 'Pause',
          x: virtualWidth - 138,
          y: 20,
          w: 114,
          h: 40,
          fontSize: 15,
          showAccentBar: false,
          onClick: () => game.stateManager.goTo(STATES.PAUSE),
        },
      ],
      { keyboardNav: false }
    );
  }

  update(game, dt) {
    if (game.input.wasActionPressed('pause')) {
      game.stateManager.goTo(STATES.PAUSE);
      return;
    }

    game.state.sessionTime += dt;
    game.state.sessionFrames += 1;

    if (this.buttonGroup) {
      const { hasHover, triggered } = this.buttonGroup.update(game.input);
      if (!triggered && game.stateManager.current === this) {
        game.setCursor(hasHover ? 'pointer' : 'default');
      }
    }
  }

  renderScene(game, renderer) {
    const { virtualWidth, virtualHeight, colors } = game.config;
    const cx = virtualWidth / 2;
    const cy = virtualHeight / 2;
    const pulse = 0.5 + 0.5 * Math.sin(game.state.sessionTime * 4);

    renderer.drawBackground(game.state.sessionTime);

    renderer.drawRoundedRect(cx - 240, cy - 110, 480, 220, 18, {
      fill: 'rgba(19, 26, 38, 0.78)',
      stroke: colors.panelBorder,
      lineWidth: 1.5,
    });

    renderer.drawText('PLAYING STATE', cx, cy - 42, {
      size: 32,
      weight: '700',
      color: colors.textPrimary,
      align: 'center',
      baseline: 'middle',
    });

    renderer.drawText('Placeholder stage — no gameplay implemented yet', cx, cy, {
      size: 15,
      color: colors.textSecondary,
      align: 'center',
      baseline: 'middle',
    });

    renderer.drawRoundedRect(cx - 88, cy + 34, 176, 34, 17, {
      fill: `rgba(52, 211, 153, ${0.12 + pulse * 0.1})`,
      stroke: colors.success,
      lineWidth: 1.2,
    });

    renderer.drawText(
      `TIME ${game.state.sessionTime.toFixed(1)}s`,
      cx,
      cy + 51,
      {
        size: 14,
        mono: true,
        weight: '600',
        color: colors.success,
        align: 'center',
        baseline: 'middle',
      }
    );

    renderer.drawText(
      `Session #${game.state.sessionCount}  •  Press P or Esc to pause`,
      24,
      24,
      {
        size: 14,
        mono: true,
        color: colors.textSecondary,
        align: 'left',
        baseline: 'top',
      }
    );
  }

  render(game, renderer) {
    this.renderScene(game, renderer);
    if (this.buttonGroup) {
      this.buttonGroup.render(renderer, game.state.elapsedTime);
    }
  }
}

/**
 * Pause overlay state. Renders the frozen PlayingScene underneath a modal menu.
 */
class PauseState extends BaseState {
  constructor() {
    super(STATES.PAUSE);
    this.buttonGroup = null;
  }

  onEnter(game) {
    const { virtualWidth, virtualHeight } = game.config;
    const btnW = 240;
    const btnH = 48;
    const btnX = virtualWidth / 2 - btnW / 2;
    const startY = virtualHeight / 2 - 44;
    const gap = 14;

    this.buttonGroup = new UIButtonGroup([
      {
        id: 'resume',
        label: 'Resume',
        x: btnX,
        y: startY,
        w: btnW,
        h: btnH,
        onClick: () => game.stateManager.goTo(STATES.PLAYING),
      },
      {
        id: 'restart',
        label: 'Restart',
        x: btnX,
        y: startY + (btnH + gap),
        w: btnW,
        h: btnH,
        onClick: () => game.stateManager.goTo(STATES.PLAYING, { restart: true }),
      },
      {
        id: 'menu',
        label: 'Main Menu',
        x: btnX,
        y: startY + (btnH + gap) * 2,
        w: btnW,
        h: btnH,
        onClick: () => game.stateManager.goTo(STATES.MENU),
      },
    ]);
  }

  update(game) {
    if (game.input.wasActionPressed('pause')) {
      game.stateManager.goTo(STATES.PLAYING);
      return;
    }
    if (this.buttonGroup) {
      const { hasHover, triggered } = this.buttonGroup.update(game.input);
      if (!triggered && game.stateManager.current === this) {
        game.setCursor(hasHover ? 'pointer' : 'default');
      }
    }
  }

  render(game, renderer) {
    const { virtualWidth, virtualHeight, colors } = game.config;
    const cx = virtualWidth / 2;
    const cy = virtualHeight / 2;
    const playingState = game.stateManager.getState(STATES.PLAYING);

    if (playingState && typeof playingState.renderScene === 'function') {
      playingState.renderScene(game, renderer);
    } else {
      renderer.drawBackground(game.state.sessionTime);
    }

    renderer.drawOverlay();

    const panelW = 360;
    const panelH = 310;
    renderer.drawPanel(cx - panelW / 2, cy - panelH / 2, panelW, panelH);

    renderer.drawText('PAUSED', cx, cy - 102, {
      size: 32,
      weight: '700',
      color: colors.textPrimary,
      align: 'center',
      baseline: 'middle',
    });

    renderer.drawDivider(cx - 120, cy - 68, 240);

    if (this.buttonGroup) {
      this.buttonGroup.render(renderer, game.state.elapsedTime);
    }
  }
}

/**
 * Fixed-timestep game loop driven by requestAnimationFrame.
 */
class GameLoop {
  constructor({ fixedTimeStep, maxFrameDelta, onUpdate, onRender, onFpsUpdate }) {
    this.fixedTimeStep = fixedTimeStep;
    this.maxFrameDelta = maxFrameDelta;
    this.onUpdate = onUpdate;
    this.onRender = onRender;
    this.onFpsUpdate = onFpsUpdate;

    this.rafId = null;
    this.isRunning = false;
    this.lastTimestamp = 0;
    this.accumulator = 0;

    this.fpsTimer = 0;
    this.fpsFrames = 0;

    this.tickBound = (timestamp) => this.tick(timestamp);
  }

  start() {
    if (this.isRunning) return;
    this.isRunning = true;
    this.lastTimestamp = performance.now();
    this.accumulator = 0;
    this.rafId = requestAnimationFrame(this.tickBound);
  }

  stop() {
    if (!this.isRunning) return;
    this.isRunning = false;
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }

  resetClock() {
    this.lastTimestamp = performance.now();
    this.accumulator = 0;
  }

  tick(timestamp) {
    if (!this.isRunning) return;

    const rawDelta = (timestamp - this.lastTimestamp) / 1000;
    this.lastTimestamp = timestamp;
    const clampedDelta = Math.min(Math.max(rawDelta, 0), this.maxFrameDelta);

    this.accumulator += clampedDelta;

    while (this.accumulator >= this.fixedTimeStep) {
      this.onUpdate(this.fixedTimeStep);
      this.accumulator -= this.fixedTimeStep;
    }

    const alpha = this.accumulator / this.fixedTimeStep;
    this.onRender(alpha);

    this.fpsFrames += 1;
    this.fpsTimer += rawDelta;
    if (this.fpsTimer >= 0.5) {
      const fps = this.fpsFrames / this.fpsTimer;
      this.fpsFrames = 0;
      this.fpsTimer = 0;
      if (this.onFpsUpdate) {
        this.onFpsUpdate(fps);
      }
    }

    this.rafId = requestAnimationFrame(this.tickBound);
  }
}

/**
 * Top-level game orchestrator wiring viewport, input, renderer, loop, and states.
 */
class Game {
  constructor(canvas, container, config = CONFIG) {
    this.canvas = canvas;
    this.container = container;
    this.config = config;
    this.state = new GameState();
    this.viewport = new Viewport(canvas, container, config);
    this.input = new InputSystem({
      keyboardTarget: window,
      pointerTarget: canvas,
      viewport: this.viewport,
      actions: DEFAULT_ACTIONS,
    });
    this.renderer = new Renderer(canvas, this.viewport, config);
    this.stateManager = new StateManager({ game: this });

    this.registerDefaultStates();

    this.loop = new GameLoop({
      fixedTimeStep: config.fixedTimeStep,
      maxFrameDelta: config.maxFrameDelta,
      onUpdate: (dt) => this.update(dt),
      onRender: (alpha) => this.render(alpha),
      onFpsUpdate: (fps) => {
        this.state.fps = fps;
      },
    });

    this.onVisibilityChangeBound = () => this.handleVisibilityChange();
    this.initialized = false;
  }

  registerDefaultStates() {
    this.stateManager
      .register(new LoadingState())
      .register(new MenuState())
      .register(new InstructionsState())
      .register(new CreditsState())
      .register(new PlayingState())
      .register(new PauseState());
  }

  setCursor(cursorStyle) {
    if (this.canvas && this.canvas.style) {
      this.canvas.style.cursor = cursorStyle;
    }
  }

  init() {
    if (this.initialized) return;
    this.viewport.attach();
    this.input.attach();
    document.addEventListener('visibilitychange', this.onVisibilityChangeBound);
    this.stateManager.goTo(STATES.LOADING);
    this.initialized = true;
  }

  start() {
    this.init();
    this.loop.start();
  }

  stop() {
    this.loop.stop();
  }

  destroy() {
    this.stop();
    document.removeEventListener('visibilitychange', this.onVisibilityChangeBound);
    this.input.detach();
    this.viewport.detach();
    this.setCursor('default');
    this.initialized = false;
  }

  handleVisibilityChange() {
    if (document.hidden) {
      this.input.clear();
      if (this.stateManager.currentName === STATES.PLAYING) {
        this.stateManager.goTo(STATES.PAUSE);
      }
      this.loop.resetClock();
    } else {
      this.loop.resetClock();
    }
  }

  update(dt) {
    this.state.elapsedTime += dt;
    this.state.frameCount += 1;
    this.stateManager.update(dt);
    this.input.endFrame();
  }

  render(alpha) {
    this.renderer.beginFrame();
    this.stateManager.render(this.renderer, alpha);
    this.renderer.drawDebugHud(this.state, this.stateManager.currentName || 'none');
    this.renderer.endFrame();
  }
}

if (typeof document !== 'undefined') {
  document.addEventListener('DOMContentLoaded', () => {
    const container = document.getElementById('game-container');
    const canvas = document.getElementById('game-canvas');

    if (!container || !canvas) {
      console.error('Required game DOM elements (#game-container, #game-canvas) are missing.');
      return;
    }

    const game = new Game(canvas, container, CONFIG);
    window.game = game;
    game.start();
  });
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    CONFIG,
    STATES,
    ALLOWED_TRANSITIONS,
    DEFAULT_ACTIONS,
    GameState,
    InputSystem,
    Renderer,
    UIButtonGroup,
    BaseState,
    StateManager,
    LoadingState,
    MenuState,
    InstructionsState,
    CreditsState,
    PlayingState,
    PauseState,
    Game,
  };
}
