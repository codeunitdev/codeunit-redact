# Contributing to CodeUnit Redact

Thank you for helping. This project handles text that may be sensitive, so changes are reviewed with security and privacy first.

## Before you start
- Open an issue first for anything bigger than a typo or a small fix.
- Never paste real personal data, secrets or client material into an issue, a test or a pull request. Use invented examples such as jane.doe@example.com.

## Making a change
1. Fork the repository on GitHub and make your change on a new branch.
2. Keep the change small and focused on one thing.
3. Run the tests: `node tests/run-dataset.js`. For the browser tests, see docs/DEVELOPER.md.
4. Update the help text (Settings > Help) and docs/CHANGELOG.md if behaviour changes.
5. Open a pull request using the template.

## Rules for the code
- All redaction runs locally. Do not add network requests, analytics or remote code.
- Do not add a dependency without explaining why in the pull request.
- Custom patterns stay data, not code. New validators must be added to the fixed list in src/redactor.js.
- Any new regex must pass the safety check and must not hang on long input.
- Keep the Chrome and Firefox builds identical except for the manifest.

## Licence
By contributing you agree that your change is released under the project licence (see LICENSE).
