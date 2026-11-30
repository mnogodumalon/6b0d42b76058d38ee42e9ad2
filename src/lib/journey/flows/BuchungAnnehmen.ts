/**
 * useBuchungAnnehmenFlow — the plumbing of the flow « Buchung annehmen », generated from the plan.
 *
 * Writes `buchungen`: asks `gast`, `wohnung`, `anreise`, `abreise`, `anzahl_personen`, `anzahlung_erhalten`, `notizen`; sets `status` itself.
 * The hook OWNS: the form(s) with exactly these fields and the plan's required
 * ingredients, one record search per picked field (columns and filter from
 * the plan), and the submit plan with its fixed and derived values. A page
 * that only calls `flow.submit.run()` cannot write a field the plan does not
 * know — there is no way to spell it.
 *
 * YOU decide what a person notices, through the options:
 *   steps     which wizard step asks which field (default: one step per pick,
 *             then one for the typed fields, then "Prüfen" = step 4)
 *   items     how a search hit is displayed per pick (title, subtitle, status …)
 *   initial   prefills for typed fields
 *   messages  the sentence for an empty required field, per field
 *
 *   const flow = useBuchungAnnehmenFlow({
 *     steps: { gast: 1, wohnung: 2, anreise: 3, abreise: 3, anzahl_personen: 3, anzahlung_erhalten: 3, notizen: 3 },
 *     items: { gast: r => ({ id: r.id, title: fieldText(r, 'vorname') }) },
 *   });
 *   <IntentWizardShell forms={flow.forms} draftKey={flow.draftKey} …>
 *     <EntitySelectStep {...flow.picks.gast.select} {...flow.pick('gast')} />
 *     <EntitySelectStep {...flow.picks.wohnung.select} {...flow.pick('wohnung')} />
 *     <Bound form={flow.forms.buchungen} name="anreise" />
 *     <Bound form={flow.forms.buchungen} name="abreise" />
 *     <Bound form={flow.forms.buchungen} name="anzahl_personen" />
 *     <Bound form={flow.forms.buchungen} name="anzahlung_erhalten" />
 *     <Bound form={flow.forms.buchungen} name="notizen" />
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
  todayIso, nowIso, isEmptyValue, policyFixedValue, withPickPolicy, usePolicyVersion,  type StepForm, type JourneyRecord, type RefContext, type SelectItemLike, type FormValues, type PlanStep, type SummaryItem,} from '@/lib/journey';
import { servicePort } from '@/services/journeyPort';
import { pickHint, whereSentence, type PickWhere } from '@/lib/journey/policy';
import { labelOf, optionsOf, type EntityKey } from '@/lib/journey/rules';
import { entityLabel } from '@/lib/journey/rules';

export type BuchungAnnehmenFieldKey = 'abreise' | 'anreise' | 'anzahl_personen' | 'anzahlung_erhalten' | 'gast' | 'notizen' | 'wohnung';

export interface BuchungAnnehmenForms {
  buchungen: StepForm<'buchungen'>;
}

// Alias so the option generics stay readable.
type Key = BuchungAnnehmenFieldKey;

export interface BuchungAnnehmenFlowOptions {
  /** field → wizard step that asks it; drives „Ändern“ links and answer chips. */
  steps?: Partial<Record<Key, number>>;
  initial?: Partial<Record<Key, unknown>>;
  messages?: Partial<Record<Key, string>>;
  /** How a search hit reads — the card's title/subtitle/status per pick. */
  items?: {
    gast?: (record: JourneyRecord, ctx: RefContext) => SelectItemLike;
    wohnung?: (record: JourneyRecord, ctx: RefContext) => SelectItemLike;
  };
  /** A page-side narrowing per pick, on top of the plan's filter (J-3): the
   *  questions of the picked event, the open ones — `r => fieldRef(r, 'veranstaltung') === eventId`. */
  where?: {
    gast?: (record: JourneyRecord) => boolean;
    wohnung?: (record: JourneyRecord) => boolean;
  };
}

const DEFAULT_STEPS: Record<string, number> = {"abreise": 3, "anreise": 3, "anzahl_personen": 3, "anzahlung_erhalten": 3, "gast": 1, "notizen": 3, "wohnung": 2};
export const BUCHUNGANNEHMEN_REVIEW_STEP = 4;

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

