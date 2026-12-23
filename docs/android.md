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

- `web/public/manifest.webmanifest`: name, icon, colors. `npm run icons` draws the icons from `favicon.svg`.
- `web/offline/`: the service worker and the plugin that gives it the list of files.
- The records belong to the site's address. If the address changes later, players start from zero.

## The APK

Not in the repository yet: it is added once it has been built and tried on an emulator.
