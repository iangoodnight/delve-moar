import type { ReactElement } from 'react';
import type { Components } from 'react-markdown';
import ReactMarkdown from 'react-markdown';

import { Table } from '@/components/ui/table';
import {
  Blockquote,
  Code,
  Em,
  H3,
  H4,
  Link,
  Paragraph,
  Strong,
} from '@/components/ui/typography';
import { classNames } from '@/utils/style/class-names';

import styles from './markdown.module.css';
import { remarkGfmTable } from './remark-gfm-table';
import { remarkHeadingLevels } from './remark-heading-levels';

const ALLOWED_ELEMENTS = [
  'a',
  'blockquote',
  'br',
  'code',
  'em',
  'h3',
  'h4',
  'li',
  'ol',
  'p',
  'strong',
  'table',
  'tbody',
  'td',
  'th',
  'thead',
  'tr',
  'ul',
];

const REMARK_PLUGINS = [remarkGfmTable, remarkHeadingLevels];

const COMPONENTS: Components = {
  a: ({ children, href }) => (
    <Link href={href} rel="noopener noreferrer" target="_blank">
      {children}
    </Link>
  ),
  blockquote: ({ children }) => <Blockquote>{children}</Blockquote>,
  code: ({ children }) => <Code>{children}</Code>,
  em: ({ children }) => <Em>{children}</Em>,
  h3: ({ children }) => <H3>{children}</H3>,
  h4: ({ children }) => <H4>{children}</H4>,
  p: ({ children }) => <Paragraph>{children}</Paragraph>,
  strong: ({ children }) => <Strong>{children}</Strong>,
  table: ({ children }) => (
    <Table.Root className={styles['table']} size="1" variant="surface">
      {children}
    </Table.Root>
  ),
  tbody: ({ children }) => <Table.Body>{children}</Table.Body>,
  // style only ever carries the column's text-align
  td: ({ children, style }) => (
    <Table.Cell style={style}>{children}</Table.Cell>
  ),
  th: ({ children, style }) => (
    <Table.ColumnHeaderCell style={style}>{children}</Table.ColumnHeaderCell>
  ),
  thead: ({ children }) => <Table.Header>{children}</Table.Header>,
  tr: ({ children }) => <Table.Row>{children}</Table.Row>,
};

export interface MarkdownProps {
  readonly children: string;
  readonly className?: string;
}

export function Markdown({
  children,
  className,
}: Readonly<MarkdownProps>): ReactElement {
  return (
    <div className={classNames(styles['markdown'], className)}>
      <ReactMarkdown
        allowedElements={ALLOWED_ELEMENTS}
        components={COMPONENTS}
        remarkPlugins={REMARK_PLUGINS}
        unwrapDisallowed
      >
        {children}
      </ReactMarkdown>
    </div>
  );
}
