# Tambola Live

A live, shared Tambola caller for a host and players using physical tickets. Includes manual or timed draws, a configurable 1–999 number range (99 by default), persistent history, QR invitations, player/ticket tracking, custom prize positions, weighted prize allocation, and verified winner records.

Each new call shows a non-blocking number pop-up at the top for 3.5 seconds and plays a short two-note chime. Browsers require a user gesture for audio: sound unlocks on the first interaction, or players can tap **Enable sound** at the top. Each device can mute independently. Joining or reloading a game does not replay old calls, and ordinary live refreshes do not repeat alerts.

## Run locally

Requires Node.js 20.9 or newer.

```sh
npm install
npm run dev
```

Open http://localhost:3000. Create a room, configure settings, add players and prizes, then start calling. To invite phones, first open the app on the host computer using its LAN address (for example `http://192.168.1.20:3000`), create the room there, and share its QR. Everyone must use the same Wi-Fi and the computer's firewall must allow port 3000.

Manager access is stored only in the creating browser's local storage for that origin. Keep the room URL and browser site data. A different browser or hostname opens the read-only player view; opening an existing localhost room through a LAN address does not transfer manager access. Use the LAN address from the start when hosting for phones.

Without Redis, game data is saved in `.data/` and survives server restarts. Run one local server process; the file store is not for multiple instances.

## Deploy to Vercel

1. Import this project into Vercel as a Next.js project.
2. Connect an Upstash Redis database (available through the Vercel Marketplace). Set `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN` in the Vercel environment using the database's REST credentials.
3. Optionally set `NEXT_PUBLIC_APP_URL` to your public HTTPS origin for canonical QR links. Otherwise links use the current browser origin.
4. Deploy. The app deliberately refuses to create games on Vercel without Redis; serverless filesystem storage is not persistent.

The app does not require WebSockets, background workers, or paid cron jobs. Clients poll approximately every 1.2 seconds. Automatic calling advances from a persisted timestamp: if everyone disconnects, due draws are materialized when someone returns. Pause before a break. Polling generates Vercel and Redis requests, so check your providers' free-tier quotas for the size and duration of your games. Games remain in storage until you delete their `tambola:<ROOM_CODE>` keys or local `.data/<ROOM_CODE>.json` files.

## Game and reward rules

- Each draw samples uniformly from the remaining numbers. No repeats occur until the manager explicitly starts a new round.
- Number range, calling mode, interval, ticket price, and prize positions/weights lock when a round starts. Player rosters remain editable; ticket totals and the prize pot follow the roster.
- Every registered ticket counts as sold. Ticket value is allocated 100% among prize positions in proportion to their weights. Minor-unit remainders use the largest-remainder method, so the allocated total equals the pot exactly. Without any prize positions, the pot is unallocated.
- Default positions: Early five, Four corners, Top line, Middle line, Bottom line, Full house. Add variations before the round.
- The app cannot verify physical tickets automatically. The manager must check the ticket against the called numbers and confirm before recording winners.
- Multiple winners share a prize equally; any remaining minor units go to the first recorded winner. This is reward bookkeeping only, not payment processing.
- A new round keeps the roster and configuration, but irreversibly clears drawn numbers and winner records for everyone.

## Checks

```sh
npm test
npm run typecheck
npm run lint
npm run build
npx playwright install chromium
npm run test:e2e
```
