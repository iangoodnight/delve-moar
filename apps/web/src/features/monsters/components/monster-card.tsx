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
import type { MonsterSummary } from '@/features/monsters/api';
import { prefetchMonster } from '@/features/monsters/api';

import styles from './monster-card.module.css';

interface MonsterCardProps {
  readonly monster: MonsterSummary;
}

export function MonsterCard({
  monster,
}: Readonly<MonsterCardProps>): ReactElement {
  const queryClient = useQueryClient();
  const edition = monster.edition ?? DEFAULT_EDITION;
  const hover = useHoverPrefetch(() => {
    prefetchMonster(queryClient, monster.slug, edition);
  });

  return (
    <Card asChild>
      <ReactRouterLink
        className={styles['monster-card']}
        data-monster={monster.slug}
        to={withDetailEdition(
          paths.monsterDetail.getHref(monster.slug),
          monster.edition,
        )}
        {...hover}
      >
        <Row gap="3" justify="between">
          <Column gap="1">
            <Text size="4" weight="bold">
              {monster.name}
            </Text>
            <Text size="2">{monster.monsterType ?? 'Unknown'}</Text>
          </Column>
          <Column align="end" gap="1">
            <Text color="gray" size="2">
              CR {monster.challengeRating}
            </Text>
            <EditionBadge edition={monster.edition} />
          </Column>
        </Row>
      </ReactRouterLink>
    </Card>
  );
}