export function useBuchungAnnehmenFlow(options: BuchungAnnehmenFlowOptions = {}) {
  const steps = { ...DEFAULT_STEPS, ...(options.steps ?? {}) } as Record<string, number>;
  const buchungen = useStepForm('buchungen', {
    fields: ["gast", "wohnung", "anreise", "abreise", "anzahl_personen", "anzahlung_erhalten", "notizen"],
    steps: only(steps, ["gast", "wohnung", "anreise", "abreise", "anzahl_personen", "anzahlung_erhalten", "notizen"]) as Record<string, number>,
    // the plan builds a value from these — required here, whatever the app's base view says
    required: { abreise: true, anreise: true, wohnung: true },
    initial: only(options.initial as FormValues | undefined, ["gast", "wohnung", "anreise", "abreise", "anzahl_personen", "anzahlung_erhalten", "notizen"]),
    messages: only(options.messages as Record<string, string> | undefined, ["gast", "wohnung", "anreise", "abreise", "anzahl_personen", "anzahlung_erhalten", "notizen"]),
  });
  const forms: BuchungAnnehmenForms = { buchungen };
  // the editor of a list is not a record of its own: the review and the success
  // page read the entries (PlanStep.review), never the half-filled editor
  const formList: StepForm[] = [buchungen];
  // The owner's rules after the build (intent-policies.json): a fixed value
  // for a field this flow sets itself, a narrower or wider pick — read at
  // render time, so a change works on the running application.
  usePolicyVersion();
  const searches = {
    gast: useRecordSearch(servicePort, 'gaeste', withPickPolicy('gast', {
      searchFields: ["vorname", "nachname", "email"] as never,
      where: options.where?.gast,
      toItem: options.items?.gast as never,
      claim: 'buchungen.gast',
    })),
    wohnung: useRecordSearch(servicePort, 'wohnungen', withPickPolicy('wohnung', {
      searchFields: ["name"] as never,
      filter: "r.v_status == 'verfuegbar'",
      where: (r: JourneyRecord) => ((fieldLookup(r, "status")?.key ?? null) === "verfuegbar") && (options.where?.wohnung?.(r) ?? true),
      toItem: options.items?.wohnung as never,
      claim: 'buchungen.wohnung',
    })),
  };
  // Whether a pick offers „Neu anlegen“ is the plan's call: off for the record
  // this flow changes, for multi picks, for a catalogue entity and for an
  // entity with its own flow. The page spreads `.select` and writes no `create=`.
  // what the person sees under the search field: the rule that narrows the
  // pick (the owner's, else the plan's) — and the link that changes it
  const hintFor = (key: string, entity: EntityKey, planned: PickWhere | null) => pickHint(key, planned,
    w => whereSentence(w, f => labelOf(entity, f), (f, v) => optionsOf(entity, f).find(o => o.key === String(v))?.label ?? String(v)),
    `#/verwaltung/anwendung?line=intent:buchung-annehmen:read:${entity}`);
  // a fixed value the flow sets itself, as a review row with the link that changes it
  const setting = (entity: EntityKey, field: string, value: unknown): SummaryItem => ({
    key: `setting:${entity}.${field}`, label: labelOf(entity, field),
    value: optionsOf(entity, field).find(o => o.key === String(value))?.label ?? String(value ?? ''),
    href: `#/verwaltung/anwendung?line=intent:buchung-annehmen:write:${entity}.${field}`,
  });
  // the numbers a choice is made with: how many `reinigungen` point at each card, per `status`
  const [tally_wohnung, setTally_wohnung] = useState<Record<string, Record<string, number>>>({});
  useEffect(() => {
    let alive = true;
    servicePort.list('reinigungen').then(rows => {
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
    stats: [...optionsOf('reinigungen', 'status').slice(0, 3).map(o => ({ label: o.label, value: tally_wohnung[it.id]?.[o.key] ?? 0 })), ...(it.stats ?? [])],
  }));
  const picks = {
    gast: { ...searches.gast, select: { ...searches.gast.select, create: false as boolean, hint: hintFor('gast', 'gaeste', null as PickWhere | null) } },
    wohnung: { ...searches.wohnung, select: { ...searches.wohnung.select, items: withTally_wohnung(searches.wohnung.select.items), create: false as boolean, hint: hintFor('wohnung', 'wohnungen', {"conditions": [{"field": "status", "op": "eq", "value": "verfuegbar"}], "mode": "all"} as PickWhere | null) } },
  };

  const plan: PlanStep[] = [
    {
      key: 'buchungen', entity: 'buchungen', form: buchungen, label: nounOne('buchungen', entityLabel('buchungen')), primary: true,
      values: (): FormValues => ({
        status: policyFixedValue('buchungen', 'status') ?? "anfrage",
      }),

      // the review shows what this step sets itself — changeable on „Deine Anwendung“, not here
      settings: () => [setting('buchungen', 'status', policyFixedValue('buchungen', 'status') ?? "anfrage")],

      // the planner's assumptions that first act here — shown once with „Passt“ / „ändern“
      notices: () => [{"assumed": "B-2026-001", "id": "buchungsnummer-format", "question": "Wie soll die Buchungsnummer aufgebaut sein?"}],
    },
  ];

  const submit = useJourneySubmit(servicePort, plan, { draftKey: 'buchung-annehmen', onSuccess: (r) => {
    // EF-51: a created or changed parent record keeps its pair of doors in step (made, closed, reopened)
    for (const [k, rec] of Object.entries(r.records)) {
      const ent = plan.find(s => s.key === k)?.entity;
      if (ent && Object.values(DOOR_PARENTS).some(d => d.entity === ent)) void syncDoorsAfterWrite(ent, rec.id, rec.fields);
    }
  } });

  // A typed field the plan prefills from the picked record (`user:from_pick`),
  // still the person's to change: filled once, only while empty (PV-12)
  const prefillFrom = (pickKey: string, rec: JourneyRecord) => {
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
    { const v = linkedParams.get('anreise'); if (v !== null && isEmptyValue(buchungen.get('anreise'))) (buchungen.set as (k: string, v: unknown) => void)('anreise', coerce(buchungen, 'anreise', v)); }
    { const v = linkedParams.get('abreise'); if (v !== null && isEmptyValue(buchungen.get('abreise'))) (buchungen.set as (k: string, v: unknown) => void)('abreise', coerce(buchungen, 'abreise', v)); }
    { const v = linkedParams.get('anzahl_personen'); if (v !== null && isEmptyValue(buchungen.get('anzahl_personen'))) (buchungen.set as (k: string, v: unknown) => void)('anzahl_personen', coerce(buchungen, 'anzahl_personen', v)); }
    { const v = linkedParams.get('anzahlung_erhalten'); if (v !== null && isEmptyValue(buchungen.get('anzahlung_erhalten'))) (buchungen.set as (k: string, v: unknown) => void)('anzahlung_erhalten', coerce(buchungen, 'anzahlung_erhalten', v)); }
    { const v = linkedParams.get('notizen'); if (v !== null && isEmptyValue(buchungen.get('notizen'))) (buchungen.set as (k: string, v: unknown) => void)('notizen', coerce(buchungen, 'notizen', v)); }
    {
      const cur = forms.buchungen.get('gast');
      const fromLink = linkedParams.get('gast');
      const unnamed = typeof cur === 'string' && cur !== '' && !forms.buchungen.labels[cur] ? cur : null;
      const id = fromLink && isEmptyValue(cur) ? fromLink : unnamed;
      if (id) void servicePort.get('gaeste', id).then(rec => {
        if (!on || !rec) return;
        picks.gast.adopt(rec);
        const name = picks.gast.labelOf(rec.id) ?? rec.id;
        (forms.buchungen.set as (k: string, v: unknown, l?: string) => void)('gast', rec.id, name);
        prefillFrom('gast', rec);
      }).catch(() => undefined);
    }
    {
      const cur = forms.buchungen.get('wohnung');
      const fromLink = linkedParams.get('wohnung');
      const unnamed = typeof cur === 'string' && cur !== '' && !forms.buchungen.labels[cur] ? cur : null;
      const id = fromLink && isEmptyValue(cur) ? fromLink : unnamed;
      if (id) void servicePort.get('wohnungen', id).then(rec => {
        if (!on || !rec) return;
        picks.wohnung.adopt(rec);
        const name = picks.wohnung.labelOf(rec.id) ?? rec.id;
        (forms.buchungen.set as (k: string, v: unknown, l?: string) => void)('wohnung', rec.id, name);
        prefillFrom('wohnung', rec);
      }).catch(() => undefined);
    }
    return () => { on = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once per link
  }, []);

  /** Props for a single-record pick step: {...flow.picks.x.select} {...flow.pick('x')} */
  const pick = (field: BuchungAnnehmenFieldKey) => {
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
  const pickMany = (field: BuchungAnnehmenFieldKey) => {
    const owner = formList.find(f => f.keys.includes(field)) ?? formList[0];
    const search = (picks as Record<string, { labelOf(id: string): string | undefined }>)[field];
    return owner.records(field, id => search?.labelOf(id));
  };
  /** Validate every field the wizard asks in step `n` — for StepNav.onNext. */
  const validateStep = (n: number): boolean =>
    formList.every(f => f.validate(f.keys.filter(k => steps[k] === n)));
  const reset = () => { submit.reset(); formList.forEach(f => f.reset()); };

  return {
    slug: 'buchung-annehmen' as const,
    draftKey: 'buchung-annehmen' as const,    entity: 'buchungen' as const,
    form: buchungen,
    forms, formList, picks, submit, steps,    reviewStep: BUCHUNGANNEHMEN_REVIEW_STEP,
    pick, pickMany, validateStep, reset,    // the door the hook reads through — for what it does not own: availability
    // (useOccupancy(flow.port, …)), a count (useRecordCount(flow.port, …)). A page
    // importing servicePort next to the hook fails gate 3 (fewo 05.10.2026: the
    // gate taught useOccupancy(servicePort, …) and forbade servicePort at once)
    port: servicePort,
  };
}

export type BuchungAnnehmenFlow = ReturnType<typeof useBuchungAnnehmenFlow>;
