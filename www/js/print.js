/* PDF出力・印刷(1件分 / 一覧まとめて / iPhone・iPad手順案内) */
(function () {
  "use strict";

  const SL = (window.SakeLog = window.SakeLog || {});
  const PDF_ALL_WARN_COUNT = 50;

  let titleBeforePrint = null;
  let pdfAllCount = 0;
  let iosGuideSingle = null;

  function buildPrintHtml(r) {
    const { esc, todayStr, formatSmv, plainNum, TASTING_ITEMS, LEVEL_LABELS, servingLabel } = SL;
    const row = (k, v) => `<tr><th>${k}</th><td>${v != null && v !== "" ? esc(v) : `<span class="pr-empty">未入力</span>`}</td></tr>`;
    const photos = Array.isArray(r.photos)
      ? r.photos.filter((p) => typeof p === "string" && p.startsWith("data:image/"))
      : [];
    const photoHtml = photos.length
      ? `<div class="pr-photos">${photos.map((p, i) => `<img class="${i === 0 ? "pr-main" : "pr-sub"}" src="${esc(p)}" alt="">`).join("")}</div>`
      : `<div class="pr-nophoto">写真は登録されていません</div>`;

    const optional = [
      ["日本酒度", r.sakeMeterValue != null ? formatSmv(r.sakeMeterValue) : null],
      ["酸度", r.acidity != null ? plainNum(r.acidity) : null],
      ["アルコール度数", r.abv != null ? r.abv + "%" : null],
    ].filter(([, v]) => v != null);

    const levels = TASTING_ITEMS.map(([key, name]) => {
      const v = r[key];
      const val = v
        ? `<span class="pr-dots">${"●".repeat(v)}${"○".repeat(5 - v)}</span>${v}(${esc(LEVEL_LABELS[v])})`
        : `<span class="pr-empty">未評価</span>`;
      return `<tr><th>${name}</th><td>${val}</td></tr>`;
    }).join("");

    const notes = r.notes && r.notes.trim() ? esc(r.notes) : `<span class="pr-empty">メモはありません</span>`;

    return `
      <div class="pr-head">
        <div class="pr-app">SakeLog V2 ・ 日本酒の記録</div>
        <h1 class="pr-name">${esc(r.name || "(銘柄名未入力)")}</h1>
        ${r.breweryName ? `<div class="pr-brewery">${esc(r.breweryName)}</div>` : ""}
      </div>
      ${photoHtml}
      <div class="pr-section">
        <h2>お酒の情報</h2>
        <table class="pr-table">
          ${row("酒蔵名", r.breweryName)}
          ${row("産地", r.region)}
          ${row("使用米", r.riceVariety)}
          ${row("精米歩合", r.polishingRatio != null ? r.polishingRatio + "%" : null)}
          ${optional.map(([k, v]) => row(k, v)).join("")}
        </table>
      </div>
      <div class="pr-section">
        <h2>味わいノート <small style="font-weight:400;color:#888;">1(弱い)〜5(強い)</small></h2>
        <table class="pr-table">${levels}</table>
      </div>
      <div class="pr-section">
        <h2>飲み方・記録</h2>
        <table class="pr-table">
          ${row("飲用温度", servingLabel(r.servingStyle))}
          ${row("飲んだ日", r.tastedDate)}
        </table>
      </div>
      <div class="pr-section pr-notes-sec">
        <h2>感想・メモ</h2>
        <div class="pr-notes">${notes}</div>
      </div>
      <div class="pr-foot">出力日 ${todayStr()} ・ SakeLog V2</div>`;
  }

  function preparePrint(r) {
    const area = SL.$("#printArea");
    area.innerHTML = buildPrintHtml(r);
    area.dataset.recordId = r.id;
  }

  function setPrintTitle(r) {
    if (titleBeforePrint == null) titleBeforePrint = document.title;
    const safeName = (r.name || "記録").replace(/[\\/:*?"<>|]/g, "_").slice(0, 40);
    document.title = `SakeLog V2_${safeName}_${r.tastedDate || SL.todayStr()}`;
  }

  function setPrintTitleAll(count) {
    if (titleBeforePrint == null) titleBeforePrint = document.title;
    document.title = `SakeLog V2_記録まとめ_${count}件_${SL.todayStr()}`;
  }

  function restorePrintTitle() {
    if (titleBeforePrint == null) return;
    document.title = titleBeforePrint;
    titleBeforePrint = null;
  }

  function setIosGuideText(lead, step1) {
    SL.$("#iosPdfLead").innerHTML = lead;
    SL.$("#iosPdfStep1").innerHTML = step1;
  }

  function openIosPdfGuide(r) {
    setIosGuideText(iosGuideSingle.lead, iosGuideSingle.step1);
    setPrintTitle(r);
    SL.$("#iosPdfOverlay").hidden = false;
  }

  function closeIosPdfGuide() {
    SL.$("#iosPdfOverlay").hidden = true;
  }

  function triggerWebPrint(fallbackMsg) {
    const restore = () => {
      restorePrintTitle();
      window.removeEventListener("afterprint", restore);
    };
    window.addEventListener("afterprint", restore);
    let started = false;
    const onBefore = () => { started = true; };
    window.addEventListener("beforeprint", onBefore, { once: true });
    try {
      window.print();
    } catch (err) {
      console.error("印刷画面を開けませんでした", err);
      window.removeEventListener("beforeprint", onBefore);
      restore();
      SL.showToast(fallbackMsg, 8000);
      return;
    }
    setTimeout(() => {
      if (started) return;
      window.removeEventListener("beforeprint", onBefore);
      restore();
      SL.showToast(fallbackMsg, 8000);
    }, 1500);
  }

  async function printRecord(r) {
    const area = SL.$("#printArea");
    if (area.dataset.recordId !== r.id) preparePrint(r);
    setPrintTitle(r);
    if (SL.platform.isNative) {
      try {
        const ok = await SL.platform.printNative(document.title);
        if (ok) return;
      } catch (err) {
        console.error("印刷画面を開けませんでした", err);
        SL.showToast("印刷画面を開けませんでした。もう一度お試しください", 5000);
        return;
      } finally {
        restorePrintTitle();
      }
    }
    if (SL.platform.isIOS && !SL.platform.isNative) {
      openIosPdfGuide(r);
      return;
    }
    triggerWebPrint("印刷画面を開けませんでした。ブラウザの共有ボタン（□に↑）から「プリント」を選ぶと、この記録をPDFにできます");
  }

  function openPdfAll() {
    const { $, showToast } = SL;
    const list = SL.app.computeFiltered();
    if (!list.length) {
      showToast("PDFにする記録がありません");
      return;
    }
    const area = $("#printArea");
    area.innerHTML = list.map((r) => {
      const photos = Array.isArray(r.photos)
        ? r.photos.filter((p) => typeof p === "string" && p.startsWith("data:image/")).slice(0, 1)
        : [];
      return `<section class="pr-record">${buildPrintHtml({ ...r, photos })}</section>`;
    }).join("");
    area.dataset.recordId = "";
    pdfAllCount = list.length;
    $("#pdfAllText").textContent = `表示中の${list.length}件をPDFにします（1件1ページ・代表写真1枚）。`;
    $("#pdfAllWarn").hidden = list.length < PDF_ALL_WARN_COUNT;
    $("#pdfAllOverlay").hidden = false;
  }

  function closePdfAll() {
    SL.$("#pdfAllOverlay").hidden = true;
  }

  async function printAllRecords() {
    const { $ } = SL;
    closePdfAll();
    const count = pdfAllCount;
    setPrintTitleAll(count);
    if (SL.platform.isNative) {
      try {
        const ok = await SL.platform.printNative(document.title);
        if (ok) return;
      } catch (err) {
        console.error("印刷画面を開けませんでした", err);
        SL.showToast("印刷画面を開けませんでした。もう一度お試しください", 5000);
        return;
      } finally {
        restorePrintTitle();
      }
    }
    if (SL.platform.isIOS && !SL.platform.isNative) {
      setIosGuideText(
        `iPhone・iPadでは、次の手順で表示中の${count}件をまとめてPDFにできます。PDF用のページはもう準備できています。`,
        "下の「<b>閉じる</b>」を押す（記録の一覧のまま、記録の詳細は開かないでください）"
      );
      $("#iosPdfOverlay").hidden = false;
      return;
    }
    triggerWebPrint("印刷画面を開けませんでした。ブラウザのメニューや共有ボタンから「印刷」「プリント」を選ぶと、表示中の記録をまとめてPDFにできます");
  }

  function init() {
    const { $ } = SL;
    iosGuideSingle = { lead: $("#iosPdfLead").innerHTML, step1: $("#iosPdfStep1").innerHTML };
    $("#iosPdfCloseBtn").addEventListener("click", closeIosPdfGuide);
    $("#iosPdfOkBtn").addEventListener("click", closeIosPdfGuide);
    $("#iosPdfOverlay").addEventListener("click", (e) => { if (e.target.id === "iosPdfOverlay") closeIosPdfGuide(); });

    $("#detailPdfBtn").addEventListener("click", () => {
      if (SL.state && SL.state.currentDetail) printRecord(SL.state.currentDetail);
    });
    $("#pdfAllBtn").addEventListener("click", openPdfAll);
    $("#pdfAllCancelBtn").addEventListener("click", closePdfAll);
    $("#pdfAllOkBtn").addEventListener("click", printAllRecords);
    $("#pdfAllOverlay").addEventListener("click", (e) => { if (e.target.id === "pdfAllOverlay") closePdfAll(); });
  }

  SL.print = {
    init,
    buildPrintHtml,
    preparePrint,
    restorePrintTitle,
    printRecord,
    openPdfAll,
    closePdfAll,
    closeIosPdfGuide,
  };
})();
