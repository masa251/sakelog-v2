import crypto from "node:crypto";

const HEADER = /[-–—]*\s*BEGIN\s*PRIVATE\s*KEY\s*[-–—]*/i;
const FOOTER = /[-–—]*\s*END\s*PRIVATE\s*KEY\s*[-–—]*/i;

function cleanText(text) {
  return text
    .replace(/\uFEFF/g, "")
    .replace(/\\r/g, "")
    .replace(/\\n/g, "\n")
    .replace(/\r\n?/g, "\n")
    .trim()
    .replace(/^["'`]+|["'`]+$/g, "")
    .trim();
}

function decodeBase64(text) {
  const compact = text.replace(/\s+/g, "");
  if (!compact || !/^[A-Za-z0-9+/]+={0,2}$/.test(compact)) return null;
  return Buffer.from(compact, "base64");
}

// App Store Connect の API キーは必ず P-256 の PKCS#8 秘密鍵。それ以外は null を返す。
function toCanonicalPem(der) {
  if (!der) return null;
  try {
    const key = crypto.createPrivateKey({ key: der, format: "der", type: "pkcs8" });
    if (key.asymmetricKeyDetails?.namedCurve !== "prime256v1") return null;
    return key.export({ format: "pem", type: "pkcs8" }).trim();
  } catch {
    return null;
  }
}

function parsePemText(text) {
  return toCanonicalPem(decodeBase64(text.replace(HEADER, "").replace(FOOTER, "")));
}

/**
 * GitHub Secret に登録された .p8 の値を正しい PEM に整える。
 * 改行が消えた PEM、文字としての「\n」、Base64 化した .p8、ヘッダー欠けに対応する。
 * 失敗時のエラーには鍵の中身を含めない（ヘッダー有無・行数・文字数だけ）。
 */
export function normalizeP8(raw) {
  const text = cleanText(String(raw ?? ""));

  const direct = parsePemText(text);
  if (direct) return direct;

  const decoded = decodeBase64(text);
  if (decoded) {
    const encoding = decoded[0] === 0xff && decoded[1] === 0xfe ? "utf16le" : "utf-8";
    const fromBase64 = parsePemText(cleanText(decoded.toString(encoding)));
    if (fromBase64) return fromBase64;
  }

  throw new Error(
    [
      "APP_STORE_CONNECT_API_KEY_P8 を秘密鍵として読み込めませんでした（鍵の中身は表示しません）。",
      `先頭ヘッダー: ${/^-----BEGIN PRIVATE KEY-----/.test(text) ? "あり" : "なし"}`,
      `行数: ${text ? text.split("\n").length : 0}`,
      `文字数: ${text.length}`,
      "正しい .p8 の目安: ヘッダーあり・6行前後・約250文字。",
      ".p8 ファイルをメモ帳で開き、全文をコピーして GitHub Secret に登録し直してください。",
    ].join(" / ")
  );
}
