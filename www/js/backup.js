/* バックアップの書き出し・読み込み(JSON形式)。
   互換性ルール:
   - 書き出し形式: { app:"sakelog-web-v2", format:1, exportedAt, records, nationalFavorites }
   - 読み込み受け付け: 上記V2形式 / nationalFavorites無しの { records:[...] } / 記録配列のみ [...]
   - 読み込みは「追加のみ」(既存レコード・★の上書きや削除はしない、重複idは追加しない)
   - 図鑑にない brandId の★も消さずに保存する */
(function () {
  "use strict";

  const SL = (window.SakeLog = window.SakeLog || {});

  async function buildBackupPayload() {
    const all = await SL.db.dbGetAll();
    const data = {
      app: "sakelog-web-v2",
      format: 1,
      exportedAt: new Date().toISOString(),
      records: all,
    };
    let favCount = 0;
    try {
      const favs = await SL.db.favGetAll();
      data.nationalFavorites = favs.map((f) => ({ brandId: f.brandId, addedAt: f.addedAt || 0 }));
      favCount = favs.length;
    } catch (err) {
      console.error("お気に入りを書き出せませんでした", err);
    }
    return { data, recordCount: all.length, favCount };
  }

  async function importBackupText(text) {
    const data = JSON.parse(text);
    const list = Array.isArray(data) ? data : (data && Array.isArray(data.records) ? data.records : null);
    if (!list) throw new Error("SakeLogのバックアップファイルではありません");

    const existing = new Set((await SL.db.dbGetAll()).map((r) => r.id));
    let added = 0;
    let skipped = 0;
    let invalid = 0;

    for (const raw of list) {
      if (!raw || typeof raw !== "object" || typeof raw.id !== "string" || !raw.id) {
        invalid++;
        continue;
      }
      if (existing.has(raw.id)) {
        skipped++;
        continue;
      }
      const rec = Object.assign({}, raw, {
        photos: Array.isArray(raw.photos)
          ? raw.photos.filter((p) => typeof p === "string" && p.startsWith("data:image/"))
          : [],
      });
      await SL.db.dbPut(rec);
      existing.add(rec.id);
      added++;
    }

    let favAdded = 0;
    let favFailed = false;
    if (data && !Array.isArray(data) && Array.isArray(data.nationalFavorites)) {
      try {
        const have = new Set((await SL.db.favGetAll()).map((f) => f.brandId));
        for (const f of data.nationalFavorites) {
          if (!f || !Number.isInteger(f.brandId) || f.brandId <= 0 || have.has(f.brandId)) continue;
          await SL.db.favWrite(f.brandId, true, typeof f.addedAt === "number" ? f.addedAt : Date.now());
          have.add(f.brandId);
          favAdded++;
        }
      } catch (err) {
        console.error("お気に入りを読み込めませんでした", err);
        favFailed = true;
      }
    }

    await SL.app.reload();
    return { added, skipped, invalid, favAdded, favFailed };
  }

  function closeBackup() {
    SL.$("#backupOverlay").hidden = true;
  }

  function init() {
    const { $, todayStr, showToast } = SL;
    $("#openBackupBtn").addEventListener("click", () => { $("#backupOverlay").hidden = false; });
    $("#backupCloseBtn").addEventListener("click", closeBackup);
    $("#backupOverlay").addEventListener("click", (e) => { if (e.target.id === "backupOverlay") closeBackup(); });

    $("#exportBtn").addEventListener("click", async () => {
      try {
        const { data, recordCount, favCount } = await buildBackupPayload();
        const filename = "sakelog-v2-backup-" + todayStr() + ".json";
        await SL.platform.saveJsonFile(filename, JSON.stringify(data));
        showToast(recordCount + "件の記録を書き出しました" + (favCount ? `(★お気に入り${favCount}件も含む)` : ""));
      } catch (err) {
        console.error("書き出しに失敗しました", err);
        showToast("書き出しに失敗しました");
      }
    });

    $("#importBtn").addEventListener("click", () => $("#importInput").click());
    $("#importInput").addEventListener("change", async (e) => {
      const file = e.target.files && e.target.files[0];
      e.target.value = "";
      if (!file) return;
      try {
        const res = await importBackupText(await file.text());
        showToast(
          `${res.added}件を追加しました` +
          (res.skipped ? `(${res.skipped}件はすでにあるため追加しませんでした)` : "") +
          (res.invalid ? `(${res.invalid}件は形式が正しくないため読み込みませんでした)` : "") +
          (res.favAdded ? `(★お気に入り${res.favAdded}件を追加しました)` : "") +
          (res.favFailed ? "(★お気に入りは読み込めませんでした)" : "")
        );
      } catch (err) {
        console.error("読み込みに失敗しました", err);
        const reason = err instanceof SyntaxError
          ? "ファイルの形式が正しくありません。SakeLogで書き出したファイルを選んでください"
          : ((err && err.message) || "ファイルを確認してください");
        showToast("読み込みに失敗しました: " + reason);
      }
    });
  }

  SL.backup = {
    init,
    buildBackupPayload,
    importBackupText,
    closeBackup,
  };
})();
