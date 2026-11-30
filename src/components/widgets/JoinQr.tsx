/**
 * widgets/JoinQr.tsx — the plan's public pages as BOUND QR codes and links.
 *
 * @since 2026-11-26 (a QR view asked for its page by an entity the page has no link to and
 *        read „noch nicht veröffentlicht“ over a published page)
 *
 * GENERATED FROM THE PLAN — one component and one hook per public page, already tied to
 * its page. Place it; never name an entity or a slug, never call PublicPageQr or
 * usePublicPageLink yourself for a page listed here:
 *   <BuchungsanfrageQr size="34vh" />   → #/public/buchungsanfrage (one link for everybody)
 * Every component takes the QR's own props (size, showLink, linkClassName …).
 */
import { PublicPageQr, usePublicPageLink, type PublicPageQrProps } from '@/components/widgets/PublicPageQr';

type QrProps = Omit<PublicPageQrProps, 'entity' | 'recordId' | 'page'>;
type ForRecord = QrProps & { recordId: string | null | undefined };

/** „buchungsanfrage“ — one link for everybody — Gäste ohne Konto wählen eine verfügbare Wohnung, tragen ihre Kontaktdaten, Reisezeitraum und Personenzahl ein und senden eine Buchungsanfrage. Die Seite zeigt d */
export function BuchungsanfrageQr(qr: QrProps) {
  return <PublicPageQr entity="" recordId={null} page="buchungsanfrage" {...qr} />;
}
export function useBuchungsanfrageLink() {
  return usePublicPageLink('', null, 'buchungsanfrage');
}
