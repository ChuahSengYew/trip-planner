# Open it in Expo Go

## Without a computer (GitHub publishes it)

Do this once:

1. Create a free account at expo.dev, then create a project there named `trip-planner`. Copy its **Project ID**.
2. At expo.dev/settings/access-tokens, create an access token. Treat it like a password.
3. In this repo on GitHub, open **Settings > Secrets and variables > Actions**.
   - **Secrets** tab: add `EXPO_TOKEN` with the token.
   - **Variables** tab: add `EAS_PROJECT_ID` with the Project ID.
4. Open **Actions > Expo Go > Run workflow**.
5. Install Expo Go on the iPhone and sign in with the same Expo account. Open the project from your account's projects, or open the update on expo.dev, choose **Preview** and scan the QR code.

After that, every push to `main` publishes again.

If publishing says the slug does not match, make `slug` in `mobile/app.json` the same as the project's name on expo.dev.

## With a computer

```sh
cd mobile
npm install
npx expo login
npx expo start        # add --tunnel if the phone is on another network
```

Scan the QR code with the iPhone camera. Expo Go must be signed in to the same account.

## Limits of Expo Go

- Expo Go only opens updates from projects you own or that belong to your Expo organization, so you can't hand it to friends this way.
- The App Store's Expo Go supports only the newest Expo SDK. When it moves past 58, this project must be upgraded before it opens again: `npx expo install expo@latest && npx expo install --fix`.
- Trips are stored inside Expo Go. Deleting Expo Go deletes them, and a later standalone app can't see them. Use **Files > Save backup (JSON)**.
