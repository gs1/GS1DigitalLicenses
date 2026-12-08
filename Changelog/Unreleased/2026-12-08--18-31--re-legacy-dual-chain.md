# Added
- `validators/gs1-recognition-validator.mjs`: hand-written JavaScript credential validator (W3C Recognized Entities v1.0) for the GS1 licence hierarchy, without dependencies or a build step
  - prefix licence -> GCP licence: GCP extends the GS1 Prefix (or its `alternativeLicenseValue`) and is longer; `alternativeLicenseValue` equals `licenseValue` without its leading zero
  - GCP licence -> `KeyCredential` / `ProductDataCredential`: the GS1 key in `credentialSubject.id` (GS1 Digital Link) has a valid check digit and lies within the GCP, checked for every subject
    ```js
    // indicator/extension/filler digits precede the GCP for 00, 01, 8003, 8006
    key.value.slice(skip).startsWith(gcp)
    ```
    Stricter than `compareLicenseValue` in `@eecc/vc-verifier-rules`, which in effect accepts a GCP anywhere in the key (`indexOf`, then `startsWith` at that position)
  - other credential types under a GS1 licence are rejected (`CREDENTIAL_TYPE_NOT_ALLOWED`); recognizers outside the GS1 hierarchy get no statement, as the spec requires
  - validator propagation: every recognized action of the validated credential re-declares the JavaScript validators (same `id` + `digestMultibase`) its recognizer declared. This works with the spec options `chain`, `action`, `evaluationDateTime` only, unlike the `digestMultibase` option the AJV-bundle prototype (`pfd_re_update_1`) needs
  - `extendsCredential`, if present, must equal the recognizing credential (`chain[0].id`)
  - plain ECMAScript (no `URL`, no `Array/String.prototype.at`), runs in QuickJS
- `jsons/recognized-entities/`: primary chain samples (prefix -> GCP -> GTIN key -> product data) that verify along both the recognition chain (`issuer.recognizedIn`) and the legacy GS1 chain (`extendsCredential` / `keyAuthorization`)
  - the product data credential is `recognizedIn` the GCP licence but `keyAuthorization` points to the key credential: a recognition chain through the key credential would list the same issuer twice, which the spec treats as a cycle
  - each recognized action declares the legacy JSON Schema (`companyprefix.json`, `key.json`, `productdata.json`) plus the JavaScript validator, with digests
- `test/test-recognition.mjs` (`npm run test:recognition`): verifies the samples with an offline implementation of the spec's recognition validation (`test/recognition.mjs`) and with `@eecc/vc-verifier-rules` 2.10.0 (new dev dependency), plus 11 rejected changes (GTIN/GCP outside the licence, check digit, dropped or replaced validator, wrong digest, diverging links, issuer cycle, disallowed type, hidden second subject) and 2 direct validator checks
- `test/update-validator-digests.mjs` (`npm run update-validator-digests`): recomputes every `credentialValidator.digestMultibase` in the samples from the local files

# Changed
- `npm test` in `test/` runs `test:recognition` before `test:schema`; `test:schema` already exits 1 on `main` (unchanged here)
