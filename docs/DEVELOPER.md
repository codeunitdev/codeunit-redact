# Developer guide
`src/redactor.js` is the engine. It has no browser dependencies and runs in Node. Each `register(type, label, priority, regex, validate)` adds a detector. Overlapping matches are merged, so a lower-priority match is never left partly exposed.

`content.js` handles copy and right-click. `popup.*` and `options.*` are the interface. `config.js` holds launch links. `lib/pattern-worker.js` runs untrusted patterns with a timeout in the settings test.

The Chrome and Firefox builds differ only in the manifest (background worker vs script, Gecko settings).

Custom patterns are JSON data: `{id,label,pattern,flags,priority,validators:["requireDigit"|"requireLetter"|"luhn"]}`. The safety check is heuristic: a pattern that passes can still be slow on the page, so test in the sandbox first.

## Test commands (3.0.1)
- Dataset regression: `node tests/run-dataset.js`
- Browser tests (Chromium, Playwright): e2e, paste, help and edit scripts in qa/ and qa/v31/. They need the unpacked extension folder as an argument.
