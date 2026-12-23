import type { components } from '@delvemoar/api-types';
import type { ReactElement, ReactNode } from 'react';

import { joinMarkdownBlocks, Markdown } from '@/components/markdown';
import { EditionBadge } from '@/components/srd';
import { Badge } from '@/components/ui/badge';
import { Box, Column, Flex, Grid, Row, Section } from '@/components/ui/layout';
import { H1, H2, Paragraph, Strong, Text } from '@/components/ui/typography';
import { getItemCategoryLabel } from '@/constants/item-categories';
import { getRarityOption } from '@/constants/item-rarities';
import type { Item } from '@/features/items/api';

import styles from './item-detail-block.module.css';

interface ItemDetailBlockProps {
  readonly headerAction?: ReactNode;
  readonly item: Item;
}

interface ItemStatProps {
  readonly label: string;
  readonly value: string;
}

type SrdItemContent = components['schemas']['SrdItemContent'];

export function ItemDetailBlock({
  headerAction,
  item,
}: Readonly<ItemDetailBlockProps>): ReactElement {
  const { content } = item;
  const rarity = getRarityOption(item.rarity);
  const stats = buildStats(content);

  return (
    <Column>
      <Row align="start" gapX="4" gapY="2" justify="between" mb="2" wrap="wrap">
        <Column>
          <H1>{item.name}</H1>
          <Row align="center" gap="2">
            <Paragraph className="text-oblique" color="gray" m="0" size="2">
              {getItemCategoryLabel(item.itemCategory)}
            </Paragraph>
            {rarity && (
              <Badge color={rarity.badgeColor} variant="soft">
                {rarity.label}
              </Badge>
            )}
            <EditionBadge edition={item.edition} />
          </Row>
        </Column>
        {headerAction && (
          <Flex align="center" className="h1-line-min">
            {headerAction}
          </Flex>
        )}
      </Row>

      {stats.length > 0 && (
        <Section size="1">
          <figure className={styles['properties-block']}>
            <figcaption>Properties</figcaption>
            <Grid columns={{ initial: '1', md: '3' }} gap="3">
              {stats.map((stat) => (
                <ItemStat
                  key={stat.label}
                  label={stat.label}
                  value={stat.value}
                />
              ))}
            </Grid>
          </figure>
        </Section>
      )}

      {content.desc && content.desc.length > 0 && (
        <Section size="1">
          <Column gap="2">
            <H2>Description</H2>
            <Box className="text-constraint" ml={{ initial: '0', sm: '4' }}>
              <Markdown>{joinMarkdownBlocks(content.desc)}</Markdown>
            </Box>
          </Column>
        </Section>
      )}
    </Column>
  );
}

function buildArmorStats(content: SrdItemContent): readonly ItemStatProps[] {
  const stats: ItemStatProps[] = [];
  if (content.armorCategory) {
    stats.push({ label: 'Armor Type', value: content.armorCategory });
  }
  if (content.armorClass) {
    stats.push({
      label: 'Armor Class',
      value: formatArmorClass(content.armorClass),
    });
  }
  if (
    content.strMinimum !== undefined &&
    content.strMinimum !== null &&
    content.strMinimum > 0
  ) {
    stats.push({
      label: 'Strength Required',
      value: `Str ${String(content.strMinimum)}`,
    });
  }
  if (content.stealthDisadvantage) {
    stats.push({ label: 'Stealth', value: 'Disadvantage' });
  }
  return stats;
}

function buildStats(content: SrdItemContent): readonly ItemStatProps[] {
  const stats: ItemStatProps[] = [];
  if (content.cost) {
    stats.push({ label: 'Cost', value: formatCost(content.cost) });
  }
  if (content.weight !== undefined && content.weight !== null) {
    stats.push({ label: 'Weight', value: formatWeight(content.weight) });
  }
  stats.push(...buildWeaponStats(content), ...buildArmorStats(content));
  if (content.requiresAttunement) {
    stats.push({ label: 'Attunement', value: content.requiresAttunement });
  }
  return stats;
}

function buildWeaponStats(content: SrdItemContent): readonly ItemStatProps[] {
  const stats: ItemStatProps[] = [];
  if (content.weaponCategory) {
    stats.push({
      label: 'Weapon Type',
      value: content.weaponRange
        ? `${content.weaponCategory} (${content.weaponRange})`
        : content.weaponCategory,
    });
  }
  if (content.damage) {
    stats.push({ label: 'Damage', value: formatDamage(content.damage) });
  }
  if (content.twoHandedDamage) {
    stats.push({
      label: 'Two-Handed Damage',
      value: formatDamage(content.twoHandedDamage),
    });
  }
  if (content.range) {
    stats.push({ label: 'Range', value: formatRange(content.range) });
  }
  if (content.properties && content.properties.length > 0) {
    stats.push({
      label: 'Properties',
      value: content.properties.map((p) => p.name).join(', '),
    });
  }
  if (content.mastery) {
    stats.push({ label: 'Mastery', value: content.mastery.name });
  }
  return stats;
}

function formatArmorClass(
  ac: NonNullable<SrdItemContent['armorClass']>,
): string {
  if (ac.dexBonus && ac.maxBonus !== null && ac.maxBonus !== undefined) {
    return `${String(ac.base)} + Dex (max ${String(ac.maxBonus)})`;
  }
  if (ac.dexBonus) {
    return `${String(ac.base)} + Dex`;
  }
  return String(ac.base);
}

function formatCost(cost: NonNullable<SrdItemContent['cost']>): string {
  return `${String(cost.quantity)} ${cost.unit}`;
}

function formatDamage(damage: NonNullable<SrdItemContent['damage']>): string {
  const dice = damage.damageBonus
    ? `${damage.damageDice} + ${String(damage.damageBonus)}`
    : damage.damageDice;
  return `${dice} ${damage.damageType.name.toLowerCase()}`;
}

function formatRange(range: NonNullable<SrdItemContent['range']>): string {
  return range.long === null || range.long === undefined
    ? `${String(range.normal)} ft.`
    : `${String(range.normal)}/${String(range.long)} ft.`;
}

function formatWeight(weight: number): string {
  return `${String(weight)} lb.`;
}

function ItemStat({ label, value }: Readonly<ItemStatProps>) {
  return (
    <Row gap="2">
      <Text as="div" ml="4" size="3">
        <Strong>{label}:</Strong>
      </Text>
      <Text as="div">{value}</Text>
    </Row>
  );
}
