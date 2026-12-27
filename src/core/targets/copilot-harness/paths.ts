export const paths = {
  agent: (slug: string) => `.github/agents/${slug}.agent.md`,
  skill: (slug: string) => `.github/skills/${slug}/SKILL.md`,
  instruction: (slug: string) => `.github/instructions/${slug}.instructions.md`,
  /** Never exported: unzipping could replace the user's own file. */
  repositoryInstructions: '.github/copilot-instructions.md',
  merge: 'MERGE-copilot-instructions.md',
  runGuide: 'AGENT-RUN-GUIDE.md',
};
