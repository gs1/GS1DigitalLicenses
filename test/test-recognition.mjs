// Recognized-entities samples are verified along both chains:
//  - recognition chain (issuer.recognizedIn) with its credential validators,
//  - legacy GS1 chain (extendsCredential / keyAuthorization) checked by the
//    production rules library @eecc/vc-verifier-rules.
// Delegation exists only in the recognition chain.
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {test} from 'node:test';
import {
  discoverChain, loadCredentials, localPath, REPO_ROOT, validateCredential,
  validateRecognition
} from './recognition.mjs';
import validate from '../validators/gs1-recognition-validator.mjs';

const GO_DID = 'did:web:gs1.github.io:GS1DigitalLicenses:dids:fake_go_did';
// vc-verifier-rules requires prefix licences to be issued by this DID
process.env.GS1_GLOBAL_DID = GO_DID;
const {checkGS1CredentialWithoutPresentation} =
  await import('@eecc/vc-verifier-rules');

const SAMPLES = loadCredentials(
  path.join(REPO_ROOT, 'jsons/recognized-entities'));
const sample = name => {
  const credential = [...SAMPLES.values()]
    .find(c => c.id.endsWith(`/${name}.jwt`));
  assert.ok(credential, `sample ${name}`);
  return credential;
};
const PREFIX = sample('gs1-prefix-license-sample');
const GCP = sample('gcp-sample');
const KEY = sample('gtin-key-credential-sample');
const DATA = sample('product-data-credential-sample');
const BATCH_KEY = sample('gtin-batch-key-credential-sample');
const MO_GCP = sample('gcp-mo-sample');
const MO_KEY = sample('gtin-key-credential-mo-sample');
const DELEGATION = sample('key-delegation-sample');
const DELEGATED_DATA = sample('product-data-credential-delegated-sample');
const ID_KEY_LICENSE = sample('id-key-license-sample');
const ID_KEY_KEY = sample('gtin-key-credential-idkey-sample');
const GTIN8_LICENSE = sample('gtin8-id-key-license-sample');
const GTIN8_KEY = sample('gtin8-key-credential-sample');
const OUTSIDE_GCP = 'https://id.gs1.org/01/09506000134352';

async function verifyRecognition(credential, byId = SAMPLES) {
  const chain = discoverChain(credential, byId);
  return validateRecognition(chain, {recognizedIssuers: [GO_DID]});
}

// vc-verifier-rules fetches https://id.gs1.org/vc/schema/v1/<name>
function legacySchema(schemaId) {
  const name = /\/vc\/schema\/v1\/(\w+)$/.exec(schemaId)?.[1];
  const file = name && path.join(REPO_ROOT, 'schemas', `${name}.json`);
  return file && fs.existsSync(file) ? fs.readFileSync(file) : Buffer.from('');
}

async function verifyLegacy(credential, byId = SAMPLES) {
  return checkGS1CredentialWithoutPresentation({
    fullJsonSchemaValidationOn: true,
    gs1DocumentResolver: {
      externalCredentialLoader: async url => {
        if(!byId.has(url)) {
          throw new Error(`Cannot resolve ${url}`);
        }
        return byId.get(url);
      },
      externalCredentialVerification: async c => ({
        credentialId: c.id, credentialName: c.name, verified: true, errors: []
      }),
      externalJsonSchemaLoader: legacySchema
    }
  }, credential);
}

const legacyErrors = result => result.resolvedCredential ?
  [...result.errors, ...legacyErrors(result.resolvedCredential)] :
  result.errors;
const label = credential => path.basename(credential.id, '.jwt');

for(const credential of [GCP, KEY, DATA, BATCH_KEY, MO_GCP,
  DELEGATION, DELEGATED_DATA, ID_KEY_LICENSE, ID_KEY_KEY, GTIN8_LICENSE,
  GTIN8_KEY]) {
  test(`${label(credential)}: recognition chain`, async () => {
    const result = await verifyRecognition(credential);
    assert.deepEqual(result.errors, []);
    assert.ok(result.recognized && result.actionRecognized);
  });
}

for(const credential of [PREFIX, GCP, KEY, DATA, BATCH_KEY, MO_GCP, MO_KEY]) {
  test(`${label(credential)}: legacy GS1 chain`, async () => {
    const result = await verifyLegacy(credential);
    assert.deepEqual(legacyErrors(result), []);
    assert.ok(result.verified);
  });
}

// Every sample stays a valid legacy credential: it conforms to the GS1 JSON
// Schema in its own credentialSchema (delegations have none).
for(const credential of [...SAMPLES.values()].filter(c => c.credentialSchema)) {
  test(`${label(credential)}: conforms to its credentialSchema`, async () => {
    const result = await validateCredential(credential, {
      type: 'CredentialValidator',
      id: credential.credentialSchema.id,
      mediaType: 'application/schema+json'
    }, {});
    assert.deepEqual(result.errors, []);
  });
}

