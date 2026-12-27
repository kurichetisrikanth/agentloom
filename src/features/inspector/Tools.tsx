import { TriangleAlert, X } from 'lucide-react';
import type { DragEvent } from 'react';
import type { Agent } from '@/core/model/project';
import { builtInTools } from '@/core/targets/copilot-harness/tools';
import { detach, setServerTools, setTool, useProject } from '@/state/project';
import { openItem } from '../canvas/commands';
import { IconButton } from '../shell/IconButton';
import { Lines, labelText, linkButton, Select, Switch } from './fields';

/** Every built-in tool, with a switch for one agent. */
export function ToolSwitches({
  agent,
  onDrag,
}: {
  agent: Agent | undefined;
  onDrag?: (event: DragEvent, tool: Agent['tools'][number]) => void;
}) {
  return (
    <ul className="grid gap-2.5">
      {builtInTools.map(({ name, about, detail, risky }) => {
        const title = (
          <>
            <span className="font-medium">{about}</span>
            <span className="font-mono text-[12.5px] text-muted">{name}</span>
            {risky && (
              <span className="flex items-center gap-1 text-[12.5px] font-medium">
                <TriangleAlert size={13} aria-hidden /> Higher risk
              </span>
            )}
          </>
        );
        return (
          <li
            key={name}
            draggable={!!onDrag}
            onDragStart={(event) => onDrag?.(event, name)}
            className={onDrag && 'cursor-grab'}
          >
            {agent ? (
              <Switch
                label={title}
                about={detail}
                checked={agent.tools.includes(name)}
                onChange={(on) => setTool(agent.id, name, on)}
              />
            ) : (
              <>
                <p className="flex flex-wrap items-center gap-x-2">{title}</p>
                <p className="text-[12.5px] text-muted">{detail}</p>
              </>
            )}
          </li>
        );
      })}
    </ul>
  );
}

/** Which MCP servers an agent may use, and which of their tools. */
export function ServerAccess({ agent }: { agent: Agent }) {
  const servers = useProject((s) => s.project.mcpServers);
  return (
    <section className="grid gap-2">
      <h3 className={labelText}>MCP servers</h3>
      {agent.mcp.length === 0 && (
        <p>None. Press A on the canvas and choose an MCP server to add one.</p>
      )}
      {agent.mcp.map(({ serverId, tools }) => {
        const name = servers.find((server) => server.id === serverId)?.name ?? '';
        return (
          <div key={serverId} className="rounded-xl p-3 outline outline-line">
            <div className="flex items-center gap-2">
              <button
                type="button"
                className={`${linkButton} mr-auto truncate font-mono text-[13px]`}
                onClick={() => openItem({ list: 'mcpServers', id: serverId })}
              >
                {name}
              </button>
              <IconButton
                label={`Remove ${name}`}
                icon={X}
                onClick={() => detach(agent.id, serverId)}
              />
            </div>
            <Select
              label="Tools it may use"
              value={tools === '*' ? 'all' : 'some'}
              options={[
                ['all', 'Every tool of this server'],
                ['some', 'Only the tools I name'],
              ]}
              onChange={(value) => setServerTools(agent.id, serverId, value === 'all' ? '*' : [])}
            />
            {tools !== '*' && (
              <Lines
                label="Tool names, one per line"
                items={tools}
                onSave={(names) => setServerTools(agent.id, serverId, names)}
                mono
                help={
                  tools.length === 0 ? 'Until you name one, the agent cannot use this server.' : ''
                }
              />
            )}
          </div>
        );
      })}
    </section>
  );
}
