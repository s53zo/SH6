# SH6 6.12.2 reconstruction warning audit

Two independent reviewers examined source identification, loading and restoration,
comparison screens, accessibility and exports in `c705b0e`. Corrections are in
`294d001`.

| Finding | Resolution |
| --- | --- |
| An ADIF comment quoting a generator signature triggered a false warning. | Use the archive path or parsed Cabrillo generator metadata. Test an ADIF comment containing the signature. |
| A static Log export could warn about a different station in a comparison. | Limit the warning to the primary or focused source. Omit local filenames if the callsign is missing. |
| Analytics and Minimalistic comparison headers overrode white badge text with muted grey. | Exclude badges from the muted text rule and check the rendered colour. |

The offline benchmark also needed updated SQLite fixtures after compressed
archive support landed. Commit `b1d5d50` tests the compressed response and
the fallback request after failure. The archive client was unchanged.

## Verification

- All 207 Node tests and 59 desktop Chrome browser pages passed.
- The reconstruction test passed in mobile-sized Firefox and WebKit. It checks mixed logs, session restore, comparison scope, DXer mode, replacement, HTML output and the print document used for PDF export.
- A shared link to the 2013 KI6IT CQWW CW log loaded with a local archive response in Analytics, Classic and Minimalistic. The Cabrillo parser recognized a sample from each of 38 reconstructed archive categories.
- The coordinated asset check verified 121 scripts and the entry page.

The PDF test inspects the document sent to the browser’s print flow. It does
not verify each operating system’s print driver. Local copies stripped of
both the archive path and generator metadata cannot be identified reliably.
Raw Cabrillo and EDI downloads retain their original contents.
