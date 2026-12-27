import { ArrowUp, X } from 'lucide-react';
import { Tabs } from 'radix-ui';
import type { At } from '@/core/edit/fields';
import { mainFlow } from '@/core/edit/flow';
import type { Agent, FlowNode, Instruction, McpServer, Skill } from '@/core/model/project';
import { fileNameProblem, serverNameProblem } from '@/core/targets/copilot-harness/names';
import { containsSecret, looksLikeSecret } from '@/core/validate/secrets';
import {
  changeScope,
  currentProject,
  detach,
  moveUp,
  savePrompt,
  setField,
  update,
  useProject,
} from '@/state/project';
import { useUi } from '@/state/ui';
import { openItem } from '../canvas/commands';
import { attachedTo } from '../canvas/describe';
import { hueOf, items, listFor } from '../items';
import { secondary } from '../projects/ProjectDialogs';
import { IconButton } from '../shell/IconButton';
import {
  Choices,
  Field,
  Input,
  Lines,
  labelText,
  linkButton,
  Select,
  Stack,
  Switch,
} from './fields';
import { KeptFields, OtherTools, ServerAccess, ToolSwitches } from './Tools';

type StepOf<T extends FlowNode['type']> = Extract<FlowNode, { type: T }>;

const settings = () => useUi.getState().setDialog('settings');

const Expect = ({ at }: { at: At }) => (
  <Field
    at={at}
    field="expect"
    label="You should get"
    placeholder="A plan with numbered steps"
    help="Shown in the run guide, so you know what to look for."
  />
);

function FileName({ at, label, help }: { at: At; label: string; help: string }) {
  return (
    <Field
      at={at}
      field="slug"
      label={label}
      mono
      check={(text) => fileNameProblem(currentProject(), at, text)}
      help={help}
    />
  );
}

function ModelField({ agent }: { agent: Agent }) {
  const models = useProject((s) => s.project.target.allowedModels);
  const { model = '' } = agent;
  const known = models.includes(model) || !model;
  return (
    <Select
      label="Model"
      value={model}
      options={[
        ['', 'The one selected in chat'],
        ...models.map((name): [string, string] => [name, name]),
        ...(known ? [] : [[model, `${model} (not in your list)`] as [string, string]]),
      ]}
      onChange={(value) => setField({ list: 'agents', id: agent.id }, 'model', value)}
      help={
        <button type="button" className={linkButton} onClick={settings}>
          Edit your list of models
        </button>
      }
    />
  );
}

