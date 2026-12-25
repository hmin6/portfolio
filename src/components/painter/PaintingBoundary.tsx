"use client";

import { Component, type ReactNode } from "react";

interface PaintingBoundaryProps {
  /** Called once when the painting fails, before anything else changes. */
  onFail: () => void;
  children: ReactNode;
}

/**
 * Error boundary around the painting only. If the painting throws while
 * rendering or in an effect, React removes it and keeps the rest of the
 * page. Without a boundary, React removes everything up to the nearest one,
 * which is Next's "This page couldn't load" screen.
 *
 * The fallback is nothing at all: the hero's own dark background shows, and
 * the heading and links, which live outside this boundary, stay as they are.
 *
 * It has to be a class, because React has no hook for this. Next's
 * catchError does the same job, but it clears itself on navigation, and the
 * hero would then have to notice and bring its hidden controls back. Here a
 * failed painting stays off until the page is reloaded.
 */
export default class PaintingBoundary extends Component<PaintingBoundaryProps, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  // No logging here: in production, Next already writes every error a
  // boundary catches to the console (checked in the built site, #44).
  componentDidCatch() {
    this.props.onFail();
  }

  render() {
    return this.state.failed ? null : this.props.children;
  }
}
