// What a changeset may hold (ADR 0022), shared by release_version.mjs, which
// writes the changelog from the changesets, and check_changeset.mjs, which
// checks them on every pull request, so both read a changeset the same way.

export const PRODUCT = "delvemoar";

export const SECTIONS = [
  "Added",
  "Changed",
  "Deprecated",
  "Removed",
  "Fixed",
  "Security",
];

export class ScriptError extends Error {}

export function fail(message) {
  throw new ScriptError(message);
}

// a changeset's body is `### Heading` blocks of `- ` entries; returns the
// entries as { section, text }, each text with its own line breaks
export function parseEntries(body, where) {
  const found = [];
  let section = null;
  let item = null;
  let afterBlank = false;
  const flush = () => {
    if (item) found.push({ section, text: item.join("\n").trimEnd() });
    item = null;
  };
  for (const line of body.split("\n")) {
    if (line.startsWith("#")) {
      flush();
      section = /^### (.+?)\s*$/.exec(line)?.[1];
      if (!SECTIONS.includes(section)) {
        const headings = SECTIONS.map((s) => `### ${s}`).join(", ");
        fail(`${where}: "${line}" is not one of ${headings}`);
      }
    } else if (line.startsWith("- ")) {
      if (!section) fail(`${where}: an entry comes before any heading`);
      flush();
      item = [line];
    } else if (!line.trim()) {
      item?.push(line);
    } else if (item && (line.startsWith(" ") || !afterBlank)) {
      // indented, or a lazy continuation of the entry's last line
      item.push(line);
    } else {
      fail(
        `${where}: text outside an entry (entries are "- " items under a heading): ${line.trim()}`,
      );
    }
    afterBlank = !line.trim();
  }
  flush();
  return found;
}
