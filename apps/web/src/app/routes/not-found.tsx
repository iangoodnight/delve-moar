import type { ReactElement } from 'react';

import { Container } from '@/components/ui/layout';
import { H1, Paragraph } from '@/components/ui/typography';

export default function NotFound(): ReactElement {
  return (
    <Container>
      <H1>Not Found</H1>
      <Paragraph>404 Not Found</Paragraph>
    </Container>
  );
}
