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

// GS1 primary keys by Application Identifier (AI) in a GS1 Digital Link URI:
// `type` as in identificationKeyType; `skip` leading digits precede the GS1
// (Company) Prefix (indicator, extension or filler digit); the first `check`
// digits are numeric and end with a GS1 check digit (0 = no check digit);
// `fixed` keys consist of exactly these digits. No prototype, so URI segments
// such as "constructor" or "__proto__" find nothing.
const GS1_KEYS = Object.assign(Object.create(null), {
  '00': {type: 'SSCC', skip: 1, check: 18, fixed: true},
  '01': {type: 'GTIN', skip: 1, check: 14, fixed: true},
  '253': {type: 'GDTI', skip: 0, check: 13},
  '255': {type: 'GCN', skip: 0, check: 13},
  '401': {type: 'GINC', skip: 0, check: 0},
  '402': {type: 'GSIN', skip: 0, check: 17, fixed: true},
  '414': {type: 'GLN', skip: 0, check: 13, fixed: true},
  '417': {type: 'GLN', skip: 0, check: 13, fixed: true}, // party GLN
  '8003': {type: 'GRAI', skip: 1, check: 14},
  '8004': {type: 'GIAI', skip: 0, check: 0},
  '8006': {type: 'ITIP', skip: 1, check: 14},
  '8010': {type: 'CPID', skip: 0, check: 0},
  '8013': {type: 'GMN', skip: 0, check: 0},
  '8017': {type: 'GSRN', skip: 0, check: 18, fixed: true}, // provider
  '8018': {type: 'GSRN', skip: 0, check: 18, fixed: true} // recipient
});

