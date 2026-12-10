# FIXORA Manager Web

Angular 22 (standalone components, signals, OnPush) workshop-manager portal for FIXORA. This README is the demo and hand-over guide. It contains no credentials or API keys.

## Prerequisites

- Node.js 20 or later and npm.
- The FIXORA shared backend (`Fixora.SharedBackend`) running over HTTPS. The browser must trust its development certificate.
- A modern desktop or mobile browser.

## Install and start

```powershell
npm ci
npm start
```

The app is served on `http://localhost:4200/` by default. Use `ng serve --port 4201` for a second instance. The API base URL is read from `src/app/core/config/api.config.ts`; it must be an `https:` origin without credentials, query or fragment.

## Backend requirements

Start the backend host first (default `https://localhost:7080`). The Manager account is provisioned by the backend seed in development only; read it from the backend repository, never from this project. The portal uses these existing APIs only: authentication, manager bookings, vehicles, job cards, FixProof approvals and change requests, adaptive queue, mechanics, spare parts, inventory, billing, reports, notifications (`/api/v1/notifications`), DriveSense road stress, roadside SOS, and the Smart Advisor briefing and chat. Realtime uses the existing SignalR hub at `/hubs/fixora`.

## Supported Manager workflows

| Area | Supported | Notes |
|---|---|---|
| Sign in / sign out | Yes | Manager and Owner roles only. Other roles are rejected. |
| Dashboard | Read only | Today-booking count has a known backend UTC-day defect (see Backend blockers). |
| Bookings | List, filter, details, confirm, reject, reschedule, assign, walk-in | Server-paged. Booking Details groups customer, vehicle, service, mechanic, notes and manager note. |
| Vehicles | Lookup and details | Read only. |
| Job Cards / FixProof | Oversight with restricted actions | Proposal, approval and media mutations stay restricted. |
| Adaptive Queue | Read only | Live refresh through the existing hub. |
| Mechanics | Roster | Read only. No create, edit or duty management. |
| Spare parts / Inventory | Read | Ordering and stock mutations are disabled. |
| Billing / Reports | Read | No payment or export actions. |
| Notifications | Backend inbox: list, unread count, mark read, mark all read | Live toasts and the sidebar badge come from the `notification` hub event and the authoritative unread count. |
| DriveSense | Aggregate road-stress map | Areas with fewer than 3 vehicles are never shown. |
| Roadside SOS | Map, list, realtime refresh, Google Maps link | Dispatch and status mutations stay restricted. |
| Smart Advisor | Chat, Weekly Briefing, Quick Actions tabs | Chat is session-only. The AI Answer badge shows only for a validated `ai` intent. |

## Maps and privacy

DriveSense and SOS use Leaflet 1.9.4 with OpenStreetMap tiles. Loading a map sends the viewer's IP address and the visible map area to the tile server. Only aggregate DriveSense cells and SOS pins with validated coordinates are drawn; labels contain no customer names or phone numbers. The Google Maps link in SOS opens only when the user clicks it.

## Smart Advisor and Gemini

Keep `Advisor:Provider` on `Template` for any real data. The backend can send insight titles, which may contain customer names, to Gemini. This frontend never calls Gemini and never sends customer details anywhere. Do not enable Gemini until the backend privacy review in the evidence pack is closed.

## Mock-only functionality

The Advisor Finance demo and Service-plan demo are static demonstrations and are labelled "mock". They make no API calls and no transactions.

## Testing

Run the checks one at a time on low-memory machines.

```powershell
npx tsc -p tsconfig.app.json --noEmit
npx tsc -p tsconfig.spec.json --noEmit
npx ng test --watch=false
npx ng build
```

For a single-worker run, use a runner config that sets `maxWorkers: 1` and pass it with `--runner-config`.

## Localisation

The portal is English only. Dates use Sri Lanka time (UTC+05:30) and money is shown with the `Rs` prefix. There is no translation framework in this project; adding one requires an agreed language list.

## Known limitations and backend blockers

1. Dashboard today-booking count uses the UTC day instead of the Asia/Colombo day (`StaffServices.cs`, around lines 123 and 128).
2. Gemini can receive customer names inside insight titles.
3. Backend tests for Gemini failure paths and road-stress privacy are missing.
4. DriveSense historical-trip behaviour after a customer opts out is not verified.
5. Booking concurrency has been verified only on an in-memory database, not SQL Server.
6. Job Card, FixProof, inventory, billing and SOS mutations remain disabled in this portal.
7. There is no backend endpoint for a pending-approvals count, so the sidebar shows only the notification badge.
8. Notification events share the hub with the route-scoped Job Cards and SOS connections, which use separate connections.

## Recovery

Timestamped backups with SHA-256 manifests are kept under `D:\FIXORA\Backups`. To restore, copy the backup folder contents into a clean directory (never over the working project), run `npm ci`, then `npx tsc -p tsconfig.app.json --noEmit`.
