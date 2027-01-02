// Applies the saved appearance choice: 'system' (default), 'light' or 'dark'.
(function () {
  const api = globalThis.browser || globalThis.chrome;
  function apply(value) {
    if (value === 'light' || value === 'dark') document.documentElement.dataset.theme = value;
    else delete document.documentElement.dataset.theme;
    const select = document.getElementById('themeSelect');
    if (select) select.value = value || 'system';
  }
  api.storage.local.get('theme').then((s) => apply(s.theme));
  api.storage.onChanged.addListener((c, area) => { if (area === 'local' && c.theme) apply(c.theme.newValue); });
  const select = document.getElementById('themeSelect');
  if (select) select.addEventListener('change', () => api.storage.local.set({ theme: select.value }));
})();
