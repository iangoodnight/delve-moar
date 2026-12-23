import type { components } from '@delvemoar/api-types';
import type { ReactElement, ReactNode } from 'react';

import { EditionBadge } from '@/components/srd';
import { Column, Flex, Grid, Row, Section } from '@/components/ui/layout';
import { H1, Strong, Text } from '@/components/ui/typography';
import type { Monster } from '@/features/monsters/api';

import { AbilityScores } from './ability-scores';
import { ActionsBlock } from './actions-block';
import { formatArmorClass, formatSpeed } from './format';
import styles from './monster-stat-block.module.css';
import { TraitsBlock } from './traits-block';

interface ContentBlockProps {
  readonly content: SrdMonsterContent;
}

interface IdentityBlockProps {
  readonly headerAction?: ReactNode;
  readonly monster: Monster;
}

interface MonsterStatBlockProps {
  readonly headerAction?: ReactNode;
  readonly monster: Monster;
}

type SrdMonsterContent = components['schemas']['SrdMonsterContent'];

export function MonsterStatBlock({
  headerAction,
  monster,
}: Readonly<MonsterStatBlockProps>): ReactElement {
  const { content } = monster;
  return (
    <Column>
      <IdentityBlock headerAction={headerAction} monster={monster} />
      <Section size="1">
        <Column gap="4">
          <CombatBlock content={content} />
          <AbilityScores content={content} />
          <TraitsBlock monster={monster} />
        </Column>
      </Section>
      <ActionsBlock
        entries={content.specialAbilities}
        title="Special Abilities"
      />
      {content.legendaryActions && (
        <ActionsBlock
          entries={content.legendaryActions}
          title="Legendary Actions"
        />
      )}
      <ActionsBlock entries={content.actions} title="Actions" />
      {content.bonusActions && (
        <ActionsBlock entries={content.bonusActions} title="Bonus Actions" />
      )}
      {content.reactions && (
        <ActionsBlock entries={content.reactions} title="Reactions" />
      )}
    </Column>
  );
}

function CombatBlock({ content }: Readonly<ContentBlockProps>) {
  return (
    <figure className={styles['combat-block']}>
      <figcaption>Combat</figcaption>
      <Grid columns={{ initial: '1', md: '3' }} gap="3">
        <CombatStat label="Speed" value={formatSpeed(content.speed)} />
        <CombatStat
          label="Armor Class"
          value={formatArmorClass(content.armorClass)}
        />
        <CombatStat
          label="Hit Points"
          value={`${String(content.hitPoints)} (${content.hitDice})`}
        />
      </Grid>
    </figure>
  );
}

function CombatStat({
  label,
  value,
}: {
  readonly label: string;
  readonly value: string;
}) {
  return (
    <Row gap="2">
      <Text as="div" ml="4" size="3">
        <Strong>{label}:</Strong>
      </Text>
      <Text as="div">{value}</Text>
    </Row>
  );
}

function IdentityBlock({
  headerAction,
  monster,
}: Readonly<IdentityBlockProps>) {
  const { content } = monster;
  return (
    <Row
      align="start"
      className={styles['identity']}
      gapX="4"
      gapY="2"
      justify="between"
      mb="2"
      wrap="wrap"
    >
      <Column>
        <H1>{content.name}</H1>
        <Row align="center" gap="2">
          <Text as="p" color="gray" size="2">
            {content.size} {content.type}, {content.alignment}
          </Text>
          <EditionBadge edition={monster.edition} />
        </Row>
      </Column>
      {headerAction && (
        <Flex align="center" className="h1-line-min">
          {headerAction}
        </Flex>
      )}
    </Row>
  );
}
