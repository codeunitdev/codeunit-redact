# Changelog

Renamed from RedactAI to CodeUnit Redact (25 December 2026).
## 3.0.1 (28 December 2026)
- Custom patterns can now be edited. Edits keep the pattern's id and on/off state.
- The regex safety check now rejects repeated groups that contain quantifiers or alternation, such as (a|a)* and ((a+))+. Bounded repeats such as {12,18} and two of the dataset patterns are accepted again.
- The copy notification is larger, has an accent edge and stays on screen for 3.5 seconds.
- Added a regression test for the synthetic dataset in tests/ (run with node tests/run-dataset.js).

## 3.0.0
Added: custom patterns, obfuscation and URL-encoding handling, password and API-key detection, naira/pound/euro amounts, Nigerian mobile numbers, labelled and some Nigerian names, automatic-copy switch.

Fixed before launch: names were not detected on web pages; original unredacted text was saved to storage; overlapping matches could leave part of a value visible; templates did not switch other categories off; Firefox package would not run; placeholder links shown in the popup.
