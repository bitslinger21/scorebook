/*
 * Copyright (c) 2025-2027 Pete DeLine. All rights reserved.
 *
 * This file is part of Scorebook, proprietary software
 * owned by Pete DeLine.
 */

import { rosterCounts } from './teams-roster-counts.service';

const p = (id: number, code = 'A') => ({ person: { id }, status: { code } });
const range = (n: number, from = 1) =>
  Array.from({ length: n }, (_, i) => from + i);

describe('roster counts', () => {
  it('in season: 26 active, 40-man without the 60-day IL', () => {
    // Astros, Jul 1, 2026: 26 active, 46 on MLB's 40-man list, 5 on the 60-day IL
    const active = range(26).map((id) => p(id));
    const forty = [
      ...active,
      ...range(15, 27).map((id) => p(id, 'RM')),
      ...range(5, 42).map((id) => p(id, 'D60')),
    ];
    expect(rosterCounts(active, forty)).toEqual({ active: 26, fortyMan: 41 });
  });

  it('off-season: MLB returns the 40-man as the active list → active is null, never 40', () => {
    const forty = range(40).map((id) => p(id));
    expect(rosterCounts(forty, forty)).toEqual({ active: null, fortyMan: 40 });
  });

  it('a different set of the same size is still a real active roster', () => {
    const active = range(26).map((id) => p(id));
    const forty = range(26, 10).map((id) => p(id));
    expect(rosterCounts(active, forty).active).toBe(26);
  });
});
