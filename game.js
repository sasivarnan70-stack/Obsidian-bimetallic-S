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
  colors: Object.freeze({
    background: '#111620',
    backgroundAccent: '#182130',
    frameBorder: '#2a364b',
    grid: 'rgba(148, 163, 184, 0.055)',
    panelBg: 'rgba(19, 26, 38, 0.94)',
    panelBorder: '#334155',
    overlay: 'rgba(7, 10, 16, 0.72)',
    textPrimary: '#e2e8f0',
    textSecondary: '#94a3b8',
    textMuted: '#64748b',
    accent: '#38bdf8',
    accentHover: '#7dd3fc',
    accentSoft: 'rgba(56, 189, 248, 0.16)',
    buttonBg: '#1b2434',
    buttonBgHover: '#243147',
    buttonBgPressed: '#161e2c',
    buttonBorder: '#334155',
    buttonBorderActive: '#38bdf8',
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
 * Reusable 2D rendering system with layered UI and geometry primitives
 * drawn in logical virtual coordinates.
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

  drawBackground(time = 0) {
    const { virtualWidth, virtualHeight, colors } = this.config;
    const ctx = this.ctx;

    const grad = ctx.createRadialGradient(
      virtualWidth / 2,
      virtualHeight * 0.38,
      80,
      virtualWidth / 2,
      virtualHeight / 2,
      virtualWidth * 0.65
    );
    grad.addColorStop(0, colors.backgroundAccent);
    grad.addColorStop(1, colors.background);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, virtualWidth, virtualHeight);

    ctx.strokeStyle = colors.grid;
    ctx.lineWidth = 1;
    const step = 64;
    const offset = (time * 8) % step;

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

    ctx.strokeStyle = colors.frameBorder;
    ctx.lineWidth = 2;
    ctx.strokeRect(1, 1, virtualWidth - 2, virtualHeight - 2);
  }

  drawOverlay(color = this.config.colors.overlay) {
    const { virtualWidth, virtualHeight } = this.config;
    this.ctx.fillStyle = color;
    this.ctx.fillRect(0, 0, virtualWidth, virtualHeight);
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

  drawPanel(x, y, width, height, options = {}) {
    const { colors } = this.config;
    this.drawRoundedRect(x, y, width, height, options.radius ?? 16, {
      fill: options.fill ?? colors.panelBg,
      stroke: options.stroke ?? colors.panelBorder,
      lineWidth: options.lineWidth ?? 1.5,
    });
  }

  drawDivider(x, y, width, color = this.config.colors.panelBorder) {
    const ctx = this.ctx;
    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineWidth = 1;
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

  drawProgressBar(x, y, width, height, progress, options = {}) {
    const { colors } = this.config;
    const clamped = Math.max(0, Math.min(1, progress));
    const radius = options.radius ?? height / 2;

    this.drawRoundedRect(x, y, width, height, radius, {
      fill: options.trackColor ?? 'rgba(15, 23, 42, 0.9)',
      stroke: options.borderColor ?? colors.panelBorder,
      lineWidth: 1,
    });

    if (clamped > 0) {
      const innerWidth = Math.max(height, (width - 4) * clamped);
      this.drawRoundedRect(x + 2, y + 2, Math.min(innerWidth, width - 4), height - 4, Math.max(0, radius - 2), {
        fill: options.fillColor ?? colors.accent,
      });
    }
  }

  drawButton(button, interaction = {}) {
    const { colors } = this.config;
    const { selected = false, hovered = false, pressed = false } = interaction;
    const active = selected || hovered;

    let fill = colors.buttonBg;
    if (pressed) {
      fill = colors.buttonBgPressed;
    } else if (active) {
      fill = colors.buttonBgHover;
    }

    const stroke = active ? colors.buttonBorderActive : colors.buttonBorder;
    const lineWidth = active ? 2 : 1.5;

    this.drawRoundedRect(button.x, button.y, button.w, button.h, button.radius ?? 10, {
      fill,
      stroke,
      lineWidth,
    });

    if (active && button.showAccentBar !== false) {
      this.drawRoundedRect(button.x + 6, button.y + 10, 4, button.h - 20, 2, {
        fill: colors.accent,
      });
    }

    this.drawText(button.label, button.x + button.w / 2, button.y + button.h / 2, {
      size: button.fontSize ?? 18,
      weight: '600',
      color: active ? colors.textPrimary : colors.textSecondary,
      align: 'center',
      baseline: 'middle',
    });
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
    this.drawText(line, 18, this.config.virtualHeight - 28, {
      size: 12,
      mono: true,
      color: colors.textMuted,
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

  render(renderer) {
    for (let i = 0; i < this.buttons.length; i += 1) {
      const btn = this.buttons[i];
      renderer.drawButton(btn, {
        selected: this.keyboardNav && i === this.selectedIndex,
        hovered: btn.id === this.hoveredId,
        pressed: btn.id === this.pressedId,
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
 * Main menu state with Play, Instructions, and Credits navigation.
 */
class MenuState extends BaseState {
  constructor() {
    super(STATES.MENU);
    this.buttonGroup = null;
  }

  onEnter(game) {
    const { virtualWidth, virtualHeight } = game.config;
    const btnW = 280;
    const btnH = 52;
    const btnX = virtualWidth / 2 - btnW / 2;
    const startY = virtualHeight / 2 - 20;
    const gap = 16;

    this.buttonGroup = new UIButtonGroup([
      {
        id: 'play',
        label: 'Play',
        x: btnX,
        y: startY,
        w: btnW,
        h: btnH,
        onClick: () => game.stateManager.goTo(STATES.PLAYING, { restart: true }),
      },
      {
        id: 'instructions',
        label: 'Instructions',
        x: btnX,
        y: startY + (btnH + gap),
        w: btnW,
        h: btnH,
        onClick: () => game.stateManager.goTo(STATES.INSTRUCTIONS),
      },
      {
        id: 'credits',
        label: 'Credits',
        x: btnX,
        y: startY + (btnH + gap) * 2,
        w: btnW,
        h: btnH,
        onClick: () => game.stateManager.goTo(STATES.CREDITS),
      },
    ]);
  }

  update(game) {
    if (!this.buttonGroup) return;
    const { hasHover, triggered } = this.buttonGroup.update(game.input);
    if (!triggered && game.stateManager.current === this) {
      game.setCursor(hasHover ? 'pointer' : 'default');
    }
  }

  render(game, renderer) {
    const { virtualWidth, virtualHeight, colors } = game.config;
    const cx = virtualWidth / 2;

    renderer.drawBackground(game.state.elapsedTime);

    renderer.drawText('CANVAS GAME', cx, virtualHeight / 2 - 148, {
      size: 52,
      weight: '800',
      color: colors.textPrimary,
      align: 'center',
      baseline: 'middle',
    });

    renderer.drawText('HTML5 Framework • State Machine Ready', cx, virtualHeight / 2 - 96, {
      size: 16,
      mono: true,
      color: colors.accent,
      align: 'center',
      baseline: 'middle',
    });

    if (this.buttonGroup) {
      this.buttonGroup.render(renderer);
    }

    renderer.drawText('Use Arrow Keys / W & S + Enter, or Click to navigate', cx, virtualHeight - 66, {
      size: 13,
      color: colors.textMuted,
      align: 'center',
      baseline: 'middle',
    });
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
      this.buttonGroup.render(renderer);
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
      ['Core Architecture', 'Modular HTML5 Canvas Framework'],
      ['Rendering System', 'DPR-Aware 2D Canvas Primitives'],
      ['Input System', 'Keyboard, Action Map & Pointer Manager'],
      ['State Machine', 'Guarded Finite State Transitions'],
      ['Technology', 'Vanilla HTML5 / CSS3 / ES6+'],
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
      this.buttonGroup.render(renderer);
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
      this.buttonGroup.render(renderer);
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
      this.buttonGroup.render(renderer);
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
