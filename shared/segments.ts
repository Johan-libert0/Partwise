// Which lines of a company's own reports belong to which part of a market. The names are the ones used in the SEC data files.
import type { AssetKey } from './assets.ts'

/** `members`: the report's own names, added up. `match`: words in the name of a part that mean the same business. */
export type Line = { label: string; members: string[]; match: RegExp }
export const LINES: Partial<Record<AssetKey, Line[]>> = {
  TSLA: [
    { label: 'Automotive', members: ['AutomotiveRevenuesMember'], match: /\bcars?\b|\bautomotive\b|\bvehicles?\b/i },
    { label: 'Energy generation and storage', members: ['EnergyGenerationAndStorageMember'], match: /\benergy\b/i },
    { label: 'Services and other', members: ['ServicesAndOtherMember'], match: /\bservices?\b/i },
  ],
  SPCX: [
    { label: 'Connectivity', members: ['ConnectivityMember'], match: /\bstarlink\b|\bconnectivity\b/i },
    { label: 'Space', members: ['SpaceMember'], match: /\blaunch(es)?\b|\bspace\b|\brockets?\b/i },
    { label: 'AI', members: ['SIMember'], match: /\bx?ai\b|\bgrok\b/i },
  ],
  NVDA: [
    { label: 'Data center', members: ['DataCenterMember'], match: /\bdata cent(re|er)s?\b/i },
    { label: 'Edge computing', members: ['EdgeComputingMember'], match: /\bedge\b/i },
  ],
  GOOGL: [
    { label: 'Google Search and other', members: ['GoogleSearchOtherMember'], match: /\bsearch\b/i },
    { label: 'YouTube ads', members: ['YouTubeAdvertisingRevenueMember'], match: /\byoutube\b/i },
    { label: 'Google Cloud', members: ['GoogleCloudMember'], match: /\bcloud\b/i },
    { label: 'Other Bets', members: ['AllOtherSegmentsMember'], match: /\bother bets\b/i },
    { label: 'Subscriptions, platforms and devices', members: ['SubscriptionsPlatformsAndDevicesRevenueMember'], match: /\bsubscriptions?\b|\bdevices\b/i },
  ],
  AMZN: [
    { label: 'Amazon Web Services', members: ['AmazonWebServicesMember'], match: /\baws\b|\bcloud\b|\bweb services\b/i },
    { label: 'Stores and seller services', members: ['OnlineStoresMember', 'PhysicalStoresMember', 'ThirdPartySellerServicesMember'], match: /\bshops?\b|\bstores?\b|\bretail\b/i },
    { label: 'Advertising', members: ['AdvertisingServicesMember'], match: /\bad(s|verts|vertising)\b/i },
    { label: 'Subscriptions', members: ['SubscriptionServicesMember'], match: /\bprime\b|\bsubscriptions?\b/i },
  ],
  PLTR: [
    { label: 'Government', members: ['GovernmentOperatingSegmentMember'], match: /\bgovernments?\b/i },
    { label: 'Commercial', members: ['CommercialMember'], match: /\bcommercial\b|\bcompanies\b|\bbusinesses\b/i },
  ],
  NFLX: [
    { label: 'United States and Canada', members: ['UnitedStatesAndCanadaMember'], match: /\bcanada\b|\bnorth america\b/i },
    { label: 'Europe, Middle East and Africa', members: ['EMEAMember'], match: /\beurope\b|\bemea\b/i },
    { label: 'Latin America', members: ['LatinAmericaMember'], match: /\blatin america\b/i },
    { label: 'Asia-Pacific', members: ['AsiaPacificMember'], match: /\basia\b/i },
  ],
  AMD: [
    { label: 'Data center', members: ['DataCenterMember'], match: /\bdata cent(re|er)s?\b/i },
    { label: 'Client', members: ['ClientMember'], match: /\bclient\b|\bpcs?\b|\blaptops?\b/i },
    { label: 'Gaming', members: ['GamingMember'], match: /\bgaming\b|\bgames\b/i },
    { label: 'Embedded', members: ['EmbeddedMember'], match: /\bembedded\b/i },
  ],
}

/** `results`: when the company published its results. `ends`: last day of the period. */
export type Report = { ends: string; period: 'quarter' | 'year'; results: string; url: string; total: number; lines: { label: string; value: number }[] }

const REST = /^(everything else|the rest|rest|all other|other)$/i
/** Reported revenue for each part, or null where the company does not report it by itself. */
export function reported(key: AssetKey, names: string[], r: Report): ({ label: string; value: number } | null)[] {
  const hits = names.map((n) => (LINES[key] ?? []).filter((l) => l.match.test(n)).flatMap((l) => r.lines.find((x) => x.label === l.label) ?? []))
  // A line that fits two parts, or a part that fits two lines, cannot be given to either.
  const out = hits.map((h, i) => (h.length === 1 && !hits.some((o, j) => j !== i && o.some((x) => x.label === h[0].label)) ? h[0] : null))
  const rest = names.findIndex((n) => REST.test(n.trim()))
  if (rest >= 0 && !out[rest] && out.every((x, i) => i === rest || x)) out[rest] = { label: 'All other revenue', value: r.total - out.reduce((s, x) => s + (x?.value ?? 0), 0) }
  return out
}
