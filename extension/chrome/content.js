/* global browser, RedactAI */
(function () {
  'use strict';

  const api = typeof browser !== 'undefined' ? browser : chrome;

  const DEFAULT_ENABLED = {
    email: true, phone: true, ssn: true, name: true, date: true, address: true,
    employeeId: true, amount: true, routingNumber: true, hash: true,
    caseNumber: true, creditCard: true, cvv: true, iban: true, accountNumber: true,
    nationalId: true, passport: true, patientId: true, ipv4: false, ipv6: false, mac: false,
    obfuscation: true, secret: true,
  };

  let settings = {
    enabledTypes: DEFAULT_ENABLED,
    customTerms: [],
    style: 'type',
    customPatterns: [],
  };
  let domainRules = [];
  let autoCopy = true;
  let autoPaste = false; // optional, off by default

  async function loadSettings() {
    try {
      const stored = await api.storage.local.get(['enabledTypes', 'customTerms', 'style', 'domainRules', 'customPatterns', 'autoCopy', 'autoPaste']);
      settings = {
        enabledTypes: Object.assign({}, DEFAULT_ENABLED, stored.enabledTypes || {}),
        customTerms: (stored.customTerms || '').split(',').map((s) => s.trim()).filter(Boolean),
        style: stored.style || 'type',
        customPatterns: stored.customPatterns || [],
      };
      domainRules = stored.domainRules || [];
      autoCopy = stored.autoCopy !== false;
      autoPaste = stored.autoPaste === true;
    } catch (e) {
      // storage may be unavailable in some contexts (e.g. sandboxed iframes)
    }
  }
  loadSettings();

  api.storage.onChanged.addListener((changes, area) => {
    if (area === 'local') loadSettings();
  });

  function isRedactionEnabledForThisPage() {
    const host = location.hostname.toLowerCase();
    const rule = domainRules.find((r) => host === r.domain || host.endsWith('.' + r.domain));
    if (rule) return rule.action === 'enabled';
    return true; // default: on everywhere
  }

  function showToast(message) {
    let toast = document.getElementById('__redactai_toast__');
    if (!toast) {
      toast = document.createElement('div');
      toast.id = '__redactai_toast__';
      toast.style.cssText = [
        'position:fixed', 'bottom:24px', 'right:24px', 'z-index:2147483647', 'max-width:360px',
        'background:#15171A', 'color:#fff', 'padding:14px 20px', 'border-radius:8px', 'border-left:6px solid #E4572E',
        'font:600 16px -apple-system,Segoe UI,Roboto,sans-serif', 'line-height:1.4', 'box-shadow:0 6px 20px rgba(0,0,0,.3)',
        'transition:opacity .3s',
      ].join(';');
      document.documentElement.appendChild(toast);
    }
    toast.textContent = message;
    toast.style.opacity = '1';
    clearTimeout(toast._hideTimer);
    toast._hideTimer = setTimeout(() => { toast.style.opacity = '0'; }, 3500);
  }

  function runRedaction(text) {
    return RedactAI.redact(text, {
      style: settings.style,
      enabledTypes: settings.enabledTypes,
      customTerms: settings.customTerms,
      customPatterns: settings.customPatterns,
      reversible: false,
    });
  }

  // --- Intercept native copy so PII never lands on the clipboard ---
  document.addEventListener('copy', (event) => {
    if (!autoCopy || !isRedactionEnabledForThisPage()) return;
    let selection = window.getSelection ? window.getSelection().toString() : '';
    const el = document.activeElement;
    if (!selection && el && typeof el.selectionStart === 'number') selection = el.value.slice(el.selectionStart, el.selectionEnd);
    if (!selection || !selection.trim()) return;
    if (typeof RedactAI === 'undefined') return;

    let result;
    try {
      result = runRedaction(selection);
    } catch (e) {
      return; // fail open rather than break the page's copy behavior
    }

    if (result.matches.length > 0) {
      event.preventDefault();
      event.clipboardData.setData('text/plain', result.redacted);
      showToast(`CodeUnit Redact: redacted ${result.matches.length} item(s) before copy`);
    }
  }, true);

  // --- Optional: redact before pasting (off by default) ---
  // Works only for a real user paste into a text field or a rich editor.
  // If the text can't be inserted, nothing is pasted and the user is told;
  // the original text is never inserted unredacted.
  function insertRedacted(el, text) {
    if (el.tagName === 'TEXTAREA' || (el.tagName === 'INPUT' && /^(text|search|email|url|tel)?$/i.test(el.type || ''))) {
      const start = el.selectionStart, end = el.selectionEnd;
      el.setRangeText(text, start, end, 'end');
      el.dispatchEvent(new Event('input', { bubbles: true }));
      return true;
    }
    if (el.isContentEditable) {
      return document.execCommand('insertText', false, text) === true;
    }
    return null; // not an editable target: nothing to do
  }

  document.addEventListener('paste', (event) => {
    if (!autoPaste || !isRedactionEnabledForThisPage()) return;
    if (typeof RedactAI === 'undefined' || !event.clipboardData) return;
    const text = event.clipboardData.getData('text/plain');
    if (!text || !text.trim()) return;
    const el = event.target;
    if (!el || !(el.isContentEditable || el.tagName === 'TEXTAREA' || el.tagName === 'INPUT')) return;

    let result;
    try {
      result = runRedaction(text);
    } catch (e) {
      event.preventDefault();
      showToast('CodeUnit Redact could not check this paste, so nothing was pasted.');
      return;
    }
    if (result.matches.length === 0) return; // leave ordinary paste untouched

    event.preventDefault();
    let inserted = false;
    try { inserted = insertRedacted(el, result.redacted) === true; } catch (e) { inserted = false; }
    showToast(inserted
      ? `CodeUnit Redact: redacted ${result.matches.length} item(s) before paste`
      : 'CodeUnit Redact could not paste here. Use the popup to copy the redacted text.');
  }, true);

  // --- Context-menu triggered redaction (background.js -> here) ---
  api.runtime.onMessage.addListener((msg) => {
    if (msg && msg.type === 'REDACT_SELECTION' && msg.selectionText) {
      if (typeof RedactAI === 'undefined') return;
      const result = runRedaction(msg.selectionText);
      navigator.clipboard.writeText(result.redacted).then(() => {
        showToast(result.matches.length
          ? `Redacted ${result.matches.length} item(s) — copied to clipboard`
          : 'No PII detected — copied as-is');
      });
    }
  });
})();
