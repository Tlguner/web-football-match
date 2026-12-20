# CrossTeam Clash Mobile (Expo + React Native)

Cross-platform iOS & Android app for **CrossTeam Clash**, built with Expo, TypeScript, and Expo Router.

## Quick Start (Windows 11 + iPhone SE 2 / Android)

1. Install **Expo Go** from the App Store (iPhone) or Google Play (Android).
2. Configure the backend URL:
   ```bash
   cd mobile
   cp .env.example .env
   ```
   Set `EXPO_PUBLIC_API_URL` in `mobile/.env` to your local backend LAN IP (e.g. `http://192.168.1.50:3000`) or your staging URL.  
   *(If left unset in dev, the app automatically reuses your Expo Go LAN IP on port `3000`.)*
3. Start the backend server in the repo root (in a separate terminal):
   ```bash
   npm start
   ```
4. Start Expo:
   ```bash
   cd mobile
   npm start
   ```
5. Scan the QR code with your iPhone Camera (opens in **Expo Go**).

## Architecture Notes
- **Authentication:** Sends `X-Client-Type: mobile` on login and stores the returned JWT inside **iOS Keychain / Android Keystore** via `expo-secure-store` (never `AsyncStorage`).
- **Multiplayer Access:** Guest users can play Solo, Daily Challenge, and Career Puzzle immediately; Online 1v1 Multiplayer requires a free account.
- **Typecheck:** Run `npm run typecheck` inside `mobile/`.
