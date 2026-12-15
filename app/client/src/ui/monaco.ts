// Monaco, loaded on demand, with the app's code theme ("gym"): the design's syntax tints (--tk-*) on --code-bg.
//   const monaco = await loadMonaco(); const html = await monaco.editor.colorize(code, 'cpp', { tabSize: 4 });
// Monaco has one global theme: defining "gym" here also colours the Practice editor (which uses theme "gym").
type Monaco = typeof import('monaco-editor/editor/editor.api');

const token = (name: string) => getComputedStyle(document.documentElement).getPropertyValue(name).trim().replace('#', '');
const TYPES = ['int', 'long', 'char', 'bool', 'double', 'float', 'void', 'auto', 'unsigned', 'short', 'signed', 'size_t'];

let loading: Promise<Monaco> | null = null;

export function loadMonaco(): Promise<Monaco> {
  loading ??= Promise.all([
    import('monaco-editor/editor/editor.api'),
    import('monaco-editor/languages/definitions/cpp/register'),
    import('monaco-editor/languages/definitions/java/register'), // a Java submission in the Submissions tab
  ]).then(([monaco]) => {
    monaco.editor.defineTheme('gym', {
      base: 'vs-dark',
      inherit: true,
      rules: [
        { token: '', foreground: token('--text') },
        { token: 'keyword', foreground: token('--tk-kw') },
        ...TYPES.map((t) => ({ token: `keyword.${t}`, foreground: token('--tk-type') })),
        { token: 'keyword.directive', foreground: token('--tk-pre') },
        { token: 'number', foreground: token('--tk-num') },
        { token: 'string', foreground: token('--tk-str') },
        { token: 'comment', foreground: token('--text-3') },
        { token: 'delimiter', foreground: token('--text-2') },
      ],
      colors: {
        'editor.background': `#${token('--code-bg')}`, 'editorGutter.background': `#${token('--code-bg')}`,
        'editorLineNumber.foreground': `#${token('--text-3')}`, 'editorLineNumber.activeForeground': `#${token('--text')}`,
        'editor.lineHighlightBackground': `#${token('--raised')}`,
      },
    });
    monaco.editor.setTheme('gym');
    return monaco;
  });
  return loading;
}
