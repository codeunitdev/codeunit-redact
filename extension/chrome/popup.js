/* global browser, RedactAI, nlp */
(function () {
  'use strict';

  const TYPE_META = [
    { key: 'secret', label: 'Passwords and API keys' },
    { key: 'email', label: 'Email addresses' },
    { key: 'phone', label: 'Phone numbers' },
    { key: 'ssn', label: 'SSN / SIN' },
    { key: 'name', label: "People's names" },
    { key: 'date', label: 'Dates' },
    { key: 'address', label: 'Addresses' },
    { key: 'employeeId', label: 'Employee/Badge IDs' },
    { key: 'amount', label: 'Dollar amounts' },
    { key: 'routingNumber', label: 'Routing numbers' },
    { key: 'hash', label: 'Hashes / keys' },
    { key: 'caseNumber', label: 'Case/report numbers' },
    { key: 'creditCard', label: 'Credit cards' },
    { key: 'cvv', label: 'CVV codes' },
    { key: 'iban', label: 'IBAN' },
    { key: 'accountNumber', label: 'Account numbers' },
    { key: 'nationalId', label: 'National ID numbers' },
    { key: 'passport', label: 'Passport numbers' },
    { key: 'patientId', label: 'Patient IDs' },
    { key: 'ipv4', label: 'IPv4 addresses' },
    { key: 'ipv6', label: 'IPv6 addresses' },
    { key: 'mac', label: 'MAC addresses' },
    { key: 'obfuscation', label: 'Obfuscation detection (spaced digits, leetspeak, line-wraps)' },
  ];

  const DEFAULT_ENABLED = {
    email: true, phone: true, ssn: true, name: true, date: true, address: true,
    employeeId: true, amount: true, routingNumber: true, hash: true,
    caseNumber: true, creditCard: true, cvv: true, iban: true, accountNumber: true,
    nationalId: true, passport: true, patientId: true, ipv4: false, ipv6: false, mac: false,
    obfuscation: true, secret: true,
  };

  const $ = (id) => document.getElementById(id);
  let lastOriginalText = '';
  let lastTokenMap = {};
  let loadedCustomPatterns = [];

  function getBrowserAPI() {
    return typeof browser !== 'undefined' ? browser : chrome;
  }

  async function loadSettings() {
    const api = getBrowserAPI();
    const stored = await api.storage.local.get(['enabledTypes', 'customTerms', 'style', 'courseUrl', 'customPatterns']);
    return {
      enabledTypes: Object.assign({}, DEFAULT_ENABLED, stored.enabledTypes || {}),
      customTerms: stored.customTerms || '',
      style: stored.style || 'type',
      courseUrl: stored.courseUrl || '',
      customPatterns: stored.customPatterns || [],
    };
  }

  async function saveSettings(partial) {
    const api = getBrowserAPI();
    await api.storage.local.set(partial);
  }

  function renderCheckboxes(enabledTypes) {
    const container = $('typeCheckboxes');
    container.innerHTML = '';
    TYPE_META.forEach((t) => {
      const label = document.createElement('label');
      const cb = document.createElement('input');
      cb.type = 'checkbox';
      cb.dataset.type = t.key;
      cb.checked = !!enabledTypes[t.key];
      cb.addEventListener('change', onSettingsChanged);
      label.appendChild(cb);
      label.appendChild(document.createTextNode(t.label));
      container.appendChild(label);
    });
  }

  function readEnabledTypesFromUI() {
    const result = {};
    document.querySelectorAll('#typeCheckboxes input[type=checkbox]').forEach((cb) => {
      result[cb.dataset.type] = cb.checked;
    });
    return result;
  }

  function readStyleFromUI() {
    const el = document.querySelector('input[name=style]:checked');
    return el ? el.value : 'type';
  }

  async function onSettingsChanged() {
    await saveSettings({
      enabledTypes: readEnabledTypesFromUI(),
      customTerms: $('customTerms').value,
      style: readStyleFromUI(),
    });
  }

  function parseCustomTerms(str) {
    return (str || '').split(',').map((s) => s.trim()).filter(Boolean);
  }

  function renderMatches(matches) {
    const list = $('matchList');
    list.innerHTML = '';
    if (!matches.length) {
      list.innerHTML = '<div style="text-align:center;padding:6px;">No PII detected </div>';
      return;
    }
    matches.forEach((m) => {
      const row = document.createElement('div');
      row.className = 'match-item';
      const left = document.createElement('span');
      left.className = 'm-label';
      left.textContent = m.label;
      const right = document.createElement('span');
      right.textContent = 'redacted';
      row.appendChild(left);
      row.appendChild(right);
      list.appendChild(row);
    });
  }

  async function doRedact() {
    const text = $('inputText').value;
    if (!text.trim()) return;

    const enabledTypes = readEnabledTypesFromUI();
    const customTerms = parseCustomTerms($('customTerms').value);
    const style = readStyleFromUI();

    const { redacted, matches, tokenMap } = RedactAI.redact(text, {
      style, enabledTypes, customTerms, reversible: false, customPatterns: loadedCustomPatterns,
    });

    // Also compute a reversible token map (separately) so "Restore" works
    // even though the visible output uses the user's chosen display style.
    const reversibleResult = RedactAI.redact(text, {
      enabledTypes, customTerms, reversible: true, customPatterns: loadedCustomPatterns,
    });

    lastOriginalText = text;
    lastTokenMap = reversibleResult.tokenMap;

    $('outputText').value = redacted;
    $('resultPanel').hidden = false;
    $('matchCount').textContent = String(matches.length);
    renderMatches(matches);
  }

  async function requestClipboardReadPermission() {
    const api = getBrowserAPI();
    if (!api.permissions) return true;
    try {
      const granted = await api.permissions.request({ permissions: ['clipboardRead'] });
      return granted;
    } catch (e) {
      return true; // some browsers auto-grant / don't support permissions.request for clipboardRead
    }
  }

  async function readClipboard() {
    await requestClipboardReadPermission();
    try {
      const text = await navigator.clipboard.readText();
      $('inputText').value = text;
    } catch (e) {
      alert('Could not read clipboard. Your browser may require you to grant clipboard permission, or paste manually with Ctrl/Cmd+V.');
    }
  }

  async function copyRedacted() {
    const text = $('outputText').value;
    try {
      await navigator.clipboard.writeText(text);
      const btn = $('copyBtn');
      const original = btn.textContent;
      btn.textContent = 'Copied!';
      setTimeout(() => { btn.textContent = original; }, 1200);
    } catch (e) {
      alert('Could not write to clipboard.');
    }
  }

  function restoreOriginal() {
    if (!lastOriginalText) return;
    $('outputText').value = lastOriginalText;
    $('matchCount').textContent = '0';
    $('matchList').innerHTML = '<div style="text-align:center;padding:6px;">Original restored</div>';
  }

  async function init() {
    const settings = await loadSettings();
    loadedCustomPatterns = settings.customPatterns;
    renderCheckboxes(settings.enabledTypes);
    $('customTerms').value = settings.customTerms;
    document.querySelector(`input[name=style][value="${settings.style}"]`).checked = true;
    const s = await getBrowserAPI().storage.local.get(['autoCopy', 'donationBanner', 'courseBanner', 'courseUrl']);
    $('autoCopy').checked = s.autoCopy !== false;
    $('autoCopy').addEventListener('change', () => saveSettings({ autoCopy: $('autoCopy').checked }));
    const web = (u) => (/^https:\/\//i.test(u || '') ? u : '');
    const links = {
      donateLink: s.donationBanner === false ? '' : web(REDACTAI_CONFIG.donateUrl),
      courseLink: s.courseBanner === false ? '' : web(s.courseUrl || REDACTAI_CONFIG.courseUrl),
    };
    Object.entries(links).forEach(([id, url]) => { $(id).hidden = !url; if (url) $(id).href = url; });
    document.querySelector('.footer').hidden = !links.donateLink && !links.courseLink;

    $('customTerms').addEventListener('change', onSettingsChanged);
    document.querySelectorAll('input[name=style]').forEach((r) => r.addEventListener('change', onSettingsChanged));

    $('readClipboardBtn').addEventListener('click', readClipboard);
    $('redactBtn').addEventListener('click', doRedact);
    $('copyBtn').addEventListener('click', copyRedacted);
    $('restoreBtn').addEventListener('click', restoreOriginal);
    $('settingsBtn').addEventListener('click', () => getBrowserAPI().runtime.openOptionsPage());
    $('helpBtn').addEventListener('click', () => {
      getBrowserAPI().tabs.create({ url: getBrowserAPI().runtime.getURL('options.html#help') });
    });
  }

  document.addEventListener('DOMContentLoaded', init);
})();
