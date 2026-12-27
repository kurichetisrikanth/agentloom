import { CURRENT_VERSION, type Project, projectSchema } from './project.ts';

type Migration = (project: Record<string, unknown>) => Record<string, unknown>;

/** `migrations[n]` turns a version n document into version n + 1. */
const migrations: Record<number, Migration> = {};

export type ParseResult = { ok: true; project: Project } | { ok: false; errors: string[] };

/** The only way in for a document from storage, a file or a paste. */
export function parseProject(input: unknown): ParseResult {
  if (typeof input !== 'object' || input === null || Array.isArray(input)) {
    return { ok: false, errors: ['This is not an AgentLoom project.'] };
  }
  let document = input as Record<string, unknown>;
  let version = document.schemaVersion;
  if (typeof version !== 'number') {
    return { ok: false, errors: ['This is not an AgentLoom project: it has no schemaVersion.'] };
  }
  if (version > CURRENT_VERSION) {
    return { ok: false, errors: ['This project was saved by a newer version of AgentLoom.'] };
  }
  while (version < CURRENT_VERSION) {
    const migrate = migrations[version];
    if (!migrate) return { ok: false, errors: [`Unknown project version ${version}.`] };
    document = migrate(document);
    version++;
  }
  const result = projectSchema.safeParse(document);
  if (result.success) return { ok: true, project: result.data };
  return {
    ok: false,
    errors: result.error.issues.map((issue) => `${issue.path.join('.')}: ${issue.message}`),
  };
}
