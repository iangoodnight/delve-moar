const TABLE_ROW = /^\s*\|/u;

// srd descriptions keep each table row as its own block, and a table only
// parses when its rows sit on adjacent lines
export function joinMarkdownBlocks(blocks: readonly string[]): string {
  return blocks
    .map((block, index) => {
      const previous = blocks[index - 1];
      if (previous === undefined) return block;
      const doesRowFollowRow =
        TABLE_ROW.test(previous) && TABLE_ROW.test(block);
      return (doesRowFollowRow ? '\n' : '\n\n') + block;
    })
    .join('');
}
