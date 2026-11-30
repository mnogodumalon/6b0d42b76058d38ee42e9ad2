/**
 * Buchung bestätigen — 3-Schritt-Wizard.
 * Steps: 1) Offene Anfrage wählen → 2) Anzahlung erhalten ja/nein → 3) Prüfen & bestätigen.
 * Reads: buchungen (nur Status „Anfrage“). Writes: buchungen (status=bestaetigt, anzahlung_erhalten) via useBuchungBestaetigenFlow.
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
import { fieldText, fieldDate } from '@/lib/journey';
import { useBuchungBestaetigenFlow } from '@/lib/journey/flows/BuchungBestaetigen';
import { tx } from '@/i18n';

function shortDate(iso: string | null): string {
  if (!iso) return '?';
  try {
    return format(parseISO(iso), 'dd.MM.yyyy');
  } catch {
    return iso;
  }
}

export default function BuchungBestaetigenPage() {
  const [step, setStep] = useState(1);
  const flow = useBuchungBestaetigenFlow({
    steps: { buchungen: 1, anzahlung_erhalten: 2 },
    items: {
      buchungen: (b, ctx) => ({
        id: b.id,
        title: fieldText(b, 'buchungsnummer') || ctx.ref('gast') || tx('Anfrage'),
        subtitle: tx`${ctx.ref('gast') ?? '—'} · ${ctx.ref('wohnung') ?? '—'} · ${shortDate(fieldDate(b, 'anreise'))} – ${shortDate(fieldDate(b, 'abreise'))}`,
      }),
    },
  });

  return (
    <IntentWizardShell
      title={tx('Buchung bestätigen')}
      currentStep={step}
      onStepChange={setStep}
      forms={flow.formList}
      draftKey={flow.draftKey}
      intro={{
        description: tx('Eine offene Anfrage bestätigen und die Anzahlung vermerken.'),
        needs: [tx('Die offene Anfrage'), tx('Wissen, ob die Anzahlung da ist')],
      }}
    >
      <WizardStep label={tx('Anfrage')} description={tx('Welche offene Anfrage möchtest du bestätigen?')}>
        <EntitySelectStep
          {...flow.picks.buchungen.select}
          {...flow.pick('buchungen')}
          searchPlaceholder={tx('Buchungsnummer suchen …')}
          emptyText={tx('Es gibt keine offene Anfrage, die bestätigt werden kann.')}
        />
      </WizardStep>
      <WizardStep
        label={tx('Anzahlung')}
        description={tx('Ist die Anzahlung für diese Buchung schon eingegangen?')}
        needs={['buchungen']}
      >
        <div className="space-y-4">
          <Bound form={flow.forms.buchungen} name="anzahlung_erhalten" />
          <StepNav
            onBack={() => setStep(1)}
            onNext={() => flow.validateStep(2)}
            nextStepLabel={tx('Prüfen')}
          />
        </div>
      </WizardStep>
      <WizardStep label={tx('Prüfen')}>
        {!flow.submit.done && (
          <SummaryStep
            forms={flow.formList}
            submit={flow.submit}
            items={[{ key: 'neuer_status', label: tx('Neuer Status'), value: tx('Bestätigt') }]}
            whatHappensNext={tx('Die Anfrage wird zur bestätigten Buchung. Danach kannst du die Reinigung einplanen.')}
          />
        )}
      </WizardStep>
      {flow.submit.result && (
        <SuccessStep
          result={flow.submit.result}
          forms={flow.formList}
          submit={flow.submit}
          undo={flow.undo}
          actions={{ copy: false, print: false }}
          next={[
            { label: tx('Reinigung einplanen'), href: '#/intents/reinigung-einplanen' },
            { label: tx('Zum Dashboard'), href: '#/' },
          ]}
        />
      )}
    </IntentWizardShell>
  );
}
