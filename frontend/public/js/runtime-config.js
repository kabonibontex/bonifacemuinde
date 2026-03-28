// Runtime API configuration injected at build time.
// Set API_BASE_URL (or VITE_API_URL) in Netlify to override.
(function () {
  var value = window.__API_BASE_URL__ || '%%API_BASE_URL%%';
  if (value === '%%API_BASE_URL%%') {
    value = '';
  }
  if (value) {
    window.__API_BASE_URL__ = value;
  }
})();
