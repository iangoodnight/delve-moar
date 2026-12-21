// Checks a pull request against the changeset rules (ADR 0022), for the
// "Changeset — check" job in CI:
//
//   node scripts/check_changeset.mjs --base <ref> [--author <login>]
//
// - a pull request that changes apps/ adds a changeset to .changeset/; an
//   empty one (`pnpm changeset --empty`) counts. Dependabot's pull requests
//   need none, nor does one that brings a release into main, as a hotfix's
//   does: the release used its changesets up, and CHANGELOG.md has the entries.
// - every changeset bumps only delvemoar and holds entries under the six
//   Keep a Changelog headings and nothing else; one that bumps nothing holds
//   no entries, and one that bumps delvemoar holds at least one.
// - VERSION agrees with the product package, packages/product/package.json.
// - every other workspace package is in .changeset/config.json's ignore list,
//   so that `pnpm changeset` offers only delvemoar.
//
// <ref> is the pull request's base, such as origin/main; the diff runs from
// where the branch left it. Run it from the repository root.
import { spawnSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync } from "node:fs";

import { PRODUCT, ScriptError, fail, parseEntries } from "./lib/changesets.mjs";

const USAGE = "check_changeset.mjs --base <ref> [--author <login>]";
const DEPENDABOT = "dependabot[bot]";
const BUMPS = new Set(["patch", "minor", "major"]);

function parseArgs(argv) {
  const args = {};
  for (let i = 0; i < argv.length; i++) {
    const match = /^--(base|author)(?:=(.*))?$/.exec(argv[i]);
    if (!match) fail(`unknown argument ${argv[i]}; usage: ${USAGE}`);
    args[match[1]] = match[2] ?? argv[++i] ?? "";
  }
  if (!args.base) fail(`--base names the pull request's base; usage: ${USAGE}`);
  return args;
}

function git(...args) {
  const result = spawnSync("git", args, { encoding: "utf8" });
  if (result.error) throw result.error;
  if (result.status !== 0) {
    fail(`\`git ${args.join(" ")}\` failed: ${result.stderr.trim()}`);
  }
  return result.stdout;
}

// paths the pull request adds, modifies, or deletes, by status letter
function changedPaths(base) {
  return git("diff", "--name-status", "--no-renames", `${base}...HEAD`)
    .split("\n")
    .filter(Boolean)
    .map((line) => {
      const [status, path] = line.split("\t");
      return { status, path };
    });
}

function changesetFiles() {
  return readdirSync(".changeset")
    .filter((file) => file.endsWith(".md") && file !== "README.md")
    .sort();
}

