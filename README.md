# Switchback Labs

Portfolio site. Training Coach reads Strava and asks Anthropic for a training week. The Four Seasons of Horsetooth leaderboard at /4soh is opt-in: it stores a display name, division, and verified segment times, and it does not store Strava tokens.

4SOH environment variables, names only: `DATABASE_URL`, `FOUR_SOH_ADMIN_SECRET`, plus the existing `STRAVA_CLIENT_ID`, `STRAVA_CLIENT_SECRET`, `STRAVA_REDIRECT_URI`, and `TRAINING_SESSION_SECRET`. The leaderboard page still renders when `DATABASE_URL` is unset. Admin login stays closed when `FOUR_SOH_ADMIN_SECRET` is unset.

## Quick Start

1. Copy environment values into `.env.local` for local Strava sign-in (`STRAVA_CLIENT_ID`, `STRAVA_CLIENT_SECRET`, `STRAVA_REDIRECT_URI`, `TRAINING_SESSION_SECRET`).
2. Run `npm run dev` and open http://localhost:3000.
