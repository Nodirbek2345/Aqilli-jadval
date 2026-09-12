const fs = require("fs");
const { execSync } = require("child_process");
console.log("Yangi versiya yaratilmoqda...");
const packagePath = "./apps/desktop/package.json";
const tauriPath = "./apps/desktop/src-tauri/tauri.conf.json";
const pkg = JSON.parse(fs.readFileSync(packagePath, "utf8"));
const oldVersion = pkg.version;
const parts = oldVersion.split(".").map(Number);
parts[2] += 1;
const newVersion = parts.join(".");
console.log("Versiya yangilanmoqda: v" + oldVersion + " -> v" + newVersion);
pkg.version = newVersion;
fs.writeFileSync(packagePath, JSON.stringify(pkg, null, 2) + "\n");
const tauriConf = JSON.parse(fs.readFileSync(tauriPath, "utf8"));
tauriConf.version = newVersion;
fs.writeFileSync(tauriPath, JSON.stringify(tauriConf, null, 2) + "\n");
try {
  console.log("O zgarishlar git ga saqlanmoqda...");
  execSync("git add .");
  execSync("git commit -m \"Release v" + newVersion + "\"");
  console.log("Tag yaratilmoqda...");
  execSync("git tag v" + newVersion);
  console.log("GitHub-ga yuborilmoqda...");
  execSync("git push origin main");
  execSync("git push origin v" + newVersion);
  console.log("Barcha ishlar yakunlandi! v" + newVersion + " versiyasi tayyor va GitHub Actions uni yig ishni boshladi.");
} catch (err) {
  console.error("Xatolik:", err.message);
}
