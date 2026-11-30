/**
 * useReinigungEinplanenFlow — the plumbing of the flow « Reinigung einplanen », generated from the plan.
 *
 * Writes `reinigungen`: asks `buchung`, `wohnung`, `datum`, `reinigungskraft`, `bemerkungen`; sets `status` itself.
 * The hook OWNS: the form(s) with exactly these fields and the plan's required
 * ingredients, one record search per picked field (columns and filter from
 * the plan), and the submit plan with its fixed and derived values. A page
 * that only calls `flow.submit.run()` cannot write a field the plan does not
 * know — there is no way to spell it.
 *
 * YOU decide what a person notices, through the options:
 *   steps     which wizard step asks which field (default: one step per pick,
 *             then one for the typed fields, then "Prüfen" = step 5)
 *   items     how a search hit is displayed per pick (title, subtitle, status …)
 *   initial   prefills for typed fields
 *   messages  the sentence for an empty required field, per field
 *
 *   const flow = useReinigungEinplanenFlow({
 *     steps: { buchung: 1, wohnung: 2, reinigungskraft: 3, datum: 4, bemerkungen: 4 },
 *     items: { buchung: r => ({ id: r.id, title: fieldText(r, 'buchungsnummer') }) },
 *   });
 *   <IntentWizardShell forms={flow.forms} draftKey={flow.draftKey} …>
 *     <EntitySelectStep {...flow.picks.buchung.select} {...flow.pick('buchung')} />
 *     <EntitySelectStep {...flow.picks.wohnung.select} {...flow.pick('wohnung')} />
 *     <EntitySelectStep {...flow.picks.reinigungskraft.select} {...flow.pick('reinigungskraft')} />
 *     <Bound form={flow.forms.reinigungen} name="datum" />
 *     <Bound form={flow.forms.reinigungen} name="bemerkungen" />
 *     <StepNav onNext={() => flow.validateStep(n)} />
 *     {!flow.submit.done && <SummaryStep forms={flow.formList} submit={flow.submit} />}
 *     {flow.submit.result && <SuccessStep result={flow.submit.result} forms={flow.formList} submit={flow.submit} />}
 *   </IntentWizardShell>
 */
import { useEffect, useRef, useState } from 'react';
import { readJourneyExtra, writeJourneyExtra } from '@/lib/journey/draft';
import { DOOR_PARENTS, nounOne } from '@/config/plan';
import { syncDoorsAfterWrite } from '@/lib/publicDoors';
import {
  useStepForm, useJourneySubmit, useRecordSearch,
  fieldText, fieldLookup, fieldLookups, fieldNumber, fieldDate, fieldRef,
  todayIso, nowIso, isEmptyValue, policyFixedValue, withPickPolicy, usePolicyVersion, refFilter, combineFilters,  type StepForm, type JourneyRecord, type RefContext, type SelectItemLike, type FormValues, type PlanStep, type SummaryItem,} from '@/lib/journey';
import { servicePort } from '@/services/journeyPort';
import { pickHint, whereSentence, type PickWhere } from '@/lib/journey/policy';
import { labelOf, optionsOf, type EntityKey } from '@/lib/journey/rules';
import { entityLabel } from '@/lib/journey/rules';

export type ReinigungEinplanenFieldKey = 'bemerkungen' | 'buchung' | 'datum' | 'reinigungskraft' | 'wohnung';

export interface ReinigungEinplanenForms {
  reinigungen: StepForm<'reinigungen'>;
}

// Alias so the option generics stay readable.
type Key = ReinigungEinplanenFieldKey;

export interface ReinigungEinplanenFlowOptions {
  /** field → wizard step that asks it; drives „Ändern“ links and answer chips. */
  steps?: Partial<Record<Key, number>>;
  initial?: Partial<Record<Key, unknown>>;
  messages?: Partial<Record<Key, string>>;
  /** How a search hit reads — the card's title/subtitle/status per pick. */
  items?: {
    buchung?: (record: JourneyRecord, ctx: RefContext) => SelectItemLike;
    wohnung?: (record: JourneyRecord, ctx: RefContext) => SelectItemLike;
    reinigungskraft?: (record: JourneyRecord, ctx: RefContext) => SelectItemLike;
  };
  /** A page-side narrowing per pick, on top of the plan's filter (J-3): the
   *  questions of the picked event, the open ones — `r => fieldRef(r, 'veranstaltung') === eventId`. */
  where?: {
    buchung?: (record: JourneyRecord) => boolean;
    wohnung?: (record: JourneyRecord) => boolean;
    reinigungskraft?: (record: JourneyRecord) => boolean;
  };
}

