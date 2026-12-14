/* global React, T, TEAMS, HS, StoryCard, RailRow, ManagePanel, RaceCard, ChaseCard, GroupLabel, colRule, ChampionBanner */

// ============================================================
// HOME · ACCORDION — Nov 21, 2026 (review page).
//
// The Home page re-cut as four stacked sections, each one a disclosure the
// reader opens and closes: In the news · Following · Races · Chases.
// In the news leads and opens by default; the other three start closed and
// say in their header what is inside, so a closed section still answers
// "anything there for me?" without opening it.
//
// TWO SEASON STATES (mock control at the foot of the page):
//   In-season  — Today's games card, then the day's stories. All four sections.
//   Off-season — the WORLD SERIES CHAMPION banner leads In the news (the same
//                ChampionBanner the postseason bracket uses, from bracket.jsx),
//                then the COMPLETED BRACKET (a compact card, `BracketBanner`),
//                then off-season stories. No games, so no Today's games card;
//                Races and Chases are hidden by default (the season is over),
//                and Following shows each club's or player's 2026 line.
// The foot control can also show or hide each section, to review any mix.
//
// Reuses the existing Home atoms (RailRow, RaceCard, ChaseCard, ManagePanel)
// from home.jsx, so rows look exactly as they do on Home.
//
// IN THE NEWS changes one earlier rule on purpose: the old section had no
// thumbnails, so a headline could not outweigh the app's own insights. Here
// the news IS the lead section, so each story carries an action photo.
// ============================================================

// ---- MOCK news. Photos are local MLB action shots.
window.HOME_ACC_TODAY = {
  title: "Today's games",
  body: 'Seven games are scheduled for today. Three are already over, three are in progress and one has yet to start.',
  link: 'See the list of games',
  href: 'Games - Broadcasts.html',
};
window.HOME_ACC_NEWS_IN = [
  // sourcePhoto: the news source's own lead image, with its credit. MOCK: Verlander's
  // headshot stands in for it, since the design canvas has no source images.
  { id: 'verlander-nh', player: { id: 434378, name: 'Justin Verlander' },
    sourcePhoto: { src: 'assets/mlb/headshots/434378.jpg', alt: 'Justin Verlander', credit: 'MLB Photos', pos: 'center 6%' },
    title: 'Justin Verlander completes a no-hitter',
    body: 'For the fifth time in his career, Justin Verlander has pitched a complete game without giving up a hit. He struck out eleven and walked one, and the only base runner was erased on a double play in the fourth.',
    source: 'MLB.com', ago: '2h', highlights: true },
  { id: 'alvarez-trade', player: { id: 670541, name: 'Yordan Álvarez' }, sourcePhoto: null,
    title: 'Astros trade Yordan Álvarez to the Dodgers',
    body: 'Houston has sent Yordan Álvarez to Los Angeles in a deal that reshapes both lineups for the final stretch. Álvarez is expected to join the Dodgers in San Francisco on Saturday.',
    source: 'ESPN', ago: '4h', highlights: false },
];
window.HOME_ACC_NEWS_OFF = [
  { id: 'gold-glove', player: { id: 643289, name: 'Mauricio Dubón' }, sourcePhoto: null,
    title: 'Gold Glove winners announced',
    body: 'On Monday, Rawlings announced the winners of the 2026 Gold Glove Awards. Notably, Mauricio Dubón has won his third award as a utility player, after logging innings at six positions this season.',
    source: 'Rawlings', ago: '5h', highlights: true },
];
// Off-season Following: no live rows, each follow shows its 2026 line.
window.HOME_ACC_FOLLOW_OFF = {
  'Houston Astros': ['2026 World Series champions', '93–69 · 1st AL West'],
  'Hunter Brown': ['2026: 17–8 · 2.58 ERA · 241 K'],
  'Jeremy Peña': ['World Series MVP', '2026: .322 · 16 HR · 68 RBI'],
  'Aaron Judge': ['2026: .326 · 53 HR · 131 RBI'],
  'Chicago Cubs': ['2026: 84–78 · 3rd NL Central'],
  'Kyle Tucker': ['2026: .308 · 34 HR · 104 RBI'],
  'Baltimore Orioles': ['2026: 85–77 · 4th AL East'],
  'Shohei Ohtani': ['2026: .298 · 52 HR · 115 RBI'],
};
const ACC_SEASONS = {
  // transactions: off-season always; in-season only around the trade deadline (Sep 19 is past it)
  in: { date: 'Friday, September 19', show: { news: true, offs: false, tx: false, following: true, races: true, chases: true } },
  off: { date: 'Saturday, November 21', show: { news: true, offs: true, tx: true, following: true, races: false, chases: false } },
};

// ---- ONE accordion section, built on the browser's own <details>/<summary>
// (Nov 21, 2026). The browser opens and closes it by itself, so a section
// toggles even where the page's script never sees the click. React only
// follows along (onToggle) to update the closed-state summary.
// The header's right-hand control (Manage, AL/NL) sits OUTSIDE the summary,
// laid over its right end, so pressing it does not also toggle the section.
const ACC_CSS = `
.acc > summary { list-style: none; cursor: pointer; }
.acc > summary::-webkit-details-marker { display: none; }
.acc > summary .acc-chev { transition: transform 160ms ease; }
.acc[open] > summary .acc-chev { transform: rotate(90deg); }
.acc > summary:hover .acc-label, .acc > summary:hover .acc-chev path { color: var(--acc-hover); stroke: var(--acc-hover); }
.acc > summary:focus-visible { outline: 2px solid var(--acc-hover); outline-offset: 2px; border-radius: 4px; }
`;
function AccSection({ id, label, summary, right, open, onToggle, children }) {
  return (
    <section style={{ borderTop: `1px solid ${T.borderStrong}`, position: 'relative', '--acc-hover': T.accent }}>
      <details className="acc" open={open} onToggle={e => onToggle(e.currentTarget.open)}>
        <summary style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '16px 0', paddingRight: right ? 120 : 0, color: T.text }}>
          <svg className="acc-chev" aria-hidden="true" width="14" height="14" viewBox="0 0 14 14" style={{ flexShrink: 0 }}>
            <path d="M5 3l4 4-4 4" fill="none" stroke={T.text} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
          <span className="acc-label" style={{ fontFamily: T.sans, fontSize: HS.md, fontWeight: 800, letterSpacing: '0.08em', textTransform: 'uppercase', color: T.text }}>{label}</span>
          {summary && <span style={{ fontFamily: T.sans, fontSize: HS.base, color: T.textMuted, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{summary}</span>}
        </summary>
        <div id={`acc-${id}`} style={{ paddingBottom: 32 }}>{children}</div>
      </details>
      {right && open && <div style={{ position: 'absolute', top: 0, right: 0, height: 55, display: 'flex', alignItems: 'center' }}>{right}</div>}
    </section>
  );
}

const STORY_FADE = 'linear-gradient(to right, #000 0%, #000 55%, rgba(0,0,0,0.75) 70%, rgba(0,0,0,0.35) 85%, rgba(0,0,0,0) 100%)';

