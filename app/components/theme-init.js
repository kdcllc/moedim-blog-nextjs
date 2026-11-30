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
    var metas = document.querySelectorAll('meta[name="theme-color"]');
    for (var i = 0; i < metas.length; i++) {
      var m = metas[i];
      var color;
      if (mode === 'system') {
        var media = m.getAttribute('media') || '';
        color = media.indexOf('dark') !== -1 ? '#1c1917' : '#faf7f0';
      } else {
        color = resolved === 'dark' ? '#1c1917' : '#faf7f0';
      }
      m.setAttribute('content', color);
    }
  } catch (e) {}
})();
