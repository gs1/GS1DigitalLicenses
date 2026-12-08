

```
npm install
npm link @transmute/verifiable-credentials
node issue.mjs
```

`issue.mjs` signs any sample with the key of its issuer's fake DID (no dependencies) and writes the JWT under `samples/` at the sample's path under `jsons/`:

```
node issue.mjs ../jsons/recognized-entities/*-sample.json
