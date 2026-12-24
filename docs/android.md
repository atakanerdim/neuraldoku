# Android without a store

The same web code reaches Android in two ways. Google Play waits until there is demand.

| | Installed from the site | APK |
|---|---|---|
| How the player gets it | Opens the site in Chrome, "Add to Home screen" | Downloads the file and allows the install |
| Updates | By themselves: downloaded in the background, used once the app is closed and opened again | The player installs each new APK over the old one |
| Offline | Yes. The solver too, once the installed app has been opened online | Yes, everything |
| Records | In Chrome's storage for the site | In the app's own storage |

The two do not share records, and records do not move from one to the other.

## The site

`npm run build` writes `web/dist`, which works on any static host with HTTPS.

GitHub Pages serves it at https://atakanerdim.github.io/neuraldoku/. After every push to `main` whose checks pass, `.github/workflows/ci.yml` puts online the files that the browser test has just tried.

- `web/public/manifest.webmanifest`: name, icon, colors. `npm run icons` draws the icons from `doku.svg`.
- `web/offline/`: the service worker and the plugin that gives it the list of files.
- The start page says how to put the site on the Home Screen (`web/src/ui/Install.tsx`), and `#install` leads there. What it says depends on the browser: the steps for an iPhone or for Android, Chrome's own install button when Chrome offers it, or the way out of the browser inside another app, such as LinkedIn. The APK and the installed site do not show it.
- On an iPhone the installed site has its own storage: games played in Safari stay there.
- The records belong to the site's address. If the address changes later, players start from zero.

## The APK

Capacitor puts the built pages into an Android app, `web/android`. The app asks for no Android permission, not even internet access, so it cannot send anything.

`.github/workflows/android.yml` builds it and tries it on an emulator (`web/e2e-android/app.mjs`) when the Android side changes, also as an update over the first version. To build it on a computer with the Android SDK and JDK 21:

```bash
./scripts/test-apk.sh
```

The test APK is called "Neuraldoku test", has its own ID (`….test`) and a throwaway key, `~/.android/debug.keystore`. It installs next to the real app. A newer test APK installs over an older one and keeps its games only if the same key signed both.

### Fixed once people have the app

- **App ID** `app.neuraldoku`. Android treats another ID as another app.
- **Signing key.** Android accepts an update only if it is signed with the same key. A lost key means that nobody can update; a leaked key means that others can publish fake updates.
- **Page address inside the app** (`https://localhost`, Capacitor's default). The records are stored under it.

### Signing a release

The key never enters the repository (`.gitignore` blocks key files). It is made once, before the first release, and kept in a password manager with one copy elsewhere. The command asks for a password. The certificate, which everyone who has the APK can read, says only "Neuraldoku":

```bash
keytool -genkeypair -keystore neuraldoku.p12 -storetype PKCS12 -alias neuraldoku -keyalg RSA -keysize 4096 -validity 10000 -dname "CN=Neuraldoku"
```

For each release, raise `versionCode` and `versionName` in `web/android/app/build.gradle`, then build with the key:

```bash
export NEURALDOKU_KEYSTORE=/path/to/neuraldoku.p12
read -rs NEURALDOKU_KEYSTORE_PASSWORD && export NEURALDOKU_KEYSTORE_PASSWORD
cd web && npm run build:android && cd android && ./gradlew assembleRelease
```
