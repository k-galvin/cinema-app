# Archival VOL. 06 — Cinema

A curated personal archive of films and TV series you genuinely loved—designed as a selective permanent shelf rather than an exhaustive watch log.

## Curation & Poster Standards

- **Curated Favorites:** Only includes films and shows worth keeping and recommending, plus a selective shortlist.
- **Criterion Collection First:** Whenever a film is in the Criterion Collection, prefer its official Criterion Collection cover art.
- **Full `4:5` Framing:** Poster cards, detail modals, and previews use `aspect-ratio: 4 / 5` with `object-fit: contain` on `#f9f9f9` so `4:5` Criterion covers and `2:3` theatrical posters display cleanly without side-cropping.
- **Reliable Hosting:** Custom or hotlink-restricted posters are hosted in Supabase Storage (`media-covers/screen/<id>.jpg`).

## Development

```bash
npm install
npm run dev
```

Runs standalone or embedded inside `archival-suite` via `@cinema`.
