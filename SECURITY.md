# Security policy

## Reporting a vulnerability
Do not open a public issue for a security problem. Email contact@codeunit.org with the subject "CodeUnit Redact security". Include the version, your browser, steps to reproduce, and an invented example of the input.

We aim to reply within 5 working days. Once fixed, we credit the reporter unless they ask us not to.

## Scope
In scope: anything that sends text off the device, stores text the user redacted, lets a web page read the extension's settings, or lets a custom pattern hang the browser.

Out of scope: a regex the user writes for their own use that is slow on their own data, when the safety check and the sandbox time limit already stop it.

## What the extension does and does not do
- Redaction runs locally in the browser. No text is sent to a server.
- The extension does not keep the text you redact.
- Settings are stored in browser extension storage.
- Redaction is not a guarantee. It can miss data. Check results before you share them.
