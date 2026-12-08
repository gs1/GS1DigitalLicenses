// Rewrites the digestMultibase of every credentialValidator in the
// recognized-entities samples from the current validator files.
// Usage: node update-validator-digests.mjs
import fs from 'node:fs';
import path from 'node:path';
import {digestMultibase, localPath, REPO_ROOT} from './recognition.mjs';

const dir = path.join(REPO_ROOT, 'jsons/recognized-entities');

for(const file of fs.readdirSync(dir).filter(f => f.endsWith('.json'))) {
  const filePath = path.join(dir, file);
  const credential = JSON.parse(fs.readFileSync(filePath));
  const actions = [].concat(credential.credentialSubject)
    .flatMap(subject => [].concat(subject.recognizedTo ?? []));
  for(const validator of actions.flatMap(a => a.credentialValidator ?? [])) {
    const source = localPath(validator.id);
    if(!source) {
      throw new Error(`${file}: no local file for ${validator.id}`);
    }
    validator.digestMultibase = digestMultibase(fs.readFileSync(source));
  }
  fs.writeFileSync(filePath, JSON.stringify(credential, null, 2) + '\n');
  console.log(`updated ${file}`);
}
