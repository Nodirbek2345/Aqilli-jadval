const fs = require("fs");
const { execFileSync } = require("child_process");

console.log("Yangi versiya yaratilmoqda...");
const packagePath = "./apps/desktop/package.json";
const tauriPath = "./apps/desktop/src-tauri/tauri.conf.json";
const versionFiles = [
  "apps/desktop/package.json",
  "apps/desktop/src-tauri/tauri.conf.json",
];

// Only allow clean version releases from intentional changes (never `git add .`)
const statusOutput = execFileSync("git", ["status", "--porcelain"], {
  encoding: "utf8",
}).trim();
if (statusOutput) {
  console.error(
    "Xatolik: ish papkasida commit qilinmagan o'zgarishlar bor. Avval ularni ko'rib chiqib commit qiling:\n" +
      statusOutput
  );
  process.exit(1);
}

const pkg = JSON.parse(fs.readFileSync(packagePath, "utf8"));
const oldVersion = pkg.version;
const parts = oldVersion.split(".").map(Number);
if (parts.length !== 3 || parts.some((n) => !Number.isInteger(n) || n < 0)) {
  console.error("Xatolik: noto'g'ri semver versiya: " + oldVersion);
  process.exit(1);
}
parts[2] += 1;
const newVersion = parts.join(".");
console.log("Versiya yangilanmoqda: v" + oldVersion + " -> v" + newVersion);

pkg.version = newVersion;
fs.writeFileSync(packagePath, JSON.stringify(pkg, null, 2) + "\n");
const tauriConf = JSON.parse(fs.readFileSync(tauriPath, "utf8"));
tauriConf.version = newVersion;
fs.writeFileSync(tauriPath, JSON.stringify(tauriConf, null, 2) + "\n");

try {
  console.log("O'zgarishlar git ga saqlanmoqda (faqat versiya fayllari)...");
  execFileSync("git", ["add", "--", ...versionFiles], { stdio: "inherit" });
  execFileSync("git", ["commit", "-m", "Release v" + newVersion], {
    stdio: "inherit",
  });
  console.log("Tag yaratilmoqda...");
  execFileSync("git", ["tag", "v" + newVersion], { stdio: "inherit" });
  console.log("GitHub-ga yuborilmoqda...");
  execFileSync("git", ["push", "origin", "main"], { stdio: "inherit" });
  execFileSync("git", ["push", "origin", "v" + newVersion], { stdio: "inherit" });
  console.log(
    "Barcha ishlar yakunlandi! v" +
      newVersion +
      " versiyasi tayyor va GitHub Actions uni yig'ishni boshladi."
  );
} catch (err) {
  console.error("Xatolik:", err.message);
  process.exit(1);
}
