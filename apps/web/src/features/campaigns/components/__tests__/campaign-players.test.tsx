import { HttpStatus } from '@goodnight-dev/http';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import MockAdapter from 'axios-mock-adapter';
import { afterEach, describe, expect, it } from 'vitest';
import { axe } from 'vitest-axe';

import { apiClient } from '@/lib/api-client';
import { renderRouted } from '@/testing/render-routed';

import {
  CAMPAIGN_ID,
  CAMPAIGN_INVITES,
  errorBody,
  MEMBERS,
  QUILL_INVITE,
} from '../../__tests__/campaign-fixtures';
import type { CampaignInvite } from '../../api/get-campaign-invites';
import type { CampaignMember } from '../../api/get-campaign-members';
import { CampaignPlayers } from '../campaign-players';

const MEMBERS_URL = `/v1/campaigns/${CAMPAIGN_ID}/members`;
const INVITES_URL = `/v1/campaigns/${CAMPAIGN_ID}/invites`;
const FIELD = 'Invite a player by username';
const HELP_TEXT = 'Ask your player for the username they sign in with.';

const mock = new MockAdapter(apiClient);

function renderPlayers({ canManage = false } = {}) {
  return renderRouted(
    <CampaignPlayers campaignId={CAMPAIGN_ID} canManage={canManage} />,
  );
}

// the campaign's invites as the server holds them: revoking one takes it out.
// each response is a copy, as over the wire, and can take `delay` ms to land
function serveInvites(invites: CampaignInvite[], delay = 0): CampaignInvite[] {
  mock.onGet(INVITES_URL).reply(
    async () =>
      await new Promise((resolve) => {
        setTimeout(() => {
          resolve([HttpStatus.OK, [...invites]]);
        }, delay);
      }),
  );
  mock.onDelete(/\/v1\/campaign-invites\/.+/u).reply(({ url }) => {
    const index = invites.findIndex(({ id }) => url?.endsWith(id) === true);
    if (index !== -1) {
      invites.splice(index, 1);
    }
    return [HttpStatus.NO_CONTENT];
  });
  return invites;
}

// the campaign's players as the server holds them: removing one takes them
// out. each response is a copy, as over the wire
function serveMembers(members: CampaignMember[]) {
  mock.onGet(MEMBERS_URL).reply(() => [HttpStatus.OK, [...members]]);
  mock.onDelete(new RegExp(`${MEMBERS_URL}/.+`, 'u')).reply(({ url }) => {
    const index = members.findIndex(
      ({ user }) => url?.endsWith(`/${user.username}`) === true,
    );
    if (index !== -1) {
      members.splice(index, 1);
    }
    return [HttpStatus.NO_CONTENT];
  });
}

afterEach(() => {
  mock.reset();
});

