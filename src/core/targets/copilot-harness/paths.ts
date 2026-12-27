export const paths = {
  agentsFolder: '.github/agents/',
  agent: (slug: string) => `.github/agents/${slug}.agent.md`,
  skill: (slug: string) => `.github/skills/${slug}/SKILL.md`,
  instruction: (slug: string) => `.github/instructions/${slug}.instructions.md`,
  /** Never exported: unzipping could replace the user's own file. */
  repositoryInstructions: '.github/copilot-instructions.md',
  merge: 'MERGE-copilot-instructions.md',
  /** Only when the user asks for it. */
  mcp: '.mcp.json',
  runGuide: 'AGENT-RUN-GUIDE.md',
};
