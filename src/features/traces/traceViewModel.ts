import type { TraceOverview, TraceTimelineBucket, TraceTurn } from '@/services/api';

export const hasRequestTrace = (request: TraceTurn): boolean =>
  request.trace_available !== false && request.session_id_source !== 'legacy-keeper';

export function percent(part: number, total: number): number {
  if (!Number.isFinite(part) || !Number.isFinite(total) || total <= 0) return 0;
  return Math.max(0, Math.min(100, (part / total) * 100));
}

export function cacheShare(cachedTokens: number, inputTokens: number): number {
  return percent(cachedTokens, inputTokens + cachedTokens);
}

export function traceHealth(overview: TraceOverview | null) {
  const turns = overview?.turns ?? 0;
  return {
    errorRate: percent(overview?.failed ?? 0, turns),
    cachedShare: cacheShare(overview?.cached_tokens ?? 0, overview?.input_tokens ?? 0),
  };
}

export function compactTimeline(
  timeline: TraceTimelineBucket[],
  maxBuckets = 48
): TraceTimelineBucket[] {
  if (timeline.length <= maxBuckets) return timeline;

  const chunkSize = Math.ceil(timeline.length / maxBuckets);
  const compacted: TraceTimelineBucket[] = [];
  for (let index = 0; index < timeline.length; index += chunkSize) {
    const chunk = timeline.slice(index, index + chunkSize);
    const last = chunk[chunk.length - 1];
    compacted.push({
      at: last.at,
      turns: chunk.reduce((sum, bucket) => sum + bucket.turns, 0),
      failed: chunk.reduce((sum, bucket) => sum + bucket.failed, 0),
      total_tokens: chunk.reduce((sum, bucket) => sum + bucket.total_tokens, 0),
    });
  }
  return compacted;
}
