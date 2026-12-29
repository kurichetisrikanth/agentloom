import { hasStrictGate } from '@/core/edit/fields';
import { mainFlow } from '@/core/edit/flow';
import { DEFAULT_AGENT_SIZE, MAX_AGENT_TEXT } from '@/core/model/project';
import { askAtEveryGate, setMode, setTarget, useProject } from '@/state/project';
import { Choices, Input, Lines, Switch } from '../inspector/fields';
import { primary, secondary } from './ProjectDialogs';

/** Settings that change the exported files of the whole project. */
export function ProjectSettings() {
  const target = useProject((s) => s.project.target);
  const { handoff, allowedModels, includeMcpJson } = target;
  const mode = useProject((s) => mainFlow(s.project).mode);
  const strict = useProject((s) => hasStrictGate(s.project));
  return (
    <div className="-mr-3 grid max-h-[62vh] gap-5 overflow-y-auto p-0.5 pr-3">
      <Choices
        label="How the workflow runs"
        value={mode}
        onChange={setMode}
        options={[
          {
            value: 'command',
            label: 'One command',
            about:
              'You type /workflow-name. One chat follows the steps and starts the agents. Best for everyday work. Gates can only ask.',
          },
          {
            value: 'guided',
            label: 'Guided',
            about:
              'You start each agent yourself, and each one tells you which is next. Best for work that needs real approval: gates can be Strict. An agent can have only one step.',
          },
          {
            value: 'coordinated',
            label: 'Coordinated',
            about:
              'You start one extra agent, which hands out the steps and cannot change files itself. Best for long workflows. Gates can only ask.',
          },
        ]}
      />
      {strict && mode !== 'guided' && (
        <section role="alert" className="grid gap-2 rounded-control bg-raised p-3">
          <p>
            This workflow has a <strong>Strict</strong> gate, which works only in Guided. Export is
            blocked until you change one of them.
          </p>
          <div className="flex gap-2">
            <button type="button" className={primary} onClick={() => setMode('guided')}>
              Switch to Guided
            </button>
            <button type="button" className={secondary} onClick={askAtEveryGate}>
              Use Ask gates
            </button>
          </div>
        </section>
      )}
      <Lines
        label="Models you can use at work, one per line"
        items={allowedModels}
        onSave={(models) => setTarget({ allowedModels: models })}
        help="Write the names exactly as the model picker in Copilot shows them. Agents can then choose from this list."
      />
      <Input
        label="Warn when an agent file has more characters than"
        value={String(target.agentSizeLimit ?? DEFAULT_AGENT_SIZE)}
        onSave={(text) => setTarget({ agentSizeLimit: Number(text) })}
        check={(text) => {
          const size = /^\d{4,5}$/.test(text.trim()) ? Number(text) : 0;
          return size >= 1000 && size <= MAX_AGENT_TEXT ? null : `Write 1000 to ${MAX_AGENT_TEXT}.`;
        }}
        help="Our own guideline, not a limit of Copilot."
      />
      <Choices
        label="Moving to the next agent in a Guided workflow"
        value={handoff}
        onChange={(value) => setTarget({ handoff: value })}
        options={[
          {
            value: 'manual',
            label: 'In text',
            about: 'The agent says which one to select and what to send. Works everywhere.',
          },
          {
            value: 'tool',
            label: 'With buttons (experimental)',
            about:
              'Needs a setting in VS Code that is off by default. The agent also says it in text.',
          },
        ]}
      />
      <Switch
        label="Include .mcp.json"
        about="Settings for MCP servers that are not set up at work. JSON, not Markdown. Off unless you need it."
        checked={includeMcpJson}
        onChange={(on) => setTarget({ includeMcpJson: on })}
      />
    </div>
  );
}
