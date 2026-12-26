/* アプリ本体: 画面遷移・ホーム・酒の記録・わたしの図鑑・詳細・入力フォーム・削除確認・拡大表示・起動処理 */
(function () {
  "use strict";

  const SL = (window.SakeLog = window.SakeLog || {});
  const VIEWS = ["home", "records", "zukan", "pairing", "settings"];

  const state = {
    records: [],
    currentEditId: null,
    currentPhotos: [],
    currentDetail: null,
    lightboxPhotos: [],
    lightboxIndex: 0,
    pendingDeleteId: null,
    cardMenuId: null,
    currentLevels: {},
    currentServing: null,
    currentSweetDry: null,
    currentRarity: null,
    currentLegacyTaste: null,
  };
  SL.state = state;

  /* ---------------- 一覧・ホーム・わたしの図鑑 ---------------- */
  function computeFiltered() {
    const { $ } = SL;
    const q = $("#searchInput").value.trim().toLowerCase();
    const favOnly = $("#favFilterBtn").getAttribute("aria-pressed") === "true";
    const sort = $("#sortSel").value;
    let arr = state.records.slice();
    if (q) arr = arr.filter((r) => (r.name || "").toLowerCase().includes(q));
    if (favOnly) arr = arr.filter((r) => r.isFavorite);
    arr.sort((a, b) => {
      if (sort === "fav") {
        if (!!a.isFavorite !== !!b.isFavorite) return a.isFavorite ? -1 : 1;
        return (b.tastedDate || "").localeCompare(a.tastedDate || "");
      }
      if (sort === "old") return (a.tastedDate || "").localeCompare(b.tastedDate || "");
      return (b.tastedDate || "").localeCompare(a.tastedDate || "");
    });
    return arr;
  }

  function recordCardHtml(r, withMenu) {
    const { esc, tokkuriSvg, heartSvg, sweetDryLabel, sweetDryOf, servingLabel } = SL;
    const thumb = r.photos && r.photos.length
      ? `<img src="${esc(r.photos[0])}" alt="">`
      : tokkuriSvg(22);
    const metaBits = [];
    if (r.breweryName) metaBits.push(esc(r.breweryName));
    if (r.region) metaBits.push(esc(r.region));
    if (r.tastedDate) metaBits.push(esc(r.tastedDate));
    const tagBits = [];
    const sd = sweetDryLabel(sweetDryOf(r));
    if (sd) tagBits.push(sd);
    const sv = servingLabel(r.servingStyle);
    if (sv) tagBits.push(sv);
    if (r.price != null && r.price !== "") tagBits.push("参考¥" + Number(r.price).toLocaleString());
    const favIcon = r.isFavorite ? heartSvg(true) : "";
    return `
      <div class="card-wrap">
      <button type="button" class="card" data-id="${esc(r.id)}"${withMenu ? "" : ' style="padding-right:10px"'}>
        <div class="thumb">${thumb}</div>
        <div class="body">
          <div class="row1">
            <span class="name">${esc(r.name) || "(銘柄名未入力)"}</span>
            <span class="fav">${favIcon}</span>
          </div>
          <div class="meta">${metaBits.map((m) => `<span>${m}</span>`).join("")}</div>
          ${tagBits.length ? `<div class="meta" style="color:var(--indigo);font-weight:500;">${tagBits.map((m) => `<span>${esc(m)}</span>`).join("")}</div>` : ""}
        </div>
      </button>
      ${withMenu ? `<button type="button" class="card-menu-btn" data-id="${esc(r.id)}" aria-label="この記録の操作" aria-haspopup="menu">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor"><circle cx="12" cy="5" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="12" cy="19" r="2"/></svg>
      </button>` : ""}
      </div>`;
  }

  function renderList() {
    const { $ } = SL;
    const arr = computeFiltered();
    $("#countLabel").textContent = state.records.length + "件の記録";
    const list = $("#list");
    const empty = $("#emptyState");

    if (state.records.length === 0) {
      empty.hidden = false;
      empty.querySelector("h2").textContent = "まだ記録がありません";
      empty.querySelector("p").textContent = "右下の + ボタンから、最初の一杯を記録してみましょう";
      list.innerHTML = "";
      return;
    }
    if (arr.length === 0) {
      empty.hidden = false;
      empty.querySelector("h2").textContent = "見つかりませんでした";
      empty.querySelector("p").textContent = "検索条件やフィルターを変えてみてください";
      list.innerHTML = "";
      return;
    }
    empty.hidden = true;
    list.innerHTML = arr.map((r) => recordCardHtml(r, true)).join("");
    list.querySelectorAll(".card").forEach((card) => {
      card.addEventListener("click", () => openDetail(card.getAttribute("data-id")));
    });
    list.querySelectorAll(".card-menu-btn").forEach((btn) => {
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        openCardMenu(btn, btn.getAttribute("data-id"));
      });
    });
  }

  function renderHome() {
    const { $ } = SL;
    $("#homeCount").textContent = state.records.length + "件の記録";
    const recent = state.records.slice().sort((a, b) =>
      (b.tastedDate || "").localeCompare(a.tastedDate || "") || (b.createdAt || 0) - (a.createdAt || 0)
    ).slice(0, 3);
    $("#homeRecent").innerHTML = recent.map((r) => recordCardHtml(r, false)).join("");
    $("#homeEmpty").hidden = recent.length > 0;
    $("#homeRecent").querySelectorAll(".card").forEach((card) => {
      card.addEventListener("click", () => openDetail(card.getAttribute("data-id")));
    });
  }

  function collectionNumbers(list) {
    const ordered = list.slice().sort((a, b) =>
      (a.createdAt || 0) - (b.createdAt || 0) || String(a.id).localeCompare(String(b.id))
    );
    const no = new Map();
    ordered.forEach((r, i) => no.set(r.id, i + 1));
    return no;
  }

  function queryCollection(list, { query = "", favOnly = false, sort = "reg" } = {}) {
    const no = collectionNumbers(list);
    const q = query.trim().toLowerCase();
    let arr = list.slice();
    if (q) {
      arr = arr.filter((r) => [r.name, r.breweryName, r.region, r.riceVariety]
        .some((v) => (v || "").toLowerCase().includes(q)));
    }
    if (favOnly) arr = arr.filter((r) => r.isFavorite);
    const byNo = (a, b) => no.get(a.id) - no.get(b.id);
    const desc = (key) => (a, b) => (b[key] != null ? b[key] : -Infinity) - (a[key] != null ? a[key] : -Infinity) || byNo(a, b);
    const cmp = {
      reg: byNo,
      new: (a, b) => (b.tastedDate || "").localeCompare(a.tastedDate || "") || byNo(a, b),
      old: (a, b) => (a.tastedDate || "\uFFFD").localeCompare(b.tastedDate || "\uFFFD") || byNo(a, b),
      name: (a, b) => (!a.name - !b.name) || (a.name || "").localeCompare(b.name || "", "ja") || byNo(a, b),
      drink: desc("drinkability"),
      rarity: desc("rarity"),
      fav: (a, b) => (!!b.isFavorite - !!a.isFavorite) || byNo(a, b),
    }[sort] || byNo;
    return arr.sort(cmp).map((r) => ({ r, no: no.get(r.id) }));
  }

  function zukanCardHtml({ r, no }) {
    const { esc, tokkuriSvg, heartSvg, sweetDryLabel, sweetDryOf } = SL;
    const photo = r.photos && r.photos.length
      ? `<img src="${esc(r.photos[0])}" alt="" loading="lazy" decoding="async">`
      : tokkuriSvg(44);
    const sub2 = [r.region, sweetDryLabel(sweetDryOf(r))].filter(Boolean).join(" ・ ");
    return `
      <button type="button" class="zcard" data-id="${esc(r.id)}">
        <div class="zphoto">
          ${photo}
          <span class="zno fvn">No.${String(no).padStart(3, "0")}</span>
          ${r.isFavorite ? `<span class="zfav" aria-label="お気に入り">${heartSvg(true)}</span>` : ""}
        </div>
        <div class="zbody">
          <div class="zname">${esc(r.name || "(銘柄名未入力)")}</div>
          <div class="zsub">${esc(r.breweryName || "酒蔵名未入力")}</div>
          ${sub2 ? `<div class="zsub">${esc(sub2)}</div>` : ""}
        </div>
      </button>`;
  }

  function renderZukan() {
    const { $ } = SL;
    const items = queryCollection(state.records, {
      query: $("#zukanSearch").value,
      favOnly: $("#zukanFavBtn").getAttribute("aria-pressed") === "true",
      sort: $("#zukanSort").value,
    });
    $("#zukanCount").textContent = state.records.length + "銘柄";
    const grid = $("#zukanGrid");
    const empty = $("#zukanEmpty");
    if (state.records.length === 0 || items.length === 0) {
      empty.hidden = false;
      empty.querySelector("h2").textContent = state.records.length === 0 ? "まだ記録がありません" : "見つかりませんでした";
      empty.querySelector("p").textContent = state.records.length === 0
        ? "「酒の記録」から登録すると、ここに図鑑として並びます"
        : "検索条件やフィルターを変えてみてください";
      grid.innerHTML = "";
      return;
    }
    empty.hidden = true;
    grid.innerHTML = items.map(zukanCardHtml).join("");
    grid.querySelectorAll(".zcard").forEach((card) => {
      card.addEventListener("click", () => openDetail(card.getAttribute("data-id")));
    });
  }

  /* ---------------- 画面遷移・カードメニュー ---------------- */
  function showView(name) {
    const { $ } = SL;
    if (!VIEWS.includes(name)) name = "home";
    VIEWS.forEach((v) => { $("#view-" + v).hidden = v !== name; });
    document.querySelectorAll(".bottom-nav [data-go]").forEach((btn) => {
      if (btn.getAttribute("data-go") === name) btn.setAttribute("aria-current", "page");
      else btn.removeAttribute("aria-current");
    });
    $("#addBtn").hidden = !(name === "home" || name === "records");
    closeCardMenu();
    window.scrollTo(0, 0);
  }

  function goView(name) {
    if (location.hash === "#" + name) showView(name);
    else location.hash = name;
  }

  function openCardMenu(anchor, id) {
    const { $ } = SL;
    const menu = $("#cardMenu");
    if (!menu.hidden && state.cardMenuId === id) {
      closeCardMenu();
      return;
    }
    state.cardMenuId = id;
    const r = anchor.getBoundingClientRect();
    menu.hidden = false;
    const top = Math.min(r.bottom + 4, window.innerHeight - menu.offsetHeight - 8);
    menu.style.top = Math.max(8, top) + "px";
    menu.style.left = Math.max(8, r.right - menu.offsetWidth) + "px";
    $("#cardMenuEdit").focus();
  }

  function closeCardMenu() {
    SL.$("#cardMenu").hidden = true;
    state.cardMenuId = null;
  }

  /* ---------------- 入力フォーム ---------------- */
  function setVal(sel, text) {
    const el = SL.$(sel);
    el.textContent = text || "未設定";
    el.classList.toggle("on", !!text);
  }

  function renderLevels() {
    const { $, TASTING_ITEMS, LEVEL_LABELS, renderSeg } = SL;
    $("#levelsBox").innerHTML = TASTING_ITEMS.map(([key, name]) => {
      const v = state.currentLevels[key] || null;
      return `
        <div class="level-row">
          <div class="level-name"><b>${name}</b><small class="${v ? "on" : ""}">${v ? LEVEL_LABELS[v] : "未評価"}</small></div>
          <div class="seg" data-key="${key}" role="group" aria-label="${name}"></div>
        </div>`;
    }).join("");
    $("#levelsBox").querySelectorAll(".seg").forEach((box) => {
      const key = box.getAttribute("data-key");
      const name = TASTING_ITEMS.find(([k]) => k === key)[1];
      renderSeg(box, [1, 2, 3, 4, 5].map((n) => [n, String(n)]), state.currentLevels[key] || null, (v) => {
        state.currentLevels[key] = v;
        renderLevels();
      }, name + " ");
    });
  }

  function renderServing() {
    const { $, SERVING_STYLES, servingLabel } = SL;
    $("#servingBox").innerHTML = SERVING_STYLES.map(([code]) =>
      `<button type="button" class="chip" data-code="${code}" aria-pressed="${state.currentServing === code}">${servingLabel(code)}</button>`
    ).join("");
    $("#servingBox").querySelectorAll(".chip").forEach((btn) => {
      btn.addEventListener("click", () => {
        const code = btn.getAttribute("data-code");
        state.currentServing = state.currentServing === code ? null : code;
        renderServing();
      });
    });
    setVal("#servingVal", servingLabel(state.currentServing));
  }

  function renderSweetDry() {
    const { $, SWEET_DRY, sweetDryLabel, renderSeg } = SL;
    renderSeg($("#sweetDryBox"), SWEET_DRY, state.currentSweetDry, (v) => {
      state.currentSweetDry = v;
      renderSweetDry();
    });
    setVal("#sweetDryVal", sweetDryLabel(state.currentSweetDry));
  }

  function renderRarity() {
    const { $, RARITY_LABELS, renderSeg } = SL;
    renderSeg($("#rarityBox"), [1, 2, 3, 4, 5].map((n) => [n, String(n)]), state.currentRarity, (v) => {
      state.currentRarity = v;
      renderRarity();
    }, "レア度 ");
    setVal("#rarityVal", state.currentRarity ? RARITY_LABELS[state.currentRarity] : null);
  }

  function validatePolish(showAll) {
    const { $, parsePolish } = SL;
    const t = $("#fPolish").value;
    const ok = t.trim() === "" || parsePolish(t) != null;
    if (showAll || t.trim() !== "") {
      $("#polishError").hidden = ok;
      $("#fPolish").classList.toggle("invalid", !ok);
    }
    return ok;
  }

  function validateSpecs(showAll) {
    const { $, parseSmv, parseAcidity } = SL;
    const smvText = $("#fSmv").value;
    const acText = $("#fAcidity").value;
    const smvOk = smvText.trim() === "" || parseSmv(smvText) != null;
    const acOk = acText.trim() === "" || parseAcidity(acText) != null;
    if (showAll || smvText.trim() !== "") {
      $("#smvError").hidden = smvOk;
      $("#fSmv").classList.toggle("invalid", !smvOk);
    }
    if (showAll || acText.trim() !== "") {
      $("#acidityError").hidden = acOk;
      $("#fAcidity").classList.toggle("invalid", !acOk);
    }
    return { smvOk, acOk };
  }

  function clearSpecErrors() {
    const { $ } = SL;
    $("#smvError").hidden = true;
    $("#acidityError").hidden = true;
    $("#fSmv").classList.remove("invalid");
    $("#fAcidity").classList.remove("invalid");
  }

  function renderPhotoRow() {
    const { $, esc } = SL;
    const row = $("#photoRow");
    const thumbs = state.currentPhotos.map((src, i) => `
      <div class="photo-item">
        <div class="photo-thumb">
          <img src="${esc(src)}" alt="${i === 0 ? "代表写真" : "写真"}">
          ${i === 0 ? `<span class="main-badge">代表</span>` : ""}
          <button type="button" class="rm" data-i="${i}" aria-label="写真を削除">✕</button>
        </div>
        <div class="photo-move">
          <button type="button" data-move="-1" data-i="${i}" aria-label="この写真を前へ" ${i === 0 ? "disabled" : ""}>◀</button>
          <button type="button" data-move="1" data-i="${i}" aria-label="この写真を後ろへ" ${i === state.currentPhotos.length - 1 ? "disabled" : ""}>▶</button>
        </div>
      </div>`).join("");
    const canAdd = state.currentPhotos.length < 6;
    row.innerHTML = thumbs + (canAdd ? `
      <button type="button" class="photo-add" id="photoAddBtn">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 5v14M5 12h14"/></svg>
        <span>追加</span>
      </button>` : "");

    row.querySelectorAll(".rm").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.currentPhotos.splice(Number(btn.getAttribute("data-i")), 1);
        renderPhotoRow();
      });
    });
    row.querySelectorAll("[data-move]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const i = Number(btn.getAttribute("data-i"));
        const j = i + Number(btn.getAttribute("data-move"));
        if (j < 0 || j >= state.currentPhotos.length) return;
        const [moved] = state.currentPhotos.splice(i, 1);
        state.currentPhotos.splice(j, 0, moved);
        renderPhotoRow();
      });
    });
    const addBtn = $("#photoAddBtn");
    if (addBtn) addBtn.addEventListener("click", openPhotoChoice);
    $("#ocrBtn").hidden = state.currentPhotos.length === 0;
  }

  async function addPhotoFiles(fileList) {
    const { $, showToast } = SL;
    const all = Array.from(fileList || []);
    if (all.length === 0) return;
    const files = all.slice(0, 6 - state.currentPhotos.length);
    const addBtn = $("#photoAddBtn");
    if (addBtn) {
      addBtn.disabled = true;
      addBtn.querySelector("span").textContent = "読込中";
    }
    const errors = [];
    for (const f of files) {
      try {
        const dataUrl = await SL.image.resizeImageFile(f);
        state.currentPhotos.push(dataUrl);
      } catch (err) {
        console.error("写真の読み込みに失敗しました", f && f.name, err);
        errors.push((err && err.message) || "読み込めませんでした");
      }
    }
    renderPhotoRow();
    if (errors.length === 1) showToast(errors[0]);
    else if (errors.length > 1) showToast(errors.length + "枚の写真を読み込めませんでした(" + errors[0] + ")");
    else if (all.length > files.length) showToast("写真は最大6枚まで登録できます");
  }

  function resetForm() {
    const { $, todayStr } = SL;
    state.currentEditId = null;
    state.currentPhotos = [];
    $("#formTitle").textContent = "新しい記録";
    $("#fName").value = "";
    $("#fBrewery").value = "";
    $("#fRegion").value = "";
    $("#fRice").value = "";
    $("#fPolish").value = "";
    $("#polishError").hidden = true;
    $("#fPolish").classList.remove("invalid");
    $("#fAbv").value = "";
    $("#fSmv").value = "";
    $("#fAcidity").value = "";
    clearSpecErrors();
    state.currentLevels = {};
    state.currentServing = null;
    state.currentSweetDry = null;
    state.currentRarity = null;
    state.currentLegacyTaste = null;
    renderLevels();
    renderServing();
    renderSweetDry();
    renderRarity();
    $("#fDrink").value = 3;
    $("#drinkVal").textContent = "3";
    $("#fPrice").value = "";
    $("#fDate").value = todayStr();
    $("#fNotes").value = "";
    $("#fFav").checked = false;
    renderPhotoRow();
  }

  function loadFormFromRecord(r) {
    const { $, formatSmv, plainNum, TASTING_ITEMS, servingLabel, sweetDryOf, RARITY_LABELS, todayStr } = SL;
    state.currentEditId = r.id;
    state.currentPhotos = (r.photos || []).slice();
    $("#formTitle").textContent = "記録を編集";
    $("#fName").value = r.name || "";
    $("#fBrewery").value = r.breweryName || "";
    $("#fRegion").value = r.region || "";
    $("#fRice").value = r.riceVariety || "";
    $("#fPolish").value = r.polishingRatio != null ? r.polishingRatio : "";
    $("#polishError").hidden = true;
    $("#fPolish").classList.remove("invalid");
    $("#fAbv").value = r.abv != null ? r.abv : "";
    $("#fSmv").value = r.sakeMeterValue != null ? (r.sakeMeterValue === 0 ? "0" : formatSmv(r.sakeMeterValue)) : "";
    $("#fAcidity").value = r.acidity != null ? plainNum(r.acidity) : "";
    clearSpecErrors();
    state.currentLevels = {};
    TASTING_ITEMS.forEach(([key]) => { state.currentLevels[key] = r[key] != null ? r[key] : null; });
    state.currentServing = servingLabel(r.servingStyle) ? r.servingStyle : null;
    state.currentSweetDry = sweetDryOf(r);
    state.currentRarity = RARITY_LABELS[r.rarity] ? Number(r.rarity) : null;
    state.currentLegacyTaste = r.taste != null ? r.taste : null;
    renderLevels();
    renderServing();
    renderSweetDry();
    renderRarity();
    const d = r.drinkability != null ? r.drinkability : 3;
    $("#fDrink").value = d;
    $("#drinkVal").textContent = d;
    $("#fPrice").value = r.price != null ? r.price : "";
    $("#fDate").value = r.tastedDate || todayStr();
    $("#fNotes").value = r.notes || "";
    $("#fFav").checked = !!r.isFavorite;
    renderPhotoRow();
  }

  function openForm(record) {
    if (record) loadFormFromRecord(record);
    else resetForm();
    SL.$("#formOverlay").hidden = false;
    SL.$("#formOverlay .sheet").scrollTop = 0;
  }

  function closeForm() {
    SL.$("#formOverlay").hidden = true;
  }

  function openPhotoChoice() {
    SL.$("#photoChoiceLineNote").hidden = !SL.platform.isLineIab;
    SL.$("#photoChoiceOverlay").hidden = false;
  }

  function closePhotoChoice() {
    SL.$("#photoChoiceOverlay").hidden = true;
  }

  /* ---------------- 記録の詳細 ---------------- */
  function openDetail(id) {
    const { $, esc, heartSvg, tokkuriSvg, formatSmv, plainNum, sweetDryLabel, sweetDryOf, servingLabel, RARITY_LABELS, tasteDotPercent, TASTING_ITEMS, LEVEL_LABELS } = SL;
    const r = state.records.find((x) => x.id === id);
    if (!r) return;
    state.currentDetail = r;
    $("#detailName").textContent = r.name || "(銘柄名未入力)";
    $("#detailBrewery").textContent = r.breweryName || "";
    $("#detailBrewery").hidden = !r.breweryName;
    $("#detailFavBtn").innerHTML = heartSvg(!!r.isFavorite);
    $("#detailFavBtn").style.color = r.isFavorite ? "var(--vermillion)" : "var(--ink)";

    const galleryWrap = $("#detailGalleryWrap");
    if (r.photos && r.photos.length) {
      galleryWrap.innerHTML = `<div class="detail-gallery">${r.photos.map((p, i) => `<img src="${esc(p)}" data-i="${i}" alt="">`).join("")}</div>`;
      galleryWrap.querySelectorAll("img").forEach((img) => {
        img.addEventListener("click", () => openLightbox(r.photos, Number(img.getAttribute("data-i"))));
      });
    } else {
      galleryWrap.innerHTML = `<div class="detail-photo-empty">${tokkuriSvg(30)}</div>`;
    }

    const groups = {
      detailGridSpec: [
        ["産地", r.region],
        ["使用米", r.riceVariety],
        ["アルコール度数", r.abv != null ? r.abv + "%" : null],
        ["精米歩合", r.polishingRatio != null ? r.polishingRatio + "%" : null],
        ["日本酒度", r.sakeMeterValue != null ? formatSmv(r.sakeMeterValue) : null],
        ["酸度", r.acidity != null ? plainNum(r.acidity) : null],
      ],
      detailGridTaste: [
        ["甘口・中間・辛口", sweetDryLabel(sweetDryOf(r))],
        ["飲用温度", servingLabel(r.servingStyle)],
      ],
      detailGridLog: [
        ["飲んだ日", r.tastedDate],
        ["レア度", RARITY_LABELS[r.rarity] || null],
        ["参考価格", r.price != null ? "¥" + Number(r.price).toLocaleString() : null],
      ],
    };
    Object.entries(groups).forEach(([gid, items]) => {
      $("#" + gid).innerHTML = items.map(([k, v]) => `
        <div class="detail-item">
          <div class="k">${k}</div>
          <div class="v ${v ? "" : "empty-v"} fvn">${v ? esc(v) : "未入力"}</div>
        </div>`).join("");
    });

    $("#detailDrinkBar i").style.left = tasteDotPercent(r.drinkability) + "%";
    $("#detailNotes").textContent = r.notes && r.notes.trim() ? r.notes : "メモはありません";

    $("#detailLevels").innerHTML = `<h3>味わいノート <small style="font-weight:400;color:var(--ink-faint);font-size:11px;">1(弱い)〜5(強い)</small></h3>` +
      TASTING_ITEMS.map(([key, name]) => {
        const v = r[key];
        const val = v
          ? `<span><span class="dots">${[1, 2, 3, 4, 5].map((n) => `<i class="${n <= v ? "on" : ""}"></i>`).join("")}</span>${v}(${LEVEL_LABELS[v]})</span>`
          : `<span style="color:var(--ink-faint)">未評価</span>`;
        return `<div class="detail-level"><span class="k">${name}</span>${val}</div>`;
      }).join("");

    SL.print.preparePrint(r);
    $("#detailOverlay").hidden = false;
  }

  function closeDetail() {
    SL.$("#detailOverlay").hidden = true;
    state.currentDetail = null;
    SL.print.restorePrintTitle();
  }

  /* ---------------- 削除確認・拡大表示 ---------------- */
  function askDelete(id, afterClose) {
    state.pendingDeleteId = id;
    const ov = SL.$("#confirmOverlay");
    ov.hidden = false;
    ov._afterClose = afterClose;
  }

  function openLightbox(photos, idx) {
    state.lightboxPhotos = photos;
    state.lightboxIndex = idx;
    renderLightbox();
    SL.$("#lightbox").hidden = false;
  }

  function renderLightbox() {
    const { $ } = SL;
    $("#lbImg").src = state.lightboxPhotos[state.lightboxIndex];
    $("#lbCount").textContent = (state.lightboxIndex + 1) + " / " + state.lightboxPhotos.length;
    const multi = state.lightboxPhotos.length > 1;
    $("#lbPrev").style.display = multi ? "flex" : "none";
    $("#lbNext").style.display = multi ? "flex" : "none";
  }

  /* ---------------- 広告枠(現在は非表示) ---------------- */
  const AD_SETTINGS = {
    enabled: false,
    scriptUrl: "",
    fillTimeoutMs: 8000,
  };
  function hideAdSlot() {
    document.body.classList.remove("ads-on");
    SL.$("#adSlot").hidden = true;
  }
  function initAdSlot() {
    if (!AD_SETTINGS.enabled || SL.platform.isIosApp) return;
    SL.$("#adSlot").hidden = false;
    document.body.classList.add("ads-on");
    if (!AD_SETTINGS.scriptUrl) return;
    const sc = document.createElement("script");
    sc.async = true;
    sc.src = AD_SETTINGS.scriptUrl;
    sc.onerror = hideAdSlot;
    document.head.appendChild(sc);
    setTimeout(() => { if (!SL.$("#adBox").children.length) hideAdSlot(); }, AD_SETTINGS.fillTimeoutMs);
  }

  /* ---------------- 再読み込み・起動 ---------------- */
  async function reload() {
    state.records = await SL.db.dbGetAll();
    renderList();
    renderHome();
    renderZukan();
    SL.pairing.renderPairingRecordOptions();
    await SL.national.loadFavs();
    SL.national.renderZukanFavs();
  }

  function bindEvents() {
    const { $, showToast, parsePolish, parseSmv, parseAcidity, LEGACY_TASTE, todayStr } = SL;

    window.addEventListener("hashchange", () => showView(location.hash.slice(1)));
    document.querySelectorAll("[data-go]").forEach((el) => {
      el.addEventListener("click", () => goView(el.getAttribute("data-go")));
    });

    // 外部リンク(スマホアプリ版では外部ブラウザで開く)
    document.addEventListener("click", (e) => {
      const a = e.target.closest("a[data-external]");
      if (a && SL.platform.isNative) {
        e.preventDefault();
        SL.platform.openExternal(a.href);
      }
    });

    // アプリ内プライバシーポリシー表示(スマホアプリ版・iOSプレビューではシート内でオフライン表示)
    const privacyLink = $("#privacyLink");
    if (privacyLink) {
      privacyLink.addEventListener("click", (e) => {
        if (!SL.platform.isNative && !SL.platform.isIosApp) return;
        e.preventDefault();
        const frame = $("#privacyFrame");
        if (frame && !frame.getAttribute("src")) frame.setAttribute("src", "privacy.html");
        $("#privacyOverlay").hidden = false;
      });
    }
    $("#privacyCloseBtn").addEventListener("click", () => { $("#privacyOverlay").hidden = true; });
    $("#privacyOverlay").addEventListener("click", (e) => { if (e.target.id === "privacyOverlay") $("#privacyOverlay").hidden = true; });

    // LINE内ブラウザ案内(Web版のみ)
    if (SL.platform.isLineIab) $("#lineNotice").hidden = false;
    $("#lineNoticeClose").addEventListener("click", () => { $("#lineNotice").hidden = true; });

    // カードメニュー
    document.addEventListener("click", (e) => {
      if (!$("#cardMenu").hidden && !e.target.closest("#cardMenu") && !e.target.closest(".card-menu-btn")) closeCardMenu();
    });
    document.addEventListener("keydown", (e) => { if (e.key === "Escape") closeCardMenu(); });
    window.addEventListener("scroll", closeCardMenu, { passive: true });
    $("#cardMenuEdit").addEventListener("click", () => {
      const r = state.records.find((x) => x.id === state.cardMenuId);
      closeCardMenu();
      if (r) openForm(r);
    });
    $("#cardMenuDelete").addEventListener("click", () => {
      const id = state.cardMenuId;
      closeCardMenu();
      if (id) askDelete(id, null);
    });

    // 検索・並べ替え・お気に入り絞り込み
    $("#searchInput").addEventListener("input", renderList);
    $("#sortSel").addEventListener("change", renderList);
    $("#favFilterBtn").addEventListener("click", () => {
      const btn = $("#favFilterBtn");
      btn.setAttribute("aria-pressed", String(btn.getAttribute("aria-pressed") !== "true"));
      renderList();
    });
    $("#zukanSearch").addEventListener("input", renderZukan);
    $("#zukanSort").addEventListener("change", renderZukan);
    $("#zukanFavBtn").addEventListener("click", () => {
      const btn = $("#zukanFavBtn");
      btn.setAttribute("aria-pressed", String(btn.getAttribute("aria-pressed") !== "true"));
      renderZukan();
    });

    // フォーム開閉・入力補助
    $("#addBtn").addEventListener("click", () => openForm(null));
    $("#formCloseBtn").addEventListener("click", closeForm);
    $("#formOverlay").addEventListener("click", (e) => { if (e.target.id === "formOverlay") closeForm(); });
    $("#fPolish").addEventListener("blur", () => validatePolish(false));
    $("#fSmv").addEventListener("blur", () => validateSpecs(false));
    $("#fAcidity").addEventListener("blur", () => validateSpecs(false));
    $("#smvSignBtn").addEventListener("click", () => {
      const t = $("#fSmv").value.trim();
      $("#fSmv").value = t.startsWith("-") ? "+" + t.slice(1) : t.startsWith("+") ? "-" + t.slice(1) : "-" + t;
    });
    $("#fDrink").addEventListener("input", (e) => { $("#drinkVal").textContent = e.target.value; });

    // 写真選択・Web画像検索・ラベルOCR
    async function handlePhotoChoice(mode) {
      closePhotoChoice();
      const remaining = 6 - state.currentPhotos.length;
      if (remaining <= 0) {
        showToast("写真は最大6枚まで登録できます");
        return;
      }
      if (SL.platform.isNative) {
        const addBtn = $("#photoAddBtn");
        if (addBtn) {
          addBtn.disabled = true;
          addBtn.querySelector("span").textContent = "読込中";
        }
        try {
          const picked = await SL.platform.pickNativePhotos(mode, remaining);
          if (picked !== null) {
            picked.forEach((url) => state.currentPhotos.push(url));
            renderPhotoRow();
            return;
          }
        } catch (err) {
          console.error("写真の取得に失敗しました", err);
          renderPhotoRow();
          showToast((err && err.message) || "写真を読み込めませんでした");
          return;
        }
        renderPhotoRow();
      }
      if (mode === "camera") $("#cameraInput").click();
      else $("#libraryInput").click();
    }

    $("#choiceCameraBtn").addEventListener("click", () => handlePhotoChoice("camera"));
    $("#choiceLibraryBtn").addEventListener("click", () => handlePhotoChoice("library"));
    $("#choiceCancelBtn").addEventListener("click", closePhotoChoice);
    $("#photoChoiceOverlay").addEventListener("click", (e) => { if (e.target.id === "photoChoiceOverlay") closePhotoChoice(); });
    $("#cameraInput").addEventListener("change", async (e) => { await addPhotoFiles(e.target.files); e.target.value = ""; });
    $("#libraryInput").addEventListener("change", async (e) => { await addPhotoFiles(e.target.files); e.target.value = ""; });

    $("#webPhotoBtn").addEventListener("click", () => {
      const words = [$("#fName").value.trim(), $("#fBrewery").value.trim()].filter(Boolean);
      if (!words.length) {
        showToast("先に銘柄名を入力してください", 3000);
        return;
      }
      const url = "https://www.google.com/search?tbm=isch&q=" + encodeURIComponent(words.join(" ") + " 日本酒");
      SL.platform.openExternal(url);
    });

    $("#ocrBtn").addEventListener("click", async () => {
      if (!state.currentPhotos.length) return;
      const btn = $("#ocrBtn");
      btn.disabled = true;
      btn.textContent = "読み取り中…(初回は時間がかかります)";
      try {
        const parsed = await SL.ocr.recognizeLabel(state.currentPhotos[0]);
        const filled = [];
        if (parsed.name && !$("#fName").value.trim()) { $("#fName").value = parsed.name; filled.push("銘柄名"); }
        if (parsed.region && !$("#fRegion").value.trim()) { $("#fRegion").value = parsed.region; filled.push("産地"); }
        if (parsed.abv != null && $("#fAbv").value === "") { $("#fAbv").value = parsed.abv; filled.push("アルコール度数"); }
        showToast(filled.length ? `写真から${filled.join("・")}を入力しました。内容を確認・修正してください。` : "ラベルから入力できる項目は見つかりませんでした。");
      } catch (err) {
        console.error("ラベルの読み取りに失敗しました", err);
        showToast("ラベルを読み取れませんでした: " + ((err && err.message) || "もう一度お試しください"));
      } finally {
        btn.disabled = false;
        btn.textContent = "代表写真のラベルから読み取る";
      }
    });

    // 保存(25項目・編集時もcreatedAtとidを保持)
    $("#saveBtn").addEventListener("click", async () => {
      const { smvOk, acOk } = validateSpecs(true);
      const polishOk = validatePolish(true);
      if (!smvOk || !acOk || !polishOk) {
        showToast([!smvOk && "日本酒度", !acOk && "酸度", !polishOk && "精米歩合"].filter(Boolean).join("・") + "の入力内容を確認してください");
        return;
      }
      const isEdit = !!state.currentEditId;
      const existingRec = isEdit ? state.records.find((r) => r.id === state.currentEditId) : null;
      const rec = {
        id: state.currentEditId || (Date.now() + "-" + Math.random().toString(36).slice(2, 8)),
        name: $("#fName").value.trim(),
        breweryName: $("#fBrewery").value.trim() || null,
        region: $("#fRegion").value.trim(),
        riceVariety: $("#fRice").value.trim() || null,
        polishingRatio: parsePolish($("#fPolish").value),
        abv: $("#fAbv").value === "" ? null : Number($("#fAbv").value),
        sakeMeterValue: parseSmv($("#fSmv").value),
        acidity: parseAcidity($("#fAcidity").value),
        sweetness: state.currentLevels.sweetness || null,
        umami: state.currentLevels.umami || null,
        sourness: state.currentLevels.sourness || null,
        bitterness: state.currentLevels.bitterness || null,
        aroma: state.currentLevels.aroma || null,
        servingStyle: state.currentServing,
        sweetDryClass: state.currentSweetDry,
        taste: state.currentSweetDry ? LEGACY_TASTE[state.currentSweetDry] : (state.currentLegacyTaste != null ? state.currentLegacyTaste : 3),
        rarity: state.currentRarity,
        drinkability: Number($("#fDrink").value),
        price: $("#fPrice").value === "" ? null : Number($("#fPrice").value),
        tastedDate: $("#fDate").value || todayStr(),
        notes: $("#fNotes").value.trim(),
        isFavorite: $("#fFav").checked,
        photos: state.currentPhotos.slice(),
        createdAt: isEdit ? (existingRec && existingRec.createdAt) || Date.now() : Date.now(),
      };
      try {
        await SL.db.dbPut(rec);
      } catch (err) {
        console.error("保存に失敗しました", err);
        const quota = err && err.name === "QuotaExceededError";
        showToast(quota ? "保存できませんでした(端末の空き容量が不足しています)" : "保存できませんでした。もう一度お試しください");
        return;
      }
      await reload();
      closeForm();
      showToast(isEdit ? "更新しました" : "記録しました");
    });

    // 詳細画面操作
    $("#detailCloseBtn").addEventListener("click", closeDetail);
    $("#detailOverlay").addEventListener("click", (e) => { if (e.target.id === "detailOverlay") closeDetail(); });
    $("#detailEditBtn").addEventListener("click", () => {
      const record = state.currentDetail;
      if (!record) return;
      closeDetail();
      openForm(record);
    });
    $("#detailDeleteBtn").addEventListener("click", () => {
      if (state.currentDetail) askDelete(state.currentDetail.id, null);
    });
    $("#detailFavBtn").addEventListener("click", async () => {
      if (!state.currentDetail) return;
      state.currentDetail.isFavorite = !state.currentDetail.isFavorite;
      await SL.db.dbPut(state.currentDetail);
      await reload();
      openDetail(state.currentDetail.id);
    });

    // 削除確認
    $("#confirmCancelBtn").addEventListener("click", () => {
      $("#confirmOverlay").hidden = true;
      state.pendingDeleteId = null;
    });
    $("#confirmOkBtn").addEventListener("click", async () => {
      if (state.pendingDeleteId) {
        try {
          await SL.db.dbDelete(state.pendingDeleteId);
        } catch (err) {
          console.error("削除に失敗しました", err);
          $("#confirmOverlay").hidden = true;
          state.pendingDeleteId = null;
          showToast("削除できませんでした。もう一度お試しください");
          return;
        }
        await reload();
        showToast("削除しました");
      }
      const cb = $("#confirmOverlay")._afterClose;
      $("#confirmOverlay").hidden = true;
      state.pendingDeleteId = null;
      closeDetail();
      if (cb) cb();
    });

    // ライトボックス
    $("#lbClose").addEventListener("click", () => { $("#lightbox").hidden = true; });
    $("#lightbox").addEventListener("click", (e) => { if (e.target.id === "lightbox") $("#lightbox").hidden = true; });
    $("#lbPrev").addEventListener("click", () => {
      state.lightboxIndex = (state.lightboxIndex - 1 + state.lightboxPhotos.length) % state.lightboxPhotos.length;
      renderLightbox();
    });
    $("#lbNext").addEventListener("click", () => {
      state.lightboxIndex = (state.lightboxIndex + 1) % state.lightboxPhotos.length;
      renderLightbox();
    });
    document.addEventListener("keydown", (e) => {
      if ($("#lightbox").hidden) return;
      if (e.key === "Escape") $("#lightbox").hidden = true;
      if (e.key === "ArrowLeft") $("#lbPrev").click();
      if (e.key === "ArrowRight") $("#lbNext").click();
    });
  }

  function handleBackButton() {
    const { $ } = SL;
    if (!$("#lightbox").hidden) { $("#lightbox").hidden = true; return true; }
    if (!$("#confirmOverlay").hidden) { $("#confirmOverlay").hidden = true; state.pendingDeleteId = null; return true; }
    if (!$("#pdfAllOverlay").hidden) { SL.print.closePdfAll(); return true; }
    if (!$("#iosPdfOverlay").hidden) { SL.print.closeIosPdfGuide(); return true; }
    if (!$("#photoChoiceOverlay").hidden) { closePhotoChoice(); return true; }
    if (!$("#importOverlay").hidden) { SL.national.closeImportNational(); return true; }
    if (!$("#backupOverlay").hidden) { SL.backup.closeBackup(); return true; }
    if (!$("#privacyOverlay").hidden) { $("#privacyOverlay").hidden = true; return true; }
    if (!$("#nationalDetailOverlay").hidden) { SL.national.closeNationalDetail(); return true; }
    if (!$("#formOverlay").hidden) { closeForm(); return true; }
    if (!$("#detailOverlay").hidden) { closeDetail(); return true; }
    if (!$("#cardMenu").hidden) { closeCardMenu(); return true; }
    const currentView = location.hash.slice(1) || "home";
    if (currentView !== "home") { goView("home"); return true; }
    return false;
  }

  function boot() {
    SL.platform.initErrorBanner();
    SL.platform.applyPlatformUi();
    SL.db.requestPersistence();
    bindEvents();
    SL.pairing.init();
    SL.national.init();
    SL.print.init();
    SL.backup.init();
    SL.platform.initBackButton(handleBackButton);
    showView(location.hash.slice(1));
    reload().catch(() => {
      state.records = [];
      renderList();
      renderHome();
      renderZukan();
      SL.showToast("データの読み込みに失敗しました");
    });
    try {
      initAdSlot();
    } catch (err) {
      console.error("広告枠の準備に失敗しました", err);
      try { hideAdSlot(); } catch (_) {}
    }
  }

  SL.app = {
    reload,
    computeFiltered,
    openForm,
    closeForm,
    openDetail,
    closeDetail,
    showView,
    goView,
    AD_SETTINGS,
  };

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", boot, { once: true });
  } else {
    boot();
  }
})();
