import type { Heading, Nodes, Root } from 'mdast';

// markdown renders under a section h2 everywhere, and h4 is the smallest
// heading the design system allows: the shallowest heading in the text
// becomes an h3, anything deeper an h4, and the first is always an h3 so
// the outline never skips a level
const TOP_DEPTH = 3;
const SMALLEST_DEPTH = 4;

export function remarkHeadingLevels() {
  return setHeadingLevels;
}

function collectHeadings(node: Nodes, headings: Heading[]) {
  if (node.type === 'heading') headings.push(node);
  if ('children' in node) {
    for (const child of node.children) collectHeadings(child, headings);
  }
}

function setHeadingLevels(tree: Root) {
  const headings: Heading[] = [];
  collectHeadings(tree, headings);
  const shallowest = Math.min(...headings.map((heading) => heading.depth));
  for (const [index, heading] of headings.entries()) {
    heading.depth =
      index === 0 || heading.depth === shallowest ? TOP_DEPTH : SMALLEST_DEPTH;
  }
}
