import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync, execSync } from "node:child_process";

const TEAM_ID = (process.env.RAW_APPLE_TEAM_ID || "").replace(/\s+/g, "");
const KEY_ID = (process.env.RAW_ASC_KEY_ID || "").replace(/\s+/g, "");
const ISSUER_ID = (process.env.RAW_ASC_ISSUER_ID || "").replace(/\s+/g, "");
const RAW_KEY_P8 = process.env.ASC_KEY_P8 || "";
const MARKETING_VERSION = (process.env.MARKETING_VERSION || "2.1.0").trim();
const BUILD_NUMBER = (process.env.BUILD_NUMBER || "1").trim();

function wrap64(b64) {
  return b64.replace(/\s+/g, "").match(/.{1,64}/g)?.join("\n") || "";
}

function rebuildPem(label, body) {
  return `-----BEGIN ${label}-----\n${wrap64(body)}\n-----END ${label}-----`;
}

function tryCreateKey(pem) {
  try {
    crypto.createPrivateKey(pem);
    return pem;
  } catch {
    return null;
  }
}

function normalizePrivateKeyPem(raw) {
  let s = String(raw || "")
    .replace(/^\uFEFF/, "")
    .replace(/\r\n/g, "\n")
    .replace(/\r/g, "\n")
    .trim();

  // Strip accidental surrounding quotes
  if ((s.startsWith('"') && s.endsWith('"')) || (s.startsWith("'") && s.endsWith("'"))) {
    s = s.slice(1, -1).trim();
  }

  // Convert escaped literal \n into real newlines
  if (s.includes("\\n") && !s.includes("\n")) {
    s = s.replace(/\\n/g, "\n");
  }

  // Case 1: Already valid PEM as-is
  const direct = tryCreateKey(s);
  if (direct) return direct;

  // Case 2: Whole .p8 file was Base64-encoded
  if (!s.includes("BEGIN") && /^[A-Za-z0-9+/=\s]+$/.test(s) && s.length > 80) {
    try {
      const decoded = Buffer.from(s.replace(/\s+/g, ""), "base64").toString("utf-8").trim();
      if (decoded.includes("BEGIN") && decoded.includes("PRIVATE KEY")) {
        const fromB64 = normalizePrivateKeyPem(decoded);
        if (fromB64) return fromB64;
      }
    } catch {
      // continue
    }
  }

  // Case 3: PEM headers present, but newlines were collapsed/corrupted (e.g. copied via Excel)
  const pemMatch = s.match(/-----\s*BEGIN\s+([A-Z0-9 ]*PRIVATE KEY)\s*-----([\s\S]*?)-----\s*END\s+\1\s*-----/);
  if (pemMatch) {
    const candidate = rebuildPem(pemMatch[1].trim(), pemMatch[2]);
    const valid = tryCreateKey(candidate);
    if (valid) return valid;
  }

  // Case 4: Only the raw Base64 body of PKCS#8 or EC private key was pasted without headers
  const compact = s.replace(/\s+/g, "");
  if (/^[A-Za-z0-9+/=]{100,}$/.test(compact)) {
    for (const label of ["PRIVATE KEY", "EC PRIVATE KEY"]) {
      const valid = tryCreateKey(rebuildPem(label, compact));
      if (valid) return valid;
    }
  }

  return null;
}

function diagnoseKeyShape(raw) {
  const s = String(raw || "").trim();
  const lines = s ? s.split(/\r?\n/).length : 0;
  const hasBegin = /BEGIN\s+[A-Z0-9 ]*PRIVATE KEY/.test(s);
  const hasEnd = /END\s+[A-Z0-9 ]*PRIVATE KEY/.test(s);
  const looksLikePath = /\.p8$/i.test(s) || /[\\/]/.test(s) && !hasBegin;
  const looksLikeShortId = s.length > 0 && s.length < 60 && !hasBegin;
  return {
    length: s.length,
    lines,
    hasBegin,
    hasEnd,
    looksLikePath,
    looksLikeShortId,
  };
}

function resolveBundleId() {
  if (process.env.IOS_BUNDLE_ID && process.env.IOS_BUNDLE_ID.trim()) {
    return process.env.IOS_BUNDLE_ID.trim();
  }
  try {
    const cfg = JSON.parse(fs.readFileSync("capacitor.config.json", "utf-8"));
    if (cfg.appId) return String(cfg.appId).trim();
  } catch {
    // fallback below
  }
  return "com.sakelog.premiumv2.ios";
}

