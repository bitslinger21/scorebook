/*
 * Copyright (c) 2025-2027 Pete DeLine. All rights reserved.
 *
 * This file is part of Scorebook, proprietary software
 * owned by Pete DeLine.
 */

import { useEffect, useState } from 'react';
import type { CSSProperties, ReactElement } from 'react';
import { MLB_PLAYER_PHOTOS } from '../../utils/mlbAssets';

// A drop-in <img> for MLB player photos (img.mlbstatic.com) that treats MLB's
// "no photo" placeholder as a load error, so each caller's existing onError
// fallback (action → headshot → initials / logo) takes over.
//
// Why: in the off-season MLB replaces every player's "current" headshot and
// action photo with one generic navy home-plate card, served with a 200 for
// every id. A plain <img> can't tell that apart from a real photo. The CDN's
// Server-Timing header (exposed via CORS) describes the ORIGINAL asset behind
// any transform, so we fetch the image once, compare that against the known
// placeholders, and show the bytes we already downloaded when it's real.
// When MLB posts a player's new photo, it no longer matches and shows again —
// no code change needed.
//
// If the check itself can't run (network/CORS error), we fall back to a plain
// <img src={src}>, i.e. the old behaviour.

// Original-asset signatures of MLB's placeholders (owidth, oheight, obytes),
// as reported in Server-Timing `content-info`. Same at every size/crop.
const PLACEHOLDERS: ReadonlyArray<readonly [number, number, number]> = [
  [670, 1000, 281400], // headshot/67/current (also the d_people:generic fallback)
  [3000, 1000, 791501], // action/hero/current
];

type Resolved =
  | { kind: 'ok'; url: string } // real photo, as an object URL
  | { kind: 'missing' } // placeholder or 404
  | { kind: 'raw' }; // couldn't check, use the URL as-is

const resolved = new Map<string, Resolved>();

// With VITE_MLB_PLAYER_PHOTOS=off nothing is fetched: every photo counts as
// missing, so the caller's fallback shows straight away.
const OFF: Resolved = { kind: 'missing' };
const pending = new Map<string, Promise<Resolved>>();

function num(info: string, key: string): number | null {
  const m = new RegExp(`${key}=(\\d+)`).exec(info);
  return m ? Number(m[1]) : null;
}

function isMlbPlaceholder(serverTiming: string | null): boolean {
  if (serverTiming == null) return false;
  const w = num(serverTiming, 'owidth');
  const h = num(serverTiming, 'oheight');
  const b = num(serverTiming, 'obytes');
  return PLACEHOLDERS.some(([pw, ph, pb]) => w === pw && h === ph && b === pb);
}

function resolve(src: string): Promise<Resolved> {
  const inFlight = pending.get(src);
  if (inFlight) return inFlight;
  const p = fetch(src, { mode: 'cors' })
    .then(async (res): Promise<Resolved> => {
      if (!res.ok) return { kind: 'missing' };
      if (isMlbPlaceholder(res.headers.get('server-timing'))) return { kind: 'missing' };
      return { kind: 'ok', url: URL.createObjectURL(await res.blob()) };
    })
    .catch((): Resolved => ({ kind: 'raw' }))
    .then((r) => {
      resolved.set(src, r);
      pending.delete(src);
      return r;
    });
  pending.set(src, p);
  return p;
}

interface MlbImgProps {
  src: string;
  alt: string;
  className?: string;
  style?: CSSProperties;
  onError?: () => void;
  onLoad?: () => void;
}

export function MlbImg({ src, alt, className, style, onError, onLoad }: MlbImgProps): ReactElement | null {
  const [state, setState] = useState<{ src: string; r: Resolved | undefined }>(() => ({ src, r: resolved.get(src) }));
  const r = !MLB_PLAYER_PHOTOS ? OFF : state.src === src ? state.r : resolved.get(src);

  useEffect(() => {
    if (!MLB_PLAYER_PHOTOS || resolved.has(src)) return;
    let live = true;
    void resolve(src).then((res) => { if (live) setState({ src, r: res }); });
    return () => { live = false; };
  }, [src]);

  const missing = r?.kind === 'missing';
  useEffect(() => { if (missing) onError?.(); }, [missing, src]); // eslint-disable-line react-hooks/exhaustive-deps

  // Still checking: hold the photo's slot (callers style the empty state with the same class).
  if (r == null) return <div className={className} aria-hidden />;
  if (r.kind === 'missing') return null;
  return <img className={className} style={style} src={r.kind === 'ok' ? r.url : src} alt={alt} onLoad={onLoad} onError={onError} />;
}
