import { Theme } from '@radix-ui/themes';
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { axe } from 'vitest-axe';

import { amuletOfHealthItem } from '@/features/items/__tests__/amulet-of-health-fixture';
import { longswordItem } from '@/features/items/__tests__/longsword-fixture';

import { ItemDetailBlock } from '../item-detail-block';

function renderBlock(item = longswordItem) {
  return render(
    <Theme>
      <ItemDetailBlock item={item} />
    </Theme>,
  );
}

describe('ItemDetailBlock — equipment (longsword)', () => {
  it('renders the item name as an H1', () => {
    renderBlock();
    expect(
      screen.getByRole('heading', { level: 1, name: /longsword/iu }),
    ).toBeInTheDocument();
  });

  it('renders the humanized category in the header', () => {
    renderBlock();
    expect(screen.getByText('Weapon')).toBeInTheDocument();
  });

  it('omits a rarity badge for mundane items', () => {
    renderBlock();
    expect(screen.queryByText(/^Rare$/u)).not.toBeInTheDocument();
  });

  it('renders cost', () => {
    renderBlock();
    expect(screen.getByText('15 gp')).toBeInTheDocument();
  });

  it('renders weight in pounds', () => {
    renderBlock();
    expect(screen.getByText('3 lb.')).toBeInTheDocument();
  });

  it('renders weapon type with range', () => {
    renderBlock();
    expect(screen.getByText('Martial (Melee)')).toBeInTheDocument();
  });

  it('renders damage', () => {
    renderBlock();
    expect(screen.getByText('1d8 slashing')).toBeInTheDocument();
  });

  it('renders two-handed damage', () => {
    renderBlock();
    expect(screen.getByText('1d10 slashing')).toBeInTheDocument();
  });

  it('renders weapon properties joined by commas', () => {
    renderBlock();
    expect(screen.getByText('Versatile')).toBeInTheDocument();
  });

  it('does not render an empty description section when desc is empty', () => {
    renderBlock();
    expect(
      screen.queryByRole('heading', { name: /description/iu }),
    ).not.toBeInTheDocument();
  });
});

describe('ItemDetailBlock — magic item (amulet of health)', () => {
  it('renders the rarity badge', () => {
    renderBlock(amuletOfHealthItem);
    expect(screen.getByText('Rare')).toBeInTheDocument();
  });

  it('renders the wondrous-items category label', () => {
    renderBlock(amuletOfHealthItem);
    expect(screen.getByText('Wondrous Items')).toBeInTheDocument();
  });

  it('renders the attunement requirement', () => {
    renderBlock(amuletOfHealthItem);
    expect(screen.getByText('requires attunement')).toBeInTheDocument();
  });

  it('renders the description paragraphs', () => {
    renderBlock(amuletOfHealthItem);
    expect(screen.getByText(/constitution score is 19/iu)).toBeInTheDocument();
  });

  it('renders the Description heading when desc is non-empty', () => {
    renderBlock(amuletOfHealthItem);
    expect(
      screen.getByRole('heading', { name: /description/iu }),
    ).toBeInTheDocument();
  });
});

describe('ItemDetailBlock — armor edge cases', () => {
  it('renders armor type, armor class, str minimum, and stealth disadvantage when present', () => {
    const chainMail = {
      ...longswordItem,
      content: {
        armorCategory: 'Heavy',
        armorClass: { base: 16, dexBonus: false, maxBonus: null },
        cost: { quantity: 75, unit: 'gp' },
        name: 'Chain Mail',
        stealthDisadvantage: true,
        strMinimum: 13,
        weight: 55,
      },
      itemCategory: 'armor',
      name: 'Chain Mail',
      slug: 'chain-mail',
    };
    render(
      <Theme>
        <ItemDetailBlock item={chainMail} />
      </Theme>,
    );
    expect(screen.getByText('Heavy')).toBeInTheDocument();
    expect(screen.getByText('16')).toBeInTheDocument();
    expect(screen.getByText(/Str 13/u)).toBeInTheDocument();
    expect(screen.getByText('Disadvantage')).toBeInTheDocument();
  });

  it('formats AC with Dex bonus and max bonus', () => {
    const halfPlate = {
      ...longswordItem,
      content: {
        armorCategory: 'Medium',
        armorClass: { base: 15, dexBonus: true, maxBonus: 2 },
        name: 'Half Plate',
      },
      itemCategory: 'armor',
      name: 'Half Plate',
      slug: 'half-plate',
    };
    render(
      <Theme>
        <ItemDetailBlock item={halfPlate} />
      </Theme>,
    );
    expect(screen.getByText('15 + Dex (max 2)')).toBeInTheDocument();
  });

  it('formats AC with a Dex bonus but no max', () => {
    const studdedLeather = {
      ...longswordItem,
      content: {
        armorCategory: 'Light',
        armorClass: { base: 12, dexBonus: true, maxBonus: null },
        name: 'Studded Leather',
      },
      itemCategory: 'armor',
      name: 'Studded Leather',
      slug: 'studded-leather',
    };
    render(
      <Theme>
        <ItemDetailBlock item={studdedLeather} />
      </Theme>,
    );
    expect(screen.getByText('12 + Dex')).toBeInTheDocument();
  });
});

describe('ItemDetailBlock — accessibility', () => {
  it('has no accessibility violations on a mundane weapon', async () => {
    const { container } = renderBlock();
    await expect(axe(container)).resolves.toHaveNoViolations();
  });

  it('has no accessibility violations on a magic item', async () => {
    const { container } = renderBlock(amuletOfHealthItem);
    await expect(axe(container)).resolves.toHaveNoViolations();
  });
});
