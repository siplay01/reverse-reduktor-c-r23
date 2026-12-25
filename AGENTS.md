# Repository instructions

Read README.md for the static-site architecture, content conventions and verification commands. Preserve existing content and unrelated changes.

## Reviews

- Review the changed behavior against the stated requirements; distinguish demonstrated defects from assumptions and style preferences.
- Check JSON content changes against the generated pages and CMS configuration. Flag broken links, missing assets, invalid structured data and inconsistent product identifiers when supported by evidence.
- Check URL construction with both an empty BASE and a subpath BASE. Preserve the documented SITE_URL and INDEX behavior; do not assume a preview should be indexable.
- For build or content changes, use `node build.mjs` and `node qa/static-check.mjs`. For owner-editing behavior, use `node qa/owner-flow.mjs`. Report checks that could not run rather than claiming they passed.
- For UI changes, inspect desktop and mobile behavior and keyboard accessibility; use the repository's browser tests where available.
- Do not invent specifications, prices or commercial claims. Compare changed claims against their documented sources and report missing evidence.
- Flag exposed credentials and unintended deployment or destructive regeneration steps. Do not publish, merge or run `scripts/extract.mjs` as part of a review.
- Findings should include the affected file, reproducible evidence, consequence and a focused correction. Review does not authorize a merge.
