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
