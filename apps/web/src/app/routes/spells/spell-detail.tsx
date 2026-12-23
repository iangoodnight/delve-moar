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
import { useSpell } from '@/features/spells/api';
import {
  SpellDetailBlock,
  SpellDetailSkeleton,
} from '@/features/spells/components';

export default function SpellDetail(): ReactElement {
  const { slug = '' } = useParams<{ slug: string }>();
  const safeSlug = slug;
  // a bare detail URL is the API default edition, not the viewer's preference
  const [searchParams] = useSearchParams();
  const edition = parseEdition(searchParams.get('edition')) ?? DEFAULT_EDITION;

  const {
    data: spell,
    error,
    isError,
    isLoading,
  } = useSpell({ edition, slug: safeSlug });

  return (
    <Column aria-busy={isLoading} mb="8">
      <Head
        description={
          spell?.name
            ? `Details for ${spell.name}.`
            : `Detail page for spell ${safeSlug}.`
        }
        title={spell?.name ?? `Spell ${safeSlug}`}
      />
      {isLoading && <SpellDetailSkeleton />}
      {isError && (
        <LoadError
          error={error}
          failed="Could not load spell."
          notFound="Spell not found."
        />
      )}
      {spell && (
        <>
          <SpellDetailBlock
            headerAction={
              <AddToBookControl
                key={spell.id}
                contentId={spell.id}
                contentType="spell"
                memberships={spell.bookMemberships}
              />
            }
            spell={spell}
          />
          <SrdAttribution contentSource={spell.contentSource} />
        </>
      )}
      <Box py="4">
        <ContentBackLink
          listHref={withListEdition(paths.spells.path, edition)}
          listLabel="Back to Spells"
        />
      </Box>
    </Column>
  );
}
