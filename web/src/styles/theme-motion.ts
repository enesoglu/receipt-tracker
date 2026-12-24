/** Changes the document theme with an optional reveal from the triggering dot. */
export function changeThemeFromDot(dot: HTMLElement, update: () => void) {
  if (
    !document.startViewTransition ||
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  ) {
    update();
    return;
  }

  const root = document.documentElement;
  if (root.hasAttribute('data-theme-motion')) return;

  const { left, top, width, height } = dot.getBoundingClientRect();
  root.style.setProperty(
    '--theme-origin',
    `${left + width / 2}px ${top + height / 2}px`,
  );
  root.dataset.themeMotion = '';
  const cleanup = () => {
    delete root.dataset.themeMotion;
    root.style.removeProperty('--theme-origin');
  };
  void document.startViewTransition(update).finished.then(cleanup, cleanup);
}
