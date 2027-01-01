/**
 * CodeUnit Redact v2 — Core Redaction Engine
 * ------------------------------------------------------------
 * Design principles (fixes vs. v1):
 *
 * 1. ORDERED, NON-OVERLAPPING PASSES
 *    v1 ran independent regex.replace() calls in an arbitrary order, so a
 *    credit card could get partially eaten by the "amount" or "routing
 *    number" pattern first. v2 finds ALL candidate matches from ALL
 *    detectors up front, resolves overlaps by preferring the most specific
 *    / longest match, then does a single left-to-right rebuild of the
 *    string. This guarantees no double-processing and no partial overlaps.
 *
 * 2. VALIDATED MATCHES, NOT JUST SHAPE
 *    Credit cards are verified with the Luhn checksum. IPs are verified to
 *    have octets in 0-255. Dates are verified to be real calendar dates.
 *    This is what actually kills false positives on "real world" text —
 *    a v1-style shape-only regex flags tons of non-PII numbers as cards.
 *
 * 3. REAL NLP FOR NAMES, NOT A HAND-WRITTEN VERB LIST
 *    v1 tried to catch person names by checking whether a capitalized
 *    phrase was followed by one of ~8 hardcoded verbs, plus a 500-word
 *    "safe list" of common capitalized words to suppress false positives.
 *    Both are brittle and don't generalize past the test document they
 *    were tuned on. v2 uses compromise.js's part-of-speech tagger to find
 *    #Person entities structurally (grammatical role, titles, possessives,
 *    known name gazetteer, etc.) instead of pattern-matching specific
 *    sentences. This is still not perfect (no NER system is), but it
 *    generalizes to unseen text instead of only the six examples in the
 *    v1 changelog.
 *
 * 4. NO "SAFE WORD WHITELIST" HACK
 *    Whitelists of "safe" English words are a losing game — you are
 *    always missing the 500-001st common word. Since names are now found
 *    via grammatical structure instead of "any two capitalized words",
 *    the false-positive-whitelist is no longer needed for names. A much
 *    smaller list of known non-name capitalized product/brand tokens is
 *    kept for edge cases (configurable by the user in Settings).
 *
 * This file has zero DOM/browser API dependencies so it can be unit
 * tested with plain Node and reused identically in popup.js, content.js,
 * and background.js.
 */

