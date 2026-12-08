// The recognized-entities samples are well-formed JSON-LD: every term is
// defined (safe mode), so they canonicalize (RDFC-1.0) as a Data Integrity
// proof requires. Offline: contexts this repository serves are read from the
// repository, external contexts from the copies in ./contexts/.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {test} from 'node:test';
import jsonld from 'jsonld';
import {loadCredentials, localPath, REPO_ROOT} from './recognition.mjs';

const CONTEXTS = {
  'https://www.w3.org/ns/credentials/v2': 'contexts/credentials-v2.jsonld',
  'https://w3id.org/vc/render-method/v1': 'contexts/render-method-v1.jsonld',
  'https://ref.gs1.org/gs1/vc/license-context':
    'contexts/gs1-license-context.jsonld',
  'https://ref.gs1.org/gs1/vc/declaration-context':
    'contexts/gs1-declaration-context.jsonld',
  'https://ref.gs1.org/gs1/vc/product-context':
    'contexts/gs1-product-context.jsonld',
  // unpublished (404): provisional stand-in, see ../contexts/README.md
  'https://www.w3.org/ns/credentials/recognized-entities/v1rc1':
    '../contexts/recognized-entities-v1rc1.jsonld'
};

async function documentLoader(url) {
  const file = CONTEXTS[url] ?
    path.join(import.meta.dirname, CONTEXTS[url]) : localPath(url);
  if(!file) {
    throw new Error(`No offline copy of context ${url}`);
  }
  return {contextUrl: null, documentUrl: url,
    document: JSON.parse(fs.readFileSync(file))};
}

const samples = loadCredentials(path.join(REPO_ROOT, 'jsons/recognized-entities'));

for(const credential of samples.values()) {
  test(`${path.basename(credential.id, '.jwt')}: canonicalizes in safe mode`,
    async () => {
      const nquads = await jsonld.canonize(credential, {
        algorithm: 'RDFC-1.0', format: 'application/n-quads',
        safe: true, documentLoader
      });
      assert.ok(nquads.length > 0);
    });
}

test('safe mode rejects an undefined term', async () => {
  const credential = structuredClone(samples.values().next().value);
  credential.credentialSubject.undefinedTerm = 'x';
  await assert.rejects(jsonld.canonize(credential, {
    algorithm: 'RDFC-1.0', format: 'application/n-quads',
    safe: true, documentLoader
  }), error => error.details?.event?.details?.property === 'undefinedTerm');
});
