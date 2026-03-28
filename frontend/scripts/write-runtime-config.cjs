const fs = require('fs');
const path = require('path');

const rawValue = process.env.API_BASE_URL || process.env.VITE_API_URL || '';
const normalized = String(rawValue).trim().replace(/\/+$/, '');

const output = [
  '// Runtime API configuration injected at build time.',
  '// Set API_BASE_URL (or VITE_API_URL) in Netlify to override.',
  '(function () {',
  `  var value = window.__API_BASE_URL__ || ${JSON.stringify(normalized)};`,
  '  if (value) {',
  '    window.__API_BASE_URL__ = value;',
  '  }',
  '})();',
  ''
].join('\n');

const target = path.join(__dirname, '..', 'public', 'js', 'runtime-config.js');
fs.writeFileSync(target, output, 'utf8');
