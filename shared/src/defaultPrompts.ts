import type { PromptTemplate } from './domain';

/**
 * Built-in prompt bank, shared by server (validation/round-drawing) and client
 * (prompt-setup screen checklist). Edit this array to add/remove/reword default
 * prompts — ids must stay stable once shipped, since a saved room config could
 * reference them by id.
 */
export const DEFAULT_PROMPTS: PromptTemplate[] = [
  'The worst possible name for a cruise ship',
  "A rule that every superhero's contract secretly includes",
  'The real reason dinosaurs went extinct',
  'What you should never say to a barista',
  'The next Olympic sport, for better or worse',
  'A terrible slogan for a dentist',
  'What aliens would find most confusing about humans',
  'The worst thing to hear during surgery',
  'A pickup line that has never once worked',
  'The title of your autobiography',
  'What your pet is really thinking right now',
  "A new law that would instantly fix society",
  'The worst possible fortune cookie message',
  'Something you should never microwave',
  'A terrible theme for a wedding',
  'What ghosts actually complain about',
  'The worst name for a new energy drink',
  'A red flag on a first date',
  'The most useless superpower',
  'What robots will judge us for someday',
  'A bad idea for a reality TV show',
  'The worst thing to find in your food',
  'A conspiracy theory you kind of believe',
  'The least relaxing spa treatment',
  'What your houseplants gossip about',
  'A terrible mascot for a sports team',
  'The worst advice a parent could give',
  'Something that should not be a competitive sport',
  'A bad excuse for being late to work',
  'The worst app idea of all time',
  'What your GPS really thinks of your driving',
  'A rejected slogan for the DMV',
  'The most awkward thing to say at a funeral',
  'A terrible name for a baby',
  'What cats are plotting against us',
  "The worst souvenir from a vacation",
  'A bad theme for a birthday party',
  'The least convincing excuse to leave a meeting',
  'What your car would say if it could talk',
  "The worst thing to inherit from a relative",
  'A new holiday nobody asked for',
  'The most suspicious thing a neighbor could do',
  'What your search history says about you',
].map((text, i) => ({ id: `default-${i + 1}`, text, source: 'default' as const }));
