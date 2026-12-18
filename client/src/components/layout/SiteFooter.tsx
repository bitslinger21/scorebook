/*
 * Copyright (c) 2025-2027 Pete DeLine. All rights reserved.
 *
 * This file is part of Scorebook, proprietary software
 * owned by Pete DeLine.
 */

import type { ReactElement } from "react";
import { usePageWidth } from "./pageWidth";
import { SITE_FOOTER_TEXT } from "./siteFooterText";
import "./SiteFooter.css";

// Data attribution and disclaimer on every page (PROMPT_site_footer.md),
// rendered once by the app shell below all page content. Ported from
// SiteFooter in holistic/shared.jsx.
export function SiteFooter(): ReactElement {
  const year = new Date().getFullYear();
  const maxWidth = usePageWidth();
  return (
    <footer className="site-footer" role="contentinfo">
      <div className="site-footer__inner" style={{ maxWidth }}>
        <div className="site-footer__notes">
          <p>{SITE_FOOTER_TEXT.attribution(year)}</p>
          <p>{SITE_FOOTER_TEXT.trademarks}</p>
        </div>
        <p className="site-footer__copy">{SITE_FOOTER_TEXT.copyright(year)}</p>
      </div>
    </footer>
  );
}