const BUNDLE_ID = resolveBundleId();

if (!TEAM_ID || !KEY_ID || !ISSUER_ID || !RAW_KEY_P8.trim()) {
  throw new Error("Missing required Apple secrets.");
}

const KEY_P8 = normalizePrivateKeyPem(RAW_KEY_P8);
if (!KEY_P8) {
  const d = diagnoseKeyShape(RAW_KEY_P8);
  let hint = "APP_STORE_CONNECT_API_KEY_P8 の値が有効な .p8 秘密鍵（PEM形式）として読み込めませんでした。";
  if (d.looksLikePath) {
    hint += " ファイル名やパスではなく、.p8 ファイルをメモ帳で開いた「中身」を貼り付けてください。";
  } else if (d.looksLikeShortId) {
    hint += " 文字数が短すぎます（正常な .p8 は約 250〜265 文字です）。Key ID や Team ID ではなく、.p8 ファイルの中身全文を貼り付けてください。";
  } else if (d.hasBegin && !d.hasEnd) {
    hint += " 末尾の「-----END PRIVATE KEY-----」が切れています。最初から最後まで全文を貼り付けてください。";
  } else {
    hint += " Apple からダウンロードした AuthKey_XXXXXXXXXX.p8 をメモ帳で開き、-----BEGIN PRIVATE KEY----- から -----END PRIVATE KEY----- まで全文をそのまま貼り直してください。";
  }
  throw new Error(
    `${hint} [診断(中身は非表示): length=${d.length}, lines=${d.lines}, hasBegin=${d.hasBegin}, hasEnd=${d.hasEnd}]`
  );
}

