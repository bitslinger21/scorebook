/*
 * Copyright (c) 2025-2027 Pete DeLine. All rights reserved.
 *
 * This file is part of Scorebook, proprietary software
 * owned by Pete DeLine.
 */

import { useSyncExternalStore } from "react";

// The current page's content-column width, so the site footer (rendered once
// by the app shell) lines up with the page above it. Every page declares its
// width on its BrandHeader (1240 by default, 1600 on the game and player
// pages); the header reports it here while mounted. Pages without a header
// fall back to the default.

export const DEFAULT_PAGE_WIDTH = 1240;

let width = DEFAULT_PAGE_WIDTH;
const listeners = new Set<() => void>();

function set(next: number): void {
  if (next === width) return;
  width = next;
  for (const l of listeners) l();
}

/** Report this page's width; returns the reset to call on unmount. */
export function reportPageWidth(next: number): () => void {
  set(next);
  return () => set(DEFAULT_PAGE_WIDTH);
}

export function usePageWidth(): number {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => width,
  );
}