// Signed samples (written by tools/issue.mjs) sit at the credential id, carry
// the JSON sample as payload, and verify with an assertionMethod key of the
// issuer's did:web document (resolved to the copy in dids/).
const didWebUrl = did =>
  `https://${did.slice('did:web:'.length).replaceAll(':', '/')}/did.json`;
const fromB64 = part => Buffer.from(part, 'base64url');

for(const credential of SAMPLES.values()) {
  test(`${label(credential)}: signed JWT matches and verifies`, () => {
    const jwtFile = localPath(credential.id);
    assert.ok(jwtFile, `missing ${credential.id}; run tools/issue.mjs`);
    const [header, payload, signature] =
      fs.readFileSync(jwtFile, 'utf8').trim().split('.');
    assert.deepEqual(JSON.parse(fromB64(payload)), credential,
      'JWT is stale; run tools/issue.mjs');
    const {kid, alg} = JSON.parse(fromB64(header));
    assert.equal(alg, 'ES256');
    const didDocument = JSON.parse(
      fs.readFileSync(localPath(didWebUrl(credential.issuer.id))));
    assert.ok(didDocument.assertionMethod.includes(kid));
    const {publicKeyJwk} = didDocument.verificationMethod
      .find(method => method.id === kid);
    assert.ok(crypto.verify('sha256', Buffer.from(`${header}.${payload}`), {
      key: crypto.createPublicKey({key: publicKeyJwk, format: 'jwk'}),
      dsaEncoding: 'ieee-p1363'
    }, fromB64(signature)));
  });
}

// Known gap in @eecc/vc-verifier-rules 2.10.0: no rules for the ID key licence
// route that GS1 Digital Licenses defines (licensing, validating_keys).
for(const credential of [ID_KEY_KEY, GTIN8_KEY]) {
  test(`known gap: legacy rules library rejects ${label(credential)}`,
    async () => {
      const result = await verifyLegacy(credential);
      assert.equal(result.verified, false);
      assert.match(JSON.stringify(legacyErrors(result)), /GS1-330/);
    });
}

// Known gap: a Member Organisation's key under a GCP licensed to itself. Its
// recognizer is that GCP licence (issuer and subject: the MO), so the chain
// lists the MO twice, which W3C RE rejects as a cycle. The legacy chain works.
test('known gap: MO key under a self-held GCP fails the recognition chain',
  async () => {
    const result = await verifyRecognition(MO_KEY);
    assert.equal(result.recognized, false);
    assert.match(JSON.stringify(result.errors), /Issuer appears twice/);
  });

test('legacy GS1 chain has no delegation: delegated data is rejected',
  async () => {
    assert.equal((await verifyLegacy(DELEGATED_DATA)).verified, false);
  });

const replaceValidator = (credential, validator) => {
  credential.credentialSubject.recognizedTo.credentialValidator = validator;
};

