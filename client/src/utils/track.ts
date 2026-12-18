/*
 * Copyright (c) 2025-2027 Pete DeLine. All rights reserved.
 *
 * This file is part of Scorebook, proprietary software
 * owned by Pete DeLine.
 */

export function track(event: string, props?: Record<string, unknown>): void {
  try { console.log('[track]', event, props ?? {}); } catch { /* noop */ }
}
