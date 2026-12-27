# Xcode, Flutter and other native shells

There are two ways to go native later. Both keep every trip, because the trip format is the contract, not the code.

1. **Wrap it.** Show `dist/trip-planner.html` in a web view and implement the bridge below. All features come along.
2. **Rewrite screens natively.** Read and write `schema/trip.schema.json`. Users move over with **Files > Save backup (JSON)**.

## Xcode

Expo generates the Xcode project, on any computer:

```sh
cd mobile
npm install
npm run xcode                  # creates mobile/ios
cd ios && pod install          # Mac only
open *.xcworkspace             # Mac only
```

`mobile/ios` is generated, so it is not in git. Keep it out while settings in `app.json` are enough. Once you edit Swift code by hand, delete `/ios` from `mobile/.gitignore`, commit the folder, and stop running `prebuild --clean`.

With no Mac, `npx eas-cli build --platform ios` builds in Expo's cloud. That needs a paid Apple Developer membership.

Before the first store build:

- choose the final `bundleIdentifier` and `package` in `mobile/app.json`; they can't change after release
- change `runtimeVersion` to `{ "policy": "appVersion" }`; `sdkVersion` is there for Expo Go

## Flutter

Flutter can't run the Expo code, but it can run the same web app:

1. Create the app beside `mobile/`, for example `flutter create flutter_app`.
2. Run `npm run build` and copy `dist/trip-planner.html` into its assets.
3. Load that HTML in `webview_flutter` with the base URL `https://trip-planner.local/`. Add a JavaScript channel named `TripNative`.
4. Implement the operations below in Dart. `mobile/src/bridge.js` is the reference.

The tests cover the page's side of this channel. No Flutter app has been built yet.

## Bridge protocol, version 1

The page looks for a message port in this order: `window.ReactNativeWebView`, `window.TripNative` (Flutter), `window.webkit.messageHandlers.TripNative` (Swift `WKWebView`). With none, it uses the browser's own storage.

The page sends a JSON string:

```json
{ "v": 1, "id": 7, "op": "putPhoto", "args": { "id": "abc", "base64": "..." } }
```

The shell runs the operation and evaluates this in the page:

```js
window.TripBridge.reply(7, true, value)          // worked
window.TripBridge.reply(7, false, "what failed") // did not
```

Encode `value` as JSON; never paste raw text into the script.

| op | args | value | What the shell does |
| --- | --- | --- | --- |
| `open` | | null | Create the storage folder |
| `loadItems` | | string or null | Read `trips.json` |
| `saveItems` | `json` | null | Replace `trips.json`. Write a temporary file first, then rename it |
| `listPhotos` | | array of ids | List `photos/*.jpg` |
| `getPhoto` | `id` | base64 JPEG | |
| `putPhoto` | `id`, `base64` | null | Save `photos/<id>.jpg` |
| `deletePhoto` | `id` | null | |
| `share` | `name`, `base64` | null | Open the share sheet with that file |
| `copy` | `text` | null | Put the text on the clipboard |

Reject ids that contain `/` or start with a dot.

The shell must also open every link that leaves the page (`https:`, `tel:`, `mailto:`) outside the web view, and declare why it uses the camera.

`trips.json` is the app's working file: an object of records by id, each with a kind `k` (`trip`, `buddy`, `flight`, `stay`, `event`, `exp`) and its trip `t`. The public format to build against is `schema/trip.schema.json`.
