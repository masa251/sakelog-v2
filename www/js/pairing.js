/* おすすめ料理(料理マスタ500品の相性計算と表示)。
   元の index.html とまったく同じ計算手順を保つ。 */
(function () {
  "use strict";

  const SL = (window.SakeLog = window.SakeLog || {});
  const PAIRING_TIERS = [
    ["standard", "定番", "定番"],
    ["izakaya", "居酒屋・家庭料理", "居酒屋・家庭"],
    ["regional", "郷土料理", "郷土"],
    ["fermented", "発酵食品・珍味", "発酵・珍味"],
    ["rare", "珍しい料理", "珍しい"],
  ];
  const PAIRING_COUNT = 5;
  const PAIRING_GOOD = 4;
  const PAIRING_NEAR = 2;

  const tierIndex = (id) => Math.max(0, PAIRING_TIERS.findIndex(([t]) => t === id));
  const tierLabel = (id) => PAIRING_TIERS[tierIndex(id)][1];

  let pairingDishes = null;
  const pairingPanels = [];
  let tabPairing = null;

  function loadPairingDishes() {
    try {
      let json = window.SAKELOG_PAIRING_DATA;
      if (!json) {
        const el = document.getElementById("pairingData");
        if (el) json = JSON.parse(el.textContent);
      }
      pairingDishes = json && Array.isArray(json.dishes) ? json.dishes : [];
    } catch (err) {
      console.error("料理マスタの読み込みに失敗しました", err);
      pairingDishes = [];
    }
    pairingPanels.forEach(pairingRestart);
  }

  function pairingCompat(d, sweetDry, temp) {
    const sd = sweetDry ? (d.sweetDry[sweetDry] || 0) : null;
    const tp = temp ? (d.temperatures[temp] || 0) : null;
    if (sd !== null && tp !== null) return sd * tp;
    if (sd !== null) return sd * 3;
    if (tp !== null) return tp * 3;
    return Math.max(...Object.values(d.sweetDry)) * Math.max(...Object.values(d.temperatures));
  }

  function shuffle(arr) {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  function recommendPage(dishes, sweetDry, temp, tierFilter, session) {
    const N = PAIRING_TIERS.length;
    const scope = tierFilter ? dishes.filter((d) => d.tier === tierFilter) : dishes;
    const score = new Map(scope.map((d) => [d.id, pairingCompat(d, sweetDry, temp)]));
    const good = scope.filter((d) => score.get(d.id) >= PAIRING_GOOD);

    const firstStageWithGood = (from, avoid) => {
      for (let i = 0; i < N; i++) {
        const st = (from + i) % N;
        if (good.some((d) => d.tier === PAIRING_TIERS[st][0] && !avoid.includes(d.id))) return st;
      }
      return null;
    };

    const stage = tierFilter ? session.stage : (firstStageWithGood(session.stage % N, session.previous) ?? session.stage % N);
    const stageTier = tierFilter || PAIRING_TIERS[stage][0];
    const stageIdx = tierIndex(stageTier);

    const ordered = (list) => {
      const groups = new Map();
      list.forEach((d) => {
        const k = score.get(d.id);
        if (!groups.has(k)) groups.set(k, []);
        groups.get(k).push(d);
      });
      return [...groups.keys()].sort((a, b) => b - a).flatMap((k) => shuffle(groups.get(k)));
    };

    const picked = [];
    const take = (pool, shown, avoid, near) => {
      for (const d of ordered(pool)) {
        if (picked.length >= PAIRING_COUNT) return;
        if (shown.includes(d.id) || avoid.includes(d.id) || picked.some((p) => p.dish.id === d.id)) continue;
        picked.push({ dish: d, near });
      }
    };

    const takeGood = (shown) => {
      const stageGood = good.filter((d) => d.tier === stageTier);
      take(stageGood, shown, session.previous, false);
      if (!picked.some((p) => p.dish.tier === stageTier)) take(stageGood, [], session.previous, false);
      if (!tierFilter) {
        take(good.filter((d) => tierIndex(d.tier) < stageIdx), shown, session.previous, false);
        take(good.filter((d) => tierIndex(d.tier) > stageIdx), shown, session.previous, false);
      }
    };

    let shown = session.shown;
    takeGood(shown);
    if (picked.length < PAIRING_COUNT) {
      shown = [];
      takeGood(shown);
    }
    if (picked.length < PAIRING_COUNT) {
      take(scope.filter((d) => score.get(d.id) >= PAIRING_NEAR && score.get(d.id) < PAIRING_GOOD), shown, session.previous, true);
    }
    if (picked.length === 0) take(scope, [], [], true);

    const ids = picked.map((p) => p.dish.id);
    const nextStage = tierFilter ? session.stage : (firstStageWithGood((stage + 1) % N, ids) ?? (stage + 1) % N);
    const basis = sweetDry && temp ? "both" : sweetDry ? "sweetDry" : temp ? "temp" : "general";
    return {
      result: { items: picked, basis, tier: stageTier, nextTier: tierFilter || PAIRING_TIERS[nextStage][0], goodCount: good.length },
      session: { stage: nextStage, shown: shown.concat(ids), previous: ids },
    };
  }

  function createPairingPanel(box, title, showTiers) {
    const p = {
      box,
      title,
      showTiers: !!showTiers,
      sweetDry: null,
      temp: null,
      tierFilter: null,
      session: { stage: 0, shown: [], previous: [] },
      result: null,
    };
    pairingPanels.push(p);
    return p;
  }

  function setPairingConditions(p, sweetDry, temp) {
    p.sweetDry = sweetDry || null;
    p.temp = temp || null;
    pairingRestart(p);
  }

  function pairingRestart(p) {
    p.session = { stage: 0, shown: [], previous: [] };
    pairingShowPage(p);
  }

  function pairingShowPage(p) {
    if (pairingDishes && pairingDishes.length) {
      const out = recommendPage(pairingDishes, p.sweetDry, p.temp, p.tierFilter, p.session);
      p.session = out.session;
      p.result = out.result;
    }
    renderPairingPanel(p);
  }

  function renderPairingPanel(p) {
    const { esc, sweetDryLabel, servingLabel } = SL;
    const cond = `甘口・中間・辛口: ${sweetDryLabel(p.sweetDry) || "未設定"} ／ 飲用温度: ${servingLabel(p.temp) || "未設定"}`;
    const chips = !p.showTiers ? "" : `<div class="tier-chips" role="group" aria-label="料理のカテゴリ">` +
      PAIRING_TIERS.map(([id, , short]) =>
        `<button type="button" class="chip" data-tier="${id}" aria-pressed="${p.tierFilter === id}">${short}</button>`
      ).join("") + `</div>`;

    let body;
    if (pairingDishes === null) {
      body = `<p class="basis">料理の候補を読み込み中です…</p>`;
    } else if (!pairingDishes.length || !p.result) {
      body = `<p class="basis">料理の候補を読み込めませんでした。ページを再読み込みしてください。</p>`;
    } else {
      const r = p.result;
      const condText = {
        both: "甘口・中間・辛口と飲用温度の両方に合いそうな",
        sweetDry: "飲用温度が未設定のため、甘口・中間・辛口をもとにした",
        temp: "甘口・中間・辛口が未設定のため、飲用温度をもとにした",
        general: "甘口・中間・辛口と飲用温度が未設定のため、日本酒に合わせやすい",
      }[r.basis];
      const scopeText = p.tierFilter ? `「${tierLabel(r.tier)}」だけの` : `「${tierLabel(r.tier)}」を中心にした`;
      body = `<p class="basis">${condText}、${scopeText}候補です。</p>` +
        r.items.map((it) => `
          <div class="pair-item">
            <b>・${esc(it.dish.name)}</b><span class="tier-tag">${esc([PAIRING_TIERS[tierIndex(it.dish.tier)][2], it.dish.region].filter(Boolean).join("・"))}</span>
            ${it.near ? `<span class="tag">相性の近い候補</span>` : ""}
            <p>${esc(it.dish.reason)}</p>
          </div>`).join("") +
        `<button type="button" class="btn btn-outline pairing-another">${p.tierFilter ? "別の料理を見る" : `別の料理を見る（次は${esc(tierLabel(r.nextTier))}）`}</button>`;
    }

    p.box.innerHTML = `<h3>${esc(p.title)}</h3><div class="cond">${esc(cond)}</div>${chips}${body}
      <p class="note">※ 組み合わせは一般的な目安です。好みに合わせてお試しください。</p>`;

    p.box.querySelectorAll(".tier-chips .chip").forEach((btn) => {
      btn.addEventListener("click", () => {
        const id = btn.getAttribute("data-tier");
        p.tierFilter = p.tierFilter === id ? null : id;
        pairingRestart(p);
      });
    });
    const another = p.box.querySelector(".pairing-another");
    if (another) another.addEventListener("click", () => pairingShowPage(p));
  }

  function renderPairingRecordOptions() {
    const { $, esc } = SL;
    const sel = $("#pairingRecordSel");
    if (!sel) return;
    const records = (SL.state && SL.state.records) || [];
    const current = sel.value;
    const sorted = records.slice().sort((a, b) => (b.tastedDate || "").localeCompare(a.tastedDate || ""));
    sel.innerHTML = `<option value="">選ばない（条件を自分で選ぶ）</option>` +
      sorted.map((r) => `<option value="${esc(r.id)}">${esc(r.name || "(銘柄名未入力)")}　${esc(r.tastedDate || "")}</option>`).join("");
    sel.value = sorted.some((r) => r.id === current) ? current : "";
  }

  function renderPairingControls() {
    const { $, renderSeg, SWEET_DRY, SERVING_STYLES, servingLabel } = SL;
    renderSeg($("#pairingSweetDry"), SWEET_DRY, tabPairing.sweetDry, (v) => {
      $("#pairingRecordSel").value = "";
      setPairingConditions(tabPairing, v, tabPairing.temp);
      renderPairingControls();
    });
    $("#pairingServing").innerHTML = SERVING_STYLES.map(([code]) =>
      `<button type="button" class="chip" data-code="${code}" aria-pressed="${tabPairing.temp === code}">${servingLabel(code)}</button>`
    ).join("");
    $("#pairingServing").querySelectorAll(".chip").forEach((btn) => {
      btn.addEventListener("click", () => {
        const code = btn.getAttribute("data-code");
        $("#pairingRecordSel").value = "";
        setPairingConditions(tabPairing, tabPairing.sweetDry, tabPairing.temp === code ? null : code);
        renderPairingControls();
      });
    });
  }

  function init() {
    const { $, sweetDryOf, servingLabel } = SL;
    tabPairing = createPairingPanel($("#pairingTabPanel"), "合いそうな料理", true);
    $("#pairingRecordSel").addEventListener("change", (e) => {
      const records = (SL.state && SL.state.records) || [];
      const r = records.find((x) => x.id === e.target.value);
      if (r) setPairingConditions(tabPairing, sweetDryOf(r), servingLabel(r.servingStyle) ? r.servingStyle : null);
      renderPairingControls();
    });
    renderPairingControls();
    loadPairingDishes();
  }

  SL.pairing = {
    init,
    loadPairingDishes,
    renderPairingRecordOptions,
    pairingCompat,
    recommendPage,
    getDishes: () => pairingDishes,
  };
})();
