/* 写真の縮小・変換処理(長い辺1440px・JPEG品質0.82・data URL化) */
(function () {
  "use strict";

  const SL = (window.SakeLog = window.SakeLog || {});
  const MAX_PHOTO_BYTES = 40 * 1024 * 1024;

  function resizeImageFromSrc(src, maxDim = 1440, quality = 0.82, onCleanup) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onerror = () => {
        if (onCleanup) onCleanup();
        reject(new Error("この写真の形式は読み込めませんでした"));
      };
      img.onload = () => {
        try {
          let width = img.naturalWidth;
          let height = img.naturalHeight;
          if (!width || !height) throw new Error("画像のサイズを取得できませんでした");
          if (width > maxDim || height > maxDim) {
            if (width >= height) {
              height = Math.round(height * (maxDim / width));
              width = maxDim;
            } else {
              width = Math.round(width * (maxDim / height));
              height = maxDim;
            }
          }
          const canvas = document.createElement("canvas");
          canvas.width = width;
          canvas.height = height;
          const ctx = canvas.getContext("2d");
          if (!ctx) throw new Error("画像の変換に失敗しました");
          ctx.drawImage(img, 0, 0, width, height);
          const dataUrl = canvas.toDataURL("image/jpeg", quality);
          if (!dataUrl || dataUrl.length < 100) throw new Error("画像の変換に失敗しました");
          resolve(dataUrl);
        } catch (err) {
          reject(err);
        } finally {
          if (onCleanup) onCleanup();
        }
      };
      img.src = src;
    });
  }

  function resizeImageFile(file, maxDim = 1440, quality = 0.82) {
    return new Promise((resolve, reject) => {
      if (file.type && !file.type.startsWith("image/")) {
        reject(new Error("画像ファイルではありません"));
        return;
      }
      if (file.size > MAX_PHOTO_BYTES) {
        reject(new Error("写真のサイズが大きすぎます(40MBまで)"));
        return;
      }
      const url = URL.createObjectURL(file);
      resizeImageFromSrc(url, maxDim, quality, () => URL.revokeObjectURL(url))
        .then(resolve)
        .catch((err) => {
          const heic = /hei[cf]/i.test(file.type) || /\.hei[cf]$/i.test(file.name || "");
          if (heic && err && err.message === "この写真の形式は読み込めませんでした") {
            reject(new Error("このブラウザではHEIC形式の写真を読み込めません(JPEGで保存した写真をお使いください)"));
          } else {
            reject(err);
          }
        });
    });
  }

  SL.image = {
    MAX_PHOTO_BYTES,
    resizeImageFile,
    resizeImageFromSrc,
  };
})();
