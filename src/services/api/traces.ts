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

export interface TraceSessionsResponse {
  sessions: TraceSession[];
  enabled: boolean;
}

const encode = (value: string) => encodeURIComponent(value);

export const tracesApi = {
  list: (params: { q?: string; limit?: number; offset?: number } = {}) =>
    apiClient.get<TraceSessionsResponse>('/traces/sessions', { params }),
  get: (sessionID: string) =>
    apiClient.get<TraceSessionDetail>(`/traces/sessions/${encode(sessionID)}`),
  download: (sessionID: string) =>
    apiClient.getRaw(`/traces/sessions/${encode(sessionID)}/export`, { responseType: 'blob' }),
  remove: (sessionID: string) =>
    apiClient.delete<void>(`/traces/sessions/${encode(sessionID)}`),
  settings: () => apiClient.get<Record<string, unknown>>('/trace-settings'),
};
