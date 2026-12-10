// Loaded synchronously before first paint to avoid theme flash
(function () {
  var STORAGE_KEY = 'iism_accent_color';
  var DEFAULT_COLOR = '#0f766e';
  var PRESET_COLORS = [
    { name: 'Teal', hex: '#0f766e' },
    { name: 'Emerald', hex: '#047857' },
    { name: 'Navy', hex: '#1d4ed8' },
    { name: 'Indigo', hex: '#4338ca' },
    { name: 'Plum', hex: '#7e22ce' },
    { name: 'Crimson', hex: '#be123c' },
    { name: 'Amber', hex: '#b45309' },
    { name: 'Slate', hex: '#334155' }
  ];

  function normalizeHex(hex) {
    var s = String(hex || '').trim();
    if (/^#[0-9a-fA-F]{6}$/.test(s)) return s.toLowerCase();
    if (/^#[0-9a-fA-F]{3}$/.test(s)) {
      return '#' + s[1] + s[1] + s[2] + s[2] + s[3] + s[3];
    }
    return DEFAULT_COLOR;
  }

  function hexToRgb(hex) {
    var h = normalizeHex(hex).slice(1);
    return {
      r: parseInt(h.slice(0, 2), 16),
      g: parseInt(h.slice(2, 4), 16),
      b: parseInt(h.slice(4, 6), 16)
    };
  }

  function darken(rgb, factor) {
    var r = Math.max(0, Math.round(rgb.r * (1 - factor)));
    var g = Math.max(0, Math.round(rgb.g * (1 - factor)));
    var b = Math.max(0, Math.round(rgb.b * (1 - factor)));
    return 'rgb(' + r + ', ' + g + ', ' + b + ')';
  }

  function contrastText(rgb) {
    var yiq = (rgb.r * 299 + rgb.g * 587 + rgb.b * 114) / 1000;
    return yiq >= 155 ? '#0f172a' : '#ffffff';
  }

  function applyColor(hex) {
    var clean = normalizeHex(hex);
    var rgb = hexToRgb(clean);
    var root = document.documentElement;
    root.style.setProperty('--accent', clean);
    root.style.setProperty('--accent-rgb', rgb.r + ', ' + rgb.g + ', ' + rgb.b);
    root.style.setProperty('--accent-strong', darken(rgb, 0.18));
    root.style.setProperty('--accent-soft', 'rgba(' + rgb.r + ', ' + rgb.g + ', ' + rgb.b + ', 0.11)');
    root.style.setProperty('--accent-border', 'rgba(' + rgb.r + ', ' + rgb.g + ', ' + rgb.b + ', 0.28)');
    root.style.setProperty('--accent-text', contrastText(rgb));
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', clean);
    return clean;
  }

  var saved = DEFAULT_COLOR;
  try {
    saved = localStorage.getItem(STORAGE_KEY) || DEFAULT_COLOR;
  } catch (err) {
    saved = DEFAULT_COLOR;
  }
  saved = applyColor(saved);

  window.__IISM_THEME__ = {
    PRESET_COLORS: PRESET_COLORS,
    DEFAULT_COLOR: DEFAULT_COLOR,
    getAccentColor: function () {
      return saved;
    },
    setAccentColor: function (hex) {
      saved = applyColor(hex);
      try {
        localStorage.setItem(STORAGE_KEY, saved);
      } catch (err) {
        // Ignore storage errors in private browsing
      }
      return saved;
    }
  };
})();
