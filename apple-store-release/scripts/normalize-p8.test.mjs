// 実行方法: node --test scripts/normalize-p8.test.mjs
// テスト用の鍵はその場で生成する使い捨てで、本物の鍵は使わない。
import assert from "node:assert/strict";
import crypto from "node:crypto";
import test from "node:test";
import { normalizeP8 } from "./normalize-p8.mjs";

const newKey = (type, options) =>
  crypto.generateKeyPairSync(type, options).privateKey.export({ format: "pem", type: "pkcs8" }).trim();

const PEM = newKey("ec", { namedCurve: "prime256v1" });
const BODY = PEM.split("\n").slice(1, -1).join("\n");
const b64 = (value) => Buffer.from(value).toString("base64");

const readable = {
  "正しい PEM": PEM,
  "Windows の改行と BOM": `\uFEFF${PEM.replace(/\n/g, "\r\n")}\r\n`,
  "改行が「\\n」という文字": PEM.replace(/\n/g, "\\n"),
  "改行が「\\r\\n」という文字": PEM.replace(/\n/g, "\\r\\n"),
  "改行がスペース": PEM.replace(/\n/g, " "),
  "改行が完全に消えた": PEM.replace(/\n/g, ""),
  "引用符で囲まれている": `"${PEM.replace(/\n/g, "\\n")}"`,
  "ヘッダー・フッター欠け": BODY,
  "ヘッダーだけ欠け": PEM.split("\n").slice(1).join("\n"),
  "ファイル全体の Base64": b64(`${PEM}\n`),
  "改行入りの Base64": b64(PEM).replace(/(.{76})/g, "$1\r\n"),
  "UTF-16 で保存したファイルの Base64": Buffer.from(`\uFEFF${PEM}`, "utf16le").toString("base64"),
};

for (const [name, value] of Object.entries(readable)) {
  test(`読める: ${name}`, () => {
    const pem = normalizeP8(value);
    assert.equal(pem, PEM);
    const signature = crypto.sign("sha256", Buffer.from("x"), { key: pem, dsaEncoding: "ieee-p1363" });
    assert.equal(signature.length, 64);
  });
}

const unreadable = {
  "空": "",
  "ファイルパス": "C:\\Users\\secretname\\AuthKey_ABCDEFGHIJ.p8",
  "Key ID": "ABCDEFGHIJ",
  "途中で切れた PEM": PEM.slice(0, 120),
  "RSA 鍵": newKey("rsa", { modulusLength: 2048 }),
  "別の曲線の鍵": newKey("ec", { namedCurve: "secp384r1" }),
};

for (const [name, value] of Object.entries(unreadable)) {
  test(`読めない: ${name}（中身を出さない）`, () => {
    assert.throws(
      () => normalizeP8(value),
      (err) => {
        assert.match(err.message, /先頭ヘッダー: (あり|なし) \/ 行数: \d+ \/ 文字数: \d+/);
        for (const chunk of value.match(/[A-Za-z0-9+]{8,}/g) || []) {
          assert.ok(!err.message.includes(chunk));
        }
        return true;
      }
    );
  });
}