// ---- a story card: photo left, words right. Used for "Today's games" too,
// which has a link where a story has its source and Highlights.
function StoryCard({ photo, photoAlt, photoPos = 'center 30%', eyebrow, title, body, footer, action }) {
  return (
    <article style={{ display: 'grid', gridTemplateColumns: 'minmax(220px, 300px) minmax(0,1fr)', background: T.surface, border: `1px solid ${T.border}`, borderRadius: T.r.md, overflow: 'hidden', minHeight: 168 }}>
      {/* Right edge fades into the card, so the photo dissolves into the text side rather than ending on a hard line. */}
      {/* The photo never sets the card's height: it fills its column absolutely, so a tall
          image (a headshot, a source photo) crops instead of stretching the card. */}
      <div style={{ position: 'relative', minHeight: 168, background: photo ? 'transparent' : T.surfaceAlt }}>
        {photo && <img src={photo} alt={photoAlt} style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover', objectPosition: photoPos, display: 'block', WebkitMaskImage: STORY_FADE, maskImage: STORY_FADE }} />}
      </div>
      <div style={{ padding: '16px 20px 16px 24px', display: 'flex', flexDirection: 'column', gap: 6, minWidth: 0 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, minHeight: 24 }}>
          {eyebrow && <window.Eyebrow style={{ fontSize: HS.xs, color: T.textMuted }}>{eyebrow}</window.Eyebrow>}
          <span style={{ flex: 1 }} />
          {action}
        </div>
        <h3 style={{ margin: 0, fontFamily: T.sans, fontSize: HS.xl, fontWeight: 700, letterSpacing: '-0.01em', lineHeight: 1.2, color: T.text, textWrap: 'pretty' }}>{title}</h3>
        <p style={{ margin: 0, fontFamily: T.sans, fontSize: HS.md, lineHeight: 1.5, color: T.textMuted, maxWidth: 680, textWrap: 'pretty' }}>{body}</p>
        <span style={{ flex: 1 }} />
        {footer}
      </div>
    </article>
  );
}

function HighlightsButton({ label }) {
  const [hov, setHov] = React.useState(false);
  return (
    <button type="button" aria-label={`Watch highlights: ${label}`} onMouseEnter={() => setHov(true)} onMouseLeave={() => setHov(false)}
      style={{ display: 'inline-flex', alignItems: 'center', gap: 6, padding: '4px 10px', fontFamily: T.sans, fontSize: HS.sm, fontWeight: 700, color: hov ? '#fff' : T.accent, background: hov ? T.accent : 'transparent', border: `1px solid ${T.accent}`, borderRadius: T.r.sm, cursor: 'pointer' }}>
      <svg aria-hidden="true" width="9" height="10" viewBox="0 0 9 10"><path d="M0 0l9 5-9 5z" fill="currentColor" /></svg>
      Highlights
    </button>
  );
}

// ============================================================
// CONTROLS THAT WORK WITHOUT A SCRIPTED CLICK (Nov 21, 2026).
// In the reviewer's browser, clicks never reached the page's script, so
// buttons wired to onClick did nothing. Every control below is a native radio
// or checkbox under a <label>: the BROWSER changes it on click, and the page
// listens for the native 'change' event (one listener on the page root,
// `onNativeChange`), which is a separate event from the click. The inputs are
// UNCONTROLLED (defaultChecked) and remounted by `key` when the page resets
// them, so React never fights the browser over their state.
// Swipe uses native pointer listeners on the news stage.
// ============================================================
const NEWS_H = 196; // one news slot: the height every card and the banner fill
const CTRL_CSS = `
.nx-in { position: absolute; opacity: 0; width: 1px; height: 1px; margin: 0; pointer-events: none; }
.nx-seg { display: inline-flex; background: var(--seg-bg); border: 1px solid var(--seg-bd); border-radius: 999px; padding: 3px; gap: 2px; }
.nx-seg label { padding: 4px 10px; border-radius: 999px; font: 600 11px var(--seg-font); color: var(--seg-muted); cursor: pointer; user-select: none; }
.nx-seg input:checked + label { background: var(--seg-on); color: var(--seg-text); box-shadow: 0 1px 2px rgba(0,0,0,0.08); }
.nx-seg input:focus-visible + label, .nx-chip input:focus-visible + label { outline: 2px solid var(--seg-accent); outline-offset: 1px; }
.nx-chip label { display: inline-flex; align-items: center; gap: 6px; padding: 4px 10px; border-radius: 999px; border: 1px solid var(--seg-bd); font: 600 12px var(--seg-font); color: var(--seg-muted); cursor: pointer; user-select: none; }
.nx-chip label .nx-box { width: 12px; height: 12px; border-radius: 3px; border: 1.5px solid var(--seg-muted); display: grid; place-items: center; font-size: 9px; line-height: 1; color: transparent; }
.nx-chip input:checked + label { color: var(--seg-text); background: var(--seg-on); border-color: var(--seg-bds); }
.nx-chip input:checked + label .nx-box { background: var(--seg-text); border-color: var(--seg-text); color: var(--seg-on); }
.nx-edge:hover { background: var(--seg-accentsoft) !important; color: var(--seg-accent) !important; }
.nx-dots input:checked + label { background: var(--seg-text); }
/* every news item fills the same box: story cards and the champion banner alike */
.nx-item { display: grid; min-height: ${NEWS_H}px; }
.nx-item > article { height: 100%; box-sizing: border-box; }
/* the wrapper is the slot plus the banner's own 18px bottom margin */
.nx-champ > [data-screen-label="Champion banner"] { height: calc(100% - 18px); box-sizing: border-box; }
/* slide transition: the next story slides up into place, the previous one slides down */
@keyframes nxInUp { from { transform: translateY(100%); } to { transform: translateY(0); } }
@keyframes nxOutUp { from { transform: translateY(0); } to { transform: translateY(-100%); } }
@keyframes nxInDown { from { transform: translateY(-100%); } to { transform: translateY(0); } }
@keyframes nxOutDown { from { transform: translateY(0); } to { transform: translateY(100%); } }
.nx-in-up { animation: nxInUp 360ms cubic-bezier(.2,.7,.2,1) both; }
.nx-out-up { animation: nxOutUp 360ms cubic-bezier(.2,.7,.2,1) both; }
.nx-in-down { animation: nxInDown 360ms cubic-bezier(.2,.7,.2,1) both; }
.nx-out-down { animation: nxOutDown 360ms cubic-bezier(.2,.7,.2,1) both; }
/* Option A slides sideways, the way its edge button points: the RIGHT button
   slides the cards to the right (the new one comes in from the left), the LEFT
   button slides them to the left (the new one comes in from the right). */
@keyframes nxInRight { from { transform: translateX(-100%); } to { transform: translateX(0); } }
@keyframes nxOutRight { from { transform: translateX(0); } to { transform: translateX(100%); } }
@keyframes nxInLeft { from { transform: translateX(100%); } to { transform: translateX(0); } }
@keyframes nxOutLeft { from { transform: translateX(0); } to { transform: translateX(-100%); } }
.nx-in-right { animation: nxInRight 380ms cubic-bezier(.2,.7,.2,1) both; }
.nx-out-right { animation: nxOutRight 380ms cubic-bezier(.2,.7,.2,1) both; }
.nx-in-left { animation: nxInLeft 380ms cubic-bezier(.2,.7,.2,1) both; }
.nx-out-left { animation: nxOutLeft 380ms cubic-bezier(.2,.7,.2,1) both; }
/* twins: every other slide uses the -b class, a different animation name, so the browser
   restarts the slide on the SAME element instead of remounting the card (which flickered) */
@keyframes nxInRightB { from { transform: translateX(-100%); } to { transform: translateX(0); } }
.nx-in-right-b { animation: nxInRightB 380ms cubic-bezier(.2,.7,.2,1) both; }
@keyframes nxOutRightB { from { transform: translateX(0); } to { transform: translateX(100%); } }
.nx-out-right-b { animation: nxOutRightB 380ms cubic-bezier(.2,.7,.2,1) both; }
@keyframes nxInLeftB { from { transform: translateX(100%); } to { transform: translateX(0); } }
.nx-in-left-b { animation: nxInLeftB 380ms cubic-bezier(.2,.7,.2,1) both; }
@keyframes nxOutLeftB { from { transform: translateX(0); } to { transform: translateX(-100%); } }
.nx-out-left-b { animation: nxOutLeftB 380ms cubic-bezier(.2,.7,.2,1) both; }
@keyframes nxInUpB { from { transform: translateY(100%); } to { transform: translateY(0); } }
.nx-in-up-b { animation: nxInUpB 360ms cubic-bezier(.2,.7,.2,1) both; }
@keyframes nxOutUpB { from { transform: translateY(0); } to { transform: translateY(-100%); } }
.nx-out-up-b { animation: nxOutUpB 360ms cubic-bezier(.2,.7,.2,1) both; }
@keyframes nxInDownB { from { transform: translateY(-100%); } to { transform: translateY(0); } }
.nx-in-down-b { animation: nxInDownB 360ms cubic-bezier(.2,.7,.2,1) both; }
@keyframes nxOutDownB { from { transform: translateY(0); } to { transform: translateY(100%); } }
.nx-out-down-b { animation: nxOutDownB 360ms cubic-bezier(.2,.7,.2,1) both; }
@media (prefers-reduced-motion: reduce) { [class*='nx-in-'], [class*='nx-out-'] { animation: none !important; } }
`;
const ctrlVars = () => ({ '--seg-bg': T.surfaceAlt, '--seg-bd': T.border, '--seg-bds': T.borderStrong, '--seg-on': T.surface, '--seg-text': T.text, '--seg-muted': T.textMuted, '--seg-accent': T.accent, '--seg-accentsoft': T.accentSoft, '--seg-font': T.sans });

// A segmented switch: one native radio group.
function NativeSeg({ name, items, value, label }) {
  return (
    <div className="nx-seg" role="radiogroup" aria-label={label}>
      {items.map(([v, l]) => (
        <React.Fragment key={v}>
          <input className="nx-in" type="radio" id={`${name}-${v}`} name={name} value={v} defaultChecked={v === value} />
          <label htmlFor={`${name}-${v}`}>{l}</label>
        </React.Fragment>
      ))}
    </div>
  );
}
// A show/hide chip: one native checkbox.
function NativeChip({ name, value, label, on }) {
  return (
    <span className="nx-chip">
      <input className="nx-in" type="checkbox" id={`${name}-${value}`} name={name} value={value} defaultChecked={on} />
      <label htmlFor={`${name}-${value}`}><span className="nx-box" aria-hidden="true">✓</span>{label}</label>
    </span>
  );
}

// An edge button as a LABEL for the target radio: pressing it selects that
// radio natively. Same look as EdgeButton (solid strip, rust on hover).
function EdgeLabel({ htmlFor, side, label }) {
  const vertical = side === 'left' || side === 'right';
  const pts = { left: '8,1 2,7 8,13', right: '1,1 7,7 1,13', top: '1,8 7,2 13,8', bottom: '1,1 7,7 13,1' }[side];
  return (
    <label htmlFor={htmlFor} className="nx-edge" aria-label={label} title={label}
      style={{ position: 'absolute', zIndex: 4, display: 'grid', placeItems: 'center', cursor: 'pointer', background: T.surfaceAlt, color: T.textMuted, border: `1px solid ${T.border}`, borderRadius: T.r.md,
        ...(vertical ? { top: 0, bottom: 0, [side]: 0, width: 30 } : { left: 0, right: 0, [side]: 0, height: 26 }) }}>
      <svg width={vertical ? 9 : 14} height={vertical ? 14 : 9} viewBox={vertical ? '0 0 9 14' : '0 0 14 9'} fill="none" aria-hidden="true">
        <polyline points={pts} stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </label>
  );
}

// ---- COMPLETED BRACKET CARD (off-season, Nov 22, 2026). The second item in
// the off-season deck, after the champion banner. The Postseason bracket on
// Home is ~300px tall and can't fit the 196px slot without making every card
// taller, so this is a COMPACT finished bracket built for the slot: the same
// seven mirrored columns (AL WC · ALDS · ALCS · World Series · NLCS · NLDS ·
// NL WC) and the same data (`BRACKET.final`), but each series is just two
// rows of logo · abbr · wins. Winner in ink and bold, loser muted; the
// champion's World Series cell is gold (the achievement colour, as on the
// banner). "See the full bracket" opens the Postseason page.
const MB = { row: 17, gap: 14, head: 22, gapW: 18 };
MB.cell = MB.row * 2 + 2;                // two rows + borders
MB.body = MB.cell * 2 + MB.gap;          // a pair of series
const mbMid = (MB.body - MB.cell) / 2;   // top of a single, centred series
const mbC = [MB.cell / 2, MB.cell + MB.gap + MB.cell / 2, MB.body / 2]; // pair centres, single centre

function MiniTeam({ t, won, gold }) {
  const team = TEAMS[t.abbr];
  return (
    <div style={{ height: MB.row, display: 'flex', alignItems: 'center', gap: 5, padding: '0 6px', opacity: won ? 1 : 0.62 }}>
      {team ? <window.TeamDot team={team} size={12} /> : <span style={{ width: 12 }} />}
      <span style={{ fontFamily: T.mono, fontSize: 11, fontWeight: won ? 700 : 500, color: won ? T.text : T.textMuted }}>{t.abbr}</span>
      <span style={{ flex: 1 }} />
      <span style={{ fontFamily: T.mono, fontSize: 11, fontWeight: won ? 700 : 500, color: won ? (gold ? T.highlightText : T.text) : T.textMuted, fontVariantNumeric: 'tabular-nums' }}>{t.w}</span>
    </div>
  );
}
function MiniSeries({ s, top, gold }) {
  return (
    <div title={s.done} style={{ position: 'absolute', top, left: 0, right: 0, height: MB.cell, boxSizing: 'border-box', border: `1px solid ${gold ? T.highlight + '99' : T.border}`, borderRadius: 4, background: gold ? T.highlightSoft : T.surface, overflow: 'hidden' }}>
      <MiniTeam t={s.hi} won={!s.hi.out} gold={gold} />
      <div style={{ height: 0, borderTop: `1px solid ${gold ? T.highlight + '44' : T.border}` }} />
      <MiniTeam t={s.lo} won={!s.lo.out} gold={gold} />
    </div>
  );
}
// connector between two columns; `kind` as in the full bracket, `mirror` for the NL side
function MiniGap({ kind, mirror }) {
  const W = MB.gapW, H = MB.body, m = W / 2;
  let d;
  if (kind === 'straight2') d = `M0 ${mbC[0]} H${W} M0 ${mbC[1]} H${W}`;
  else if (kind === 'straight1') d = `M0 ${mbC[2]} H${W}`;
  else d = mirror // elbow: a pair feeds a single
    ? `M${W} ${mbC[0]} H${m} V${mbC[1]} H${W} M${m} ${mbC[2]} H0`
    : `M0 ${mbC[0]} H${m} V${mbC[1]} H0 M${m} ${mbC[2]} H${W}`;
  return <svg aria-hidden="true" width={W} height={H} viewBox={`0 0 ${W} ${H}`} style={{ flexShrink: 0, marginTop: MB.head, display: 'block' }}><path d={d} fill="none" stroke={T.borderStrong} strokeWidth="1.5" /></svg>;
}
function BracketBanner({ d, champ }) {
  const cols = [
    { label: 'AL WC', series: d.alwc }, { label: 'ALDS', series: d.alds }, { label: 'ALCS', series: [d.alcs] },
    { label: 'World Series', series: [d.ws], ws: true },
    { label: 'NLCS', series: [d.nlcs] }, { label: 'NLDS', series: d.nlds }, { label: 'NL WC', series: d.nlwc },
  ];
  const gaps = [{ kind: 'straight2' }, { kind: 'elbow' }, { kind: 'straight1' }, { kind: 'straight1' }, { kind: 'elbow', mirror: true }, { kind: 'straight2' }];
  const oppName = TEAMS[champ.opp] ? TEAMS[champ.opp].name.split(' ').slice(-1)[0] : champ.opp;
  return (
    <article aria-label={`2026 postseason bracket. ${champ.name} beat the ${oppName} ${champ.w} games to ${champ.l} in the World Series.`}
      style={{ background: T.surface, border: `1px solid ${T.border}`, borderRadius: T.r.md, padding: '14px 20px 14px', display: 'flex', flexDirection: 'column', gap: 10, height: '100%', boxSizing: 'border-box', overflow: 'hidden' }}>
      <div style={{ display: 'flex', alignItems: 'baseline', gap: 12 }}>
        <window.Eyebrow style={{ fontSize: HS.xs, color: T.textMuted }}>2026 Postseason</window.Eyebrow>
        <span style={{ fontFamily: T.sans, fontSize: HS.lg, fontWeight: 700, color: T.text }}>Final bracket</span>
        <span style={{ flex: 1 }} />
        <a href="Home - Postseason.html" style={{ fontFamily: T.sans, fontSize: HS.base, fontWeight: 700, color: T.accent }}>See the full bracket ›</a>
      </div>
      <div style={{ display: 'flex', alignItems: 'flex-start', minWidth: 0 }}>
        {cols.map((c, i) => (
          <React.Fragment key={c.label}>
            {i > 0 && <MiniGap {...gaps[i - 1]} />}
            <div style={{ flex: '1 1 0', minWidth: 0 }}>
              <div style={{ height: MB.head, fontFamily: T.sans, fontSize: 11, fontWeight: 700, letterSpacing: '0.06em', textTransform: 'uppercase', color: c.ws ? T.highlightText : T.textMuted, textAlign: 'center', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{c.label}</div>
              <div style={{ position: 'relative', height: MB.body }}>
                {c.series.length === 2
                  ? c.series.map((s, k) => <MiniSeries key={k} s={s} top={k * (MB.cell + MB.gap)} />)
                  : <MiniSeries s={c.series[0]} top={mbMid} gold={c.ws} />}
              </div>
            </div>
          </React.Fragment>
        ))}
      </div>
    </article>
  );
}

// ---- WHICH PHOTO (Nov 24, 2026). Every action shot shows a PLAYER WHO IS IN THE NEWS.
//   Today's games  → the TOP story's player (the first story in the deck).
//   A story card   → the news source's own lead photo, with its credit, when there is one;
//                    otherwise the action shot of the player the story is about.
//   The top story  → ALWAYS its source photo (or that player's headshot if the source has
//                    none), never the action shot: Today's games already shows that shot,
//                    and the same picture must not appear twice in a row.
// MOCK: the image files are local copies; the app builds these from MLB's image service.
const actionSrc = id => `assets/mlb/action/${id}.jpg`;
const headshotSrc = id => `assets/mlb/headshots/${id}.jpg`;
function storyPhoto(n, isTop) {
  if (n.sourcePhoto) return n.sourcePhoto;
  if (isTop) return { src: headshotSrc(n.player.id), alt: n.player.name, pos: 'center 6%' };
  return { src: actionSrc(n.player.id), alt: `${n.player.name} in action` };
}

// The news items for a season, as render functions, in order.
function newsItems(season, follows) {
  const g = window.HOME_ACC_TODAY;
  const champ = window.BRACKET && window.BRACKET.final && window.BRACKET.final.champ;
  const items = [];
  if (season === 'off' && champ) items.push({ id: 'champ', node: (
    // ChampionBanner carries the bracket's side margins (0 32px 18px); cancelled here.
    <div className="nx-champ" style={{ margin: '0 -32px -18px', height: 'calc(100% + 18px)' }}><ChampionBanner c={champ} followed={follows.filter(f => f.kind === 'team').map(f => f.k)} /></div>) });
  // off-season item 2: the completed bracket, compact, in the same slot
  if (season === 'off' && champ) items.push({ id: 'bracket', node: <BracketBanner d={window.BRACKET.final} champ={champ} /> });
  const news = season === 'off' ? window.HOME_ACC_NEWS_OFF : window.HOME_ACC_NEWS_IN;
  const top = news[0] && news[0].player; // Today's games shows the top story's player
  if (season === 'in') items.push({ id: 'today', node: (
    <StoryCard photo={top ? actionSrc(top.id) : null} photoAlt={top ? `${top.name} in action` : ''} eyebrow="Today" title={g.title} body={g.body}
      footer={<a href={g.href} style={{ alignSelf: 'flex-end', fontFamily: T.sans, fontSize: HS.base, fontWeight: 700, color: T.accent }}>{g.link} ›</a>} />) });
  news.forEach((n, i) => { const ph = storyPhoto(n, season === 'in' && i === 0); items.push({ id: n.id, node: (
    <StoryCard photo={ph.src} photoAlt={ph.alt} photoPos={ph.pos} eyebrow="In the news" title={n.title} body={n.body}
      action={n.highlights ? <HighlightsButton label={n.title} /> : null}
      footer={<span style={{ display: 'flex', gap: 7, alignItems: 'baseline' }}>
        <span style={{ fontFamily: T.sans, fontSize: HS.sm, fontWeight: 600, color: T.textMuted }}>{n.source}</span>
        <span style={{ fontFamily: T.mono, fontSize: HS.sm, color: T.textMuted }}>{n.ago}</span>
        {ph.credit && <span style={{ fontFamily: T.sans, fontSize: HS.sm, color: T.textMuted }}>· Photo: {ph.credit}</span>}
      </span>} />) }); });
  return items;
}

// Which way the news just moved, and from where, for the slide transition:
// forward = slide up, back = slide down. Clears itself once the slide is over.
// `axis` 'x' (Option A): forward = 'right', back = 'left', matching the edge
// buttons. A swipe sets `force` so the cards follow the finger instead.
// `circ` = item count when the list wraps around (Option A, Nov 22): then
// "forward" is the short way round, so 3 → 1 on the right button still
// slides right, and 1 → 3 on the left button slides left.
function useSlide(pos, axis = 'y', force, circ) {
  // Worked out DURING render, not in an effect: an effect runs after the new
  // card has already painted once in place, which showed as a flicker.
  const [st, setSt] = React.useState({ pos, dir: null, from: null, n: 0 });
  let s = st;
  if (st.pos !== pos) {
    const fwd = circ ? ((pos - st.pos + circ) % circ) <= circ / 2 : pos > st.pos;
    const dir = axis === 'x' ? ((force && force.current) || (fwd ? 'right' : 'left')) : (fwd ? 'up' : 'down');
    if (force) force.current = null;
    s = { pos, dir, from: st.pos, n: st.n + 1 };
    setSt(s);
  }
  React.useEffect(() => {
    if (s.from === null) return;
    const tm = setTimeout(() => setSt(o => (o.n === s.n ? { ...o, from: null } : o)), 400);
    return () => clearTimeout(tm);
  }, [s.n]);
  return { ...s, cls: kind => s.dir ? `nx-${kind}-${s.dir}${s.n % 2 ? '' : '-b'}` : '' };
}

const DECK_GUTTER = 38; // room beside the card for the edge buttons

// ---- OPTION A · one card, the rest stacked behind it. Left/right edge
// buttons and a horizontal swipe move to the previous/next card. All cards
// sit in ONE grid cell, so the stage is as tall as the tallest and nothing
// jumps when the card changes. The stack depth shows how many are left.
function NewsDeck({ items, idx, setIdx, name }) {
  const stageRef = React.useRef(null);
  const n = items.length;
  // CIRCULAR (Nov 22): past the last item comes the first, before the first comes the last.
  const wrap = k => ((k % n) + n) % n;
  const go = to => { const k = wrap(to); const r = document.getElementById(`${name}-${k}`); if (r) r.checked = true; setIdx(k); };
  React.useEffect(() => {
    const el = stageRef.current; if (!el) return;
    let x0 = null, y0 = null;
    const down = e => { x0 = e.clientX; y0 = e.clientY; };
    const up = e => { if (x0 === null) return; const dx = e.clientX - x0, dy = e.clientY - y0; x0 = null;
      if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.5) {
        if (n > 1) { swipeDir.current = dx < 0 ? 'left' : 'right'; go(idx + (dx < 0 ? 1 : -1)); } } };
    el.addEventListener('pointerdown', down); el.addEventListener('pointerup', up);
    return () => { el.removeEventListener('pointerdown', down); el.removeEventListener('pointerup', up); };
  });
  const swipeDir = React.useRef(null);
  const slide = useSlide(idx, 'x', swipeDir, n);
  // circular, so there are always cards still to come: the stack never runs out
  const behind = Math.min(2, n - 1);
  return (
    <div>
      {items.map((it, i) => <input key={it.id} className="nx-in" type="radio" name={name} id={`${name}-${i}`} value={i} defaultChecked={i === idx} aria-label={`News ${i + 1} of ${n}`} />)}
      <div ref={stageRef} className="nx-stage" style={{ position: 'relative', paddingBottom: behind * 8, touchAction: 'pan-y' }}>
        {/* the stack: sheets peeking out under the current card, one per card still to come (max two; the list wraps, so it never empties) */}
        {[1, 2].slice(0, behind).reverse().map(k => (
          <div key={k} aria-hidden="true" style={{ position: 'absolute', left: DECK_GUTTER + k * 12, right: DECK_GUTTER + k * 12, top: 0, bottom: (behind - k) * 8, background: T.surface, border: `1px solid ${T.border}`, borderRadius: T.r.md, boxShadow: '0 1px 2px rgba(0,0,0,0.05)' }} />
        ))}
        {/* the edge buttons sit in the gutters BESIDE the card, so they never cover its content */}
        <div style={{ display: 'grid', position: 'relative', margin: `0 ${DECK_GUTTER}px`, overflow: 'hidden', borderRadius: T.r.md, boxShadow: '0 2px 6px rgba(0,0,0,0.06)' }}>
          {items.map((it, i) => {
            const leaving = slide.from === i;
            return (
              <div key={it.id} aria-hidden={i !== idx} className={'nx-item ' + (i === idx ? slide.cls('in') : leaving ? slide.cls('out') : '')}
                style={{ gridArea: '1 / 1', visibility: i === idx || leaving ? 'visible' : 'hidden' }}>{it.node}</div>
            );
          })}
        </div>
        <div style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: behind * 8, pointerEvents: 'none' }}>
          <div style={{ pointerEvents: 'auto' }}>
            {n > 1 && <EdgeLabel htmlFor={`${name}-${wrap(idx - 1)}`} side="left" label="Previous story" />}
            {n > 1 && <EdgeLabel htmlFor={`${name}-${wrap(idx + 1)}`} side="right" label="Next story" />}
          </div>
        </div>
      </div>
      {n > 1 && (
        <div className="nx-dots" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, marginTop: 12 }}>
          {items.map((it, i) => <label key={it.id} htmlFor={`${name}-${i}`} title={`Story ${i + 1}`} style={{ width: 8, height: 8, borderRadius: 4, cursor: 'pointer', border: `1.5px solid ${T.textMuted}`, background: i === idx ? T.text : 'transparent' }} />)}
          <span style={{ fontFamily: T.mono, fontSize: HS.sm, color: T.textMuted, marginLeft: 6 }}>{idx + 1} of {n}</span>
        </div>
      )}
    </div>
  );
}