const DEFAULT_STEPS: Record<string, number> = {"bemerkungen": 4, "buchung": 1, "datum": 4, "reinigungskraft": 3, "wohnung": 2};
export const REINIGUNGEINPLANEN_REVIEW_STEP = 5;

function fromPick<T>(pick: { recordOf(id: string): JourneyRecord | undefined }, form: StepForm, field: string, read: (r: JourneyRecord) => T): T | undefined {
  const id = form.get(field);
  const rec = typeof id === 'string' && id ? pick.recordOf(id) : undefined;
  return rec ? read(rec) : undefined;
}
// local calendar day — the ISO-string of a Date is UTC and flips the date in the evening (J-7)
function isoDaysFromToday(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

// Returns T, not Partial<T>: a Record's index signature is already "maybe
// absent", and Partial<Record<string, string>> does not assign to the
// Record<string, string> useStepForm wants (tsc, live 23.09.2026 — eight
// errors, one per hook, caught only in the sandbox build).
function only<T extends Record<string, unknown>>(obj: T | undefined, keys: string[]): T | undefined {
  if (!obj) return undefined;
  const out: Record<string, unknown> = {};
  for (const k of keys) if (k in obj) out[k] = obj[k];
  return out as T;
}

function hasValues(form: StepForm): boolean {
  return form.keys.some(k => !isEmptyValue(form.values[k]));
}

export function useReinigungEinplanenFlow(options: ReinigungEinplanenFlowOptions = {}) {
  const steps = { ...DEFAULT_STEPS, ...(options.steps ?? {}) } as Record<string, number>;
  const reinigungen = useStepForm('reinigungen', {
    fields: ["buchung", "wohnung", "datum", "reinigungskraft", "bemerkungen"],
    steps: only(steps, ["buchung", "wohnung", "datum", "reinigungskraft", "bemerkungen"]) as Record<string, number>,
    initial: only(options.initial as FormValues | undefined, ["buchung", "wohnung", "datum", "reinigungskraft", "bemerkungen"]),
    messages: only(options.messages as Record<string, string> | undefined, ["buchung", "wohnung", "datum", "reinigungskraft", "bemerkungen"]),
  });
  const forms: ReinigungEinplanenForms = { reinigungen };
  // the editor of a list is not a record of its own: the review and the success
  // page read the entries (PlanStep.review), never the half-filled editor
  const formList: StepForm[] = [reinigungen];
  // The owner's rules after the build (intent-policies.json): a fixed value
  // for a field this flow sets itself, a narrower or wider pick — read at
  // render time, so a change works on the running application.
  usePolicyVersion();
  // a pick that belongs to another pick's record (A9): server filter + its client twin
  const dependsOn = (dep: unknown, field: string) => (typeof dep === 'string' && /^[a-f0-9]{24}$/i.test(dep) ? refFilter(field, dep) : undefined);
  const dependsWhere = (r: JourneyRecord, field: string, dep: unknown) => typeof dep !== 'string' || dep === '' || fieldRef(r, field) === dep;
  const searches = {
    buchung: useRecordSearch(servicePort, 'buchungen', withPickPolicy('buchung', {
      searchFields: ["buchungsnummer"] as never,
      // only the buchungen of the wohnung picked before
      filter: combineFilters("r.v_status == 'bestaetigt'", dependsOn(reinigungen.get("wohnung"), 'wohnung')),
      where: (r: JourneyRecord) => ((fieldLookup(r, "status")?.key ?? null) === "bestaetigt") && dependsWhere(r, 'wohnung', reinigungen.get("wohnung")) && (options.where?.buchung?.(r) ?? true),
      toItem: options.items?.buchung as never,
      claim: 'reinigungen.buchung',
    })),
    wohnung: useRecordSearch(servicePort, 'wohnungen', withPickPolicy('wohnung', {
      searchFields: ["name"] as never,
      where: options.where?.wohnung,
      toItem: options.items?.wohnung as never,
      claim: 'reinigungen.wohnung',
    })),
    reinigungskraft: useRecordSearch(servicePort, 'mitarbeiter', withPickPolicy('reinigungskraft', {
      searchFields: ["vorname", "nachname"] as never,
      filter: "r.v_rolle == 'reinigung' and r.v_status == 'aktiv'",
      where: (r: JourneyRecord) => ((fieldLookup(r, "rolle")?.key ?? null) === "reinigung" && (fieldLookup(r, "status")?.key ?? null) === "aktiv") && (options.where?.reinigungskraft?.(r) ?? true),
      toItem: options.items?.reinigungskraft as never,
      claim: 'reinigungen.reinigungskraft',
    })),
  };
  // Whether a pick offers „Neu anlegen“ is the plan's call: off for the record
  // this flow changes, for multi picks, for a catalogue entity and for an
  // entity with its own flow. The page spreads `.select` and writes no `create=`.
  // what the person sees under the search field: the rule that narrows the
  // pick (the owner's, else the plan's) — and the link that changes it
  const hintFor = (key: string, entity: EntityKey, planned: PickWhere | null) => pickHint(key, planned,
    w => whereSentence(w, f => labelOf(entity, f), (f, v) => optionsOf(entity, f).find(o => o.key === String(v))?.label ?? String(v)),
    `#/verwaltung/anwendung?line=intent:reinigung-einplanen:read:${entity}`);
  // a fixed value the flow sets itself, as a review row with the link that changes it
  const setting = (entity: EntityKey, field: string, value: unknown): SummaryItem => ({
    key: `setting:${entity}.${field}`, label: labelOf(entity, field),
    value: optionsOf(entity, field).find(o => o.key === String(value))?.label ?? String(value ?? ''),
    href: `#/verwaltung/anwendung?line=intent:reinigung-einplanen:write:${entity}.${field}`,
  });
  // the numbers a choice is made with: how many `buchungen` point at each card, per `status`
  const [tally_wohnung, setTally_wohnung] = useState<Record<string, Record<string, number>>>({});
  useEffect(() => {
    let alive = true;
    servicePort.list('buchungen').then(rows => {
      const out: Record<string, Record<string, number>> = {};
      for (const r of rows) {
        const id = fieldRef(r, 'wohnung');
        const k = fieldLookup(r, 'status')?.key;
        if (!id || !k) continue;
        (out[id] ??= {})[k] = (out[id][k] ?? 0) + 1;
      }
      if (alive) setTally_wohnung(out);
    }).catch(() => { /* the cards stay without numbers — the pick itself still works */ });
    return () => { alive = false; };
  }, []);
  const withTally_wohnung = <T extends { id: string; stats?: { label: string; value: string | number }[] }>(items: T[]): T[] => items.map(it => ({
    ...it,
    stats: [...optionsOf('buchungen', 'status').slice(0, 3).map(o => ({ label: o.label, value: tally_wohnung[it.id]?.[o.key] ?? 0 })), ...(it.stats ?? [])],
  }));
  const picks = {
    buchung: { ...searches.buchung, select: { ...searches.buchung.select, create: false as boolean, hint: hintFor('buchung', 'buchungen', {"conditions": [{"field": "status", "op": "eq", "value": "bestaetigt"}], "mode": "all"} as PickWhere | null) } },
    wohnung: { ...searches.wohnung, select: { ...searches.wohnung.select, items: withTally_wohnung(searches.wohnung.select.items), create: false as boolean, hint: hintFor('wohnung', 'wohnungen', null as PickWhere | null) } },
    reinigungskraft: { ...searches.reinigungskraft, select: { ...searches.reinigungskraft.select, create: false as boolean, hint: hintFor('reinigungskraft', 'mitarbeiter', {"conditions": [{"field": "rolle", "op": "eq", "value": "reinigung"}, {"field": "status", "op": "eq", "value": "aktiv"}], "mode": "all"} as PickWhere | null) } },
  };

  const plan: PlanStep[] = [
    {
      key: 'reinigungen', entity: 'reinigungen', form: reinigungen, label: nounOne('reinigungen', entityLabel('reinigungen')), primary: true,
      values: (): FormValues => ({
        status: policyFixedValue('reinigungen', 'status') ?? "offen",
      }),

      // the review shows what this step sets itself — changeable on „Deine Anwendung“, not here
      settings: () => [setting('reinigungen', 'status', policyFixedValue('reinigungen', 'status') ?? "offen")],

      // the planner's assumptions that first act here — shown once with „Passt“ / „ändern“
      notices: () => [{"assumed": "von Hand nach Best\u00e4tigung", "id": "reinigung-automatisch", "question": "Wann wird die Reinigung eingeplant?"}, {"assumed": "Abreisetag", "id": "reinigungstag", "question": "An welchem Tag wird gereinigt?"}],
    },
  ];

  const submit = useJourneySubmit(servicePort, plan, { draftKey: 'reinigung-einplanen', onSuccess: (r) => {
    // EF-51: a created or changed parent record keeps its pair of doors in step (made, closed, reopened)
    for (const [k, rec] of Object.entries(r.records)) {
      const ent = plan.find(s => s.key === k)?.entity;
      if (ent && Object.values(DOOR_PARENTS).some(d => d.entity === ent)) void syncDoorsAfterWrite(ent, rec.id, rec.fields);
    }
  } });

  // A typed field the plan prefills from the picked record (`user:from_pick`),
  // still the person's to change: filled once, only while empty (PV-12)
  const prefillFrom = (pickKey: string, rec: JourneyRecord) => {
    if (pickKey === 'buchung' && isEmptyValue(forms.reinigungen.get('datum'))) (forms.reinigungen.set as (k: string, v: unknown) => void)('datum', fieldDate(rec, 'abreise') ?? '');
    void pickKey; void rec;
  };

  // Opened with `?<field>=<value>` for a field this flow asks — a dashboard
  // link that pre-picks the event, a form that hands the question on (J-2):
  // a typed field takes the value while it is empty (a draft wins), a pick
  // loads the record, takes it into the pick and selects it WITH its name.
  // `initial` with a bare record id gets its name the same way.
  const [linkedParams] = useState(() => new URLSearchParams(window.location.hash.split('?')[1] ?? ''));
  useEffect(() => {
    let on = true;
    const coerce = (form: StepForm, key: string, raw: string): unknown => {
      const kind = form.rules[key]?.kind;
      if (kind === 'number') { const n = Number(raw); return Number.isFinite(n) ? n : raw; }
      if (kind === 'bool') return raw === 'true' || raw === '1' || raw === 'ja';
      return raw;
    };
    { const v = linkedParams.get('datum'); if (v !== null && isEmptyValue(reinigungen.get('datum'))) (reinigungen.set as (k: string, v: unknown) => void)('datum', coerce(reinigungen, 'datum', v)); }
    { const v = linkedParams.get('bemerkungen'); if (v !== null && isEmptyValue(reinigungen.get('bemerkungen'))) (reinigungen.set as (k: string, v: unknown) => void)('bemerkungen', coerce(reinigungen, 'bemerkungen', v)); }
    {
      const cur = forms.reinigungen.get('buchung');
      const fromLink = linkedParams.get('buchung');
      const unnamed = typeof cur === 'string' && cur !== '' && !forms.reinigungen.labels[cur] ? cur : null;
      const id = fromLink && isEmptyValue(cur) ? fromLink : unnamed;
      if (id) void servicePort.get('buchungen', id).then(rec => {
        if (!on || !rec) return;
        picks.buchung.adopt(rec);
        const name = picks.buchung.labelOf(rec.id) ?? rec.id;
        (forms.reinigungen.set as (k: string, v: unknown, l?: string) => void)('buchung', rec.id, name);
        prefillFrom('buchung', rec);
      }).catch(() => undefined);
    }
    {
      const cur = forms.reinigungen.get('wohnung');
      const fromLink = linkedParams.get('wohnung');
      const unnamed = typeof cur === 'string' && cur !== '' && !forms.reinigungen.labels[cur] ? cur : null;
      const id = fromLink && isEmptyValue(cur) ? fromLink : unnamed;
      if (id) void servicePort.get('wohnungen', id).then(rec => {
        if (!on || !rec) return;
        picks.wohnung.adopt(rec);
        const name = picks.wohnung.labelOf(rec.id) ?? rec.id;
        (forms.reinigungen.set as (k: string, v: unknown, l?: string) => void)('wohnung', rec.id, name);
        prefillFrom('wohnung', rec);
      }).catch(() => undefined);
    }
    {
      const cur = forms.reinigungen.get('reinigungskraft');
      const fromLink = linkedParams.get('reinigungskraft');
      const unnamed = typeof cur === 'string' && cur !== '' && !forms.reinigungen.labels[cur] ? cur : null;
      const id = fromLink && isEmptyValue(cur) ? fromLink : unnamed;
      if (id) void servicePort.get('mitarbeiter', id).then(rec => {
        if (!on || !rec) return;
        picks.reinigungskraft.adopt(rec);
        const name = picks.reinigungskraft.labelOf(rec.id) ?? rec.id;
        (forms.reinigungen.set as (k: string, v: unknown, l?: string) => void)('reinigungskraft', rec.id, name);
        prefillFrom('reinigungskraft', rec);
      }).catch(() => undefined);
    }
    return () => { on = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once per link
  }, []);

  /** Props for a single-record pick step: {...flow.picks.x.select} {...flow.pick('x')} */
  const pick = (field: ReinigungEinplanenFieldKey) => {
    const owner = formList.find(f => f.keys.includes(field)) ?? formList[0];
    const search = (picks as Record<string, { labelOf(id: string): string | undefined; recordOf?(id: string): JourneyRecord | undefined }>)[field];
    return {
      selectedId: (typeof owner.get(field) === 'string' ? (owner.get(field) as string) : null) || null,
      // `field as never` collapsed the conditional SetArgs<E, never> to never and
      // no argument was assignable any more (tsc, live 23.09.2026); widen `set`
      // itself instead — the label stays a required third argument.
      onSelect: (id: string) => {
        (owner.set as (k: string, v: unknown, l?: string) => void)(field, id, search?.labelOf(id));
        const rec = search?.recordOf?.(id);
        if (rec) prefillFrom(field, rec);
      },
    };
  };
  /** Props for a multi-record pick step: {...flow.picks.x.select} {...flow.pickMany('x')} */
  const pickMany = (field: ReinigungEinplanenFieldKey) => {
    const owner = formList.find(f => f.keys.includes(field)) ?? formList[0];
    const search = (picks as Record<string, { labelOf(id: string): string | undefined }>)[field];
    return owner.records(field, id => search?.labelOf(id));
  };
  /** Validate every field the wizard asks in step `n` — for StepNav.onNext. */
  const validateStep = (n: number): boolean =>
    formList.every(f => f.validate(f.keys.filter(k => steps[k] === n)));
  const reset = () => { submit.reset(); formList.forEach(f => f.reset()); };

  return {
    slug: 'reinigung-einplanen' as const,
    draftKey: 'reinigung-einplanen' as const,    entity: 'reinigungen' as const,
    form: reinigungen,
    forms, formList, picks, submit, steps,    reviewStep: REINIGUNGEINPLANEN_REVIEW_STEP,
    pick, pickMany, validateStep, reset,    // the door the hook reads through — for what it does not own: availability
    // (useOccupancy(flow.port, …)), a count (useRecordCount(flow.port, …)). A page
    // importing servicePort next to the hook fails gate 3 (fewo 05.10.2026: the
    // gate taught useOccupancy(servicePort, …) and forbade servicePort at once)
    port: servicePort,
  };
}

export type ReinigungEinplanenFlow = ReturnType<typeof useReinigungEinplanenFlow>;
