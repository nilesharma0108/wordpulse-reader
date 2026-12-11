# WordPulse Reader

**WordPulse Reader** is an RSVP (Rapid Serial Visual Presentation) speed-reading app for PDF ebooks. It shows one word at a time in a fixed spot, with the focus letter highlighted, so your eyes don't have to move across the page. It runs in the browser and as an Android app (wrapped with [Capacitor](https://capacitorjs.com/)).

Everything happens on your device: PDFs are parsed locally and your library, settings, stats and saved words are stored locally. There is no backend and no account.

## Features

- **RSVP reader** – one word at a time with the Optimal Recognition Point (focus letter) highlighted. Speed from 120 to 500 WPM (default 250), play/pause, page picker, keyboard shortcuts, and three themes (AMOLED Dark, Warm Sepia, Light).
- **Local PDF extraction** – import PDFs by file picker or drag-and-drop. Text is extracted on-device with [pdf.js](https://mozilla.github.io/pdf.js/). It handles two-column pages, removes repeated headers and footers, rejoins hyphenated line breaks, and reports password-protected or scanned (image-only) PDFs. Two sample books are included.
- **Smart pacing** – automatic pauses on punctuation and long words, and a gentle speed ramp when you start reading.
- **Vocabulary lookup** – pause to see the surrounding words, tap any word to fetch its definition from [dictionaryapi.dev](https://dictionaryapi.dev/) (needs an internet connection), then save it with notes and jump back to its page.
- **Reading stats** – total words read, reading time, average WPM and daily streaks.
- **Offline storage** – books are kept in IndexedDB; settings, stats and saved words in `localStorage`. Reading works offline (only word lookups and web fonts need a connection).

## Tech stack

React 19 · TypeScript · Vite · Tailwind CSS 4 · pdfjs-dist · lucide-react · Capacitor (Android)

## Run the web app

Requires Node.js 22+ (Node.js 24+ is needed for the Capacitor CLI; the project includes a `bun.lock`; `npm` or `bun` both work).

```bash
bun install        # or: npm install --legacy-peer-deps
npm run dev        # http://localhost:3000
```

Other scripts:

```bash
npm run lint       # TypeScript type check (tsc --noEmit)
npm test           # unit tests (node:test via tsx)
npm run build      # production build into dist/
npm run preview    # preview the production build
```

## Build the Android APK

Requirements: Node.js 24+, **JDK 21**, and the Android SDK (platform 37 and build-tools 37) with `ANDROID_HOME` set (or an `android/local.properties` file containing `sdk.dir=/path/to/android-sdk`).

```bash
npm run build              # build the web app into dist/
npx cap sync android       # copy dist/ into the Android project
cd android
./gradlew assembleDebug    # builds a debug APK
```

The APK is written to `android/app/build/outputs/apk/debug/app-debug.apk`. Copy it to your phone and install it (allow "install unknown apps" if prompted).

App id: `space.nilesharma.wordpulse` · App name: `WordPulse Reader`.

> The debug APK is signed with the default Android debug key. To publish on Google Play you need to create your own keystore and build a signed release (`./gradlew bundleRelease`).

## Project layout

```
src/
  App.tsx               app state; switches between reader and home views
  components/           ReaderView, HomeShell, Library/Stats/Vocabulary views, modals
  lib/                  rsvp, pdfExtraction, pdfBrowser, vocabulary, stats, storage (+ tests)
android/                Capacitor Android project
capacitor.config.ts     Capacitor configuration
```

## Notes

- The project was started in Google AI Studio. `.env.example` and the `@google/genai`, `express` and `dotenv` dependencies are left over from that template; no Gemini or server code is used by the app.

## Optional Google Drive Cloud Sync Setup

WordPulse Reader supports optional backup and safe timestamp-based merge/restore to a single hidden file (`wordpulse-backup.json`) inside your private Google Drive `appDataFolder` (scope: `https://www.googleapis.com/auth/drive.appdata`). Local IndexedDB and `localStorage` remain the primary store, so the app continues to work fully offline without signing in.

On **Web**, sign-in uses Google Identity Services (`VITE_GOOGLE_WEB_CLIENT_ID`). On **Android (Capacitor 9)** (`space.nilesharma.wordpulse`), sign-in uses native Google Sign-In via `@capgo/capacitor-social-login` so OAuth is not blocked inside Android WebView.

### 1. Enable the Google Drive API

1. Open [Google Cloud Console](https://console.cloud.google.com/) and select or create a project.
2. Go to **APIs & Services → Library**, search for **Google Drive API**, and click **Enable**.

### 2. Configure the OAuth Consent Screen

1. Go to **Google Auth Platform → Branding / OAuth consent screen**.
2. Set the app name (`WordPulse Reader`) and support email.
3. Under **Data Access / Scopes**, add `https://www.googleapis.com/auth/drive.appdata` (plus `openid`, `email`, `profile`).
4. While in **Testing** mode, add your Google account email under **Audience → Test users**.

### 3. Create a Web OAuth Client ID

1. Go to **APIs & Services → Credentials → + Create Credentials → OAuth client ID**.
2. Choose **Web application**, add your **Authorized JavaScript origins** (e.g., `http://localhost:3000`, `http://localhost:5173`, and your hosted HTTPS URL), and click **Create**.
3. Copy the Client ID into your local `.env` file (never commit `.env` or any client secret):

```env
VITE_GOOGLE_WEB_CLIENT_ID="YOUR_WEB_CLIENT_ID.apps.googleusercontent.com"
```

### 4. Create an Android OAuth Client ID (for Capacitor Android)

1. Get your keystore SHA-1 fingerprint:
   ```bash
   keytool -list -v -keystore ~/.android/debug.keystore -alias androiddebugkey -storepass android -keypass android
   ```
2. In **APIs & Services → Credentials → + Create Credentials → OAuth client ID**, choose **Android**.
3. Set **Package name** to `space.nilesharma.wordpulse` and paste the **SHA-1 certificate fingerprint**.
4. Rebuild and sync Android:
   ```bash
   npm run build
   npx cap sync android
   ```

