# jdk-utils: Gradle 8.9+ provisioned JDKs not detected (minimal reproduction)

Gradle 8.9 changed how toolchain auto-provisioning lays out `~/.gradle/jdks`
([gradle/gradle#28455](https://github.com/gradle/gradle/pull/28455),
[8.9 upgrade note](https://docs.gradle.org/8.9/userguide/upgrading_version_8.html#change_to_toolchain_provisioning)):

| Gradle    | Java Home (Linux)                                    |
|-----------|------------------------------------------------------|
| ≤ 8.8     | `~/.gradle/jdks/<archive-name>/<jdk-dir>/`           |
| ≥ 8.9     | `~/.gradle/jdks/<vendor>-<major>-<arch>-<os>.2/`     |

On macOS the Java Home is `Contents/Home` under that folder.

`jdk-utils`' Gradle scanner (`src/from/gradle.ts`) only looks one level below
each folder, so for the new layout it tries `bin/`, `lib/`, `conf/`, … as Java
Homes and finds nothing.

`repro.js` builds a throwaway `GRADLE_USER_HOME` in the OS temp dir with:

1. a JDK in the Gradle 8.9+ layout (stub `bin/java`, `bin/javac`, `release`,
   plus Gradle's `.ready` / `provisioned.ok` markers), and
2. a JDK in the old nested layout, as a control.

It then calls `findRuntimes()`, keeps only results under that temp dir, and
exits non-zero if either JDK is missing. No real JDK or Gradle download needed.

## Run

Confirm `node-jdk-utils` fails w/ Gradle 8.9+:

```sh
npm install
node repro.js 0.5.1               # jdk-utils@0.5.1 (locked by coc-java)
node repro.js 0.7.0               # jdk-utils@0.7.0 (latest)
```

If you clone a fixed version of `node-jdk-utils` (e.g. [andrew-chang-dewitt/node-jdk-utils](github.com/andrew-chang-dewitt/node-jdk-utils)) to a sibling directory by this repro, you can verify it works:

```sh
node repro.js ../node-jdk-utils   # a local checkout, after `npm ci && npm run build`
```

## Result

Published versions (0.5.1 and 0.7.0 print the same):

```
FAIL  new flat layout (Gradle 9.6): jdks/amazon_com_inc_-21-amd64-linux.2 -> NOT FOUND
PASS  old nested layout (control): jdks/eclipse_adoptium-17-amd64-linux/jdk-17.0.2+8 -> found, Java 17, sources: Gradle

BUG REPRODUCED: Gradle-provisioned JDK missing
```

With the fix (`fix/gradle-scan`):

```
PASS  new flat layout (Gradle 9.6): jdks/amazon_com_inc_-21-amd64-linux.2 -> found, Java 21, sources: Gradle
PASS  old nested layout (control): jdks/eclipse_adoptium-17-amd64-linux/jdk-17.0.2+8 -> found, Java 17, sources: Gradle

OK: all Gradle-provisioned JDKs found
```
