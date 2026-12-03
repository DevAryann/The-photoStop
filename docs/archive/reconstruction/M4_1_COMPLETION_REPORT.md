# Milestone 4.1 completion report

**Date:** 2026-11-09.

**Status:** read-only gallery implemented; awaiting review and live acceptance. Milestone 4.2 has not started.

**References:** [Assessment](M4_ASSESSMENT.md) · [Architecture](M4_ARCHITECTURE.md) · [Feature matrix](M4_FEATURE_MATRIX.md).

## Outcome and scope

Both authorized participants can revisit the six completed synchronized moments as twelve chronologically ordered A/B photographs. The protected gallery and durable room resume work independently of camera consent, partner Presence, and WebRTC. The gallery includes owner/You/Partner labels, full-image detail, previous/next and arrow-key navigation, actual-size viewing, responsive layouts, explicit loading/empty/not-ready/unavailable/error states, recovery, and the original access deadline.

This slice adds **no favourites, composition/selection, editing, new exports, gallery finalization, or payments**. Classic four-photo capture/editor/publication/finalization/export remains separate. No commit or push was made.

## Architecture and security

### Authoritative, read-only sources

- Reuse migrations `001`–`008`, the current `room_capture_sessions`, `capture_session_members`, `capture_moments`, `capture_attempts`, and `capture_images`, and the private `room-photos` JPEG bucket. Gallery reads do not create a capture session, re-upload images, or write new records.
- Resolve exactly six distinct moments, exactly one complete attempt per moment, and exactly one verified image for each A/B member. Validate membership, relationships, dimensions, byte size, capture time, and server-generated object path shape. Reject incomplete, foreign, duplicate, or ambiguous completed sets with a safe failure; never silently choose a newer duplicate.
- Return moment 1 A/B through moment 6 A/B, independent of database row order. Failed/cancelled/partial history is not gallery content.
- Keep metadata and preview delivery separate. Metadata exposes opaque session/attempt references, dimensions/size/time, safe participant labels, capture revision, room state, expiry, and DB time. It omits relational room/member/image IDs, private paths, capability hashes, timing diagnostics, and signed URLs.

### Protected delivery and lifetime

- Reuse the HttpOnly `session_capability` cookie and `authorizeRoomCapability()`. Actor identity comes from the server; room codes and client-supplied opaque references never authorize access.
- Collect each required source table once per canonical load; parallelize independent reads. Recheck protected database-clock access after collection. Each preview batch independently reloads and authorizes its canonical sources.
- Sign only requested eligible sources through one `createSignedUrls()` batch. Map results by stored path, not provider order. A missing object is a per-photo unavailable result; a top-level Storage failure is safe HTTP 503.
- New URL TTL is rounded down and capped at 300 seconds and remaining room lifetime, with a two-second issuance safety margin. Recheck DB-clock access after signing and refuse stale/near-unusable delivery.
- The absolute deadline remains **room creation + 30 minutes**. Browsing, reconnecting, opening a photo, or issuing another preview does not renew it. Completed ended-but-unexpired galleries remain view-only; classic ended-room behavior is unchanged.
- Gallery JSON, including failures, uses `Cache-Control: private, no-store, max-age=0`, `Vary: Cookie`, `Referrer-Policy: no-referrer`, and `X-Content-Type-Options: nosniff`. Preview POST reuses the existing strict origin guard, requires JSON, checks streamed bytes against 16 KiB, and rejects unknown fields/duplicate references.
- Logs contain generic operation/integrity failures, not credentials, images, private paths, signed URLs, or provider error details.

### Camera-free UI and recovery

