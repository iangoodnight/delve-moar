import type { Heading, Parent, Root } from 'mdast';

// markdown renders under a section h2 everywhere, and h4 is the smallest
// heading the design system allows: the shallowest heading in the text
// becomes an h3, anything deeper an h4, and the first is always an h3 so
// the outline never skips a level
const TOP_DEPTH = 3;
const SMALLEST_DEPTH = 4;

export function remarkHeadingLevels(): (tree: Root) => void {
  return setHeadingLevels;
}

// the headings under a node, in the order they appear
function headingsIn(parent: Parent): Heading[] {
  return parent.children.flatMap((child) => {
    const nested = 'children' in child ? headingsIn(child) : [];
    return child.type === 'heading' ? [child, ...nested] : nested;
  });
}

function setHeadingLevels(tree: Root) {
  const headings = headingsIn(tree);
  const shallowest = Math.min(...headings.map((heading) => heading.depth));
  for (const [index, heading] of headings.entries()) {
    heading.depth =
      index === 0 || heading.depth === shallowest ? TOP_DEPTH : SMALLEST_DEPTH;
  }
}
