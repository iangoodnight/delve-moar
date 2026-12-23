import type { ReactElement } from 'react';
import { useParams, useSearchParams } from 'react-router-dom';

import { Head } from '@/components/seo/head';
import { SrdAttribution } from '@/components/srd';
import { Box, Column } from '@/components/ui/layout';
import { LoadError } from '@/components/ui/load-error';
import { ContentBackLink } from '@/components/ui/navigation';
import { paths } from '@/config/paths';
import {
  DEFAULT_EDITION,
  parseEdition,
  withListEdition,
} from '@/constants/editions';
import { AddToBookControl } from '@/features/books';
import { useMonster } from '@/features/monsters/api';
import {
  MonsterDetailSkeleton,
  MonsterStatBlock,
} from '@/features/monsters/components';

export default function MonsterDetail(): ReactElement {
  const { slug = '' } = useParams<{ slug: string }>();
  const safeSlug = slug;
  // a bare detail URL is the API default edition, not the viewer's preference
  const [searchParams] = useSearchParams();
  const edition = parseEdition(searchParams.get('edition')) ?? DEFAULT_EDITION;

  const {
    data: monster,
    error,
    isError,
    isLoading,
  } = useMonster({ edition, slug: safeSlug });

  return (
    <Column aria-busy={isLoading} mb="8">
      <Head
        description={
          monster?.name
            ? `Stat block for ${monster.name}.`
            : `Detail page for monster ${safeSlug}.`
        }
        title={monster?.name ?? `Monster ${safeSlug}`}
      />
      {isLoading && <MonsterDetailSkeleton />}
      {isError && (
        <LoadError
          error={error}
          failed="Could not load monster."
          notFound="Monster not found."
        />
      )}
      {monster && (
        <>
          <MonsterStatBlock
            headerAction={
              <AddToBookControl
                key={monster.id}
                contentId={monster.id}
                contentType="monster"
                memberships={monster.bookMemberships}
              />
            }
            monster={monster}
          />
          <SrdAttribution contentSource={monster.contentSource} />
        </>
      )}
      <Box py="4">
        <ContentBackLink
          listHref={withListEdition(paths.monsters.path, edition)}
          listLabel="Back to Monsters"
        />
      </Box>
    </Column>
  );
}
