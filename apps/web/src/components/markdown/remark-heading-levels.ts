import type { Heading, Nodes, Root } from 'mdast';

function collectHeadings(node: Nodes, headings: Heading[]) {
  if (node.type === 'heading') headings.push(node);
  if ('children' in node) {
    for (const child of node.children) collectHeadings(child, headings);
  }
}

// markdown renders under a section h2 everywhere, and h4 is the smallest
// heading the design system allows: the shallowest heading in the text
// becomes an h3, anything deeper an h4, and the first is always an h3 so
// the outline never skips a level
export function remarkHeadingLevels() {
  return (tree: Root) => {
    const headings: Heading[] = [];
    collectHeadings(tree, headings);
    const shallowest = Math.min(...headings.map((heading) => heading.depth));
    headings.forEach((heading, index) => {
      heading.depth = index === 0 || heading.depth === shallowest ? 3 : 4;
    });
  };
}