function AttachedList({ agent }: { agent: Agent }) {
  const project = useProject((s) => s.project);
  const attached = attachedTo(project, agent.id).filter((entry) => entry.kind !== 'mcp');
  return (
    <section>
      <h3 className={labelText}>Attached</h3>
      {attached.length === 0 && <p className="mt-1">Nothing yet. Press A to attach an item.</p>}
      <ul className="mt-1 grid gap-1">
        {attached.map(({ id, kind, label }) => {
          const Icon = items[kind].icon;
          const canMove = agent.instructionIds.indexOf(id) > 0 || agent.skillIds.indexOf(id) > 0;
          return (
            <li key={id} className="flex h-9 items-center rounded-xl bg-raised pr-0.5">
              <button
                type="button"
                className="mr-auto flex h-full min-w-0 items-center gap-2 pl-3 text-left hover:underline"
                onClick={() => openItem({ list: listFor[kind as keyof typeof listFor], id })}
              >
                <Icon
                  size={15}
                  aria-label={items[kind].label}
                  className="shrink-0"
                  style={{ color: hueOf(kind) }}
                />
                <span className="truncate">{label}</span>
              </button>
              {canMove && (
                <IconButton
                  label={`Move ${label} up`}
                  icon={ArrowUp}
                  onClick={() => moveUp(agent.id, id)}
                />
              )}
              <IconButton label={`Detach ${label}`} icon={X} onClick={() => detach(agent.id, id)} />
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function AboutAgent({ agent }: { agent: Agent }) {
  const at: At = { list: 'agents', id: agent.id };
  return (
    <Stack>
      <Field at={at} field="name" label="Name" required />
      <FileName at={at} label="File name" help="Follows the name until you change it." />
      <Field
        at={at}
        field="description"
        label="Description"
        rows={2}
        needed
        placeholder="Creates a plan without changing files. Use before any coding."
        help="What it does and when to use it. Copilot reads this to choose an agent."
      />
      <Field
        at={at}
        field="role"
        label="Role"
        rows={5}
        needed
        placeholder="You are a careful planner. You read the code before you suggest anything."
      />
      <Field
        at={at}
        field="boundaries"
        label="Boundaries"
        rows={3}
        placeholder="Do not create, edit or delete files."
        help="What it must not do."
      />
      <Field
        at={at}
        field="outputFormat"
        label="Output format"
        rows={3}
        placeholder="1. Files to change&#10;2. Risks&#10;3. How to test"
        help="What it must hand over."
      />
      <ModelField agent={agent} />
      <AttachedList agent={agent} />
    </Stack>
  );
}

function AboutAgentStep({ step }: { step: StepOf<'agent'> }) {
  const at: At = { list: 'steps', id: step.id };
  const guided = useProject((s) => mainFlow(s.project).mode === 'guided');
  return (
    <Stack>
      <Field
        at={at}
        field="title"
        label="Step title"
        help="Leave it empty to use the name of the agent."
      />
      <Field
        at={at}
        field="task"
        label="Task"
        rows={4}
        placeholder="Write an implementation plan for the request."
        help="What the agent does in this step."
      />
      <Expect at={at} />
      {guided ? (
        <>
          <Field
            at={at}
            field="sendMessage"
            label="Message to send"
            placeholder="Implement the approved plan above."
            help="What you send to start this step. Leave it empty to send the task."
          />
          <Field
            at={at}
            field="closing"
            label="Closing text"
            help="Added to the last message when the workflow ends with this step."
          />
        </>
      ) : (
        <p className="text-[12.5px] text-muted">
          The message to send and the closing text belong to Guided workflows.{' '}
          <button type="button" className={linkButton} onClick={settings}>
            Change how it runs
          </button>
        </p>
      )}
    </Stack>
  );
}

const tab =
  'flex-1 rounded-full py-1 text-muted hover:text-text data-[state=active]:bg-surface data-[state=active]:font-semibold data-[state=active]:text-text';

/** With a step, the agent and what it does in that step. Without one, only the agent. */
export function AgentForm({ agent, step }: { agent: Agent; step?: StepOf<'agent'> | undefined }) {
  return (
    <Tabs.Root defaultValue="agent" className="mt-3">
      <Tabs.List aria-label="Parts of the agent" className="flex rounded-full bg-raised p-[3px]">
        <Tabs.Trigger value="agent" className={tab}>
          Agent
        </Tabs.Trigger>
        {step && (
          <Tabs.Trigger value="step" className={tab}>
            This step
          </Tabs.Trigger>
        )}
        <Tabs.Trigger value="tools" className={tab}>
          Tools
        </Tabs.Trigger>
      </Tabs.List>
      <Tabs.Content value="agent" tabIndex={-1}>
        <AboutAgent agent={agent} />
      </Tabs.Content>
      {step && (
        <Tabs.Content value="step" tabIndex={-1}>
          <AboutAgentStep step={step} />
        </Tabs.Content>
      )}
      <Tabs.Content value="tools" tabIndex={-1} className="mt-4 grid gap-5">
        <ToolSwitches agent={agent} />
        <OtherTools agent={agent} />
        <ServerAccess agent={agent} />
        <KeptFields at={{ list: 'agents', id: agent.id }} extra={agent.extra} />
      </Tabs.Content>
    </Tabs.Root>
  );
}

export function InstructionForm({ instruction }: { instruction: Instruction }) {
  const { id, scope } = instruction;
  const at: At = { list: 'instructions', id };
  const setType = (type: Instruction['scope']['type']) => {
    changeScope(id, type === 'files' ? { type, applyTo: '' } : { type });
    // Its card leaves the canvas, so keep showing the instruction itself.
    if (type === 'attached') openItem(at);
  };
  return (
    <Stack>
      <Field at={at} field="title" label="Name" required />
      <Field
        at={at}
        field="body"
        label="Text"
        rows={8}
        placeholder="- Use named exports.&#10;- Write a test for every bug fix."
      />
      <Choices
        label="Where it applies"
        value={scope.type}
        onChange={setType}
        options={[
          {
            value: 'attached',
            label: 'Only agents that use it',
            about: 'Written into the file of each agent it is attached to.',
          },
          {
            value: 'repository',
            label: 'Whole project',
            about:
              'For every agent and chat. You add the text to copilot-instructions.md yourself. It is detached from agents, so they do not get it twice.',
          },
          {
            value: 'files',
            label: 'Matching files',
            about: 'For every agent, when it works on files that match a pattern.',
          },
        ]}
      />
      {scope.type === 'files' && (
        <>
          <Input
            key={id}
            label="File pattern"
            value={scope.applyTo}
            onSave={(applyTo) => changeScope(id, { type: 'files', applyTo })}
            placeholder="src/**/*.ts"
            mono
            needed
            help="Counted from the root of the project. Separate several patterns with commas."
          />
          <FileName at={at} label="File name" help="Follows the name until you change it." />
        </>
      )}
      <KeptFields at={{ list: 'instructions', id }} extra={instruction.extra} />
    </Stack>
  );
}

export function PromptStepForm({ step }: { step: StepOf<'prompt'> }) {
  const at: At = { list: 'steps', id: step.id };
  return (
    <Stack>
      <Field at={at} field="title" label="Name" required />
      <Field
        at={at}
        field="text"
        label="Text"
        rows={8}
        placeholder="Write release notes for {{version}}."
        help="Write {{name}} for a value Copilot takes from the conversation, and {{NAME}} for one you fill in at work."
      />
      <Expect at={at} />
      <div>
        <button
          type="button"
          className={secondary}
          onClick={() => openItem({ list: 'skills', id: savePrompt(step.id) })}
        >
          Save as a /name command
        </button>
        <p className="mt-1 text-[12.5px] text-muted">
          You can then also run it on its own, and reuse it. This step keeps using it.
        </p>
      </div>
    </Stack>
  );
}

export function SkillForm({ skill, stepId }: { skill: Skill; stepId?: string | undefined }) {
  const at = { list: 'skills' as const, id: skill.id };
  const step: At | undefined = stepId ? { list: 'steps', id: stepId } : undefined;
  const isPrompt = skill.kind === 'prompt';
  return (
    <Stack>
      <Field at={at} field="title" label="Name" required />
      {!isPrompt && (
        <Switch
          label="Already exists at work"
          about="Only refers to it by its command name. No file is written."
          checked={!!skill.existing}
          onChange={(on) => update(at, { existing: on || undefined })}
        />
      )}
      <FileName
        at={at}
        label="Command name"
        help={
          skill.existing
            ? 'Must be exactly the name it has at work.'
            : `You run it by typing /${skill.slug}`
        }
      />
      <Field
        at={at}
        field="description"
        label="Description"
        rows={2}
        needed={!skill.existing}
        placeholder="Drafts release notes. Use when asked for release notes."
        help={isPrompt ? 'What it does.' : 'What it does and when to use it.'}
      />
      {!skill.existing && (
        <>
          <Field
            at={at}
            field="body"
            label="Text"
            rows={8}
            help="Write {{name}} for a value Copilot takes from the conversation, and {{NAME}} for one you fill in at work."
          />
          <Select
            label="When it runs"
            value={skill.kind}
            options={[
              ['skill', 'When an agent needs it, or you type it'],
              ['prompt', 'Only when you type it'],
            ]}
            onChange={(kind) => update(at, { kind: kind as Skill['kind'] })}
          />
        </>
      )}
      <Field
        at={at}
        field="argumentHint"
        label="Argument hint"
        placeholder="[version]"
        help="Shown after the command, to say what to type."
      />
      {isPrompt && !step && <Expect at={at} />}
      <KeptFields at={at} extra={skill.extra} />
      {step && (
        <section className="grid gap-3 border-t border-line pt-3">
          <h3 className="font-semibold">This step</h3>
          <Field
            at={step}
            field="task"
            label="Task"
            rows={3}
            help="Anything to add for this step. It can be empty."
          />
          <Expect at={step} />
        </section>
      )}
    </Stack>
  );
}

/** For values that go to a server: a secret is never saved, not even for a moment. */
const SECRET = `This looks like a secret. Write \${NAME} and set the value at work.`;
const noSecret = (text: string) => (looksLikeSecret(text) ? SECRET : null);

export function ServerForm({ server }: { server: McpServer }) {
  const at = { list: 'mcpServers' as const, id: server.id };
  const { connection } = server;
  const connect = (next: McpServer['connection']) => update(at, { connection: next });
  return (
    <Stack>
      <Field
        at={at}
        field="name"
        label="Server name"
        required
        mono
        check={(text) => noSecret(text) ?? serverNameProblem(currentProject(), server.id, text)}
        help="Exactly the name it has at work. Until you know it, keep the {{PLACEHOLDER}} and fill it in there."
      />
      <Select
        label="Connection"
        value={connection.type}
        options={[
          ['existing', 'Already set up at work'],
          ['command', 'Started by a command'],
          ['http', 'At a web address'],
        ]}
        onChange={(type) =>
          connect(
            type === 'command'
              ? { type, command: 'npx', args: [], env: {} }
              : type === 'http'
                ? { type, url: 'https://' }
                : { type: 'existing' },
          )
        }
        help={
          connection.type === 'existing'
            ? 'Only the name is written.'
            : 'Written to .mcp.json only if you turn that on when you export.'
        }
      />
      {connection.type === 'http' && (
        <Input
          label="Address"
          value={connection.url}
          onSave={(url) => connect({ ...connection, url })}
          check={noSecret}
          required
          mono
        />
      )}
      {connection.type === 'command' && (
        <>
          <Input
            label="Command"
            value={connection.command}
            onSave={(command) => connect({ ...connection, command })}
            check={noSecret}
            required
            mono
          />
          <Lines
            label="Arguments, one per line"
            items={connection.args}
            onSave={(args) => connect({ ...connection, args })}
            check={noSecret}
            mono
          />
          <Lines
            label="Environment, one NAME=value per line"
            items={Object.entries(connection.env).map(([name, value]) => `${name}=${value}`)}
            onSave={(rows) => connect({ ...connection, env: envOf(rows) })}
            check={(text) => {
              const rows = text.split('\n').filter((row) => row.trim());
              if (rows.some((row) => !/^\s*[A-Za-z_]\w*=/.test(row))) return 'Write NAME=value.';
              return containsSecret(envOf(rows)) ? SECRET : null;
            }}
            placeholder={`API_TOKEN=\${API_TOKEN}`}
            mono
          />
        </>
      )}
      <KeptFields at={at} extra={server.extra} />
    </Stack>
  );
}
const envOf = (rows: string[]) =>
  Object.fromEntries(
    rows.map((row) => {
      const [name = '', ...value] = row.trim().split('=');
      return [name, value.join('=')];
    }),
  );

export function McpStepForm({ step }: { step: StepOf<'mcp'> }) {
  const servers = useProject((s) => s.project.mcpServers);
  const at = { list: 'steps' as const, id: step.id };
  const server = servers.find((item) => item.id === step.serverId);
  return (
    <Stack>
      <Field
        at={at}
        field="tool"
        label="Tool name"
        required
        mono
        check={noSecret}
        help="Exactly the name it has on the server."
      />
      <Field
        at={at}
        field="task"
        label="What to do with it"
        rows={4}
        check={noSecret}
        placeholder="Find the issue the user mentions and show its description."
      />
      <Expect at={at} />
      <section className="border-t border-line pt-3">
        <h3 className="font-semibold">Server</h3>
        {servers.length > 1 && (
          <div className="mt-2">
            <Select
              label="Use"
              value={step.serverId}
              options={servers.map(({ id, name }) => [id, name])}
              onChange={(serverId) => update(at, { serverId } as Partial<FlowNode>)}
            />
          </div>
        )}
        {server && <ServerForm key={server.id} server={server} />}
      </section>
    </Stack>
  );
}

export function WorkflowForm() {
  const flow = useProject((s) => mainFlow(s.project));
  const at: At = { list: 'flows', id: flow.id };
  const modes = { command: 'One command', guided: 'Guided', coordinated: 'Coordinated' };
  return (
    <Stack>
      <Field at={at} field="name" label="Workflow name" required />
      <p>
        <span className={labelText}>Runs as</span>{' '}
        <button type="button" className={linkButton} onClick={settings}>
          {modes[flow.mode]}
        </button>
      </p>
      {flow.mode === 'command' && (
        <FileName at={at} label="Command name" help={`You start it by typing /${flow.slug}`} />
      )}
      {flow.mode === 'coordinated' && (
        <FileName
          at={at}
          label="File name"
          help={`Its agent is called ${flow.name} coordinator.`}
        />
      )}
      {flow.mode !== 'guided' ? (
        <>
          <Field
            at={at}
            field="description"
            label="Description"
            rows={2}
            needed
            placeholder="Investigates a bug, then writes a fix plan."
          />
          {flow.mode === 'command' && (
            <Field
              at={at}
              field="argumentHint"
              label="Argument hint"
              placeholder="[bug description]"
              help="Shown after the command, to say what to type."
            />
          )}
          <Field
            at={at}
            field="intro"
            label="Opening text"
            rows={3}
            placeholder="Do not change any files."
            help="Rules for the whole workflow."
          />
        </>
      ) : (
        <p className="text-[12.5px] text-muted">
          A Guided workflow has no command of its own. You start each agent, and the run guide says
          what to send.
        </p>
      )}
    </Stack>
  );
}
