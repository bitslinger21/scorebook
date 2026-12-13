// Site footer wording (PROMPT_site_footer.md §1), kept in one place so it can
// change without touching layout. PROVISIONAL until the MLB data-licence
// terms are checked; they may prescribe exact text.

export const SITE_FOOTER_TEXT = {
  attribution: (year: number): string =>
    `Data © ${year} MLB Advanced Media, L.P. Not affiliated with or endorsed by Major League Baseball or MLB Advanced Media.`,
  trademarks: "Team names, logos and player images are trademarks of their respective owners.",
  copyright: (year: number): string => `© ${year} Scorebook`,
};