// Recognizer type -> credential types its recognized entity may issue, each
// with the rule relating the issued credential to the recognized entity
// (GS1 Digital Licenses: licensing, validating_keys).
// `sameLegacyParent`: an unqualified key or licence names the recognizer in
// `extendsCredential` (qualified keys name their parent key credential).
const ISSUES_KEYS = check => ({
  KeyCredential: {check, sameLegacyParent: true},
  ProductDataCredential: {check},
  DelegationCredential: {check: delegationOf(check)}
});
const HIERARCHY = {
  // a prefix licence authorizes licences, not keys
  GS1PrefixLicenseCredential: {
    GS1CompanyPrefixLicenseCredential:
      {check: checkLicenseWithinLicense, sameLegacyParent: true},
    GS1IdentificationKeyLicenseCredential:
      {check: checkKeyLicenseWithinPrefix, sameLegacyParent: true}
  },
  GS18PrefixLicenseCredential: {
    GS1IdentificationKeyLicenseCredential:
      {check: checkGtin8LicenseWithinPrefix, sameLegacyParent: true}
  },
  GS1CompanyPrefixLicenseCredential: ISSUES_KEYS(checkKeyWithinLicense),
  GS1IdentificationKeyLicenseCredential: ISSUES_KEYS(checkLicensedKey),
  DelegationCredential: {
    ProductDataCredential: {check: checkKeyDelegated}
  }
};
// Every type of the hierarchy. A credential carries at most one, so it is
// checked under the same type at which it later recognizes others.
const GS1_TYPES = new Set(Object.keys(HIERARCHY).concat(
  ...Object.values(HIERARCHY).map(Object.keys)));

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
  const parentTypes = gs1Types(recognizer);
  // a recognizer outside the GS1 hierarchy: no statement
  if(parentTypes.length === 0) {
    return;
  }
  // keys and data credentials recognize no one
  const allowed = parentTypes.length === 1 && HIERARCHY[parentTypes[0]];
  if(!allowed) {
    fail('RECOGNIZER_NOT_ALLOWED', 'Recognizer type not allowed',
      `A ${parentTypes.join(' + ')} may not recognize issuers.`);
    return;
  }
  const childTypes = gs1Types(credential);
  const childType = childTypes.length === 1 && allowed[childTypes[0]] ?
    childTypes[0] : undefined;
  if(!childType || (!HIERARCHY[childType] &&
     asArray(credential.type).includes('RecognizedEntityCredential'))) {
    fail('CREDENTIAL_TYPE_NOT_ALLOWED', 'Credential type not allowed',
      `Under a ${parentTypes[0]} only one of ` +
      `${Object.keys(allowed).join(', ')} may be issued, and only licences ` +
      'and delegations may recognize entities.');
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

// prefix licence -> ID key licence: the licensed key lies within the prefix
function checkKeyLicenseWithinPrefix(entity, subject, fail) {
  const key = licensedKey(subject, fail);
  if(key) {
    checkKeyWithin(key, entity.licenseValue, GS1_KEYS[key.ai].skip, fail);
  }
}

// GTIN-8 prefix licence -> ID key licence for a GTIN-8 (as GTIN-14:
// six filler zeros, then the GTIN-8, which starts with the GTIN-8 prefix)
function checkGtin8LicenseWithinPrefix(entity, subject, fail) {
  const key = licensedKey(subject, fail);
  if(key && (key.ai !== '01' || !key.value.startsWith('000000'))) {
    fail('NOT_A_GTIN8', 'Licence is not for a GTIN-8',
      `Licence ${subject.licenseValue} is not a GTIN-8 in GTIN-14 form.`);
  } else if(key) {
    checkKeyWithin(key, entity.licenseValue, 6, fail);
  }
}

// ID key licence subject -> its key {ai, value}, checked
function licensedKey(subject, fail) {
  const {licenseValue, alternativeLicenseValue: alt, identificationKeyType} =
    subject;
  const ai = Object.keys(GS1_KEYS)
    .find(code => GS1_KEYS[code].type === identificationKeyType);
  if(!ai || typeof licenseValue !== 'string') {
    fail('MISSING_LICENSE', 'Missing licensed key',
      'An ID key licence needs a licenseValue and a known ' +
      `identificationKeyType (got ${identificationKeyType}).`);
    return undefined;
  }
  // compact form: the licensed key without (some of) its leading zeros
  if(alt !== undefined && !(isDigits(alt) && licenseValue.endsWith(alt) &&
     /^0+$/.test(licenseValue.slice(0, licenseValue.length - alt.length)))) {
    fail('ALTERNATIVE_LICENSE_MISMATCH', 'Alternative licence value invalid',
      `alternativeLicenseValue ${alt} is not ${licenseValue} without ` +
      'leading zeros.');
  }
  const key = {ai, value: licenseValue};
  return checkKey(key, fail) ? key : undefined;
}

// GCP licence -> key or data credential about a GS1 key (credentialSubject.id)
function checkKeyWithinLicense(entity, subject, fail) {
  const key = digitalLinkKey(subject.id, fail);
  if(key) {
    checkKeyWithin(key, entity.licenseValue, GS1_KEYS[key.ai].skip, fail);
  }
}

// ID key licence -> key or data credential about the licensed key: same key
// type, and the key begins with the licensed key (validating_keys)
function checkLicensedKey(entity, subject, fail) {
  const key = digitalLinkKey(subject.id, fail);
  if(!key) {
    return;
  }
  if(GS1_KEYS[key.ai].type !== entity.identificationKeyType) {
    fail('KEY_TYPE_MISMATCH', 'GS1 key of another type',
      `GS1 key ${key.value} (AI ${key.ai}) is not a ` +
      `${entity.identificationKeyType}.`);
  }
  checkKeyWithin(key, entity.licenseValue, 0, fail);
}

// licence -> delegation: every delegated key satisfies the licence's rule
function delegationOf(checkKeyRule) {
  return (entity, subject, fail) => {
    const links = asArray(subject.gs1DigitalLink);
    if(links.length === 0) {
      fail('MISSING_KEY_SCOPE', 'No delegated GS1 keys',
        `Recognized entity ${subject.id} has no gs1DigitalLink.`);
    }
    for(const link of links) {
      checkKeyRule(entity, {id: link}, fail);
    }
  };
}

// delegation -> data credential: about a delegated key, or a qualified key
// below one (e.g. a batch of a delegated GTIN)
function checkKeyDelegated(entity, subject, fail) {
  const delegated = asArray(entity.gs1DigitalLink);
  const id = String(subject.id);
  digitalLinkKey(id, fail);
  if(!delegated.some(link => typeof link === 'string' &&
      (id === link || id.startsWith(link + '/')))) {
    fail('KEY_NOT_DELEGATED', 'GS1 key not delegated',
      `${id} is not among the delegated GS1 keys ${delegated.join(', ')}.`);
  }
}

// GS1 Digital Link URI -> its primary key {ai, value}, checked
function digitalLinkKey(link, fail) {
  const key = parseDigitalLink(link);
  if(!key) {
    fail('INVALID_DIGITAL_LINK', 'No GS1 key',
      `${link} is not a GS1 Digital Link URI.`);
    return undefined;
  }
  checkKey(key, fail);
  return key;
}

function checkKey({ai, value}, fail) {
  const {check, fixed} = GS1_KEYS[ai];
  const length = fixed ? value.length === check : value.length >= check;
  if(check && !(length && hasValidCheckDigit(value.slice(0, check)))) {
    fail('INVALID_CHECK_DIGIT', 'Invalid GS1 key',
      `GS1 key ${value} (AI ${ai}) has an invalid length or check digit.`);
    return false;
  }
  return true;
}

// the key, after `skip` leading digits, begins with the licence value
function checkKeyWithin(key, licenseValue, skip, fail) {
  if(!isDigits(licenseValue) ||
     !key.value.slice(skip).startsWith(licenseValue)) {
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
// Qualifiers come in AI/value pairs and name no further primary key.
// Plain ECMAScript only (no URL global), so it runs in minimal sandboxes.
function parseDigitalLink(uri) {
  const path = /^https?:\/\/[^/?#]+([^?#]*)/.exec(uri)?.[1];
  if(path === undefined) {
    return undefined;
  }
  const segments = path.split('/').filter(Boolean);
  const index = segments.findIndex((segment, i) =>
    GS1_KEYS[segment] && i + 1 < segments.length);
  const qualifiers = segments.slice(index + 2);
  if(index === -1 || qualifiers.length % 2 !== 0 ||
     qualifiers.some((segment, i) => i % 2 === 0 && GS1_KEYS[segment])) {
    return undefined;
  }
  return {
    ai: segments[index],
    value: decodeURIComponent(segments[index + 1]),
    qualified: qualifiers.length > 0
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

function gs1Types(credential) {
  return asArray(credential.type).filter(type => GS1_TYPES.has(type));
}

function getId(value) {
  return typeof value === 'string' ? value : value?.id;
}

function asArray(value) {
  return value === undefined ? [] : [].concat(value);
}
