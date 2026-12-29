import { createHmac, timingSafeEqual } from "node:crypto";

/** Token sesi bertanda tangan HMAC-SHA256. Isinya bisa dibaca, tetapi tidak bisa diubah tanpa kunci server. */
export function createSessions(secret, hours) {
  const sign = (body) => createHmac("sha256", secret).update(body).digest("base64url");

  return {
    issue(email, role, now = Date.now()) {
      const body = Buffer.from(JSON.stringify({ email, role, exp: now + hours * 3_600_000 })).toString("base64url");
      return `${body}.${sign(body)}`;
    },
    verify(token, now = Date.now()) {
      const [body, signature] = String(token || "").split(".");
      if (!body || !signature) return null;
      const expected = Buffer.from(sign(body));
      const actual = Buffer.from(signature);
      if (expected.length !== actual.length || !timingSafeEqual(expected, actual)) return null;
      try {
        const session = JSON.parse(Buffer.from(body, "base64url").toString("utf8"));
        return session.exp > now ? session : null;
      } catch {
        return null;
      }
    },
  };
}
