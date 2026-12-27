import { mainFlow } from '@/core/edit/flow';
import { setMode, setTarget, useProject } from '@/state/project';
import { Choices, Lines, Switch } from '../inspector/fields';

/** Settings that change the exported files of the whole project. */
export function ProjectSettings() {
  const { handoff, allowedModels, includeMcpJson } = useProject((s) => s.project.target);
  const mode = useProject((s) => mainFlow(s.project).mode);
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
              'You type /workflow-name. One chat follows the steps and starts the agents. Best for everyday work.',
          },
          {
            value: 'guided',
            label: 'Guided',
            about:
              'You start each agent yourself, and each one tells you which is next. Best when you want to check every result. An agent can have only one step.',
          },
          {
            value: 'coordinated',
            label: 'Coordinated',
            about: 'An extra agent hands out the steps. This cannot be exported yet.',
            disabled: mode !== 'coordinated',
          },
        ]}
      />
      <Lines
        label="Models you can use at work, one per line"
        items={allowedModels}
        onSave={(models) => setTarget({ allowedModels: models })}
        help="Write the names exactly as the model picker in Copilot shows them. Agents can then choose from this list."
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
              'Needs a setting in VS Code that is off by default. Buttons are not exported yet, so agents use text until then.',
          },
        ]}
      />
      <Switch
        label="Include .mcp.json"
        about="Settings for MCP servers that are not set up at work. JSON, not Markdown. It is not exported yet."
        checked={includeMcpJson}
        onChange={(on) => setTarget({ includeMcpJson: on })}
      />
    </div>
  );
}
