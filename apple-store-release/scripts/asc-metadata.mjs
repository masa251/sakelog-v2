import crypto from "node:crypto";
import fs from "node:fs";
import { asc, ascGetOrNull } from "./asc-client.mjs";

const APP_ID = "6852420415";

const show = (label, value) => console.log(`## ${label}\n${JSON.stringify(value, null, 1)}`);
const attrs = (r) => (Array.isArray(r?.data) ? r.data.map((d) => ({ id: d.id, ...d.attributes })) : r?.data && { id: r.data.id, ...r.data.attributes });

async function audit() {
  const step = async (label, fn) => {
    try {
      show(label, await fn());
    } catch (e) {
      console.log(`## ${label}\nERROR ${e.message}`);
    }
  };
  await step("app", async () => attrs(await asc("GET", `/v1/apps/${APP_ID}`)));
  await step("builds", async () =>
    attrs(await asc("GET", `/v1/builds?filter[app]=${APP_ID}&fields[builds]=version,processingState,expired,usesNonExemptEncryption,minOsVersion`)));
  await step("buildBundles", async () => {
    const b = await asc("GET", `/v1/builds?filter[app]=${APP_ID}&include=buildBundles&limit=1`);
    return (b.included || []).map((i) => ({ sdk: i.attributes.sdkBuild, families: i.attributes.deviceProtocols, required: i.attributes.requiredCapabilities, bundleType: i.attributes.bundleType }));
  });
  const versions = await asc("GET", `/v1/apps/${APP_ID}/appStoreVersions`);
  show("versions", attrs(versions));
  for (const v of versions.data) {
    await step("version build", async () => attrs(await ascGetOrNull(`/v1/appStoreVersions/${v.id}/build`)));
    await step("version localizations", async () => {
      const locs = await asc("GET", `/v1/appStoreVersions/${v.id}/appStoreVersionLocalizations`);
      const out = attrs(locs);
      for (const l of out) {
        const sets = await asc("GET", `/v1/appStoreVersionLocalizations/${l.id}/appScreenshotSets?include=appScreenshots`);
        l.screenshots = { sets: attrs(sets), files: (sets.included || []).map((i) => [i.attributes.fileName, i.attributes.assetDeliveryState?.state]) };
      }
      return out;
    });
    await step("review detail (values hidden)", async () => {
      const a = attrs(await ascGetOrNull(`/v1/appStoreVersions/${v.id}/appStoreReviewDetail`));
      return a && Object.fromEntries(Object.entries(a).map(([k, x]) => [k, typeof x === "boolean" ? x : x ? "(set)" : null]));
    });
  }
  const infos = await asc("GET", `/v1/apps/${APP_ID}/appInfos?include=primaryCategory,primarySubcategoryOne,primarySubcategoryTwo,secondaryCategory`);
  show("appInfos", infos.data.map((d) => ({ id: d.id, ...d.attributes, cats: Object.fromEntries(Object.entries(d.relationships || {}).filter(([k]) => /ategory/.test(k)).map(([k, r]) => [k, r.data?.id])) })));
  for (const i of infos.data) {
    await step("appInfo localizations", async () => attrs(await asc("GET", `/v1/appInfos/${i.id}/appInfoLocalizations`)));
    await step("age rating", async () => attrs(await asc("GET", `/v1/appInfos/${i.id}/ageRatingDeclaration`)));
  }
  await step("price schedule", async () => {
    const s = await ascGetOrNull(`/v1/appPriceSchedules/${APP_ID}/manualPrices?include=appPricePoint,territory`);
    return s && { prices: attrs(s), included: (s.included || []).map((x) => [x.type, x.id, x.attributes?.customerPrice]) };
  });
  await step("availability", async () => {
    const a = await ascGetOrNull(`/v1/apps/${APP_ID}/appAvailabilityV2`);
    if (!a?.data) return null;
    const t = await asc("GET", `/v2/appAvailabilities/${a.data.id}/territoryAvailabilities?limit=200&include=territory`);
    return { ...attrs(a), available: t.data.filter((x) => x.attributes.available).length, total: t.data.length, unavailable: t.data.filter((x) => !x.attributes.available).map((x) => x.relationships.territory.data.id), statuses: Object.entries(
      Object.groupBy(t.data.flatMap((x) => (x.attributes.contentStatuses || []).map((st) => [st, x.relationships.territory.data.id])), ([st]) => st)
    ).map(([st, xs]) => `${st}: ${xs.length > 40 ? xs.length : xs.map((x) => x[1]).join(" ")}`) };
  });
  await step("review submissions", async () => attrs(await asc("GET", `/v1/reviewSubmissions?filter[app]=${APP_ID}`)));
}

