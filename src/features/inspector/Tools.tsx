import { TriangleAlert, X } from 'lucide-react';
import type { DragEvent } from 'react';
import type { Agent } from '@/core/model/project';
import { builtInTools } from '@/core/targets/copilot-harness/tools';
import { detach, dropExtra, setServerTools, setTool, update, useProject } from '@/state/project';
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

type WithExtra = Parameters<typeof dropExtra>[0];

function KeptRow(p: { name: string; value?: string; onRemove: () => void }) {
  return (
    <li className="flex items-center rounded-xl bg-raised py-0.5 pr-0.5 pl-3">
      <span className="mr-auto min-w-0 py-1 font-mono text-[12.5px] break-words">
        {p.name}
        {p.value !== undefined && <span className="text-muted">: {p.value}</span>}
      </span>
      <IconButton label={`Remove ${p.name}`} icon={X} onClick={p.onRemove} />
    </li>
  );
}

/** Fields that came with an imported file. They can be read and removed, but not edited. */
export function KeptFields({ at, extra }: { at: WithExtra; extra: Agent['extra'] }) {
  if (!extra) return null;
  return (
    <section className="grid gap-1">
      <h3 className={labelText}>Kept from the imported file</h3>
      <ul className="grid gap-1">
        {Object.entries(extra).map(([name, value]) => (
          <KeptRow
            key={name}
            name={name}
            value={typeof value === 'string' ? value : JSON.stringify(value)}
            onRemove={() => dropExtra(at, name)}
          />
        ))}
      </ul>
      <p className="text-[12.5px] text-muted">Written back as they are when you export.</p>
    </section>
  );
}

/** Tools from an imported file that the app does not know. */
export function OtherTools({ agent }: { agent: Agent }) {
  const names = agent.otherTools ?? [];
  if (names.length === 0) return null;
  const remove = (name: string) => {
    const rest = names.filter((other) => other !== name);
    update({ list: 'agents', id: agent.id }, { otherTools: rest.length > 0 ? rest : undefined });
  };
  return (
    <section className="grid gap-1">
      <h3 className={labelText}>Other tools from the imported file</h3>
      <ul className="grid gap-1">
        {names.map((name) => (
          <KeptRow
            key={name}
            name={name}
            {...(name === '*' && { value: 'every tool there is' })}
            onRemove={() => remove(name)}
          />
        ))}
      </ul>
      {names.includes('*') && (
        <p className="text-[12.5px] text-muted">
          The switches above have no effect until you remove this one.
        </p>
      )}
    </section>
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
