/* global window, document */
(function initTheme() {
  try {
    var mode = window.localStorage.getItem('trello:theme');
    var resolved = 'light';
    if (mode === 'dark') {
      resolved = 'dark';
    } else if (mode === 'system') {
      resolved =
        window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches
          ? 'dark'
          : 'light';
    }
    document.documentElement.dataset.theme = resolved;
    document.documentElement.style.colorScheme = resolved;
  } catch {
    document.documentElement.dataset.theme = 'light';
    document.documentElement.style.colorScheme = 'light';
  }
})();
