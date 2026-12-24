/// <reference types="vite/client" />

/** Settings of a build. All of them are for the league and optional (league/README.md). */
interface ImportMetaEnv {
  readonly VITE_LEAGUE_URL?: string;
  readonly VITE_LEAGUE_IN_MENU?: string;
  readonly VITE_LEAGUE_CONTROLLER?: string;
  readonly VITE_LEAGUE_CONTACT?: string;
}
