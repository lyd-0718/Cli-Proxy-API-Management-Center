import { describe, expect, test } from 'bun:test';
import { displayClientApiKey, maskClientApiKey } from '../src/services/api/clientApiKeys';

describe('client API key display', () => {
  test('masks long keys like Sub2API-style prefixes', () => {
    expect(maskClientApiKey('sk-abcdefghijklmnop')).toBe('sk-a••••mnop');
    expect(maskClientApiKey('short')).toBe('*****');
  });

  test('reveals the full key and otherwise prefers the server mask', () => {
    const item = { key: 'sk-real-secret-key', masked_key: 'sk-r••••-key' };
    expect(displayClientApiKey(item, false)).toBe('sk-r••••-key');
    expect(displayClientApiKey(item, true)).toBe('sk-real-secret-key');
    expect(displayClientApiKey({ key: 'sk-abcdefghijklmnop' }, false)).toBe('sk-a••••mnop');
  });
});
