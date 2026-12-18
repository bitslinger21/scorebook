/*
 * Copyright (c) 2025-2027 Pete DeLine. All rights reserved.
 *
 * This file is part of Scorebook, proprietary software
 * owned by Pete DeLine.
 */

// Site footer wording (PROMPT_site_footer.md §1), kept in one place so it can
// change without touching layout. PROVISIONAL until the MLB data-licence
// terms are checked; they may prescribe exact text.

const COPYRIGHT_FROM = 2025;

export const SITE_FOOTER_TEXT = {
  attribution: (year: number): string =>
    `Data © ${year} MLB Advanced Media, L.P. Not affiliated with or endorsed by Major League Baseball or MLB Advanced Media.`,
  trademarks: "Team names, logos and player images are trademarks of their respective owners.",
  // First published 2025 (fixed); the range ends at the current year.
  copyright: (year: number): string =>
    year > COPYRIGHT_FROM ? `© ${COPYRIGHT_FROM}–${year} Pete DeLine` : `© ${COPYRIGHT_FROM} Pete DeLine`,
};
