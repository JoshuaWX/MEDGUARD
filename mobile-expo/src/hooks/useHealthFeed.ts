/**
 * useHealthFeed — reads the auto-ingested Health News feed directly from the
 * `health_posts` table (RLS allows anon/authenticated read of published rows).
 * No edge function needed (same pattern as useRiskMap).
 */

import { useCallback, useEffect, useState } from 'react';
import { supabase } from '../services/supabase';
import { readPublicCache, writePublicCache } from '../services/publicCache';
import { Colors } from '../../theme';
import type { IconName } from '../components/Icon';

export type PostCategory = 'official_update' | 'outbreak_news' | 'prevention_tip' | 'announcement';

/** Per-category display metadata (icon, label, accent), shared by feed screens + card. */
export const CATEGORY_META: Record<PostCategory, { label: string; icon: IconName; color: string }> = {
  outbreak_news: { label: 'Outbreak update', icon: 'alert-triangle', color: Colors.warning },
  official_update: { label: 'Official update', icon: 'shield-check', color: Colors.primary },
  prevention_tip: { label: 'Prevention tip', icon: 'heart', color: Colors.success },
  announcement: { label: 'Announcement', icon: 'info', color: Colors.info },
};

export function relativeDate(iso: string | null): string {
  if (!iso) return 'Publication date unknown';
  const d = new Date(iso);
  if (isNaN(d.getTime())) return '';
  const days = Math.floor((Date.now() - d.getTime()) / 86_400_000);
  if (days <= 0) return 'Today';
  if (days === 1) return 'Yesterday';
  if (days < 7) return `${days} days ago`;
  return d.toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
}

export interface HealthPost {
  id: string;
  category: PostCategory;
  title: string;
  summary: string | null;
  body: string;
  disease: string | null;
  state: string | null;
  source: string;
  sourceUrl: string | null;
  imageUrl: string | null;
  publishedAt: string | null;
  ingestedAt: string | null;
}

const CATEGORIES: PostCategory[] = ['official_update', 'outbreak_news', 'prevention_tip', 'announcement'];
const FEED_CACHE_FRESH_MS = 15 * 60 * 1000;
export type SourceStatus = { source: string; lastAttemptAt: string | null; lastSuccessAt: string | null; failed: boolean };
type FeedSnapshot = { posts: HealthPost[]; sourceStatuses: SourceStatus[]; statusUnavailable: boolean };
let sharedRequest: Promise<FeedSnapshot> | null = null;

export function mapHealthPost(r: Record<string, unknown>): HealthPost | null {
  const category = String(r.category ?? '') as PostCategory;
  if (!CATEGORIES.includes(category) || !r.id || !r.title || !r.body) return null;
  return {
    id: String(r.id),
    category,
    title: String(r.title),
    summary: r.summary ? String(r.summary) : null,
    body: String(r.body),
    disease: r.disease ? String(r.disease) : null,
    state: r.state ? String(r.state) : null,
    source: r.source ? String(r.source) : 'MedGuard',
    sourceUrl: r.source_url ? String(r.source_url) : null,
    imageUrl: r.image_url ? String(r.image_url) : null,
    publishedAt: r.publication_date_verified === true && r.published_at ? String(r.published_at) : null,
    ingestedAt: r.created_at ? String(r.created_at) : null,
  };
}

const BASE_POST_COLUMNS = 'id, category, title, summary, body, disease, state, source, source_url, image_url, published_at, created_at';

function isMissingProvenanceColumn(error: unknown): boolean {
  const candidate = error as { code?: string; message?: string } | null;
  return candidate?.code === '42703' || /publication_date_verified/i.test(String(candidate?.message ?? ''));
}