// App の実態: 対戦相手はすべて AI、ユーザー間のやり取り・広告・外部ブラウズ・課金なし。
const AGE_RATING = {
  ...Object.fromEntries(
    [
      "alcoholTobaccoOrDrugUseOrReferences",
      "contests",
      "gamblingSimulated",
      "gunsOrOtherWeapons",
      "horrorOrFearThemes",
      "matureOrSuggestiveThemes",
      "medicalOrTreatmentInformation",
      "profanityOrCrudeHumor",
      "sexualContentGraphicAndNudity",
      "sexualContentOrNudity",
      "violenceCartoonOrFantasy",
      "violenceRealistic",
      "violenceRealisticProlongedGraphicOrSadistic",
    ].map((k) => [k, "NONE"])
  ),
  ...Object.fromEntries(
    [
      "advertising",
      "ageAssurance",
      "datingAndRelationships",
      "gambling",
      "healthOrWellnessTopics",
      "lootBox",
      "messagingAndChat",
      "parentalControls",
      "sharedLocation",
      "socialMedia",
      "unrestrictedWebAccess",
      "userGeneratedContent",
    ].map((k) => [k, false])
  ),
};

const SCREENSHOT_SETS = {
  APP_IPHONE_67: "iphone-6.7_",
  APP_IPHONE_61: "iphone-6.1_",
  APP_IPAD_PRO_3GEN_129: "ipad-13_",
};

const rel = (type, id) => ({ data: { type, id } });

async function uploadScreenshot(setId, dir, fileName) {
  const bytes = fs.readFileSync(new URL(fileName, dir));
  const created = await asc("POST", "/v1/appScreenshots", {
    data: {
      type: "appScreenshots",
      attributes: { fileName, fileSize: bytes.length },
      relationships: { appScreenshotSet: rel("appScreenshotSets", setId) },
    },
  });
  for (const op of created.data.attributes.uploadOperations) {
    const res = await fetch(op.url, {
      method: op.method,
      headers: Object.fromEntries(op.requestHeaders.map((h) => [h.name, h.value])),
      body: bytes.subarray(op.offset, op.offset + op.length),
    });
    if (!res.ok) throw new Error(`upload ${fileName} -> ${res.status}`);
  }
  await asc("PATCH", `/v1/appScreenshots/${created.data.id}`, {
    data: {
      type: "appScreenshots",
      id: created.data.id,
      attributes: { uploaded: true, sourceFileChecksum: crypto.createHash("md5").update(bytes).digest("hex") },
    },
  });
}