- `/room/[code]/gallery` does not mount `RoomClient`, `PhotoStripProvider`, camera hooks, Presence, or WebRTC. `/room/[code]` discovers durable completion before mounting camera consent and offers **View our photos**. Explicit `?experience=classic` access remounts the separate classic context.
- During live capture, the handoff requires authoritative six-pair verification plus no pending capture/upload. The existing room owner then stops its camera and disables the existing WebRTC hook, whose cleanup releases transport resources. Capture scheduling, upload verification, signaling contracts, and capture phases are not repurposed.
- Reuse server metadata on hydration instead of immediately issuing the same GET. Recover through protected HTTP on focus/online/visibility and a ten-second visible-page poll, with one in-flight request, timeouts, cooldown, and bounded backoff.
- Preserve source-array identity across capture-only revisions so lease cleanup or room-state refresh does not recreate all previews. Key client lifetimes by room/session/participant identity and discard obsolete responses.
- A session-scoped in-memory preview cache batches visible/nearby or selected demand. Offscreen moments are not proactively signed/renewed. Image loading uses native lazy `<img>` elements, not Next's persistent image optimizer, a custom Blob cache, or localStorage.
- Renew demanded URLs near expiry; deduplicate pending/in-flight work. One automatic image-error recovery precedes a per-photo retry. Failed proactive renewal retains a still-usable image without a retry storm; reconnect/manual recovery is bounded and subject to cooldown.
- Access loss/expiry/unmount aborts requests and clears UI URLs/state. BFCache and source conflicts pause previews until fresh authorized metadata arrives. Crossing to another current session requires an explicit reopen action.
- Scoped cream/rose styling preserves the global dark capture interface. Native detail dialogs have explicit close, boundary Tab/Shift+Tab containment, disabled-action skipping, Escape/focus return, arrow navigation, fit/actual-size modes, reduced-motion behavior, and forced-colors borders.

## API and database changes

Let `G = /api/rooms/[code]/capture-session/gallery`.

| Endpoint | Request | Response |
| --- | --- | --- |
| `GET G` | Optional expected opaque `sessionId`; no other query fields | HTTP 200 `ready` metadata, or safe `empty`/`not_ready` state. No URL signing or record creation. |
| `POST G/previews` | `{ sessionId, photoRefs: [{ attemptId, position }] }`; 1–12 unique refs | Authorized per-ref `ready` URL/expiry/JPEG MIME or `unavailable`. Foreign refs reject the entire batch before signing. |

Stable failures include `room_access_denied` (401), `origin_not_allowed` (403), `invalid_request`/`json_required`/`payload_too_large` (400/415/413), `session_changed`/`gallery_integrity_error`/`gallery_not_ready` (409), and safe transient load/preview failures (503).

**No migrations, tables, RPC definitions, RLS/Storage policies, bucket configuration, dependencies, or lockfile changes.** `AuthorizedRoomCapability` now includes the existing `expires_at` through its existing room query. `package.json` changes only the capture test command. Existing capture polling still signs only its latest completed pair; gallery delivery does not expand that timing-critical path. No live database changes were applied.

## Changed files

### Existing files modified

- `package.json` — run existing capture and new gallery tests together.
- `src/lib/room-validation.ts` — include and validate the original room expiry.
- `src/app/room/[code]/page.tsx` — durable camera-free bootstrap/resume and explicit classic access.
- `src/components/room/room-client.tsx` — authoritative completion handoff, camera/transport shutdown, classic initialization.
- `src/components/camera/synchronized-capture-view.tsx` — completion callback gated by verified pairs and upload cleanup.

### New gallery files

- `src/lib/capture-gallery.ts` — contracts, validation, expiry helpers, handoff eligibility.
- `src/lib/capture-gallery-server.ts` — canonical source resolution, protected loading/signing.
- `src/lib/capture-gallery-api.ts` — cookie guard, bounded JSON, safe failures/private headers.
- `src/lib/capture-gallery-client.ts` — shared client response/error handling.
- `src/lib/capture-gallery-preview-cache.ts` — demand, batching, renewal/retry, disposal/pause lifecycle.
- `src/hooks/use-capture-gallery.ts` — metadata, clock, recovery, stale-response/access cleanup.
- `src/hooks/use-capture-gallery-previews.ts` — preview cache integration and visibility demand.
- `src/components/gallery/capture-gallery.tsx` — paired gallery, states, detail dialog/navigation.
- `src/components/gallery/capture-gallery.module.css` — scoped responsive styling.
- `src/components/gallery/capture-gallery-client.tsx` — camera-free client orchestration.
- `src/components/gallery/capture-gallery-resume.tsx` — server-renderable resume action.
- `src/app/room/[code]/gallery/page.tsx` — protected dynamic gallery route.
- `src/app/room/[code]/gallery/loading.tsx` — loading fallback.
- `src/app/api/rooms/[code]/capture-session/gallery/route.ts` — metadata GET.
- `src/app/api/rooms/[code]/capture-session/gallery/previews/route.ts` — protected preview POST.