// a changeset: `---`, one `"package": bump` line per package, `---`, a body;
// an empty one has no lines there, or the `{}` that `changeset --empty` writes
function checkChangeset(file) {
  const where = `.changeset/${file}`;
  const text = readFileSync(where, "utf8");
  const match = /^---\n([\s\S]*?)^---\n([\s\S]*)$/m.exec(text);
  if (!match || match.index !== 0) {
    fail(`${where}: starts with no frontmatter between "---" lines`);
  }
  const lines = match[1].split("\n").filter((line) => line.trim());
  const empty = lines.length === 1 && lines[0].trim() === "{}";
  const bumps = (empty ? [] : lines).map((line) => {
    const bump = /^(["']?)([^"'\s:]+)\1:\s*(\S+)\s*$/.exec(line);
    if (!bump || !BUMPS.has(bump[3])) {
      fail(
        `${where}: frontmatter line ${line} must read "<package>": patch, minor, or major`,
      );
    }
    return { name: bump[2], type: bump[3] };
  });
  const others = bumps.filter((b) => b.name !== PRODUCT).map((b) => b.name);
  if (others.length) {
    fail(`${where}: may bump only ${PRODUCT}, not ${others.join(", ")}`);
  }
  const entries = parseEntries(match[2].trim(), where);
  if (bumps.length && !entries.length) {
    fail(
      `${where}: bumps ${PRODUCT} but holds no entries; write one, or make it an empty changeset`,
    );
  }
  if (!bumps.length && entries.length) {
    fail(
      `${where}: holds entries but bumps nothing; its frontmatter needs "${PRODUCT}": patch`,
    );
  }
}

function checkVersions() {
  const version = readFileSync("VERSION", "utf8").trim();
  const manifest = "packages/product/package.json";
  const product = JSON.parse(readFileSync(manifest, "utf8"));
  if (product.name !== PRODUCT) {
    fail(`${manifest} names ${product.name}, not ${PRODUCT}`);
  }
  if (product.version !== version) {
    fail(
      `VERSION says ${version}, but ${manifest} says ${product.version}; they change together, in the release PR`,
    );
  }
  return version;
}

// the packages pnpm-workspace.yaml lists, as plain paths or `dir/*`
function workspacePackages() {
  const yaml = readFileSync("pnpm-workspace.yaml", "utf8");
  const block = /^packages:\n((?:[ \t]+-.*\n?)+)/m.exec(yaml);
  if (!block) fail("pnpm-workspace.yaml lists no packages");
  const patterns = [...block[1].matchAll(/-\s*["']?([^"'\n]+?)["']?\s*$/gm)];
  const dirs = patterns.flatMap(([, pattern]) => {
    if (pattern.endsWith("/*") && !/[*?[{!]/.test(pattern.slice(0, -2))) {
      const parent = pattern.slice(0, -2);
      return readdirSync(parent, { withFileTypes: true })
        .filter((entry) => entry.isDirectory())
        .map((entry) => `${parent}/${entry.name}`);
    }
    if (/[*?[{!]/.test(pattern)) {
      fail(
        `pnpm-workspace.yaml: this check reads plain paths and "dir/*", not ${pattern}`,
      );
    }
    return [pattern];
  });
  return dirs
    .filter((dir) => existsSync(`${dir}/package.json`))
    .map((dir) => JSON.parse(readFileSync(`${dir}/package.json`, "utf8")).name);
}

function checkIgnoreList() {
  const config = JSON.parse(readFileSync(".changeset/config.json", "utf8"));
  const ignored = new Set(config.ignore ?? []);
  if (ignored.has(PRODUCT)) {
    fail(
      `.changeset/config.json ignores ${PRODUCT}, the one package it versions`,
    );
  }
  const missing = workspacePackages().filter(
    (name) => name !== PRODUCT && !ignored.has(name),
  );
  if (missing.length) {
    fail(
      `.changeset/config.json's ignore list leaves out ${missing.join(", ")}; every workspace package but ${PRODUCT} belongs there`,
    );
  }
}

// the version of the release a pull request brings: it changes VERSION, and
// CHANGELOG.md has that version's section
function releaseBrought(changed) {
  if (!changed.some(({ path }) => path === "VERSION")) return undefined;
  const version = readFileSync("VERSION", "utf8").trim();
  const lines = readFileSync("CHANGELOG.md", "utf8").split("\n");
  const released = lines.some((line) => line.startsWith(`## [${version}] - `));
  return released ? version : undefined;
}

function checkPullRequest(base, author) {
  const changed = changedPaths(base);
  if (!changed.some(({ path }) => path.startsWith("apps/"))) {
    return "changes nothing in apps/, so it needs no changeset";
  }
  const added = changed.filter(
    ({ status, path }) =>
      status === "A" &&
      /^\.changeset\/[^/]+\.md$/.test(path) &&
      path !== ".changeset/README.md",
  );
  if (added.length) {
    return `changes apps/ and adds ${added.map(({ path }) => path).join(", ")}`;
  }
  const release = releaseBrought(changed);
  if (release) {
    return `changes apps/ and brings ${release}, whose entries are in CHANGELOG.md`;
  }
  if (author === DEPENDABOT) {
    return "changes apps/ and is Dependabot's, so it needs no changeset";
  }
  fail(
    "this pull request changes apps/ but adds no changeset; run `pnpm changeset`, or `pnpm changeset --empty` when there is nothing to note",
  );
}

function main() {
  const { base, author } = parseArgs(process.argv.slice(2));
  const problems = [];
  const attempt = (check) => {
    try {
      return check();
    } catch (error) {
      if (!(error instanceof ScriptError)) throw error;
      problems.push(error.message);
    }
  };
  const version = attempt(checkVersions);
  attempt(checkIgnoreList);
  const files = changesetFiles();
  for (const file of files) attempt(() => checkChangeset(file));
  const verdict = attempt(() => checkPullRequest(base, author));
  if (problems.length) {
    for (const problem of problems) {
      console.error(`check_changeset: error: ${problem}`);
    }
    process.exitCode = 1;
    return;
  }
  console.log(`check_changeset: the pull request ${verdict}`);
  console.log(
    `check_changeset: ${files.length} changeset(s) in .changeset/, ${PRODUCT} at ${version}`,
  );
}

try {
  main();
} catch (error) {
  if (!(error instanceof ScriptError)) throw error;
  console.error(`check_changeset: error: ${error.message}`);
  process.exitCode = 1;
}
