

## Plan: Fix Route Search — Name-Based Matching & Deduplicated Stops

### Problem
When you select "Dhanmondi" and "DSC" in the route search, the system fails because:
1. **Duplicate stops in search list** — "Daffodil Smart City" appears 10 times (once per route). Same for "Dhanmondi".
2. **Matching uses `stop.id`** — If you pick "Dhanmondi" from R5's row and "DSC" from R1's row, their IDs belong to different routes, so no match is found.
3. **OSRM only gets the segment stops** — Even when matched, it only sends a few waypoints. For a complete road-following path like Google Maps, all intermediate stops must be sent to OSRM in order.

### Solution — Single file change: `src/pages/StudentMap.tsx`

#### 1. Deduplicate stops in search list
- Group `allStops` by stop **name** (case-insensitive trim).
- Show each unique stop name once, with small badges showing which routes serve it (e.g., "R1, R5, R7").
- Store the selected stop by **name** instead of **id**.

#### 2. Match routes by stop name, not ID
- Update `matchingRouteSegment` logic:
  - For each route, check if it has stops whose **name** matches both `originStopName` and `destinationStopName`.
  - If found, extract the segment between origin and destination (inclusive), sorted by `stop_order`.
  - If multiple routes match, pick the one with the fewest stops in the segment (shortest path).

#### 3. Send ALL segment stops to OSRM for complete road path
- Currently `fetchOSRMRoute` receives the matched segment stops — this is correct.
- Ensure all intermediate stops between origin and destination on the matched route are included, in `stop_order` sequence. This gives OSRM enough waypoints to trace the full road path (like Google Maps).

#### 4. State changes
- `originStop` / `destinationStop`: change from storing `stop.id` (string) to storing **stop name** (string).
- `allStops` memo stays, but add a `uniqueStops` memo that deduplicates by name, each entry listing route names/colors it belongs to.
- `filteredStops` filters `uniqueStops` instead of `allStops`.
- Search result UI: show stop name once with route badges, not repeated rows.

#### 5. Display matched route info
- Show "Via R1 — Dhanmondi ↔ DSC" with the full stop list: Dhanmondi → Shyamoli Square → Technical Mor → ... → DSC.
- The yellow highlight polyline follows the actual road via OSRM through all 11 stops.

### No database changes needed.