// Each case changes the samples; both verifiers then run on `target`.
// `legacy`: expected legacy result, omitted where the legacy chain does not
// apply (delegation).
const negativeCases = [{
  name: 'GTIN outside the GS1 Company Prefix',
  target: KEY,
  change: byId => {
    byId.get(KEY.id).credentialSubject.id = OUTSIDE_GCP;
  },
  error: /PREFIX_MISMATCH/,
  legacy: false
}, {
  name: 'GTIN with wrong check digit',
  target: KEY,
  change: byId => {
    byId.get(KEY.id).credentialSubject.id = 'https://id.gs1.org/01/00810159550001';
  },
  error: /INVALID_CHECK_DIGIT/,
  legacy: false
}, {
  name: 'product data for a GTIN outside the GS1 Company Prefix',
  target: DATA,
  change: byId => {
    byId.get(DATA.id).credentialSubject.id = OUTSIDE_GCP;
  },
  error: /PREFIX_MISMATCH/,
  legacy: false
}, {
  name: 'batch key for a GTIN outside the GS1 Company Prefix',
  target: BATCH_KEY,
  change: byId => {
    byId.get(BATCH_KEY.id).credentialSubject.id = OUTSIDE_GCP + '/10/L1';
  },
  error: /PREFIX_MISMATCH/,
  legacy: false
}, {
  name: 'GS1 Company Prefix outside the GS1 Prefix',
  target: KEY,
  change: byId => {
    Object.assign(byId.get(GCP.id).credentialSubject,
      {licenseValue: '095060001', alternativeLicenseValue: '95060001'});
    byId.get(KEY.id).credentialSubject.id = 'https://id.gs1.org/01/09506000100005';
  },
  error: /Licence 095060001 does not extend licence 08/,
  legacy: false
}, {
  name: 'second credential subject with a GTIN outside the licence',
  target: KEY,
  change: byId => {
    const key = byId.get(KEY.id);
    key.credentialSubject = [key.credentialSubject,
      {...key.credentialSubject, id: OUTSIDE_GCP}];
  },
  error: /PREFIX_MISMATCH/,
  legacy: false
}, {
  name: 'prefix licence recognizes its MO to issue keys directly',
  target: MO_KEY,
  change: byId => {
    byId.get(MO_KEY.id).issuer.recognizedIn.id = PREFIX.id;
  },
  error: /CREDENTIAL_TYPE_NOT_ALLOWED/,
  legacy: true
}, {
  name: 'company recognized in the prefix licence it is not a subject of',
  target: KEY,
  change: byId => {
    byId.get(KEY.id).issuer.recognizedIn.id = PREFIX.id;
  },
  error: /does not recognize the issuer/,
  legacy: true
}, {
  name: 'licensee drops the GS1 validator from its recognized action',
  target: KEY,
  change: byId => replaceValidator(byId.get(GCP.id), []),
  error: /VALIDATOR_NOT_PROPAGATED/,
  legacy: true
}, {
  name: 'licensee declares a different JavaScript validator',
  target: KEY,
  change: byId => replaceValidator(byId.get(GCP.id), {
    id: 'https://gs1.github.io/GS1DigitalLicenses/test/recognition.mjs',
    type: 'CredentialValidator',
    mediaType: 'text/javascript'
  }),
  error: /VALIDATOR_NOT_PROPAGATED/,
  legacy: true
}, {
  name: 'validator digest does not match the file',
  target: KEY,
  change: byId => {
    byId.get(PREFIX.id).credentialSubject.recognizedTo.credentialValidator
      .digestMultibase = 'uEiAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA';
  },
  error: /CRYPTOGRAPHIC_SECURITY_ERROR/,
  legacy: true
}, {
  name: 'legacy link and recognition link name different credentials',
  target: KEY,
  change: byId => {
    byId.get(KEY.id).credentialSubject.extendsCredential = PREFIX.id;
  },
  error: /LEGACY_LINK_MISMATCH/,
  legacy: false
}, {
  name: 'data credential recognized in the key credential (issuer cycle)',
  target: DATA,
  change: byId => {
    byId.get(DATA.id).issuer.recognizedIn.id = KEY.id;
  },
  error: /Issuer appears twice/,
  legacy: true
}, {
  name: 'licensee issues a credential type its licence does not allow',
  target: KEY,
  change: byId => {
    byId.get(KEY.id).type = ['VerifiableCredential', 'OrganizationDataCredential'];
  },
  error: /CREDENTIAL_TYPE_NOT_ALLOWED/,
  legacy: false
}, {
  name: 'key under an ID key licence for another GTIN',
  target: ID_KEY_KEY,
  change: byId => {
    byId.get(ID_KEY_KEY.id).credentialSubject.id =
      'https://id.gs1.org/01/00810159550024';
  },
  error: /PREFIX_MISMATCH/
}, {
  name: 'key under a GTIN licence that is not a GTIN',
  target: ID_KEY_KEY,
  change: byId => {
    byId.get(ID_KEY_KEY.id).credentialSubject.id =
      'https://id.gs1.org/414/0810159550000';
  },
  error: /KEY_TYPE_MISMATCH/
}, {
  name: 'ID key licence for a GTIN outside the GS1 Prefix',
  target: ID_KEY_KEY,
  change: byId => {
    Object.assign(byId.get(ID_KEY_LICENSE.id).credentialSubject,
      {licenseValue: '09506000134352', alternativeLicenseValue: '9506000134352'});
    byId.get(ID_KEY_KEY.id).credentialSubject.id = OUTSIDE_GCP;
  },
  error: /PREFIX_MISMATCH/
}, {
  name: 'ID key licence with a wrong alternative licence value',
  target: ID_KEY_KEY,
  change: byId => {
    byId.get(ID_KEY_LICENSE.id).credentialSubject.alternativeLicenseValue =
      '810159550117';
  },
  error: /ALTERNATIVE_LICENSE_MISMATCH/
}, {
  name: 'GTIN-8 licence outside the GTIN-8 prefix',
  target: GTIN8_KEY,
  change: byId => {
    Object.assign(byId.get(GTIN8_LICENSE.id).credentialSubject,
      {licenseValue: '00000075512347', alternativeLicenseValue: '75512347'});
    byId.get(GTIN8_KEY.id).credentialSubject.id =
      'https://id.gs1.org/01/00000075512347';
  },
  error: /PREFIX_MISMATCH/
}, {
  name: 'GTIN-8 prefix licence used for a GS1 Company Prefix',
  target: GTIN8_KEY,
  change: byId => {
    byId.get(GTIN8_LICENSE.id).type = ['VerifiableCredential',
      'GS1CompanyPrefixLicenseCredential', 'RecognizedEntityCredential'];
  },
  error: /CREDENTIAL_TYPE_NOT_ALLOWED/
}, {
  name: 'delegated data about a GTIN that was not delegated',
  target: DELEGATED_DATA,
  change: byId => {
    byId.get(DELEGATED_DATA.id).credentialSubject.id =
      'https://id.gs1.org/01/00810159550017';
  },
  error: /KEY_NOT_DELEGATED/
}, {
  name: 'delegation of a GTIN outside the GS1 Company Prefix',
  target: DELEGATED_DATA,
  change: byId => {
    byId.get(DELEGATION.id).credentialSubject.gs1DigitalLink = [OUTSIDE_GCP];
    byId.get(DELEGATED_DATA.id).credentialSubject.id = OUTSIDE_GCP;
  },
  error: /PREFIX_MISMATCH/
}, {
  name: 'delegation without the GS1 validator',
  target: DELEGATED_DATA,
  change: byId => {
    delete byId.get(DELEGATION.id).credentialSubject.recognizedTo
      .credentialValidator;
    byId.get(DELEGATED_DATA.id).credentialSubject.id = OUTSIDE_GCP;
  },
  error: /VALIDATOR_NOT_PROPAGATED/
}, {
  name: 'delegate passes its recognition on to a further party',
  target: DELEGATED_DATA,
  change: byId => {
    byId.get(DELEGATED_DATA.id).type =
      ['VerifiableCredential', 'DelegationCredential'];
  },
  error: /CREDENTIAL_TYPE_NOT_ALLOWED/
}];

