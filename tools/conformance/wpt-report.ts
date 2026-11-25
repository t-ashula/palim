import {
  createReadStream,
  mkdirSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import { relative, resolve } from "node:path";
import { createInterface } from "node:readline";
import { pathToFileURL } from "node:url";

import type {
  Classification,
  FixtureRevisions,
  RawCaseResult,
} from "./report.js";
import type {
  WPTProgressReport,
  WPTReport,
  WPTTestResult,
} from "./wpt-progress.js";
import {
  buildWPTProgressReport,
  renderWPTProgressMarkdown,
  selectWPTURLs,
} from "./wpt-progress.js";

interface ConformanceManifest {
  readonly schemaVersion: number;
  readonly fixtures: FixtureRevisions;
}

function classification(status: string): Classification {
  switch (status) {
    case "OK":
    case "PASS":
      return "pass";
    case "FAIL":
      return "fail";
    case "TIMEOUT":
      return "timeout";
    case "SKIP":
      return "skip";
    default:
      return "error";
  }
}

function rawResult(
  test: WPTTestResult,
  caseId: string,
  testName: string,
  status: string,
  message?: string | null,
  stack?: string | null,
): RawCaseResult {
  const resultClassification = classification(status);
  return {
    schemaVersion: 1,
    caseId,
    suite: "wpt-window",
    profile: "window",
    fixtureFile: test.test,
    classification: resultClassification,
    testFile: `conformance/wpt/wpt${test.test}`,
    testName,
    ...(test.duration === undefined
      ? {}
      : { durationMilliseconds: test.duration }),
    ...(resultClassification === "pass" || (message == null && stack == null)
      ? {}
      : {
          errors: [
            { message: message ?? "", ...(stack == null ? {} : { stack }) },
          ],
        }),
  };
}

export function convertWPTReport(report: WPTReport): RawCaseResult[] {
  const results: RawCaseResult[] = [];
  for (const test of report.results) {
    if (test.subtests.length === 0 || classification(test.status) !== "pass") {
      results.push(
        rawResult(
          test,
          `${test.test}#harness`,
          test.test,
          test.status,
          test.message,
          test.stack,
        ),
      );
    }
    for (const subtest of test.subtests) {
      results.push(
        rawResult(
          test,
          `${test.test}#${subtest.name}`,
          `${test.test} — ${subtest.name}`,
          subtest.status,
          subtest.message,
          subtest.stack,
        ),
      );
    }
  }
  return results;
}

function requiredEnvironment(name: string): string {
  const value = process.env[name];
  if (value === undefined || value === "") {
    throw new Error(`${name} is required by the WPT report converter`);
  }
  return value;
}

function readPrefixes(path: string): string[] {
  return readFileSync(path, "utf8")
    .split(/\r?\n/u)
    .map((line) => line.trim())
    .filter((line) => line !== "" && !line.startsWith("#"));
}

export async function withWPTStacks(
  report: WPTReport,
  lines: AsyncIterable<string>,
): Promise<WPTReport> {
  interface TestStacks {
    stack?: string;
    subtests: (string | undefined)[];
  }
  const stacks = new Map<string, TestStacks>();
  const key = (test: string, subsuite = "") => JSON.stringify([subsuite, test]);
  for await (const line of lines) {
    if (line.trim() === "") {
      continue;
    }
    const event = JSON.parse(line) as {
      action: string;
      test?: string;
      subsuite?: string;
      stack?: string;
    };
    if (typeof event.test !== "string") {
      continue;
    }
    const id = key(event.test, event.subsuite);
    if (event.action === "test_start") {
      stacks.set(id, { subtests: [] });
    }
    const entry = stacks.get(id);
    if (entry === undefined) {
      continue;
    }
    if (event.action === "test_status") {
      entry.subtests.push(event.stack);
    } else if (event.action === "test_end" && typeof event.stack === "string") {
      entry.stack = event.stack;
    }
  }
  return {
    ...report,
    results: report.results.map((test) => {
      const entry = stacks.get(key(test.test, test.subsuite));
      if (entry === undefined) {
        return test;
      }
      return {
        ...test,
        ...(entry.stack === undefined ? {} : { stack: entry.stack }),
        subtests: test.subtests.map((subtest, index) => {
          const stack = entry.subtests[index];
          return stack === undefined ? subtest : { ...subtest, stack };
        }),
      };
    }),
  };
}

async function main(): Promise<void> {
  const wptReportPath = process.argv[2];
  const exitCode = Number(process.argv[3]);
  if (wptReportPath === undefined || !Number.isInteger(exitCode)) {
    throw new TypeError("usage: wpt-report.ts WPT_REPORT EXIT_CODE");
  }
  const rawDirectory = resolve(
    requiredEnvironment("PALIM_CONFORMANCE_RAW_DIRECTORY"),
  );
  const reportDirectory = resolve(
    requiredEnvironment("PALIM_CONFORMANCE_REPORT_DIRECTORY"),
  );
  const manifestPath = resolve(
    requiredEnvironment("PALIM_CONFORMANCE_MANIFEST"),
  );
  let wptReport = JSON.parse(readFileSync(wptReportPath, "utf8")) as WPTReport;
  const eventLog = process.argv[4];
  if (eventLog !== undefined) {
    wptReport = await withWPTStacks(
      wptReport,
      createInterface({
        input: createReadStream(eventLog),
        crlfDelay: Infinity,
      }),
    );
    writeFileSync(wptReportPath, JSON.stringify(wptReport) + "\n");
  }
  const manifest = JSON.parse(
    readFileSync(manifestPath, "utf8"),
  ) as ConformanceManifest;
  if (manifest.schemaVersion !== 1) {
    throw new Error(
      `unsupported conformance manifest schema ${String(manifest.schemaVersion)}`,
    );
  }
  const results = convertWPTReport(wptReport);
  const runStatus: WPTProgressReport["runStatus"] =
    exitCode === 0 ? "passed" : exitCode >= 128 ? "interrupted" : "failed";
  const include = readPrefixes(requiredEnvironment("PALIM_WPT_INCLUDE_FILE"));
  const exclude = readPrefixes(requiredEnvironment("PALIM_WPT_EXCLUDE_FILE"));
  const wptManifest = JSON.parse(
    readFileSync(requiredEnvironment("PALIM_WPT_MANIFEST"), "utf8"),
  ) as unknown;
  const selectedURLs = selectWPTURLs(wptManifest, include, exclude);
  const fixture = manifest.fixtures["wpt/wpt"];
  if (fixture === undefined) {
    throw new Error("missing fixture revision for wpt/wpt");
  }
  const report = buildWPTProgressReport(
    wptReport,
    selectedURLs,
    include,
    exclude,
    fixture.revision,
    runStatus,
  );
  mkdirSync(rawDirectory, { recursive: true });
  mkdirSync(reportDirectory, { recursive: true });
  writeFileSync(
    resolve(rawDirectory, "results.jsonl"),
    results.map((result) => JSON.stringify(result)).join("\n") + "\n",
  );
  writeFileSync(
    resolve(reportDirectory, "report.json"),
    `${JSON.stringify(report, null, 2)}\n`,
  );
  writeFileSync(
    resolve(reportDirectory, "report.md"),
    renderWPTProgressMarkdown(report),
  );
  writeFileSync(
    resolve(rawDirectory, "run.json"),
    `${JSON.stringify(
      {
        schemaVersion: 1,
        runStatus,
        resultCount: results.length,
        selectedURLCount: report.totals.total,
        executedURLCount: report.totals.executed,
        fixtures: manifest.fixtures,
        wptReport: relative(process.cwd(), wptReportPath),
        reportFiles: [
          relative(process.cwd(), resolve(reportDirectory, "report.json")),
          relative(process.cwd(), resolve(reportDirectory, "report.md")),
        ],
      },
      null,
      2,
    )}\n`,
  );
}

const entryPath = process.argv[1];
if (
  entryPath !== undefined &&
  import.meta.url === pathToFileURL(entryPath).href
) {
  await main();
}
