# Recognized Entities Samples (legacy-compatible)

These samples extend the legacy samples in `../` for [W3C Recognized Entities v1.0](https://w3c.github.io/vc-recognized-entities/) (RE). Each credential carries two links:

- **RE link:** `issuer.recognizedIn` points to the credential whose `credentialSubject.id` is this credential's issuer. A verifier follows it and runs the credential validators that each recognizer declares in `recognizedTo`.
- **Legacy GS1 link:** `credentialSubject.extendsCredential` or `credentialSubject.keyAuthorization` points to the GS1 parent, as the GS1 rules library expects.

The two links answer different questions. The legacy link says where a key comes from. The RE link says who recognizes the issuer. For licences and unqualified keys they name the same credential. For data credentials and qualified keys they differ.

## Topology

```
GS1 Global Office (anchor)
 └─ gs1-prefix-license-sample          prefix 08, GO → GS1 Utopia (MO)
     ├─ gcp-sample                      GCP 081015955, MO → Healthy Tots (MC)
     │   ├─ gtin-key-credential-sample          MC: GTIN 00810159550000
     │   ├─ gtin-batch-key-credential-sample    MC: GTIN 00810159550000, batch L20240301A
     │   ├─ product-data-credential-sample      MC: data about GTIN 00810159550000
     │   └─ key-delegation-sample               MC → Delegated Data Provider: GTIN 00810159550000
     │       └─ product-data-credential-delegated-sample   provider: data about GTIN 00810159550000
     ├─ gcp-mo-sample                   GCP 081015956, MO → MO (self-held)
     │   └─ gtin-key-credential-mo-sample   MO: GTIN 00810159560115 (rejected by RE, see below)
     └─ id-key-license-sample           ID key licence GTIN 00810159550116, MO → MC
         └─ gtin-key-credential-idkey-sample   MC: GTIN 00810159550116

GS1 Global Office (anchor)
 └─ gtin8-prefix-license-sample        GTIN-8 prefix 754, GO → MO
     └─ gtin8-id-key-license-sample     ID key licence GTIN-8 75412340, MO → MC
         └─ gtin8-key-credential-sample        MC: GTIN 00000075412340
```

The tree shows the RE links (`issuer.recognizedIn`).

| Credential | RE link | Legacy link | Legacy verifier |
|---|---|---|---|
| prefix licence | none (anchor) | none (root) | passes |
| GCP licence | prefix licence | `extendsCredential`: prefix licence | passes |
| GTIN key | GCP licence | `extendsCredential`: GCP licence | passes |
| batch key | GCP licence | `extendsCredential`: GTIN key | passes |
| product data | GCP licence | `keyAuthorization`: GTIN key | passes |
| self-held GCP (MO) | prefix licence | `extendsCredential`: prefix licence | passes |
| MO's GTIN key | self-held GCP | `extendsCredential`: self-held GCP | passes (RE rejects it, see below) |
| ID key licence (GTIN, GTIN-8) | prefix licence / GTIN-8 prefix licence | `extendsCredential`: same | not checked (`unknown`) |
| key under an ID key licence | ID key licence | `extendsCredential`: ID key licence | fails, see below |
| key delegation | GCP licence | none | not a legacy type |
| delegated product data | key delegation | none | fails: no delegation in the legacy model |

Why the RE link skips some legacy parents:

- **Data credentials and qualified keys:** the key credential's subject is the product, not the company. Also, RE verifiers reject a chain in which the same issuer appears twice, which happens for data → key → GCP.
- **Delegation:** the company issues a `DelegationCredential`, a recognized entity credential (type from the GS1 declaration context) that names the provider and the delegated keys (`gs1DigitalLink`). The key credential stays as it is. This follows question 4 of the EECC discussion paper of November 2026.

## Known gap: a Member Organisation's own keys

A prefix licence authorizes GCPs and ID key licences, not keys (`licensing.html`, "GS1 License Credentials in a Nutshell"). A key always extends a GCP or ID key licence (`validating_keys.html`), and `vc-verifier-rules` enforces this too. An MO that wants keys of its own therefore licenses a GCP to itself (`gcp-mo-sample`).

Following the RE rule, the key's `recognizedIn` points to the credential whose subject is its issuer: the self-held GCP licence. That licence is issued by the MO as well, so the recognition chain lists GS1 Utopia twice. W3C RE rejects such a chain as a cycle, so `gtin-key-credential-mo-sample` passes the legacy chain only. The validator deliberately has no shortcut (prefix licence → key). Resolving this needs GS1 or the RE specification, for example cycle detection by credential id instead of issuer id, or a self-held licence issued by GS1 Global Office.

## Known gap: ID key licences in `@eecc/vc-verifier-rules`

GS1 Digital Licenses defines individual GS1 ID Key Licences (`licensing.html`) and keys that extend them (`validating_keys.html`). `@eecc/vc-verifier-rules` 2.10.0 has no chain rule for `GS1IdentificationKeyLicenseCredential`. It passes the licence without checks and rejects keys under it (`GS1-100`, `GS1-330`). The samples follow the specification. The tests record the library gap, so they will flag it once the library supports the route.

The legacy samples `../id-key-license-sample.json` and `../gtin8-id-key-license-sample.json` have invalid check digits, and the GTIN-8 `07512345` does not start with its GTIN-8 prefix `754`. The samples here use corrected numbers (`00810159550116`, `75412340`).

## Credential validator

Every recognizer (prefix licence, GCP licence, key delegation) declares one recognized action `issue` with one credential validator: [`validators/gs1-recognition-validator.mjs`](../../validators/gs1-recognition-validator.mjs), pinned by `digestMultibase`. It checks each credential against the credential that recognizes its issuer:

| Recognizer | May issue | Rule |
|---|---|---|
| prefix licence | GCP licence | the GCP extends the prefix |
| prefix licence | ID key licence | the licensed key lies within the prefix |
| GTIN-8 prefix licence | ID key licence | the licensed GTIN-8 (GTIN-14 with six filler zeros) starts with the GTIN-8 prefix |
| GCP licence | key, product data | the GS1 key lies within the GCP |
| GCP licence | key delegation | every delegated key lies within the GCP |
| ID key licence | key, product data, key delegation | the GS1 key is of the licensed type and begins with the licensed key |
| key delegation | product data | the GS1 key is a delegated key, or a qualified key below one |

All GS1 keys need a valid check digit. An `alternativeLicenseValue` is the licence value without its leading zero (prefix and GCP licences), or the licensed key without leading zeros (ID key licences).

On top of that:

- Every recognized action of the validated credential must declare the same JavaScript validator again. A licensee or delegate therefore cannot recognize others without the GS1 checks.
- If an unqualified key or a licence has `extendsCredential`, it must name the recognizing credential.
- Every credential carries exactly one GS1 hierarchy type, and only licences and key delegations may recognize issuers. A key or data credential that is also a `RecognizedEntityCredential` is rejected, and so is a credential that passes as one type (e.g. a delegation) but would recognize as another (e.g. a GCP licence).

**Why one action:** a verifier runs all recognized actions of a recognizer on an intermediate credential. If the GCP licence declared separate actions with the key and product data JSON Schemas, the key schema would reject the key delegation credential in a delegation chain. So the validator covers every credential type a recognizer may meet. Structure is still checked through each credential's own `credentialSchema`.

The validator uses only the options `chain`, `action` and `evaluationDateTime` defined by the specification, and plain ECMAScript, so it also runs in minimal sandboxes such as QuickJS.

## Testing

```bash
cd ../../test
npm install
npm run test:recognition
```

After changing the validator, run `npm run update-validator-digests` to refresh the `digestMultibase` values.

## Signing

The signed samples live at their credential `id`s in `../../samples/recognized-entities/`. Each is a compact JWS (ES256) whose payload is the JSON sample, signed with the key of the issuer's fake DID in `../../dids/`. After changing a sample, sign it again:

```bash
cd ../../tools
node issue.mjs ../jsons/recognized-entities/*-sample.json
```

The tests fail if a JWT no longer matches its JSON sample or does not verify against the issuer's DID document.

## Open points

- JSON-LD: the RE context `https://www.w3.org/ns/credentials/recognized-entities/v1rc1` is not published yet, and some terms are defined nowhere. The samples therefore add the provisional context `https://gs1.github.io/GS1DigitalLicenses/contexts/gs1-provisional-v1.jsonld`, and processors must map the RE URL to the stand-in in `../../contexts/`. See [`../../contexts/README.md`](../../contexts/README.md) for each provisional term. With both, every sample canonicalizes in safe mode (`test/test-jsonld.mjs`). The provisional context resolves only once this branch is published to GitHub Pages.
- `DelegationCredential` is defined in the GS1 declaration context, but this repository does not specify its meaning yet. The delegated keys are listed in `gs1DigitalLink`, a provisional property.