describe('CampaignPlayers', () => {
  it('lists each player with the day they joined', async () => {
    mock.onGet(MEMBERS_URL).reply(HttpStatus.OK, MEMBERS);
    renderPlayers();

    const section = await screen.findByRole('region', { name: 'Players' });
    const rows = await within(section).findAllByRole('listitem');
    expect(rows).toHaveLength(MEMBERS.length);
    expect(rows[0]).toHaveTextContent(/^sable\s*Joined .*2026$/u);
    expect(rows[1]).toHaveTextContent(/^theo\s*Joined .*2026$/u);
  });

  it('says so when no one has joined yet', async () => {
    mock.onGet(MEMBERS_URL).reply(HttpStatus.OK, []);
    renderPlayers();

    await expect(
      screen.findByText('No players have joined yet.'),
    ).resolves.toBeInTheDocument();
    expect(screen.queryByRole('list')).not.toBeInTheDocument();
  });

  it('shows an error state when the request fails', async () => {
    mock
      .onGet(MEMBERS_URL)
      .reply(
        HttpStatus.INTERNAL_SERVER_ERROR,
        errorBody(HttpStatus.INTERNAL_SERVER_ERROR, 'INTERNAL'),
      );
    renderPlayers();

    await expect(
      screen.findByText(/could not load this campaign's players/iu),
    ).resolves.toBeInTheDocument();
  });

  it('gives players no invite or remove controls, and no invite list', async () => {
    mock.onGet(MEMBERS_URL).reply(HttpStatus.OK, MEMBERS);
    renderPlayers();

    await screen.findByText('sable');
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: /remove/iu }),
    ).not.toBeInTheDocument();
    expect(mock.history.get.map(({ url }) => url)).not.toContain(INVITES_URL);
  });

  it('gives the DM an invite field and the pending invites', async () => {
    mock.onGet(MEMBERS_URL).reply(HttpStatus.OK, MEMBERS);
    mock.onGet(INVITES_URL).reply(HttpStatus.OK, CAMPAIGN_INVITES);
    renderPlayers({ canManage: true });

    await expect(
      screen.findByLabelText('Invite a player by username'),
    ).resolves.toBeInTheDocument();
    await expect(
      screen.findByRole('list', { name: 'Invited' }),
    ).resolves.toBeInTheDocument();
  });

  it('lets the DM remove a player once they confirm', async () => {
    const user = userEvent.setup();
    mock
      .onGet(MEMBERS_URL)
      .replyOnce(HttpStatus.OK, MEMBERS)
      .onGet(MEMBERS_URL)
      .reply(HttpStatus.OK, MEMBERS.slice(1));
    mock.onGet(INVITES_URL).reply(HttpStatus.OK, []);
    mock.onDelete(`${MEMBERS_URL}/sable`).reply(HttpStatus.NO_CONTENT);
    renderPlayers({ canManage: true });

    await user.click(
      await screen.findByRole('button', { name: 'Remove sable' }),
    );
    await expect(screen.findByRole('alertdialog')).resolves.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Remove player' }));

    await expect(
      screen.findByText('Removed sable from the campaign.'),
    ).resolves.toBeInTheDocument();
    expect(mock.history.delete).toHaveLength(1);
    const section = screen.getByRole('region', { name: 'Players' });
    await waitFor(() => {
      expect(within(section).getAllByRole('listitem')).toHaveLength(1);
    });
  });

  it("clears the invite field's refusal once that invite is revoked", async () => {
    const user = userEvent.setup();
    mock.onGet(MEMBERS_URL).reply(HttpStatus.OK, MEMBERS);
    serveInvites([...CAMPAIGN_INVITES]);
    mock
      .onPost(INVITES_URL)
      .reply(
        HttpStatus.CONFLICT,
        errorBody(HttpStatus.CONFLICT, 'ALREADY_INVITED'),
      );
    renderPlayers({ canManage: true });

    await user.type(await screen.findByLabelText(FIELD), 'quill');
    await user.click(screen.getByRole('button', { name: 'Invite' }));
    await expect(
      screen.findByText('quill already has an invite waiting.'),
    ).resolves.toBeInTheDocument();
    await user.click(
      screen.getByRole('button', { name: "Revoke quill's invite" }),
    );
    await user.click(
      await screen.findByRole('button', { name: 'Revoke invite' }),
    );

    await waitFor(() => {
      expect(
        screen.queryByText('quill already has an invite waiting.'),
      ).not.toBeInTheDocument();
    });
    expect(screen.getByText(HELP_TEXT)).toBeInTheDocument();
    expect(screen.getByLabelText(FIELD)).toHaveValue('quill');
  });

  it("clears the invite field's refusal once that player is removed", async () => {
    const user = userEvent.setup();
    serveMembers([...MEMBERS]);
    mock.onGet(INVITES_URL).reply(HttpStatus.OK, []);
    mock
      .onPost(INVITES_URL)
      .reply(
        HttpStatus.CONFLICT,
        errorBody(HttpStatus.CONFLICT, 'ALREADY_MEMBER'),
      );
    renderPlayers({ canManage: true });

    await user.type(await screen.findByLabelText(FIELD), 'sable');
    await user.click(screen.getByRole('button', { name: 'Invite' }));
    await expect(
      screen.findByText('sable is already a player in this campaign.'),
    ).resolves.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Remove sable' }));
    await user.click(
      await screen.findByRole('button', { name: 'Remove player' }),
    );

    await waitFor(() => {
      expect(
        screen.queryByText('sable is already a player in this campaign.'),
      ).not.toBeInTheDocument();
    });
    expect(screen.getByText(HELP_TEXT)).toBeInTheDocument();
  });

  it('keeps a refusal that the lists have no bearing on', async () => {
    const user = userEvent.setup();
    mock.onGet(MEMBERS_URL).reply(HttpStatus.OK, MEMBERS);
    serveInvites([...CAMPAIGN_INVITES]);
    mock
      .onPost(INVITES_URL)
      .reply(
        HttpStatus.NOT_FOUND,
        errorBody(HttpStatus.NOT_FOUND, 'RESOURCE_NOT_FOUND'),
      );
    renderPlayers({ canManage: true });

    await user.type(await screen.findByLabelText(FIELD), 'nobody');
    await user.click(screen.getByRole('button', { name: 'Invite' }));
    await expect(
      screen.findByText('No one has the username nobody.'),
    ).resolves.toBeInTheDocument();
    await user.click(
      screen.getByRole('button', { name: "Revoke quill's invite" }),
    );
    await user.click(
      await screen.findByRole('button', { name: 'Revoke invite' }),
    );

    await expect(
      screen.findByText('Invite for quill revoked.'),
    ).resolves.toBeInTheDocument();
    await waitFor(() => {
      expect(
        screen.queryByRole('button', { name: "Revoke quill's invite" }),
      ).not.toBeInTheDocument();
    });
    expect(
      screen.getByText('No one has the username nobody.'),
    ).toBeInTheDocument();
  });

  it('brings the invites up to date when a refusal names one not shown yet', async () => {
    const user = userEvent.setup();
    mock.onGet(MEMBERS_URL).reply(HttpStatus.OK, MEMBERS);
    const invites = serveInvites([]);
    mock
      .onPost(INVITES_URL)
      .reply(
        HttpStatus.CONFLICT,
        errorBody(HttpStatus.CONFLICT, 'ALREADY_INVITED'),
      );
    const { queryClient } = renderPlayers({ canManage: true });
    const field = await screen.findByLabelText(FIELD);
    // as in the app, the lists stay fresh for minutes, so nothing but the
    // refusal refetches them
    queryClient.setDefaultOptions({
      queries: { retry: false, staleTime: Infinity },
    });
    // another tab invites quill after this page loaded its invites
    invites.push(QUILL_INVITE);

    await user.type(field, 'quill');
    await user.click(screen.getByRole('button', { name: 'Invite' }));

    await expect(
      screen.findByRole('button', { name: "Revoke quill's invite" }),
    ).resolves.toBeInTheDocument();
    expect(
      screen.getByText('quill already has an invite waiting.'),
    ).toBeInTheDocument();
  });

  it('keeps a newer refusal for someone the page does not show yet', async () => {
    const user = userEvent.setup();
    mock.onGet(MEMBERS_URL).reply(HttpStatus.OK, MEMBERS);
    // a refetch slower than a render, as over a network
    const refetchDelayMs = 50;
    const invites = serveInvites([...CAMPAIGN_INVITES], refetchDelayMs);
    mock
      .onPost(INVITES_URL)
      .reply(
        HttpStatus.CONFLICT,
        errorBody(HttpStatus.CONFLICT, 'ALREADY_INVITED'),
      );
    const { queryClient } = renderPlayers({ canManage: true });
    const field = await screen.findByLabelText(FIELD);
    queryClient.setDefaultOptions({
      queries: { retry: false, staleTime: Infinity },
    });

    await user.type(field, 'quill');
    await user.click(screen.getByRole('button', { name: 'Invite' }));
    await screen.findByText('quill already has an invite waiting.');
    await waitFor(() => {
      expect(queryClient.isFetching()).toBe(0);
    });
    // another tab invites zed while this page still lists quill and wren
    invites.push({
      ...QUILL_INVITE,
      id: '55555555-5555-5555-5555-555555555555',
      invitee: { username: 'zed' },
    });
    await user.clear(field);
    await user.type(field, 'zed');
    await user.click(screen.getByRole('button', { name: 'Invite' }));

    await expect(
      screen.findByRole('button', { name: "Revoke zed's invite" }),
    ).resolves.toBeInTheDocument();
    expect(
      screen.getByText('zed already has an invite waiting.'),
    ).toBeInTheDocument();
  });

  it('keeps an error the DM made on the field since the refusal', async () => {
    const user = userEvent.setup();
    mock.onGet(MEMBERS_URL).reply(HttpStatus.OK, MEMBERS);
    serveInvites([...CAMPAIGN_INVITES]);
    mock
      .onPost(INVITES_URL)
      .reply(
        HttpStatus.CONFLICT,
        errorBody(HttpStatus.CONFLICT, 'ALREADY_INVITED'),
      );
    renderPlayers({ canManage: true });
    const invalid =
      'Use lowercase letters, numbers, hyphen, and underscore only.';

    await user.type(await screen.findByLabelText(FIELD), 'quill');
    await user.click(screen.getByRole('button', { name: 'Invite' }));
    await screen.findByText('quill already has an invite waiting.');
    await user.type(screen.getByLabelText(FIELD), '!');
    await expect(screen.findByText(invalid)).resolves.toBeInTheDocument();
    await user.click(
      screen.getByRole('button', { name: "Revoke quill's invite" }),
    );
    await user.click(
      await screen.findByRole('button', { name: 'Revoke invite' }),
    );

    await expect(
      screen.findByText('Invite for quill revoked.'),
    ).resolves.toBeInTheDocument();
    await waitFor(() => {
      expect(
        screen.queryByRole('button', { name: "Revoke quill's invite" }),
      ).not.toBeInTheDocument();
    });
    expect(screen.getByText(invalid)).toBeInTheDocument();
  });

  it("moves focus to the next player's Remove button once one is removed", async () => {
    const user = userEvent.setup();
    serveMembers([...MEMBERS]);
    mock.onGet(INVITES_URL).reply(HttpStatus.OK, []);
    renderPlayers({ canManage: true });

    await user.click(
      await screen.findByRole('button', { name: 'Remove sable' }),
    );
    await user.click(
      await screen.findByRole('button', { name: 'Remove player' }),
    );

    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Remove theo' })).toHaveFocus();
    });
  });

  it('moves focus to the Players heading once the last player is removed', async () => {
    const user = userEvent.setup();
    serveMembers(MEMBERS.slice(0, 1));
    mock.onGet(INVITES_URL).reply(HttpStatus.OK, []);
    renderPlayers({ canManage: true });

    await user.click(
      await screen.findByRole('button', { name: 'Remove sable' }),
    );
    await user.click(
      await screen.findByRole('button', { name: 'Remove player' }),
    );

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Players' })).toHaveFocus();
    });
    expect(screen.getByText('No players have joined yet.')).toBeInTheDocument();
  });

  it("moves focus to the next invite's Revoke button once one is revoked", async () => {
    const user = userEvent.setup();
    mock.onGet(MEMBERS_URL).reply(HttpStatus.OK, MEMBERS);
    serveInvites([...CAMPAIGN_INVITES]);
    renderPlayers({ canManage: true });

    await user.click(
      await screen.findByRole('button', { name: "Revoke quill's invite" }),
    );
    await user.click(
      await screen.findByRole('button', { name: 'Revoke invite' }),
    );

    await waitFor(() => {
      expect(
        screen.getByRole('button', { name: "Revoke wren's invite" }),
      ).toHaveFocus();
    });
  });

  it('moves focus to the Players heading once the last invite is revoked', async () => {
    const user = userEvent.setup();
    mock.onGet(MEMBERS_URL).reply(HttpStatus.OK, MEMBERS);
    serveInvites([QUILL_INVITE]);
    renderPlayers({ canManage: true });

    await user.click(
      await screen.findByRole('button', { name: "Revoke quill's invite" }),
    );
    await user.click(
      await screen.findByRole('button', { name: 'Revoke invite' }),
    );

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Players' })).toHaveFocus();
    });
    expect(
      screen.queryByRole('list', { name: 'Invited' }),
    ).not.toBeInTheDocument();
  });

  it('has no accessibility violations', async () => {
    mock.onGet(MEMBERS_URL).reply(HttpStatus.OK, MEMBERS);
    const { container } = renderPlayers();

    await screen.findByText('sable');
    await expect(axe(container)).resolves.toHaveNoViolations();
  });

  it('has no accessibility violations with the DM controls', async () => {
    mock.onGet(MEMBERS_URL).reply(HttpStatus.OK, MEMBERS);
    mock.onGet(INVITES_URL).reply(HttpStatus.OK, CAMPAIGN_INVITES);
    const { container } = renderPlayers({ canManage: true });

    await screen.findByRole('list', { name: 'Invited' });
    await expect(axe(container)).resolves.toHaveNoViolations();
  });
});
