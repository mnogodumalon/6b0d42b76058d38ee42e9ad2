/**
 * Reinigung einplanen — 4-Schritt-Wizard + Prüfen.
 * Steps: 1) Bestätigte Buchung wählen → 2) Reinigungskraft wählen → 3) Datum prüfen (vorbelegt mit Abreise) → 4) Bemerkungen → Prüfen & anlegen.
 * Reads: buchungen, wohnungen, mitarbeiter. Writes: reinigungen (status offen).
 * Composes: IntentWizardShell, EntitySelectStep, Bound, StepNav, SummaryStep, SuccessStep.
 */
import { useState } from 'react';
import { IntentWizardShell, WizardStep } from '@/components/blocks/IntentWizardShell';
import { EntitySelectStep } from '@/components/blocks/EntitySelectStep';
import { Bound } from '@/components/blocks/Bound';
import { StepNav } from '@/components/blocks/StepNav';
import { SummaryStep } from '@/components/blocks/SummaryStep';
import { SuccessStep } from '@/components/blocks/SuccessStep';
import { fieldText, fieldDate, fieldLookup, fieldRef } from '@/lib/journey';
import { useReinigungEinplanenFlow } from '@/lib/journey/flows/ReinigungEinplanen';
import { tx } from '@/i18n';

export default function ReinigungEinplanenPage() {
  const [step, setStep] = useState(1);
  const flow = useReinigungEinplanenFlow({
    steps: { buchung: 1, wohnung: 1, reinigungskraft: 2, datum: 3, bemerkungen: 4 },
    items: {
      buchung: (b, ctx) => ({
        id: b.id,
        title: fieldText(b, 'buchungsnummer') || tx('Buchung ohne Nummer'),
        subtitle: tx`${ctx.ref('wohnung') ?? ''} — Abreise ${fieldDate(b, 'abreise') ?? '?'}`,
      }),
      reinigungskraft: m => ({
        id: m.id,
        title: [fieldText(m, 'vorname'), fieldText(m, 'nachname')].filter(Boolean).join(' ') || tx('Ohne Namen'),
        subtitle: fieldLookup(m, 'rolle')?.label ?? '',
      }),
    },
  });

  const form = flow.forms.reinigungen;
  const buchungPick = flow.pick('buchung');

  // The apartment follows the booking — no extra question for the user.
  const onBuchung = (id: string) => {
    buchungPick.onSelect(id);
    const rec = flow.picks.buchung.recordOf(id);
    const wohnungId = rec ? fieldRef(rec, 'wohnung') : null;
    if (rec && wohnungId) {
      form.set('wohnung', wohnungId, flow.picks.buchung.refLabel(rec, 'wohnung') ?? flow.picks.wohnung.labelOf(wohnungId) ?? '');
    }
  };

  return (
    <IntentWizardShell
      title={tx('Reinigung einplanen')}
      currentStep={step}
      onStepChange={setStep}
      forms={flow.formList}
      draftKey={flow.draftKey}
      intro={{
        description: tx('Plane die Endreinigung am Abreisetag und weise eine Reinigungskraft zu.'),
        needs: [tx('Eine bestätigte Buchung'), tx('Eine Reinigungskraft')],
      }}
    >
      <WizardStep label={tx('Buchung')} description={tx('Für welche bestätigte Buchung soll gereinigt werden?')}>
        <EntitySelectStep
          {...flow.picks.buchung.select}
          {...buchungPick}
          onSelect={onBuchung}
          searchPlaceholder={tx('Buchungsnummer suchen …')}
          emptyText={tx('Es gibt keine bestätigte Buchung. Bestätige zuerst eine Buchung.')}
        />
      </WizardStep>
      <WizardStep label={tx('Reinigungskraft')} description={tx('Wer übernimmt die Reinigung? Am besten wählst du jemanden mit der Rolle „Reinigung“.')}>
        <EntitySelectStep
          {...flow.picks.reinigungskraft.select}
          {...flow.pick('reinigungskraft')}
          searchPlaceholder={tx('Name suchen …')}
          emptyText={tx('Es ist noch kein Mitarbeiter vorhanden.')}
        />
      </WizardStep>
      <WizardStep label={tx('Datum')} description={tx('Der Abreisetag ist vorbelegt — ändere ihn, falls nötig.')} needs={['buchung', 'reinigungskraft']}>
        <div className="space-y-4">
          <Bound form={form} name="datum" />
          <StepNav onBack={() => setStep(2)} onNext={() => flow.validateStep(3)} nextStepLabel={tx('Bemerkungen')} />
        </div>
      </WizardStep>
      <WizardStep label={tx('Bemerkungen')} description={tx('Hinweise für die Reinigungskraft — optional.')} needs={['datum']}>
        <div className="space-y-4">
          <Bound form={form} name="bemerkungen" rows={3} />
          <StepNav onBack={() => setStep(3)} onNext={() => flow.validateStep(4)} nextStepLabel={tx('Prüfen')} />
        </div>
      </WizardStep>
      <WizardStep label={tx('Prüfen')}>
        {!flow.submit.done && (
          <SummaryStep
            forms={flow.formList}
            submit={flow.submit}
            items={[{ key: 'status', label: tx('Status'), value: tx('Offen') }]}
            whatHappensNext={tx('Die Reinigung steht danach als offen im Plan und kann später abgehakt werden.')}
          />
        )}
      </WizardStep>
      {flow.submit.result && (
        <SuccessStep
          result={flow.submit.result}
          forms={flow.formList}
          submit={flow.submit}
          next={[
            { label: tx('Reinigung abhaken'), href: '#/intents/reinigung-abhaken' },
            { label: tx('Zum Dashboard'), href: '#/' },
          ]}
          whatHappensNext={tx('Ist die Reinigung erledigt, hakst du sie im Ablauf „Reinigung abhaken“ ab.')}
        />
      )}
    </IntentWizardShell>
  );
}
