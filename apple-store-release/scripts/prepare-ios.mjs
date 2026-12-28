import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const RELEASE_DIR = path.resolve(__dirname, "..");
const REPO_ROOT = path.resolve(RELEASE_DIR, "..");

const IOS_DEPLOYMENT_TARGET = "15.0";

function loadCapConfig() {
  const cfgPath = path.join(RELEASE_DIR, "capacitor.config.json");
  const cfg = JSON.parse(fs.readFileSync(cfgPath, "utf-8"));
  const bundleId = (process.env.IOS_BUNDLE_ID || cfg.appId || "com.sakelog.premiumv2.ios").trim();
  const appName = (cfg.appName || "SakeLog プレミアムV2").trim();
  return { bundleId, appName, cfg };
}

function syncWww() {
  const srcWww = path.join(REPO_ROOT, "www");
  const dstWww = path.join(RELEASE_DIR, "www");

  if (!fs.existsSync(srcWww)) {
    throw new Error(`元となる www フォルダが見つかりません: ${srcWww}`);
  }

  fs.rmSync(dstWww, { recursive: true, force: true });
  fs.cpSync(srcWww, dstWww, { recursive: true });
  // iOS版には他社ストア名を含まない iPhone・iPad 専用のプライバシーポリシーを入れる(App Store規約 2.3.10対策)
  fs.copyFileSync(path.join(RELEASE_DIR, "ios-pages", "privacy.html"), path.join(dstWww, "privacy.html"));

  const requiredFiles = [
    "index.html",
    "privacy.html",
    "js/platform.js",
    "data/sakenowa_data.js",
    "data/pairing_dishes.js",
    "vendor/tesseract/tesseract.min.js",
    "vendor/tesseract/lang/jpn.traineddata",
  ];
  for (const rel of requiredFiles) {
    const full = path.join(dstWww, rel);
    if (!fs.existsSync(full)) {
      throw new Error(`必須ファイルが不足しています: www/${rel}`);
    }
  }
  console.log(`[prepare-ios] Synced ../www -> apple-store-release/www (${requiredFiles.length} core assets verified).`);
}

function upsertPlistString(xml, key, value) {
  const escapedKey = key.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const re = new RegExp(`(<key>${escapedKey}</key>\\s*<string>)([\\s\\S]*?)(</string>)`);
  if (re.test(xml)) {
    return xml.replace(re, `$1${value}$3`);
  }
  const block = `\t<key>${key}</key>\n\t<string>${value}</string>\n`;
  return xml.replace(/<\/dict>\s*<\/plist>/, `${block}</dict>\n</plist>`);
}

function upsertPlistBool(xml, key, boolVal) {
  const escapedKey = key.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const tag = boolVal ? "<true/>" : "<false/>";
  const re = new RegExp(`(<key>${escapedKey}</key>\\s*)(<true\\s*/>|<false\\s*/>)`);
  if (re.test(xml)) {
    return xml.replace(re, `$1${tag}`);
  }
  const block = `\t<key>${key}</key>\n\t${tag}\n`;
  return xml.replace(/<\/dict>\s*<\/plist>/, `${block}</dict>\n</plist>`);
}

function patchPodfile() {
  const podfilePath = path.join(RELEASE_DIR, "ios", "App", "Podfile");
  if (!fs.existsSync(podfilePath)) {
    throw new Error(`Podfile が見つかりません: ${podfilePath}`);
  }
  let text = fs.readFileSync(podfilePath, "utf-8");
  text = text.replace(/platform\s*:ios\s*,\s*['"][^'"]+['"]/, `platform :ios, '${IOS_DEPLOYMENT_TARGET}'`);
  fs.writeFileSync(podfilePath, text, "utf-8");
  console.log(`[prepare-ios] Updated Podfile deployment target -> iOS ${IOS_DEPLOYMENT_TARGET}`);
}

function copyNativeSwiftFiles() {
  const srcDir = path.join(RELEASE_DIR, "native-ios");
  const dstDir = path.join(RELEASE_DIR, "ios", "App", "App");
  const files = ["SakeLogPrintPlugin.swift", "SakeLogViewController.swift"];
  for (const f of files) {
    const src = path.join(srcDir, f);
    const dst = path.join(dstDir, f);
    if (!fs.existsSync(src)) {
      throw new Error(`Swiftファイルが見つかりません: ${src}`);
    }
    fs.copyFileSync(src, dst);
  }
  console.log(`[prepare-ios] Copied native Swift files: ${files.join(", ")}`);
}

function patchStoryboard() {
  const sbPath = path.join(RELEASE_DIR, "ios", "App", "App", "Base.lproj", "Main.storyboard");
  if (!fs.existsSync(sbPath)) {
    throw new Error(`Main.storyboard が見つかりません: ${sbPath}`);
  }
  let text = fs.readFileSync(sbPath, "utf-8");
  const customClass = 'customClass="SakeLogViewController" customModule="App" customModuleProvider="target"';
  text = text.replace(/customClass="CAPBridgeViewController" customModule="Capacitor"/g, customClass);
  if (!text.includes(customClass)) {
    throw new Error("Main.storyboard の customClass を SakeLogViewController に更新できませんでした。");
  }
  fs.writeFileSync(sbPath, text, "utf-8");
  console.log("[prepare-ios] Updated Main.storyboard -> SakeLogViewController");
}

