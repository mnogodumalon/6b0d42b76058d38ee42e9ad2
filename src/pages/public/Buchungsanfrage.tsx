import { useEffect, useMemo, useState } from 'react';
import { flushSync } from 'react-dom';
import { PublicShell } from '@/components/PublicShell';
import {
  loadPublicPagesConfig, prepareChallenge,
  type PublicPagesConfig, type PublicPageConfig,
} from '@/lib/publicClient';
import {
  useStepForm, useJourneySubmit, useRecordSearch, useOccupancy,
  fieldText, fieldNumber, fieldLookups, labelOf,
  type JourneyRecord,
} from '@/lib/journey';
import { createPublicPort } from '@/lib/journey/publicPort';
import { IntentWizardShell, type WizardStep } from '@/components/blocks/IntentWizardShell';
import { StepNav } from '@/components/blocks/StepNav';
import { SummaryStep } from '@/components/blocks/SummaryStep';
import { SuccessStep } from '@/components/blocks/SuccessStep';
import { EntitySelectStep } from '@/components/blocks/EntitySelectStep';
import { AvailabilityRangePicker } from '@/components/blocks/AvailabilityRangePicker';
import { Field } from '@/components/blocks/Field';
import { Bound } from '@/components/blocks/Bound';
import { tx } from '@/i18n';

const SLUG = 'buchungsanfrage';

function deDate(iso: string | null | undefined): string {
  if (!iso) return '';
  const [y, m, d] = iso.split('T')[0].split('-');
  return `${d}.${m}.${y}`;
}

export default function Buchungsanfrage() {
  const [cfg, setCfg] = useState<PublicPagesConfig | null>(null);
  const [page, setPage] = useState<PublicPageConfig | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    loadPublicPagesConfig(SLUG).then(c => {
      setCfg(c);
      setPage(c?.pages[SLUG] ?? null);
      setLoading(false);
    });
  }, []);

  if (loading || !cfg || !page) {
    return <PublicShell loading={loading} unavailable={!loading} />;
  }
  return <Wizard cfg={cfg} page={page} />;
}

