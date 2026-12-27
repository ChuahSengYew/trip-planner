# Trip planner

A travel itinerary app: a minute-by-minute plan you can drag and nudge, flights, accommodation, tickets, contacts, receipts and shared expenses. Trips are plain JSON, so ChatGPT or any other AI can write one.

| Folder | What it is |
| --- | --- |
| `web/` | The app itself: plain HTML, CSS and JavaScript, with no framework. Change features here. |
| `mobile/` | The Expo app (SDK 58, runs in Expo Go). It shows `web/` and adds file storage, the share sheet and the clipboard. |
| `schema/trip.schema.json` | The trip format. Every version of the app must read and write it. |
| `scripts/build.mjs` | Builds the website, the one-file app and the bundle for Expo. |
| `docs/` | [Expo Go](docs/EXPO_GO.md), [Xcode and Flutter](docs/NATIVE_SHELLS.md) |

Trips and photos are never in this repo. They stay on the phone.

## Run it

Needs Node 22 or later.

```sh
npm install && npm run web        # website, in a browser
cd mobile && npm install && npx expo login && npx expo start   # Expo Go
npm test                          # first time: npx playwright install chromium
```

After changing `web/`, run `npm run build` and reload Expo Go.

## What happens on GitHub

- **Test**: every push and pull request.
- **Expo Go**: every push to `main` publishes to your Expo account, once it is linked. See [docs/EXPO_GO.md](docs/EXPO_GO.md).
- **Website**: every push to `main` updates GitHub Pages, once Settings > Pages > Source is set to "GitHub Actions".

## Third-party code

`web/vendor/` holds SortableJS 1.15.6 (MIT), ExcelJS 4.4.0 (MIT), jsPDF 2.5.2 (MIT) and the Overpass font (SIL Open Font License 1.1).