// ---- OPTION B · a window of two cards with up/down arrows above and below.
// Each arrow moves the window by one card.
const B_SHOWN = 2;
function NewsList({ items, start, setStart, name }) {
  const n = items.length, last = Math.max(0, n - B_SHOWN);
  const shown = items.slice(start, start + B_SHOWN);
  const slide = useSlide(start);
  const arrow = (to, side, label, on) => on
    ? <label htmlFor={`${name}-${to}`} aria-label={label} title={label} className="nx-arrow"
        style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, height: 30, cursor: 'pointer', border: `1px solid ${T.border}`, borderRadius: T.r.sm, background: T.surfaceAlt, color: T.textMuted, fontFamily: T.sans, fontSize: HS.sm, fontWeight: 600 }}>
        <svg width="14" height="9" viewBox="0 0 14 9" fill="none" aria-hidden="true"><polyline points={side === 'up' ? '1,8 7,2 13,8' : '1,1 7,7 13,1'} stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></svg>
        {label}
      </label>
    : <div style={{ height: 30, border: `1px dashed ${T.border}`, borderRadius: T.r.sm, display: 'grid', placeItems: 'center', fontFamily: T.sans, fontSize: HS.sm, color: T.textMuted }}>{side === 'up' ? 'Top of the news' : 'End of the news'}</div>;
  return (
    <div style={{ display: 'grid', gap: 12 }}>
      {Array.from({ length: last + 1 }, (_, i) => <input key={i} className="nx-in" type="radio" name={name} id={`${name}-${i}`} value={i} defaultChecked={i === start} aria-label={`Stories ${i + 1} to ${Math.min(n, i + B_SHOWN)} of ${n}`} />)}
      {n > B_SHOWN && arrow(start - 1, 'up', 'Earlier stories', start > 0)}
      {shown.map(it => <div key={it.id} className={'nx-item ' + slide.cls('in')} style={{ overflow: 'hidden', borderRadius: T.r.md }}>{it.node}</div>)}
      {n > B_SHOWN && arrow(start + 1, 'down', `More stories · ${start + 1}–${Math.min(n, start + B_SHOWN)} of ${n}`, start < last)}
    </div>
  );
}

