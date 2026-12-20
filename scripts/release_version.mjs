// Prepares the release PR (ADR 0022): reads the release plan from
// `changeset status`, has `changeset version` bump the product package and
// delete the changesets, writes their entries as the next section of
// CHANGELOG.md, and copies the new version into VERSION.
//
//   pnpm release:version [--date YYYY-MM-DD]
//
// Run it from the repository root; pnpm puts the Changesets CLI on PATH. The
// section is dated today unless --date says otherwise, for a release that has
// to settle its date ahead, such as one announcing a deprecation, whose Link
// header names the section's anchor.
//
// It changes nothing until every check has passed: no changeset may bump a
// package other than delvemoar or put text outside the six Keep a Changelog
// headings, [Unreleased] must hold no entries, and VERSION must agree with
// the product package.
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const PRODUCT = "delvemoar";
const PRODUCT_MANIFEST = "packages/product/package.json";
const SECTIONS = [
  "Added",
  "Changed",
  "Deprecated",
  "Removed",
  "Fixed",
  "Security",
];
const RELEASE_HEADING = /^## \[\d+\.\d+\.\d+\] - \d{4}-\d{2}-\d{2}$/m;
const USAGE = "pnpm release:version [--date YYYY-MM-DD]";

class ReleaseError extends Error {}

function fail(message) {
  throw new ReleaseError(message);
}

function parseArgs(argv) {
  let date;
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--date") {
      date = argv[++i] ?? "";
    } else if (arg.startsWith("--date=")) {
      date = arg.slice("--date=".length);
    } else {
      fail(`unknown argument ${arg}; usage: ${USAGE}`);
    }
  }
  if (date === undefined) return { date: today() };
  if (!isDate(date)) fail(`--date takes a date as YYYY-MM-DD, not "${date}"`);
  return { date };
}

function isDate(text) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return false;
  const parsed = new Date(`${text}T00:00:00Z`);
  return (
    !Number.isNaN(parsed.getTime()) && parsed.toISOString().startsWith(text)
  );
}

