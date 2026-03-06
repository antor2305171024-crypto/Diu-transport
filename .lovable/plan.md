

## Plan: Enhanced Student Map with Arrival Predictions & Improved Bus Details

### What exists now
- OpenStreetMap + Leaflet.js map with OSRM road-following routes (already working)
- Custom animated bus icons with color-coded seat status
- Route filter chips, stop markers, route polylines
- Basic bus detail panel (ETA, distance, capacity)
- Best bus recommendation

### What needs to be added/improved

#### 1. Enhanced Bus Click Panel — Show more details
Currently clicking a bus shows: bus number, seat status, ETA, distance, capacity.
**Add**: driver name, current speed, nearest stop name + distance to it.

- Fetch driver name by joining `bus_locations.driver_id` → `profiles` table
- Update `fetchBuses` query to include `profiles` via driver_id
- Calculate nearest stop from `routesWithStops` data for each bus
- Show speed in km/h from `bus.speed`

#### 2. Bus Arrival Prediction Ticker
A scrolling/animated notification bar at the bottom showing live predictions like:
- "Bus-03 arriving in 4 minutes"
- "Bus-05 arriving in 9 minutes"  
- "Bus-02 almost full"

- Compute ETA from each active bus to the user's location
- Show seat warnings for buses that are nearly full
- Auto-rotating banner using framer-motion AnimatePresence
- Only show when no bus is selected and buses exist

#### 3. Stop popups show distance from nearest bus
When clicking a stop marker, show which bus is closest and how far away.

### Technical approach

**File: `src/pages/StudentMap.tsx`**

1. Update `BusWithDetails` interface to include `driver_name?: string`
2. Update `fetchBuses` to join profiles: `.select('*, buses:bus_id(bus_number, capacity), profiles:driver_id(full_name)')`
3. Add helper `findNearestStop(bus, routesWithStops)` returning stop name + distance
4. Add arrival prediction ticker component rendered above the bottom panel
5. Enhance selected bus panel with driver name, speed, nearest stop info
6. Enhance stop marker popups to show nearest bus distance

No database changes needed — all data already exists.

### UI Layout (bottom of screen, no bus selected)
```text
┌─────────────────────────────────┐
│ 🚌 Bus-03 arriving in 4 min    │  ← auto-rotating ticker
│ 🔴 Bus-02 almost full          │
└─────────────────────────────────┘
```

### Selected bus panel additions
```text
┌─────────────────────────────────┐
│  [Bus Icon]  Bus-03             │
│              Driver: Rahim      │
│              Seats Available    │
├─────────┬──────────┬────────────┤
│  4 min  │  2.3 km  │  35 km/h  │
│  ETA    │  away    │  speed    │
├─────────┴──────────┴────────────┤
│  📍 Next stop: Shyamoli Square  │
│     0.8 km away                 │
└─────────────────────────────────┘
```

