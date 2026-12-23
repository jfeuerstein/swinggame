// The one thing no other check sees until somebody opens the page it is on: a name that nothing defines.
//   npx eslint@9.17.0 -c tools/eslint.config.mjs src
const browser =
  'window document navigator location localStorage sessionStorage performance requestAnimationFrame cancelAnimationFrame ' +
  'setTimeout clearTimeout setInterval clearInterval addEventListener removeEventListener dispatchEvent CustomEvent Event console ' +
  'fetch URL URLSearchParams Blob File Image Audio AudioContext OfflineAudioContext HTMLElement getComputedStyle matchMedia ' +
  'innerWidth innerHeight devicePixelRatio screen history caches indexedDB crypto self TextDecoder TextEncoder FontFace ' +
  'ResizeObserver IntersectionObserver MutationObserver OffscreenCanvas createImageBitmap atob btoa structuredClone queueMicrotask ' +
  'confirm visualViewport Path2D ImageData DOMException AbortController Worker CSS KeyboardEvent PointerEvent Response Request isSecureContext';
export default [
  {
    files: ['**/*.js'],
    languageOptions: { ecmaVersion: 2024, sourceType: 'module', globals: Object.fromEntries(browser.split(' ').map((k) => [k, 'readonly'])) },
    linterOptions: { reportUnusedDisableDirectives: 'off' },
    rules: { 'no-undef': 'error', 'no-dupe-keys': 'error', 'no-dupe-class-members': 'error', 'no-const-assign': 'error', 'no-unreachable': 'error' },
  },
];
