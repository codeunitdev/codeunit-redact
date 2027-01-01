/* global browser */
const api = typeof browser !== 'undefined' ? browser : chrome;

api.runtime.onInstalled.addListener(() => {
  api.contextMenus.create({
    id: 'redactai-redact-selection',
    title: 'Redact Selection & Copy',
    contexts: ['selection'],
  });

  // Seed default settings on first install only.
  api.storage.local.get(['enabledTypes']).then((stored) => {
    if (!stored.enabledTypes) {
      api.storage.local.set({
        enabledTypes: {
          email: true, phone: true, ssn: true, name: true, date: true, address: true,
          employeeId: true, amount: true, routingNumber: true, hash: true,
          caseNumber: true, creditCard: true, cvv: true, iban: true, accountNumber: true,
          nationalId: true, passport: true, patientId: true, ipv4: false, ipv6: false, mac: false,
          obfuscation: true, secret: true,
        },
        customTerms: '',
        customPatterns: [],
        style: 'type',
        donationBanner: true,
        courseBanner: true,
        courseUrl: '',
        domainRules: [],
      });
    }
  });
});

api.contextMenus.onClicked.addListener((info, tab) => {
  if (info.menuItemId === 'redactai-redact-selection' && tab && tab.id) {
    api.tabs.sendMessage(tab.id, { type: 'REDACT_SELECTION', selectionText: info.selectionText });
  }
});
