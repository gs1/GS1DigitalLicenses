Follows `2026-12-08--21-30--re-signed-samples.md`. Supersedes the type name `GS1KeyDelegationCredential` from `2026-12-08--19-40--re-delegation-and-schema-test-fix.md` and `2026-12-08--20-55--re-id-key-licence-route.md`.

# Added
- `contexts/recognized-entities-v1rc1.jsonld`: provisional stand-in for the unpublished W3C RE context (404), hand-written from `vc-recognized-entities/vocab/v1/vocabulary.yml` (e73e6b7); samples keep the W3C URL, document loaders map it
- `contexts/gs1-provisional-v1.jsonld` (served at `https://gs1.github.io/GS1DigitalLicenses/contexts/gs1-provisional-v1.jsonld`), appended to every recognized-entities sample:
  - `extendsCredential` → `gs1:extendsCredential` (used by key credentials, missing from the GS1 declaration context)
  - `TemplateRenderMethod`, `renderSuite`, `template` → `https://w3id.org/vc/render-method#…` (provisional IRIs; also undefined for the samples on `main`)
  - `gs1DigitalLink` → provisional namespace `https://gs1.github.io/GS1DigitalLicenses/contexts/provisional#`
- `contexts/README.md`: source, status and intended home of each provisional term
- `test/test-jsonld.mjs`: every sample canonicalizes with `jsonld.canonize(..., {algorithm: 'RDFC-1.0', safe: true})`, offline (external contexts cached in `test/contexts/`); negative test for an undefined term
- `test/package.json`: devDependency `jsonld ^9.0.0` (8.x does not know the name `RDFC-1.0`); `test:recognition` also runs `test-jsonld.mjs`

# Changed
- Delegation type `GS1KeyDelegationCredential` (our own proposal) replaced by `DelegationCredential`, defined in the published GS1 declaration context (`gs1:DelegationCredential`); validator `HIERARCHY`, samples, tests
- all 14 recognized-entities samples re-signed (`tools/issue.mjs`), validator digests refreshed
