# GS1 Template Testing

This directory contains a test suite for validating GS1 Mustache templates.

## Overview

The test suite validates that all Mustache templates in the `../templates/` directory can be successfully rendered with their corresponding JSON credential files from the `../jsons/` directory.

## Setup

Install dependencies:

```bash
npm install
```

## Running Tests

### Template Tests

Run all template tests:

```bash
npm test
```

This will:
1. Load each Mustache template from `../templates/`
2. Render it with appropriate JSON files from `../jsons/`
3. Validate that rendering completes without errors
4. Save rendered SVG files to `./output/` directory

### Schema Validation Tests

Run schema validation tests against local sample credentials:

```bash
npm run test:schema
```

This will:
1. Load credential samples from `../jsons/` directory
2. Validate each credential against appropriate JSON schemas from `../schemas/`
3. Report validation results and any schema violations

The test validates all credential types:
- **License credentials**: GCP, GS1 Prefix, GTIN-8 ID Key, GTIN-8 Prefix, ID Key
- **Key credentials**: GLN, GTIN, GTIN Batch, GTIN Serial, GRAI, SSCC
- **Data credentials**: Product Data, Organization Data, GRAI Data, SSCC Data

### Recognition Chain Tests

Run the recognized-entities samples (`../jsons/recognized-entities/`) through both chains:

```bash
npm run test:recognition
```

This will:
1. Validate each credential along its recognition chain (`issuer.recognizedIn`), running the declared credential validators (`../validators/gs1-recognition-validator.mjs`) as W3C Recognized Entities v1.0 describes (`recognition.mjs`)
2. Validate the same credential along the legacy GS1 chain (`extendsCredential`, `keyAuthorization`) with [`@eecc/vc-verifier-rules`](https://www.npmjs.com/package/@eecc/vc-verifier-rules)
3. Check that each signed sample in `../samples/recognized-entities/` matches its JSON and verifies with the issuer's DID key (re-sign with `../tools/issue.mjs`)
4. Check that each sample canonicalizes (RDFC-1.0) in JSON-LD safe mode, i.e. every term is defined (`test-jsonld.mjs`, offline: external contexts are cached in `./contexts/`, the provisional ones are in `../contexts/`)
5. Check that changed credentials (GTIN outside the licence, dropped validator, wrong digest, diverging links, issuer cycles, undelegated keys, ...) are rejected; delegation exists only in the recognition chain

After changing the validator, refresh the `digestMultibase` values in the samples:

```bash
npm run update-validator-digests
```

## Computing Template Digests

To compute cryptographic hashes (digestMultibase) for templates:

```bash
node compute-digests.mjs
```

This script:
1. Computes SHA-256 hashes for all SVG templates in `../templates/`
2. Encodes them as multibase (base64url-nopad with 'u' prefix)
3. Follows the W3C VC Render Method specification format
4. Outputs digestMultibase values for use in credential `renderMethod` properties

The digestMultibase provides cryptographic integrity verification for templates, protecting against tampering and display attacks. According to the W3C specification, the format is:
- Multibase prefix: `u` (base64url-nopad)
- Multihash: SHA-256 (0x12) with 32-byte output (0x20)
- Full format: `u` + base64url(0x12 + 0x20 + SHA256(template))

## Template Mappings

The test suite maps templates to JSON files as follows:

### gs1-sample-license-template.svg
Used for license credentials:
- gcp-sample.json
- gs1-prefix-license-sample.json
- gtin8-id-key-license-sample.json
- gtin8-prefix-sample.json
- id-key-license-sample.json

### gs1-sample-key-template.svg
Used for key credentials:
- gln-key-credential-sample.json
- gtin-key-credential-sample.json
- gtin-batch-key-credential-sample.json
- gtin-serial-key-credential-sample.json
- grai-key-credential-sample.json
- sscc-key-credential-sample.json

### gs1-sample-product-data-template.svg
Used for data credentials:
- product-data-credential-sample.json
- organization-data-credential-sample.json
- grai-data-credential-sample.json
- sscc-data-credential-sample.json

## Output

Rendered SVG files are saved to the `./output/` directory for manual inspection.

## Mustache Syntax

The templates use standard Mustache syntax:
- Variables: `{{variableName}}`
- Dotted names: `{{object.property.nested}}`
- Sections: `{{#section}}...{{/section}}`
- Inverted sections: `{{^section}}...{{/section}}`
- Comments: `{{! comment }}`

For more information, see: https://mustache.github.io/

