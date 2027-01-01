/* global browser */
(function () {
  'use strict';

  const $ = (id) => document.getElementById(id);

  function getBrowserAPI() {
    return typeof browser !== 'undefined' ? browser : chrome;
  }
  const api = getBrowserAPI();

  const TEMPLATES = {
    legal: { name: true, date: true, caseNumber: true, address: true, ssn: true },
    medical: { name: true, date: true, address: true, employeeId: true, ssn: true },
    financial: { creditCard: true, iban: true, routingNumber: true, amount: true, ssn: true },
    everything: {
      email: true, phone: true, ssn: true, name: true, date: true, address: true,
      employeeId: true, amount: true, routingNumber: true, hash: true, caseNumber: true,
      creditCard: true, cvv: true, iban: true, accountNumber: true, nationalId: true,
      passport: true, patientId: true, ipv4: true, ipv6: true, mac: true,
    },
  };

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text != null) node.textContent = text;
    return node;
  }

  function showToast() {
    const toast = $('saveToast');
    toast.hidden = false;
    setTimeout(() => { toast.hidden = true; }, 1600);
  }

  // --- Tabs ---
  function initTabs() {
    document.querySelectorAll('.tab-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('.tab-btn').forEach((b) => b.classList.remove('active'));
        document.querySelectorAll('.tab-panel').forEach((p) => p.classList.remove('active'));
        btn.classList.add('active');
        $(`tab-${btn.dataset.tab}`).classList.add('active');
      });
    });
  }

  // --- Templates ---
  function initTemplates() {
    document.querySelectorAll('[data-template]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const preset = TEMPLATES[btn.dataset.template];
        const off = Object.fromEntries(Object.keys(TEMPLATES.everything).map((k) => [k, false]));
        await api.storage.local.set({ enabledTypes: { ...off, secret: true, obfuscation: true, ...preset } });
        showToast();
      });
    });
  }

  // --- Custom Patterns ---
  async function getCustomPatterns() {
    const stored = await api.storage.local.get(['customPatterns']);
    return stored.customPatterns || [];
  }

  function renderLintResult(el, result) {
    el.hidden = false;
    el.className = 'lint-result ' + (result.safe ? 'ok' : 'bad');
    el.textContent = result.safe ? 'Pattern passed the safety check.' : `${result.reason}`;
  }

  function readPatternFormFields() {
    return {
      id: 'cp_' + Date.now().toString(36),
      label: $('cpLabel').value.trim() || 'CUSTOM PATTERN',
      pattern: $('cpPattern').value.trim(),
      flags: $('cpFlags').value.trim() || 'gi',
      priority: 45,
      validators: [
        $('cpRequireDigit').checked ? 'requireDigit' : null,
        $('cpRequireLetter').checked ? 'requireLetter' : null,
        $('cpLuhn').checked ? 'luhn' : null,
      ].filter(Boolean),
      enabled: true,
    };
  }

  let editingIndex = null;

  function clearPatternForm() {
    $('cpLabel').value = '';
    $('cpPattern').value = '';
    $('cpFlags').value = 'gi';
    $('cpRequireDigit').checked = false;
    $('cpRequireLetter').checked = false;
    $('cpLuhn').checked = false;
  }

  function setEditMode(on) {
    $('cpSaveBtn').textContent = on ? 'Update Pattern' : 'Save Pattern';
    $('cpCancelEditBtn').hidden = !on;
  }

  function cancelEdit() {
    editingIndex = null;
    clearPatternForm();
    setEditMode(false);
    $('cpLintResult').hidden = true;
  }

  async function startEditPattern(idx) {
    const patterns = await getCustomPatterns();
    const p = patterns[idx];
    if (!p) return;
    editingIndex = idx;
    const v = p.validators || [];
    $('cpLabel').value = p.label || '';
    $('cpPattern').value = p.pattern || '';
    $('cpFlags').value = p.flags || 'gi';
    $('cpRequireDigit').checked = v.includes('requireDigit');
    $('cpRequireLetter').checked = v.includes('requireLetter');
    $('cpLuhn').checked = v.includes('luhn');
    setEditMode(true);
    $('cpLabel').scrollIntoView({ block: 'center' });
  }

  async function renderCustomPatterns() {
    const patterns = await getCustomPatterns();
    const list = $('customPatternList');
    list.textContent = '';
    if (!patterns.length) {
      list.appendChild(el('div', 'hint', 'No custom patterns yet — add one below.'));
      return;
    }
    patterns.forEach((p, idx) => {
      const row = el('div', 'pattern-item');
      const top = el('div', 'pattern-top');
      const controls = el('span');

      const label = el('label', 'inline-check');
      const cb = el('input');
      cb.type = 'checkbox';
      cb.checked = p.enabled !== false;
      cb.dataset.toggle = idx;
      label.append(cb, ' Enabled');

      const remove = el('button', 'remove-btn', '✕ Remove');
      remove.dataset.remove = idx;

      const edit = el('button', 'btn secondary', 'Edit');
      edit.dataset.edit = idx;
      controls.append(label, ' ', edit, ' ', remove);
      top.append(el('span', 'pattern-label', p.label), controls);

      const meta = el('div', 'pattern-meta');
      meta.appendChild(el('code', null, `/${p.pattern}/${p.flags || ''}`));
      if (p.validators && p.validators.length) meta.append(' + ' + p.validators.join(', '));

      row.append(top, meta);
      list.appendChild(row);
    });

    list.querySelectorAll('[data-toggle]').forEach((cb) => {
      cb.addEventListener('change', async () => {
        const idx = Number(cb.dataset.toggle);
        const patterns2 = await getCustomPatterns();
        patterns2[idx].enabled = cb.checked;
        await api.storage.local.set({ customPatterns: patterns2 });
      });
    });
    list.querySelectorAll('[data-edit]').forEach((btn) => {
      btn.addEventListener('click', () => startEditPattern(Number(btn.dataset.edit)));
    });
    list.querySelectorAll('[data-remove]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const idx = Number(btn.dataset.remove);
        const patterns2 = await getCustomPatterns();
        patterns2.splice(idx, 1);
        await api.storage.local.set({ customPatterns: patterns2 });
        renderCustomPatterns();
      });
    });
  }

  function initCustomPatterns() {
    $('cpLintBtn').addEventListener('click', () => {
      const source = $('cpPattern').value.trim();
      const result = RedactAI.lintPatternSource(source);
      renderLintResult($('cpLintResult'), result);
    });

    // Sandbox test: runs the pattern in a dedicated Worker thread with a
    // hard timeout. Unlike the synchronous linter, this can actually
    // recover from a pattern that hangs — terminate() kills the worker's
    // thread outright, which is the only real way to stop a runaway regex
    // in JavaScript. Nothing else (no message, no data) crosses out of
    // that worker.
    $('cpTestBtn').addEventListener('click', () => {
      const source = $('cpPattern').value.trim();
      const flags = $('cpFlags').value.trim() || 'gi';
      const text = $('cpTestText').value;
      const resultEl = $('cpTestResult');
      const lint = RedactAI.lintPatternSource(source);
      if (!lint.safe) {
        resultEl.hidden = false;
        resultEl.className = 'lint-result bad';
        resultEl.textContent = `Blocked before testing: ${lint.reason}`;
        return;
      }
      if (!text.trim()) {
        resultEl.hidden = false;
        resultEl.className = 'lint-result bad';
        resultEl.textContent = 'Add some sample text above to test against.';
        return;
      }
      resultEl.hidden = false;
      resultEl.className = 'lint-result';
      resultEl.textContent = 'Testing in sandbox…';

      const worker = new Worker('lib/pattern-worker.js');
      const timeout = setTimeout(() => {
        worker.terminate();
        resultEl.className = 'lint-result bad';
        resultEl.textContent = 'Pattern timed out after 500ms in the sandbox and was terminated. Do not save this pattern — it likely causes catastrophic backtracking on some inputs even though the static check missed it.';
      }, 500);

      worker.onmessage = (e) => {
        clearTimeout(timeout);
        worker.terminate();
        const data = e.data;
        if (!data.ok) {
          resultEl.className = 'lint-result bad';
          resultEl.textContent = `Error: ${data.error}`;
          return;
        }
        resultEl.className = 'lint-result ok';
        resultEl.textContent = data.matches.length
          ? `Matched ${data.matches.length} time(s): ${data.matches.slice(0, 5).map((m) => JSON.stringify(m.text)).join(', ')}${data.matches.length > 5 ? '…' : ''}`
          : 'Ran safely, but matched nothing in your sample text.';
      };
      worker.postMessage({ source, flags, text });
    });

    $('cpSaveBtn').addEventListener('click', async () => {
      const fields = readPatternFormFields();
      const lint = RedactAI.lintPatternSource(fields.pattern);
      renderLintResult($('cpLintResult'), lint);
      if (!lint.safe) return; // fail closed; an edit in progress is kept
      if (!fields.label || !fields.pattern) return;

      const patterns = await getCustomPatterns();
      if (editingIndex !== null && patterns[editingIndex]) {
        const old = patterns[editingIndex];
        patterns[editingIndex] = {
          ...old,
          label: fields.label,
          pattern: fields.pattern,
          flags: fields.flags,
          validators: fields.validators,
        };
      } else {
        patterns.push(fields);
      }
      await api.storage.local.set({ customPatterns: patterns });
      cancelEdit();
      renderCustomPatterns();
      showToast();
    });
    $('cpCancelEditBtn').addEventListener('click', cancelEdit);

    renderCustomPatterns();
  }

  // --- Domain rules ---
  async function getDomainRules() {
    const stored = await api.storage.local.get(['domainRules']);
    return stored.domainRules || [];
  }

  async function renderDomainRules() {
    const rules = await getDomainRules();
    const list = $('domainRuleList');
    list.textContent = '';
    if (!rules.length) {
      list.appendChild(el('div', 'hint', 'No domain rules yet.'));
      return;
    }
    rules.forEach((r, idx) => {
      const row = el('div', 'rule-item');
      const text = el('span');
      text.append(el('strong', null, r.domain), ` — ${r.action === 'enabled' ? 'Always redact' : 'Never redact'}`);
      row.appendChild(text);
      const removeBtn = document.createElement('button');
      removeBtn.className = 'remove-btn';
      removeBtn.textContent = '✕ Remove';
      removeBtn.addEventListener('click', async () => {
        const rules2 = await getDomainRules();
        rules2.splice(idx, 1);
        await api.storage.local.set({ domainRules: rules2 });
        renderDomainRules();
      });
      row.appendChild(removeBtn);
      list.appendChild(row);
    });
  }

  function initDomainRules() {
    $('addDomainBtn').addEventListener('click', async () => {
      const domain = $('domainInput').value.trim().toLowerCase();
      const action = $('domainAction').value;
      if (!domain) return;
      const rules = await getDomainRules();
      rules.push({ domain, action });
      await api.storage.local.set({ domainRules: rules });
      $('domainInput').value = '';
      renderDomainRules();
      showToast();
    });
    renderDomainRules();
  }

  // --- Import / Export ---
  function initImportExport() {
    $('exportBtn').addEventListener('click', async () => {
      const data = await api.storage.local.get(['enabledTypes', 'customTerms', 'style', 'domainRules', 'courseUrl', 'customPatterns', 'autoCopy']);
      const json = JSON.stringify(data, null, 2);
      $('exportOutput').value = json;
      const blob = new Blob([json], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'redactai-settings.json';
      a.click();
      URL.revokeObjectURL(url);
    });

    $('importBtn').addEventListener('click', () => $('importFile').click());
    $('importFile').addEventListener('change', async (e) => {
      const file = e.target.files[0];
      if (!file) return;
      const text = await file.text();
      try {
        const parsed = JSON.parse(text);
        await api.storage.local.set(parsed);
        $('exportOutput').value = JSON.stringify(parsed, null, 2);
        showToast();
        renderDomainRules();
        renderCustomPatterns();
      } catch (err) {
        alert('Invalid JSON file.');
      }
    });
  }

  // --- Advanced ---
  async function initAdvanced() {
    const stored = await api.storage.local.get(['donationBanner', 'courseBanner', 'courseUrl', 'autoPaste']);
    $('autoPaste').checked = stored.autoPaste === true;
    $('donationBanner').checked = stored.donationBanner !== false;
    // The popup shows a donate link only when a donate URL is set, so hide
    // this switch when there is no URL. Otherwise it would appear to do nothing.
    if (!REDACTAI_CONFIG.donateUrl) {
      const row = $('donationBanner').closest('label') || $('donationBanner').parentElement;
      if (row) row.hidden = true;
    }
    $('courseBanner').checked = stored.courseBanner !== false;
    $('courseUrl').value = stored.courseUrl || '';

    $('saveAdvancedBtn').addEventListener('click', async () => {
      await api.storage.local.set({
        donationBanner: $('donationBanner').checked,
        courseBanner: $('courseBanner').checked,
        courseUrl: $('courseUrl').value.trim(),
        autoPaste: $('autoPaste').checked,
      });
      showToast();
    });
  }

  function openTabFromHash() {
    if (location.hash === '#help') {
      document.querySelector('[data-tab=help]').click();
    }
  }

  document.addEventListener('DOMContentLoaded', () => {
    initTabs();
    openTabFromHash();
    initTemplates();
    initCustomPatterns();
    initDomainRules();
    initImportExport();
    initAdvanced();
  });
})();
