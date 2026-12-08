#!/usr/bin/env node
// Minimal reproduction: jdk-utils does not find JDKs that newer Gradle versions
// provision into a flat ~/.gradle/jdks/<id>/ layout.
//
// Usage:
//   node repro.js 0.5.1             # published jdk-utils@0.5.1 (what coc-java locks)
//   node repro.js 0.7.0             # published jdk-utils@0.7.0 (latest)
//   node repro.js ../node-jdk-utils # a local, built checkout (needs `npm run build`)
//
// Exits 0 when every expected JDK is found, 1 otherwise.
"use strict";
const fs = require("fs");
const os = require("os");
const path = require("path");

const target = process.argv[2];
if (!target) {
    console.error("usage: node repro.js <0.5.1 | 0.7.0 | path/to/node-jdk-utils>");
    process.exit(2);
}

const isWindows = process.platform === "win32";
const isMac = process.platform === "darwin";
const exe = (name) => (isWindows ? `${name}.exe` : name);

// Fake JDK: jdk-utils only checks that bin/java and bin/javac exist and reads
// JAVA_VERSION from the `release` file, so empty stubs are enough.
function makeJdk(home, version) {
    fs.mkdirSync(path.join(home, "bin"), { recursive: true });
    fs.writeFileSync(path.join(home, "bin", exe("java")), "");
    fs.writeFileSync(path.join(home, "bin", exe("javac")), "");
    fs.writeFileSync(path.join(home, "release"), `JAVA_VERSION="${version}"\n`);
}

const gradleUserHome = fs.mkdtempSync(path.join(os.tmpdir(), "jdk-utils-gradle-repro-"));
const jdks = path.join(gradleUserHome, "jdks");

// 1. New layout, as written by Gradle 9.6 (DefaultJdkCacheDirectory): the
//    install folder IS the JDK root, named <vendor>-<major>-<arch>-<os>.2, with
//    `.ready` and `provisioned.ok` markers. On macOS the home is Contents/Home.
const flatDir = path.join(jdks, "amazon_com_inc_-21-amd64-linux.2");
const flatHome = isMac ? path.join(flatDir, "Contents", "Home") : flatDir;
makeJdk(flatHome, "21.0.11");
fs.writeFileSync(path.join(flatDir, ".ready"), "");
fs.writeFileSync(path.join(flatDir, "provisioned.ok"), "");

// 2. Control: old nested layout (<distro>/<jdk-home>/), which jdk-utils supports.
const nestedDistro = path.join(jdks, "eclipse_adoptium-17-amd64-linux");
const nestedHome = isMac
    ? path.join(nestedDistro, "jdk-17.0.2+8", "Contents", "Home")
    : path.join(nestedDistro, "jdk-17.0.2+8");
makeJdk(nestedHome, "17.0.2");

// jdk-utils reads GRADLE_USER_HOME when the module loads, so set it first.
process.env.GRADLE_USER_HOME = gradleUserHome;
const modulePath = /^\d+\.\d+\.\d+$/.test(target) ? `jdk-utils-${target}` : path.resolve(target);
const jdkUtils = require(modulePath);

(async () => {
    try {
        const runtimes = await jdkUtils.findRuntimes({ checkJavac: true, withVersion: true, withTags: true });
        // Ignore JDKs found elsewhere on this machine (PATH, SDKMAN, ...).
        const found = runtimes.filter((r) => r.homedir.startsWith(gradleUserHome));
        const byHome = new Map(found.map((r) => [r.homedir, r]));

        console.log(`jdk-utils: ${target}`);
        console.log(`GRADLE_USER_HOME: ${gradleUserHome}\n`);
        let ok = true;
        for (const [label, home] of [
            ["new flat layout (Gradle 9.6)", flatHome],
            ["old nested layout (control)", nestedHome],
        ]) {
            const r = byHome.get(home);
            if (!r) ok = false;
            const detail = r ? `found, Java ${r.version && r.version.major}, sources: ${jdkUtils.getSources(r).join(", ")}` : "NOT FOUND";
            console.log(`${r ? "PASS" : "FAIL"}  ${label}: ${path.relative(gradleUserHome, home)} -> ${detail}`);
        }
        console.log(`\n${ok ? "OK: all Gradle-provisioned JDKs found" : "BUG REPRODUCED: Gradle-provisioned JDK missing"}\n`);
        process.exitCode = ok ? 0 : 1;
    } finally {
        fs.rmSync(gradleUserHome, { recursive: true, force: true });
    }
})();
