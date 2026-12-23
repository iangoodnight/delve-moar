import { useMediaQuery } from '@goodnight-dev/react-hooks';
import type { ReactElement } from 'react';

import { BrandMark } from '@/components/brand';
import { Row } from '@/components/ui/layout';
import { MD } from '@/constants/breakpoints';

import { NavProgress } from './nav-progress';
import { SiteNavigation } from './site-navigation';

const MD_AND_UP = `(min-width: ${String(MD)}px)`;

export function SiteHeader(): ReactElement {
  // undefined (not read yet) counts as narrow
  const shouldBrandMarkShrink = useMediaQuery(MD_AND_UP) !== true;

  return (
    <>
      <NavProgress />
      <Row
        align="end"
        asChild
        justify="between"
        px={{ initial: '1', sm: '2', lg: '6', xl: '9' }}
        py={{ initial: '2', sm: '2', lg: '4' }}
      >
        <header>
          <BrandMark asLink={true} short={shouldBrandMarkShrink} />
          <SiteNavigation />
        </header>
      </Row>
    </>
  );
}
