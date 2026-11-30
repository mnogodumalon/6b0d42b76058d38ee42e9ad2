/**
 * Buchung annehmen — 5-Schritt-Wizard.
 * Steps: 1) Gast wählen → 2) Wohnung wählen → 3) Zeitraum & Personen → 4) Anzahlung & Notizen → 5) Prüfen & anlegen.
 * Reads: gaeste, wohnungen, buchungen (Belegung via useOccupancy). Writes: buchungen (Status „Anfrage“; Nummer und Gesamtpreis setzt das System).
 * Composes: IntentWizardShell, EntitySelectStep, AvailabilityRangePicker, Bound, StepNav, SummaryStep, SuccessStep.
 */
import { useState } from 'react';
import { IntentWizardShell, WizardStep } from '@/components/blocks/IntentWizardShell';
import { EntitySelectStep } from '@/components/blocks/EntitySelectStep';
import { AvailabilityRangePicker } from '@/components/blocks/AvailabilityRangePicker';
import { Bound } from '@/components/blocks/Bound';
import { StepNav } from '@/components/blocks/StepNav';
import { SummaryStep } from '@/components/blocks/SummaryStep';
import { SuccessStep } from '@/components/blocks/SuccessStep';
import { fieldText, fieldNumber, useOccupancy } from '@/lib/journey';
import { useBuchungAnnehmenFlow } from '@/lib/journey/flows/BuchungAnnehmen';
import { tx } from '@/i18n';

export default function BuchungAnnehmenPage() {
  const [step, setStep] = useState(1);
  const flow = useBuchungAnnehmenFlow({
    steps: { gast: 1, wohnung: 2, anreise: 3, abreise: 3, anzahl_personen: 3, anzahlung_erhalten: 4, notizen: 4 },
    items: {
      gast: g => ({
        id: g.id,
        title: `${fieldText(g, 'vorname')} ${fieldText(g, 'nachname')}`.trim(),
        subtitle: fieldText(g, 'email'),
      }),
      wohnung: w => ({
        id: w.id,
        title: fieldText(w, 'name'),
        subtitle: tx`${fieldNumber(w, 'schlafplaetze') ?? '?'} Schlafplätze · ${fieldNumber(w, 'grundpreis_nacht') ?? '?'} € pro Nacht`,
      }),
    },
  });
  const form = flow.forms.buchungen;
  const belegung = useOccupancy(flow.port, 'buchungen', { resource: form.get('wohnung') as string | null });

  return (
    <IntentWizardShell
      title={tx('Buchung annehmen')}
      currentStep={step}
      onStepChange={setStep}
      forms={flow.formList}
      draftKey={flow.draftKey}
      intro={{
        description: tx('Eine neue Buchung für einen Gast anlegen.'),
        needs: [tx('Name des Gasts'), tx('Wunsch-Wohnung'), tx('Anreise und Abreise')],
      }}
    >
      <WizardStep label={tx('Gast')} description={tx('Wähle den Gast, für den du die Buchung anlegst.')}>
        <EntitySelectStep
          {...flow.picks.gast.select}
          {...flow.pick('gast')}
          searchPlaceholder={tx('Name oder E-Mail …')}
        />
      </WizardStep>

      <WizardStep label={tx('Wohnung')} description={tx('Welche Wohnung soll gebucht werden?')}>
        <EntitySelectStep
          {...flow.picks.wohnung.select}
          {...flow.pick('wohnung')}
          searchPlaceholder={tx('Name der Wohnung …')}
        />
      </WizardStep>

      <WizardStep label={tx('Zeitraum')} description={tx('An- und Abreise wählen — belegte Nächte sind ausgegraut.')} needs={['wohnung']}>
        <div className="space-y-4">
          <div id={form.fieldId('anreise')} tabIndex={-1} className="space-y-2 outline-none">
            <AvailabilityRangePicker {...form.range('anreise', 'abreise', { blocked: belegung.blocked })} />
            {(form.error('anreise') ?? form.error('abreise')) && (
              <p className="text-xs text-destructive" role="alert">{form.error('anreise') ?? form.error('abreise')}</p>
            )}
          </div>
          <Bound form={form} name="abreise" />
          <Bound form={form} name="anzahl_personen" />
          <StepNav
            onBack={() => setStep(2)}
            onNext={() => flow.validateStep(3)}
            nextStepLabel={tx('Anzahlung')}
          />
        </div>
      </WizardStep>

      <WizardStep label={tx('Anzahlung')} description={tx('Anzahlung und Notizen kannst du optional festhalten.')}>
        <div className="space-y-4">
          <Bound form={form} name="anzahlung_erhalten" />
          <Bound form={form} name="notizen" rows={3} />
          <StepNav
            onBack={() => setStep(3)}
            onNext={() => flow.validateStep(4)}
            nextStepLabel={tx('Prüfen')}
          />
        </div>
      </WizardStep>

      <WizardStep label={tx('Prüfen')}>
        {!flow.submit.done && (
          <SummaryStep
            forms={flow.formList}
            submit={flow.submit}
            items={[{ key: 'status', label: tx('Status'), value: tx('Anfrage') }]}
            whatHappensNext={tx('Buchungsnummer und Gesamtpreis vergibt das System.')}
          />
        )}
      </WizardStep>

      {flow.submit.result && (
        <SuccessStep
          result={flow.submit.result}
          forms={flow.formList}
          submit={flow.submit}
          whatHappensNext={tx('Die Buchung ist als Anfrage angelegt und kann jetzt bestätigt werden.')}
          next={[
            { label: tx('Buchung bestätigen'), href: '#/intents/buchung-bestaetigen' },
            { label: tx('Zum Dashboard'), href: '#/' },
          ]}
        />
      )}
    </IntentWizardShell>
  );
}
