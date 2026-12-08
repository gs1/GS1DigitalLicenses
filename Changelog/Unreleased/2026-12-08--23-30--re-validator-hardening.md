Follows `2026-12-08--22-30--re-provisional-contexts.md`.

# Security
- `gs1-recognition-validator.mjs` accepted credentials whose subject is no valid GS1 key:
  - path segments such as `constructor` or `__proto__` resolved through `Object.prototype` in the `GS1_KEYS` / `HIERARCHY` lookups and were taken as GS1 keys without check digit (e.g. `https://example.com/constructor/081015955` passed as a key within GCP `081015955`). Lookups now use own properties only:
    ```js
    function own(table, key) {
      return Object.prototype.hasOwnProperty.call(table, key) ? table[key] : undefined;
    }
    ```
  - fixed-length keys (SSCC, GTIN, GSIN, GLN, GSRN) accepted trailing characters after the check digit (`01/0081015955000099`); `GS1_KEYS` entries now carry `fixed: true` and `checkKey` requires the exact length
  - `parseDigitalLink` accepted any path after the primary key, including a second primary key (`/414/<GLN in licence>/01/<foreign GTIN>`) or a dangling qualifier AI; the key qualifiers must now be AI/value pairs that name no primary key
  - delegated data credentials: `checkKeyDelegated` now also requires a valid GS1 Digital Link, not only a string prefix match on a delegated link

# Fixed
- `tools/README.md`: closed the unterminated code block
- `test/recognition.mjs`: `localPath` no longer resolves URLs with `..` to files outside the repository; header comment no longer claims the samples are unsigned

# Changed
- `test-recognition.mjs`: 5 direct validator tests for the cases above (95 tests)
- validator digests in all recognized-entities samples refreshed, all 14 samples re-signed (`tools/issue.mjs`)
- `tools/issue.mjs`: `signCompactJws` no longer exported (unused elsewhere)
