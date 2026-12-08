Follows `2026-12-08--20-55--re-id-key-licence-route.md`; resolves its open point "samples are unsigned".

# Added
- `tools/issue.mjs`: dependency-free signer (`node:crypto`), compact JWS ES256 with header `{kid: "<issuer DID>#<jwk.kid>", alg: "ES256"}`, like `issue_go/mo/mc.mjs`
  - picks the private key from `dids/<name>/*_private_key_jwk.json` by the credential's `issuer.id`
  - writes `jsons/<path>.json` → `samples/<path>.jwt`
- `samples/recognized-entities/*.jwt`: all 14 recognized-entities samples signed (GO, MO, MC, delegated provider); also cross-checked with `jose.compactVerify`
- `test-recognition.mjs` (75 tests): per sample, the JWT exists at the credential `id`, its payload equals the JSON sample, and the signature verifies with an `assertionMethod` key of the issuer's `did.json`
