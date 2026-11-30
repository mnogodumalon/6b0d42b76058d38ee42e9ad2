/**
 * Reinigung abhaken — 3-Schritt-Wizard.
 * Steps: 1) Offene Reinigung wählen → 2) Bemerkungen (z. B. Schäden) eintragen → 3) Prüfen & abhaken.
 * Reads: reinigungen (nur offene; Wohnung und Buchung als Namen). Writes: reinigungen (status=erledigt, bemerkungen).
 * Composes: IntentWizardShell, WizardStep, EntitySelectStep, Bound, StepNav, SummaryStep, SuccessStep.
 */
import { useState } from 'react';
import { IntentWizardShell, WizardStep } from '@/components/blocks/IntentWizardShell';
import { EntitySelectStep } from '@/components/blocks/EntitySelectStep';
import { Bound } from '@/components/blocks/Bound';
import { StepNav } from '@/components/blocks/StepNav';
import { SummaryStep } from '@/components/blocks/SummaryStep';
import { SuccessStep } from '@/components/blocks/SuccessStep';
import { fieldDate } from '@/lib/journey';
import { useReinigungAbhakenFlow } from '@/lib/journey/flows/ReinigungAbhaken';
import { tx } from '@/i18n';

export default function ReinigungAbhakenPage() {
  const [step, setStep] = useState(1);
  const flow = useReinigungAbhakenFlow({
    steps: { reinigungen: 1, bemerkungen: 2 },
    items: {
      reinigungen: (r, ctx) => ({
        id: r.id,
        title: ctx.ref('wohnung') ?? tx('Wohnung'),
        subtitle: [fieldDate(r, 'datum'), ctx.ref('buchung')].filter(Boolean).join(' · '),
      }),
    },
  });

  return (
    <IntentWizardShell
      title={tx('Reinigung abhaken')}
      currentStep={step}
      onStepChange={setStep}
      forms={flow.formList}
      draftKey={flow.draftKey}
      intro={{
        description: tx('Eine offene Reinigung als erledigt abhaken und Schäden notieren.'),
        needs: [tx('Die Wohnung, die du gereinigt hast')],
      }}
    >
      <WizardStep label={tx('Reinigung')} description={tx('Welche offene Reinigung hast du erledigt?')}>
        <EntitySelectStep
          {...flow.picks.reinigungen.select}
          {...flow.pick('reinigungen')}
          searchPlaceholder={tx('Wohnung suchen …')}
          emptyText={tx('Es gibt keine offene Reinigung.')}
        />
      </WizardStep>
      <WizardStep
        label={tx('Bemerkungen')}
        description={tx('Schäden oder Auffälligkeiten eintragen — oder leer lassen.')}
        needs={['reinigungen']}
      >
        <div className="space-y-4">
          <Bound
            form={flow.forms.reinigungen}
            name="bemerkungen"
            rows={4}
            hint={tx('z. B. Glas zerbrochen, Fleck auf dem Teppich')}
          />
          <StepNav
            onBack={() => setStep(1)}
            onNext={() => flow.validateStep(2)}
            nextStepLabel={tx('Prüfen')}
          />
        </div>
      </WizardStep>
      <WizardStep label={tx('Prüfen')} description={tx('Alles richtig? Dann haken wir die Reinigung ab.')}>
        {!flow.submit.done && (
          <SummaryStep
            forms={flow.formList}
            submit={flow.submit}
            items={[{ key: 'status', label: tx('Status'), value: tx('Erledigt') }]}
            whatHappensNext={tx('Die Reinigung wird als erledigt markiert.')}
          />
        )}
      </WizardStep>
      {flow.submit.result && (
        <SuccessStep
          result={flow.submit.result}
          forms={flow.formList}
          submit={flow.submit}
          undo={flow.undo}
          next={[
            { label: tx('Weitere Reinigung abhaken'), onClick: () => { flow.reset(); setStep(1); } },
            { label: tx('Reinigung einplanen'), href: '#/intents/reinigung-einplanen' },
            { label: tx('Zum Dashboard'), href: '#/' },
          ]}
        />
      )}
    </IntentWizardShell>
  );
}
