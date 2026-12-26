/* 定数・ラベル定義・数値の正規化と入力チェック・共通の小物関数 */
(function () {
  "use strict";

  const SL = (window.SakeLog = window.SakeLog || {});

  const $ = (sel) => document.querySelector(sel);
  const todayStr = () => new Date().toISOString().slice(0, 10);

  function esc(s) {
    if (s == null) return "";
    return String(s).replace(/[&<>"']/g, (c) => ({
      "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
    }[c]));
  }

  function tokkuriSvg(size) {
    return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="#B8412D" stroke-width="1.6">
      <path d="M8 2h8M9 2v3.2c0 .5-.2 1-.6 1.4L6 9c-1 1-1.5 2.4-1.2 3.8L6.5 21h11l1.7-8.2c.3-1.4-.2-2.8-1.2-3.8l-2.4-2.4c-.4-.4-.6-.9-.6-1.4V2"/>
    </svg>`;
  }

  function heartSvg(filled) {
    return `<svg width="16" height="16" viewBox="0 0 24 24" fill="${filled ? "currentColor" : "none"}" stroke="currentColor" stroke-width="2">
      <path d="M12 21s-7.5-4.6-10-9.3C.5 8 2 4.5 5.4 4a5 5 0 0 1 6.6 2 5 5 0 0 1 6.6-2C22 4.5 23.5 8 22 11.7 19.5 16.4 12 21 12 21z"/>
    </svg>`;
  }

  const TASTING_ITEMS = [
    ["sweetness", "甘み"],
    ["umami", "旨み"],
    ["sourness", "酸味"],
    ["bitterness", "苦み"],
    ["aroma", "香り"],
  ];

  const LEVEL_LABELS = { 1: "弱い", 2: "やや弱い", 3: "ふつう", 4: "やや強い", 5: "強い" };

  /* 飲用温度: 名称と温度の目安を必ずセットで表示する(例: 熱燗（約50℃）) */
  const SERVING_STYLES = [
    ["cold", "冷酒", "5〜15℃"],
    ["room", "常温（冷や）", "15〜25℃"],
    ["nurukan", "ぬる燗", "約40℃"],
    ["jokan", "上燗", "約45℃"],
    ["atsukan", "熱燗", "約50℃"],
  ];

  const servingLabel = (code) => {
    const f = SERVING_STYLES.find(([c]) => c === code);
    return f ? f[1] + "（" + f[2] + "）" : null;
  };

  /* 甘口・中間・辛口(未設定は null)。日本酒度などから自動では決めない */
  const SWEET_DRY = [
    ["sweet", "甘口"],
    ["medium", "中間"],
    ["dry", "辛口"],
  ];

  const sweetDryLabel = (code) => {
    const f = SWEET_DRY.find(([c]) => c === code);
    return f ? f[1] : null;
  };

  /* 旧スライダー(taste: 1=辛口〜5=甘口)しかない以前の記録は、4・5を甘口、1・2を辛口として表示する。
     初期値のままの3は区別できないため未設定扱い。保存し直すまで元のデータは書き換えない。 */
  function sweetDryOf(r) {
    if (r.sweetDryClass !== undefined) return sweetDryLabel(r.sweetDryClass) ? r.sweetDryClass : null;
    const t = Number(r.taste);
    if (t === 4 || t === 5) return "sweet";
    if (t === 1 || t === 2) return "dry";
    return null;
  }

  const LEGACY_TASTE = { sweet: 5, medium: 3, dry: 1 };
  const RARITY_LABELS = { 1: "よく見かける", 2: "たまに見かける", 3: "珍しい", 4: "かなりレア", 5: "激レア" };

  const PREFECTURES = [
    "北海道", "青森県", "岩手県", "宮城県", "秋田県", "山形県", "福島県", "茨城県", "栃木県", "群馬県",
    "埼玉県", "千葉県", "東京都", "神奈川県", "新潟県", "富山県", "石川県", "福井県", "山梨県", "長野県",
    "岐阜県", "静岡県", "愛知県", "三重県", "滋賀県", "京都府", "大阪府", "兵庫県", "奈良県", "和歌山県",
    "鳥取県", "島根県", "岡山県", "広島県", "山口県", "徳島県", "香川県", "愛媛県", "高知県", "福岡県",
    "佐賀県", "長崎県", "熊本県", "大分県", "宮崎県", "鹿児島県", "沖縄県"
  ];

  /* 横につながった選択ボタン。選択中をもう一度押すと未選択(null)に戻る */
  function renderSeg(box, options, current, onChange, ariaPrefix) {
    box.innerHTML = options.map(([value, label]) =>
      `<button type="button" data-v="${esc(value)}" aria-pressed="${current === value}" aria-label="${esc((ariaPrefix || "") + label)}">${esc(label)}</button>`
    ).join("");
    box.querySelectorAll("button").forEach((btn, i) => {
      btn.addEventListener("click", () => {
        const value = options[i][0];
        onChange(current === value ? null : value);
      });
    });
  }

  /* 日本酒度・酸度・精米歩合: 全角数字や各種マイナス記号も受け付け、範囲内のみ有効にする */
  function normalizeNum(text) {
    return String(text || "")
      .replace(/[０-９]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xFEE0))
      .replace(/[．。]/g, ".")
      .replace(/＋/g, "+")
      .replace(/[－−ー‐―—]/g, "-")
      .replace(/[\s　]/g, "");
  }

  function parseSmv(text) {
    const v = normalizeNum(text);
    if (!/^[+-]?\d{1,3}(\.\d)?$/.test(v)) return null;
    const n = Number(v);
    return n >= -100 && n <= 100 ? n : null;
  }

  function parseAcidity(text) {
    const v = normalizeNum(text);
    if (!/^\d{1,2}(\.\d)?$/.test(v)) return null;
    const n = Number(v);
    return n >= 0 && n <= 10 ? n : null;
  }

  function parsePolish(text) {
    const v = normalizeNum(text).replace(/[%％]$/, "");
    if (!/^\d{1,3}$/.test(v)) return null;
    const n = Number(v);
    return n >= 1 && n <= 100 ? n : null;
  }

  const plainNum = (n) => String(Math.round(n * 10) / 10);

  function formatSmv(n) {
    if (n == null) return null;
    if (n > 0) return "+" + plainNum(n);
    if (n === 0) return "±0";
    return plainNum(n);
  }

  function tasteDotPercent(v) {
    const n = Number(v) || 3;
    return ((n - 1) / 4) * 100;
  }

  // 検索用に、全角・半角の違いと英字の大文字・小文字の違いをそろえる
  const normalizeSearch = (s) => String(s || "").normalize("NFKC").toLowerCase();
  const sameText = (s) => normalizeSearch(s).replace(/\s+/g, " ").trim();

  SL.$ = $;
  SL.esc = esc;
  SL.todayStr = todayStr;
  SL.tokkuriSvg = tokkuriSvg;
  SL.heartSvg = heartSvg;
  SL.TASTING_ITEMS = TASTING_ITEMS;
  SL.LEVEL_LABELS = LEVEL_LABELS;
  SL.SERVING_STYLES = SERVING_STYLES;
  SL.servingLabel = servingLabel;
  SL.SWEET_DRY = SWEET_DRY;
  SL.sweetDryLabel = sweetDryLabel;
  SL.sweetDryOf = sweetDryOf;
  SL.LEGACY_TASTE = LEGACY_TASTE;
  SL.RARITY_LABELS = RARITY_LABELS;
  SL.PREFECTURES = PREFECTURES;
  SL.renderSeg = renderSeg;
  SL.normalizeNum = normalizeNum;
  SL.parseSmv = parseSmv;
  SL.parseAcidity = parseAcidity;
  SL.parsePolish = parsePolish;
  SL.plainNum = plainNum;
  SL.formatSmv = formatSmv;
  SL.tasteDotPercent = tasteDotPercent;
  SL.normalizeSearch = normalizeSearch;
  SL.sameText = sameText;
})();
