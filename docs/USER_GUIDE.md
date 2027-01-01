# CodeUnit Redact tutorial

CodeUnit Redact hides personal data and secrets before you send text to a chatbot. It works in your browser. It can miss things, so read the result before you send it.

## 1. Install
**Chrome, Edge, Brave (from the zip):** unzip, open `chrome://extensions`, turn on Developer mode, choose Load unpacked, select the folder.

**Firefox 142+ (testing):** open `about:debugging`, This Firefox, Load Temporary Add-on, select `manifest.json`.

After installing, reload any tabs that were already open. Pin the icon to your toolbar.

## 2. Redact pasted text
1. Click the CodeUnit Redact icon.
2. Paste your text, or click Read Clipboard.
3. Click Redact.
4. Check the result, then click Copy Redacted and paste it into your chatbot.

Restore Original shows your text again while the popup is open.

## 3. Automatic protection when you copy
Copy text on a web page and CodeUnit Redact puts the redacted version on your clipboard, with a short notice. To copy something unchanged (an email address for a login, say), untick **Redact automatically when I copy from web pages**.

This applies to copying from web pages only. Text from desktop apps, PDFs opened in the browser's viewer, or typed directly into a chatbot is not intercepted. Use the popup for those.

You can also select text, right-click and choose **Redact Selection & Copy**.

## 4. Choose what is redacted
Tick or untick categories in the popup. IP and MAC addresses start off. Add your own words (project or client names) under Custom terms.

Choose the replacement style: [TYPE], [XXXX] or a lock.

## 5. Settings
- **Templates:** Legal, Medical, Financial or Everything.
- **Custom Patterns:** add a regular expression. Press Check Safety, then Test in Sandbox, then Save.
- **Domain Rules:** switch automatic redaction off on sites you trust.
- **Import / Export:** back up or share your settings. Only import files from people you trust.

## Known limits
- Names are the weakest category. Unfamiliar names can be missed, including many non-Western names. "Priya Raghunathan" was missed in testing. Add important names to Custom terms.
- English only.
- Addresses are recognised in common US/UK street forms and Nigerian "Plot" forms only.
- It can over-redact: a date or amount you wanted to keep may be hidden.
- Obfuscation detection covers spaced digits, simple letter-for-number swaps and line breaks. It will not stop someone deliberately evading it.


## Known limitation
Website copy buttons bypass redaction. Use Ctrl+C, right-click Copy or Redact Selection & Copy.
