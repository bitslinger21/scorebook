/*
 * Copyright (c) 2025-2027 Pete DeLine. All rights reserved.
 *
 * This file is part of Scorebook, proprietary software
 * owned by Pete DeLine.
 */

import type { ReactElement } from "react";
import AppRoutes from "./AppRoutes";
import { AlertsProvider } from "./components/alerts/AlertsProvider";
import { SiteFooter } from "./components/layout/SiteFooter";
import "./App.css";

export default function App(): ReactElement {
  return (
    <AlertsProvider>
      <div className="app-shell">
        <main className="app-main">
          <AppRoutes />
        </main>
        <SiteFooter />
      </div>
    </AlertsProvider>
  );
}