### Tests and handoff

- `scripts/lib/capture-gallery-fixtures.mjs` — deterministic synthetic records/metadata.
- `scripts/test-capture-gallery.mjs` — focused isolated gallery regressions.
- `scripts/preview-capture-gallery.mjs` — loopback-only synthetic browser fixture using real client components/hooks and already installed build/image tools; not a production route or authorization bypass.
- `docs/reconstruction/M4_1_COMPLETION_REPORT.md` — this report.

The pre-existing untracked planning documents and unrelated `supabase/.temp/cli-latest` modification were preserved. Browser-generated workspace logs and temporary fixture bundles were cleaned up; screenshot evidence remains outside the repository. Temporary review servers were stopped.

## Validation evidence

| Check | Result |
| --- | --- |
| `npm run test:capture` | **43 groups passed:** 13 existing synchronized-capture + 30 gallery. |
| `node scripts/test-webrtc.mjs` | **10 groups passed.** |
| `node scripts/test-webrtc-origin.mjs` | **14 groups passed.** |
| `npx tsc --noEmit` | **Passed**, including the final dialog fix. |
| `npm run build` | **Passed**, including production gallery routes and TypeScript. |
| `npm run lint` | **0 errors, 156 warnings**, all in unchanged files. |
| `git diff --check` | **Passed**; only repository LF/CRLF conversion notices. |
| Final focused Chromium confirmation | **20 assertions passed:** desktop/phone keyboard containment, navigation/focus return, camera/peer isolation, paired layout, lazy/deduplicated signing, terminal access-loss cleanup. |

The new isolated tests cover canonical ordering/ownership, ambiguous/missing/unverified sources, cookie-derived identities, foreign references/session rejection, private/no-store responses, origin/body limits, DB-clock/URL expiry, per-photo Storage failures, signing errors, retry bounds, stale/aborted responses, metadata recovery, BFCache, camera-free bootstrap, preserved source-cache identity, and dialog keyboard boundaries. Storage/RLS and classic compatibility checks include source/SQL-pattern assertions, not live integration execution.

Browser inspection used real gallery components/hooks with synthetic HTTP responses and actual synthetic JPEG decoding. It exercised desktop/390px phone layouts, 320px/280px/landscape reflow, 200% **CSS zoom**, reduced motion, forced colors, fitted/actual-size viewing, explicit states, photo retry, ended-room/expiry notices, and runtime access loss. The original native-dialog reverse-Tab gap was fixed, covered by an isolated regression, rebuilt, and confirmed on both viewport classes. Phone initial demand signed six nearby photos rather than all twelve; scrolling requested the remaining sources. Final screenshots were taken after image decode/fade, not initial lazy placeholders.

Built-app smoke checks also verified camera-free deep-link denial without a capability, missing/malformed-cookie metadata denial, protected preview denial/JSON/size validation, foreign-origin rejection, and private/no-store responses. The unchanged origin guard accepted `http://localhost:3112`; `http://127.0.0.1:3112` did not match Next's internal request origin in that smoke setup. No guard was weakened.