/** 掲載情報を設定する。審査への提出（reviewSubmissions）は行わない。 */
async function apply() {
  const m = JSON.parse(fs.readFileSync(new URL("../app-store-metadata.json", import.meta.url), "utf-8"));
  let failed = 0;
  const step = async (label, fn) => {
    try {
      console.log(`OK   ${label}${((await fn()) ?? "") && " (skipped: already set)"}`);
    } catch (e) {
      failed += 1;
      console.log(`FAIL ${label}: ${e.message}`);
    }
  };

  const EDITABLE = ["PREPARE_FOR_SUBMISSION", "DEVELOPER_REJECTED", "REJECTED", "METADATA_REJECTED", "INVALID_BINARY"];
  const versions = await asc("GET", `/v1/apps/${APP_ID}/appStoreVersions?filter[platform]=IOS`);
  const version = versions.data.find((v) => EDITABLE.includes(v.attributes.appVersionState));
  const infos = await asc("GET", `/v1/apps/${APP_ID}/appInfos`);
  const info = infos.data.find((i) => EDITABLE.includes(i.attributes.state));
  if (!version || !info) throw new Error("No editable version / app info found.");

  await step("version number & copyright", () =>
    asc("PATCH", `/v1/appStoreVersions/${version.id}`, {
      data: { type: "appStoreVersions", id: version.id, attributes: { versionString: m.versionString, copyright: m.copyright } },
    }).then(() => {}));

  await step("build", async () => {
    const builds = await asc("GET", `/v1/builds?filter[app]=${APP_ID}&filter[version]=${m.buildNumber}&filter[preReleaseVersion.version]=${m.versionString}`);
    const build = builds.data.find((b) => b.attributes.processingState === "VALID" && !b.attributes.expired);
    if (!build) throw new Error(`build ${m.versionString} (${m.buildNumber}) not found or not VALID`);
    await asc("PATCH", `/v1/appStoreVersions/${version.id}/relationships/build`, rel("builds", build.id));
  });

  const locs = await asc("GET", `/v1/appStoreVersions/${version.id}/appStoreVersionLocalizations`);
  const loc = locs.data.find((l) => l.attributes.locale === m.locale);
  await step("description, keywords, URLs", () =>
    asc("PATCH", `/v1/appStoreVersionLocalizations/${loc.id}`, {
      data: {
        type: "appStoreVersionLocalizations",
        id: loc.id,
        attributes: {
          description: m.description,
          keywords: m.keywords,
          promotionalText: m.promotionalText,
          supportUrl: m.supportUrl,
          marketingUrl: m.marketingUrl,
        },
      },
    }).then(() => {}));

  await step("subtitle & privacy policy", async () => {
    const infoLocs = await asc("GET", `/v1/appInfos/${info.id}/appInfoLocalizations`);
    const il = infoLocs.data.find((l) => l.attributes.locale === m.locale);
    await asc("PATCH", `/v1/appInfoLocalizations/${il.id}`, {
      data: { type: "appInfoLocalizations", id: il.id, attributes: { subtitle: m.subtitle, privacyPolicyUrl: m.privacyPolicyUrl } },
    });
  });

  await step("categories", () =>
    asc("PATCH", `/v1/appInfos/${info.id}`, {
      data: {
        type: "appInfos",
        id: info.id,
        relationships: {
          primaryCategory: rel("appCategories", m.primaryCategory),
          primarySubcategoryOne: rel("appCategories", m.primarySubcategoryOne),
          primarySubcategoryTwo: rel("appCategories", m.primarySubcategoryTwo),
          secondaryCategory: rel("appCategories", m.secondaryCategory),
        },
      },
    }).then(() => {}));

  await step("content rights", () =>
    asc("PATCH", `/v1/apps/${APP_ID}`, {
      data: { type: "apps", id: APP_ID, attributes: { contentRightsDeclaration: m.contentRightsDeclaration } },
    }).then(() => {}));

  await step("age rating", async () => {
    const d = await asc("GET", `/v1/appInfos/${info.id}/ageRatingDeclaration`);
    await asc("PATCH", `/v1/ageRatingDeclarations/${d.data.id}`, {
      data: { type: "ageRatingDeclarations", id: d.data.id, attributes: AGE_RATING },
    });
  });

  await step("free price", async () => {
    if (await ascGetOrNull(`/v1/appPriceSchedules/${APP_ID}/manualPrices`)) return true;
    const points = await asc("GET", `/v1/apps/${APP_ID}/appPricePoints?filter[territory]=JPN&limit=200`);
    const free = points.data.find((p) => Number(p.attributes.customerPrice) === 0);
    if (!free) throw new Error("free price point not found");
    await asc("POST", "/v1/appPriceSchedules", {
      data: {
        type: "appPriceSchedules",
        relationships: {
          app: rel("apps", APP_ID),
          baseTerritory: rel("territories", "JPN"),
          manualPrices: { data: [{ type: "appPrices", id: "${free}" }] },
        },
      },
      included: [
        {
          type: "appPrices",
          id: "${free}",
          attributes: { startDate: null, endDate: null },
          relationships: { appPricePoint: rel("appPricePoints", free.id) },
        },
      ],
    });
  });

  await step("availability (all territories)", async () => {
    if ((await ascGetOrNull(`/v1/apps/${APP_ID}/appAvailabilityV2`))?.data) return true;
    const territories = (await asc("GET", "/v1/territories?limit=200")).data;
    await asc("POST", "/v2/appAvailabilities", {
      data: {
        type: "appAvailabilities",
        attributes: { availableInNewTerritories: true },
        relationships: {
          app: rel("apps", APP_ID),
          territoryAvailabilities: { data: territories.map((t) => ({ type: "territoryAvailabilities", id: `\${${t.id}}` })) },
        },
      },
      included: territories.map((t) => ({
        type: "territoryAvailabilities",
        id: `\${${t.id}}`,
        attributes: { available: true },
        relationships: { territory: rel("territories", t.id) },
      })),
    });
  });

  await step(`exclude territories: ${m.excludedTerritories.join(", ")}`, async () => {
    const a = await asc("GET", `/v1/apps/${APP_ID}/appAvailabilityV2`);
    const list = await asc("GET", `/v2/appAvailabilities/${a.data.id}/territoryAvailabilities?limit=200&include=territory`);
    const targets = list.data.filter((x) => m.excludedTerritories.includes(x.relationships.territory.data.id));
    if (targets.length !== m.excludedTerritories.length) throw new Error("excluded territory not found");
    for (const t of targets.filter((x) => x.attributes.available)) {
      await asc("PATCH", `/v1/territoryAvailabilities/${t.id}`, {
        data: { type: "territoryAvailabilities", id: t.id, attributes: { available: false } },
      });
    }
  });

  await step("review notes, sign-in not required, contact email", async () => {
    const attributes = { demoAccountRequired: false, notes: m.reviewNotes, contactEmail: m.reviewContactEmail };
    const cur = await ascGetOrNull(`/v1/appStoreVersions/${version.id}/appStoreReviewDetail`);
    // 新規作成には担当者の氏名と電話番号が必須。個人情報なのでリポジトリには置かず、ブラウザで入力してもらう。
    if (!cur?.data) throw new Error("連絡先の氏名・電話番号が未入力です。App Store Connect の画面で入力してから再実行してください。");
    await asc("PATCH", `/v1/appStoreReviewDetails/${cur.data.id}`, { data: { type: "appStoreReviewDetails", id: cur.data.id, attributes } });
  });

  const dir = new URL("../screenshots/", import.meta.url);
  const sets = await asc("GET", `/v1/appStoreVersionLocalizations/${loc.id}/appScreenshotSets?include=appScreenshots`);
  for (const [displayType, prefix] of Object.entries(SCREENSHOT_SETS)) {
    await step(`screenshots ${displayType}`, async () => {
      let set = sets.data.find((s) => s.attributes.screenshotDisplayType === displayType);
      if (set?.relationships?.appScreenshots?.data?.length) return true;
      set ??= (
        await asc("POST", "/v1/appScreenshotSets", {
          data: {
            type: "appScreenshotSets",
            attributes: { screenshotDisplayType: displayType },
            relationships: { appStoreVersionLocalization: rel("appStoreVersionLocalizations", loc.id) },
          },
        })
      ).data;
      for (const f of fs.readdirSync(dir).filter((n) => n.startsWith(prefix)).sort()) await uploadScreenshot(set.id, dir, f);
    });
  }
  return failed;
}

const mode = process.argv[2];
if (mode === "audit") {
  await audit();
} else if (mode === "apply") {
  const failed = await apply();
  await new Promise((r) => setTimeout(r, 20000)); // 画像処理の完了を待ってから読み戻す
  await audit();
  if (failed) {
    console.log(`::error::${failed} step(s) failed`);
    process.exitCode = 1;
  }
} else {
  throw new Error(`unknown mode: ${mode}`);
}
