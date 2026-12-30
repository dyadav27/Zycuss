const { timingSafeEqual } = require("node:crypto");
function access(env = process.env) {
  const remote = !!env.RENDER || env.NODE_ENV === "production";
  const token = env.DEMO_ACCESS_TOKEN || "";
  const required = !!token || remote;
  const max = Math.min(
    remote ? 60 : 1000,
    Math.max(1, Math.floor(Number(env.APP_REVIEWS_PER_MINUTE) || 6)),
  );
  const buckets = new Map();
  function check(req, now = Date.now()) {
    const ip = req.socket.remoteAddress;
    for (const [key, b] of buckets) if (now >= b.until) buckets.delete(key);
    const bucket = buckets.get(ip) || { count: 0, until: now + 60000 };
    if (buckets.size >= 5000 && !buckets.has(ip)) return 429;
    buckets.set(ip, bucket);
    if (++bucket.count > max) {
      req.retryAfter = Math.ceil((bucket.until - now) / 1000);
      return 429;
    }
    if (required) {
      if (token.length < 20) return 503;
      const provided = Buffer.from(req.headers.authorization || "");
      const expected = Buffer.from("Bearer " + token);
      if (
        provided.length !== expected.length ||
        !timingSafeEqual(provided, expected)
      )
        return 401;
    }
    if (
      !remote &&
      !/^(?:localhost|127\.0\.0\.1)(?::\d+)?$/i.test(req.headers.host || "")
    )
      return 403;
    if (req.headers["sec-fetch-site"] === "cross-site") return 403;
    if (Number(req.headers["content-length"]) > 3000000) return 413;
    try {
      const filename = decodeURIComponent(req.headers["x-document"] || "");
      if (!/^[^\\/\x00-\x1f]{1,230}\.(docx|pdf|txt)$/i.test(filename))
        return 400;
    } catch {
      return 400;
    }
    return 0;
  }
  return { required, check };
}
module.exports = { access };
