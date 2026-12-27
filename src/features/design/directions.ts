export type Theme = 'light' | 'dark';

export type ItemKind =
  'agent' | 'instruction' | 'prompt' | 'skill' | 'tool' | 'decision' | 'ask' | 'subflow';

export type Tokens = Record<ItemKind, string> & {
  canvas: string;
  grid: string;
  surface: string;
  raised: string;
  line: string;
  text: string;
  muted: string;
  accent: string;
  onAccent: string;
  wire: string;
  /** Approval gates only. `gate` is the fill, `gateInk` is for lines and text on surfaces. */
  gate: string;
  onGate: string;
  gateInk: string;
};

export type DirectionId = 'schematic' | 'thread' | 'signal';

export type Direction = {
  id: DirectionId;
  letter: string;
  name: string;
  idea: string;
  goodFor: string;
  tradeOff: string;
  tokens: Record<Theme, Tokens>;
};

export const directions: Direction[] = [
  {
    id: 'schematic',
    letter: 'A',
    name: 'Schematic',
    idea: 'A wiring diagram. Every node is a ruled table, wires turn at right angles, and nothing is rounded.',
    goodFor: 'Dense workflows, and reading exact settings on the node.',
    tradeOff: 'The most technical of the three.',
    tokens: {
      light: {
        canvas: '#e9edf1',
        grid: '#d3dae1',
        surface: '#ffffff',
        raised: '#f3f5f8',
        line: '#b9c2cc',
        text: '#12181f',
        muted: '#4e5a67',
        accent: '#1f4fe0',
        onAccent: '#ffffff',
        wire: '#5b6875',
        gate: '#c4320a',
        onGate: '#ffffff',
        gateInk: '#c4320a',
        agent: '#0b6b74',
        instruction: '#735000',
        prompt: '#8a2d8f',
        skill: '#2f6b1f',
        tool: '#47566b',
        decision: '#5b3fc4',
        ask: '#a3245e',
        subflow: '#2b5d9b',
      },
      dark: {
        canvas: '#11161c',
        grid: '#1f2831',
        surface: '#1a2129',
        raised: '#222b35',
        line: '#3a4653',
        text: '#e8edf2',
        muted: '#a3b0bd',
        accent: '#8aa8ff',
        onAccent: '#0b1220',
        wire: '#8494a5',
        gate: '#ff8a5c',
        onGate: '#1d0d05',
        gateInk: '#ff8a5c',
        agent: '#5cc8d2',
        instruction: '#dcc06a',
        prompt: '#e09be4',
        skill: '#93cf7e',
        tool: '#aab8cc',
        decision: '#b5a3ff',
        ask: '#f59abf',
        subflow: '#8fbdf2',
      },
    },
  },
  {
    id: 'thread',
    letter: 'B',
    name: 'Thread',
    idea: 'Takes the loom literally. Wires are two-strand threads, and attached items hang from an agent like sewn labels.',
    goodFor: 'Seeing at a glance what each agent carries.',
    tradeOff: 'Hanging labels need more height, so fewer rows fit on screen.',
    tokens: {
      light: {
        canvas: '#dde4df',
        grid: '#cdd6d0',
        surface: '#fbfcfa',
        raised: '#eef2ee',
        line: '#b6c2bb',
        text: '#1b2a28',
        muted: '#4a5c57',
        accent: '#3a3a9e',
        onAccent: '#ffffff',
        wire: '#5c736b',
        gate: '#ae1f3b',
        onGate: '#ffffff',
        gateInk: '#ae1f3b',
        agent: '#1d5c4d',
        instruction: '#7a4f0c',
        prompt: '#7b3a86',
        skill: '#46651a',
        tool: '#4c5a63',
        decision: '#4a4bb5',
        ask: '#0f6580',
        subflow: '#6a4a3a',
      },
      dark: {
        canvas: '#16201f',
        grid: '#212e2c',
        surface: '#20302d',
        raised: '#2a3c39',
        line: '#455a55',
        text: '#eef3ef',
        muted: '#aabbb4',
        accent: '#b4b5ff',
        onAccent: '#16163d',
        wire: '#7f958d',
        gate: '#ff8f9e',
        onGate: '#3a0511',
        gateInk: '#ff8f9e',
        agent: '#7fd6bd',
        instruction: '#e6b566',
        prompt: '#dca6e6',
        skill: '#b2d47a',
        tool: '#b3c2cb',
        decision: '#b4b5ff',
        ask: '#7fcbe6',
        subflow: '#dcb5a1',
      },
    },
  },
  {
    id: 'signal',
    letter: 'C',
    name: 'Signal line',
    idea: 'A transit map. One thick line carries the workflow, each step is a station on it, and the gate is a barrier across the track.',
    goodFor: 'Following the path and explaining it to someone else.',
    tradeOff: 'Details sit below the line, so nodes show less when zoomed out.',
    tokens: {
      light: {
        canvas: '#edebf6',
        grid: '#dcd8ec',
        surface: '#ffffff',
        raised: '#f5f3fb',
        line: '#cbc6df',
        text: '#1e1a36',
        muted: '#5a5478',
        accent: '#006e78',
        onAccent: '#ffffff',
        wire: '#756d9c',
        gate: '#f2b01e',
        onGate: '#2b1d00',
        gateInk: '#855600',
        agent: '#4a3fb0',
        instruction: '#55651a',
        prompt: '#9a2c7c',
        skill: '#1f6e4a',
        tool: '#55566f',
        decision: '#1c5fa8',
        ask: '#b02a4c',
        subflow: '#6b3fa0',
      },
      dark: {
        canvas: '#1b1830',
        grid: '#27233f',
        surface: '#28243f',
        raised: '#332e4f',
        line: '#4e4870',
        text: '#f3f1fb',
        muted: '#b9b3d3',
        accent: '#7fe0e8',
        onAccent: '#08282b',
        wire: '#9a92c2',
        gate: '#ffc247',
        onGate: '#2b1d00',
        gateInk: '#ffc247',
        agent: '#b9b0ff',
        instruction: '#c3d57e',
        prompt: '#f3a3dc',
        skill: '#86dcb0',
        tool: '#bfc0d9',
        decision: '#92c4ff',
        ask: '#ff9fb4',
        subflow: '#d3adff',
      },
    },
  },
];
