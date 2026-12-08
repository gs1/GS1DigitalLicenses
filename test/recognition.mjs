// Recognition validation per W3C Recognized Entities v1.0 ("Recognition
// Validation" and "Credential Validation"), for testing the samples offline.
// Proofs are not checked here (test-recognition.mjs verifies the signed JWTs
// separately). Published URLs resolve to files in this repository.
import Ajv from 'ajv/dist/2020.js';
import addFormats from 'ajv-formats';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

export const REPO_ROOT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)), '..');
const SITE = 'https://gs1.github.io/GS1DigitalLicenses/';
const VC_ERRORS = 'https://www.w3.org/TR/vc-data-model#';

// Local file for a URL published on the GitHub Pages site of this repo.
export function localPath(url) {
  if(typeof url !== 'string' || !url.startsWith(SITE)) {
    return undefined;
  }
  const file = path.join(REPO_ROOT, url.slice(SITE.length));
  const inRepo = file.startsWith(REPO_ROOT + path.sep);
  return inRepo && fs.existsSync(file) ? file : undefined;
}

// Multibase (base64url, 'u') multihash (sha2-256) of a file's bytes.
export function digestMultibase(bytes) {
  const hash = crypto.createHash('sha256').update(bytes).digest();
  return 'u' + Buffer.concat([Buffer.from([0x12, 0x20]), hash])
    .toString('base64url');
}

export function loadCredentials(dir) {
  const byId = new Map();
  for(const file of fs.readdirSync(dir).filter(f => f.endsWith('.json'))) {
    const credential = JSON.parse(fs.readFileSync(path.join(dir, file)));
    byId.set(credential.id, credential);
  }
  return byId;
}

const asArray = value => value === undefined ? [] : [].concat(value);
const issuerId = credential =>
  typeof credential.issuer === 'string' ? credential.issuer :
    credential.issuer?.id;
const findEntity = (list, credential) => asArray(list.credentialSubject)
  .find(subject => subject.id === issuerId(credential));

// Credential-based discovery: follow issuer.recognizedIn up the hierarchy.
export function discoverChain(credential, byId, maxDepth = 10) {
  const chain = [credential];
  for(let next = credential.issuer?.recognizedIn?.id; next;
    next = chain.at(-1).issuer?.recognizedIn?.id) {
    if(!byId.has(next) || chain.length >= maxDepth) {
      throw new Error(`Cannot resolve recognizedIn ${next}`);
    }
    chain.push(byId.get(next));
  }
  return chain;
}

export async function validateRecognition(chain, {
  recognizedIssuers, action = 'issue',
  evaluationDateTime = new Date().toISOString()
}) {
  const result = {recognized: false, actionRecognized: false, errors: []};
  const fail = detail => (result.errors.push({detail}), result);
  if(chain.length < 2) {
    return fail('Chain has fewer than two credentials.');
  }
  const issuers = chain.map(issuerId);
  if(new Set(issuers).size !== issuers.length) {
    return fail(`Issuer appears twice in chain: ${issuers.join(' -> ')}.`);
  }
  for(let i = 0; i + 1 < chain.length; ++i) {
    const list = chain[i + 1];
    if(!asArray(list.type).includes('RecognizedEntityCredential') ||
       !findEntity(list, chain[i])) {
      return fail(`${list.id} does not recognize the issuer of ${chain[i].id}.`);
    }
  }
  if(!recognizedIssuers.includes(issuers.at(-1))) {
    return fail(`Anchor ${issuers.at(-1)} is not recognized.`);
  }
  result.recognized = true;
  const options = i => ({chain: chain.slice(i + 1), action, evaluationDateTime});
  // intermediates, from next to the anchor down to the second credential
  for(let i = chain.length - 2; i >= 1; --i) {
    const entity = findEntity(chain[i + 1], chain[i]);
    for(const recognized of asArray(entity.recognizedTo)) {
      if(recognized.credentialValidator === undefined) {
        continue;
      }
      const validation = await validateCredential(
        chain[i], recognized.credentialValidator, options(i));
      result.errors.push(...validation.errors);
      if(!validation.valid) {
        return result;
      }
    }
  }
  const entity = findEntity(chain[1], chain[0]);
  for(const recognized of asArray(entity.recognizedTo)) {
    if(recognized.action !== action) {
      continue;
    }
    const validation = recognized.credentialValidator === undefined ?
      {valid: true, errors: []} :
      await validateCredential(
        chain[0], recognized.credentialValidator, options(0));
    result.errors.push(...validation.errors);
    if(validation.valid) {
      result.actionRecognized = true;
      result.errors = [];
      break;
    }
  }
  return result;
}

const ajv = new Ajv({strict: false, allErrors: true});
addFormats(ajv);

export async function validateCredential(credential, validators, options) {
  const result = {valid: true, errors: []};
  const fail = (type, detail) => {
    result.valid = false;
    result.errors.push({type: VC_ERRORS + type, detail});
  };
  for(const validator of asArray(validators)) {
    if(validator.type !== 'CredentialValidator') {
      fail('CREDENTIAL_VALIDATION_ERROR', `Validator type ${validator.type}.`);
      continue;
    }
    const file = localPath(validator.id);
    if(!file) {
      fail('RETRIEVAL_ERROR', `Cannot retrieve ${validator.id}.`);
      continue;
    }
    const bytes = fs.readFileSync(file);
    if(validator.digestMultibase !== undefined &&
       validator.digestMultibase !== digestMultibase(bytes)) {
      fail('CRYPTOGRAPHIC_SECURITY_ERROR', `Digest mismatch: ${validator.id}.`);
      continue;
    }
    if(validator.mediaType === 'application/schema+json') {
      const schema = JSON.parse(bytes);
      const check = ajv.getSchema(schema.$id) ?? ajv.compile(schema);
      if(!check(credential)) {
        fail('CREDENTIAL_VALIDATION_ERROR', `${validator.id}: ` +
          check.errors.map(e => `${e.instancePath} ${e.message}`).join('; '));
      }
    } else if(validator.mediaType === 'text/javascript') {
      const output = await runJavaScriptValidator(bytes, credential, options);
      result.errors.push(...asArray(output.errors));
      result.valid &&= output.valid === true && !output.errors?.length;
    } else {
      fail('CREDENTIAL_VALIDATION_ERROR', `mediaType ${validator.mediaType}.`);
    }
  }
  return result;
}

// Runs the exact bytes whose digest was checked, with JSON copies of the
// inputs. A production verifier MUST also isolate the code in a sandbox
// (separate process, isolate or WebAssembly engine) with time/memory limits.
async function runJavaScriptValidator(bytes, credential, options) {
  const url = 'data:text/javascript;base64,' + bytes.toString('base64');
  const {default: validate} = await import(url);
  const copy = value => JSON.parse(JSON.stringify(value));
  try {
    return copy(await validate(copy(credential), copy(options)));
  } catch(error) {
    return {valid: false, errors: [{
      type: error.type ?? VC_ERRORS + 'CREDENTIAL_VALIDATION_ERROR',
      detail: error.message
    }]};
  }
}
