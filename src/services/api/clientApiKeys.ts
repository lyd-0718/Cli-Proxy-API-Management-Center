import { apiClient } from './client';

export interface ClientApiKey {
  name: string;
  key: string;
  masked_key?: string;
  raw_key?: string;
  concurrency: number;
  in_flight: number;
  requests: number;
  success: number;
  failed: number;
  input_tokens: number;
  output_tokens: number;
  expires_at?: string;
  created_at?: string;
  disabled: boolean;
  status: 'active' | 'disabled' | 'expired' | string;
}

export function maskClientApiKey(key: string): string {
  if (key.length <= 8) return '*'.repeat(key.length);
  return `${key.slice(0, 4)}••••${key.slice(-4)}`;
}

export function displayClientApiKey(item: Pick<ClientApiKey, 'key' | 'masked_key'>, revealed: boolean): string {
  if (revealed) return item.key;
  return item.masked_key || maskClientApiKey(item.key);
}

export const clientApiKeysApi = {
  list: () => apiClient.get<{ keys: ClientApiKey[] }>('/client-api-keys'),
  create: (payload: {
    name: string;
    key?: string;
    concurrency?: number;
    expires_in_days?: number;
    expires_at?: string;
  }) => apiClient.post<{ key: ClientApiKey }>('/client-api-keys', payload),
  update: (payload: {
    key: string;
    name?: string;
    concurrency?: number;
    expires_at?: string | null;
    disabled?: boolean;
    reset_usage?: boolean;
  }) => apiClient.patch('/client-api-keys', payload),
  remove: (key: string) =>
    apiClient.delete(`/client-api-keys?key=${encodeURIComponent(key)}`),
};
