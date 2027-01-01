# Launch checklist

## Decide first
- [ ] **Name.** The product is now CodeUnit Redact. Search the Chrome, Edge and Firefox stores and the trademark registers for that name before submitting.
- [x] **Licence.** LICENSE is MIT. Say "open source" only once the code is public.
- [ ] **Automatic redaction on copy** is on by default. Confirm you want that.

## Test by hand (30 minutes)
- [ ] Load in Chrome and Firefox; follow the tutorial.
- [ ] Copy from a page, paste into ChatGPT, Claude and Gemini.
- [ ] Try your own documents.

## Publish
- [ ] Host website/ (for example GitHub Pages). The stores need the privacy policy URL.
- [ ] Fill tools/links.json and run set_links.py.
- [ ] Chrome Web Store developer account, upload extension/codeunit-redact-3.0.0-chrome.zip.
- [ ] Edge Partner Center, same zip.
- [ ] addons.mozilla.org, codeunit-redact-3.0.0-firefox.zip. It includes the third-party compromise library (minified): give the reviewer the npm link for compromise 14.14.3 and webextension-polyfill 0.12.0.
- [ ] Wait for approval. Review time varies, so do not announce a date before it.
- [ ] Put the live store link in the site, posts and directory entries, then post.
