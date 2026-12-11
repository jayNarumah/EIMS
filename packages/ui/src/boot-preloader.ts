/** Removes the static `#pw-boot` splash from portal `index.html` after Angular boots. */
export function dismissBootPreloader() {
  if (typeof document === 'undefined') {
    return;
  }
  const el = document.getElementById('pw-boot');
  if (!el || el.classList.contains('is-done')) {
    return;
  }
  el.classList.add('is-done');
  el.setAttribute('aria-busy', 'false');
  window.setTimeout(() => el.remove(), 380);
}
