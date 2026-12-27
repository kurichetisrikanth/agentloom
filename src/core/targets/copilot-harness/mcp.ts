import type { Link, LinkedFile } from '../../compile/linked.ts';
import type { McpServer, Project } from '../../model/project.ts';
import { paths } from './paths.ts';

/** Servers that are not set up at work yet. The others are only referred to by name. */
export const newServers = (project: Project) =>
  project.mcpServers.filter(({ connection }) => connection.type !== 'existing');

function entryOf({ connection, extra }: McpServer) {
  if (connection.type === 'command') {
    const { command, args, env } = connection;
    const hasEnv = Object.keys(env).length > 0;
    return { type: 'stdio', command, args, ...(hasEnv && { env }), tools: ['*'], ...extra };
  }
  const url = connection.type === 'http' ? connection.url : '';
  return { type: 'http', url, tools: ['*'], ...extra };
}

/** `.mcp.json`, only when the user asked for it and there is a server to describe. */
export function renderMcp(project: Project): LinkedFile[] {
  const servers = project.target.includeMcpJson ? newServers(project) : [];
  if (servers.length === 0) return [];
  const links: Link[] = [];
  const entries: [string, ReturnType<typeof entryOf>][] = [];
  // The first server comes after the lines `{` and `"mcpServers": {`.
  let line = 2;
  for (const server of servers) {
    const entry = entryOf(server);
    const to = line + JSON.stringify(entry, null, 2).split('\n').length;
    links.push({ from: line, to, at: { list: 'mcpServers', id: server.id } });
    entries.push([server.name, entry]);
    line = to;
  }
  const text = JSON.stringify({ mcpServers: Object.fromEntries(entries) }, null, 2);
  return [{ path: paths.mcp, content: `${text}\n`, links }];
}

/** The `${NAME}` references that Copilot reads from the environment. */
export function environmentNames(files: { path: string; content: string }[]) {
  const text = files.find((file) => file.path === paths.mcp)?.content ?? '';
  return [...new Set([...text.matchAll(/\$\{([A-Za-z_]\w*)\}/g)].map((match) => match[1] ?? ''))];
}
