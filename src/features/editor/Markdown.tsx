import { markdown } from '@codemirror/lang-markdown';
import CodeMirror, {
  Decoration,
  type DecorationSet,
  EditorView,
  MatchDecorator,
  ViewPlugin,
  type ViewUpdate,
} from '@uiw/react-codemirror';

/** Marks text with a class. Colours come from the design tokens, so both themes work. */
function mark(regexp: RegExp, classOf: (text: string) => string) {
  const matcher = new MatchDecorator({
    regexp,
    decoration: ([text]) => Decoration.mark({ class: classOf(text ?? '') }),
  });
  return ViewPlugin.fromClass(
    class {
      marks: DecorationSet;
      constructor(view: EditorView) {
        this.marks = matcher.createDeco(view);
      }
      update(update: ViewUpdate) {
        this.marks = matcher.updateDeco(update, this.marks);
      }
    },
    { decorations: (plugin) => plugin.marks },
  );
}

const inline = (text: string) =>
  text.startsWith('{{')
    ? 'md-variable'
    : text.startsWith('`')
      ? 'md-code'
      : text.startsWith('**')
        ? 'md-strong'
        : 'md-mark';

const look = EditorView.theme({
  '&': { height: '100%', backgroundColor: 'transparent', color: 'var(--text)' },
  '&.cm-focused': { outline: 'none' },
  '.cm-scroller': { fontFamily: 'var(--font-mono)', fontSize: '13.5px', lineHeight: '1.6' },
  '.cm-content': { padding: '14px 0', caretColor: 'var(--text)' },
  '.cm-line': { padding: '0 16px' },
  '.md-heading, .md-strong': { fontWeight: '700' },
  '.md-mark': { color: 'var(--muted)' },
  '.md-code': { color: 'var(--skill)' },
  '.md-variable': { color: 'var(--prompt)', fontWeight: '600' },
});

const setup = {
  lineNumbers: false,
  foldGutter: false,
  highlightActiveLine: false,
  highlightActiveLineGutter: false,
  highlightSelectionMatches: false,
  syntaxHighlighting: false,
  drawSelection: false,
  autocompletion: false,
  closeBrackets: false,
  searchKeymap: false,
};

const extensions = [
  markdown(),
  EditorView.lineWrapping,
  look,
  mark(/^#{1,6}\s.*$/g, () => 'md-heading'),
  mark(/\{\{[^{}]+\}\}|`[^`]+`|\*\*[^*]+\*\*|^\s*(?:[-*+]|\d+\.)\s/g, inline),
];

export default function Markdown(p: {
  label: string;
  value: string;
  onChange: (text: string) => void;
}) {
  return (
    <CodeMirror
      value={p.value}
      onChange={p.onChange}
      theme="none"
      height="100%"
      className="h-full"
      autoFocus
      // Tab moves on to the next control, so nobody gets stuck here with a keyboard.
      indentWithTab={false}
      basicSetup={setup}
      extensions={[...extensions, EditorView.contentAttributes.of({ 'aria-label': p.label })]}
    />
  );
}