function b64url(input) {
  return Buffer.from(input)
    .toString("base64")
    .replace(/=/g, "")
    .replace(/\+/g, "-")
    .replace(/\//g, "_");
}

function makeAscJwt() {
  const now = Math.floor(Date.now() / 1000);
  const header = b64url(JSON.stringify({ alg: "ES256", kid: KEY_ID, typ: "JWT" }));
  const payload = b64url(
    JSON.stringify({
      iss: ISSUER_ID,
      iat: now - 30,
      exp: now + 900,
      aud: "appstoreconnect-v1",
    })
  );
  const signingInput = `${header}.${payload}`;
  const sig = crypto.sign("sha256", Buffer.from(signingInput), {
    key: KEY_P8,
    dsaEncoding: "ieee-p1363",
  });
  return `${signingInput}.${b64url(sig)}`;
}

async function ascRequest(method, apiPath, body) {
  const token = makeAscJwt();
  const res = await fetch(`https://api.appstoreconnect.apple.com${apiPath}`, {
    method,
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let json = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = null;
  }
  if (!res.ok) {
    throw new Error(`App Store Connect API ${method} ${apiPath} failed (${res.status}): ${text}`);
  }
  return json;
}

function run(cmd, args, opts = {}) {
  console.log(`> ${cmd} ${args.join(" ")}`);
  execFileSync(cmd, args, { stdio: "inherit", ...opts });
}

async function main() {
  const workDir = fs.mkdtempSync(path.join(os.tmpdir(), "sakelog-ios-sign-"));
  const keychainPath = path.join(workDir, "build.keychain-db");
  const keychainPass = crypto.randomBytes(16).toString("hex");
  const p12Pass = crypto.randomBytes(16).toString("hex");
  const stamp = Date.now();
  const profileName = `SakeLogV2_CI_${stamp}`;

  let createdCertId = null;
  let createdProfileId = null;

  // Save .p8 for xcrun altool (deleted in finally)
  const privateKeysDir = path.join(os.homedir(), ".appstoreconnect", "private_keys");
  fs.mkdirSync(privateKeysDir, { recursive: true });
  const altoolKeyPath = path.join(privateKeysDir, `AuthKey_${KEY_ID}.p8`);
  fs.writeFileSync(altoolKeyPath, `${KEY_P8}\n`, { mode: 0o600 });

  try {
    console.log(`1. Looking up Bundle ID (${BUNDLE_ID}) in App Store Connect...`);
    const bundleRes = await ascRequest(
      "GET",
      `/v1/bundleIds?filter[identifier]=${encodeURIComponent(BUNDLE_ID)}`
    );
    const bundleObj = (bundleRes.data || []).find(
      (b) => b.attributes?.identifier === BUNDLE_ID
    );
    if (!bundleObj) {
      throw new Error(
        `Bundle ID "${BUNDLE_ID}" が Apple Developer に登録されていません。TESTFLIGHT_SETUP_GUIDE.md の「ステップ1: Bundle ID を登録する」を先に完了してください。`
      );
    }
    const bundleResourceId = bundleObj.id;
    console.log(`   Found Bundle ID resource: ${bundleResourceId}`);

    console.log("2. Generating temporary CSR & creating Apple Distribution certificate...");
    const keyFile = path.join(workDir, "dist.key");
    const csrFile = path.join(workDir, "dist.csr");
    const cerFile = path.join(workDir, "dist.cer");
    const pemFile = path.join(workDir, "dist.pem");
    const p12File = path.join(workDir, "dist.p12");

    run("openssl", [
      "req",
      "-new",
      "-newkey",
      "rsa:2048",
      "-nodes",
      "-keyout",
      keyFile,
      "-out",
      csrFile,
      "-subj",
      "/CN=SakeLogV2 CI/O=SakeLog/C=JP",
    ]);

    const csrPem = fs.readFileSync(csrFile, "utf-8");
    const certRes = await ascRequest("POST", "/v1/certificates", {
      data: {
        type: "certificates",
        attributes: {
          certificateType: "DISTRIBUTION",
          csrContent: csrPem,
        },
      },
    });
    createdCertId = certRes.data.id;
    const certDer = Buffer.from(certRes.data.attributes.certificateContent, "base64");
    fs.writeFileSync(cerFile, certDer);
    console.log(`   Created Distribution certificate: ${createdCertId}`);

    run("openssl", ["x509", "-inform", "DER", "-in", cerFile, "-out", pemFile]);
    const opensslVer = execSync("openssl version", { encoding: "utf-8" });
    const pkcs12Args = [
      "pkcs12",
      "-export",
      "-inkey",
      keyFile,
      "-in",
      pemFile,
      "-out",
      p12File,
      "-passout",
      `pass:${p12Pass}`,
    ];
    if (/OpenSSL 3\./i.test(opensslVer)) {
      pkcs12Args.push("-legacy");
    }
    run("openssl", pkcs12Args);

    console.log("3. Creating temporary macOS keychain & importing certificate...");
    run("security", ["create-keychain", "-p", keychainPass, keychainPath]);
    run("security", ["set-keychain-settings", "-lut", "21600", keychainPath]);
    run("security", ["unlock-keychain", "-p", keychainPass, keychainPath]);

    // Import Apple WWDR G3 intermediate certificate so codesign trusts the distribution cert
    const wwdrFile = path.join(workDir, "AppleWWDRCAG3.cer");
    const wwdrRes = await fetch(
      "https://www.apple.com/certificateauthority/AppleWWDRCAG3.cer"
    );
    if (wwdrRes.ok) {
      fs.writeFileSync(wwdrFile, Buffer.from(await wwdrRes.arrayBuffer()));
      run("security", ["import", wwdrFile, "-k", keychainPath, "-A"]);
    }

    run("security", [
      "import",
      p12File,
      "-k",
      keychainPath,
      "-P",
      p12Pass,
      "-T",
      "/usr/bin/codesign",
      "-T",
      "/usr/bin/security",
      "-A",
    ]);
    run("security", [
      "set-key-partition-list",
      "-S",
      "apple-tool:,apple:,codesign:",
      "-s",
      "-k",
      keychainPass,
      keychainPath,
    ]);
    const loginKeychain = path.join(os.homedir(), "Library", "Keychains", "login.keychain-db");
    run("security", ["list-keychains", "-d", "user", "-s", keychainPath, loginKeychain]);
    run("security", ["default-keychain", "-d", "user", "-s", keychainPath]);
    run("security", ["find-identity", "-v", "-p", "codesigning", keychainPath]);

    console.log("4. Creating App Store provisioning profile...");
    const profileRes = await ascRequest("POST", "/v1/profiles", {
      data: {
        type: "profiles",
        attributes: {
          name: profileName,
          profileType: "IOS_APP_STORE",
        },
        relationships: {
          bundleId: {
            data: { type: "bundleIds", id: bundleResourceId },
          },
          certificates: {
            data: [{ type: "certificates", id: createdCertId }],
          },
        },
      },
    });
    createdProfileId = profileRes.data.id;
    const profileUuid = profileRes.data.attributes.uuid;
    const profileBytes = Buffer.from(profileRes.data.attributes.profileContent, "base64");

    const profilesDirs = [
      path.join(os.homedir(), "Library", "MobileDevice", "Provisioning Profiles"),
      path.join(os.homedir(), "Library", "Developer", "Xcode", "UserData", "Provisioning Profiles"),
    ];
    let installedProfilePath = "";
    for (const dir of profilesDirs) {
      fs.mkdirSync(dir, { recursive: true });
      installedProfilePath = path.join(dir, `${profileUuid}.mobileprovision`);
      fs.writeFileSync(installedProfilePath, profileBytes);
    }
    console.log(`   Installed provisioning profile: ${profileName} (${profileUuid})`);

    // Extract the authoritative Team ID directly from the Apple-signed provisioning profile
    const profilePlistPath = path.join(workDir, "profile.plist");
    run("security", ["cms", "-D", "-i", installedProfilePath, "-o", profilePlistPath]);
    const actualTeamId = execFileSync(
      "plutil",
      ["-extract", "TeamIdentifier.0", "raw", "-o", "-", profilePlistPath],
      { encoding: "utf-8" }
    ).trim();
    const effectiveTeamId = actualTeamId || TEAM_ID;
    console.log(
      `   Using Team ID from Apple profile (length=${effectiveTeamId.length}, matchesSecret=${effectiveTeamId === TEAM_ID})`
    );

    console.log("5. Configuring Manual Signing on App target & Archiving signed iOS app...");
    const pbxprojPath = "ios/App/App.xcodeproj/project.pbxproj";
    const pbxJsonPath = path.join(workDir, "project.pbxproj.json");
    run("plutil", ["-convert", "json", "-o", pbxJsonPath, pbxprojPath]);

    const pbxJson = JSON.parse(fs.readFileSync(pbxJsonPath, "utf-8"));
    let updatedConfigs = 0;
    for (const obj of Object.values(pbxJson.objects || {})) {
      if (obj?.isa === "PBXProject" && obj.attributes?.TargetAttributes) {
        for (const targetAttr of Object.values(obj.attributes.TargetAttributes)) {
          if (targetAttr && typeof targetAttr === "object") {
            targetAttr.ProvisioningStyle = "Manual";
            targetAttr.DevelopmentTeam = effectiveTeamId;
          }
        }
      }
      if (obj?.isa === "XCBuildConfiguration" && obj.buildSettings?.PRODUCT_BUNDLE_IDENTIFIER) {
        delete obj.buildSettings["CODE_SIGN_IDENTITY[sdk=iphoneos*]"];
        obj.buildSettings.CODE_SIGN_IDENTITY = "Apple Distribution";
        obj.buildSettings["CODE_SIGN_IDENTITY[sdk=iphoneos*]"] = "Apple Distribution";
        obj.buildSettings.CODE_SIGN_STYLE = "Manual";
        obj.buildSettings.DEVELOPMENT_TEAM = effectiveTeamId;
        obj.buildSettings.PROVISIONING_PROFILE = profileUuid;
        obj.buildSettings.PROVISIONING_PROFILE_SPECIFIER = profileName;
        updatedConfigs += 1;
      }
    }
    console.log(`   Updated ${updatedConfigs} App target build configurations.`);
    fs.writeFileSync(pbxJsonPath, JSON.stringify(pbxJson), "utf-8");
    run("plutil", ["-convert", "xml1", "-o", pbxprojPath, pbxJsonPath]);
    run("plutil", ["-lint", pbxprojPath]);

    const archivePath = path.join(workDir, "SakeLogV2.xcarchive");
    const exportDir = path.join(workDir, "export-ipa");
    const hasWorkspace = fs.existsSync("ios/App/App.xcworkspace");
    const targetArgs = hasWorkspace
      ? ["-workspace", "ios/App/App.xcworkspace"]
      : ["-project", "ios/App/App.xcodeproj"];

    const archiveLogPath = path.join(workDir, "archive.log");
    try {
      const out = execFileSync(
        "xcodebuild",
        [
          ...targetArgs,
          "-scheme",
          "App",
          "-configuration",
          "Release",
          "-sdk",
          "iphoneos",
          "-archivePath",
          archivePath,
          `MARKETING_VERSION=${MARKETING_VERSION}`,
          `CURRENT_PROJECT_VERSION=${BUILD_NUMBER}`,
          "archive",
        ],
        { encoding: "utf-8", maxBuffer: 50 * 1024 * 1024 }
      );
      fs.writeFileSync(archiveLogPath, out, "utf-8");
      console.log("   Archive succeeded!");
    } catch (archErr) {
      const combined = `${archErr.stdout || ""}\n${archErr.stderr || ""}`;
      const errorLines = combined
        .split(/\r?\n/)
        .filter((l) => /error:|ARCHIVE FAILED|Signing|Provisioning/i.test(l))
        .slice(-25);
      console.error("=== XCODE ARCHIVE ERRORS ===");
      console.error(errorLines.join("\n") || combined.slice(-2000));
      throw new Error("xcodebuild archive failed");
    }

    console.log("6. Exporting .ipa...");
    const exportPlistPath = path.join(workDir, "ExportOptions.plist");
    const exportPlist = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>method</key>
  <string>app-store-connect</string>
  <key>destination</key>
  <string>export</string>
  <key>signingStyle</key>
  <string>manual</string>
  <key>signingCertificate</key>
  <string>Apple Distribution</string>
  <key>teamID</key>
  <string>${effectiveTeamId}</string>
  <key>manageAppVersionAndBuildNumber</key>
  <false/>
  <key>provisioningProfiles</key>
  <dict>
    <key>${BUNDLE_ID}</key>
    <string>${profileName}</string>
  </dict>
</dict>
</plist>
`;
    fs.writeFileSync(exportPlistPath, exportPlist, "utf-8");

    try {
      run("xcodebuild", [
        "-exportArchive",
        "-archivePath",
        archivePath,
        "-exportPath",
        exportDir,
        "-exportOptionsPlist",
        exportPlistPath,
      ]);
    } catch (exportErr) {
      console.error("=== exportArchive failed; printing identity & distribution log ===");
      try {
        run("security", ["find-identity", "-v", "-p", "codesigning", keychainPath]);
      } catch {
        // ignore
      }
      try {
        const logPath = execSync(
          'find /var/folders -name "IDEDistribution.standard.log" 2>/dev/null | head -n 1',
          { encoding: "utf-8" }
        ).trim();
        if (logPath) {
          console.error(fs.readFileSync(logPath, "utf-8").slice(-4000));
        }
      } catch {
        // ignore
      }
      throw exportErr;
    }

    const ipaFiles = fs.readdirSync(exportDir).filter((f) => f.endsWith(".ipa"));
    if (ipaFiles.length === 0) {
      throw new Error("No .ipa file was produced by exportArchive.");
    }
    const ipaPath = path.join(exportDir, ipaFiles[0]);
    console.log(`7. Uploading ${ipaPath} to App Store Connect (TestFlight)...`);
    run("xcrun", [
      "altool",
      "--upload-app",
      "--type",
      "ios",
      "--file",
      ipaPath,
      "--apiKey",
      KEY_ID,
      "--apiIssuer",
      ISSUER_ID,
    ]);

    console.log(
      `SUCCESS: Uploaded SakeLog プレミアムV2 v${MARKETING_VERSION} (build ${BUILD_NUMBER}) to TestFlight!`
    );
  } finally {
    console.log("Cleaning up temporary certificate, profile, and keychain...");
    if (createdProfileId) {
      try {
        await ascRequest("DELETE", `/v1/profiles/${createdProfileId}`);
        console.log(`   Deleted temporary profile: ${createdProfileId}`);
      } catch (e) {
        console.warn("   Profile cleanup warning:", e.message);
      }
    }
    if (createdCertId) {
      try {
        await ascRequest("DELETE", `/v1/certificates/${createdCertId}`);
        console.log(`   Revoked temporary certificate: ${createdCertId}`);
      } catch (e) {
        console.warn("   Certificate cleanup warning:", e.message);
      }
    }
    try {
      execSync(`security delete-keychain "${keychainPath}"`, { stdio: "ignore" });
    } catch {
      // ignore
    }
    fs.rmSync(altoolKeyPath, { force: true });
    fs.rmSync(workDir, { recursive: true, force: true });
  }
}

main().catch((err) => {
  console.error("FATAL:", err instanceof Error ? err.message : String(err));
  process.exit(1);
});
