// Auto-generated. Per-entity form-enhancements config for "Reinigungen".
// Written by the backend form polish (app/services/form_polish.py) from the
// generator's manifest; scripts/parse-formulas.mjs expands the formula strings.
// Schema: see ./types.ts.

import type { FormEnhancements } from './types';

export const formEnhancements: FormEnhancements = {
  fieldOrder: ["wohnung", "buchung", {"row": ["datum", "status"], "cols": "1fr 1fr"}, "reinigungskraft", "bemerkungen"],
  defaults: {
    'datum': { kind: 'today' },
    'status': { kind: 'lookup', key: 'offen', label: 'Offen' },
  },
  computed: {},
};

export const computedDeps: Record<string, string[]> = {};
export const computedApplookupRefs: Record<string, {lookupKey: string}[]> = {};
