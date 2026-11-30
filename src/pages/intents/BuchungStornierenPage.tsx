/**
 * Buchung stornieren — 3-Schritt-Wizard.
 * Steps: 1) Anfrage oder bestätigte Buchung wählen → 2) Grund in den Notizen festhalten → 3) Prüfen & stornieren.
 * Reads: buchungen (nur Status anfrage / bestätigt). Writes: buchungen (status = storniert, notizen) via useBuchungStornierenFlow.
 * Composes: IntentWizardShell, EntitySelectStep, Bound, StepNav, SummaryStep, SuccessStep.
 */
import { useState } from 'react';
import { format, parseISO } from 'date-fns';
import { IntentWizardShell, WizardStep } from '@/components/blocks/IntentWizardShell';
import { EntitySelectStep } from '@/components/blocks/EntitySelectStep';
import { Bound } from '@/components/blocks/Bound';
import { StepNav } from '@/components/blocks/StepNav';
import { SummaryStep } from '@/components/blocks/SummaryStep';
import { SuccessStep } from '@/components/blocks/SuccessStep';
import { fieldDate, fieldLookup, fieldText } from '@/lib/journey';
import { useBuchungStornierenFlow } from '@/lib/journey/flows/BuchungStornieren';
import { tx } from '@/i18n';

function day(iso: string | null): string {
  if (!iso) return '?';
  try {
    return format(parseISO(iso), 'dd.MM.yyyy');
  } catch {
    return iso;
  }
}

export default function BuchungStornierenPage() {
  const [step, setStep] = useState(1);
  const flow = useBuchungStornierenFlow({
    steps: { buchungen: 1, notizen: 2 },
    items: {
      buchungen: (b, ctx) => ({
        id: b.id,
        title: `${fieldText(b, 'buchungsnummer') || tx('Ohne Nummer')} · ${ctx.ref('gast') ?? tx('Ohne Gast')}`,
        subtitle: `${ctx.ref('wohnung') ?? ''} · ${day(fieldDate(b, 'anreise'))} – ${day(fieldDate(b, 'abreise'))}`,
        status: fieldLookup(b, 'status') ?? undefined,
      }),
    },
    where: {
      buchungen: r => {
        const key = fieldLookup(r, 'status')?.key;
        return key === 'anfrage' || key === 'bestaetigt';
      },
    },
  });

  return (
    <IntentWizardShell
      title={tx('Buchung stornieren')}
      currentStep={step}
      onStepChange={setStep}
      forms={flow.formList}
      draftKey={flow.draftKey}
      intro={{ description: tx('Eine Anfrage oder bestätigte Buchung stornieren und den Grund festhalten.'), needs: [tx('Buchungsnummer oder Name des Gasts')] }}
    >
      <WizardStep label={tx('Buchung')} description={tx('Welche Anfrage oder bestätigte Buchung soll storniert werden?')}>
        <EntitySelectStep
          {...flow.picks.buchungen.select}
          {...flow.pick('buchungen')}
          searchPlaceholder={tx('Buchungsnummer suchen …')}
          emptyText={tx('Es gibt keine Anfrage und keine bestätigte Buchung, die sich stornieren lässt.')}
        />
      </WizardStep>
      <WizardStep label={tx('Grund')} description={tx('Halte in den Notizen fest, warum die Buchung storniert wird.')} needs={['buchungen']}>
        <div className="space-y-4">
          <Bound form={flow.forms.buchungen} name="notizen" rows={4} hint={tx('z. B. Gast hat abgesagt')} />
          <StepNav onBack={() => setStep(1)} onNext={() => flow.validateStep(2)} nextStepLabel={tx('Prüfen')} />
        </div>
      </WizardStep>
      <WizardStep label={tx('Stornieren')}>
        {!flow.submit.done && (
          <SummaryStep
            forms={flow.formList}
            submit={flow.submit}
            items={[{ key: 'status', label: tx('Neuer Status'), value: tx('Storniert') }]}
            confirmLabel={tx('Jetzt stornieren')}
            whatHappensNext={tx('Die Buchung wird als storniert markiert. Du kannst die Stornierung danach zurücknehmen.')}
          />
        )}
      </WizardStep>
      {flow.submit.result && (
        <SuccessStep
          result={flow.submit.result}
          forms={flow.formList}
          submit={flow.submit}
          undo={flow.undo}
          whatHappensNext={tx('Die Wohnung ist für diesen Zeitraum wieder frei.')}
          next={[
            { label: tx('Weitere Buchung stornieren'), onClick: () => { flow.reset(); setStep(1); } },
            { label: tx('Buchung annehmen'), href: '#/intents/buchung-annehmen' },
            { label: tx('Zum Dashboard'), href: '#/' },
          ]}
        />
      )}
    </IntentWizardShell>
  );
}