function patchInfoPlist(appName) {
  const plistPath = path.join(RELEASE_DIR, "ios", "App", "App", "Info.plist");
  if (!fs.existsSync(plistPath)) {
    throw new Error(`Info.plist が見つかりません: ${plistPath}`);
  }
  let xml = fs.readFileSync(plistPath, "utf-8");
  xml = upsertPlistString(xml, "CFBundleDevelopmentRegion", "ja");
  xml = upsertPlistString(xml, "CFBundleDisplayName", appName);
  xml = xml.replace(/<string>armv7<\/string>/g, "<string>arm64</string>");
  xml = upsertPlistString(
    xml,
    "NSCameraUsageDescription",
    "日本酒のラベルやボトルを撮影して記録に追加するためにカメラを使用します。"
  );
  xml = upsertPlistString(
    xml,
    "NSPhotoLibraryUsageDescription",
    "端末に保存されている日本酒の写真を選んで記録に追加するために写真ライブラリを使用します。"
  );
  xml = upsertPlistString(
    xml,
    "NSPhotoLibraryAddUsageDescription",
    "撮影した日本酒の写真を保存するために写真ライブラリへの追加権限を使用します。"
  );
  xml = upsertPlistBool(xml, "ITSAppUsesNonExemptEncryption", false);
  fs.writeFileSync(plistPath, xml, "utf-8");
  console.log("[prepare-ios] Patched Info.plist (Japanese locale, permissions, arm64, ITSAppUsesNonExemptEncryption=false)");
}

function patchPbxproj(bundleId) {
  const pbxPath = path.join(RELEASE_DIR, "ios", "App", "App.xcodeproj", "project.pbxproj");
  if (!fs.existsSync(pbxPath)) {
    throw new Error(`project.pbxproj が見つかりません: ${pbxPath}`);
  }
  let text = fs.readFileSync(pbxPath, "utf-8");

  // iOS 15.0+ (2027年以降のApp Store SDK・iOS要件を見据えた設定)
  text = text.replace(/IPHONEOS_DEPLOYMENT_TARGET = [^;]+;/g, `IPHONEOS_DEPLOYMENT_TARGET = ${IOS_DEPLOYMENT_TARGET};`);
  text = text.replace(/developmentRegion = [^;]+;/g, "developmentRegion = ja;");
  text = text.replace(/PRODUCT_BUNDLE_IDENTIFIER = [^;]+;/g, `PRODUCT_BUNDLE_IDENTIFIER = ${bundleId};`);

  // knownRegions に ja を追加
  if (!/knownRegions\s*=\s*\([^)]*\bja\b[^)]*\);/s.test(text)) {
    text = text.replace(/knownRegions\s*=\s*\(\s*\n/, "knownRegions = (\n\t\t\t\tja,\n");
  }

  // SakeLogPrintPlugin.swift / SakeLogViewController.swift を Xcode プロジェクトへ登録(重複防止)
  const swiftEntries = [
    {
      name: "SakeLogPrintPlugin.swift",
      fileRefId: "51A000012E00000100000001",
      buildFileId: "51A000022E00000100000001",
    },
    {
      name: "SakeLogViewController.swift",
      fileRefId: "51A000032E00000100000001",
      buildFileId: "51A000042E00000100000001",
    },
  ];

  for (const entry of swiftEntries) {
    if (text.includes(`/* ${entry.name} */`)) continue;

    // 1) PBXBuildFile
    text = text.replace(
      /(\t\t[0-9A-F]{24} \/\* AppDelegate\.swift in Sources \*\/ = \{[^\n]+\n)/,
      `$1\t\t${entry.buildFileId} /* ${entry.name} in Sources */ = {isa = PBXBuildFile; fileRef = ${entry.fileRefId} /* ${entry.name} */; };\n`
    );

    // 2) PBXFileReference
    text = text.replace(
      /(\t\t[0-9A-F]{24} \/\* AppDelegate\.swift \*\/ = \{[^\n]+\n)/,
      `$1\t\t${entry.fileRefId} /* ${entry.name} */ = {isa = PBXFileReference; lastKnownFileType = sourcecode.swift; path = ${entry.name}; sourceTree = "<group>"; };\n`
    );

    // 3) PBXGroup (App children)
    text = text.replace(
      /(\t\t\t\t[0-9A-F]{24} \/\* AppDelegate\.swift \*\/,\n)/,
      `$1\t\t\t\t${entry.fileRefId} /* ${entry.name} */,\n`
    );

    // 4) PBXSourcesBuildPhase
    text = text.replace(
      /(\t\t\t\t[0-9A-F]{24} \/\* AppDelegate\.swift in Sources \*\/,\n)/,
      `$1\t\t\t\t${entry.buildFileId} /* ${entry.name} in Sources */,\n`
    );
  }

  for (const entry of swiftEntries) {
    if (!text.includes(`/* ${entry.name} in Sources */`)) {
      throw new Error(`project.pbxproj への ${entry.name} 登録に失敗しました。`);
    }
  }

  fs.writeFileSync(pbxPath, text, "utf-8");
  console.log(`[prepare-ios] Patched project.pbxproj (iOS ${IOS_DEPLOYMENT_TARGET}, Bundle ID=${bundleId}, Swift plugins registered)`);
}

function patchIos() {
  const { bundleId, appName } = loadCapConfig();
  patchPodfile();
  copyNativeSwiftFiles();
  patchStoryboard();
  patchInfoPlist(appName);
  patchPbxproj(bundleId);
}

const args = new Set(process.argv.slice(2));
if (args.size === 0) {
  syncWww();
  patchIos();
} else {
  if (args.has("--sync-www")) syncWww();
  if (args.has("--patch-ios")) patchIos();
}