Screenshot evidence is in `C:\Users\Aryan\AppData\Local\Temp\opencode\`:

- `m4-1-gallery-desktop-final.png` / `m4-1-gallery-phone-final.png`
- `m4-1-detail-desktop-final.png` / `m4-1-detail-phone-final.png`
- `m4-1-empty-phone-final.png` / `m4-1-unavailable-phone-final.png`

## Laptop and phone acceptance checklist

Use a **disposable staging room**, the existing configured app/environment, a verified migration `001`–`008` deployment, private Storage, and the existing valid HTTPS origin for physical camera access. Use laptop Chrome/Edge and phone Safari/Chrome in separate cookie jars; the loopback fixture is not a physical-device/backend substitute. Do not change production policies or delete real participant photos for these checks.

1. **Capture and handoff:** create on the laptop, join on the phone, complete all six synchronized moments. Check the existing countdown/timing and missing-side recovery. Wait for both verified uploads; then confirm **View our photos**, stopped camera indicators/tracks, and released WebRTC resources. No premature handoff after a local photo count.
2. **Same gallery, correct owners:** open the gallery on both devices. Check all twelve actual photos, moments 1–6, A/B order, stable participant labels, opposite You/Partner labels, and the same original expiry.
3. **Detail and accessibility:** open every source; use Previous/Next and desktop arrows. Check first/last disabled controls, initial Close focus, forward/reverse Tab containment, Escape/focus return, and actual-size dimensions. Check phone portrait/landscape, 320px width, genuine browser 200% zoom, high contrast, reduced motion, and NVDA/VoiceOver announcements.
4. **Camera-free recovery:** keep each capability cookie, deny camera permission, and refresh both `/room/[code]/gallery` and `/room/[code]`. The gallery/resume must load without `getUserMedia`, peer creation, or lease claim. Closing the other participant's tab must not prevent browsing. A fresh third browser with only the room link must remain denied.
5. **URL expiry:** open the gallery early enough to leave more than five minutes before the room deadline. Observe preview requests during focus/scroll and URL renewal. Temporarily disconnect across a URL's usable expiry, then reconnect while the room is still valid. Visible/selected photos should recover without a twelve-photo renewal on every metadata refresh; the original room deadline must not move.
6. **Failure isolation/recovery:** in a disposable session, block one exact photo request in DevTools (or use the synthetic missing/broken fixture). Its partner should remain visible, automatic image recovery should stop after one retry, and unblocking plus **Retry photo** should restore only the affected image. Exercise temporary metadata/preview failures and retry/reconnect without a camera request or retry storm.
7. **Room end and access loss:** use the existing host end control, available in the explicit classic room view, to end a completed room. Completed synchronized galleries must remain clearly view-only until the original deadline; classic ended behavior must remain unchanged. Remove/replace one browser's capability or let the room reach creation + 30 minutes: protected reads/signing must deny access, clear photos/dialog state, and stop recovery requests. A room link alone must not restore identity.
8. **Authorization/Storage:** in staging, verify actual capability/foreign-session/ref denial, private Storage access and signed URL behavior, closed `anon`/`authenticated` table/function privileges, and usable original JPEG delivery on both devices. Check that no private URLs/bytes appear in public Realtime, application logs, or persistent app caches.
9. **Classic and transport regression:** use a separate classic room or `?experience=classic`; exercise four-photo capture, review/retake, publication, editor presets/caption/stickers, host finalization, actual file export/share, and ended behavior. Verify it never receives twelve synchronized sources. Separately validate physical two-device capture/TURN and missing-side upload recovery.

For local UI-only review after a production build, run `node scripts/preview-capture-gallery.mjs`, open `http://127.0.0.1:3111/`, and stop it when finished. Available scenarios include `?state=loading|empty|not_ready|missing|broken|error|denied|ended|expiring` and `&participant=B`. This fixture contains no Supabase credentials, camera access, or WebRTC integration.

## Remaining limitations and review gate

- Live Postgres/RPC/RLS execution, historical-data integrity audit, private Storage/provider clock behavior, and real-device image delivery/CORS are **not verified** by the mocked boundaries or built-app unauthorized smoke checks.
- Physical laptop/phone capture, TURN, full classic functional regression, screen readers, other browser engines, and genuine browser zoom remain manual acceptance. Chromium viewport emulation and CSS zoom do not establish those results.
- Sources remain the existing JPEGs (longest capture edge capped at 1600px, encoding quality 0.86); no thumbnail derivatives, reconstruction of lost detail, custom crop/editor, or new export renderer was added.
- An already issued signed URL is bearer access and necessarily includes its object path. Conservative TTL clipping/DB checks are not an instant-revocation guarantee across provider clocks/signing latency. Previously decoded/downloaded bytes and browser-managed caches cannot be recalled or reliably zeroized.
- The single capability cookie can be replaced by joining/creating another room. This slice adds no accounts, credential recovery, cross-device identity transfer, or permanent galleries.
- The 30-minute access window is **not a physical deletion guarantee**. No capture-aware scheduled cleanup job or deletion SLA was added or verified.

**Stop here for Milestone 4.1 review and approval. Do not begin favourites, new persistence migrations, or Milestone 4.2 without approval.**
