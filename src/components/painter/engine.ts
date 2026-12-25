import { REDUCED_MOTION_QUERY, resolvePaused } from "../motion";
import { rgba } from "./color";
import {
  addLantern,
  lanternBounds,
  rescaleLanterns,
  seedLanterns,
  updateLanterns,
  type Lantern,
} from "./lanterns";
import { createLayout, createViewport, type AuroraBand, type Rect, type Viewport } from "./layout";
import { drawLights } from "./lights";
import {
  clonePalette,
  isPaletteSettled,
  lerpPalette,
  PALETTES,
  readThemeColors,
  type ModeId,
  type Palette,
} from "./palettes";
import { drawScene } from "./scene";
import { createSprites, createWeaveTexture } from "./sprites";
import { paintStill } from "./still";
import { paintStrokes, StrokeBudget } from "./strokes";

/*
 * The painter engine: plain TypeScript with no React. It owns the canvases,
 * the frame loop, and every listener and observer. PaintedHero.tsx creates
 * one when it mounts and destroys it when it unmounts. ADR-006 explains why
 * the engine lives outside React.
 */

export interface PainterElements {
  /** The hero section: measured for size, observed for visibility. */
  hero: HTMLElement;
  /** Visible canvas the brushstrokes accumulate on. */
  paint: HTMLCanvasElement;
  /** Visible canvas for the glow layer, cleared every frame. */
  lights: HTMLCanvasElement;
  /** Element that gets the canvas-weave texture as its background. */
  weave: HTMLElement;
}

export interface PainterOptions {
  mode: ModeId;
  /**
   * The visitor's explicit Pause motion choice, or null if they haven't
   * pressed it. When null, prefers-reduced-motion decides.
   */
  userPaused: boolean | null;
  /**
   * Called at most once, if anything throws after setup (a frame, a resize,
   * a button's call, a still being painted). The engine has already
   * destroyed itself by then. A throw during setup isn't reported here:
   * createPainter itself throws.
   */
  onError: (error: unknown) => void;
}

export interface Painter {
  setMode(mode: ModeId): void;
  setUserPaused(paused: boolean | null): void;
  /** Launches a lantern near the left side of the canal. */
  floatLantern(): void;
  /** Launches a lantern where the visitor clicked, if that point is water. */
  lanternAt(clientX: number, clientY: number): void;
  /** Stops the loop and removes every listener and observer. Safe to call twice. */
  destroy(): void;
}

/*
 * While paused, nothing on screen fills in or moves. The frame loop stops,
 * and the canvas only changes all at once:
 *
 * - Still: when the canvas isn't a finished painting (first load, a resize,
 *   a mode change, or a pause during the opening reveal or a mode blend),
 *   a complete still is painted off screen (still.ts) and swapped in.
 * - Local pass: a lantern added while paused. Its small box is repainted
 *   in one go, in the same task as the click.
 *
 * Pausing a finished painting just stops: the last frame stays as it is.
 */

/**
 * Live frames after which the canvas counts as a finished painting: about
 * as many as the opening reveal plus enough normal frames to cover it
 * (~2 s at 60 fps). Pausing sooner than this paints a still.
 */
const FILLED_FRAMES = 110;
/**
 * A local pass paints this many times the usual per-frame stroke density,
 * so one pass covers its small area.
 */
const LOCAL_DENSITY = 60;
/** Opening frames that paint extra, larger strokes to cover the blank canvas quickly. */
const REVEAL_FRAMES = 90;
const RESIZE_DEBOUNCE_MS = 150;

/**
 * Stroke budget ceiling, in proportion to the screen's area: 1800 strokes
 * per frame for a 1440×900 desktop, down to 900 on a phone. Before, it
 * switched on the narrow breakpoint, so a phone in landscape (wider than
 * 700px) got the full desktop ceiling. Slow devices go lower still: the
 * budget backs off whenever painting a frame takes too long (StrokeBudget).
 */
function maxStrokes(view: Viewport): number {
  const cssArea = (view.width * view.height) / (view.dpr * view.dpr);
  const share = cssArea / (1440 * 900);
  return Math.round(Math.min(1800, Math.max(900, 1800 * share)));
}

/**
 * Starts painting into the given elements. Browser only: call it from an
 * effect. Throws if it can't start, for example when the browser can't give
 * us a 2D canvas, and leaves nothing running when it does.
 */
