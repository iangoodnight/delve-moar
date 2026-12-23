import type { HttpHandler } from 'msw';
import { http, HttpResponse } from 'msw';

import type {
  CampaignBook,
  CampaignInvite,
  CampaignMember,
  MyCampaignInvite,
} from '@/features/campaigns/api';
import { demoPage } from '@/testing/fixtures/page';

import { apiUrl } from './api';

// a campaign's shared books: one page holding these books
export function campaignBooks(books: readonly CampaignBook[]): HttpHandler {
  return http.get(apiUrl('/v1/campaigns/:campaignId/books'), () =>
    HttpResponse.json(demoPage(books)),
  );
}

// the invites a campaign's DM is still waiting on
export function campaignInvites(
  invites: readonly CampaignInvite[],
): HttpHandler {
  return http.get(apiUrl('/v1/campaigns/:campaignId/invites'), () =>
    HttpResponse.json([...invites]),
  );
}

export function campaignMembers(
  members: readonly CampaignMember[],
): HttpHandler {
  return http.get(apiUrl('/v1/campaigns/:campaignId/members'), () =>
    HttpResponse.json([...members]),
  );
}

// the invites waiting on the signed-in reader
export function myInvites(invites: readonly MyCampaignInvite[]): HttpHandler {
  return http.get(apiUrl('/v1/campaign-invites'), () =>
    HttpResponse.json([...invites]),
  );
}
