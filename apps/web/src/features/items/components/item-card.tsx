import { useHoverPrefetch } from '@goodnight-dev/react-hooks';
import { useQueryClient } from '@tanstack/react-query';
import type { ReactElement } from 'react';
import { Link as ReactRouterLink } from 'react-router-dom';

import { EditionBadge } from '@/components/srd';
import { Badge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import { Column, Row } from '@/components/ui/layout';
import { Text } from '@/components/ui/typography';
import { paths } from '@/config/paths';
import { DEFAULT_EDITION, withDetailEdition } from '@/constants/editions';
import { getItemCategoryLabel } from '@/constants/item-categories';
import { getRarityOption } from '@/constants/item-rarities';
import type { ItemSummary } from '@/features/items/api';
import { prefetchItem } from '@/features/items/api';

import styles from './item-card.module.css';

interface ItemCardProps {
  readonly item: ItemSummary;
}

export function ItemCard({ item }: Readonly<ItemCardProps>): ReactElement {
  const rarity = getRarityOption(item.rarity);
  const queryClient = useQueryClient();
  const edition = item.edition ?? DEFAULT_EDITION;
  const hover = useHoverPrefetch(() => {
    prefetchItem(queryClient, item.slug, edition);
  });

  return (
    <Card asChild>
      <ReactRouterLink
        className={styles['item-card']}
        data-item={item.slug}
        to={withDetailEdition(
          paths.itemDetail.getHref(item.slug),
          item.edition,
        )}
        {...hover}
      >
        <Row align="start" gap="3" justify="between">
          <Column gap="1">
            <Text size="4" weight="bold">
              {item.name}
            </Text>
            <Text color="gray" size="2">
              {getItemCategoryLabel(item.itemCategory)}
            </Text>
          </Column>
          <Column align="end" gap="1">
            {rarity && (
              <Badge color={rarity.badgeColor} variant="soft">
                {rarity.label}
              </Badge>
            )}
            <EditionBadge edition={item.edition} />
          </Column>
        </Row>
      </ReactRouterLink>
    </Card>
  );
}
