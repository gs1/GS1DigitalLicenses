Follows `2026-12-08--20-15--re-no-prefix-to-key.md`.

# Added
- `gs1-recognition-validator.mjs`: ID key licence route as specified in GS1 Digital Licenses (`licensing.html`, `validating_keys.html`)
  - `GS1PrefixLicenseCredential` → `GS1IdentificationKeyLicenseCredential`: the licensed key (`licenseValue`, canonical form, AI from `identificationKeyType`) has a valid check digit and lies within the prefix
  - `GS18PrefixLicenseCredential` → `GS1IdentificationKeyLicenseCredential`: a GTIN in GTIN-14 form with six filler zeros whose GTIN-8 starts with the GTIN-8 prefix (`NOT_A_GTIN8`)
  - `GS1IdentificationKeyLicenseCredential` → `KeyCredential` / `ProductDataCredential` / `GS1KeyDelegationCredential`: key of the licensed type (`KEY_TYPE_MISMATCH`) that begins with `licenseValue`
  - ID key licence `alternativeLicenseValue` = key without leading zeros
  - refactor: `ISSUES_KEYS(check)` builds the key/data/delegation rules shared by GCP and ID key licences; `delegationOf(check)` reuses a licence's key rule for delegated keys
- samples `id-key-license-sample`, `gtin-key-credential-idkey-sample`, `gtin8-prefix-license-sample`, `gtin8-id-key-license-sample`, `gtin8-key-credential-sample` (valid check digits, unlike the legacy samples)
- `test-recognition.mjs`: 61 tests; RE runs for the new samples, every sample against its own `credentialSchema` (reusing `validateCredential` from `recognition.mjs`), 6 new rejected changes, and a known-gap test: `@eecc/vc-verifier-rules` 2.10.0 has no rule for the ID key licence route (GS1-330)

# Changed
- EECC discussion paper (`enterprise-wallet/company-wallet/communication/2026-11-gs1-credential-chaining-vs-recognized-entities.html`, outside this repo), question 3: removed the option "MO key points to its prefix licence", which contradicts GS1 Digital Licenses; options now: GS1 Global Office issues the MO's own licence, or an RE issue for cycle detection by credential id
