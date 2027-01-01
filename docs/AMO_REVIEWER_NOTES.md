# Mozilla reviewer notes

Paste the text below into "Notes to Reviewer" when you submit the Firefox version.

---

Our own code is not minified, bundled or generated. There is no build step.

Two third-party libraries are included, unmodified, from their official npm releases:

1. lib/compromise.js (compromise 14.14.3, MIT)
   File: builds/compromise.js in https://registry.npmjs.org/compromise/-/compromise-14.14.3.tgz
   Readable source: https://github.com/spencermountain/compromise/tree/14.14.3

2. lib/browser-polyfill.js (webextension-polyfill 0.12.0, MPL-2.0)
   File: dist/browser-polyfill.min.js in https://registry.npmjs.org/webextension-polyfill/-/webextension-polyfill-0.12.0.tgz
   Readable source: https://github.com/mozilla/webextension-polyfill/tree/0.12.0

All text processing happens on the device. The extension sends no data.

To test: open any page, select text such as "Email jane.doe@example.com" and copy it, then paste. The address is replaced with [EMAIL].
