/* 実行環境(Web版 / Android版 / iPhone版)の違いを吸収する橋渡し層。
   Web版ではブラウザ標準機能を使い、Capacitorアプリ版ではネイティブプラグインを呼ぶ。 */
(function () {
  "use strict";

  const SL = (window.SakeLog = window.SakeLog || {});

  const cap = window.Capacitor;
  const isNative = !!(cap && typeof cap.isNativePlatform === "function" && cap.isNativePlatform());
  const platformName = isNative && typeof cap.getPlatform === "function" ? cap.getPlatform() : "web";

  // iOSアプリ(Capacitor)判定:
  // 1) ブラウザ確認用パラメータ ?platform=ios / ?platform=web (sessionStorageに保持)
  // 2) Capacitorネイティブ iOS 実行
  // 3) capacitor.config.json の appendUserAgent ("SakeLogV2-iOS-App")
  const IOS_APP_UA_TOKEN = "SakeLogV2-iOS-App";
  const IOS_APP_SESSION_KEY = "sakelog_ios_app_mode";
  function detectIosApp() {
    try {
      const params = new URLSearchParams(window.location.search);
      const q = params.get("platform");
      if (q === "ios") {
        window.sessionStorage.setItem(IOS_APP_SESSION_KEY, "1");
        return true;
      }
      if (q === "web") {
        window.sessionStorage.removeItem(IOS_APP_SESSION_KEY);
        return false;
      }
      if (window.sessionStorage.getItem(IOS_APP_SESSION_KEY) === "1") {
        return true;
      }
    } catch (_) { /* sessionStorage が使えない環境では無視 */ }
    if (isNative && platformName === "ios") return true;
    if (typeof navigator !== "undefined" && navigator.userAgent.includes(IOS_APP_UA_TOKEN)) {
      return true;
    }
    return false;
  }
  const isIosApp = detectIosApp();

  // iPhone・iPad(Safari等)判定。iPadOSはMacintosh名乗りのためタッチ点数でも判定する
  const isIOS = /iPhone|iPad|iPod/.test(navigator.userAgent) ||
    (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);

  // LINE内ブラウザ判定(Web版のみ有効。スマホアプリ版・iOSアプリモードでは常にfalse)
  const isLineIab = !isNative && !isIosApp && /(^|\s)Line\/\d/.test(navigator.userAgent);

  function getPlugins() {
    return (window.Capacitor && window.Capacitor.Plugins) || {};
  }

  function showError(msg) {
    try {
      const textEl = document.getElementById("errorText");
      const bannerEl = document.getElementById("errorBanner");
      if (textEl) textEl.textContent = msg;
      if (bannerEl) bannerEl.hidden = false;
    } catch (_) { /* 表示自体に失敗しても止めない */ }
  }

  window.addEventListener("error", (e) => {
    showError("エラーが発生しました: " + (e.message || "不明なエラー"));
  });
  window.addEventListener("unhandledrejection", (e) => {
    const r = e.reason;
    showError("エラーが発生しました: " + ((r && (r.message || r.name)) || String(r)));
  });

  function initErrorBanner() {
    const closeBtn = document.getElementById("errorClose");
    if (closeBtn) {
      closeBtn.addEventListener("click", () => {
        const banner = document.getElementById("errorBanner");
        if (banner) banner.hidden = true;
      });
    }
  }

  let toastTimer = null;
  function showToast(msg, ms = 1800) {
    const t = document.getElementById("toast");
    if (!t) return;
    t.textContent = msg;
    t.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.classList.remove("show"), ms);
  }

  async function openExternal(url) {
    const plugins = getPlugins();
    if (isNative && plugins.Browser && typeof plugins.Browser.open === "function") {
      await plugins.Browser.open({ url });
      return;
    }
    window.open(url, "_blank", "noopener");
  }

  async function saveJsonFile(filename, jsonString) {
    const plugins = getPlugins();
    if (isNative && plugins.Filesystem && plugins.Share) {
      const saved = await plugins.Filesystem.writeFile({
        path: filename,
        data: jsonString,
        directory: "CACHE",
        encoding: "utf8",
      });
      try {
        const sharePayload = {
          title: "SakeLog プレミアムV2 バックアップ",
          url: saved.uri,
          dialogTitle: "バックアップファイルの保存先を選ぶ",
        };
        // iOSでは text を混ぜると「"ファイル"に保存」時に余計な .txt が作られることがあるため、iOSでは url のみ渡す
        if (platformName !== "ios") {
          sharePayload.text = filename;
        }
        await plugins.Share.share(sharePayload);
      } catch (err) {
        // 共有シートをキャンセルした場合はエラー扱いにしない
        const msg = String((err && err.message) || err || "");
        if (!/cancel/i.test(msg)) throw err;
      }
      return;
    }

    const blob = new Blob([jsonString], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
  }

  /* ネイティブカメラ／写真ライブラリから写真を取得して縮小済みdata URL配列を返す。
     Web版(またはCameraプラグイン無し)のときは null を返し、呼び出し元が input[type=file] を使う。 */
  async function pickNativePhotos(mode, remaining) {
    const plugins = getPlugins();
    if (!isNative || !plugins.Camera) return null;
    if (remaining <= 0) return [];
    const Camera = plugins.Camera;

    try {
      if (mode === "camera") {
        const photo = await Camera.getPhoto({
          quality: 90,
          allowEditing: false,
          resultType: "dataUrl",
          source: "CAMERA",
          correctOrientation: true,
        });
        if (!photo || !photo.dataUrl) return [];
        const resized = await SL.image.resizeImageFromSrc(photo.dataUrl, 1440, 0.82);
        return [resized];
      }

      if (typeof Camera.pickImages === "function") {
        const picked = await Camera.pickImages({
          quality: 90,
          limit: remaining,
          correctOrientation: true,
        });
        const list = (picked && Array.isArray(picked.photos) ? picked.photos : []).slice(0, remaining);
        const out = [];
        for (const item of list) {
          const src = item.webPath || (item.path ? cap.convertFileSrc(item.path) : null);
          if (!src) continue;
          const resized = await SL.image.resizeImageFromSrc(src, 1440, 0.82);
          out.push(resized);
        }
        return out;
      }

      const single = await Camera.getPhoto({
        quality: 90,
        allowEditing: false,
        resultType: "dataUrl",
        source: "PHOTOS",
        correctOrientation: true,
      });
      if (!single || !single.dataUrl) return [];
      return [await SL.image.resizeImageFromSrc(single.dataUrl, 1440, 0.82)];
    } catch (err) {
      const msg = String((err && err.message) || err || "");
      if (/cancel|no image|user cancelled/i.test(msg)) return [];
      throw err;
    }
  }

  /* ネイティブ印刷・PDF保存(AndroidのPrintManager等を呼ぶ)。対応していなければ false を返す */
  async function printNative(jobName) {
    const plugins = getPlugins();
    if (isNative && plugins.SakeLogPrint && typeof plugins.SakeLogPrint.print === "function") {
      await plugins.SakeLogPrint.print({ jobName: jobName || document.title || "SakeLog V2" });
      return true;
    }
    return false;
  }

  function initBackButton(handler) {
    const plugins = getPlugins();
    if (isNative && plugins.App && typeof plugins.App.addListener === "function") {
      plugins.App.addListener("backButton", () => {
        const handled = handler();
        if (!handled) {
          if (typeof plugins.App.minimizeApp === "function") plugins.App.minimizeApp();
          else if (typeof plugins.App.exitApp === "function") plugins.App.exitApp();
        }
      });
    }
  }

  function applyPlatformUi() {
    if (!isNative && !isIosApp) return;
    const effectivePlatform = isIosApp ? "ios" : platformName;

    if (isIosApp) {
      document.documentElement.classList.add("is-ios-app");
      // iOSアプリ版では入力欄タップや誤ピンチによる画面拡大・左右ゆれを防ぐ
      const vp = document.querySelector('meta[name="viewport"]');
      if (vp) {
        vp.setAttribute("content", "width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no, viewport-fit=cover");
      }
    }

    // Web版専用の案内(Safari/Chrome/LINE)はアプリ版では必ず非表示にする(App Store規約 2.3.10対策)
    const webOnly = document.getElementById("webOnlyAboutNote");
    if (webOnly) webOnly.hidden = true;
    const lineNotice = document.getElementById("lineNotice");
    if (lineNotice) lineNotice.hidden = true;
    const photoChoiceLineNote = document.getElementById("photoChoiceLineNote");
    if (photoChoiceLineNote) photoChoiceLineNote.hidden = true;

    const aboutMain = document.getElementById("aboutMainText");
    if (aboutMain) {
      const label = effectivePlatform === "android" ? "Android版" : effectivePlatform === "ios" ? "iPhone版" : "アプリ版";
      aboutMain.textContent = `SakeLog プレミアムV2(${label})。記録はこの端末の中にだけ保存され、外部には送信されません。ラベルの読み取りも端末の中でオフラインで行います。`;
    }

    const backupLead = document.getElementById("backupLead");
    if (backupLead) {
      backupLead.textContent = "記録はこの端末の中にだけ保存されています。機種変更やアプリ削除の前に、「書き出し」でバックアップを保存しておくと安心です。";
    }

    const pdfHint = document.getElementById("detailPdfHint");
    if (pdfHint) {
      pdfHint.textContent = effectivePlatform === "ios"
        ? "印刷画面が開いたら、上の共有ボタン（□に↑）またはページ見本を2本指で広げて「\"ファイル\"に保存」を選んでください。"
        : "印刷画面が開いたら、プリンター選択で「PDFとして保存」を選んでください。";
    }

    // iOS版では他社プラットフォーム(Android)向け案内と未接続広告枠を確実に非表示にする
    if (effectivePlatform === "ios") {
      const migPanel = document.getElementById("androidMigrationPanel");
      if (migPanel) migPanel.hidden = true;
      const migNote = document.getElementById("androidMigrationNote");
      if (migNote) migNote.hidden = true;
      const adSlot = document.getElementById("adSlot");
      if (adSlot) adSlot.hidden = true;
    }

    // Android版: 旧Android版(Kotlin + Room)からの手動引き継ぎ案内を表示し、ファイル選択でJSONが選べない端末への対策を入れる
    if (effectivePlatform === "android") {
      const migPanel = document.getElementById("androidMigrationPanel");
      if (migPanel) migPanel.hidden = false;
      const migNote = document.getElementById("androidMigrationNote");
      if (migNote) migNote.hidden = false;
      const importInput = document.getElementById("importInput");
      if (importInput) importInput.setAttribute("accept", "application/json,text/plain,.json,*/*");
    }
  }

  SL.platform = {
    isNative,
    isIosApp,
    detectIosApp,
    name: isIosApp ? "ios" : platformName,
    isIOS,
    isLineIab,
    openExternal,
    saveJsonFile,
    pickNativePhotos,
    printNative,
    initBackButton,
    applyPlatformUi,
    initErrorBanner,
  };
  SL.showError = showError;
  SL.showToast = showToast;
})();