async function loadSharedFeed(): Promise<FeedSnapshot> {
  if (sharedRequest) return sharedRequest;
  sharedRequest = (async () => {
    if (!supabase) throw new Error('Not configured');
    const [{ data: initialData, error: initialError }, { data: statusRows, error: statusError }] = await Promise.all([
      supabase.from('health_posts').select(`${BASE_POST_COLUMNS}, publication_date_verified`).order('published_at', { ascending: false, nullsFirst: false }).limit(50),
      supabase.from('health_feed_status').select('source, last_attempt_at, last_success_at, last_error').order('source'),
    ]);
    let data = initialData;
    let err = initialError;
    if (err && isMissingProvenanceColumn(err)) {
      // Older deployed schemas predate publication provenance; keep news usable.
      const legacy = await supabase.from('health_posts').select(BASE_POST_COLUMNS).order('published_at', { ascending: false, nullsFirst: false }).limit(50);
      data = legacy.data;
      err = legacy.error;
    }
    if (err) throw err;
    const next: FeedSnapshot = {
      posts: ((data ?? []) as Array<Record<string, unknown>>).map(mapHealthPost).filter((post): post is HealthPost => post !== null),
      sourceStatuses: (statusRows ?? []).map((row: Record<string, unknown>) => ({ source: String(row.source), lastAttemptAt: row.last_attempt_at ? String(row.last_attempt_at) : null, lastSuccessAt: row.last_success_at ? String(row.last_success_at) : null, failed: Boolean(row.last_error) })),
      statusUnavailable: Boolean(statusError) || !statusRows?.length,
    };
    void writePublicCache('health-news-v2', 'feed', next);
    return next;
  })().finally(() => { sharedRequest = null; });
  return sharedRequest;
}

export function useHealthFeed(limit = 50) {
  const [posts, setPosts] = useState<HealthPost[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [sourceStatuses, setSourceStatuses] = useState<SourceStatus[]>([]);
  const [statusUnavailable, setStatusUnavailable] = useState(true);
  const [cachedAt, setCachedAt] = useState<string | null>(null);

  const load = useCallback(async (force = false) => {
    let showedCache = false;
    if (!force) {
      const cached = await readPublicCache<FeedSnapshot>('health-news-v2', 'feed', FEED_CACHE_FRESH_MS);
      if (cached) {
        showedCache = true;
        setPosts(cached.data.posts.slice(0, limit));
        setSourceStatuses(cached.data.sourceStatuses);
        setStatusUnavailable(cached.data.statusUnavailable);
        setCachedAt(cached.cachedAt);
        setLoading(false);
        if (cached.fresh) return;
      }
    }
    if (!showedCache) setLoading(true);
    setError(null);
    try {
      const snapshot = await loadSharedFeed();
      setPosts(snapshot.posts.slice(0, limit));
      setSourceStatuses(snapshot.sourceStatuses);
      setStatusUnavailable(snapshot.statusUnavailable);
      setCachedAt(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load health news');
    } finally {
      setLoading(false);
    }
  }, [limit]);

  useEffect(() => {
    void load();
  }, [load]);

  return { posts, loading, error, sourceStatuses, statusUnavailable, cachedAt, refresh: () => load(true) };
}

/** Load one exact post for notification deep links, including cold app launches. */
export function useHealthPost(postId?: string, initialPost?: HealthPost) {
  const [post, setPost] = useState<HealthPost | undefined>(initialPost);
  const [loading, setLoading] = useState(Boolean(postId && !initialPost));
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!postId || initialPost?.id === postId) return;
    let active = true;
    setLoading(true);
    setPost(undefined);
    setError(null);
    if (!supabase) { setLoading(false); setError('Health news is unavailable.'); return; }
    const query = (columns: string) => supabase!.from('health_posts').select(columns).eq('id', postId).maybeSingle();
    query(`${BASE_POST_COLUMNS}, publication_date_verified`)
      .then(async ({ data, error: queryError }: { data: Record<string, unknown> | null; error: any }) => {
        if (!active) return;
        if (queryError && isMissingProvenanceColumn(queryError)) {
          const legacy = await query(BASE_POST_COLUMNS);
          if (!active) return;
          if (legacy.error) { setError('Could not load this update.'); return; }
          setPost(legacy.data ? mapHealthPost(legacy.data as Record<string, unknown>) ?? undefined : undefined);
          return;
        }
        if (queryError) { setError('Could not load this update.'); return; }
        setPost(data ? mapHealthPost(data) ?? undefined : undefined);
      }, () => { if (active) setError('Could not load this update.'); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [initialPost?.id, postId, attempt]);
  return { post, loading, error, retry: () => setAttempt((value) => value + 1) };
}

/** Latest post of a given category (e.g. the daily prevention tip). */
export function latestOfCategory(posts: HealthPost[], category: PostCategory): HealthPost | null {
  return posts.find((p) => p.category === category) ?? null;
}
