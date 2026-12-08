Follows `2026-12-08--19-40--re-delegation-and-schema-test-fix.md`; supersedes its Member Organisation item.

# Changed
- `gs1-recognition-validator.mjs`: a `GS1PrefixLicenseCredential` recognizer may only recognize `GS1CompanyPrefixLicenseCredential` issuance; removed `KeyCredential` / `ProductDataCredential` under a prefix licence
  - reason: this repo's spec lets a prefix licence authorize GCPs and ID key licences only, and keys must extend a GCP or ID key licence (`licensing.html`, `validating_keys.html`); `@eecc/vc-verifier-rules` enforces the same. The shortcut was not backed by the W3C RE spec either
- `gtin-key-credential-mo-sample`: `issuer.recognizedIn` now points to the self-held `gcp-mo-sample` (the credential whose subject is the issuer, per W3C RE); `gcp-mo-sample` is a `RecognizedEntityCredential` with a recognized action like `gcp-sample`
  - the recognition chain therefore lists GS1 Utopia twice and is rejected (W3C RE cycle rule); documented as a known gap in `jsons/recognized-entities/README.md`, legacy chain still passes
- `test-recognition.mjs`: MO key moved from the positive RE runs to test "known gap: MO key under a self-held GCP fails the recognition chain"; new negative case "prefix licence recognizes its MO to issue keys directly" (`CREDENTIAL_TYPE_NOT_ALLOWED`); 36 tests
