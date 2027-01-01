# Test report
**Browser tests (Chromium, extension loaded), 13 of 13 passed:** copy from page and textarea, right-click handler (message sent directly; the native menu was not clicked), popup redaction and restore, hidden empty links, automatic-copy switch, sandbox test, custom pattern, unsafe pattern refused, financial template, no source text stored, no console errors.

**Mozilla web-ext lint:** 0 errors, 0 warnings.

**Speed:** about 0.5 s for 41,000 characters on the build machine.

**Not tested:** running in Firefox, Edge, Brave or Safari; mobile; Read Clipboard permission prompt; live chatbot sites. There is no measured accuracy rate, so none is claimed. Safari is not supported.
