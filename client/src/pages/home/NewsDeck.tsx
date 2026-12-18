/*
 * Copyright (c) 2025-2027 Pete DeLine. All rights reserved.
 *
 * This file is part of Scorebook, proprietary software
 * owned by Pete DeLine.
 */

import { useEffect, useRef, useState } from "react";
import type { KeyboardEvent, ReactElement, ReactNode } from "react";
import { TeamDot } from "../../components/primitives/TeamDot";
import { MlbImg } from "../../components/primitives/MlbImg";
import type { TeamInfo } from "../../utils/teams";
import "./NewsDeck.css";

// In the news as one card with the rest stacked behind it
// (PROMPT_home_accordion.md §3). Every item fills one slot of the same size:
// all items share one grid cell, so the deck is as tall as the tallest and
// nothing jumps when the card changes.

const PHOTO_BASE = "https://img.mlbstatic.com/mlb-photos/image/upload";
const SLIDE_MS = 380;
const SWIPE_PX = 50;

function actionPhotoUrl(mlbId: number): string {
  return `${PHOTO_BASE}/w_760,q_auto:good/v1/people/${mlbId}/action/hero/current`;
}

function headshotUrl(mlbId: number): string {
  return `${PHOTO_BASE}/w_240,q_auto:best/v1/people/${mlbId}/headshot/67/current`;
}

// A player's MLB photo (`kind` "action" by default, or "headshot" for the top
// story, §4a), a source image, a club logo only, or nothing.
export type StoryPhoto =
  | { mlbId: number; kind?: "action" | "headshot"; team?: TeamInfo }
  | { src: string; team?: TeamInfo }
  | { team: TeamInfo }
  | null;

// Headshots frame high so the face stays in the crop (§4a).
const HEADSHOT_POS = "center 6%";

// Action shot, then headshot, then the club logo on surfaceAlt (§4). The
// column never collapses, so every card in the deck lines up, and the image
// fills it absolutely, so a tall photo crops instead of stretching the card
// past its slot (§4a).
function Photo({ photo, alt }: { photo: StoryPhoto; alt: string }): ReactElement {
  const stages: { src: string; pos?: string }[] =
    photo == null ? []
    : "mlbId" in photo
      ? photo.kind === "headshot"
        ? [{ src: headshotUrl(photo.mlbId), pos: HEADSHOT_POS }]
        : [{ src: actionPhotoUrl(photo.mlbId) }, { src: headshotUrl(photo.mlbId), pos: HEADSHOT_POS }]
      : "src" in photo ? [{ src: photo.src }]
      : [];
  const [stage, setStage] = useState(0);
  const current = stages[stage];
  return (
    <div className={`story__media${current == null ? " story__media--empty" : ""}`}>
      {current != null ? (
        <MlbImg
          key={stage}
          className="story__photo"
          src={current.src}
          alt={alt}
          style={current.pos != null ? { objectPosition: current.pos } : undefined}
          onError={() => setStage((s) => s + 1)}
        />
      ) : (
        photo?.team != null && <TeamDot team={photo.team} size={72} />
      )}
    </div>
  );
}

export function StoryCard({
  photo,
  photoAlt,
  eyebrow,
  title,
  body,
  footer,
  action,
}: {
  photo: StoryPhoto;
  photoAlt: string;
  eyebrow: string;
  title: string;
  body: string;
  footer?: ReactNode;
  action?: ReactNode;
}): ReactElement {
  return (
    <article className="story">
      <Photo photo={photo} alt={photoAlt} />
      <div className="story__text">
        <div className="story__top">
          <span className="story__eyebrow">{eyebrow}</span>
          <span className="story__spacer" />
          {action}
        </div>
        <h3 className="story__title">{title}</h3>
        <p className="story__body">{body}</p>
        <span className="story__spacer" />
        {footer}
      </div>
    </article>
  );
}

export interface NewsItem {
  id: string;
  node: ReactNode;
}

type Dir = "left" | "right";