(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.RedactAI = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // ---------------------------------------------------------------------
  // Helpers
  // ---------------------------------------------------------------------

  function luhnCheck(numStr) {
    const digits = numStr.replace(/\D/g, '');
    if (digits.length < 12 || digits.length > 19) return false;
    let sum = 0;
    let alt = false;
    for (let i = digits.length - 1; i >= 0; i--) {
      let d = parseInt(digits[i], 10);
      if (alt) {
        d *= 2;
        if (d > 9) d -= 9;
      }
      sum += d;
      alt = !alt;
    }
    return sum % 10 === 0;
  }

  function validIPv4(str) {
    const parts = str.split('.');
    if (parts.length !== 4) return false;
    return parts.every((p) => {
      if (!/^\d{1,3}$/.test(p)) return false;
      const n = Number(p);
      return n >= 0 && n <= 255 && String(n) === p.replace(/^0+(?=\d)/, '') || (p === '0');
    });
  }

  const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
  const DAYS_IN_MONTH = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];

  function validCalendarDate(monthToken, day, year) {
    let mIdx;
    if (/^\d+$/.test(monthToken)) {
      mIdx = parseInt(monthToken, 10) - 1;
    } else {
      mIdx = MONTHS.indexOf(monthToken.slice(0, 3).toLowerCase());
    }
    if (mIdx < 0 || mIdx > 11) return false;
    const d = parseInt(day, 10);
    if (d < 1 || d > DAYS_IN_MONTH[mIdx]) return false;
    if (year) {
      const y = parseInt(year, 10);
      if (y < 1900 || y > 2100) return false;
    }
    return true;
  }

  // ---------------------------------------------------------------------
  // Detector registry
  // Each detector returns an array of {start, end, text, type, label}
  // Priority = higher runs "wins" ties when spans overlap (higher first).
  // ---------------------------------------------------------------------

  // ---------------------------------------------------------------------
  // v3: JSON-defined custom patterns
  // ---------------------------------------------------------------------
  // Users (or a shared "pattern pack" JSON file) can add new detectors
  // without touching any code — but that only stays safe if what they're
  // adding is DATA, not CODE. A custom pattern is therefore restricted to:
  //   { id, label, pattern (regex source string), flags, priority,
  //     validators: ["requireDigit", "luhn"] }
  // "validators" references a small fixed set of named, pre-audited
  // functions below — never an arbitrary function body from JSON. This is
  // what keeps "open source / auditable" true even as patterns grow: the
  // set of things a pattern can actually DO is closed and reviewable,
  // regardless of how many patterns get added.

  const VALIDATORS = {
    requireDigit: (m) => /\d/.test(m[0]),
    requireLetter: (m) => /[A-Za-z]/.test(m[0]),
    luhn: (m) => luhnCheck(m[0]),
  };

  // --- Static ReDoS linter -------------------------------------------------
  // A single catastrophic-backtracking regex can hang the tab it runs in —
  // and JS gives no way to abort a regex mid-.exec() on the same thread, so
  // this static check (run before a pattern is ever saved or executed) is
  // the primary defense, not a nice-to-have. It's a heuristic, not a proof:
  // it flags the classic nested-quantifier shapes responsible for the vast
  // majority of real-world ReDoS regexes, plus a hard length ceiling. It
  // will not catch every conceivable adversarial pattern (no static check
  // can, in general) — see the runtime caps in matchWithGuard() below for
  // the second layer, and options.js's "Test Pattern" sandbox for the third.
  const REDOS_SIGNATURES = [
    /\([^()]*[+*]\)[+*?]/, // (x+)+ , (x*)* , (x+)* , (x*)+ , also with trailing ?
    /\([^()]*[+*]\)\{\d+,\}/, // (x+){2,} unbounded repeat of a quantified group (bounded repeats are checked structurally)
    /(\\d|\\w|\\s|\.)\*\1\*\W/, // e.g. .*.* back to back — cheap redundant-scan smell
  ];

  // Flags a group that is repeated without an upper bound ( * + {n,} ) while
  // its own body contains a quantifier or alternation, e.g. (a|a)*, ((a+))+,
  // (\w+\s?)*. These are the shapes behind catastrophic backtracking. Bounded
  // repeats such as (?:\d[ -]?){12,18} are fixed-width and are allowed.
  function hasUnboundedNestedQuantifier(src) {
    const opens = [];
    let inClass = false;
    let flagged = false;
    for (let i = 0; i < src.length; i++) {
      const c = src[i];
      if (c === '\\') { i++; continue; }
      if (inClass) { if (c === ']') inClass = false; continue; }
      if (c === '[') { inClass = true; continue; }
      if (c === '(') { opens.push(i); continue; }
      if (c === ')' && opens.length) {
        const open = opens.pop();
        const inner = src.slice(open + 1, i)
          .replace(/\(\?(<?[=!]|:)/g, '(')
          .replace(/\\./g, '')
          .replace(/\[[^\]]*\]/g, '');
        const unbounded = /^(?:\*|\+|\{\d+,\})/.test(src.slice(i + 1));
        if (unbounded && /[+*?|]|\{\d/.test(inner)) flagged = true;
      }
    }
    return flagged;
  }

  function lintPatternSource(source) {
    if (typeof source !== 'string' || !source.length) {
      return { safe: false, reason: 'Pattern is empty.' };
    }
    if (source.length > 300) {
      return { safe: false, reason: 'Pattern is too long (300 char limit).' };
    }
    for (const sig of REDOS_SIGNATURES) {
      if (sig.test(source)) {
        return { safe: false, reason: 'Pattern contains a nested-quantifier shape known to cause catastrophic backtracking (e.g. (x+)+). Rewrite without a quantified group inside another quantified group.' };
      }
    }
    if (hasUnboundedNestedQuantifier(source)) {
      return { safe: false, reason: 'Pattern repeats a group that itself contains a quantifier or "|" (for example (a|a)* or (\\w+\\s?)*). This shape can cause catastrophic backtracking. Use one unambiguous pattern instead.' };
    }
    // Reject a raw quantifier stacked directly on another quantifier, e.g. "a++", "\d*+"
    if (/[+*}][+*]/.test(source)) {
      return { safe: false, reason: 'Pattern has two quantifiers in a row, which is almost always a typo or a backtracking risk.' };
    }
    try {
      // eslint-disable-next-line no-new
      new RegExp(source);
    } catch (e) {
      return { safe: false, reason: `Not a valid regular expression: ${e.message}` };
    }
    return { safe: true, reason: '' };
  }

  // --- Runtime guard --------------------------------------------------------
  // Bounds a match loop by both iteration count and wall-clock time so a
  // pattern that's merely *slow* (as opposed to truly catastrophic) can't
  // stall a large paste indefinitely. This cannot interrupt a single
  // pathological .exec() call already in flight — nothing in synchronous JS
  // can — which is exactly why the static linter above runs first.
  function matchWithGuard(regex, text, maxMatches, maxMillis) {
    const results = [];
    const re = new RegExp(regex.source, regex.flags.includes('g') ? regex.flags : regex.flags + 'g');
    const start = Date.now();
    let m;
    let count = 0;
    while ((m = re.exec(text)) !== null) {
      if (m[0].length === 0) { re.lastIndex++; continue; }
      results.push(m);
      count++;
      if (count >= maxMatches) break;
      if (count % 25 === 0 && Date.now() - start > maxMillis) break;
    }
    return results;
  }

  function buildCustomDetectors(customPatterns) {
    if (!Array.isArray(customPatterns)) return [];
    const built = [];
    customPatterns.forEach((cp) => {
      if (!cp || cp.enabled === false) return;
      const lint = lintPatternSource(cp.pattern || '');
      if (!lint.safe) return; // fail closed: never execute an unlinted/unsafe pattern
      let flags = (cp.flags || 'gi').replace(/[^gimsuy]/g, '');
      if (!flags.includes('g')) flags += 'g';
      let compiled;
      try {
        compiled = new RegExp(cp.pattern, flags);
      } catch (e) {
        return;
      }
      const validatorFns = (cp.validators || [])
        .map((name) => VALIDATORS[name])
        .filter(Boolean);
      built.push({
        type: `custom:${cp.id || cp.label || 'pattern'}`,
        label: cp.label || 'CUSTOM PATTERN',
        priority: typeof cp.priority === 'number' ? cp.priority : 45,
        regex: compiled,
        validate: validatorFns.length
          ? (m) => validatorFns.every((fn) => fn(m))
          : null,
        isCustom: true,
      });
    });
    return built;
  }

  // ---------------------------------------------------------------------
  // v3: obfuscation-aware normalization pass
  // ---------------------------------------------------------------------
  // Three specific, named obfuscation patterns are handled — this is
  // deliberately NOT a claim of general robustness against a determined
  // adversary (there is no such thing for a client-side regex/NLP tool).
  //
  //  1. Spaced-out digit groups: "4928 xxxx xxxx 8812" or "4 9 2 8". A
  //     digit run with single-space separators between every digit (or
  //     every group of digits) is collapsed to a plain digit string; that
  //     collapsed string is then re-checked against the *existing* number
  //     detectors (credit card/Luhn, phone length, SSN shape, etc.) so no
  //     new false-positive surface is added — it only catches obfuscated
  //     versions of things already recognized as sensitive.
  //  2. Simple leetspeak substitution for names (0→o, 1→i/l, 3→e, 4→a,
  //     5→s, 7→t, $→s, @→a). Because it's a strict 1:1 character swap, the
  //     de-leeted string has identical length/offsets to the original, so
  //     no offset-mapping is needed — NLP name-detection just runs a
  //     second time over the swapped copy.
  //  3. Hard line-break splits mid-token (e.g. an email or number wrapped
  //     across a line): lines are rejoined when a line boundary falls
  //     inside what looks like a single unbroken token (no surrounding
  //     whitespace), producing a normalized copy with an index map back to
  //     the original text so matches can be redacted at their true,
  //     original position.

  function findObfuscatedDigitSpans(text, enabledTypes) {
    const spans = [];
    // A run of 6+ digits where every digit (or small digit group) is
    // separated by exactly one space, e.g. "4 9 2 8 x x x x 8 8 1 2" or
    // "197 . 210 . 44 . 12"-style spacing. Kept intentionally narrow
    // (single-space separator only) to avoid swallowing ordinary prose
    // that happens to contain scattered short numbers.
    const spacedRunRegex = /\b(?:[0-9xX](?: [0-9xX]){5,})\b/g;
    let m;
    while ((m = spacedRunRegex.exec(text)) !== null) {
      const collapsed = m[0].replace(/ /g, '');
      // Re-check the collapsed form against real detectors so this can only
      // ever *catch an obfuscated instance of something already sensitive*,
      // not invent a new category of false positive.
      if (enabledTypes.creditCard !== false && /^\d{4}[xX]{4}[xX]{4}\d{4}$/.test(collapsed)) {
        spans.push({ start: m.index, end: m.index + m[0].length, text: m[0], type: 'creditCard', label: 'CREDIT CARD', priority: 96 });
        continue;
      }
      if (enabledTypes.creditCard !== false && /^\d{13,19}$/.test(collapsed) && luhnCheck(collapsed)) {
        spans.push({ start: m.index, end: m.index + m[0].length, text: m[0], type: 'creditCard', label: 'CREDIT CARD', priority: 96 });
        continue;
      }
      if (enabledTypes.ssn !== false && /^\d{9}$/.test(collapsed)) {
        const area = collapsed.slice(0, 3), group = collapsed.slice(3, 5), serial = collapsed.slice(5);
        if (area !== '000' && area !== '666' && Number(area) < 900 && group !== '00' && serial !== '0000') {
          spans.push({ start: m.index, end: m.index + m[0].length, text: m[0], type: 'ssn', label: 'SSN', priority: 101 });
          continue;
        }
      }
      if (enabledTypes.phone !== false && /^\d{7,15}$/.test(collapsed)) {
        spans.push({ start: m.index, end: m.index + m[0].length, text: m[0], type: 'phone', label: 'PHONE', priority: 81 });
      }
    }
    return spans;
  }

  const LEET_MAP = { '0': 'o', '1': 'l', '3': 'e', '4': 'a', '5': 's', '7': 't', '$': 's', '@': 'a' };

  function deleetify(text) {
    let out = '';
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      out += LEET_MAP[c] !== undefined ? LEET_MAP[c] : c;
    }
    return out;
  }

  function findLeetNameSpans(text) {
    if (typeof nlp !== 'function') return [];
    const deleeted = deleetify(text);
    if (deleeted === text) return []; // nothing to gain, skip a redundant NLP pass
    // Only bother re-running NLP if de-leeting actually touched a
    // capitalized-looking token, otherwise this doubles NLP cost on every
    // single redaction for no benefit.
    if (!/[A-Z][a-z]*[0134578$@][a-z]*/.test(text)) return [];
    try {
      return findNameSpans(deleeted).map((s) => ({
        ...s,
        text: text.slice(s.start, s.end), // report the ORIGINAL (leeted) substring
      }));
    } catch (e) {
      return [];
    }
  }

  // Rejoin a line break that falls in the middle of a single token (no
  // whitespace immediately before/after the break), so a wrapped email,
  // domain, or digit run is recognized as one piece. Returns a normalized
  // string plus a map from each normalized-string index back to the
  // original text index, so matches found in the normalized text can be
  // translated back to real, redactable offsets.
  function buildLineUnwrappedView(text) {
    const NONSPACE = /\S/;
    let normalized = '';
    const map = []; // map[i] = original index of normalized[i]
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (c === '\n') {
        const prev = text[i - 1];
        const next = text[i + 1];
        const midToken = prev && next && NONSPACE.test(prev) && NONSPACE.test(next)
          && prev !== '.' && prev !== ',' && prev !== ':' && prev !== ';'; // don't join after sentence-ish punctuation
        if (midToken) {
          continue; // drop the newline, effectively splicing the token back together
        }
      }
      normalized += c;
      map.push(i);
    }
    return { normalized, map };
  }

  function findLineUnwrappedSpans(text, enabledTypes, customTerms) {
    const { normalized, map } = buildLineUnwrappedView(text);
    if (normalized === text) return []; // no line breaks were mid-token; nothing to do
    const innerSpans = findAllSpans(normalized, enabledTypes, customTerms, { skipObfuscation: true });
    return innerSpans
      .filter((s) => map[s.start] !== undefined && map[s.end - 1] !== undefined)
      .map((s) => ({
        ...s,
        start: map[s.start],
        end: map[s.end - 1] + 1,
        text: text.slice(map[s.start], map[s.end - 1] + 1),
      }));
  }

  // Percent-encoded PII in a URL (?email=john%40example.com) won't match
  // any detector as-is since e.g. the email regex looks for a literal "@".
  // Rather than build a precise decoded-offset map (percent-encoding
  // collapses 3 chars into 1, so per-character mapping back is fiddly and
  // low-value here), this finds whole percent-encoded tokens, decodes just
  // that token in isolation, and — if the decoded token itself contains
  // recognizable PII — redacts the ENTIRE original token. That's a
  // deliberately conservative tradeoff: slightly more of the URL gets
  // hidden than the strict minimum, in exchange for not needing fragile
  // fine-grained offset math inside a query string.
  function findUrlEncodedSpans(text, enabledTypes, customTerms) {
    const spans = [];
    const tokenRegex = /[^\s"'<>&=?/#]*%[0-9A-Fa-f]{2}[^\s"'<>&=?/#]*/g;
    let m;
    while ((m = tokenRegex.exec(text)) !== null) {
      const token = m[0];
      let decoded;
      try {
        decoded = decodeURIComponent(token);
      } catch (e) {
        continue; // malformed percent-encoding, not our concern here
      }
      if (decoded === token) continue;
      let innerMatches;
      try {
        innerMatches = findAllSpans(decoded, enabledTypes, customTerms, { skipObfuscation: true });
      } catch (e) {
        continue;
      }
      if (!innerMatches.length) continue;
      const label = innerMatches.length === 1 ? innerMatches[0].label : 'ENCODED PII';
      const type = innerMatches.length === 1 ? innerMatches[0].type : 'urlEncoded';
      spans.push({
        start: m.index,
        end: m.index + token.length,
        text: token,
        type,
        label,
        priority: 82,
      });
    }
    return spans;
  }

  const DETECTORS = [];

  function register(type, label, priority, regex, validate) {
    DETECTORS.push({ type, label, priority, regex, validate });
  }

  // --- Structured identifiers (highest priority — very specific shapes) ---

  register('ssn', 'SSN', 100, /\b\d{3}-\d{2}-\d{4}\b/g, (m) => {
    // Reject obviously invalid SSNs (area 000/666/900-999, group 00, serial 0000)
    const [area, group, serial] = m[0].split('-');
    if (area === '000' || area === '666' || Number(area) >= 900) return false;
    if (group === '00' || serial === '0000') return false;
    return true;
  });

  register('creditCard', 'CREDIT CARD', 95,
    // NOTE: the old shape here was `(?:\d[ -]?){13,19}` — a run of 13-19
    // digits with an OPTIONAL separator after literally every single
    // digit. That's far looser than any real card ever looks (cards are
    // written either fully contiguous or grouped in 4s) and it was
    // matching digit fragments inside unrelated things like alphanumeric
    // case IDs whenever the digits happened to coincidentally pass Luhn.
    // Genuinely obfuscated single-digit-spaced cards ("4 9 2 8 x x x x…")
    // are still caught — by the dedicated, more conservative
    // findObfuscatedDigitSpans() pass below, which requires 6+ explicitly
    // single-space-separated characters before it even considers Luhn.
    /\b\d{4}[ -]?\d{4}[ -]?\d{4}[ -]?\d{1,7}\b|\b\d{4}[ -]?[xX]{4}[ -]?[xX]{4}[ -]?\d{4}\b|\b\d{4}[ -]?[xX]{4}[ -]?\d{4}\b/g,
    (m) => {
      const raw = m[0];
      // Masked card (contains x's) — treat shape itself as sufficient signal.
      if (/[xX]/.test(raw)) return true;
      return luhnCheck(raw);
    });

  register('iban', 'IBAN', 94, /\b[A-Z]{2}\d{2}[A-Z0-9]{10,30}\b/g, null);

  register('email', 'EMAIL', 90, /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g, null);

  register('ipv6', 'IP ADDRESS', 89,
    /\b(?:[A-Fa-f0-9]{1,4}:){7}[A-Fa-f0-9]{1,4}\b|\b(?:[A-Fa-f0-9]{1,4}:){1,7}:\b/g, null);

  register('ipv4', 'IP ADDRESS', 88,
    /\b(?:\d{1,3}\.){3}\d{1,3}\b/g,
    (m) => validIPv4(m[0]));

  register('mac', 'MAC ADDRESS', 87, /\b(?:[0-9A-Fa-f]{2}:){5}[0-9A-Fa-f]{2}\b/g, null);

  // --- Phone numbers ---
  // v1/early-v2 used a single US-shaped 3-3-4 regex, which (a) has no
  // leading boundary so it can start matching mid-way through an unrelated
  // longer digit string (e.g. a national ID number), and (b) can't match
  // non-US groupings like "+234 (0)9 290 4411". Two detectors instead:
  //  1. "formatted" — any digit run broken up by spaces/dots/dashes/parens,
  //     which covers essentially every country's conventional formatting,
  //     validated only on total digit count (7-15).
  //  2. "bare" — an unformatted 10-11 digit run, which is inherently
  //     ambiguous with account numbers / national IDs, so it's only
  //     treated as a phone number when a phone-context keyword appears
  //     shortly before it in the text.
  register('phone', 'PHONE', 80,
    // (?<!\d) instead of a leading \b: "+" is itself a non-word character,
    // so a plain \b anchor sits *after* the "+" and silently drops it from
    // the match. A digit-lookbehind still blocks starting mid-way through
    // an unrelated longer digit run, without excluding a leading "+".
    /(?<!\d)(?:\+\d{1,3}[\s.-]?)?(?:\(\d{1,4}\)[\s.-]?)?\d{1,4}(?:[\s.-]\d{1,4}){1,5}(?!\d)/g,
    (m) => {
      const digits = m[0].replace(/\D/g, '');
      if (digits.length < 7 || digits.length > 15) return false;
      // Short runs ("Order 1234 5678") need a phone word nearby.
      if (digits.length < 9 && !m[0].startsWith('+') && !/\b(phone|tel|call|mobile|fax|contact)\b/i.test(m.input.slice(Math.max(0, m.index - 35), m.index))) return false;
      // A digit-dash run this shape (e.g. "2026-8849") is indistinguishable
      // from a phone number in isolation — but many alphanumeric IDs
      // (case numbers, tracking codes, SKUs) are ALSO letters-and-digits
      // joined by dashes with no spaces, e.g. "CF-2026-8849-AX". Expand
      // outward through the same separator characters the match itself
      // uses (digits/dot/dash — deliberately NOT whitespace, since that's
      // where a real phone number's surrounding sentence naturally
      // breaks) to see the FULL token this match sits inside; if that
      // full token contains letters, this is almost certainly a fragment
      // of a larger ID, not a standalone phone number.
      const text = m.input;
      let start = m.index;
      let end = m.index + m[0].length;
      const isTokenChar = (c) => c !== undefined && /[A-Za-z0-9.-]/.test(c);
      while (isTokenChar(text[start - 1])) start--;
      while (isTokenChar(text[end])) end++;
      const fullToken = text.slice(start, end);
      if (/[A-Za-z]/.test(fullToken)) return false;
      return true;
    });

  register('phoneBare', 'PHONE', 79,
    /\b\d{10,11}\b/g,
    (m) => {
      const contextWindow = (m.input || '').slice(Math.max(0, m.index - 35), m.index);
      return /\b(phone|tel|telephone|mobile|cell|fax|call|contact)\b/i.test(contextWindow);
    });

  register('date', 'DATE', 70,
    /\b(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:tember)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\.?\s+\d{1,2},?\s+\d{4}\b|\b\d{1,2}[/-]\d{1,2}[/-]\d{2,4}\b/g,
    (m) => {
      const slash = m[0].match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{2,4})$/);
      if (slash) return validCalendarDate(slash[1], slash[2], slash[3]);
      const monthName = m[0].match(/^([A-Za-z]+)\.?\s+(\d{1,2}),?\s+(\d{4})$/);
      if (monthName) return validCalendarDate(monthName[1], monthName[2], monthName[3]);
      return true;
    });

  // NOTE on the detectors below: the "filler" between a label like "Case
  // Number" and its value is written as [^A-Za-z0-9\n]{0,N} rather than a
  // strict \s*:?\s*. Real documents wrap labels in markdown bold (**Case
  // File:**), extra punctuation ("Routing / Sort Code:"), etc. — a rigid
  // filler pattern simply fails to match and silently leaves the value
  // unredacted. The value portion also requires a lookahead asserting at
  // least one digit is present ((?=[A-Za-z0-9-]*\d)); without that guard a
  // plain label word immediately after the keyword (e.g. "File" in "Case
  // File:") satisfies a bare [A-Z0-9-]{4,15} class and gets consumed as if
  // it were the ID, which stops the match before it ever reaches the real
  // value.
  register('routingNumber', 'ROUTING NUMBER', 60,
    /\b(?:Routing|Sort\s*Code|ABA)\b[^\d\n]{0,25}\d{9}\b/gi, null);

  register('accountNumber', 'ACCOUNT NUMBER', 59,
    /\b(?:Account|Acct)\.?\s*(?:No\.?|Number|#)?[^A-Za-z0-9\n]{0,10}\d{6,17}\b/gi, null);

  register('nationalId', 'NATIONAL ID', 58,
    /\b(?:National\s+Identification\s+Number|National\s+ID(?:\s+Number)?)\s*(?:\([A-Z]{2,8}\))?[^A-Za-z0-9\n]{0,10}\d{6,15}\b|\bNIN\b[^A-Za-z0-9\n]{0,10}\d{6,15}\b/gi, null);

  register('passport', 'PASSPORT', 57,
    /\bPassport\s*(?:No\.?|Number)?[^A-Za-z0-9\n]{0,10}(?=[A-Z0-9]*\d)[A-Z0-9]{6,12}\b/gi, null);

  register('employeeId', 'EMPLOYEE ID', 55,
    /\b(?:EMP(?:LOYEE)?[\s#-]?ID|Badge(?:\s*ID)?\s*#?)\b[^A-Za-z0-9\n]{0,10}(?=[A-Za-z0-9-]*\d)[A-Z0-9-]{3,12}\b/gi, null);

  register('caseNumber', 'CASE NUMBER', 55,
    /\b(?:CASE|CPD\s*CASE|REPORT|INCIDENT|FILE)\b[^A-Za-z0-9\n]{0,10}(?:(?:NO\.?|NUMBER|#)[^A-Za-z0-9\n]{0,10})?(?!(?:19|20)\d\d\b)(?=[A-Za-z0-9-]*\d)[A-Z0-9-]{4,20}\b/gi, null);

  // Agency-style prefix ("CPD CASE", "FBI FILE") gets its own, deliberately
  // case-SENSITIVE detector (no 'i' flag) rather than folding into the
  // keyword-only pattern above. A case-insensitive short-prefix group
  // matches *any* 2-5 letter word immediately before "case/file/report"
  // (e.g. "on file", "the report") — real agency prefixes are written in
  // caps in source text, so requiring that literally is what actually
  // distinguishes them from ordinary English.
  register('caseNumber', 'CASE NUMBER', 55,
    /\b[A-Z]{2,5}[\s-](?:CASE|FILE|REPORT|INCIDENT)\b[^A-Za-z0-9\n]{0,10}(?:(?:NO\.?|NUMBER|#)[^A-Za-z0-9\n]{0,10})?(?!(?:19|20)\d\d\b)(?=[A-Za-z0-9-]*\d)[A-Z0-9-]{4,20}\b/g, null);

  register('patientId', 'PATIENT ID', 56,
    /\bPatient\s*(?:ID|No\.?|Number)?\b[^A-Za-z0-9\n]{0,10}(?=[A-Za-z0-9-]*\d)[A-Z0-9-]{3,15}\b/gi, null);

  register('cvv', 'CVV', 56,
    /\bCVV2?\b[^A-Za-z0-9\n]{0,6}\d{3,4}\b/gi, null);

  // Secrets: the most damaging thing to paste into a chatbot.
  register('secret', 'SECRET', 105,
    /\b(?:sk-[A-Za-z0-9_-]{16,}|gh[pousr]_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{30,}|AKIA[0-9A-Z]{16}|AIza[0-9A-Za-z_-]{30,}|xox[baprs]-[A-Za-z0-9-]{10,}|eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,})/g, null);
  register('secret', 'SECRET', 104,
    /\b(?:password|passwd|pwd|api[_ -]?key|secret|access[_ -]?token)\s*[:=]\s*["']?[^\s"',;]{4,}/gi, null);

  register('amount', 'AMOUNT', 40, /(?:[₦£€]|\bNGN\s?)\s?\d[\d,]*(?:\.\d{1,2})?(?:\s?(?:million|billion|thousand|[mbk]\b))?/gi, null);

  // Nigerian mobile numbers written without separators.
  register('phone', 'PHONE', 81, /(?<![\w.-])0[789][01]\d{8}(?![\w-])/g, null);

  // "Name: Jane Doe" style fields: the label is evidence, whatever the name's origin.
  register('name', 'NAME', 63,
    /(?<=\b(?:[Ff]ull [Nn]ame|[Nn]ame|[Pp]atient|[Cc]lient|[Ee]mployee|[Aa]pplicant|[Cc]ontact)\*{0,2}:\*{0,2}[ \t]+)[A-Z][A-Za-z'’-]+(?:[ \t]+[A-Z][A-Za-z'’-]+){1,3}/g, null);

  register('amount', 'AMOUNT', 40, /\$\s?\d{1,3}(?:,\d{3})*(?:\.\d{2})?\b/g, null);

  register('hash', 'HASH', 35,
    /\b(?=[a-fA-F0-9]{16,64}\b)(?=.*[a-f])(?=.*\d)[a-fA-F0-9]{16,64}\b|\b[a-fA-F0-9]{32,64}\b/g,
    (m) => /[a-fA-F]/.test(m[0]) && /\d/.test(m[0])); // require mixed alnum to avoid pure decimal numbers

  register('address', 'ADDRESS', 50,
    /\b\d{1,6}\s+[A-Za-z0-9.]+(?:\s+[A-Za-z0-9.]+){0,4}\s+(?:Street|St|Avenue|Ave|Road|Rd|Boulevard|Blvd|Lane|Ln|Drive|Dr|Court|Ct|Way|Place|Pl|Circle|Cir|Parkway|Pkwy|Terrace|Ter|Trail|Trl|Highway|Hwy|Close|Crescent)\b\.?(?:,?\s*(?:Suite|Ste|Apartment|Apt|Unit|#)\s*[A-Za-z0-9-]+)?(?:,\s*[A-Za-z][A-Za-z\s]*)?(?:,?\s*[A-Z]{2}\s*\d{5}(?:-\d{4})?)?/g,
    null);

  // Commonwealth / West-African-style addressing (plot + cadastral zone,
  // common in Nigeria and elsewhere) has no street-name-plus-suffix shape
  // at all, so the detector above structurally can't see it. This second,
  // narrower pattern anchors on "Plot <number>" instead and consumes up to
  // four comma-separated location segments after it. This is NOT a general
  // solution to international addresses — no regex covers every country's
  // addressing convention — but it closes this specific, common gap.
  register('addressPlot', 'ADDRESS', 50,
    /\bPlot\s+\d+[A-Za-z]?\b(?:,\s*[A-Za-z0-9]+(?:\s+[A-Za-z0-9]+){0,3}){1,4}/g, null);

  // ---------------------------------------------------------------------
  // Name detection via NLP (compromise.js) — falls back to a conservative
  // title + honorific regex if compromise isn't loaded in this context.
  // ---------------------------------------------------------------------

  const NAME_TAGS = ['FirstName', 'LastName', 'MaleName', 'FemaleName', 'Honorific'];

  // Institutions and places are frequently named after a person ("St.
  // Jude's Hospital", "Washington University") — compromise's tagger
  // correctly recognizes "Jude" as a first name in isolation, but that
  // doesn't mean it's PII here. Rather than special-case specific saints
  // or place names (which never generalizes), suppress any name match
  // that's immediately followed by a possessive 's + a capitalized
  // institution-type word — a structural pattern, not a name list.
  // compromise sometimes tokenizes a possessive as one term ("Jude's",
  // offset covers both), and sometimes leaves the "'s" outside the term —
  // handle both by optionally stripping a leading "'s" before checking for
  // the institution word.
  const INSTITUTION_SUFFIX = /^\s+(Hospital|University|College|School|Church|Cathedral|Clinic|Foundation|Center|Centre|Library|Museum|Bank|Institute|Academy|Medical\s+Center)\b/i;

  // compromise's name list is mostly Western. This supplements it with common
  // Nigerian and wider African given names. It is a short list, not coverage.
  const EXTRA_GIVEN = ('Adaeze Adebayo Adebola Adeola Adewale Ahmadu Aisha Amaka Amina Babajide Bolaji Bukola Chiamaka Chidi Chidinma Chinedu Chinonso Chioma Chisom Chukwudi Chukwuemeka Damilola Ebuka Efosa Emeka Folake Folasade Funke Funmilayo Ifeanyi Ifeoma Ikechukwu Ngozi Nkechi Nnamdi Obinna Olamide Oluwaseun Oluwatobi Onyeka Segun Seyi Temitope Titilayo Tochukwu Tunde Uchenna Yetunde Yusuf Zainab Musa Halima Hauwa Kwame Kofi Ama Wanjiru Thabo').split(' ');
  const GIVEN_PLUS_SURNAME = new RegExp('\\b(?:' + EXTRA_GIVEN.join('|') + ')(?:[ \\t]+(?!(?:And|The|On|At|In|Is|Was)\\b)[A-Z][A-Za-z\'’-]+){1,2}', 'g');

  function findNameSpans(text) {
    const spans = [];

    if (typeof nlp === 'function') {
      try {
        const doc = nlp(text);
        const people = doc.people().json({ offset: true });
        people.forEach((p) => {
          if (!p.terms || !p.terms.length) return;

          // compromise groups a whole noun-chunk together (e.g. "Director
          // Sarah Jenkins (Badge"), which absorbs adjacent role-nouns and
          // even parenthetical text that aren't actually part of the name.
          // Trim to the maximal contiguous run of terms that compromise
          // itself tagged as an actual name component (first/last/honorific)
          // rather than trusting the full chunk boundary.
          let bestRun = [];
          let currentRun = [];
          p.terms.forEach((term) => {
            const tags = term.tags || [];
            const isNameTerm = NAME_TAGS.some((t) => tags.includes(t));
            if (isNameTerm) {
              currentRun.push(term);
            } else {
              if (currentRun.length > bestRun.length) bestRun = currentRun;
              currentRun = [];
            }
          });
          if (currentRun.length > bestRun.length) bestRun = currentRun;
          if (!bestRun.length) return;

          const first = bestRun[0];
          const last = bestRun[bestRun.length - 1];
          if (!first.offset || !last.offset) return;
          const start = first.offset.start;
          const end = last.offset.start + last.offset.length;
          const matchText = text.slice(start, end);

          const trailingRaw = text.slice(end, end + 40);
          const trailing = trailingRaw.replace(/^'s\b/, '');
          if (INSTITUTION_SUFFIX.test(trailing)) return;

          spans.push({
            start,
            end,
            text: matchText,
            type: 'name',
            label: 'NAME',
            priority: 65,
          });
        });
      } catch (e) {
        // fall through to regex fallback below in addition to NLP results
      }
    }

    let gm;
    GIVEN_PLUS_SURNAME.lastIndex = 0;
    while ((gm = GIVEN_PLUS_SURNAME.exec(text)) !== null) {
      spans.push({ start: gm.index, end: gm.index + gm[0].length, text: gm[0], type: 'name', label: 'NAME', priority: 65 });
    }

    // Always also run the honorific-title pattern (Dr./Mr./Ms./Officer + Name)
    // since these are unambiguous regardless of NLP availability, and catch
    // cases compromise might miss (e.g. non-English-looking surnames).
    const titleRegex = /\b(?:Dr|Mr|Mrs|Ms|Miss|Prof|Officer|Detective|Sgt|Capt|Lt|Judge)\.?\s+[A-Z][a-zA-Z'-]+(?:\s+[A-Z][a-zA-Z'-]+)?\b/g;
    let m;
    while ((m = titleRegex.exec(text)) !== null) {
      spans.push({
        start: m.index,
        end: m.index + m[0].length,
        text: m[0],
        type: 'name',
        label: 'NAME',
        priority: 66,
      });
    }

    // Initial + surname pattern: "D. Miller" — keep initial, redact surname only.
    const initialRegex = /\b([A-Z])\.\s+([A-Z][a-zA-Z'-]+)\b/g;
    while ((m = initialRegex.exec(text)) !== null) {
      const surnameStart = m.index + m[0].indexOf(m[2]);
      spans.push({
        start: surnameStart,
        end: surnameStart + m[2].length,
        text: m[2],
        type: 'name',
        label: 'NAME',
        priority: 64,
      });
    }

    return spans;
  }

  // ---------------------------------------------------------------------
  // Core pipeline
  // ---------------------------------------------------------------------

  /**
   * Run all enabled detectors over `text` and return a flat, de-overlapped
   * list of match spans sorted by position.
   * @param {string} text
   * @param {Object} enabledTypes - map of type -> boolean
   * @param {string[]} customTerms - extra literal/regex terms to redact
   * @param {Object} [opts]
   * @param {Array}  [opts.customPatterns] - JSON-defined user patterns
   * @param {boolean} [opts.skipObfuscation] - internal recursion guard
   */
  function findAllSpans(text, enabledTypes, customTerms, opts) {
    opts = opts || {};
    let spans = [];
    const MAX_MATCHES_PER_DETECTOR = 2000;
    const MAX_MILLIS_PER_DETECTOR = 250;

    const activeDetectors = DETECTORS.concat(buildCustomDetectors(opts.customPatterns));

    activeDetectors.forEach((d) => {
      if (enabledTypes && enabledTypes[d.type] === false) return;
      const matches = matchWithGuard(d.regex, text, MAX_MATCHES_PER_DETECTOR, MAX_MILLIS_PER_DETECTOR);
      matches.forEach((m) => {
        if (d.validate && !d.validate(m)) return;
        spans.push({
          start: m.index,
          end: m.index + m[0].length,
          text: m[0],
          type: d.type,
          label: d.label,
          priority: d.priority,
        });
      });
    });

    if (!enabledTypes || enabledTypes.name !== false) {
      spans = spans.concat(findNameSpans(text));
    }

    if (!opts.skipObfuscation) {
      if (!enabledTypes || enabledTypes.obfuscation !== false) {
        spans = spans.concat(findObfuscatedDigitSpans(text, enabledTypes || {}));
        spans = spans.concat(findLeetNameSpans(text));
        spans = spans.concat(findLineUnwrappedSpans(text, enabledTypes, customTerms));
        spans = spans.concat(findUrlEncodedSpans(text, enabledTypes, customTerms));
      }
    }

    // Custom user-defined terms (exact, case-insensitive, word-boundary safe)
    if (customTerms && customTerms.length) {
      customTerms.forEach((term) => {
        const trimmed = term.trim();
        if (!trimmed) return;
        const escaped = trimmed.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        const re = new RegExp(`\\b${escaped}\\b`, 'gi');
        let m;
        while ((m = re.exec(text)) !== null) {
          spans.push({
            start: m.index,
            end: m.index + m[0].length,
            text: m[0],
            type: 'custom',
            label: 'CUSTOM',
            priority: 110,
          });
        }
      });
    }

    // Resolve overlaps by always preferring the higher-PRIORITY, more
    // specific match — not just whichever span happens to start first in
    // the text. A naive left-to-right sweep lets a long, generic,
    // low-confidence match (e.g. "file: 123-45-6789" as a loose
    // case-number guess) permanently claim territory that overlaps a much
    // more specific, validated match (e.g. a real SSN) purely because it
    // happens to start a few characters earlier and gets visited first.
    // Processing in priority order instead means the more trustworthy
    // match always gets first claim on its territory, regardless of which
    // one the sweep would have reached first by position alone.
    spans.sort((a, b) => b.priority - a.priority || (b.end - b.start) - (a.end - a.start) || a.start - b.start);

    // Overlapping matches are MERGED, never dropped: dropping the loser can
    // leave part of it (a street, the tail of a number) readable. The label
    // comes from the highest-priority match; a name sitting inside a longer
    // match (a street named after a person) takes the longer match's label.
    const resolved = [];
    for (const s of spans) {
      let cur = Object.assign({}, s);
      for (let i = resolved.length - 1; i >= 0; i--) {
        const r = resolved[i];
        if (cur.start < r.end && r.start < cur.end) {
          let lead = r;
          if (r.type === 'name' && cur.start <= r.start && cur.end >= r.end && cur.end - cur.start > r.end - r.start) lead = cur;
          const start = Math.min(r.start, cur.start);
          const end = Math.max(r.end, cur.end);
          cur = { start, end, text: text.slice(start, end), type: lead.type, label: lead.label, priority: lead.priority };
          resolved.splice(i, 1);
        }
      }
      resolved.push(cur);
    }
    resolved.sort((a, b) => a.start - b.start);
    return resolved;
  }

  /**
   * Redact text, returning { redacted, matches, tokenMap } where tokenMap
   * lets you restore the original text later (reversible tokens).
   */
  function redact(text, options) {
    options = options || {};
    const style = options.style || 'type'; // 'type' | 'x' | 'lock'
    const enabledTypes = options.enabledTypes || {};
    const customTerms = options.customTerms || [];
    const customPatterns = options.customPatterns || [];
    const reversible = !!options.reversible;

    const spans = findAllSpans(text, enabledTypes, customTerms, { customPatterns });

    let result = '';
    let cursor = 0;
    const matches = [];
    const tokenMap = {};
    let tokenCounter = 0;

    spans.forEach((s) => {
      result += text.slice(cursor, s.start);
      let placeholder;
      if (reversible) {
        const token = `[[REDACT_${tokenCounter++}]]`;
        tokenMap[token] = s.text;
        placeholder = token;
      } else if (style === 'x') {
        placeholder = `[${'X'.repeat(Math.min(s.text.length, 8))}]`;
      } else if (style === 'lock') {
        placeholder = '🔒';
      } else {
        placeholder = `[${s.label}]`;
      }
      result += placeholder;
      matches.push({ type: s.type, label: s.label, original: s.text, start: s.start, end: s.end });
      cursor = s.end;
    });
    result += text.slice(cursor);

    return { redacted: result, matches, tokenMap };
  }

  function restore(redactedText, tokenMap) {
    let out = redactedText;
    Object.keys(tokenMap || {}).forEach((token) => {
      out = out.split(token).join(tokenMap[token]);
    });
    return out;
  }

  return {
    DETECTORS,
    findAllSpans,
    redact,
    restore,
    lintPatternSource,
    VALIDATORS: Object.keys(VALIDATORS),
    _internal: { luhnCheck, validIPv4, validCalendarDate, deleetify, buildLineUnwrappedView, matchWithGuard },
  };
});
