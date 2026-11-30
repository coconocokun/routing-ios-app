const { spawnSync } = require("node:child_process");
const { createHash } = require("node:crypto");
const { existsSync, readFileSync, writeFileSync } = require("node:fs");
const { dirname, join, resolve } = require("node:path");
const { configurePodfile } = require("./with-sqlite-pod.cjs");

const project = resolve(__dirname, "..");
const ios = join(project, "ios");
const args = process.argv.slice(2);

function run(command, commandArgs, cwd = project) {
  const result = spawnSync(command, commandArgs, { cwd, stdio: "inherit" });
  if (result.error) throw result.error;
  if (result.status !== 0) process.exit(result.status ?? 1);
}

if (!args.includes("--help") && !args.includes("-h")) {
  require("./stage-watch.cjs");

  const podfile = join(ios, "Podfile");
  if (!args.includes("--no-install") && existsSync(podfile)) {
    const original = readFileSync(podfile, "utf8");
    const configured = configurePodfile(original);
    if (configured !== original) writeFileSync(podfile, configured);

    const manifest = join(ios, "Pods", "Manifest.lock");
    const checksum = createHash("sha1").update(configured).digest("hex");
    const sqlite = join(dirname(require.resolve("expo-sqlite/package.json")), "ios");
    // A dependency reinstall can remove these podspec-generated files even when the Podfile is current.
    const missingSources = ["sqlite3.c", "sqlite3.h"].some((file) => !existsSync(join(sqlite, file)));
    const podsCurrent = existsSync(manifest) && readFileSync(manifest, "utf8").includes(`PODFILE CHECKSUM: ${checksum}`);
    if (missingSources || !podsCurrent) {
      console.log("Syncing iOS pods for ExpoSQLite.");
      run("pod", ["install"], ios);
    }
  }
}

run(process.execPath, [require.resolve("expo/bin/cli"), "run:ios", ...args]);
