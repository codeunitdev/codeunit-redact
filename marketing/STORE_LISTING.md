# CodeUnit Redact: store listing (production)

Publisher: CodeUnit Technologies Limited (CodeUnit)
Website: https://codeunit.org
Support: contact@codeunit.org
Licence: MIT (see LICENSE)
Source code: https://github.com/codeunitdev/codeunit-redact (add once the repository is public)
Donate: https://paystack.shop/pay/codeunit-redact (optional)

---

## Chrome Web Store

**Name:** CodeUnit Redact

**Short description (132 characters max):**
Redacts names, emails, phone numbers, IDs and secrets from text before you paste it into AI chatbots. Runs locally.

**Detailed description:**

CodeUnit Redact finds personal data and secrets in text and replaces them with labels such as [EMAIL], [PHONE] or [NAME]. Use it before you paste text into an AI chatbot, a form or a web application.

Everything runs in your browser. Your text is not sent to CodeUnit or to anyone else.

What it finds
- Names, emails, phone numbers (including Nigerian and UK formats), addresses and postcodes
- National identity, passport, tax, bank account and card numbers (card numbers are checked with the Luhn test)
- Dates of birth, IP and MAC addresses (optional)
- Passwords, API keys, tokens and other secrets
- Your own terms and custom patterns

How to use it
1. Paste text into the box in the popup and click Redact, or copy text from a web page.
2. Check the result, then copy the redacted text.
3. Turn on automatic redaction in Settings for copy from web pages, and optionally for paste.

Custom patterns
Add your own detection rules in Settings. Each rule is a label and a JavaScript regular expression. Rules are checked for safety before they are saved. You can edit, enable, disable and remove them.

Known limitation
Copy buttons on some websites copy text without going through CodeUnit Redact, so that text is not redacted. Use Ctrl+C, right-click Copy, or Redact Selection & Copy instead.

Limits
No tool finds every piece of sensitive data. Unfamiliar names and unusual formats can be missed. Check the result before you share it. Names are checked for English text only.

Privacy
Redaction runs on your device. CodeUnit Redact does not collect analytics, does not keep the text you redact, and has no accounts or servers. Settings are stored in your browser. Full policy: https://codeunit.org/privacy

Permissions and why they are needed
- Storage: saves your settings and custom patterns in your browser.
- Context menus: adds "Redact Selection & Copy" to the right-click menu.
- Clipboard write: copies the redacted text.
- Clipboard read (optional): the Read Clipboard button, only when you click it.
- Access to websites: redacts text you copy or paste on the page you are using.

Support: contact@codeunit.org

**Category:** Productivity
**Language:** English

---

## Firefox Add-ons (AMO)

**Name:** CodeUnit Redact

**Summary (250 characters max):**
Redacts names, emails, phone numbers, IDs and secrets from text before you paste it into AI chatbots. Runs locally in your browser.

**Description:** use the same text as the Chrome detailed description above, with these changes:
- Keep the "Known limitation" and "Permissions" sections exactly as written.
- Add: "Reviewers: see the notes to reviewer, which explain the two bundled libraries and how to test."

**Notes to reviewer:** paste the contents of docs/AMO_REVIEWER_NOTES.md.

**Privacy policy:** paste the contents of docs/PRIVACY_POLICY.md, or link https://codeunit.org/privacy once that page includes the extension section.

**Support email:** contact@codeunit.org
**Homepage:** https://codeunit.org
**Licence:** MIT

---

## Before you publish
- Replace https://github.com/codeunitdev/codeunit-redact and https://paystack.shop/pay/codeunit-redact, or delete those lines.
- Check the donation link is allowed on each store, and check the store dashboards before adding it to the listing.
- Confirm the privacy page at codeunit.org/privacy includes the extension section.
