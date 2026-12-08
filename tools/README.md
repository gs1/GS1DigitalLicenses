

```
npm install
npm link @transmute/verifiable-credentials
node issue.mjs
```

`issue.mjs` signs any sample with the key of its issuer's fake DID (no dependencies) and writes the JWT under `samples/` at the sample's path under `jsons/`:

```
node issue.mjs ../jsons/recognized-entities/*-sample.json
```

`generate_did.mjs` creates a new key pair and DID document for a fake DID in `../dids/fake_<name>_did/` (no dependencies). It overwrites an existing DID, so sign its samples again afterwards:

```
node generate_did.mjs mc
```
