/**
 * Allows at most `max` actions per key (e.g. per customer) in any `windowMs`.
 * Kept in memory: fine for one server. With several servers, each one counts separately.
 */
export function createRateLimiter({ max, windowMs }) {
  const hits = new Map();
  return function allow(key, now = Date.now()) {
    const recent = (hits.get(key) ?? []).filter((time) => now - time < windowMs);
    const allowed = recent.length < max;
    if (allowed) recent.push(now);
    if (recent.length) hits.set(key, recent);
    else hits.delete(key);
    return allowed;
  };
}