// ============================================================
// TRANSACTIONS (Dec 3, 2026 · rev Dec 12 against the deployed API).
// A Home section for the stretches when moves ARE the news: the OFF-SEASON
// (World Series over → Opening Day) and the TRADE-DEADLINE window (14 days
// before → 3 days after). Absent the rest of the year.
// Rows are `TransactionDto`s from GET /api/transactions (default filters:
// major-league moves + moves between the majors and the minors; nothing that
// stays inside the minors; no injured-list moves). The sentence is MLB's own,
// verbatim; `emphasis` (lowercase, as MLB wrote it) is the bold phrase.
// PAGES (Dec 12, rev 5): up to TX_MAX (20) moves, ALWAYS in whole days: add days,
//   newest first, until the total reaches 20; the day that crosses 20 is shown whole
//   (7+4+8 = 19, so the 4th day's 3 come too: 22). "Show older" appends the next
//   page by the same rule. Counted over the rows of the CURRENT filter.
// FILTER (Dec 12): Trades & signings (DEFAULT) · All · Your follows.
//   Trades & signings = type 'trade' or 'signing'. A signing here is a FREE
//   AGENT signing a MAJOR-LEAGUE contract with a club (incl. re-signing with his
//   old club, and players coming from Japan/Korea). Not: minor-league deals,
//   draft or international amateur signings. Extensions, arbitration and
//   qualifying offers aren't in MLB's feed at all.
// LOCKOUT: league status `lockout.active` → frozen notice first.
// OFF-SEASON rows are REAL moves from the API sample (Nov 17 – Dec 1, 2026).
// DEADLINE rows are INVENTED in the same shape, for review only.
// ============================================================
const TX_CHIP = {
  trade:   { label: 'Trade',   bg: '#e9edf5', bd: '#bcc8dd', fg: '#2c4a78' },
  signing: { label: 'Signing', bg: '#eaf1e6', bd: '#c0d3b6', fg: '#3f6b34' },
  roster:  { label: 'Roster',  bg: '#efeae0', bd: '#cfc8b4', fg: '#5c574f' },
  updown:  { label: 'Majors ⇄ minors', bg: '#efeae0', bd: '#cfc8b4', fg: '#5c574f' },
};
const txTeam = (id, abbr, level) => ({ id, abbr, level });
// TransactionDto[], newest first (as GET /api/transactions returns them)
window.HOME_TX_OFF = [
  { id: '951654-664126', date: '2026-12-01', type: 'signing', player: { mlbId: 664126, name: 'Pete Fairbanks', pos: 'RHP' }, fromTeam: null, toTeam: txTeam(138, 'STL', 'MLB'), description: 'St. Louis Cardinals signed free agent RHP Pete Fairbanks.', emphasis: 'signed free agent' },
  { id: '951640-693409', date: '2026-12-01', type: 'roster', player: { mlbId: 693409, name: 'César Prieto', pos: '3B' }, fromTeam: null, toTeam: txTeam(138, 'STL', 'MLB'), description: 'St. Louis Cardinals designated 3B César Prieto for assignment.', emphasis: 'designated' },
  { id: '951639-669398', date: '2026-12-01', type: 'roster', player: { mlbId: 669398, name: 'Gage Workman', pos: '3B' }, fromTeam: null, toTeam: txTeam(135, 'SD', 'MLB'), description: 'San Diego Padres designated 3B Gage Workman for assignment.', emphasis: 'designated' },
  { id: '951638-690440', date: '2026-12-01', type: 'roster', player: { mlbId: 690440, name: 'Bradley Hanner', pos: 'RHP' }, fromTeam: null, toTeam: txTeam(147, 'NYY', 'MLB'), description: 'New York Yankees designated RHP Bradley Hanner for assignment.', emphasis: 'designated' },
  { id: '951637-670183', date: '2026-12-01', type: 'roster', player: { mlbId: 670183, name: 'Garrett Acton', pos: 'RHP' }, fromTeam: null, toTeam: txTeam(142, 'MIN', 'MLB'), description: 'RHP Garrett Acton elected free agency.', emphasis: 'elected free agency' },
  { id: '951636-669724', date: '2026-12-01', type: 'roster', player: { mlbId: 669724, name: 'Brenan Hanifee', pos: 'RHP' }, fromTeam: null, toTeam: txTeam(116, 'DET', 'MLB'), description: 'Detroit Tigers designated RHP Brenan Hanifee for assignment.', emphasis: 'designated' },
  { id: '951634-668831', date: '2026-12-01', type: 'trade', player: { mlbId: 668831, name: 'Garrett Stallings', pos: 'RHP' }, fromTeam: txTeam(158, 'MIL', 'MLB'), toTeam: txTeam(117, 'HOU', 'MLB'), description: 'Milwaukee Brewers traded RHP Garrett Stallings to Houston Astros for C Luis De Leon.', emphasis: 'traded' },
  { id: '951457-676566', date: '2026-11-30', type: 'updown', player: { mlbId: 676566, name: 'Shawn Ross', pos: 'C' }, fromTeam: txTeam(141, 'TOR', 'MLB'), toTeam: txTeam(141, 'TOR', 'AAA'), description: 'Toronto Blue Jays sent C Shawn Ross outright to Buffalo Bisons.', emphasis: 'outright' },
  { id: '950771-666211', date: '2026-11-20', type: 'roster', player: { mlbId: 666211, name: 'Taylor Trammell', pos: 'LF' }, fromTeam: null, toTeam: txTeam(117, 'HOU', 'MLB'), description: 'LF Taylor Trammell elected free agency.', emphasis: 'elected free agency' },
  // MOCK — the three rows marked mock-* are INVENTED (fictional players) so "Show older" has
  // older trades & signings to reveal; every other row here is a real move from the API sample.
  { id: 'mock-1', date: '2026-11-21', type: 'trade', player: { mlbId: 0, name: 'Dylan Marsh', pos: 'LHP' }, fromTeam: txTeam(133, 'ATH', 'MLB'), toTeam: txTeam(110, 'BAL', 'MLB'), description: 'Athletics traded LHP Dylan Marsh to Baltimore Orioles for OF Ray Hollis.', emphasis: 'traded' },
  { id: 'mock-2', date: '2026-11-13', type: 'signing', player: { mlbId: 0, name: 'Kenta Morioka', pos: 'RHP' }, fromTeam: null, toTeam: txTeam(136, 'SEA', 'MLB'), description: 'Seattle Mariners signed free agent RHP Kenta Morioka.', emphasis: 'signed free agent' },
  { id: 'mock-3', date: '2026-11-10', type: 'signing', player: { mlbId: 0, name: 'Luis Ortega', pos: 'C' }, fromTeam: null, toTeam: txTeam(117, 'HOU', 'MLB'), description: 'Houston Astros signed free agent C Luis Ortega.', emphasis: 'signed free agent' },
  { id: '950403-694545', date: '2026-11-17', type: 'updown', player: { mlbId: 694545, name: 'Jackson Nezuh', pos: 'RHP' }, fromTeam: txTeam(117, 'HOU', 'AAA'), toTeam: txTeam(117, 'HOU', 'MLB'), description: 'Houston Astros selected the contract of RHP Jackson Nezuh from Sugar Land Space Cowboys.', emphasis: 'selected the contract' },
];
// INVENTED, same shape: the trade-deadline window (only shown in-season when the window is open)
window.HOME_TX_DEADLINE = [
  { id: 'd1', date: '2026-08-03', type: 'trade', player: { mlbId: 663656, name: 'Kyle Tucker', pos: 'RF' }, fromTeam: txTeam(112, 'CHC', 'MLB'), toTeam: txTeam(119, 'LAD', 'MLB'), description: 'Chicago Cubs traded RF Kyle Tucker to Los Angeles Dodgers for SS Nick Doe, RHP Sam Roe and OF Alex Poe.', emphasis: 'traded' },
  { id: 'd2', date: '2026-08-03', type: 'trade', player: { mlbId: 670541, name: 'Yordan Álvarez', pos: 'DH' }, fromTeam: txTeam(117, 'HOU', 'MLB'), toTeam: txTeam(119, 'LAD', 'MLB'), description: 'Houston Astros traded DH Yordan Álvarez to Los Angeles Dodgers for RHP Ben Coe and LHP Tim Loe.', emphasis: 'traded' },
  { id: 'd3', date: '2026-08-03', type: 'updown', player: { mlbId: 806837, name: 'Cam Smith', pos: 'RF' }, fromTeam: txTeam(117, 'HOU', 'AAA'), toTeam: txTeam(117, 'HOU', 'MLB'), description: 'Houston Astros recalled RF Cam Smith from Sugar Land Space Cowboys.', emphasis: 'recalled' },
  { id: 'd4', date: '2026-08-01', type: 'updown', player: { mlbId: 676694, name: 'Jake Meyers', pos: 'CF' }, fromTeam: txTeam(117, 'HOU', 'MLB'), toTeam: txTeam(117, 'HOU', 'AAA'), description: 'Houston Astros optioned CF Jake Meyers to Sugar Land Space Cowboys.', emphasis: 'optioned' },
  { id: 'd5', date: '2026-08-01', type: 'trade', player: { mlbId: 661403, name: 'Emmanuel Clase', pos: 'RHP' }, fromTeam: txTeam(114, 'CLE', 'MLB'), toTeam: txTeam(147, 'NYY', 'MLB'), description: 'Cleveland Guardians traded RHP Emmanuel Clase to New York Yankees for OF Jay Hoe.', emphasis: 'traded' },
];
// LeagueStatusDto.calendar (as the API returns it now)
window.HOME_TX_CALENDAR = [
  { date: '2026-08-03', label: 'Trade deadline · Aug 3' },
  { date: '2026-11-17', label: '40-man roster deadline · Rule 5 protection' },
  { date: '2026-11-20', label: 'Non-tender deadline · Nov 20' },
];
const TX_MAX = 20; // moves per page; the day that crosses it is kept whole
const txAddDays = (iso, n) => { const [y, m, d] = iso.split('-').map(Number); return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10); };
// rows (newest first) → day groups → pages of whole days, each page reaching `max` moves or the end
function txDays(rows) { const days = [];
  rows.forEach(r => { const g = days[days.length - 1]; if (g && g.date === r.date) g.rows.push(r); else days.push({ date: r.date, rows: [r] }); });
  return days; }
