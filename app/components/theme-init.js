(function () {
  try {
    var mode = 'system';
    try {
      var stored = window.localStorage.getItem('theme');
      if (stored === 'light' || stored === 'dark' || stored === 'system') {
        mode = stored;
      }
    } catch (e) {}
    var resolved = 'light';
    if (mode === 'dark') {
      resolved = 'dark';
    } else if (mode === 'system') {
      try {
        if (window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches) {
          resolved = 'dark';
        }
      } catch (e) {}
    }
    var root = document.documentElement;
    if (resolved === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    root.setAttribute('data-theme', resolved);
    root.setAttribute('data-theme-mode', mode);
    root.style.colorScheme = resolved;
  } catch (e) {}
})();