function Chevron({ side }: { side: Dir }): ReactElement {
  return (
    <svg width="9" height="14" viewBox="0 0 9 14" fill="none" aria-hidden="true">
      <polyline
        points={side === "left" ? "8,1 2,7 8,13" : "1,1 7,7 1,13"}
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

// While the season is unknown (§5a): one empty slot the size of the deck,
// with room for the sheets and dots the deck will draw for `count` items, so
// nothing below moves when it arrives. No content, no edge buttons.
function DeckPlaceholder({ count }: { count: number }): ReactElement {
  const behind = Math.min(2, count - 1);
  return (
    <div className="deck" aria-busy="true" aria-label="In the news, loading">
      <div className="deck__stage" style={{ paddingBottom: behind * 8 }}>
        <div className="deck__placeholder" />
      </div>
      {count > 1 && <div className="deck__dots deck__dots--placeholder" />}
    </div>
  );
}

// `pending`: the deck has nothing to show yet; draw the placeholder for that
// many items instead. The first item then appears directly, with no slide:
// the slide only runs when moving between items.
export function NewsDeck({ items, pending }: { items: NewsItem[]; pending?: number }): ReactElement | null {
  const n = items.length;
  const [idx, setIdxRaw] = useState(0);
  const at = Math.min(idx, Math.max(0, n - 1));
  // The card that is sliding out, and which way: cleared once the slide ends.
  const [slide, setSlide] = useState<{ from: number | null; dir: Dir | null; seq: number }>({ from: null, dir: null, seq: 0 });
  const timer = useRef<number | null>(null);
  const down = useRef<{ x: number; y: number } | null>(null);

  useEffect(() => () => {
    if (timer.current != null) window.clearTimeout(timer.current);
  }, []);

  // The deck is circular (§3d): past the last item comes the first.
  const wrap = (k: number): number => ((k % n) + n) % n;

  // Each caller says which way to slide (§3e): the buttons keep their own
  // direction even when wrapping, a swipe follows the finger, and a dot goes
  // the short way round. The index and the slide change in the same render,
  // so the first frame showing the new card already has it off to the side.
  const go = (to: number, dir: Dir): void => {
    const k = wrap(to);
    if (k === at) return;
    setIdxRaw(k);
    // Reduced motion: the card just changes, with no outgoing card left on top.
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const seq = slide.seq + 1;
    setSlide({ from: at, dir, seq });
    if (timer.current != null) window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setSlide((s) => (s.seq === seq ? { ...s, from: null } : s)), SLIDE_MS + 20);
  };
  const next = (): void => go(at + 1, "right");
  const prev = (): void => go(at - 1, "left");
  const jump = (k: number): void => go(k, (k - at + n) % n <= n / 2 ? "right" : "left");

  const onKeyDown = (e: KeyboardEvent): void => {
    if (n < 2) return;
    if (e.key === "ArrowRight") next();
    else if (e.key === "ArrowLeft") prev();
  };

  if (n === 0) return pending != null ? <DeckPlaceholder count={pending} /> : null;
  // Circular, so there are always cards still to come: the stack never runs out.
  const behind = Math.min(2, n - 1);
  // Cards stay mounted (stable keys) so photos never reload; every other
  // slide uses the twin keyframes, since a new animation name restarts the
  // slide on the same element.
  const animClass = (kind: "in" | "out"): string =>
    slide.dir != null ? ` deck__item--${kind}-${slide.dir}${slide.seq % 2 === 0 ? "-b" : ""}` : "";

  return (
    <div className="deck" role="region" aria-roledescription="carousel" aria-label="In the news" tabIndex={0} onKeyDown={onKeyDown}>
      <div
        className="deck__stage"
        style={{ paddingBottom: behind * 8 }}
        onPointerDown={(e) => {
          down.current = { x: e.clientX, y: e.clientY };
        }}
        onPointerUp={(e) => {
          const d = down.current;
          down.current = null;
          if (d == null) return;
          const dx = e.clientX - d.x;
          const dy = e.clientY - d.y;
          if (Math.abs(dx) > SWIPE_PX && Math.abs(dx) > Math.abs(dy) * 1.5) {
            if (n > 1) go(at + (dx < 0 ? 1 : -1), dx < 0 ? "left" : "right");
          }
        }}
      >
        {/* One sheet per card still to come, max two, peeking under the card. */}
        {[2, 1].filter((k) => k <= behind).map((k) => (
          <div
            key={k}
            className="deck__sheet"
            aria-hidden="true"
            style={{ left: `calc(var(--deck-gutter) + ${k * 12}px)`, right: `calc(var(--deck-gutter) + ${k * 12}px)`, bottom: (behind - k) * 8 }}
          />
        ))}
        <div className="deck__frame">
          {items.map((it, i) => {
            const current = i === at;
            const leaving = slide.from === i && !current;
            return (
              <div
                key={it.id}
                className={`deck__item${current ? animClass("in") : leaving ? animClass("out") : ""}`}
                aria-hidden={!current}
                style={{ visibility: current || leaving ? "visible" : "hidden" }}
              >
                {it.node}
              </div>
            );
          })}
        </div>
        {/* Solid strips in the gutters beside the card, never over it. */}
        <div className="deck__edges" style={{ bottom: behind * 8 }}>
          {n > 1 && (
            <>
              <button type="button" className="deck__edge deck__edge--left" aria-label="Previous story" title="Previous story" onClick={prev}>
                <Chevron side="left" />
              </button>
              <button type="button" className="deck__edge deck__edge--right" aria-label="Next story" title="Next story" onClick={next}>
                <Chevron side="right" />
              </button>
            </>
          )}
        </div>
      </div>
      {n > 1 && (
        <div className="deck__dots">
          {items.map((it, i) => (
            <button
              key={it.id}
              type="button"
              className={`deck__dot${i === at ? " deck__dot--on" : ""}`}
              aria-label={`Story ${i + 1}`}
              aria-current={i === at}
              onClick={() => jump(i)}
            />
          ))}
          <span className="deck__count num">
            {at + 1} of {n}
          </span>
        </div>
      )}
    </div>
  );
}
