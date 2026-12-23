import type { components } from '@delvemoar/api-types';
import { isKeyOf } from '@goodnight-dev/predicate';
import type { QueryClient, UseMutationResult } from '@tanstack/react-query';
import { useMutation, useQueryClient } from '@tanstack/react-query';

import { ApiError, requestWithEtag } from '@/lib/api-client';

import type { Campaign, CampaignVersion } from './get-campaign';
import { getCampaignQueryOptions } from './get-campaign';
import { CAMPAIGNS_QUERY_KEY } from './get-campaigns';

export type CampaignUpdate = components['schemas']['CampaignUpdate'];

// the API takes PATCH bodies as JSON Merge Patch; plain JSON is deprecated
const MERGE_PATCH = 'application/merge-patch+json';
const PRECONDITION_FAILED = 412;

interface PatchOptions {
  readonly data: CampaignUpdate;
  // undefined sends the write unconditionally
  readonly etag: string | undefined;
}

interface UpdateCampaignArgs {
  // the version the edit started from; its etag rides along as If-Match
  readonly base: CampaignVersion;
  readonly campaignId: string;
  // only the fields the user changed: a merge patch leaves the rest alone
  readonly data: CampaignUpdate;
}

// someone changed a field this edit writes since the edit started; latest is
// what the server has now, for the form to explain and build on
export class CampaignEditConflictError extends ApiError {
  readonly latest: CampaignVersion;

  constructor(cause: Readonly<ApiError>, latest: CampaignVersion) {
    super(cause);
    this.name = 'CampaignEditConflictError';
    this.latest = latest;
  }
}

export function useUpdateCampaign(): UseMutationResult<
  CampaignVersion,
  Error,
  UpdateCampaignArgs
> {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (args: UpdateCampaignArgs) =>
      await updateCampaign(queryClient, args),
    onSuccess: (version) => {
      // the PATCH answers with the new representation and its ETag
      queryClient.setQueryData(
        getCampaignQueryOptions(version.body.id).queryKey,
        version,
      );
      queryClient.invalidateQueries({
        queryKey: [...CAMPAIGNS_QUERY_KEY, 'list'],
      });
    },
  });
}

// a merge patch writes only the fields it carries, so only those can clash;
// the rest (another field, the counts) can move without touching the edit
function areWrittenFieldsUnchanged(
  data: CampaignUpdate,
  base: Campaign,
  latest: Campaign,
): boolean {
  return Object.keys(data).every(
    (field) => isKeyOf(field, data) && base[field] === latest[field],
  );
}

function isPreconditionFailed(error: unknown): error is ApiError {
  return error instanceof ApiError && error.status === PRECONDITION_FAILED;
}

async function patchCampaign(
  campaignId: string,
  { data, etag }: PatchOptions,
): Promise<CampaignVersion> {
  return await requestWithEtag<Campaign>({
    data,
    headers: {
      'Content-Type': MERGE_PATCH,
      ...(etag !== undefined && { 'If-Match': etag }),
    },
    method: 'patch',
    url: `/v1/campaigns/${campaignId}`,
  });
}

async function updateCampaign(
  queryClient: QueryClient,
  { base, campaignId, data }: UpdateCampaignArgs,
): Promise<CampaignVersion> {
  try {
    return await patchCampaign(campaignId, { data, etag: base.etag });
  } catch (error) {
    if (!isPreconditionFailed(error)) {
      throw error;
    }
    // the etag hashes the whole detail, counts included, so a 412 can mean
    // something this edit doesn't write moved. reload, and retry once when
    // the fields it writes still match where it started.
    const latest = await queryClient.query({
      ...getCampaignQueryOptions(campaignId),
      staleTime: 0,
    });
    if (!areWrittenFieldsUnchanged(data, base.body, latest.body)) {
      throw new CampaignEditConflictError(error, latest);
    }
    try {
      return await patchCampaign(campaignId, { data, etag: latest.etag });
    } catch (retryError) {
      throw isPreconditionFailed(retryError)
        ? new CampaignEditConflictError(retryError, latest)
        : retryError;
    }
  }
}
