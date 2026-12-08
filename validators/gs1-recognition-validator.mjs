/**
 * GS1 recognition validator: a JavaScript credential validator as defined in
 * W3C Recognized Entities v1.0 ("JavaScript Credential Validation Function").
 *
 * A verifier calls the default export with the credential being validated and
 * the options {chain, action, evaluationDateTime}. `chain[0]` is the
 * recognized entity credential that recognizes the issuer of `credential`.
 * The verifier runs this validator once per level of the recognition chain,
 * so each call only checks `credential` against `chain[0]`.
 *
 * Checks:
 *  1. GS1 hierarchy: the credential type may be issued under the credential
 *     in `chain[0]` (see HIERARCHY), and its licence value or GS1 key lies
 *     within what `chain[0]` grants to the issuer.
 *  2. Validator propagation: every recognized action that `credential`
 *     declares carries the JavaScript validators its own recognizer declared,
 *     so a licensee cannot recognize others without these GS1 checks.
 *  3. Legacy link: where the legacy GS1 parent and the recognizer are the same
 *     credential, `credentialSubject.extendsCredential` must name it.
 *
 * The validator checks every credential type a recognizer may meet, because a
 * verifier runs all recognized actions of a recognizer on an intermediate
 * credential. Recognizers therefore declare one action with this validator.
 */

const ERROR_BASE = 'https://id.gs1.org/validators#';
const KNOWN_OPTIONS = new Set(['chain', 'action', 'evaluationDateTime']);

// GS1 primary keys in a GS1 Digital Link URI: `skip` leading digits precede
// the GS1 Company Prefix (indicator, extension or filler digit); the first
// `check` digits are numeric and end with a GS1 check digit (0 = no check).
const GS1_KEYS = {
  '00': {skip: 1, check: 18}, // SSCC
  '01': {skip: 1, check: 14}, // GTIN
  '253': {skip: 0, check: 13}, // GDTI
  '255': {skip: 0, check: 13}, // GCN
  '401': {skip: 0, check: 0}, // GINC
  '402': {skip: 0, check: 17}, // GSIN
  '414': {skip: 0, check: 13}, // GLN
  '417': {skip: 0, check: 13}, // party GLN
  '8003': {skip: 1, check: 14}, // GRAI
  '8004': {skip: 0, check: 0}, // GIAI
  '8006': {skip: 1, check: 14}, // ITIP
  '8010': {skip: 0, check: 0}, // CPID
  '8013': {skip: 0, check: 0}, // GMN
  '8017': {skip: 0, check: 18}, // GSRN provider
  '8018': {skip: 0, check: 18} // GSRN recipient
};

// Recognizer type -> credential types its recognized entity may issue, each
// with the rule relating the issued credential to the recognized entity.
// `sameLegacyParent`: an unqualified key or licence names the recognizer in
// `extendsCredential` (qualified keys name their parent key credential).
const HIERARCHY = {
  // A prefix licence authorizes licences, not keys (GS1 Digital Licenses,
  // "GS1 License Credentials in a Nutshell").
  GS1PrefixLicenseCredential: {
    GS1CompanyPrefixLicenseCredential:
      {check: checkLicenseWithinLicense, sameLegacyParent: true}
  },
  GS1CompanyPrefixLicenseCredential: {
    KeyCredential: {check: checkKeyWithinLicense, sameLegacyParent: true},
    ProductDataCredential: {check: checkKeyWithinLicense},
    GS1KeyDelegationCredential: {check: checkDelegationWithinLicense}
  },
  GS1KeyDelegationCredential: {
    ProductDataCredential: {check: checkKeyDelegated}
  }
};

export default function validate(credential, options) {
  for(const name of Object.keys(options)) {
    if(!KNOWN_OPTIONS.has(name)) {
      const error = new Error(`Unrecognized option "${name}".`);
      error.type =
        'https://www.w3.org/TR/vc-data-model#UNRECOGNIZED_OPTION_ERROR';
      throw error;
    }
  }
  const errors = [];
  const fail = (code, title, detail) =>
    errors.push({type: ERROR_BASE + code, title, detail});

  const {chain} = options;
  const recognizer = Array.isArray(chain) ? chain[0] : undefined;
  const issuerId = getId(credential.issuer);
  const entity = asArray(recognizer?.credentialSubject)
    .find(subject => subject?.id === issuerId);
  if(!entity) {
    fail('MISSING_RECOGNIZER', 'Recognizer not found',
      `No recognized entity ${issuerId} in chain[0].`);
    return {valid: false, errors, warnings: []};
  }
  checkHierarchy(recognizer, entity, credential, fail);
  checkValidatorPropagation(entity, credential, fail);
  return {valid: errors.length === 0, errors, warnings: []};
}

function checkHierarchy(recognizer, entity, credential, fail) {
  const parentType = asArray(recognizer.type).find(type => HIERARCHY[type]);
  // a recognizer outside the GS1 hierarchy: no statement
  if(!parentType) {
    return;
  }
  const allowed = HIERARCHY[parentType];
  const childType = asArray(credential.type).find(type => allowed[type]);
  if(!childType) {
    fail('CREDENTIAL_TYPE_NOT_ALLOWED', 'Credential type not allowed',
      `Under a ${parentType} only ${Object.keys(allowed).join(', ')} ` +
      'may be issued.');
    return;
  }
  const {check, sameLegacyParent} = allowed[childType];
  for(const subject of asArray(credential.credentialSubject)) {
    check(entity, subject ?? {}, fail);
    if(sameLegacyParent && subject?.extendsCredential !== undefined &&
       !parseDigitalLink(subject.id)?.qualified &&
       subject.extendsCredential !== recognizer.id) {
      fail('LEGACY_LINK_MISMATCH', 'Legacy chain link differs',
        `extendsCredential ${subject.extendsCredential} is not the ` +
        `recognizing credential ${recognizer.id}.`);
    }
  }
}

