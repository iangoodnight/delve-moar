// Pure formatters for the monster stat block. Kept separate so they can be
// unit-tested without rendering React.
import type { components } from '@delvemoar/api-types';

type ArmorClassEntry = SrdMonsterContent['armorClass'][number];
interface PartitionedProficiencies {
  readonly saves: readonly Proficiency[];
  readonly skills: readonly Proficiency[];
}
type Proficiency = SrdMonsterContent['proficiencies'][number];
type Senses = SrdMonsterContent['senses'];
type Speed = SrdMonsterContent['speed'];
type SrdMonsterContent = components['schemas']['SrdMonsterContent'];

type SrdReference = components['schemas']['SrdReference'];

// a score of 10 or 11 is +0, and every two points either way moves it by one
const BASELINE_SCORE = 10;
const POINTS_PER_MODIFIER = 2;
// a proficiency's name is its kind, then its label
const KIND_AND_LABEL = 2;

export function formatArmorClass(entries: readonly ArmorClassEntry[]): string {
  return entries
    .map((entry) => {
      const valueString = String(entry.value);
      if (entry.condition) {
        return `${valueString} (while ${entry.condition.name.toLowerCase()})`;
      }
      return entry.type ? `${valueString} (${entry.type})` : valueString;
    })
    .join(', ');
}

export function formatModifier(score: number): string {
  const modifier = Math.floor((score - BASELINE_SCORE) / POINTS_PER_MODIFIER);
  return `${modifier >= 0 ? '+' : ''}${String(modifier)}`;
}

export function formatProficiency(p: Proficiency): string {
  // "Skill: Perception" -> "Perception"; "Saving Throw: DEX" -> "DEX".
  const label =
    p.proficiency.name.split(': ', KIND_AND_LABEL)[1] ?? p.proficiency.name;
  return `${label} ${formatSignedNumber(p.value)}`;
}

export function formatProficiencyList(profs: readonly Proficiency[]): string {
  return profs.map((prof) => formatProficiency(prof)).join(', ');
}

export function formatReferenceList(
  references: readonly SrdReference[],
): string {
  return references.map((r) => r.name).join(', ');
}

export function formatSenses(senses: Senses): string {
  const parts: string[] = [];
  if (senses.blindsight) parts.push(`Blindsight ${senses.blindsight}`);
  if (senses.darkvision) parts.push(`Darkvision ${senses.darkvision}`);
  if (senses.tremorsense) parts.push(`Tremorsense ${senses.tremorsense}`);
  if (senses.truesight) parts.push(`Truesight ${senses.truesight}`);
  parts.push(`Passive Perception ${String(senses.passivePerception)}`);
  return parts.join(', ');
}

export function formatSignedNumber(n: number): string {
  return `${n >= 0 ? '+' : ''}${String(n)}`;
}

export function formatSpeed(speed: Speed): string {
  const parts: string[] = [];
  if (speed.walk) parts.push(speed.walk);
  if (speed.burrow) parts.push(`burrow ${speed.burrow}`);
  if (speed.climb) parts.push(`climb ${speed.climb}`);
  if (speed.fly) {
    parts.push(`fly ${speed.fly}${speed.hover ? ' (hover)' : ''}`);
  }
  if (speed.swim) parts.push(`swim ${speed.swim}`);
  return parts.length > 0 ? parts.join(', ') : '0 ft.';
}

export function formatXp(xp: number): string {
  return xp.toLocaleString('en-US');
}

export function partitionProficiencies(
  profs: readonly Proficiency[],
): PartitionedProficiencies {
  const saves: Proficiency[] = [];
  const skills: Proficiency[] = [];
  for (const p of profs) {
    if (p.proficiency.index.startsWith('saving-throw-')) {
      saves.push(p);
    } else if (p.proficiency.index.startsWith('skill-')) {
      skills.push(p);
    }
  }
  return { saves, skills };
}
