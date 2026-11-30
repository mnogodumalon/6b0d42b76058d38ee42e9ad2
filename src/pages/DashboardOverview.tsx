import { useMemo, useState } from 'react';
import { addDays, endOfMonth, format, parseISO, startOfMonth } from 'date-fns';
import { IconCalendarPlus, IconInbox, IconSparkles } from '@tabler/icons-react';
import type { DashboardData } from '@/hooks/useDashboardData';
import { useEntityCrud } from '@/components/EntityCrud';
import { flowActionFor, countOf } from '@/config/plan';
import { lookupKey, formatDate } from '@/lib/formatters';
import { extractRecordId } from '@/services/livingAppsService';
import { dateFnsLocale, tx, appLabel } from '@/i18n';
import { gruss, namen, useClock } from '@/lib/polish';
import { Button } from '@/components/ui/button';
import { DashboardGrid } from '@/components/DashboardGrid';
import { HeroBanner } from '@/components/HeroBanner';
import { StatStrip, StatStripItem } from '@/components/StatCard';
import { WorkList } from '@/components/WorkList';
import {
  ResourceTimeline,
  type ResourceEvent,
  type ResourceGroup,
  type ResourceTone,
} from '@/components/widgets/ResourceTimeline';
import type { EnrichedBuchungen } from '@/types/enriched';

type Focus = 'anreise' | 'abreise' | 'anzahlung' | null;

