/* ラベル写真の文字読み取り(Tesseract.js)。
   同梱したオフライン用ファイル(vendor/tesseract/)を優先して使い、外部通信なしで端末内で文字認識する。
   (file://でPC直接開きした場合はWeb Worker制限があるためCDNフォールバックまたは案内を行う) */
(function () {
  "use strict";

  const SL = (window.SakeLog = window.SakeLog || {});
  const LOCAL_BASE = "vendor/tesseract/";
  const CDN_SCRIPT_URL = "https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.min.js";
  let tesseractLoading = null;

  function useOfflineBundle() {
    if (window.SAKELOG_OCR_CONFIG && typeof window.SAKELOG_OCR_CONFIG.offline === "boolean") {
      return window.SAKELOG_OCR_CONFIG.offline;
    }
    // http/https/capacitor 等では同梱オフライン資産を使う(file://直開きのみWorker制限あり)
    return location.protocol !== "file:";
  }

  function resolveUrl(relPath) {
    return new URL(relPath, location.href).href;
  }

  function loadTesseract() {
    if (window.Tesseract) return Promise.resolve(window.Tesseract);
    if (!tesseractLoading) {
      const cfg = window.SAKELOG_OCR_CONFIG || {};
      const scriptUrl = cfg.scriptUrl || (useOfflineBundle() ? LOCAL_BASE + "tesseract.min.js" : CDN_SCRIPT_URL);
      tesseractLoading = new Promise((resolve, reject) => {
        const sc = document.createElement("script");
        sc.src = scriptUrl;
        sc.onload = () => (window.Tesseract
          ? resolve(window.Tesseract)
          : reject(new Error("文字認識の部品を読み込めませんでした")));
        sc.onerror = () => {
          tesseractLoading = null;
          reject(new Error("文字認識の部品を読み込めませんでした"));
        };
        document.head.appendChild(sc);
      });
    }
    return tesseractLoading;
  }

  function parseLabelText(lines, fullText) {
    const text = SL.normalizeNum(fullText);
    const named = (lines || [])
      .map((l) => ({ t: (l.text || "").replace(/\s+/g, ""), h: l.bbox ? l.bbox.y1 - l.bbox.y0 : 0 }))
      .filter((l) => l.t.length >= 2)
      .sort((a, b) => b.h - a.h);
    const region = SL.PREFECTURES.find((pf) => (fullText || "").replace(/\s+/g, "").includes(pf)) || null;
    let abv = null;
    for (const re of [/アルコール分\s*(\d{1,2}(?:\.\d)?)/, /(\d{1,2}(?:\.\d)?)\s*度/, /(\d{1,2}(?:\.\d)?)\s*%/]) {
      const m = text.replace(/\s+/g, "").match(re);
      if (m && Number(m[1]) > 0 && Number(m[1]) <= 100) {
        abv = Number(m[1]);
        break;
      }
    }
    return { name: named.length ? named[0].t : null, region, abv };
  }

  async function recognizeLabel(imageDataUrl) {
    const T = await loadTesseract();
    const cfg = window.SAKELOG_OCR_CONFIG || {};

    if (useOfflineBundle()) {
      const worker = await T.createWorker("jpn", 1, {
        workerPath: cfg.workerPath || resolveUrl(LOCAL_BASE + "worker.min.js"),
        corePath: cfg.corePath || resolveUrl(LOCAL_BASE + "core/"),
        langPath: cfg.langPath || resolveUrl(LOCAL_BASE + "lang/"),
        workerBlobURL: false,
        gzip: false,
        cacheMethod: "none",
      });
      try {
        const result = await worker.recognize(imageDataUrl);
        return parseLabelText(result.data.lines || [], result.data.text || "");
      } finally {
        await worker.terminate();
      }
    }

    const result = await T.recognize(imageDataUrl, "jpn");
    return parseLabelText(result.data.lines || [], result.data.text || "");
  }

  SL.ocr = {
    loadTesseract,
    parseLabelText,
    recognizeLabel,
    useOfflineBundle,
  };
})();
