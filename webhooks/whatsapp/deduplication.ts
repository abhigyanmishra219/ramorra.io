const DEFAULT_TTL_MS = 15 * 60 * 1000;
const DEFAULT_MAX_ENTRIES = 5000;

export interface WebhookDeduplicationStore {
  hasProcessed(eventKey: string): boolean;
  markProcessed(eventKey: string): void;
  clear(): void;
}

/**
 * Bounded in-memory TTL store for avoiding duplicate processing of retried
 * Meta webhook deliveries within a running server instance.
 */
export function createWebhookDeduplicationStore(
  ttlMs = DEFAULT_TTL_MS,
  maxEntries = DEFAULT_MAX_ENTRIES
): WebhookDeduplicationStore {
  const entries = new Map<string, number>();

  const pruneExpired = (now: number) => {
    for (const [key, expiresAt] of entries.entries()) {
      if (expiresAt <= now) {
        entries.delete(key);
      } else {
        // Map preserves insertion order; remaining entries expire later when TTL is fixed.
        break;
      }
    }
  };

  return {
    hasProcessed(eventKey: string): boolean {
      const now = Date.now();
      pruneExpired(now);
      const expiresAt = entries.get(eventKey);
      if (expiresAt === undefined) {
        return false;
      }
      if (expiresAt <= now) {
        entries.delete(eventKey);
        return false;
      }
      return true;
    },

    markProcessed(eventKey: string): void {
      const now = Date.now();
      pruneExpired(now);
      if (entries.size >= maxEntries) {
        const oldestKey = entries.keys().next().value;
        if (oldestKey !== undefined) {
          entries.delete(oldestKey);
        }
      }
      entries.set(eventKey, now + ttlMs);
    },

    clear(): void {
      entries.clear();
    },
  };
}

export const defaultWebhookDeduplicationStore =
  createWebhookDeduplicationStore();