// the maintainer's date, not UTC's
function today() {
  const now = new Date();
  const pad = (n) => String(n).padStart(2, "0");
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

function changeset(...args) {
  const result = spawnSync("changeset", args, {
    stdio: ["ignore", "inherit", "inherit"],
  });
  if (result.error?.code === "ENOENT") {
    fail(
      "the Changesets CLI is not on PATH; run this as `pnpm release:version`",
    );
  }
  if (result.error) throw result.error;
  if (result.status !== 0) {
    fail(`\`changeset ${args[0]}\` exited with ${result.status}`);
  }
}

function readPlan() {
  const dir = mkdtempSync(join(tmpdir(), "release-version-"));
  try {
    const file = join(dir, "plan.json");
    changeset("status", `--output=${file}`);
    return JSON.parse(readFileSync(file, "utf8"));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

function productRelease({ releases }) {
  const others = releases.filter((r) => r.name !== PRODUCT).map((r) => r.name);
  if (others.length) {
    fail(`a changeset may bump only ${PRODUCT}, not ${others.join(", ")}`);
  }
  const release = releases.find((r) => r.name === PRODUCT);
  if (!release) {
    fail(`no changeset bumps ${PRODUCT}, so there is nothing to release`);
  }
  return release;
}

// a changeset's summary is its body: `### Heading` blocks of `- ` entries
function collectEntries(changesets) {
  const entries = new Map(SECTIONS.map((section) => [section, []]));
  for (const { id, summary, releases } of changesets) {
    const where = `.changeset/${id}.md`;
    let section = null;
    let item = null;
    let afterBlank = false;
    let count = 0;
    const flush = () => {
      if (!item) return;
      entries.get(section).push(item.join("\n").trimEnd());
      count++;
      item = null;
    };
    for (const line of summary.split("\n")) {
      if (line.startsWith("#")) {
        flush();
        section = /^### (.+?)\s*$/.exec(line)?.[1];
        if (!SECTIONS.includes(section)) {
          fail(
            `${where}: "${line}" is not one of ${SECTIONS.map((s) => `### ${s}`).join(", ")}`,
          );
        }
      } else if (line.startsWith("- ")) {
        if (!section) fail(`${where}: an entry comes before any heading`);
        flush();
        item = [line];
      } else if (!line.trim()) {
        item?.push(line);
      } else if (item && (line.startsWith(" ") || !afterBlank)) {
        item.push(line);
      } else {
        fail(
          `${where}: text outside an entry (entries are "- " items under a heading): ${line.trim()}`,
        );
      }
      afterBlank = !line.trim();
    }
    flush();
    if (count && !releases.length) {
      fail(
        `${where}: holds entries but bumps nothing; its frontmatter needs "${PRODUCT}": patch`,
      );
    }
  }
  return entries;
}

function renderSection(version, date, entries) {
  const blocks = [];
  for (const section of SECTIONS) {
    const items = entries
      .get(section)
      .toSorted((a, b) => a.localeCompare(b, "en"));
    if (!items.length) continue;
    // an entry of several paragraphs makes the list loose, as Prettier has it
    const loose = items.some((item) => item.includes("\n\n"));
    blocks.push(`### ${section}\n\n${items.join(loose ? "\n\n" : "\n")}`);
  }
  if (!blocks.length) {
    fail("the changesets hold no entries, so the section would be empty");
  }
  return `## [${version}] - ${date}\n\n${blocks.join("\n\n")}\n`;
}

function insertSection(changelog, version, section) {
  const unreleased = changelog.search(/^## \[Unreleased\]$/m);
  if (unreleased < 0) fail('CHANGELOG.md has no "## [Unreleased]" heading');
  const offset = changelog.slice(unreleased).search(RELEASE_HEADING);
  if (offset < 0) {
    fail("CHANGELOG.md has no release after [Unreleased] to write above");
  }
  const at = unreleased + offset;
  if (/^\s*[-*+] /m.test(changelog.slice(unreleased, at))) {
    fail(
      "[Unreleased] in CHANGELOG.md still holds entries; move them into a changeset first",
    );
  }
  if (
    new RegExp(`^## \\[${version.replaceAll(".", "\\.")}\\]`, "m").test(
      changelog,
    )
  ) {
    fail(`CHANGELOG.md already has a section for ${version}`);
  }
  return `${changelog.slice(0, at)}${section}\n${changelog.slice(at)}`;
}

function main() {
  const { date } = parseArgs(process.argv.slice(2));
  const plan = readPlan();
  const release = productRelease(plan);
  const current = readFileSync("VERSION", "utf8").trim();
  if (current !== release.oldVersion) {
    fail(
      `VERSION says ${current}, but ${PRODUCT} is at ${release.oldVersion}; they must agree`,
    );
  }
  const section = renderSection(
    release.newVersion,
    date,
    collectEntries(plan.changesets),
  );
  const changelog = insertSection(
    readFileSync("CHANGELOG.md", "utf8"),
    release.newVersion,
    section,
  );

  // every check has passed: from here on the tree changes
  changeset("version");
  const bumped = JSON.parse(readFileSync(PRODUCT_MANIFEST, "utf8")).version;
  if (bumped !== release.newVersion) {
    fail(
      `\`changeset version\` left ${PRODUCT} at ${bumped}, not ${release.newVersion}`,
    );
  }
  writeFileSync("CHANGELOG.md", changelog);
  writeFileSync("VERSION", `${release.newVersion}\n`);
  console.log(
    `release_version: ${PRODUCT} ${release.oldVersion} -> ${release.newVersion}, dated ${date}`,
  );
  console.log(
    `release_version: commit CHANGELOG.md, VERSION, ${PRODUCT_MANIFEST}, and the deleted changesets as "chore(release): v${release.newVersion}"`,
  );
}

try {
  main();
} catch (error) {
  if (!(error instanceof ReleaseError)) throw error;
  console.error(`release_version: error: ${error.message}`);
  process.exitCode = 1;
}
