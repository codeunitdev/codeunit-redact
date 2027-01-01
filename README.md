# CodeUnit Redact 3.0.0: launch package

Start with **docs/LAUNCH_CHECKLIST.md**. It lists what only you can do.

| Folder | Contents |
|---|---|
| extension/ | Upload-ready zips for Chrome/Edge and Firefox, and their unpacked folders |
| images/ | Logo, store screenshots, promo tiles, X and directory images, demo GIF |
| marketing/ | Store listing, about page, X posts, directory submissions |
| website/ | Landing page, tutorial and privacy policy, ready to host |
| docs/ | Checklist, user guide, developer guide, test report, changelog |
| tools/ | set_links.py (your URLs) |

Fill in links: edit `tools/links.json`, then run `python3 tools/set_links.py`.

## Support the project
- Questions and bugs: contact@codeunit.org or a GitHub issue.
- Donate: https://paystack.shop/pay/codeunit-redact
- Free AI governance manual: https://codeunit.org/ai-governance-manual

## Known limitation
Copy buttons on some websites (for example a "Copy" icon next to a code block) copy text without going through CodeUnit Redact, so that text is not redacted. Use Ctrl+C, right-click Copy, or Redact Selection & Copy instead.
