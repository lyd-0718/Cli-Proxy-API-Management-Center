import { describe, expect, test } from 'bun:test';
import { hasRequestTrace } from '@/features/traces/traceViewModel';
import type { TraceTurn } from '@/services/api';

const request = (overrides: Partial<TraceTurn> = {}): TraceTurn => ({
  turn_id: 'turn-1',
  session_id: 'session-1',
  session_id_source: 'generated',
  request_id: 'request-1',
  started_at: '2026-09-01T00:00:00Z',
  last_at: '2026-09-01T00:00:01Z',
  status: 200,
  input_tokens: 10,
  output_tokens: 5,
  reasoning_tokens: 2,
  cached_tokens: 3,
  total_tokens: 17,
  latency_ms: 1000,
  ttft_ms: 200,
  failed: false,
  incomplete: false,
  ...overrides,
});

describe('request trace availability', () => {
  test('keeps imported Keeper requests in basic-statistics mode', () => {
    expect(hasRequestTrace(request({ session_id_source: 'legacy-keeper' }))).toBe(false);
  });

  test('respects an explicit unavailable marker from the backend', () => {
    expect(hasRequestTrace(request({ trace_available: false }))).toBe(false);
  });

  test('keeps real sessions compatible with backends that omit the new marker', () => {
    expect(hasRequestTrace(request())).toBe(true);
  });
});
