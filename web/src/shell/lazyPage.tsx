import { use } from 'react';
import type { ComponentType } from 'react';

type Code<Props> = Promise<{ default: ComponentType<Props> }>;

/** In place of a page whose code did not come. */
function Missing() {
  return (
    <main className="page">
      <h1>This page did not load</h1>
      <p role="alert">Check your connection and try again. Your games are safe on this device.</p>
      <div className="actions">
        <button type="button" className="primary" onClick={() => window.location.reload()}>
          Try again
        </button>
      </div>
    </main>
  );
}

/**
 * A page whose code is downloaded when it is first opened. Once the code is there, the page can be
 * shown at once; React's own `lazy` would first show an empty screen.
 */
export function lazyPage<Props extends object>(load: () => Code<Props>) {
  let code: Code<Props> | undefined;
  const download = () => {
    if (!code) {
      const loading = load().catch((error: unknown) => {
        console.warn(error);
        return { default: Missing };
      });
      // `use` does not wait for a promise with these fields (react.dev/reference/react/use).
      void loading.then((value) => Object.assign(loading, { status: 'fulfilled', value }));
      code = loading;
    }
    return code;
  };
  function Page(props: Props) {
    const { default: Loaded } = use(download());
    return <Loaded {...props} />;
  }
  return Object.assign(Page, { download });
}
