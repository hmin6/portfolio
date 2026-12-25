"use client";

import { useEffect, useEffectEvent, useRef, useState, type RefObject } from "react";
import { createPainter, type Painter } from "./engine";
import type { ModeId } from "./palettes";

interface PaintingProps {
  /** The hero section: the engine measures it and watches its visibility. */
  heroRef: RefObject<HTMLElement | null>;
  /** Filled with the running engine, so the hero can launch lanterns. Null when there is none. */
  painterRef: RefObject<Painter | null>;
  mode: ModeId;
  /** The visitor's explicit Pause motion choice, or null until they press it. */
  userPaused: boolean | null;
  /** Text alternative for the painting. */
  description: string;
}

/**
 * The canvases and the engine that paints them (engine.ts). Kept apart from
 * the hero's text and links, and wrapped in PaintingBoundary, so an error in
 * the painter can only take away the painting.
 */
export default function Painting({ heroRef, painterRef, mode, userPaused, description }: PaintingProps) {
  const paintRef = useRef<HTMLCanvasElement>(null);
  const lightsRef = useRef<HTMLCanvasElement>(null);
  const weaveRef = useRef<HTMLDivElement>(null);

  /*
   * Errors reach PaintingBoundary in two ways. A throw during setup happens
   * inside the effect below, where React catches it itself. A throw later,
   * in an animation frame or a timer, is outside React, so the engine
   * reports it, it's stored here, and rendering throws it again where the
   * boundary can catch it. (In an object, since any value can be thrown,
   * even null.)
   */
  const [failure, setFailure] = useState<{ error: unknown } | null>(null);
  if (failure) throw failure.error;

  // An Effect Event reads the latest mode and pause choice when the effect
  // below runs, without making them dependencies. Otherwise the engine
  // would be torn down and rebuilt on every button press.
  const getStartOptions = useEffectEvent(() => ({ mode, userPaused }));

  // Create the engine on mount; destroy it on unmount. This also runs when
  // Next hides the page during navigation (Cache Components uses React's
  // <Activity>, which runs effect cleanup on hide and the effect again on
  // show), in Strict Mode's mount-unmount-mount check in development, and
  // on Fast Refresh. destroy() leaves nothing running each time.
  useEffect(() => {
    const hero = heroRef.current;
    const paint = paintRef.current;
    const lights = lightsRef.current;
    const weave = weaveRef.current;
    if (!hero || !paint || !lights || !weave) return;

    const painter = createPainter(
      { hero, paint, lights, weave },
      { ...getStartOptions(), onError: (error) => setFailure({ error }) },
    );
    painterRef.current = painter;
    return () => {
      painter.destroy();
      painterRef.current = null;
    };
  }, [heroRef, painterRef]);

  // Pass later changes to the engine. These are declared after the effect
  // above, so on mount they run after the engine exists.
  useEffect(() => {
    painterRef.current?.setMode(mode);
  }, [painterRef, mode]);
  useEffect(() => {
    painterRef.current?.setUserPaused(userPaused);
  }, [painterRef, userPaused]);

  return (
    <>
      <canvas ref={paintRef} role="img" aria-label={description} className="absolute inset-0 block size-full" />
      <canvas
        ref={lightsRef}
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 block size-full mix-blend-screen"
      />
      {/* The engine sets this div's background image; React must not set its style. */}
      <div ref={weaveRef} aria-hidden="true" className="pointer-events-none absolute inset-0 opacity-50 mix-blend-overlay" />
    </>
  );
}
