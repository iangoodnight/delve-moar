# Vendored SRD snapshot

The SRD catalog the API serves, vendored as JSON so loading it needs
no network. One directory per ruleset edition, one file per source
resource:

```text
2014/            SRD 5.1 (2014 rules)
  equipment.json
  magic-items.json
  monsters.json
  spells.json
2024/            SRD 5.2 (2024 rules), same four files
```

Each file holds the raw detail payloads from
[dnd5eapi.co](https://www.dnd5eapi.co), sorted by `index` with sorted
keys; volatile bookkeeping fields (`updated_at`) are stripped. Content
derivation (for example the magic-item attunement parse, or converting
2024 payloads to the content shape both editions share) happens in the
loader, not here.

- **Load:** `task seed:srd` locally loads both editions. Every deploy
  loads them too, right after migrations. See
  `apps/api/scripts/seed_srd.py`.
- **Refresh:** `task srd:refresh` re-fetches both editions from
  dnd5eapi.co (`task srd:refresh -- --edition 2024` for one). Review
  the diff like any other change before committing it. Do not
  hand-edit these files; the tests reject anything not in the
  canonical format.

## Attribution and licenses

The 2014 content is from the System Reference Document 5.1 ("SRD 5.1")
by Wizards of the Coast LLC, available at
<https://dnd.wizards.com/resources/systems-reference-document>. The
SRD 5.1 is licensed under the Creative Commons Attribution 4.0
International License, available at
<https://creativecommons.org/licenses/by/4.0/legalcode>.

The 2024 content is from the System Reference Document 5.2 ("SRD 5.2")
by Wizards of the Coast LLC, available at
<https://www.dndbeyond.com/srd>. The SRD 5.2 is licensed under the
Creative Commons Attribution 4.0 International License, available at
<https://creativecommons.org/licenses/by/4.0/legalcode>.

The structured JSON compilation is from
[5e-bits/5e-database](https://github.com/5e-bits/5e-database), served
by dnd5eapi.co, and redistributed here under its MIT License:

```text
MIT License

Copyright (c) [2018-2020] [Adrian Padua, Christopher Ward]

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

See also `apps/api/scripts/SEED_ATTRIBUTION.md` and the repository
`NOTICE`.
