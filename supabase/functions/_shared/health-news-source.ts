/** Source parsing keeps publisher dates separate from the time of ingestion. */
export type HealthNewsItem = {
  external_id: string; title: string; body: string; summary: string; source: string;
  source_url: string; published_at: string | null; publication_date_verified: boolean; state: string | null;
};

const STATES = ['Abia','Adamawa','Akwa Ibom','Anambra','Bauchi','Bayelsa','Benue','Borno','Cross River','Delta','Ebonyi','Edo','Ekiti','Enugu','FCT','Gombe','Imo','Jigawa','Kaduna','Kano','Katsina','Kebbi','Kogi','Kwara','Lagos','Nasarawa','Niger','Ogun','Ondo','Osun','Oyo','Plateau','Rivers','Sokoto','Taraba','Yobe','Zamfara'];
export function cleanText(value: string): string { return value.replace(/<[^>]*>/g, ' ').replace(/&amp;/g, '&').replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/\s+/g, ' ').trim(); }
export function stateIn(value: string): string | null { return STATES.find((state) => new RegExp(`\\b${state.replace(' ', '\\s+')}\\b`, 'i').test(value)) ?? null; }
export function bounded(value: string, max: number): string { return value.length > max ? `${value.slice(0, max - 1).trim()}…` : value; }
export function sourceDate(value: string): { published_at: string | null; publication_date_verified: boolean } {
  const parsed = Date.parse(value);
  return Number.isNaN(parsed) ? { published_at: null, publication_date_verified: false } : { published_at: new Date(parsed).toISOString(), publication_date_verified: true };
}
export async function readSuccessfulResponse(response: Response): Promise<string> {
  if (!response.ok) throw new Error(`source HTTP ${response.status}`);
  return response.text();
}
export function parseWhoFeed(json: string): HealthNewsItem[] {
  const feed = JSON.parse(json);
  if (!Array.isArray(feed?.value)) throw new Error('invalid WHO outbreak news response');

  return feed.value.flatMap((item: Record<string, unknown>) => {
    const rawTitle = typeof item?.Title === 'string' ? cleanText(item.Title) : '';
    const publisherSummary = typeof item?.Summary === 'string' ? cleanText(item.Summary) : '';
    const reportPath = item?.ItemDefaultUrl;
    if (!rawTitle || typeof reportPath !== 'string' || !/^\/[a-z0-9][a-z0-9-]{0,199}$/i.test(reportPath)) {
      throw new Error('invalid WHO outbreak news item');
    }
    if (!/\bNigeria\b/i.test(`${rawTitle} ${publisherSummary}`)) return [];

    const link = `https://www.who.int/emergencies/disease-outbreak-news/item${reportPath}`;
    const title = bounded(rawTitle, 180);
    const date = sourceDate(typeof item.PublicationDateAndTime === 'string' ? item.PublicationDateAndTime : '');
    const publication = date.publication_date_verified ? date : sourceDate(typeof item.PublicationDate === 'string' ? item.PublicationDate : '');
    return [{
      external_id: `who:${link}`, title, body: 'Read the original WHO Disease Outbreak News update.',
      summary: title, source: 'WHO Disease Outbreak News', source_url: link,
      ...publication, state: stateIn(rawTitle),
    }];
  });
}