function txPages(rows, max) { const pages = []; let cur = null;
  txDays(rows).forEach(g => { if (!cur || cur.n >= max) { cur = { days: [], n: 0 }; pages.push(cur); } cur.days.push(g); cur.n += g.rows.length; });
  return pages; }
const txRange = (from, to) => { const a = txDayLabel(from).date, b = txDayLabel(to).date;
  if (from === to) return a;
  return a.split(' ')[0] === b.split(' ')[0] ? `${a} – ${b.split(' ')[1]}` : `${a} – ${b}`; };
const TX_MONTHS = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
const TX_DAYS = ['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'];
const txDayLabel = iso => { const [y, m, d] = iso.split('-').map(Number); const dt = new Date(Date.UTC(y, m - 1, d)); return { date: `${TX_MONTHS[m - 1]} ${d}`, dow: TX_DAYS[dt.getUTCDay()] }; };

// MLB's sentence verbatim, with the FIRST occurrence of `emphasis` in bold (case-sensitive)
function txText(r) {
  const s = r.description, e = r.emphasis, i = e ? s.indexOf(e) : -1;
  if (i < 0) return s;
  return <>{s.slice(0, i)}<b style={{ color: T.text, fontWeight: 700 }}>{e}</b>{s.slice(i + e.length)}</>;
}
// Clubs: an arrow only when the move goes between two DIFFERENT clubs. One-club moves
// (designations, releases, signings, elected free agency) and moves within one
// organisation (options, outrights, selections) show the one club, no arrow:
// MLB files elected free agency under toTeam even though it's the club he LEFT.
function TxClubs({ from, to }) {
  // match clubs by MLB team id, never by abbreviation: the API sends 'SD', the app's list says 'SDP'
  const club = t => t && Object.values(TEAMS).find(x => x.id === t.id);
  const dot = t => { const team = club(t);
    return team ? <span title={team.name} style={{ display: 'flex' }}><window.TeamDot team={team} size={18} /></span>
      : <span style={{ fontFamily: T.sans, fontSize: HS.xs, fontWeight: 600, color: T.textMuted }}>{t ? t.abbr : ''}</span>; };
  if (from && to && from.id !== to.id) {
    const name = t => (club(t) || { name: t.abbr }).name;
    return <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }} aria-label={`${name(from)} to ${name(to)}`}>{dot(from)}<span aria-hidden="true" style={{ fontFamily: T.mono, fontSize: HS.sm, color: T.textMuted }}>→</span>{dot(to)}</span>;
  }
  return dot(from || to);
}
function TxChip({ type }) {
  const c = TX_CHIP[type];
  return <span style={{ fontFamily: T.sans, fontSize: HS.xs, fontWeight: 700, padding: '2px 8px', borderRadius: 999, background: c.bg, border: `1px solid ${c.bd}`, color: c.fg, whiteSpace: 'nowrap' }}>{c.label}</span>;
}
function TxRow({ r }) {
  return (
    <div style={{ display: 'grid', gridTemplateColumns: '30px minmax(0,1fr) 64px 124px', alignItems: 'center', columnGap: 12, padding: '8px 0', borderTop: `1px solid ${T.border}` }}>
      {/* Most moves involve fringe players with no MLB photo: the shared Headshot shows initials then,
          rather than MLB's generic badge repeated down the list. */}
      <window.Headshot team={Object.values(TEAMS).find(x => x.id === (r.toTeam || r.fromTeam || {}).id)} mlbId={r.player.mlbId} initials={r.player.name.split(' ').map(w => w[0]).slice(0, 2).join('')} size={30} ratio={38 / 30} />
      <div style={{ minWidth: 0 }}>
        <div style={{ display: 'flex', alignItems: 'baseline', gap: 7 }}>
          <a href="#" style={{ fontFamily: T.sans, fontSize: HS.md, fontWeight: 700, color: T.text }}>{r.player.name}</a>
          {r.player.pos && <span style={{ fontFamily: T.mono, fontSize: HS.xs, color: T.textMuted }}>{r.player.pos}</span>}
        </div>
        <div style={{ fontFamily: T.sans, fontSize: HS.base, color: T.textMuted, lineHeight: 1.4, textWrap: 'pretty' }}>{txText(r)}</div>
      </div>
      <div style={{ display: 'flex', justifyContent: 'center' }}><TxClubs from={r.fromTeam} to={r.toTeam} /></div>
      <div style={{ display: 'flex', justifyContent: 'flex-end' }}><TxChip type={r.type} /></div>
    </div>
  );
}
function TxMarker({ text }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 8, margin: '12px 0 4px' }}>
      <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true"><path d="M5 0.8 L9.2 5 L5 9.2 L0.8 5 Z" fill="none" stroke={T.accent} strokeWidth="1.5" /></svg>
      <span style={{ fontFamily: T.sans, fontSize: HS.xs, fontWeight: 700, letterSpacing: '0.06em', textTransform: 'uppercase', color: T.textMuted, whiteSpace: 'nowrap' }}>{text}</span>
      <span style={{ flex: 1, height: 1, background: T.borderStrong }} />
    </div>
  );
}
function TxDay({ g }) {
  const l = txDayLabel(g.date);
  return (
    <div>
      {g.markers.map(m => <TxMarker key={m.label} text={m.label} />)}
      <div style={{ display: 'flex', alignItems: 'baseline', gap: 8, padding: '10px 0 4px' }}>
        <span style={{ fontFamily: T.mono, fontSize: HS.sm, fontWeight: 700, color: T.text }}>{l.date}</span>
        <span style={{ fontFamily: T.sans, fontSize: HS.xs, fontWeight: 600, letterSpacing: '0.06em', textTransform: 'uppercase', color: T.textMuted }}>{l.dow}</span>
      </div>
      {g.rows.map(r => <TxRow key={r.id} r={r} />)}
    </div>
  );
}
// Lockout notice: first thing in the section while major-league moves are frozen.
function TxFrozen({ since }) {
  return (
    <div role="status" style={{ display: 'grid', gridTemplateColumns: '28px minmax(0,1fr)', gap: 12, alignItems: 'start', padding: '14px 16px', marginBottom: 8, background: T.surfaceAlt, border: `1px solid ${T.borderStrong}`, borderRadius: T.r.md }}>
      <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true" style={{ marginTop: 2 }}><rect x="4.5" y="10.5" width="15" height="10" rx="2" fill="none" stroke={T.text} strokeWidth="1.8" /><path d="M8 10.5V7.5a4 4 0 0 1 8 0v3" fill="none" stroke={T.text} strokeWidth="1.8" /></svg>
      <div>
        <div style={{ fontFamily: T.sans, fontSize: HS.md, fontWeight: 700, color: T.text }}>Major-league transactions are frozen</div>
        <div style={{ fontFamily: T.sans, fontSize: HS.base, color: T.textMuted, lineHeight: 1.45, marginTop: 2, maxWidth: 760, textWrap: 'pretty' }}>
          Owners locked out the players on <b style={{ color: T.text }}>{since}</b> after the labor agreement expired. No trades, free-agent signings or 40-man roster moves until a new agreement is reached. The moves below were made before the lockout.
        </div>
      </div>
    </div>
  );
}
// "Your follows": a followed club on either side, or the player himself followed
function txInvolves(r, follows) {
  const teams = new Set(follows.filter(f => f.kind === 'team' && TEAMS[f.k]).map(f => TEAMS[f.k].id)); // by MLB team id
  const names = new Set(follows.filter(f => f.kind !== 'team').map(f => f.name)); // the app matches players by mlbId
  return (r.fromTeam && teams.has(r.fromTeam.id)) || (r.toTeam && teams.has(r.toTeam.id)) || names.has(r.player.name);
}
function txFilter(rows, filter, follows) {
  if (filter === 'deals') return rows.filter(r => r.type === 'trade' || r.type === 'signing');
  if (filter === 'mine') return rows.filter(r => txInvolves(r, follows));
  return rows;
}
const TX_EMPTY = {
  all: 'No moves yet.',
  deals: 'No trades or free-agent signings yet.',
  mine: 'No moves involving the teams and players you follow.',
};
function TransactionsBody({ rows, calendar, follows, filter, lockoutSince, pages: shownPages, max }) {
  const pages = txPages(txFilter(rows, filter, follows), max);
  const shown = pages.slice(0, shownPages);
  const days = shown.flatMap(p => p.days);
  days.forEach(g => { g.markers = calendar.filter(c => c.date === g.date); }); // marker only above a day that has rows
  const next = pages[shownPages]; // what Show older will add
  const nextRange = next && txRange(next.days[next.days.length - 1].date, next.days[0].date);
  const link = { cursor: 'pointer', fontFamily: T.sans, fontSize: HS.base, fontWeight: 700, color: T.accent };
  return (
    <div>
      {lockoutSince && <TxFrozen since={lockoutSince} />}
      {days.length === 0
        ? <div style={{ fontFamily: T.sans, fontSize: HS.base, color: T.textMuted, padding: '10px 0' }}>{TX_EMPTY[filter]}</div>
        : days.map(g => <TxDay key={g.date} g={g} />)}
      {(next || shownPages > 1) && (
        // native checkboxes under labels, like every control here: the key resets them after each use
        <div style={{ display: 'flex', alignItems: 'baseline', gap: 16, padding: '10px 0 0', borderTop: `1px solid ${T.border}` }}>
          {next && <label key={'o' + shownPages} style={link}><input type="checkbox" name="acc-txolder" value={shownPages + 1} style={{ position: 'absolute', opacity: 0, width: 1, height: 1 }} />
            Show older <span style={{ fontWeight: 600, color: T.textMuted }}>· {next.n} {next.n === 1 ? 'move' : 'moves'} · {nextRange}</span></label>}
          {shownPages > 1 && <label key={'f' + shownPages} style={{ ...link, color: T.textMuted }}><input type="checkbox" name="acc-txfewer" style={{ position: 'absolute', opacity: 0, width: 1, height: 1 }} />Back to latest</label>}
        </div>
      )}
    </div>
  );
}
const TX_NOUN = { deals: ['trade or signing', 'trades & signings'], all: ['move', 'moves'], mine: ['move involving your follows', 'moves involving your follows'] };
// Header summary: the first page under the current filter (its dates and count)
function txSummary(rows, follows, filter, max, frozen) {
  const lock = frozen ? 'Frozen · MLB lockout since Dec 2' : null;
  const first = txPages(txFilter(rows, filter, follows), max)[0];
  if (!first) return lock || 'No moves yet';
  const range = txRange(first.days[first.days.length - 1].date, first.days[0].date);
  const noun = TX_NOUN[filter][first.n === 1 ? 0 : 1];
  return [lock, `Latest: ${range}`, `${first.n} ${noun}`].filter(Boolean).join(' · ');
}
const TX_CSS = `
label:has(> input[name^="acc-tx"]):hover { text-decoration: underline; }
label:has(> input[name^="acc-tx"]:focus-visible) { outline: 2px solid currentColor; outline-offset: 2px; border-radius: 3px; }
`;