export function createPainter(el: PainterElements, options: PainterOptions): Painter {
  const sceneCanvas = document.createElement("canvas");
  const paintCtx = el.paint.getContext("2d");
  const lightsCtx = el.lights.getContext("2d");
  // willReadFrequently: getImageData runs on this canvas every frame. The
  // hint keeps it in regular memory so reads don't wait on the GPU.
  const sceneCtx = sceneCanvas.getContext("2d", { willReadFrequently: true });
  if (!paintCtx || !lightsCtx || !sceneCtx) throw new Error("Canvas 2D is not available");
  // Grouped after the null check so the functions below see non-null types.
  const ctx = { paint: paintCtx, lights: lightsCtx, scene: sceneCtx };

  const theme = readThemeColors();
  const sprites = createSprites(theme);
  el.weave.style.backgroundImage = `url(${createWeaveTexture()})`;

  // Reduced motion applies from the first frame: read the media query here
  // instead of waiting for React, whose value isn't known until after
  // hydration.
  const reducedMotion = window.matchMedia(REDUCED_MOTION_QUERY);
  let userPaused = options.userPaused;
  let running = !resolvePaused(userPaused, reducedMotion.matches);

  let target = PALETTES[options.mode];
  const palette = clonePalette(target);

  let view = measure();
  let layout = createLayout(view);
  const band: AuroraBand = [];
  let lanterns: Lantern[] = seedLanterns(view);
  const budget = new StrokeBudget(maxStrokes(view));
  /**
   * Whether the visible paint canvas has anything on it. A hero that starts
   * paused leaves it transparent, so the section's dark background shows
   * until the still is swapped in, instead of a flat underpaint first.
   */
  let painted = false;
  sizeCanvases();
  if (running) fillUnderpaint();

  /** Animation time in seconds. Only advances while motion is running. */
  let t = 0;
  /**
   * Full-canvas frames painted since the page loaded. Drives the opening
   * reveal. A resize doesn't reset it, so the reveal never plays twice, and
   * a still counts as a finished reveal.
   */
  let frames = 0;
  /**
   * Full-canvas frames painted since the last resize. Until this reaches
   * FILLED_FRAMES the canvas may still show a stretched copy of the old
   * painting, so pausing then paints a still instead of just stopping.
   */
  let framesSinceResize = 0;
  /** Cancels the still being painted, or null if none is in progress. */
  let still: AbortController | null = null;
  /**
   * Lantern areas (in device pixels) to repaint while paused. They wait
   * here while a still is being painted, and are painted right after it is
   * swapped in.
   */
  let localPasses: Rect[] = [];
  let onScreen = true;
  let tabVisible = document.visibilityState === "visible";
  /** Pending requestAnimationFrame id, or 0 if none is scheduled. */
  let rafId = 0;
  /** Timestamp of the previous frame, or null right after waking from idle. */
  let lastTime: number | null = null;
  let resizeTimer: ReturnType<typeof setTimeout> | undefined;
  let destroyed = false;

  // One AbortController removes every event listener at once on destroy:
  // each addEventListener below passes its `signal`.
  const listeners = new AbortController();
  const { signal } = listeners;

  /**
   * Wraps a function the browser or React calls after setup, so that if it
   * throws, the engine stops for good instead of being woken up to throw
   * again, and the hero hears about it. Error boundaries can't see these
   * errors themselves: they only catch what is thrown while React renders
   * or runs effects, not in animation frames, timers, or event handlers.
   */
  function guard<Args extends unknown[]>(fn: (...args: Args) => void): (...args: Args) => void {
    return (...args) => {
      if (destroyed) return;
      try {
        fn(...args);
      } catch (error) {
        destroy();
        options.onError(error);
      }
    };
  }

  function measure(): Viewport {
    const rect = el.hero.getBoundingClientRect();
    return createViewport(rect.width, rect.height, window.devicePixelRatio);
  }

  /** Applies `view` to the canvases, which clears them. */
  function sizeCanvases(): void {
    // Setting a canvas's width or height clears it and resets its context
    // settings, so lineCap has to be set again afterward.
    el.paint.width = el.lights.width = view.width;
    el.paint.height = el.lights.height = view.height;
    sceneCanvas.width = view.sceneW;
    sceneCanvas.height = view.sceneH;
    ctx.paint.lineCap = "round";
    painted = false;
  }

  /** Lays down the base color the live strokes paint over. */
  function fillUnderpaint(): void {
    ctx.paint.fillStyle = rgba(palette.underpaint);
    ctx.paint.fillRect(0, 0, view.width, view.height);
    painted = true;
  }

  /** A copy of a canvas's current pixels, or null if there's nothing to copy. */
  function copyOf(canvas: HTMLCanvasElement): HTMLCanvasElement | null {
    const copy = document.createElement("canvas");
    copy.width = canvas.width;
    copy.height = canvas.height;
    const copyCtx = copy.getContext("2d");
    if (!copyCtx) return null;
    copyCtx.drawImage(canvas, 0, 0);
    return copy;
  }

  function resize(): void {
    const next = measure();
    // The ResizeObserver also fires once when it starts watching. Skip that
    // call (and any other no-op) so the painting isn't redrawn for nothing.
    if (next.width === view.width && next.height === view.height && next.dpr === view.dpr) {
      return;
    }
    // Resizing a canvas clears it, so copy the painting aside first.
    const old = painted ? copyOf(el.paint) : null;
    const previous = view;
    view = next;
    layout = createLayout(view);
    budget.setMax(maxStrokes(view));
    sizeCanvases();
    if (old) {
      // Stretch the old painting to the new size rather than cropping it.
      // Everything in the scene is placed as a fraction of its width and
      // height (the horizon at 53%, the buildings at the sides), so after
      // stretching, the old painting's horizon and buildings land where the
      // new scene has them. It also matches what the visitor already sees:
      // while the resize is debounced, the browser stretches the old canvas
      // to the new size anyway.
      ctx.paint.imageSmoothingQuality = "high";
      ctx.paint.drawImage(old, 0, 0, view.width, view.height);
      painted = true;
    } else if (running) {
      fillUnderpaint();
    }
    rescaleLanterns(lanterns, previous, view);
    if (lanterns.length === 0) lanterns = seedLanterns(view);
    framesSinceResize = 0;
    if (running) {
      // Normal strokes repaint the stretched brushwork (at normal stroke
      // size, since `frames` isn't reset).
      wake();
    } else {
      // Paused: the stretched copy stays still, with its lights redrawn at
      // the new size, until a still at the new size replaces it.
      if (painted) drawLightLayer();
      startStill();
    }
  }

  /*
   * The frame loop only runs while motion is running and there is somewhere
   * to draw. When the hero is off screen, the tab is hidden, or motion is
   * paused, it stops scheduling frames entirely, and wake() restarts it
   * when something changes.
   */
  function needsFrame(): boolean {
    return running && onScreen && tabVisible;
  }

  /** Restarts the loop if it is idle and there is something to draw. */
  function wake(): void {
    if (destroyed || rafId !== 0 || !needsFrame()) return;
    // The time spent idle shouldn't count as animation time.
    lastTime = null;
    rafId = requestAnimationFrame(onFrame);
  }

  function frame(now: number): void {
    rafId = 0;
    // Time since the previous frame, from requestAnimationFrame's own
    // timestamps only. (Mixing in performance.now() breaks this: a frame's
    // timestamp is when the frame *began*, which can be earlier than the
    // end of the previous frame's work, so dt would come out at or below 0.)
    const elapsedMs = lastTime === null ? 0 : now - lastTime;
    lastTime = now;
    if (!needsFrame()) return;

    // Capped at 50 ms so one slow frame doesn't make everything jump.
    const dt = Math.min(0.05, elapsedMs / 1000);
    t += dt;
    lanterns = updateLanterns(lanterns, view, dt, palette.windowLight > 0.3);
    // Frame-rate independent easing: each frame keeps 0.25^dt of the
    // remaining distance, so after one second 25% remains (75% done),
    // whether that second had 30 frames or 120.
    lerpPalette(palette, target, 1 - Math.pow(0.25, dt));
    paintWholeCanvas();

    // Keep going without wake(), so lastTime carries over to the next frame.
    if (needsFrame()) rafId = requestAnimationFrame(onFrame);
  }
  const onFrame = guard(frame);

  /** Redraws the hidden scene and returns its pixels for the strokes. */
  function renderScene(p: Palette = palette): ImageDataArray {
    drawScene({ ctx: ctx.scene, view, layout, palette: p, sprites, theme, lanterns, t, band });
    return ctx.scene.getImageData(0, 0, view.sceneW, view.sceneH).data;
  }

  function drawLightLayer(): void {
    drawLights({ ctx: ctx.lights, view, layout, palette, sprites, theme, lanterns, t });
  }

  function paintWholeCanvas(): void {
    const pixels = renderScene();
    // `reveal` goes from 1 to 0 over the opening frames: up to 80% more
    // strokes, up to 2.6× larger, to cover the blank canvas quickly.
    const reveal = Math.max(0, 1 - frames / REVEAL_FRAMES);
    const start = performance.now();
    paintStrokes(
      { ctx: ctx.paint, view, layout, band, pixels, t },
      Math.round(budget.count * (1 + reveal * 0.8)),
      1 + reveal * 1.6,
    );
    budget.record(performance.now() - start);
    drawLightLayer();
    frames++;
    framesSinceResize++;
  }

  /**
   * Starts painting a still of the target mode off screen, replacing any
   * still already in progress. The visible canvas doesn't change until the
   * still is complete; then showStill swaps it in.
   */
  function startStill(): void {
    still?.abort();
    const job = new AbortController();
    still = job;
    // The still is painted with the mode's finished palette, not a blend.
    // It gets its own copy so the lights keep matching what's on screen
    // until the swap.
    const stillPalette = clonePalette(target);
    const pixels = renderScene(stillPalette);
    // The scene now includes every current lantern, so earlier local
    // passes are covered by the still.
    localPasses = [];
    void paintStill(
      { view, layout, band: band.slice(), pixels, t },
      job.signal,
    ).then(
      guard((canvas) => {
        if (job.signal.aborted || !canvas) return;
        still = null;
        showStill(canvas, stillPalette);
      }),
      // paintStill is async, so anything it throws, even before its first
      // await, arrives here as a rejection instead of reaching the guard
      // around startStill's caller. Throwing it again inside a guard of its
      // own gives it the same ending as any other painter error.
      guard((error: unknown) => {
        // A still nobody is waiting for can't fail. If the cause is real,
        // the still that replaced it will hit it too, and report it.
        if (job.signal.aborted) return;
        throw error;
      }),
    );
  }

  function cancelStill(): void {
    still?.abort();
    still = null;
  }

  /**
   * Swaps a finished still onto the visible canvas. The paint and the light
   * layer change in the same task, so they appear in the same frame.
   */
  function showStill(canvas: HTMLCanvasElement, stillPalette: Palette): void {
    ctx.paint.drawImage(canvas, 0, 0);
    painted = true;
    lerpPalette(palette, stillPalette, 1);
    // A still is a finished painting: resuming motion shouldn't replay the
    // opening reveal over it, and pausing again shouldn't repaint it.
    frames = Math.max(frames, REVEAL_FRAMES);
    framesSinceResize = Math.max(framesSinceResize, FILLED_FRAMES);
    // Lanterns launched while the still was being painted.
    if (localPasses.length > 0) paintLocalPasses();
    else drawLightLayer();
  }

  /**
   * Paints only the small areas in `localPasses`, in one go. With t frozen,
   * the hidden scene and the light layer redraw exactly as before, apart
   * from what changed in those areas, so nothing else on screen moves.
   */
  function paintLocalPasses(): void {
    const pixels = renderScene();
    const canvasArea = view.width * view.height;
    for (const area of localPasses) {
      // Same stroke density as a normal frame, times LOCAL_DENSITY.
      const share = (area.width * area.height) / canvasArea;
      const count = Math.max(120, Math.round(budget.count * share * LOCAL_DENSITY));
      paintStrokes({ ctx: ctx.paint, view, layout, band, pixels, t, area }, count, 1);
    }
    localPasses = [];
    drawLightLayer();
  }

  /** Converts a scene-pixel box to device pixels, clipped to the canvas. */
  function toDeviceRect(rect: Rect): Rect {
    const kx = view.width / view.sceneW;
    const ky = view.height / view.sceneH;
    const x0 = Math.max(0, rect.x * kx);
    const y0 = Math.max(0, rect.y * ky);
    const x1 = Math.min(view.width, (rect.x + rect.width) * kx);
    const y1 = Math.min(view.height, (rect.y + rect.height) * ky);
    return { x: x0, y: y0, width: Math.max(0, x1 - x0), height: Math.max(0, y1 - y0) };
  }

  function addLocalPass(lantern: Lantern): void {
    const area = toDeviceRect(lanternBounds(lantern, view));
    if (area.width > 0 && area.height > 0) localPasses.push(area);
  }

  /** Recomputes `running` from the visitor's choice and the media query. */
  function updateRunning(): void {
    const next = !resolvePaused(userPaused, reducedMotion.matches);
    if (next === running) return;
    running = next;
    localPasses = [];
    if (running) {
      // Live strokes take over from here. If no still had landed yet, the
      // canvas is blank, so the opening reveal plays as usual.
      cancelStill();
      if (!painted) fillUnderpaint();
      wake();
    } else if (framesSinceResize < FILLED_FRAMES || !isPaletteSettled(palette, target)) {
      // Paused during the opening reveal, partway through a mode blend, or
      // soon after a resize: the canvas isn't finished, so paint a still.
      // Until it's ready, the canvas holds still as it is.
      startStill();
    }
    // Otherwise the canvas is a finished painting: stop right here. The
    // loop sees `running` is false and schedules no more frames.
  }

  function launchLantern(x: number, y: number): void {
    const dropped = addLantern(lanterns, view, x, y);
    if (running) return;
    // Paused: the lantern stays where it is. Paint just its spot, plus the
    // spot of any old lantern that was dropped to make room.
    addLocalPass(lanterns[lanterns.length - 1]);
    if (dropped) addLocalPass(dropped);
    // While a still is being painted, wait for it (see showStill).
    if (!still) paintLocalPasses();
  }

  /**
   * Watches for the device pixel ratio changing, e.g. when the window moves
   * to a screen with a different density. The query matches only the
   * current ratio, so it fires `change` when the ratio changes; then
   * re-measure and watch the new ratio.
   */
  function watchPixelRatio(): void {
    window
      .matchMedia(`(resolution: ${window.devicePixelRatio}dppx)`)
      .addEventListener(
        "change",
        guard(() => {
          resize();
          watchPixelRatio();
        }),
        { once: true, signal },
      );
  }

  const resizeObserver = new ResizeObserver(() => {
    // Debounced: a window drag fires many resizes, and each one stretches
    // the painting (blurring it a little more each time), so wait until the
    // size has stopped changing.
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(guard(resize), RESIZE_DEBOUNCE_MS);
  });
  const intersectionObserver = new IntersectionObserver((entries) => {
    const latest = entries[entries.length - 1];
    if (!latest) return;
    onScreen = latest.isIntersecting;
    wake();
  });

  /** Stops the loop and detaches everything. Safe to call twice. */
  function destroy(): void {
    if (destroyed) return;
    destroyed = true;
    cancelAnimationFrame(rafId);
    rafId = 0;
    cancelStill();
    clearTimeout(resizeTimer);
    listeners.abort();
    resizeObserver.disconnect();
    intersectionObserver.disconnect();
  }

  // From here on, setup attaches things that outlive this call. If a later
  // step throws, the caller never gets a Painter to destroy, so detach them
  // here before passing the error on.
  try {
    resizeObserver.observe(el.hero);
    intersectionObserver.observe(el.hero);
    document.addEventListener(
      "visibilitychange",
      () => {
        tabVisible = document.visibilityState === "visible";
        wake();
      },
      { signal },
    );
    reducedMotion.addEventListener("change", guard(updateRunning), { signal });
    watchPixelRatio();
    // A hero that starts paused (e.g. reduced motion) begins with a still.
    if (running) wake();
    else startStill();
  } catch (error) {
    destroy();
    throw error;
  }

  return {
    setMode: guard((mode) => {
      if (PALETTES[mode] === target) return;
      target = PALETTES[mode];
      // While running, the palette blends as the animation plays. While
      // paused, the whole canvas is out of date, so paint a new still.
      if (running) wake();
      else startStill();
    }),
    setUserPaused: guard((paused) => {
      userPaused = paused;
      updateRunning();
    }),
    floatLantern: guard(() => {
      const { sceneW: SW, sceneH: SH, horizon: hy } = view;
      launchLantern(SW * (0.05 + Math.random() * 0.2), hy + (SH - hy) * (0.2 + Math.random() * 0.55));
    }),
    lanternAt: guard((clientX, clientY) => {
      const rect = el.hero.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) return;
      // Page coordinates to scene pixels.
      const sx = ((clientX - rect.left) / rect.width) * view.sceneW;
      const sy = ((clientY - rect.top) / rect.height) * view.sceneH;
      if (sy > view.horizon + 2) launchLantern(sx, sy);
    }),
    destroy,
  };
}
