// Signs sample credentials as compact JWS (ES256), like issue_go/mo/mc.mjs,
// with the key of the DID in each credential's issuer.id
// (did:web:gs1.github.io:GS1DigitalLicenses:dids:<name> -> ../dids/<name>/).
// The JWT is written to samples/ at the path of jsons/ (x.json -> x.jwt).
// No dependencies: node:crypto only.
// Usage: node issue.mjs ../jsons/recognized-entities/*.json
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DID_PREFIX = 'did:web:gs1.github.io:GS1DigitalLicenses:dids:';

// The private JWK of a fake DID hosted in this repository.
function privateKeyFor(did) {
  if(!did?.startsWith(DID_PREFIX)) {
    throw new Error(`No local key for issuer ${did}`);
  }
  const dir = path.join(REPO_ROOT, 'dids', did.slice(DID_PREFIX.length));
  const file = fs.readdirSync(dir).find(f => f.endsWith('_private_key_jwk.json'));
  if(!file) {
    throw new Error(`No private key in ${dir}`);
  }
  return JSON.parse(fs.readFileSync(path.join(dir, file)));
}

export function signCompactJws(payload, privateJwk, kid) {
  const b64 = value => Buffer.from(value).toString('base64url');
  const input = `${b64(JSON.stringify({kid, alg: 'ES256'}))}.${b64(payload)}`;
  const signature = crypto.sign('sha256', Buffer.from(input), {
    key: crypto.createPrivateKey({key: privateJwk, format: 'jwk'}),
    dsaEncoding: 'ieee-p1363'
  });
  return `${input}.${signature.toString('base64url')}`;
}

function issue(jsonPath) {
  const payload = fs.readFileSync(jsonPath);
  const issuer = JSON.parse(payload).issuer;
  const did = typeof issuer === 'string' ? issuer : issuer?.id;
  const jwk = privateKeyFor(did);
  const jwtPath = path.resolve(jsonPath)
    .replace(`${path.sep}jsons${path.sep}`, `${path.sep}samples${path.sep}`)
    .replace(/\.json$/, '.jwt');
  if(jwtPath === path.resolve(jsonPath)) {
    throw new Error(`${jsonPath} is not under jsons/`);
  }
  fs.mkdirSync(path.dirname(jwtPath), {recursive: true});
  fs.writeFileSync(jwtPath, signCompactJws(payload, jwk, `${did}#${jwk.kid}`));
  console.log(`${path.relative(REPO_ROOT, jwtPath)} (signed by ${did})`);
}

if(process.argv[1] === fileURLToPath(import.meta.url)) {
  const files = process.argv.slice(2);
  if(files.length === 0) {
    console.error('Usage: node issue.mjs <credential.json>...');
    process.exit(1);
  }
  files.forEach(issue);
}
