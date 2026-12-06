export type PathwaySourceInput = {
  publisher?: unknown;
  title?: unknown;
  sourceUrl?: unknown;
  sourceKind?: unknown;
  organizationId?: unknown;
  diseasePathway?: unknown;
  publishedAt?: unknown;
  contentFingerprint?: unknown;
  ingestErrorCategory?: unknown;
};

export type ParsedPathwaySource = {
  publisher: string;
  title: string;
  sourceUrl: string;
  sourceKind: 'official_notice' | 'partner_report';
  organizationId: string | null;
  diseasePathway: string;
  publishedAt: string | null;
  contentFingerprint: string;
  ingestErrorCategory: string | null;
};

function bounded(value: unknown, max: number): string | null {
  if (typeof value !== 'string') return null;
  const normalized = value.trim();
  return normalized && normalized.length <= max ? normalized : null;
}

export function parsePathwaySource(input: PathwaySourceInput | null):
  | { ok: true; value: ParsedPathwaySource }
  | { ok: false; error: string } {
  const publisher = bounded(input?.publisher, 160);
  const title = bounded(input?.title, 300);
  const sourceUrl = bounded(input?.sourceUrl, 2000);
  const sourceKind = bounded(input?.sourceKind, 40);
  const organizationId = bounded(input?.organizationId, 64);
  const diseasePathway = bounded(input?.diseasePathway, 80) ?? 'cholera';
  const contentFingerprint = bounded(input?.contentFingerprint, 128);
  const ingestErrorCategory = bounded(input?.ingestErrorCategory, 80);
  const publishedAt = bounded(input?.publishedAt, 50);
  if (!publisher || !title || !sourceUrl || !contentFingerprint || !new Set(['official_notice', 'partner_report']).has(sourceKind ?? '')) {
    return { ok: false, error: 'A bounded publisher, title, URL, source kind, and fingerprint are required.' };
  }
  if (organizationId && !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(organizationId)) {
    return { ok: false, error: 'The assigned organization ID is invalid.' };
  }
  if (sourceKind === 'partner_report' && !organizationId) {
    return { ok: false, error: 'A partner report must be assigned to one organization.' };
  }
  if (sourceKind === 'official_notice' && organizationId) {
    return { ok: false, error: 'An official notice is shared and cannot be assigned to one organization.' };
  }
  let parsedUrl: URL;
  try { parsedUrl = new URL(sourceUrl); } catch { return { ok: false, error: 'The source URL is invalid.' }; }
  if (parsedUrl.protocol !== 'https:') return { ok: false, error: 'Source URLs must use HTTPS.' };
  if (parsedUrl.username || parsedUrl.password) return { ok: false, error: 'Source URLs cannot contain credentials.' };
  if (publishedAt && !Number.isFinite(Date.parse(publishedAt))) return { ok: false, error: 'The publisher date is invalid.' };
  return {
    ok: true,
    value: {
      publisher,
      title,
      sourceUrl: parsedUrl.toString(),
      sourceKind: sourceKind as ParsedPathwaySource['sourceKind'],
      organizationId: organizationId ?? null,
      diseasePathway,
      publishedAt: publishedAt ? new Date(publishedAt).toISOString() : null,
      contentFingerprint,
      ingestErrorCategory,
    },
  };
}