// Belegung je Wohnung = ResourceTimeline (Wohnungen als Zeilen, Buchungen als Balken);
// Hero = offene Anfragen; Layout: wide + StatStrip, Band: Anreisen/Abreisen + Reinigungen.
export default function DashboardOverview({ data }: { data: DashboardData }) {
  const { wohnungen, buchungen } = data;
  const crud = useEntityCrud(data, {
    footer: (top) => {
      if (top.type === 'buchungen') {
        const go = lookupKey(top.record.fields.status) === 'anfrage'
          ? flowActionFor('buchungen', 'status', top.record.record_id, 'bestaetigt')
          : null;
        return go ? { label: tx('Buchung bestätigen'), onClick: go } : undefined;
      }
      if (top.type === 'reinigungen') {
        const go = lookupKey(top.record.fields.status) === 'offen'
          ? flowActionFor('reinigungen', 'status', top.record.record_id, 'erledigt')
          : null;
        return go ? { label: tx('Reinigung abhaken'), onClick: go } : undefined;
      }
      return undefined;
    },
  });
  const enrichedBuchungen = crud.enriched.buchungen;
  const enrichedReinigungen = crud.enriched.reinigungen;

  const clock = useClock();
  const [focus, setFocus] = useState<Focus>(null);
  const today = format(clock, 'yyyy-MM-dd');
  const in7 = format(addDays(clock, 7), 'yyyy-MM-dd');

  // Stornierte Buchungen sind ausgeblendet
  const aktiv = useMemo(
    () => enrichedBuchungen.filter(b => lookupKey(b.fields.status) !== 'storniert'),
    [enrichedBuchungen],
  );
  const anfragen = useMemo(
    () => aktiv.filter(b => lookupKey(b.fields.status) === 'anfrage')
      .sort((a, b) => (a.fields.anreise ?? '').localeCompare(b.fields.anreise ?? '')),
    [aktiv],
  );
  const anreisen = useMemo(
    () => aktiv.filter(b => lookupKey(b.fields.status) === 'bestaetigt'
      && !!b.fields.anreise && b.fields.anreise >= today && b.fields.anreise <= in7)
      .sort((a, b) => (a.fields.anreise ?? '').localeCompare(b.fields.anreise ?? '')),
    [aktiv, today, in7],
  );
  const abreisen = useMemo(
    () => aktiv.filter(b => ['bestaetigt', 'eingecheckt'].includes(lookupKey(b.fields.status) ?? '')
      && !!b.fields.abreise && b.fields.abreise >= today && b.fields.abreise <= in7)
      .sort((a, b) => (a.fields.abreise ?? '').localeCompare(b.fields.abreise ?? '')),
    [aktiv, today, in7],
  );
  const ohneAnzahlung = useMemo(
    () => aktiv.filter(b => ['bestaetigt', 'eingecheckt'].includes(lookupKey(b.fields.status) ?? '')
      && !b.fields.anzahlung_erhalten)
      .sort((a, b) => (a.fields.anreise ?? '').localeCompare(b.fields.anreise ?? '')),
    [aktiv],
  );
  const offeneReinigungen = useMemo(
    () => enrichedReinigungen.filter(r => lookupKey(r.fields.status) === 'offen')
      .sort((a, b) => (a.fields.datum ?? '').localeCompare(b.fields.datum ?? '')),
    [enrichedReinigungen],
  );

  const rawBuchung = (id: string) => buchungen.find(b => b.record_id === id);
  const openBuchung = (id: string) => { const r = rawBuchung(id); if (r) crud.buchungen.openDetail(r); };

  // ---- Belegung ----
  const groups = useMemo<ResourceGroup[]>(
    () => wohnungen.map(w => ({ key: w.record_id, label: w.fields.name ?? w.record_id })),
    [wohnungen],
  );
  const toneFor = (b: EnrichedBuchungen): ResourceTone => {
    const k = lookupKey(b.fields.status);
    if (k === 'anfrage') return 'warning';
    if (k === 'eingecheckt') return 'success';
    if (k === 'ausgecheckt') return 'default';
    return 'primary';
  };
  const events = useMemo<ResourceEvent[]>(
    () => aktiv.filter(b => !!b.fields.anreise && !!extractRecordId(b.fields.wohnung)).map(b => ({
      id: `buchung:${b.record_id}`,
      start: b.fields.anreise!,
      end: b.fields.abreise,
      allDay: true,
      title: b.gastName || b.fields.buchungsnummer || '',
      subtitle: b.fields.buchungsnummer,
      tone: toneFor(b),
      group: extractRecordId(b.fields.wohnung) ?? '',
    })),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [aktiv],
  );
  const auslastung = useMemo(() => {
    const start = startOfMonth(clock);
    const end = endOfMonth(clock);
    const days: string[] = [];
    for (let d = new Date(start); d <= end; d = addDays(d, 1)) days.push(format(d, 'yyyy-MM-dd'));
    const m = new Map<string, number>();
    for (const b of aktiv) {
      const wid = extractRecordId(b.fields.wohnung);
      if (!wid || !b.fields.anreise || !b.fields.abreise) continue;
      const n = days.filter(d => d >= b.fields.anreise!.slice(0, 10) && d < b.fields.abreise!.slice(0, 10)).length;
      m.set(wid, (m.get(wid) ?? 0) + n);
    }
    const pct = new Map<string, number>();
    m.forEach((n, k) => pct.set(k, Math.min(100, Math.round((n / days.length) * 100))));
    return pct;
  }, [aktiv, clock]);

  // ---- Kontextzeile ----
  const dFmt = (s?: string) => (s ? format(parseISO(s), 'EEE, d. MMM', { locale: dateFnsLocale() }) : '');
  const anreiseHeute = aktiv.filter(b => b.fields.anreise === today && lookupKey(b.fields.status) !== 'anfrage');
  const abreiseHeute = aktiv.filter(b => b.fields.abreise === today);
  let kontext: string;
  if (anreiseHeute.length > 0 && abreiseHeute.length > 0) {
    kontext = tx`Heute reisen ${namen(anreiseHeute.map(b => b.gastName))} an — ${namen(abreiseHeute.map(b => b.gastName))} reist ab.`;
  } else if (anreiseHeute.length > 0) {
    kontext = tx`Heute reist ${namen(anreiseHeute.map(b => b.gastName))} an.`;
  } else if (abreiseHeute.length > 0) {
    kontext = tx`Heute reist ${namen(abreiseHeute.map(b => b.gastName))} ab.`;
  } else if (anreisen.length > 0) {
    kontext = tx`Nächste Anreise: ${anreisen[0].gastName} (${anreisen[0].wohnungName}) am ${dFmt(anreisen[0].fields.anreise)}.`;
  } else {
    kontext = tx`Keine Anreisen in den nächsten Tagen — ${countOf('wohnungen', wohnungen.length, appLabel('wohnungen'))} im Haus.`;
  }

  // ---- Listen ----
  const focusList: EnrichedBuchungen[] =
    focus === 'anreise' ? anreisen
      : focus === 'abreise' ? abreisen
        : focus === 'anzahlung' ? ohneAnzahlung
          : [...anreisen, ...abreisen].sort((a, b) =>
            (lookupKey(a.fields.status) === 'bestaetigt' && a.fields.anreise ? a.fields.anreise : a.fields.abreise ?? '')
              .localeCompare(lookupKey(b.fields.status) === 'bestaetigt' && b.fields.anreise ? b.fields.anreise : b.fields.abreise ?? ''));
  const listTitle =
    focus === 'anzahlung' ? tx('Ohne Anzahlung')
      : focus === 'anreise' ? tx('Anreisen der nächsten Tage')
        : focus === 'abreise' ? tx('Abreisen der nächsten Tage')
          : tx('Anreisen & Abreisen');

  const erste = anfragen[0];
  const heroAction = erste
    ? (flowActionFor('buchungen', 'status', erste.record_id, 'bestaetigt') ?? (() => openBuchung(erste.record_id)))
    : undefined;

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-2xl font-semibold tracking-tight">{gruss(clock)}</h1>
          <p className="text-sm text-muted-foreground mt-1">{kontext}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button asChild>
            <a href="#/intents/buchung-annehmen">
              <IconCalendarPlus size={16} className="shrink-0" />
              {tx('Buchung annehmen')}
            </a>
          </Button>
          <Button asChild variant="outline">
            <a href="#/intents/reinigung-einplanen">
              <IconSparkles size={16} className="shrink-0" />
              {tx('Reinigung einplanen')}
            </a>
          </Button>
        </div>
      </div>

      <DashboardGrid
        variant="wide"
        hero={erste && (
          <HeroBanner
            icon={<IconInbox size={18} />}
            action={{ label: tx('Jetzt bestätigen'), onClick: heroAction! }}
          >
            {anfragen.length === 1
              ? <><b>{erste.gastName}</b> {tx`wartet auf Bestätigung — ${erste.wohnungName}, Anreise ${formatDate(erste.fields.anreise)}.`}</>
              : <><b>{namen(anfragen.map(b => b.gastName))}</b> {tx`warten auf Bestätigung — als Erste ${erste.gastName} (${erste.wohnungName}, Anreise ${formatDate(erste.fields.anreise)}).`}</>}
          </HeroBanner>
        )}
        kpis={(
          <StatStrip>
            <StatStripItem
              title={tx('Anreisen (7 Tage)')}
              value={anreisen.length}
              onClick={() => setFocus(f => (f === 'anreise' ? null : 'anreise'))}
              active={focus === 'anreise'}
            />
            <StatStripItem
              title={tx('Abreisen (7 Tage)')}
              value={abreisen.length}
              onClick={() => setFocus(f => (f === 'abreise' ? null : 'abreise'))}
              active={focus === 'abreise'}
            />
            <StatStripItem
              title={tx('Ohne Anzahlung')}
              value={ohneAnzahlung.length}
              tone={ohneAnzahlung.length > 0 ? 'warning' : 'default'}
              onClick={() => setFocus(f => (f === 'anzahlung' ? null : 'anzahlung'))}
              active={focus === 'anzahlung'}
            />
          </StatStrip>
        )}
        primary={(
          <ResourceTimeline
            events={events}
            groups={groups}
            axis="day"
            defaultRange="2weeks"
            locale={dateFnsLocale()}
            onEventClick={ev => openBuchung(ev.id.split(':')[1] ?? '')}
            renderGroupHeader={group => (
              <div className="flex w-full items-center justify-between gap-2 min-w-0">
                <span className="truncate text-sm font-medium text-foreground">{group.label}</span>
                <span className="shrink-0 rounded-full bg-secondary px-1.5 py-0.5 text-[11px] font-semibold text-primary tabular-nums">
                  {auslastung.get(group.key) ?? 0}%
                </span>
              </div>
            )}
          />
        )}
        aside={(
          <>
            <WorkList
              title={listTitle}
              items={focusList.map(b => {
                const isAnreise = focus === 'anzahlung'
                  ? true
                  : focus === 'abreise' ? false
                    : lookupKey(b.fields.status) === 'bestaetigt' && !!b.fields.anreise && b.fields.anreise >= today && b.fields.anreise <= in7;
                const date = focus === 'anzahlung' || isAnreise ? b.fields.anreise : b.fields.abreise;
                const go = focus === 'anzahlung' ? flowActionFor('buchungen', 'anzahlung_erhalten', b.record_id) : null;
                return {
                  id: b.record_id,
                  title: `${b.gastName} · ${b.wohnungName}`,
                  secondLine: focus === 'anzahlung'
                    ? <><span className="font-medium text-amber-600">{tx('Anzahlung fehlt')}</span><span className="text-muted-foreground"> · {tx('Anreise')} {formatDate(date)}</span></>
                    : <><span className="font-medium text-foreground">{isAnreise ? tx('Anreise') : tx('Abreise')}</span><span className="text-muted-foreground"> · {formatDate(date)}</span></>,
                  action: go ? { label: tx('Prüfen'), onClick: go } : undefined,
                };
              })}
              onItemClick={openBuchung}
              max={6}
              empty={{ text: tx('Keine Anreisen oder Abreisen in den nächsten 7 Tagen.') }}
            />
            <WorkList
              title={tx('Offene Reinigungen')}
              items={offeneReinigungen.map(r => {
                const ueberfaellig = !!r.fields.datum && r.fields.datum.slice(0, 10) < today;
                const go = flowActionFor('reinigungen', 'status', r.record_id, 'erledigt');
                return {
                  id: r.record_id,
                  title: r.wohnungName || r.buchungName,
                  secondLine: (
                    <>
                      <span className={`font-medium ${ueberfaellig ? 'text-destructive' : 'text-amber-600'}`}>
                        {ueberfaellig ? tx('Überfällig') : tx('Offen')}
                      </span>
                      <span className="text-muted-foreground"> · {formatDate(r.fields.datum)}{r.reinigungskraftName ? ` · ${r.reinigungskraftName}` : ''}</span>
                    </>
                  ),
                  action: go ? { label: tx('Abhaken'), onClick: go } : undefined,
                };
              })}
              onItemClick={id => { const r = data.reinigungen.find(x => x.record_id === id); if (r) crud.reinigungen.openDetail(r); }}
              max={6}
              empty={{ text: tx('Alle Reinigungen erledigt.'), action: crud.reinigungen.canWrite ? { label: tx('Reinigung einplanen'), onClick: () => { window.location.hash = '/intents/reinigung-einplanen'; } } : undefined }}
            />
          </>
        )}
      />
      {crud.surfaces}
    </div>
  );
}
