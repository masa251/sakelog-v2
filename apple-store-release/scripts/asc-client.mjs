import crypto from "node:crypto";

const KEY_ID = (process.env.ASC_KEY_ID || "").replace(/\s+/g, "");
const ISSUER_ID = (process.env.ASC_ISSUER_ID || "").replace(/\s+/g, "");
const KEY_P8 = (process.env.ASC_KEY_P8 || "").replace(/\r/g, "").trim();

const b64url = (input) => Buffer.from(input).toString("base64url");

function makeJwt() {
  const now = Math.floor(Date.now() / 1000);
  const head = b64url(JSON.stringify({ alg: "ES256", kid: KEY_ID, typ: "JWT" }));
  const body = b64url(
    JSON.stringify({ iss: ISSUER_ID, iat: now - 30, exp: now + 900, aud: "appstoreconnect-v1" })
  );
  const sig = crypto.sign("sha256", Buffer.from(`${head}.${body}`), {
    key: KEY_P8,
    dsaEncoding: "ieee-p1363",
  });
  return `${head}.${body}.${b64url(sig)}`;
}

/** App Store Connect API を呼ぶ。失敗時は Apple のエラー本文を含む例外を投げる。 */
export async function asc(method, path, body) {
  if (!KEY_ID || !ISSUER_ID || !KEY_P8) throw new Error("App Store Connect API secrets are missing.");
  const res = await fetch(`https://api.appstoreconnect.apple.com${path}`, {
    method,
    headers: { Authorization: `Bearer ${makeJwt()}`, "Content-Type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  if (!res.ok) {
    const err = new Error(`${method} ${path} -> ${res.status}: ${text}`);
    err.status = res.status;
    throw err;
  }
  return text ? JSON.parse(text) : null;
}

/** 404 を「未作成」として null で返す GET。 */
export async function ascGetOrNull(path) {
  try {
    return await asc("GET", path);
  } catch (e) {
    if (e.status === 404) return null;
    throw e;
  }
}
