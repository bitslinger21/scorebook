/*
 * Copyright (c) 2025-2027 Pete DeLine. All rights reserved.
 *
 * This file is part of Scorebook, proprietary software
 * owned by Pete DeLine.
 */

import type { ReactElement, ReactNode } from "react";
import "./AccSection.css";

// One Home section as a disclosure (PROMPT_home_accordion.md §2). The whole
// header toggles it. The right-hand control (Manage, AL/NL) is a sibling of
// the toggle, not inside it, so pressing it never also toggles the section.
// A closed body stays mounted (hidden), so the news deck keeps its place.
export function AccSection({
  id,
  label,
  summary,
  right,
  open,
  onToggle,
  children,
}: {
  id: string;
  label: string;
  summary?: string | null;
  right?: ReactNode;
  open: boolean;
  onToggle: () => void;
  children: ReactNode;
}): ReactElement {
  const bodyId = `acc-${id}`;
  return (
    <section className="acc">
      <div className="acc__head">
        <button type="button" className="acc__toggle" aria-expanded={open} aria-controls={bodyId} onClick={onToggle}>
          <svg className={`acc__chev${open ? " acc__chev--open" : ""}`} aria-hidden="true" width="14" height="14" viewBox="0 0 14 14">
            <path d="M5 3l4 4-4 4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
          <span className="acc__label">{label}</span>
          {summary != null && summary !== "" && <span className="acc__summary">{summary}</span>}
        </button>
        {open && right != null && <div className="acc__right">{right}</div>}
      </div>
      <div id={bodyId} className="acc__body" hidden={!open}>
        {children}
      </div>
    </section>
  );
}
