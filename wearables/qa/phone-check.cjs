const fs = require("node:fs");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const { createHash } = require("node:crypto");
const readline = require("node:readline/promises");

const value = (flag) => process.argv[process.argv.indexOf(flag) + 1];
const platform = value("--platform");
const output = value("--output");
if (
  !["android", "ios"].includes(platform) ||
  !output ||
  !/\.json$/i.test(output)
) {
  console.error(
    "Use --platform android|ios --output <evidence.json> [--interactive] [--adb <adb.exe>]",
  );
  process.exit(1);
}
const cases = [
  [
    "permissions",
    "Grant selected Apple Health / Health Connect reads",
    "Only granted readable categories appear; denied categories remain missing.",
    "OS grants screenshot and preview grant list",
  ],
  [
    "steps",
    "Compare today's steps with individual platform records in the same timezone",
    "Same source/interval units; partial totals and exclusions explained.",
    "Platform records and dashboard date/zone",
  ],
  [
    "sleep",
    "Read last-night asleep stages, including a cross-midnight session",
    "Asleep union excludes awake/in-bed-only time and duplicate stages.",
    "Source stage intervals and displayed sleep total",
  ],
  [
    "heart",
    "Read latest heart rate and resting heart rate",
    "Separate types, correct bpm and source; missing resting stays missing.",
    "Source samples and preview timestamps",
  ],
  [
    "timestamps",
    "Check offsets, local dates and timezone changes",
    "Instants remain unchanged; day grouping follows selected zone.",
    "Before/after timezone evidence",
  ],
  [
    "duplicates",
    "Sync identical records twice and retry a lost response",
    "One logical observation and one receipt per committed batch ID.",
    "Receipt IDs/counts and owned history",
  ],
  [
    "revocation",
    "Revoke OS read access, then explicitly withdraw server consent",
    "No revoked reads; server purge acknowledged or durable withdrawal pending.",
    "OS state, connection status and owned history",
  ],
  [
    "accounts",
    "Queue A offline, sign out, sign in B, return to A",
    "B cannot see/send A queue; A resumes only after verified identity and native read.",
    "Two-account redacted status evidence",
  ],
  [
    "offline",
    "Queue upload, terminate app, reopen and reconnect",
    "Encrypted queue restored for same account; exact batch replay has no duplicate.",
    "Pre-close and post-restart receipt/status evidence",
  ],
  [
    "withdrawal",
    "Request disconnect offline, terminate, reopen and sign in",
    "Withdrawal resumes before uploads; server data purged after acknowledgement.",
    "Pending withdrawal and inactive server connection",
  ],
  [
    "persistence",
    "Upload real consented records and read authenticated history",
    "Source/native IDs, units, instants and context match across device and API.",
    "Sanitized request/receipt and owned API history",
  ],
  [
    "dashboard",
    "Compare native app and server dashboard across two sources",
    "Recorded zero and missing differ; overlap/partial coverage remains explicit.",
    "Same-date source comparison and skipped/coverage flags",
  ],
];
(async () => {
  const report = {
    platform,
    generatedAt: new Date().toISOString(),
    automated: {},
    tests: cases.map(([id, action, expected, evidence]) => ({
      id,
      action,
      expected,
      evidenceRequired: evidence,
      status: "Blocked",
      evidenceReference: null,
      notes: "Awaiting physical-device execution",
    })),
  };
  if (platform === "android") {
    const adb = process.argv.includes("--adb") ? value("--adb") : "adb";
    const probe = spawnSync(adb, ["devices"], {
      encoding: "utf8",
      windowsHide: true,
    });
    const devices = (probe.stdout ?? "")
      .split(/\r?\n/)
      .filter((line) => /\sdevice$/.test(line.trim()))
      .map((line) => line.split(/\s+/)[0]);
    report.automated = {
      adbAvailable: !probe.error,
      connectedDeviceCount: devices.length,
      deviceReferences: devices.map((serial) =>
        createHash("sha256").update(serial).digest("hex").slice(0, 16),
      ),
    };
  }
  if (process.argv.includes("--interactive")) {
    const prompt = readline.createInterface({
      input: process.stdin,
      output: process.stdout,
    });
    try {
      for (const test of report.tests) {
        console.log(
          "\n" + test.id + " — " + test.action + "\nExpected " + test.expected,
        );
        const status = (
          await prompt.question(
            "Observed result [Tested/Failed/Blocked, default Blocked] ",
          )
        ).trim();
        if (!["Tested", "Failed"].includes(status)) continue;
        const reference = (
          await prompt.question(
            "Evidence file path, with personal information redacted ",
          )
        ).trim();
        if (!reference || !fs.existsSync(reference)) {
          test.notes = "Evidence file missing; result remains blocked";
          continue;
        }
        test.status = status;
        test.evidenceReference = path.resolve(reference);
        test.notes = "Operator-recorded observation";
      }
    } finally {
      prompt.close();
    }
  }
  fs.mkdirSync(path.dirname(path.resolve(output)), { recursive: true });
  fs.writeFileSync(output, JSON.stringify(report, null, 2) + "\n");
  console.log(
    "Saved device checklist with " +
      report.tests.filter((test) => test.status === "Tested").length +
      " operator-verified cases.",
  );
})().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
