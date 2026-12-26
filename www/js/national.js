/* 全国図鑑(さけのわデータ 3,304銘柄)・★お気に入り・詳細・「この銘柄を記録する」・「全国図鑑から探して入力」。
   銘柄は必ず銘柄IDで区別し、同じ名前の銘柄はまとめない。f5・f6は未確定ラベルをそのまま表示する。 */
(function () {
  "use strict";

  const SL = (window.SakeLog = window.SakeLog || {});

  const NATIONAL_PAGE = 50;
  const IMPORT_MAX = 30;
  const IMPORT_ALREADY_MSG = "この銘柄はすでに選択されています";
  const IMPORT_FIELDS = [
    ["fName", "銘柄名", (b) => b.name || ""],
    ["fBrewery", "酒蔵名", (b) => b.breweryName || ""],
    ["fRegion", "産地", (b) => (b.areaId > 0 ? b.areaName || "" : "")], // 0は「その他」で都道府県ではない
  ];

  let nationalData = null;
  let nationalShown = 0;
  let nationalResult = [];
  let nationalRendered = false;
  let nationalDetailId = null;
  let natFavs = new Map();
  let importBrandId = null;
  let importApplicable = 0;

  function loadNational() {
    if (nationalData) return nationalData;
    const { $, esc, normalizeSearch } = SL;
    let d = window.SAKELOG_SAKENOWA_DATA;
    if (!d) {
      const el = $("#sakenowaData");
      if (el) d = JSON.parse(el.textContent);
    }
    if (!d || !Array.isArray(d.brands)) {
      throw new Error("全国図鑑のデータが見つかりません");
    }
    const areaName = new Map(d.areas.map((a) => [a.id, a.name]));
    const brewery = new Map(d.breweries.map((w) => [w.id, w]));
    const brands = d.brands.map((b) => {
      const w = brewery.get(b.breweryId);
      const area = w ? areaName.get(w.areaId) || "" : "";
      return {
        id: b.id,
        name: b.name,
        breweryName: w ? w.name : "",
        areaId: w ? w.areaId : null,
        areaName: area,
        areaOrder: w && w.areaId > 0 ? w.areaId : 999,
        key: normalizeSearch(b.name + " " + (w ? w.name : "") + " " + area),
        flavor: Array.isArray(b.flavor) ? b.flavor : null,
        tagIds: Array.isArray(b.tagIds) ? b.tagIds : [],
      };
    });
    const usedAreas = new Set(brands.map((b) => b.areaId));
    const areas = d.areas
      .filter((a) => usedAreas.has(a.id))
      .sort((a, b) => (a.id > 0 ? a.id : 999) - (b.id > 0 ? b.id : 999));

    nationalData = {
      brands,
      areas,
      byId: new Map(brands.map((b) => [b.id, b])),
      tagName: new Map(d.tags.map((t) => [t.id, t.name])),
      flavorAxes: d.flavorAxes,
    };

    const areaSel = $("#nationalArea");
    if (areaSel && areaSel.options.length <= 1) {
      areaSel.insertAdjacentHTML("beforeend", areas.map((a) => `<option value="${a.id}">${esc(a.name)}</option>`).join(""));
    }
    return nationalData;
  }

  async function loadFavs() {
    try {
      const all = await SL.db.favGetAll();
      natFavs = new Map(all.filter((f) => Number.isInteger(f.brandId)).map((f) => [f.brandId, f.addedAt || 0]));
    } catch (err) {
      console.error("お気に入りを読み込めませんでした", err);
    }
  }

  const starLabel = (b, on) => `${b ? b.name : "この銘柄"}を${on ? "お気に入りから外す" : "お気に入りに登録"}`;

  function setDetailStar(brandId) {
    const { $ } = SL;
    const on = natFavs.has(brandId);
    const b = nationalData && nationalData.byId.get(brandId);
    const btn = $("#nationalDetailStar");
    btn.setAttribute("aria-pressed", String(on));
    btn.textContent = on ? "★" : "☆";
    btn.setAttribute("aria-label", starLabel(b, on));
  }

  function showFavState(brandId) {
    const on = natFavs.has(brandId);
    const b = nationalData && nationalData.byId.get(brandId);
    document.querySelectorAll(`.nstar[data-star-id="${brandId}"]`).forEach((btn) => {
      btn.setAttribute("aria-pressed", String(on));
      btn.textContent = on ? "★" : "☆";
      btn.setAttribute("aria-label", starLabel(b, on));
    });
    if (nationalDetailId === brandId) setDetailStar(brandId);
  }

  async function toggleFav(brandId) {
    const { $, showToast } = SL;
    const on = !natFavs.has(brandId);
    const prev = natFavs.get(brandId);
    if (on) natFavs.set(brandId, Date.now());
    else natFavs.delete(brandId);
    showFavState(brandId);
    try {
      await SL.db.favWrite(brandId, on, on ? natFavs.get(brandId) : undefined);
    } catch (err) {
      console.error("お気に入りを保存できませんでした", err);
      if (on) natFavs.delete(brandId);
      else natFavs.set(brandId, prev || Date.now());
      showFavState(brandId);
      showToast("お気に入りを保存できませんでした");
      return;
    }
    showToast(on ? "お気に入りに登録しました" : "お気に入りから外しました");
    if (!on && $("#nationalFavBtn").getAttribute("aria-pressed") === "true") renderNational();
    renderZukanFavs();
  }

  function sameBrandRecords(b) {
    const { sameText } = SL;
    const records = (SL.state && SL.state.records) || [];
    if (!b.name || !b.breweryName) return [];
    const name = sameText(b.name);
    const brewery = sameText(b.breweryName);
    return records.filter((r) => sameText(r.name) === name && sameText(r.breweryName) === brewery);
  }

  function renderZukanFavs() {
    const { $, esc, normalizeSearch, tokkuriSvg } = SL;
    const sec = $("#zukanFavSection");
    if (!natFavs.size) {
      sec.hidden = true;
      $("#zukanFavGrid").innerHTML = "";
      return;
    }
    let data;
    try {
      data = loadNational();
    } catch (err) {
      console.error("全国図鑑のデータを読み込めませんでした", err);
      sec.hidden = true;
      return;
    }
    const q = normalizeSearch($("#zukanSearch").value.trim());
    // 図鑑にない銘柄IDは表示しない(★の記録自体は消さずに残す)
    let items = [...natFavs.keys()].map((id) => data.byId.get(id)).filter(Boolean);
    if (q) items = items.filter((b) => b.key.includes(q));
    items.sort((a, b) => a.name.localeCompare(b.name, "ja") || a.breweryName.localeCompare(b.breweryName, "ja") || a.id - b.id);
    $("#zukanFavCount").textContent = `${natFavs.size}銘柄`;
    $("#zukanFavGrid").innerHTML = items.map((b) => {
      const n = sameBrandRecords(b).length;
      return `
        <button type="button" class="zcard" data-fav-brand-id="${b.id}" aria-label="${esc(b.name)}(お気に入りの銘柄)の詳細を見る">
          <div class="zphoto">
            ${tokkuriSvg(44)}
            <span class="zno zstar">★ お気に入り</span>
          </div>
          <div class="zbody">
            <div class="zname">${esc(b.name)}</div>
            <div class="zsub">${esc(b.breweryName || "酒蔵不明")}</div>
            <div class="zsub">${esc([b.areaId > 0 ? b.areaName : "", n ? `記録あり ${n}件` : "未記録"].filter(Boolean).join(" ・ "))}</div>
          </div>
        </button>`;
    }).join("");
    $("#zukanFavEmpty").hidden = items.length > 0;
    sec.hidden = false;
  }

  function queryNational({ query = "", areaId = "", sort = "area", favOnly = false } = {}) {
    const { normalizeSearch } = SL;
    const q = normalizeSearch(query.trim());
    let arr = nationalData.brands;
    if (favOnly) arr = arr.filter((b) => natFavs.has(b.id));
    if (areaId !== "") arr = arr.filter((b) => String(b.areaId) === areaId);
    if (q) arr = arr.filter((b) => b.key.includes(q));
    const byName = (a, b) => a.name.localeCompare(b.name, "ja") || a.breweryName.localeCompare(b.breweryName, "ja") || a.id - b.id;
    return arr.slice().sort(sort === "name" ? byName : (a, b) => a.areaOrder - b.areaOrder || byName(a, b));
  }

  function nationalCardHtml(b) {
    const { esc, tokkuriSvg } = SL;
    const on = natFavs.has(b.id);
    return `
      <div class="ncard-wrap">
        <button type="button" class="ncard" data-brand-id="${b.id}" aria-label="${esc(b.name)}(${esc(b.breweryName || "酒蔵不明")}・${esc(b.areaName || "地域不明")})の詳細を見る">
          <span class="nicon" aria-hidden="true">${tokkuriSvg(18)}</span>
          <span class="ntext">
            <span class="nname">${esc(b.name)}</span>
            <span class="nsub">${esc(b.breweryName || "酒蔵不明")}</span>
            <span class="nsub">${esc(b.areaName || "地域不明")}</span>
          </span>
        </button>
        <button type="button" class="nstar" data-star-id="${b.id}" aria-pressed="${on}" aria-label="${esc(starLabel(b, on))}">${on ? "★" : "☆"}</button>
      </div>`;
  }

  function flavorAxisLabel(axis, index) {
    return axis && axis.confirmed && axis.name ? axis.name : `項目${index + 1}（名称確認中）`;
  }

  function openNationalDetail(id) {
    const { $, esc, tokkuriSvg } = SL;
    if (!nationalData) {
      try { loadNational(); } catch (_) { return; }
    }
    const b = nationalData.byId.get(id);
    if (!b) return;
    $("#nationalDetailName").textContent = b.name;
    $("#nationalDetailSub").textContent = `${b.breweryName || "酒蔵不明"} ・ ${b.areaName || "地域不明"}`;

    $("#nationalDetailPhoto").innerHTML = tokkuriSvg(30);
    const item = (k, v) => `
      <div class="detail-item">
        <div class="k">${k}</div>
        <div class="v ${v ? "" : "empty-v"} fvn">${v ? esc(v) : "データなし"}</div>
      </div>`;
    $("#nationalDetailSpec").innerHTML = [
      ["産地", b.areaId > 0 ? b.areaName : null],
      ["使用米", null],
      ["アルコール度数", null],
      ["精米歩合", null],
      ["日本酒度", null],
      ["酸度", null],
    ].map(([k, v]) => item(k, v)).join("");
    $("#nationalDetailTaste").innerHTML = [
      ["甘口・中間・辛口", null],
      ["飲用温度", null],
    ].map(([k, v]) => item(k, v)).join("");
    setDetailStar(b.id);

    const axes = nationalData.flavorAxes || [];
    if (b.flavor && b.flavor.length === 6) {
      const hasUnconfirmed = axes.some((a) => !a.confirmed);
      $("#nationalDetailFlavor").innerHTML = b.flavor.map((v, i) => {
        const label = flavorAxisLabel(axes[i], i);
        const n = Math.max(0, Math.min(100, Number(v) || 0));
        const unconfirmed = !(axes[i] && axes[i].confirmed);
        return `
          <div class="nd-row" role="img" aria-label="${esc(label)} ${n}/100">
            <span class="nd-label${unconfirmed ? " unconfirmed" : ""}">${esc(label)}</span>
            <span class="nd-track"><span class="nd-fill" style="width:${n}%"></span></span>
            <span class="nd-val">${n}</span>
          </div>`;
      }).join("") + (hasUnconfirmed
        ? `<p class="nd-note">項目5・項目6の正式な名前は、さけのわに確認中です。</p>`
        : "");
    } else {
      $("#nationalDetailFlavor").innerHTML = `<p class="nd-none">味わいデータはありません</p>`;
    }

    const tags = b.tagIds.map((t) => nationalData.tagName.get(t)).filter(Boolean);
    $("#nationalDetailTags").innerHTML = tags.length
      ? `<div class="nd-tags">${tags.map((t) => `<span class="nd-tag">${esc(t)}</span>`).join("")}</div>`
      : `<p class="nd-none">味わいの言葉はありません</p>`;

    nationalDetailId = b.id;
    const dup = sameBrandRecords(b);
    $("#nationalDetailDup").hidden = dup.length === 0;
    $("#nationalDetailDup").textContent = dup.length
      ? `同じ銘柄・同じ酒蔵の記録がすでに${dup.length}件あります。新しく記録すると、別の記録として追加されます。`
      : "";

    $("#nationalDetailOverlay").hidden = false;
    $("#nationalDetailOverlay .sheet").scrollTop = 0;
  }

  function closeNationalDetail() {
    SL.$("#nationalDetailOverlay").hidden = true;
  }

  function recordFromNational() {
    const { $, showToast } = SL;
    if (!nationalData || nationalDetailId == null) return;
    const b = nationalData.byId.get(nationalDetailId);
    if (!b) return;
    const dupCount = sameBrandRecords(b).length;
    closeNationalDetail();
    SL.app.openForm(null);
    $("#fName").value = b.name || "";
    $("#fBrewery").value = b.breweryName || "";
    $("#fRegion").value = b.areaId > 0 ? (b.areaName || "") : "";
    if (dupCount) showToast(`同じ銘柄・同じ酒蔵の記録がすでに${dupCount}件あります`, 5000);
  }

  /* ---------------- 全国図鑑から探して入力 ----------------
     ・空欄の項目だけ最初からチェックあり(すでに入力済みの項目はチェックを外した状態で表示し、意図しない上書きを防ぐ)
     ・同じ値の項目は変更なしとして表示
     ・チェックを付けた項目だけ入力欄に反映する(ここでは保存しない) */
  function importAllSame(b) {
    const { $, sameText } = SL;
    const pairs = IMPORT_FIELDS.map(([field, , get]) => [field, get(b).trim()]).filter(([, v]) => v);
    return pairs.length > 0 && pairs.every(([field, v]) => sameText($("#" + field).value.trim()) === sameText(v));
  }

  function openImportNational() {
    const { $, showToast } = SL;
    try {
      loadNational();
    } catch (err) {
      console.error("全国図鑑のデータを読み込めませんでした", err);
      showToast("全国図鑑のデータを読み込めませんでした");
      return;
    }
    importBrandId = null;
    $("#importStepSearch").hidden = false;
    $("#importStepConfirm").hidden = true;
    $("#importSearch").value = $("#fName").value.trim();
    renderImportList();
    $("#importOverlay").hidden = false;
    $("#importOverlay .sheet").scrollTop = 0;
    $("#importSearch").focus();
  }

  function closeImportNational() {
    SL.$("#importOverlay").hidden = true;
  }

  function renderImportList() {
    const { $, esc } = SL;
    const q = $("#importSearch").value.trim();
    if (!q) {
      $("#importCount").textContent = "銘柄名・酒蔵名・都道府県を入力してください";
      $("#importList").innerHTML = "";
      return;
    }
    const found = queryNational({ query: q, sort: "name" });
    $("#importCount").textContent = found.length === 0
      ? "見つかりませんでした。言葉を変えてみてください"
      : found.length > IMPORT_MAX
        ? `${found.length.toLocaleString()}件見つかりました(上位${IMPORT_MAX}件を表示。言葉を足すと絞り込めます)`
        : `${found.length.toLocaleString()}件見つかりました`;
    $("#importList").innerHTML = found.slice(0, IMPORT_MAX).map((b) => `
      <button type="button" class="import-cand" data-import-id="${b.id}">
        <span class="ic-name">${esc(b.name)}${importAllSame(b) ? `<span class="ic-now">入力済み</span>` : ""}</span>
        <span class="ic-sub">${esc(b.breweryName || "酒蔵不明")} ・ ${esc(b.areaName || "地域不明")}</span>
      </button>`).join("");
  }

  function showImportConfirm(id) {
    const { $, esc, sameText } = SL;
    const b = nationalData && nationalData.byId.get(id);
    if (!b) return;
    importBrandId = id;
    $("#importPicked").textContent = `${b.name}(${b.breweryName || "酒蔵不明"} ・ ${b.areaName || "地域不明"})`;
    let applicable = 0;
    $("#importFields").innerHTML = IMPORT_FIELDS.map(([field, label, get]) => {
      const value = get(b).trim();
      if (!value) return "";
      const current = $("#" + field).value.trim();
      if (sameText(current) === sameText(value)) {
        return `<div class="import-row same"><span class="ir-body"><span class="ir-k">${label}</span>
          <span class="ir-v">今の入力と同じです(変更しません):${esc(value)}</span></span></div>`;
      }
      applicable++;
      // 空欄の項目だけ最初からチェックあり。入力済みの項目はチェックなしにして誤上書きを防ぐ
      const checkedAttr = current === "" ? " checked" : "";
      return `
        <label class="import-row">
          <input type="checkbox" data-import-field="${field}"${checkedAttr}>
          <span class="ir-body">
            <span class="ir-k">${label}</span>
            <span class="ir-v">今の入力:${current ? esc(current) : "(空欄)"}</span>
            <span class="ir-v">全国図鑑:${esc(value)}</span>
          </span>
        </label>`;
    }).join("") || `<p class="import-note">全国図鑑に入力できる項目がありません。</p>`;

    importApplicable = applicable;
    const already = applicable === 0 && importAllSame(b);
    $("#importAlready").textContent = already ? IMPORT_ALREADY_MSG : "";
    $("#importAlready").hidden = !already;
    $("#importApplyBtn").disabled = false;
    $("#importApplyBtn").textContent = applicable === 0 ? "閉じる" : "反映する";
    $("#importStepSearch").hidden = true;
    $("#importStepConfirm").hidden = false;
    $("#importOverlay .sheet").scrollTop = 0;
  }

  function applyImportNational() {
    const { $, showToast } = SL;
    const b = nationalData && importBrandId != null && nationalData.byId.get(importBrandId);
    if (!b) return;
    if (importApplicable === 0) {
      closeImportNational();
      showToast(importAllSame(b) ? IMPORT_ALREADY_MSG + "。入力欄は変更していません" : "入力欄は変更していません", 4000);
      return;
    }
    const filled = [];
    document.querySelectorAll("#importFields input[data-import-field]:checked").forEach((cb) => {
      const field = cb.getAttribute("data-import-field");
      const def = IMPORT_FIELDS.find(([f]) => f === field);
      const value = def ? def[2](b).trim() : "";
      if (!value) return;
      $("#" + field).value = value;
      filled.push(def[1]);
    });
    closeImportNational();
    showToast(filled.length
      ? `${filled.join("・")}を入力欄に入れました。「保存」を押すと記録されます`
      : "入力欄は変更していません", 4000);
  }

  function showMoreNational() {
    const { $ } = SL;
    const next = nationalResult.slice(nationalShown, nationalShown + NATIONAL_PAGE);
    $("#nationalList").insertAdjacentHTML("beforeend", next.map(nationalCardHtml).join(""));
    nationalShown += next.length;
    const rest = nationalResult.length - nationalShown;
    $("#nationalMore").hidden = rest <= 0;
    $("#nationalMore").textContent = `もっと見る(残り${rest.toLocaleString()}件)`;
  }

  function renderNational() {
    const { $ } = SL;
    if (!nationalData) return;
    nationalRendered = true;
    nationalResult = queryNational({
      query: $("#nationalSearch").value,
      areaId: $("#nationalArea").value,
      sort: $("#nationalSort").value,
      favOnly: $("#nationalFavBtn").getAttribute("aria-pressed") === "true",
    });
    const total = nationalData.brands.length;
    $("#nationalCount").textContent = nationalResult.length === total
      ? `全国 ${total.toLocaleString()}銘柄`
      : `${nationalResult.length.toLocaleString()}銘柄が見つかりました(全 ${total.toLocaleString()}銘柄)`;
    $("#nationalList").innerHTML = "";
    nationalShown = 0;
    $("#nationalEmpty").hidden = nationalResult.length > 0;
    showMoreNational();
  }

  function setZukanMode(mode) {
    const { $, showToast } = SL;
    let national = mode === "national";
    if (national && !nationalRendered) {
      try {
        loadNational();
        renderNational();
      } catch (err) {
        console.error("全国図鑑のデータを読み込めませんでした", err);
        showToast("全国図鑑のデータを読み込めませんでした");
        national = false;
      }
    }
    $("#view-zukan").setAttribute("data-mode", national ? "national" : "mine");
    document.querySelectorAll(".zukan-mode-btn").forEach((btn) => {
      btn.setAttribute("aria-pressed", String(btn.getAttribute("data-zukan-mode") === (national ? "national" : "mine")));
    });
    $("#nationalPanel").hidden = !national;
    $("#nationalControls").hidden = !national;
  }

  function init() {
    const { $ } = SL;
    $("#nationalDetailRecord").addEventListener("click", recordFromNational);
    $("#importNationalBtn").addEventListener("click", openImportNational);
    $("#importSearch").addEventListener("input", renderImportList);
    $("#importList").addEventListener("click", (e) => {
      const cand = e.target.closest("[data-import-id]");
      if (cand) showImportConfirm(Number(cand.getAttribute("data-import-id")));
    });
    $("#importBackBtn").addEventListener("click", () => {
      $("#importStepConfirm").hidden = true;
      $("#importStepSearch").hidden = false;
    });
    $("#importApplyBtn").addEventListener("click", applyImportNational);
    $("#importCloseBtn").addEventListener("click", closeImportNational);
    $("#importOverlay").addEventListener("click", (e) => { if (e.target.id === "importOverlay") closeImportNational(); });

    $("#nationalList").addEventListener("click", (e) => {
      const star = e.target.closest(".nstar");
      if (star) {
        toggleFav(Number(star.getAttribute("data-star-id")));
        return;
      }
      const card = e.target.closest(".ncard");
      if (card) openNationalDetail(Number(card.getAttribute("data-brand-id")));
    });
    $("#nationalDetailStar").addEventListener("click", () => {
      if (nationalDetailId != null) toggleFav(nationalDetailId);
    });
    $("#zukanFavGrid").addEventListener("click", (e) => {
      const card = e.target.closest("[data-fav-brand-id]");
      if (card) openNationalDetail(Number(card.getAttribute("data-fav-brand-id")));
    });
    $("#zukanSearch").addEventListener("input", renderZukanFavs);
    $("#nationalFavBtn").addEventListener("click", () => {
      const btn = $("#nationalFavBtn");
      btn.setAttribute("aria-pressed", String(btn.getAttribute("aria-pressed") !== "true"));
      renderNational();
    });
    $("#nationalDetailClose").addEventListener("click", closeNationalDetail);
    $("#nationalDetailBack").addEventListener("click", closeNationalDetail);
    $("#nationalDetailOverlay").addEventListener("click", (e) => {
      if (e.target.id === "nationalDetailOverlay") closeNationalDetail();
    });

    $("#nationalSearch").addEventListener("input", renderNational);
    $("#nationalArea").addEventListener("change", renderNational);
    $("#nationalSort").addEventListener("change", renderNational);
    $("#nationalMore").addEventListener("click", showMoreNational);

    document.querySelectorAll(".zukan-mode-btn").forEach((btn) => {
      btn.addEventListener("click", () => setZukanMode(btn.getAttribute("data-zukan-mode")));
    });
    setZukanMode("mine");
  }

  SL.national = {
    init,
    loadNational,
    loadFavs,
    renderZukanFavs,
    renderNational,
    setZukanMode,
    openNationalDetail,
    closeNationalDetail,
    closeImportNational,
    queryNational,
    sameBrandRecords,
    getFavCount: () => natFavs.size,
  };
})();
