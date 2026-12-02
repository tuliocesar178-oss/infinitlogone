# GPS tracking validation — 2026-12-02

## Previous delays
- Automatic capture was mounted only on driver home and stopped on navigation between pages.
- Automatic persistence did not update the order coordinate snapshot; full board reads could restore older order coordinates.
- Navigation and automatic tracking persisted independently, without atomicity, capture timestamps or durable retry.
- GPS updates invalidated a full operational query; client local points could permanently override newer fetched snapshots.
- A registration trigger referenced a client-only field while updating drivers, rejecting authenticated GPS writes.

## Implemented and verified
- One shared high-accuracy browser sensor subscription, owned by the driver layout for every active trip; navigation consumes the same sensor and supplies road metrics.
- AES-GCM encrypted, user-scoped IndexedDB retry queue; non-extractable local keys, immutable sample IDs, server acknowledgement before removal.
- Authorized atomic database history/order/driver update; late samples are historical and cannot regress snapshots. Capture, send and receipt timestamps are separate.
- Private per-order Broadcast doorbell carries no coordinates. Subscribers read a narrow latest-point server function under caller RLS. This intentionally retains a short read after each signal; it is not direct driver-to-map coordinate Broadcast.
- Timestamp-aware map animation between confirmed endpoints only, shortest-angle heading, stable map instances, no extrapolated coordinates. Client planned route preserved.
- Full-board position regressions prevented; GPS does not trigger broad metadata queries. Periodic reconciliation remains.
- Admin diagnostics record capture/send/server/map and animation completion. Browser/server offset is estimated; device clock offset is not calibrated and no field latency target is claimed.
- Replay no longer truncates at the first 2,000 points.
- Registration trigger branches on record type before accessing fields; driver approval restrictions remain intact.

## Results
- 19 Vitest tests and 7 navigation Bun tests passed (26 total).
- Authenticated temporary driver with two isolated orders: one active watcher remained after changing pages; four queued offline readings recovered; final history had nine unique sample IDs. No uncaught browser exception. Expected disconnected-network and GPS errors appeared while offline.
- Database tests: duplicate acknowledgement returned original receipt; late sample preserved newer snapshot; invalid distance, unauthorized order and impersonated driver rejected; driver approval change rejected; no other-driver history readable.
- Authenticated administrative map: private channels connected; screenshot showed received samples, speed, online state and completed animation measurements. Desktop and mobile screenshots captured, no horizontal overflow. Timing script's dynamic module import caused a reload and returned an empty diagnostic array, so its 691–885 ms elapsed values are not reliable end-to-end measurements and are explicitly excluded.
- Client visual verification was blocked: requester's account has driver role and redirects to driver home. No real trip was modified or GPS simulated on a real trip.
- Temporary orders, positions and roles were removed after testing.

## Remaining constraints
- Locate native Android project before implementing Fused Location/foreground location service. PWA cannot guarantee capture when minimized, locked or killed.
- Physical 30-minute motion/network/battery tests and multiple real drivers remain required; median <2 s / P95 <5 s goals are not verified.
- Verify client portal with an authorized client session.
- Direct coordinate Broadcast before persistence is not implemented; current private data-free doorbell + authorized latest-point read is the supported privacy-preserving transport.