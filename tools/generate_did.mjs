// Generates an ES256 key pair and the did:web document of a fake DID:
// dids/fake_<name>_did/{did.json, <name>_public_key_jwk.json,
// <name>_private_key_jwk.json}. Overwrites an existing DID: every sample it
// issued must then be signed again (issue.mjs).
// No dependencies: node:crypto only.
// Usage: node generate_did.mjs <go|mo|mc|delegated|...>
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const name = process.argv[2];
if(!/^[a-z]+$/.test(name ?? '')) {
  console.error('Usage: node generate_did.mjs <name>  (e.g. go, mo, mc, delegated)');
  process.exit(1);
}
const didName = `fake_${name}_did`;
const did = `did:web:gs1.github.io:GS1DigitalLicenses:dids:${didName}`;

const {publicKey, privateKey} =
  crypto.generateKeyPairSync('ec', {namedCurve: 'P-256'});
const {crv, kty, x, y} = publicKey.export({format: 'jwk'});
// RFC 7638 JWK thumbprint (SHA-256)
const kid = crypto.createHash('sha256')
  .update(JSON.stringify({crv, kty, x, y})).digest('base64url');
const jwk = key => ({kid, alg: 'ES256', ...key.export({format: 'jwk'})});
const publicJwk = jwk(publicKey);
const method = `${did}#${kid}`;
const didDocument = {
  '@context': [
    'https://www.w3.org/ns/did/v1',
    'https://w3id.org/security/suites/jws-2020/v1',
    'https://w3id.org/security/jwk/v1',
    'https://www.w3.org/ns/credentials/v2'
  ],
  id: did,
  verificationMethod: [
    {id: method, type: 'JsonWebKey', controller: did, publicKeyJwk: publicJwk}
  ],
  authentication: [method],
  assertionMethod: [method],
  capabilityDelegation: [method],
  capabilityInvocation: [method]
};

const dir = path.join(
  path.dirname(fileURLToPath(import.meta.url)), '..', 'dids', didName);
const write = (file, value) =>
  fs.writeFile(path.join(dir, file), JSON.stringify(value, null, 2));
await fs.mkdir(dir, {recursive: true});
await Promise.all([
  write(`${name}_public_key_jwk.json`, publicJwk),
  write(`${name}_private_key_jwk.json`, jwk(privateKey)),
  write('did.json', didDocument)
]);
console.log(`${did} (kid ${kid}) written to ${dir}`);
