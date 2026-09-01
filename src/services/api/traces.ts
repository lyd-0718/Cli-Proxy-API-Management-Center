import { apiClient } from './client';

export interface TraceSession {
  session_id: string;
  session_id_source: string;
  first_at: string;
  last_at: string;
  turn_count: number;
  event_count: number;
  bytes: number;
  incomplete: boolean;
  file_path?: string;
}

export interface TraceEvent {
  schema_version: number;
  event_id: string;
  timestamp: string;
  session_id: string;
  session_id_source?: string;
  turn_id: string;
  request_id?: string;
  trace_id?: string;
  sequence: number;
  event: string;
  incomplete?: boolean;
  payload?: unknown;
}

export interface TraceSessionDetail extends TraceSession {
  events: TraceEvent[];
}

export interface TraceTurn {
  turn_id: string;
  session_id: string;
  session_id_source: string;
  request_id: string;
  trace_id?: string;
  started_at: string;
  last_at: string;
  status: number;
  model?: string;
  provider?: string;
  api_key?: string;
  input_tokens: number;
  output_tokens: number;
  reasoning_tokens: number;
  cached_tokens: number;
  total_tokens: number;
  latency_ms: number;
  ttft_ms: number;
  failed: boolean;
  incomplete: boolean;
  trace_available?: boolean;
  reasoning_effort?: string;
  failure?: string;
  cached_share?: number;
}

export interface TraceBreakdown {
  name: string;
  turns: number;
  failed: number;
  incomplete: number;
  input_tokens: number;
  output_tokens: number;
  reasoning_tokens: number;
  cached_tokens: number;
  total_tokens: number;
}

export interface TraceTimelineBucket {
  at: string;
  turns: number;
  failed: number;
  total_tokens: number;
}

export interface TraceOverview {
  enabled: boolean;
  from?: string;
  to?: string;
  sessions: number;
  turns: number;
  events: number;
  failed: number;
  incomplete: number;
  input_tokens: number;
  output_tokens: number;
  reasoning_tokens: number;
  cached_tokens: number;
  total_tokens: number;
  avg_latency_ms: number;
  avg_ttft_ms: number;
  models: TraceBreakdown[];
  api_keys: TraceBreakdown[];
  sources: TraceBreakdown[];
  providers?: TraceBreakdown[];
  timeline: TraceTimelineBucket[];
}

export interface TraceRequestsResponse {
  requests: TraceTurn[];
  total?: number;
  enabled: boolean;
}

export interface TraceSessionsResponse {
  sessions: TraceSession[];
  total?: number;
  enabled: boolean;
}

const encode = (value: string) => encodeURIComponent(value);

export const tracesApi = {
  overview: (params: TraceQuery = {}) =>
    apiClient.get<TraceOverview>('/traces/overview', { params }),
  requests: (params: TraceQuery & { limit?: number; offset?: number } = {}) =>
    apiClient.get<TraceRequestsResponse>('/traces/requests', { params }),
  list: (params: TraceQuery & { limit?: number; offset?: number } = {}) =>
    apiClient.get<TraceSessionsResponse>('/traces/sessions', { params }),
  get: (sessionID: string) =>
    apiClient.get<TraceSessionDetail>(`/traces/sessions/${encode(sessionID)}`),
  download: (sessionID: string) =>
    apiClient.getRaw(`/traces/sessions/${encode(sessionID)}/export`, { responseType: 'blob' }),
  remove: (sessionID: string) => apiClient.delete<void>(`/traces/sessions/${encode(sessionID)}`),
  settings: () => apiClient.get<Record<string, unknown>>('/trace-settings'),
};

export interface TraceQuery {
  from?: string;
  to?: string;
  q?: string;
  model?: string;
  provider?: string;
  api_key?: string;
  source?: string;
  outcome?: 'complete' | 'failed' | 'incomplete' | '';
}
