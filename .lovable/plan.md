

## Plan: /driver Route কে Login ছাড়া Accessible করা

### সমস্যা
বর্তমানে `/driver` route এ যেতে হলে Supabase auth login করতে হয়। Driver দের শুধু bus number + password দিয়ে access করা উচিত।

### সমাধান
Bus password-ই হবে driver authentication — Supabase user login লাগবে না।

---

### Changes

**1. App.tsx — Remove ProtectedRoute from /driver**
- `/driver` route থেকে `ProtectedRoute` wrapper সরিয়ে সরাসরি `<DriverApp />` render করা হবে।

**2. Edge Functions — Remove JWT requirement, use bus password instead**

- **`verify-bus-password/index.ts`**: JWT auth check সরানো হবে। শুধু bus_id + password verify করবে, কোনো login লাগবে না।

- **`update-bus-location/index.ts`**: JWT auth check সরানো হবে। পরিবর্তে request body তে `bus_id` + `bus_password` নেবে এবং `verify_bus_password` RPC দিয়ে verify করবে। Verified হলেই location update হবে। `driver_id` field এ NULL যাবে (কারণ কোনো auth user নেই)।

**3. DriverApp.tsx — Remove auth dependency**
- `useAuth()` import ও `signOut` call সরানো হবে।
- Logout button কে একটি simple "Exit" button এ পরিবর্তন করা হবে যা `/` তে navigate করবে।
- `sendLocation` ও `stopTracking` calls এ `bus_password` পাঠানো হবে (state এ সংরক্ষিত bus password ব্যবহার করে)।
- `verify-bus-password` invoke করার সময় anon key header manually set করা হবে (auth token ছাড়া)।

**4. Edge Function config — Set verify_jwt = false**
- `supabase/config.toml` এ driver-related functions এর জন্য `verify_jwt = false` সেট করা হবে, যাতে unauthenticated calls accept হয়।

---

### Security
- Bus password verification edge function এ server-side হচ্ছে — client শুধু password পাঠাচ্ছে।
- প্রতিটি location update এ bus password re-verify হবে, তাই unauthorized update সম্ভব না।
- Admin dashboard ও student map এ কোনো পরিবর্তন হবে না।