// Every load starts the same way: In the news open, the rest closed. Nothing is
// remembered between visits, so the page always opens on the news.
const ACC_OPEN = { news: true, offs: false, tx: false, following: false, races: false, chases: false };

// ===== OFF-SEASON section (Dec 13) ==========================================
// Shown World Series → Opening Day, right under In the news. A grid of cards,
// each with its own window (see OFF_CARDS): Labor talks (while locked out),
// Awards, Hall of Fame, Spring training. Facts below are REAL as of Dec 13, 2026
// (awards: BBWAA, Nov 2026; Hall of Fame: 2027 BBWAA ballot; dates: MLB's 2027
// schedule) — but in the app they come from data/editorial feeds, never hard-coded.
const OFF_TODAY = { lock: '2026-12-13', open: '2026-11-21' }; // MOCK "today" per mock state
const offDays = (from, to) => Math.round((Date.parse(to) - Date.parse(from)) / 864e5);
const offTeam = id => Object.values(TEAMS).find(x => x.id === id);
window.HOME_OFF_AWARDS = { // [award, AL [name, teamId], NL [name, teamId], unanimous]
  season: 2026,
  rows: [
    ['MVP', ['Yordan Alvarez', 117], ['Pete Crow-Armstrong', 112], true],
    ['Cy Young', ['Cam Schlittler', 147], ['Jacob Misiorowski', 158], true],
    ['Rookie of the Year', ['Kevin McGonigle', 116], ['Sal Stewart', 113], false],
    ['Reliever of the Year', ['Louis Varland', 141], ['Mason Miller', 135], false],
    ['Manager of the Year', ['Will Venable', 145], ['Pat Murphy', 158], false],
  ],
};
window.HOME_OFF_HOF = {
  cls: 2027, results: '2027-01-19', resultsLabel: 'Jan 19 · 6 PM ET', induction: 'Jul 25',
  onBallot: 27, newcomers: 14,
  watch: [ // name, note
    ['Buster Posey', '1st year'],
    ['Jon Lester', '1st year'],
    ['Chase Utley', '59.1% last year · 4th year'],
    ['Andy Pettitte', '9th of 10 years'],
  ],
};
window.HOME_OFF_SPRING = [ // date, label, approx?
  ['2027-02-09', 'Pitchers & catchers report', true],
  ['2027-02-19', 'Spring games begin', false],
  ['2027-03-24', 'Opening Night', false],
  ['2027-03-25', 'Opening Day', false],
];
window.HOME_OFF_LABOR = {
  since: '2026-12-02', lastLength: 99, // the 2021–22 lockout, days
  updates: [ // newest first: from the news feed, tagged labor
    ['2026-12-10', 'Union rejects a proposal for a shorter season with expanded playoffs'],
    ['2026-12-10', 'First bargaining session since the lockout began, in New York; no movement on a salary cap'],
    ['2026-12-02', 'Owners lock out the players; all major-league transactions frozen'],
  ],
};
const offMD = iso => { const [y, m, d] = iso.split('-').map(Number); return `${TX_MONTHS[m - 1]} ${d}`; };

function OffCard({ eyebrow, title, right, children, wide, span, tone }) {
  return (
    <article style={{ gridColumn: wide ? '1 / -1' : span ? `span ${span}` : 'auto', background: tone === 'alert' ? '#fbf3df' : T.surface, border: `1px solid ${tone === 'alert' ? '#e6d3a1' : T.border}`, borderRadius: T.r.md, padding: '16px 18px 18px', minWidth: 0 }}>
      <div style={{ display: 'flex', alignItems: 'baseline', gap: 12 }}>
        <window.Eyebrow style={{ fontSize: HS.xs, color: tone === 'alert' ? '#7a5c0e' : T.textMuted }}>{eyebrow}</window.Eyebrow>
        <span style={{ flex: 1 }} />
        {right}
      </div>
      <h3 style={{ margin: '6px 0 12px', fontFamily: T.sans, fontSize: HS.lg, fontWeight: 700, letterSpacing: '-0.01em', lineHeight: 1.25, color: T.text }}>{title}</h3>
      {children}
    </article>
  );
}
const offMono = { fontFamily: T.mono, fontVariantNumeric: 'tabular-nums' };
const offSmall = { fontFamily: T.sans, fontSize: HS.sm, color: T.textMuted, lineHeight: 1.5 };

function OffLabor({ today }) {
  const L = window.HOME_OFF_LABOR;
  const day = offDays(L.since, today) + 1;
  const next = window.HOME_OFF_SPRING.find(s => !s[2] && s[0] > today);
  return (
    <OffCard tone="alert" eyebrow="Labor talks" title={<>Lockout · <span style={offMono}>Day {day}</span></>}
      right={<span style={{ ...offSmall, fontSize: HS.xs }}>Since {offMD(L.since)} · last one lasted {L.lastLength} days</span>}>
      <ol style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: 8 }}>
        {L.updates.map(([d, s], i) => (
          <li key={i} style={{ display: 'grid', gridTemplateColumns: '52px 1fr', gap: 10, alignItems: 'baseline' }}>
            <span style={{ ...offMono, fontSize: HS.sm, color: '#7a5c0e', fontWeight: 700 }}>{offMD(d)}</span>
            <span style={{ fontFamily: T.sans, fontSize: HS.base, color: T.text, lineHeight: 1.45 }}>{s}</span>
          </li>
        ))}
      </ol>
      {next && <div style={{ ...offSmall, marginTop: 12, paddingTop: 10, borderTop: '1px solid #e6d3a1' }}>
        First date at risk: <b style={{ color: T.text, fontWeight: 600 }}>{next[1].toLowerCase()}, {offMD(next[0])}</b> · <span style={offMono}>{offDays(today, next[0])}</span> days away
      </div>}
    </OffCard>
  );
}

