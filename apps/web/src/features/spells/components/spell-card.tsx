import { useHoverPrefetch } from '@goodnight-dev/react-hooks';
import { useQueryClient } from '@tanstack/react-query';
import type { ReactElement } from 'react';
import { Link as ReactRouterLink } from 'react-router-dom';

import { EditionBadge } from '@/components/srd';
import { Card } from '@/components/ui/card';
import { Column, Row } from '@/components/ui/layout';
import { Text } from '@/components/ui/typography';
import { paths } from '@/config/paths';
import { DEFAULT_EDITION, withDetailEdition } from '@/constants/editions';
import type { SpellSummary } from '@/features/spells/api';
import { prefetchSpell } from '@/features/spells/api';

import styles from './spell-card.module.css';

interface SpellCardProps {
  readonly spell: SpellSummary;
}

export function SpellCard({ spell }: Readonly<SpellCardProps>): ReactElement {
  const queryClient = useQueryClient();
  const edition = spell.edition ?? DEFAULT_EDITION;
  const hover = useHoverPrefetch(() => {
    prefetchSpell(queryClient, spell.slug, edition);
  });

  return (
    <Card asChild>
      <ReactRouterLink
        className={styles['spell-card']}
        data-spell={spell.slug}
        to={withDetailEdition(
          paths.spellDetail.getHref(spell.slug),
          spell.edition,
        )}
        {...hover}
      >
        <Row gap="3" justify="between">
          <Column gap="1">
            <Text size="4" weight="bold">
              {spell.name}
            </Text>
            <Text size="2">{spell.school ?? 'Unknown'}</Text>
          </Column>
          <Column align="end" gap="1">
            <Text color="gray" size="2">
              {spell.level}
            </Text>
            <EditionBadge edition={spell.edition} />
          </Column>
        </Row>
      </ReactRouterLink>
    </Card>
  );
}
