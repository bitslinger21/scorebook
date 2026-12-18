/*
 * Copyright (c) 2025-2027 Pete DeLine. All rights reserved.
 *
 * This file is part of Scorebook, proprietary software
 * owned by Pete DeLine.
 */

import type { ReactElement } from "react";
import "./Pips.css";

interface PipsProps {
  count: number;
  total: number;
  size?: number;
  gap?: number;
  color?: string;
  emptyColor?: string;
}

export function Pips({ count, total, size = 7, gap = 3, color, emptyColor }: PipsProps): ReactElement {
  const filled = Math.max(0, Math.min(count, total));
  return (
    <div className="pips" style={{ gap }}>
      {Array.from({ length: total }).map((_, i) => (
        <span
          key={i}
          className={`pips__dot${i < filled ? " pips__dot--on" : ""}`}
          style={{
            width: size,
            height: size,
            background: i < filled ? (color ?? undefined) : "transparent",
            border: i < filled ? "none" : `1.5px solid ${emptyColor ?? "var(--color-border-strong)"}`,
          }}
        />
      ))}
    </div>
  );
}
