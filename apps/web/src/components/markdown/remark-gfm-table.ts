// remark-parse's types add the micromark and mdast extension lists to
// unified's Data, which the plugin below fills in
/// <reference types="remark-parse" />

import { gfmTableFromMarkdown } from 'mdast-util-gfm-table';
import { gfmTable } from 'micromark-extension-gfm-table';
import type { Processor } from 'unified';

// remark-gfm with only its table syntax: strikethrough, autolinks,
// footnotes and task lists stay plain text
export function remarkGfmTable(this: Processor): void {
  const data = this.data();
  (data.micromarkExtensions ??= []).push(gfmTable());
  (data.fromMarkdownExtensions ??= []).push(gfmTableFromMarkdown());
}