function OffAwards() {
  const A = window.HOME_OFF_AWARDS;
  const cell = ([name, id]) => { const tm = offTeam(id); return (
    <span style={{ display: 'flex', alignItems: 'center', gap: 7, minWidth: 0 }}>
      {tm && <span title={tm.name} style={{ display: 'flex', flexShrink: 0 }}><window.TeamDot team={tm} size={16} /></span>}
      <span style={{ fontFamily: T.sans, fontSize: HS.base, fontWeight: 600, color: T.text, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{name}</span>
    </span>); };
  const g = { display: 'grid', gridTemplateColumns: '170px minmax(0,1fr) minmax(0,1fr)', gap: '0 16px', alignItems: 'center' };
  return (
    <OffCard span={2} eyebrow="Awards" title={`${A.season} award winners`} right={<span style={{ ...offSmall, fontSize: HS.xs }}>Voted by the BBWAA</span>}>
      <div style={{ ...g, paddingBottom: 6, borderBottom: `1px solid ${T.border}` }}>
        <span />
        <window.Eyebrow style={{ fontSize: HS.xs, color: T.textMuted }}>American League</window.Eyebrow>
        <window.Eyebrow style={{ fontSize: HS.xs, color: T.textMuted }}>National League</window.Eyebrow>
      </div>
      {A.rows.map(([award, al, nl, unan]) => (
        <div key={award} style={{ ...g, padding: '8px 0', borderBottom: `1px solid ${T.border}` }}>
          <span style={{ fontFamily: T.sans, fontSize: HS.sm, fontWeight: 600, color: T.textMuted }}>{award}{unan && <span title="Both winners unanimous" style={{ marginLeft: 6, fontSize: 10, fontWeight: 700, letterSpacing: '.05em', textTransform: 'uppercase', color: T.accent }}>Unanimous</span>}</span>
          {cell(al)}{cell(nl)}
        </div>
      ))}
    </OffCard>
  );
}

function OffHof({ today }) {
  const H = window.HOME_OFF_HOF;
  const d = offDays(today, H.results);
  return (
    <OffCard eyebrow="Hall of Fame" title={`Class of ${H.cls} · results ${H.resultsLabel}`}
      right={<span style={{ ...offSmall, fontSize: HS.xs }}>in <span style={offMono}>{d}</span> days</span>}>
      <div style={{ ...offSmall, marginBottom: 10 }}><span style={offMono}>{H.onBallot}</span> on the ballot · <span style={offMono}>{H.newcomers}</span> first-timers · 75% of the vote to get in · inducted {H.induction}</div>
      <window.Eyebrow style={{ fontSize: HS.xs, color: T.textMuted }}>Names to watch</window.Eyebrow>
      <ul style={{ listStyle: 'none', margin: '6px 0 0', padding: 0 }}>
        {H.watch.map(([n, note]) => (
          <li key={n} style={{ display: 'flex', alignItems: 'baseline', gap: 10, padding: '5px 0', borderTop: `1px solid ${T.border}` }}>
            <span style={{ fontFamily: T.sans, fontSize: HS.base, fontWeight: 600, color: T.text }}>{n}</span>
            <span style={{ flex: 1 }} />
            <span style={{ ...offSmall, fontSize: HS.xs }}>{note}</span>
          </li>
        ))}
      </ul>
    </OffCard>
  );
}

function OffSpring({ today, lockout }) {
  const S = window.HOME_OFF_SPRING;
  const next = S.find(s => !s[2] && s[0] > today);
  return (
    <OffCard eyebrow="Spring training" title={next ? <>{next[1]} in <span style={offMono}>{offDays(today, next[0])}</span> days</> : 'Spring training'}
      right={lockout ? <span style={{ ...offSmall, fontSize: HS.xs, color: '#7a5c0e', fontWeight: 600 }}>Depends on a new labor deal</span> : null}>
      <ul style={{ listStyle: 'none', margin: 0, padding: 0 }}>
        {S.map(([d, label, approx]) => {
          const isNext = next && d === next[0];
          return (
            <li key={label} style={{ display: 'grid', gridTemplateColumns: '84px 1fr auto', gap: 10, alignItems: 'baseline', padding: '6px 0', borderTop: `1px solid ${T.border}` }}>
              <span style={{ ...offMono, fontSize: HS.sm, fontWeight: 700, color: isNext ? T.accent : T.text }}>{approx ? '~' : ''}{offMD(d)}</span>
              <span style={{ fontFamily: T.sans, fontSize: HS.base, color: T.text, fontWeight: isNext ? 700 : 400 }}>{label}</span>
              <span style={{ ...offSmall, fontSize: HS.xs }}>{approx ? 'varies by club' : <><span style={offMono}>{offDays(today, d)}</span> days</>}</span>
            </li>
          );
        })}
      </ul>
      {lockout && <div style={{ ...offSmall, marginTop: 10 }}>Dates are MLB's schedule; they hold only if a deal is reached in time.</div>}
    </OffCard>
  );
}

// OFF-SEASON CALENDAR (Dec 13, item #13): the winter's key dates in one list — done ones
// ticked and muted, the next one highlighted, postponed ones flagged. From league status
// `calendar` (the same list that puts the trade-deadline / non-tender markers into the
// Transactions ledger). REAL dates for 2026–27. `lock` rows exist only once the lockout has
// begun; `open` rows are what the calendar said before it.
window.HOME_OFF_CALENDAR = [
  { date: '2026-11-02', label: 'Free agents can sign with any club' },
  { date: '2026-11-17', label: 'Rule 5 protection deadline', note: 'Last day to add prospects to the 40-man roster' },
  { date: '2026-11-20', label: 'Non-tender deadline', note: 'Unsigned players not offered a contract become free agents' },
  { date: '2026-12-02', label: 'Lockout begins', note: 'Major-league transactions frozen', lock: true },
  { date: '2026-12-09', label: 'Rule 5 Draft', note: 'Minor-league phase held (61 picks); major-league phase postponed', status: 'Postponed', lock: true },
  { date: '2026-12-09', label: 'Rule 5 Draft', note: 'Winter Meetings', open: true },
  { date: '2027-01-19', label: 'Hall of Fame results' },
  { date: '2027-02-09', label: 'Pitchers & catchers report', approx: true },
  { date: '2027-02-19', label: 'Spring games begin' },
  { date: '2027-03-25', label: 'Opening Day' },
];
function OffCalendar({ today, lockout }) {
  const rows = window.HOME_OFF_CALENDAR.filter(r => (lockout ? !r.open : !r.lock));
  const next = rows.find(r => r.date > today && !r.approx);
  return (
    <OffCard eyebrow="Off-season calendar" title="Key dates" right={<span style={{ ...offSmall, fontSize: HS.xs }}>Done dates ticked</span>}>
      <ol style={{ listStyle: 'none', margin: 0, padding: 0 }}>
        {rows.map((r, i) => {
          const done = r.date <= today, isNext = r === next;
          return (
            <li key={i} style={{ display: 'grid', gridTemplateColumns: '16px 58px 1fr', gap: 8, alignItems: 'baseline', padding: '6px 0', borderTop: i ? `1px solid ${T.border}` : 'none' }}>
              <span aria-hidden="true" style={{ fontSize: 12, color: done ? T.textFaint : isNext ? T.accent : T.borderStrong }}>{done ? '✓' : isNext ? '●' : '○'}</span>
              <span style={{ ...offMono, fontSize: HS.sm, fontWeight: 700, color: done ? T.textFaint : isNext ? T.accent : T.text }}>{r.approx ? '~' : ''}{offMD(r.date)}</span>
              <span style={{ minWidth: 0 }}>
                <span style={{ fontFamily: T.sans, fontSize: HS.base, fontWeight: isNext ? 700 : 500, color: done ? T.textMuted : T.text }}>{r.label}</span>
                {r.status && <span style={{ marginLeft: 7, fontSize: 10, fontWeight: 700, letterSpacing: '.05em', textTransform: 'uppercase', color: '#7a5c0e', background: '#fbf3df', border: '1px solid #e6d3a1', borderRadius: 999, padding: '1px 6px' }}>{r.status}</span>}
                {r.note && <span style={{ display: 'block', ...offSmall, fontSize: HS.xs, marginTop: 1 }}>{r.note}</span>}
              </span>
            </li>
          );
        })}
      </ol>
    </OffCard>
  );
}

function offSummary(today, lockout) {
  const L = window.HOME_OFF_LABOR, H = window.HOME_OFF_HOF;
  const next = window.HOME_OFF_SPRING.find(s => !s[2] && s[0] > today);
  return [
    lockout ? `Lockout day ${offDays(L.since, today) + 1}` : `${window.HOME_OFF_AWARDS.season} awards`,
    `Hall of Fame results in ${offDays(today, H.results)} days`,
    next ? `${next[1]} in ${offDays(today, next[0])} days` : null,
  ].filter(Boolean).join(' · ');
}

function OffSeasonBody({ today, lockout }) {
  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(360px, 1fr))', gap: 16, alignItems: 'start' }}>
      {lockout && <OffLabor today={today} />}
      <OffAwards />
      <OffHof today={today} />
      <OffSpring today={today} lockout={lockout} />
      <OffCalendar today={today} lockout={lockout} />
    </div>
  );
}

// FOLLOWING · STATUS (Dec 13): a followed player off the active roster shows a pill after
// his name (IL, day-to-day, paternity/bereavement/restricted list, or the minor-league level
// he was sent to — you keep following him); a followed club shows its IL count when > 0.
// In season only: the IL is cleared after the season, so off-season rows carry no pill.
// MOCK — Tucker's injury is INVENTED to show the state; the Astros count matches the team page mock.
const FOLLOW_STATUS_IN = {
  'Houston Astros': { status: { kind: 'count', n: 4, title: '4 on the injured list' } },
  'Kyle Tucker': { status: { kind: 'il', label: '10-day IL', title: '10-day IL · right wrist · eligible Sep 24' },
    tiles: ['Right wrist · eligible Sep 24', '.311 · 31 HR · 96 RBI'] },
};

window.HomeAccordionScreen = function HomeAccordionScreen({ initialSeason = 'in', initialLayout = 'A' }) {
  const [season, setSeason] = React.useState(initialSeason); // MOCK — in / off
  const [show, setShow] = React.useState(ACC_SEASONS[initialSeason].show); // MOCK — which sections are on the page
  const [layout, setLayout] = React.useState(initialLayout); // MOCK — news option A / B
  const [idx, setIdx] = React.useState(0);     // option A: current card
  const [start, setStart] = React.useState(0); // option B: first card in the window
  const [open, setOpen] = React.useState(ACC_OPEN);
  const toggle = k => isOpen => setOpen(o => (o[k] === isOpen ? o : { ...o, [k]: isOpen }));
  const [rawFollows, setFollows] = React.useState(window.HOME_FOLLOWING);
  const follows = React.useMemo(() => {
    const list = season === 'off'
      ? rawFollows.map(f => ({ ...f, live: false, tiles: window.HOME_ACC_FOLLOW_OFF[f.name] || f.tiles }))
      : rawFollows.map(f => (FOLLOW_STATUS_IN[f.name] ? { ...f, ...FOLLOW_STATUS_IN[f.name] } : f));
    return list.slice().sort((a, b) => (b.live ? 1 : 0) - (a.live ? 1 : 0));
  }, [rawFollows, season]);
  const [managing, setManaging] = React.useState(false);
  const [chaseLg, setChaseLg] = React.useState('al');
  const [txFilterV, setTxFilterV] = React.useState('deals'); // Transactions filter, default Trades & signings: all / deals / mine (your follows)
  const [txPagesV, setTxPagesV] = React.useState(1); // pages shown (Show older appends one)
  const [txMax, setTxMax] = React.useState(20); // MOCK — 20 is the spec; 3 only to demo paging on the small sample
  const [lockout, setLockout] = React.useState(false); // MOCK — off-season lockout state
  const items = newsItems(season, follows);
  const races = window.HOME_SEPT_TEAMS;
  const chases = window.HOME_CHASES_RUNIN;
  const live = follows.filter(f => f.live).length;
  const newsCount = items.length;
  const col = { maxWidth: 1240, margin: '0 auto' };
  const two = { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(340px, 1fr))', gap: 24, alignItems: 'start' };
  const anyShown = Object.values(show).some(Boolean);

  // ONE native 'change' listener for every control on the page.
  const rootRef = React.useRef(null);
  React.useEffect(() => {
    const el = rootRef.current; if (!el) return;
    const on = e => {
      const t = e.target; if (!t || !t.name) return;
      if (t.name === 'acc-season') { setSeason(t.value); setShow(ACC_SEASONS[t.value].show); setIdx(0); setStart(0); setTxPagesV(1); }
      else if (t.name === 'acc-layout') setLayout(t.value);
      else if (t.name === 'acc-sec') setShow(s => ({ ...s, [t.value]: t.checked }));
      else if (t.name === 'acc-lg') setChaseLg(t.value);
      else if (t.name === 'acc-tx') { setTxFilterV(t.value); setTxPagesV(1); }
      else if (t.name === 'acc-txolder') setTxPagesV(Number(t.value));
      else if (t.name === 'acc-txmax') { setTxMax(Number(t.value)); setTxPagesV(1); }
      else if (t.name === 'acc-txfewer') setTxPagesV(1);
      else if (t.name === 'acc-lock') setLockout(t.value === 'on');
      else if (t.name.indexOf('news-a') === 0) setIdx(Number(t.value));
      else if (t.name.indexOf('news-b') === 0) setStart(Number(t.value));
    };
    el.addEventListener('change', on);
    return () => el.removeEventListener('change', on);
  }, []);

  return (
    <div ref={rootRef} style={{ width: '100%', background: T.bg, color: T.text, fontFamily: T.sans, minHeight: 900, ...ctrlVars() }}>
      <style>{ACC_CSS + CTRL_CSS + TX_CSS}</style>
      <window.BrandHeader active="home" colStyle={col} iqContext="Today across the league" iqScope={{ kind: 'league' }} />
      <div style={col}>
        <window.PageTitle title="Home" subtitle={season === 'off' && lockout ? 'Sunday, December 13' : ACC_SEASONS[season].date} />
        <div style={{ padding: '2px 28px 40px' }}><div style={{ borderBottom: anyShown ? `1px solid ${T.borderStrong}` : 'none' }}>

          {show.news && <AccSection id="news" label="In the news" open={open.news} onToggle={toggle('news')}
            summary={open.news ? null : (season === 'off' ? `2026 World Series champions · ${newsCount} items` : `Today's games · ${newsCount} items`)}>
            {layout === 'A'
              ? <NewsDeck key={'a' + season} items={items} idx={Math.min(idx, items.length - 1)} setIdx={setIdx} name={`news-a-${season}`} />
              : <NewsList key={'b' + season} items={items} start={Math.min(start, Math.max(0, items.length - B_SHOWN))} setStart={setStart} name={`news-b-${season}`} />}
          </AccSection>}

          {show.offs && season === 'off' && (() => {
            const today = lockout ? OFF_TODAY.lock : OFF_TODAY.open;
            return <AccSection id="offs" label="Off-season" open={open.offs} onToggle={toggle('offs')} summary={offSummary(today, lockout)}>
              <OffSeasonBody today={today} lockout={lockout} />
            </AccSection>;
          })()}

          {show.tx && (() => {
            const rows = (season === 'off' ? window.HOME_TX_OFF : window.HOME_TX_DEADLINE).slice().sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0)); // newest first
            const frozen = season === 'off' && lockout;
            return <AccSection id="tx" label="Transactions" open={open.tx} onToggle={toggle('tx')}
              summary={txSummary(rows, follows, txFilterV, txMax, frozen)}
              right={<NativeSeg name="acc-tx" label="Show" value={txFilterV} items={[['deals', 'Trades & signings'], ['all', 'All'], ['mine', 'Your follows']]} />}>
              <TransactionsBody rows={rows} calendar={window.HOME_TX_CALENDAR} follows={follows} filter={txFilterV} pages={txPagesV} max={txMax} lockoutSince={frozen ? 'Dec 2' : null} />
            </AccSection>;
          })()}

          {show.following && <AccSection id="following" label="Following" open={open.following} onToggle={toggle('following')}
            summary={follows.length ? `${follows.length} followed${live ? ` · ${live} playing now` : ''}` : 'Nothing followed yet'}
            right={follows.length ? <button type="button" onClick={() => setManaging(m => !m)} style={{ background: 'none', border: 'none', padding: 0, fontFamily: T.sans, fontSize: HS.sm, fontWeight: 600, color: T.accent, cursor: 'pointer' }}>Manage</button> : null}>
            {managing && (
              <div style={{ maxWidth: 420, marginBottom: 16 }}>
                <ManagePanel list={follows} onClose={() => setManaging(false)}
                  onRemove={name => setFollows(fs => fs.filter(f => f.name !== name))}
                  onAdd={r => setFollows(fs => fs.concat([{ ...r, tiles: ['Season line pending'] }]))} />
              </div>
            )}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(300px, 1fr))', columnGap: 32 }}>
              {follows.map(f => <RailRow key={f.name + season} f={f} />)}
            </div>
          </AccSection>}

          {show.races && <AccSection id="races" label="Races" open={open.races} onToggle={toggle('races')}
            summary="9 games left in the regular season">
            <div style={two}>
              <div>
                <GroupLabel>Divisions</GroupLabel>
                <div style={{ marginTop: 9 }}>{races.filter(r => !r.wc).map(r => <RaceCard key={r.id} r={r} />)}</div>
              </div>
              <div style={colRule}>
                <GroupLabel>Wild card</GroupLabel>
                <div style={{ marginTop: 9 }}>{races.filter(r => r.wc).map(r => <RaceCard key={r.id} r={r} />)}</div>
              </div>
            </div>
          </AccSection>}

          {show.chases && <AccSection id="chases" label="Chases" open={open.chases} onToggle={toggle('chases')}
            summary="Individual leaders · top three"
            right={<NativeSeg name="acc-lg" label="League" value={chaseLg} items={[['al', 'AL'], ['nl', 'NL']]} />}>
            <div style={two}>
              <div>
                <GroupLabel>Hitting</GroupLabel>
                <div style={{ marginTop: 9 }}>{chases.hitting.map(c => <ChaseCard key={c.id} c={c} lg={chaseLg} />)}</div>
              </div>
              <div style={colRule}>
                <GroupLabel>Pitching</GroupLabel>
                <div style={{ marginTop: 9 }}>{chases.pitching.map(c => <ChaseCard key={c.id} c={c} lg={chaseLg} />)}</div>
              </div>
            </div>
          </AccSection>}
        </div></div>
      </div>

      <window.SiteFooter maxWidth={1240} />

      {/* MOCK CONTROL — NOT FOR PORT. Its own row at the foot, never over the page. */}
      <div style={col}>
        <div style={{ margin: '0 28px 28px', padding: '10px 13px', display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8, background: T.surfaceAlt, border: `1px dashed ${T.borderStrong}`, borderRadius: T.r.md }}>
          <window.Eyebrow style={{ fontSize: HS.xs, color: T.textMuted }}>Mock states · not for port</window.Eyebrow>
          <span style={{ flex: 1 }} />
          <window.Eyebrow style={{ fontSize: HS.xs, color: T.textMuted }}>News</window.Eyebrow>
          <NativeSeg name="acc-layout" label="News layout" value={layout} items={[['A', 'A · One + stack'], ['B', 'B · Two + arrows']]} />
          <span style={{ width: 8 }} />
          <window.Eyebrow style={{ fontSize: HS.xs, color: T.textMuted }}>Season</window.Eyebrow>
          <NativeSeg name="acc-season" label="Season" value={season} items={[['in', 'In-season'], ['off', 'Off-season']]} />
          {season === 'off' && <><span style={{ width: 8 }} /><window.Eyebrow style={{ fontSize: HS.xs, color: T.textMuted }}>Lockout</window.Eyebrow>
            <NativeSeg name="acc-lock" label="Lockout" value={lockout ? 'on' : 'off'} items={[['off', 'No'], ['on', 'Yes · Dec 13']]} /></>}
          <span style={{ width: 8 }} />
          <window.Eyebrow style={{ fontSize: HS.xs, color: T.textMuted }}>Tx page</window.Eyebrow>
          <NativeSeg name="acc-txmax" label="Transactions per page" value={String(txMax)} items={[['20', '20'], ['3', '3 · demo']]} />
          <span style={{ width: 8 }} />
          <window.Eyebrow style={{ fontSize: HS.xs, color: T.textMuted }}>Sections</window.Eyebrow>
          {/* keyed by season: switching season resets which sections are ticked */}
          <React.Fragment key={season}>
            {[['news', 'In the news'], ['offs', 'Off-season'], ['tx', 'Transactions'], ['following', 'Following'], ['races', 'Races'], ['chases', 'Chases']].map(([k, l]) => (
              <NativeChip key={k} name="acc-sec" value={k} label={l} on={show[k]} />
            ))}
          </React.Fragment>
        </div>
      </div>
    </div>
  );
};
