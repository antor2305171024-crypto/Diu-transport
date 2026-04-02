

## সমস্যা বিশ্লেষণ

**Welcome Animation সমস্যা:** Welcome sequence-এ Step 2 (routes zoom in) শেষ হওয়ার পর Step 3 (zoom out) এবং Step 4 (live location) সঠিক ক্রমে চলে — কিন্তু intro শেষ হলে (`setIntroDone(true)`) তৎক্ষণাৎ **bus fitBounds effect** (line 488) fire করে এবং camera কে routes+buses-এ ফিরিয়ে নিয়ে যায়, ফলে user location-এ zoom থেকে যায় বা jump করে।

**Speed Indicator:** Bus marker-এ speed badge (`speedBadge`) দেখাচ্ছে — এটা remove করতে হবে।

**Ticker:** Ticker hook এবং UI ঠিক আছে, তবে ticker শুধু active bus থাকলে items দেখায়।

---

## পরিকল্পনা

### Step 1: Welcome Animation ঠিক করা (`StudentMap.tsx`)

Welcome sequence-এর পরে bus fitBounds যেন fire না করে:
- `setIntroDone(true)` করার সাথে সাথে `busFitDoneRef.current = true` সেট করে দেব, যাতে bus fitBounds effect skip হয়
- এতে intro শেষে camera user location-এ stable থাকবে, bus fitBounds সেটা override করবে না

Welcome sequence নিজে ঠিক আছে (Globe → Bangladesh → Routes zoom in → Zoom out → Live location)। শুধু post-intro racing effect block করতে হবে।

### Step 2: Speed Indicator Remove (`StudentMap.tsx`)

`createBusMarkerEl` function থেকে:
- `speedBadge` element creation (lines 78-81) remove
- `inner.appendChild(speedBadge)` (line 86) remove
- `getSpeedColor` function (lines 43-48) remove (unused হয়ে যাবে)
- Speed-related params (`speed` parameter) bus marker থেকে remove
- Marker height adjust (90px → ~75px since no speed badge)

### Step 3: Ticker যাচাই

Ticker code ইতিমধ্যে সঠিক — `useTickerState` hook থেকে items generate হচ্ছে এবং UI তে দেখাচ্ছে। কোনো পরিবর্তন লাগবে না যদি না specific কোনো visual issue থাকে।

---

## পরিবর্তিত ফাইলসমূহ

| File | Change |
|---|---|
| `src/pages/StudentMap.tsx` | Fix welcome→busFit race; remove speed badge from bus markers |

