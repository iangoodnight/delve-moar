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
import { useItem } from '@/features/items/api';
import {
  ItemDetailBlock,
  ItemDetailSkeleton,
} from '@/features/items/components';

export default function ItemDetail(): ReactElement {
  const { slug = '' } = useParams<{ slug: string }>();
  const safeSlug = slug;
  // a bare detail URL is the API default edition, not the viewer's preference
  const [searchParams] = useSearchParams();
  const edition = parseEdition(searchParams.get('edition')) ?? DEFAULT_EDITION;

  const {
    data: item,
    error,
    isError,
    isLoading,
  } = useItem({ edition, slug: safeSlug });

  return (
    <Column aria-busy={isLoading} mb="8">
      <Head
        description={
          item?.name
            ? `Details for ${item.name}.`
            : `Detail page for item ${safeSlug}.`
        }
        title={item?.name ?? `Item ${safeSlug}`}
      />
      {isLoading && <ItemDetailSkeleton />}
      {isError && (
        <LoadError
          error={error}
          failed="Could not load item."
          notFound="Item not found."
        />
      )}
      {item && (
        <>
          <ItemDetailBlock
            headerAction={
              <AddToBookControl
                key={item.id}
                contentId={item.id}
                contentType="item"
                memberships={item.bookMemberships}
              />
            }
            item={item}
          />
          <SrdAttribution contentSource={item.contentSource} />
        </>
      )}
      <Box py="4">
        <ContentBackLink
          listHref={withListEdition(paths.items.path, edition)}
          listLabel="Back to Items"
        />
      </Box>
    </Column>
  );
}
