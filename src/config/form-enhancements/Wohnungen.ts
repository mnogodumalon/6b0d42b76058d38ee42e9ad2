// Auto-generated. Per-entity form-enhancements config for "Wohnungen".
// Written by the backend form polish (app/services/form_polish.py) from the
// generator's manifest; scripts/parse-formulas.mjs expands the formula strings.
// Schema: see ./types.ts.

import type { FormEnhancements } from './types';

export const formEnhancements: FormEnhancements = {
  fieldOrder: ["name", "status", {"row": ["schlafplaetze", "grundpreis_nacht"], "cols": "1fr 1fr"}, {"row": ["stockwerk", "quadratmeter"], "cols": "1fr 1fr"}, "endreinigung_preis", "ausstattung", "beschreibung"],
  defaults: {
    'status': { kind: 'lookup', key: 'verfuegbar', label: 'Verfügbar' },
  },
  computed: {},
  numberFields: {
    'stockwerk': { allowNegative: true },
  },
};

export const computedDeps: Record<string, string[]> = {};
export const computedApplookupRefs: Record<string, {lookupKey: string}[]> = {};
