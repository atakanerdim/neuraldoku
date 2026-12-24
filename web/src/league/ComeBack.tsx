import { codeOf, goToGoogle } from './server';

/** Signs in someone who has joined before, without asking for consent again. */
export function ComeBack() {
  const go = () => {
    goToGoogle(null).catch((error: unknown) => {
      window.location.hash = `#league/problem/${codeOf(error)}`;
    });
  };
  return (
    <button type="button" onClick={go}>
      I have joined before
    </button>
  );
}