for(const {name, target, change, error, legacy} of negativeCases) {
  test(`rejects: ${name}`, async () => {
    const byId = structuredClone(SAMPLES);
    change(byId);
    const credential = byId.get(target.id);
    const result = await verifyRecognition(credential, byId);
    assert.equal(result.actionRecognized, false);
    assert.match(JSON.stringify(result.errors), error);
    if(legacy !== undefined) {
      assert.equal((await verifyLegacy(credential, byId)).verified, legacy);
    }
  });
}

test('validator throws UNRECOGNIZED_OPTION_ERROR on unknown options', () => {
  assert.throws(
    () => validate(KEY, {chain: [GCP, PREFIX], digestMultibase: 'u'}),
    {type: 'https://www.w3.org/TR/vc-data-model#UNRECOGNIZED_OPTION_ERROR'});
});

// Subject ids that are no valid GS1 key within the GCP licence.
for(const id of [
  'https://example.com/constructor/081015955',
  'https://example.com/__proto__/081015955',
  'https://id.gs1.org/01/0081015955000099',
  'https://id.gs1.org/01/00810159550000/10',
  'https://id.gs1.org/414/0810159550000/01/09506000134352'
]) {
  test(`validator rejects key ${id}`, () => {
    const key = structuredClone(KEY);
    key.credentialSubject.id = id;
    assert.equal(validate(key, {chain: [GCP, PREFIX]}).valid, false);
  });
}

// Only licences and delegations recognize issuers, and every credential has
// one GS1 type, so it cannot pass as one type and recognize as another.
const withTypes = (credential, ...types) => ({...structuredClone(credential),
  type: ['VerifiableCredential', ...types]});
const KEY_LIST = withTypes(KEY, 'KeyCredential', 'RecognizedEntityCredential');
for(const [name, credential, chain, error] of [
  ['delegation that is also a GCP licence',
    withTypes(DELEGATION, 'RecognizedEntityCredential', 'DelegationCredential',
      'GS1CompanyPrefixLicenseCredential'),
    [GCP, PREFIX], /CREDENTIAL_TYPE_NOT_ALLOWED/],
  ['key credential that recognizes entities', KEY_LIST, [GCP, PREFIX],
    /CREDENTIAL_TYPE_NOT_ALLOWED/],
  ['issuer recognized by a key credential',
    {...DATA, issuer: {id: KEY.credentialSubject.id}},
    [KEY_LIST, GCP, PREFIX], /RECOGNIZER_NOT_ALLOWED/]
]) {
  test(`validator rejects ${name}`, () => {
    const result = validate(credential, {chain});
    assert.equal(result.valid, false);
    assert.match(JSON.stringify(result.errors), error);
  });
}

test('validator makes no statement outside the GS1 hierarchy', () => {
  const recognizer = {
    id: 'urn:example:list',
    type: ['VerifiableCredential', 'RecognizedEntityCredential'],
    credentialSubject: {id: KEY.issuer.id, type: 'RecognizedEntity'}
  };
  assert.deepEqual(validate(KEY, {chain: [recognizer]}),
    {valid: true, errors: [], warnings: []});
});
