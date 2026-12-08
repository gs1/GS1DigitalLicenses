# JSON-LD contexts (provisional)

The recognized-entities samples (`../jsons/recognized-entities/`) use terms that no published context defines. Without definitions, JSON-LD processing in safe mode fails, and so does any Data Integrity proof (RDF canonicalization). These files fill the gaps until the owners publish definitions. **Everything here is provisional.**

## `recognized-entities-v1rc1.jsonld`

Unofficial stand-in for `https://www.w3.org/ns/credentials/recognized-entities/v1rc1`, which returns 404 (checked 2026-12-08). Written by hand from the RE vocabulary (`vc-recognized-entities/vocab/v1/vocabulary.yml`, commit e73e6b7): RE terms in `https://www.w3.org/ns/credentials/recognized-entities#`, and the schema.org terms that the vocabulary scopes to its classes. The samples keep the W3C URL. A processor maps that URL to this file in its document loader. Replace this file with the W3C context once W3C publishes it.

## `gs1-provisional-v1.jsonld`

Additional terms, served at `https://gs1.github.io/GS1DigitalLicenses/contexts/gs1-provisional-v1.jsonld`:

| Term | Source | Status | Should be defined in |
|---|---|---|---|
| `extendsCredential` | used by key credentials on `main`; IRI `gs1:extendsCredential` from the GS1 license context | follows from this repo (the GS1 declaration context lacks the term) | GS1 declaration context (`ref.gs1.org/gs1/vc/declaration-context`) |
| `TemplateRenderMethod`, `renderSuite`, `template` | used by all samples on `main` (VC Render Method draft) | **provisional IRIs**: the draft names no IRIs; the namespace is taken from the published `w3id.org/vc/render-method/v1` context | VC Render Method context (W3C CCG) |
| `gs1DigitalLink` | branch `pfd_re_update_1` (recognized-entities-field samples) | **provisional**: not on `main`, no IRI anywhere; namespace `https://gs1.github.io/GS1DigitalLicenses/contexts/provisional#` | GS1 vocabulary and declaration context, if GS1 adopts it |

The delegation sample uses `DelegationCredential` (`gs1:DelegationCredential`), which the published GS1 declaration context defines. This repository does not specify its meaning yet. The GS1 declaration context also defines a `delegation` property, which the samples do not use.
