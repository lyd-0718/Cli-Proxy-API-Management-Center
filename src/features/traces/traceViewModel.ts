import type { TraceOverview, TraceSession, TraceTimelineBucket, TraceTurn } from '@/services/api';

export interface TraceSessionRow extends TraceSession {
  model: string;
  provider: string;
  apiKey: string;
  latestRequestId: string;
  totalTokens: number;
  inputTokens: number;
  outputTokens: number;
  reasoningTokens: number;
  cachedTokens: number;
  avgLatencyMs: number;
  avgTtftMs: number;
  failed: boolean;
  latestStatus: number;
  indexedTurns: number;
}

export function buildSessionRows(
  sessions: TraceSession[],
  requests: TraceTurn[]
): TraceSessionRow[] {
  const requestsBySession = new Map<string, TraceTurn[]>();
  requests.forEach((request) => {
    const group = requestsBySession.get(request.session_id) ?? [];
    group.push(request);
    requestsBySession.set(request.session_id, group);
  });

  return sessions.map((session) => {
    const turns = requestsBySession.get(session.session_id) ?? [];
    const latest = turns.reduce<TraceTurn | undefined>((current, request) => {
      if (!current) return request;
      return new Date(request.last_at).getTime() > new Date(current.last_at).getTime()
        ? request
        : current;
    }, undefined);
    const measuredLatencies = turns
      .map((request) => request.latency_ms)
      .filter((latency) => latency > 0);

    return {
      ...session,
      model: latest?.model ?? '',
      provider: latest?.provider ?? '',
      apiKey: latest?.api_key ?? '',
      latestRequestId: latest?.request_id ?? '',
      totalTokens: turns.reduce((total, request) => total + request.total_tokens, 0),
      inputTokens: turns.reduce((total, request) => total + request.input_tokens, 0),
      outputTokens: turns.reduce((total, request) => total + request.output_tokens, 0),
      reasoningTokens: turns.reduce((total, request) => total + request.reasoning_tokens, 0),
      cachedTokens: turns.reduce((total, request) => total + request.cached_tokens, 0),
      avgLatencyMs:
        measuredLatencies.length > 0
          ? measuredLatencies.reduce((total, latency) => total + latency, 0) /
            measuredLatencies.length
          : 0,
      avgTtftMs: (() => {
        const values = turns.map((request) => request.ttft_ms).filter((value) => value > 0);
        return values.length > 0
          ? values.reduce((total, value) => total + value, 0) / values.length
          : 0;
      })(),
      failed: turns.some((request) => request.failed),
      latestStatus: latest?.status ?? 0,
      indexedTurns: turns.length,
    };
  });
}

export function percent(part: number, total: number): number {
  if (!Number.isFinite(part) || !Number.isFinite(total) || total <= 0) return 0;
  return Math.max(0, Math.min(100, (part / total) * 100));
}

export function traceHealth(overview: TraceOverview | null) {
  const turns = overview?.turns ?? 0;
  const inputTokens = overview?.input_tokens ?? 0;
  return {
    errorRate: percent(overview?.failed ?? 0, turns),
    cachedShare: percent(overview?.cached_tokens ?? 0, inputTokens),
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
