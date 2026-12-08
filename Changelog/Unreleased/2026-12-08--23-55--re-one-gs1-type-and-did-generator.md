Follows `2026-12-08--23-30--re-validator-hardening.md`; supersedes its `own()` helper (replaced as described below).

# Security
- `gs1-recognition-validator.mjs`: a credential could pass its own level as one GS1 type and recognize others as another. The child type (first type the recognizer allows) and, one level down, the recognizer type (first `HIERARCHY` type) were picked independently. A GCP licensee could therefore issue a delegation typed `DelegationCredential` + `GS1CompanyPrefixLicenseCredential` with any `licenseValue`. The delegate could then issue key credentials for GTINs outside the GCP
  - every credential now carries exactly one type of the hierarchy (`GS1_TYPES`, `gs1Types()`):
    ```js
    const allowed = parentTypes.length === 1 && HIERARCHY[parentTypes[0]];
    const childType = childTypes.length === 1 && allowed[childTypes[0]] ? childTypes[0] : undefined;
    ```
  - only licences and delegations (`HIERARCHY` keys) may recognize issuers: a key or data credential that is a `RecognizedEntityCredential` fails with `CREDENTIAL_TYPE_NOT_ALLOWED`, and a key or data credential as recognizer fails with the new code `RECOGNIZER_NOT_ALLOWED`
  - recognizers with no GS1 type still get no statement
- `GS1_KEYS` now has a null prototype, and `HIERARCHY` is only indexed with members of `GS1_TYPES`. This replaces the `own()` helper from the previous entry

# Changed
- `tools/generate_did.mjs <name>` replaces `generate_go_keys.mjs`, `generate_mc_did.mjs`, `generate_mo_did.mjs` and `generate_delegate_did.mjs` (four copies of one script). It is dependency-free (`node:crypto`, RFC 7638 thumbprint as `kid`, same as the `jose` output for the existing DIDs), resolves `dids/` relative to the script instead of the working directory, and also writes `did.json` for the GO DID (the old GO script wrote keys only)
- `test-recognition.mjs`: 3 direct validator tests (delegation that is also a GCP licence, key credential that recognizes entities, issuer recognized by a key credential); 98 tests
- validator digests refreshed in all samples, all 14 samples re-signed