// prefix licence -> GS1 Company Prefix licence
function checkLicenseWithinLicense(entity, subject, fail) {
  const {licenseValue: parent, alternativeLicenseValue: parentAlt} = entity;
  const {licenseValue: child, alternativeLicenseValue: childAlt} = subject;
  if(!isDigits(parent) || !isDigits(child)) {
    fail('MISSING_LICENSE', 'Missing licence value',
      'Both licences need a numeric licenseValue.');
    return;
  }
  const extendsParent = prefix =>
    isDigits(prefix) && child.length > prefix.length &&
    child.startsWith(prefix);
  if(!extendsParent(parent) && !extendsParent(parentAlt)) {
    fail('PREFIX_MISMATCH', 'Licence outside parent licence',
      `Licence ${child} does not extend licence ${parent}.`);
  }
  if(childAlt !== undefined && child !== '0' + childAlt) {
    fail('ALTERNATIVE_LICENSE_MISMATCH', 'Alternative licence value invalid',
      `alternativeLicenseValue ${childAlt} is not ${child} without its ` +
      'leading zero.');
  }
}

// licence -> key or data credential about a GS1 key (credentialSubject.id)
function checkKeyWithinLicense(entity, subject, fail) {
  checkLinkWithinLicense(entity.licenseValue, subject.id, fail);
}

// GCP licence -> delegation: every delegated key lies within the GCP
function checkDelegationWithinLicense(entity, subject, fail) {
  const links = asArray(subject.gs1DigitalLink);
  if(links.length === 0) {
    fail('MISSING_KEY_SCOPE', 'No delegated GS1 keys',
      `Recognized entity ${subject.id} has no gs1DigitalLink.`);
  }
  for(const link of links) {
    checkLinkWithinLicense(entity.licenseValue, link, fail);
  }
}

// delegation -> data credential: about a delegated key, or a qualified key
// below one (e.g. a batch of a delegated GTIN)
function checkKeyDelegated(entity, subject, fail) {
  const delegated = asArray(entity.gs1DigitalLink);
  if(!delegated.some(link => typeof link === 'string' &&
      (subject.id === link || subject.id?.startsWith?.(link + '/')))) {
    fail('KEY_NOT_DELEGATED', 'GS1 key not delegated',
      `${subject.id} is not among the delegated GS1 keys ` +
      `${delegated.join(', ')}.`);
  }
}

function checkLinkWithinLicense(licenseValue, link, fail) {
  const key = parseDigitalLink(link);
  if(!key) {
    fail('INVALID_DIGITAL_LINK', 'No GS1 key',
      `${link} is not a GS1 Digital Link URI.`);
    return;
  }
  const {skip, check} = GS1_KEYS[key.ai];
  if(check && (key.value.length < check ||
     !hasValidCheckDigit(key.value.slice(0, check)))) {
    fail('INVALID_CHECK_DIGIT', 'Invalid GS1 key',
      `GS1 key ${key.value} (AI ${key.ai}) has an invalid check digit.`);
  }
  if(!isDigits(licenseValue) || !key.value.slice(skip).startsWith(licenseValue)) {
    fail('PREFIX_MISMATCH', 'GS1 key outside licence',
      `GS1 key ${key.value} (AI ${key.ai}) is not within licence ` +
      `${licenseValue}.`);
  }
}

function checkValidatorPropagation(entity, credential, fail) {
  const required = asArray(entity.recognizedTo)
    .flatMap(action => asArray(action?.credentialValidator))
    .filter(validator => validator?.mediaType === 'text/javascript');
  const actions = asArray(credential.credentialSubject)
    .flatMap(subject => asArray(subject?.recognizedTo));
  for(const action of actions) {
    const declared = asArray(action?.credentialValidator);
    for(const {id, digestMultibase} of required) {
      if(!declared.some(v => v?.mediaType === 'text/javascript' &&
          v.id === id && v.digestMultibase === digestMultibase)) {
        fail('VALIDATOR_NOT_PROPAGATED', 'Credential validator missing',
          `Recognized action "${action?.name ?? action?.action}" does not ` +
          `declare the credential validator ${id} (${digestMultibase}).`);
      }
    }
  }
}

// Returns the first GS1 primary key {ai, value, qualified} in a GS1 Digital
// Link URI; `qualified` if key qualifiers (batch, serial, ...) follow it.
// Plain ECMAScript only (no URL global), so it runs in minimal sandboxes.
function parseDigitalLink(uri) {
  const path = /^https?:\/\/[^/?#]+([^?#]*)/.exec(uri)?.[1];
  if(path === undefined) {
    return undefined;
  }
  const segments = path.split('/').filter(Boolean);
  const index = segments.findIndex((segment, i) =>
    GS1_KEYS[segment] && i + 1 < segments.length);
  return index === -1 ? undefined : {
    ai: segments[index],
    value: decodeURIComponent(segments[index + 1]),
    qualified: index + 2 < segments.length
  };
}

// GS1 mod-10 check digit over a numeric string ending in its check digit.
function hasValidCheckDigit(digits) {
  if(!isDigits(digits) || digits.length < 2) {
    return false;
  }
  let sum = 0;
  for(let i = digits.length - 2, weight = 3; i >= 0; --i) {
    sum += Number(digits[i]) * weight;
    weight = 4 - weight;
  }
  return (10 - sum % 10) % 10 === Number(digits[digits.length - 1]);
}

function isDigits(value) {
  return typeof value === 'string' && /^\d+$/.test(value);
}

function getId(value) {
  return typeof value === 'string' ? value : value?.id;
}

function asArray(value) {
  return value === undefined ? [] : [].concat(value);
}
