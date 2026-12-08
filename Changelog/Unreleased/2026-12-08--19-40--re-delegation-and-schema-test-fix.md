Follows `2026-12-08--18-31--re-legacy-dual-chain.md`; the "Changed" items below supersede what it says about recognized actions and `npm test`.

# Added
- Recognized-entities samples for the remaining chain topologies (`jsons/recognized-entities/`)
  - `gtin-batch-key-credential-sample`: qualified key; legacy `extendsCredential` → GTIN key, RE `recognizedIn` → GCP licence
  - `gcp-mo-sample` + `gtin-key-credential-mo-sample`: Member Organisation with a self-held GCP. The key's `recognizedIn` → prefix licence, because key → self-held GCP → prefix would list the MO twice (RE cycle rule); legacy `extendsCredential` still → self-held GCP
  - `key-delegation-sample` (`GS1KeyDelegationCredential`, proposed type) + `product-data-credential-delegated-sample`: the company recognizes a data provider for the keys in `credentialSubject.gs1DigitalLink`; RE only, the legacy verifier rejects delegated data
- `gs1-recognition-validator.mjs`: rule table per recognizer type
  ```js
  GS1PrefixLicenseCredential: {GS1CompanyPrefixLicenseCredential, KeyCredential, ProductDataCredential}
  GS1CompanyPrefixLicenseCredential: {KeyCredential, ProductDataCredential, GS1KeyDelegationCredential}
  GS1KeyDelegationCredential: {ProductDataCredential}
  ```
  - delegation: every delegated key lies within the GCP (`MISSING_KEY_SCOPE`, `PREFIX_MISMATCH`); delegated data is about a delegated key or a qualified key below one (`KEY_NOT_DELEGATED`)
- `dids/fake_delegated_did/` and `tools/generate_delegate_did.mjs`, taken from branch `pfd_re_update_1` (Paul Dietrich)
- `test-recognition.mjs`: 37 tests (positive RE and legacy runs for all samples, 19 rejected changes including delegation cases and both issuer-cycle cases)

# Changed
- Every recognizer declares one recognized action `issue` with only the JavaScript validator (no JSON Schema validators). The spec runs all recognized actions of a recognizer on an intermediate credential, so a key-only schema in the GCP licence would reject the key delegation credential
- Legacy-link check (`LEGACY_LINK_MISMATCH`) only applies where both parents coincide: prefix → GCP and GCP → unqualified key

# Fixed
- `test/test-schema.mjs` (`npm test` exited 1 on `main`)
  - `schemas/custom_asset.json` and `schemas/custom_shipment.json` declared the same `$id` as `schemas/data.json` (`GS1-Data-Schema`); AJV caches by `$id`, so whichever compiled first was used for all three. New `$id`s: `GS1-Asset-Data-Schema`, `GS1-Shipment-Data-Schema`
  - test list paired samples with schemas of other credential types (GCP and GTIN-8 prefix with `prefix.json`, GRAI/SSCC key credentials with the asset/shipment data schemas, product/organization data with the generic `DataCredential` schema `data.json`); removed those pairings