function Wizard({ cfg, page }: { cfg: PublicPagesConfig; page: PublicPageConfig }) {
  const port = useMemo(() => createPublicPort(cfg, page), [cfg, page]);
  const [step, setStep] = useState(1);

  const buchung = useStepForm('buchungen', {
    fields: ['wohnung', 'gast', 'anreise', 'abreise', 'anzahl_personen', 'notizen'],
    required: { wohnung: true, gast: false, anreise: true, abreise: true, anzahl_personen: true, notizen: false },
    steps: { wohnung: 1, anreise: 2, abreise: 2, anzahl_personen: 2, notizen: 2 },
    autoComplete: true,
  });
  const gast = useStepForm('gaeste', {
    fields: ['vorname', 'nachname', 'email', 'telefon', 'strasse', 'hausnummer', 'plz', 'ort', 'land'],
    required: { vorname: true, nachname: true, email: true, telefon: false, strasse: false, hausnummer: false, plz: false, ort: false, land: false },
    steps: { vorname: 3, nachname: 3, email: 3, telefon: 3, strasse: 3, hausnummer: 3, plz: 3, ort: 3, land: 3 },
    autoComplete: true,
  });

  const wohnungId = (buchung.get('wohnung') as string | null) ?? null;

  const search = useRecordSearch(port, 'wohnungen', {
    searchFields: ['name', 'beschreibung'],
    toItem: (r: JourneyRecord) => {
      const preis = fieldNumber(r, 'grundpreis_nacht');
      const plaetze = fieldNumber(r, 'schlafplaetze');
      const qm = fieldNumber(r, 'quadratmeter');
      const foto = fieldText(r, 'foto');
      const ausst = fieldLookups(r, 'ausstattung').map(a => a.label).join(', ');
      return {
        id: r.id,
        title: fieldText(r, 'name'),
        subtitle: [fieldText(r, 'beschreibung'), ausst].filter(Boolean).join(' · ') || undefined,
        stats: [
          ...(plaetze != null ? [{ label: tx('Schlafplätze'), value: plaetze }] : []),
          ...(qm != null ? [{ label: tx('m²'), value: qm }] : []),
          ...(preis != null ? [{ label: tx('pro Nacht (€)'), value: preis }] : []),
        ],
        icon: foto ? <img src={foto} alt="" className="h-12 w-12 rounded-md object-cover" /> : undefined,
      };
    },
  });

  const occupancy = useOccupancy(port, 'buchungen', { resource: wohnungId });
  const stay = buchung.range('anreise', 'abreise', { blocked: occupancy.blocked });
  const chosen = wohnungId ? search.recordOf(wohnungId) : undefined;
  const plaetze = chosen ? fieldNumber(chosen, 'schlafplaetze') : null;

  const submit = useJourneySubmit(
    port,
    [
      { key: 'gast', entity: 'gaeste', form: gast },
      { key: 'buchung', entity: 'buchungen', form: buchung, primary: true, needs: ['gast'], link: { gast: 'gast' } },
    ],
    { draftKey: SLUG },
  );

  const steps: WizardStep[] = [
    { label: tx('Wohnung'), heading: tx('Wohnung wählen') },
    { label: tx('Zeitraum'), heading: tx('Reisezeitraum und Personen'), description: tx('Belegte Nächte sind markiert und nicht wählbar.') },
    { label: tx('Kontakt'), heading: tx('Deine Kontaktdaten') },
    { label: tx('Prüfen'), heading: tx('Alles richtig?') },
  ];

  const formList = [buchung, gast];

  if (submit.result) {
    return (
      <PublicShell title={tx('Buchungsanfrage')}>
        <div data-journey-success="">
          <SuccessStep
            result={submit.result}
            forms={formList}
            title={tx('Anfrage gesendet')}
            whatHappensNext={tx('Wir prüfen deine Anfrage und melden uns per E-Mail bei dir.')}
            submit={submit}
            restartLabel={tx('Weitere Anfrage')}
          />
        </div>
      </PublicShell>
    );
  }

  return (
    <PublicShell title={tx('Buchungsanfrage')} description={tx('Wähle eine Wohnung, deinen Zeitraum und sende uns deine Anfrage.')} wide>
      <div onFocusCapture={() => prepareChallenge(cfg, page, 'POST', `/apps/${page.endpoints?.find(e => e.op === 'create')?.app_id ?? ''}/records`)}>
        <IntentWizardShell steps={steps} currentStep={step} onStepChange={setStep} back={false} forms={formList} draftKey={SLUG}>
          {step === 1 && (
            <>
              <Field form={buchung} name="wohnung">
              <EntitySelectStep
                {...search.select}
                {...buchung.record('wohnung')}
                avatar="none"
                columns={1}
                onSelect={id => {
                  buchung.set('wohnung', id, search.labelOf(id) ?? '');
                }}
                selectedId={wohnungId}
                searchPlaceholder={tx('Wohnung suchen')}
                emptyText={tx('Zurzeit sind keine Wohnungen verfügbar.')}
              />
              </Field>
              <StepNav hideBack onNext={() => buchung.validate(['wohnung'])} nextStepLabel={tx('Zeitraum')} />
            </>
          )}
          {step === 2 && (
            <>
              <div className="space-y-5">
                <AvailabilityRangePicker {...stay} onChange={next => flushSync(() => stay.onChange(next))} />
                {occupancy.blocked.length > 0 && (
                  <div className="rounded-lg border border-border p-3 text-sm">
                    <p className="font-medium">{tx('Bereits belegt')}</p>
                    <ul className="mt-1 space-y-0.5 text-muted-foreground">
                      {occupancy.blocked.map((b, i) => (
                        <li key={`${b.start}-${i}`}>{deDate(b.start)} – {deDate(b.end)}</li>
                      ))}
                    </ul>
                  </div>
                )}
                <Bound form={buchung} name="anzahl_personen" hint={plaetze != null ? tx`Diese Wohnung hat ${plaetze} Schlafplätze.` : undefined} />
                <Bound form={buchung} name="notizen" />
              </div>
              <StepNav
                onBack={() => setStep(1)}
                nextStepLabel={tx('Kontakt')}
                onNext={() => {
                  if (!buchung.validate(['anreise', 'abreise', 'anzahl_personen'])) return false;
                  const n = Number(buchung.get('anzahl_personen'));
                  if (plaetze != null && n > plaetze) {
                    return tx`Die Wohnung hat nur ${plaetze} Schlafplätze.`;
                  }
                  return true;
                }}
              />
            </>
          )}
          {step === 3 && (
            <>
              <div className="grid gap-4 sm:grid-cols-2">
                <Bound form={gast} name="vorname" />
                <Bound form={gast} name="nachname" />
                <Bound form={gast} name="email" className="sm:col-span-2" />
                <Bound form={gast} name="telefon" className="sm:col-span-2" />
                <Bound form={gast} name="strasse" />
                <Bound form={gast} name="hausnummer" />
                <Bound form={gast} name="plz" />
                <Bound form={gast} name="ort" />
                <Bound form={gast} name="land" className="sm:col-span-2" />
              </div>
              <StepNav onBack={() => setStep(2)} nextStepLabel={tx('Prüfen')} onNext={() => gast.validate(['vorname', 'nachname', 'email'])} />
            </>
          )}
          {step === 4 && (
            <SummaryStep
              forms={formList}
              submit={submit}
              whatHappensNext={tx('Wir prüfen deine Anfrage und melden uns per E-Mail bei dir. Den Gesamtpreis berechnen wir für dich.')}
              confirmLabel={tx('Anfrage senden')}
            />
          )}
        </IntentWizardShell>
      </div>
    </PublicShell>
  );
}
