// Monaco, C++ or Java. No AI completion of any kind: he types the solution himself.
import 'monaco-editor/features/register.all';
import 'monaco-editor/languages/definitions/cpp/register';
import 'monaco-editor/languages/definitions/java/register';
import * as monaco from 'monaco-editor/editor/editor.api';
import EditorWorker from 'monaco-editor/editor/editor.worker?worker';
import { forwardRef, useEffect, useImperativeHandle, useRef } from 'react';
import { loadMonaco } from '../../ui';
import { EDITOR_PREFS, editorPrefs } from './editorPrefs';

(self as any).MonacoEnvironment = { getWorker: () => new EditorWorker() };

// the font comes from the design tokens (styles/tokens.css), its size and the cursor from Settings (editorPrefs.ts); the "gym" theme comes from the kit (ui/monaco.ts)
const token = (name: string) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();

export interface Diagnostic {
  line: number;
  col: number;
  severity: 'warning' | 'error';
  message: string;
  text: string;
}

export interface EditorHandle {
  getValue(): string;
  setValue(code: string): void;
  focus(): void;
}

interface Props {
  code: string; // initial code for this problem
  lang: 'cpp' | 'java';
  docKey: string; // changes when another problem (or language) is opened
  diagnostics: Diagnostic[];
  onChange(code: string): void;
  onRun(): void;
  onSubmit(): void;
  breakpoints: number[]; // lines with a breakpoint (the debugger)
  onBreakpoints(lines: number[]): void;
  debugLine: number | null; // the line the debugger is paused on
  readOnly: boolean; // a debug session runs: the lines must stay the lines gdb knows
  onDebugKey(key: DebugKey): void;
}

// IntelliJ's keys: Shift+F9 debug, F9 resume, F8 step over, F7 step into, Shift+F8 step out, Ctrl+F2 stop
export type DebugKey = 'debug' | 'continue' | 'next' | 'step' | 'finish' | 'stop';
export const DEBUG_KEYS: [string, boolean, boolean, DebugKey][] = [ // key, shift, ctrl
  ['F9', true, false, 'debug'], ['F9', false, false, 'continue'], ['F8', false, false, 'next'], ['F7', false, false, 'step'],
  ['F8', true, false, 'finish'], ['F2', false, true, 'stop'],
];

export const Editor = forwardRef<EditorHandle, Props>(function Editor(props, ref) {
  const host = useRef<HTMLDivElement>(null);
  const editor = useRef<monaco.editor.IStandaloneCodeEditor | null>(null);
  const latest = useRef(props);
  latest.current = props;
  const swapping = useRef(false); // a problem switch replaces the text: that is not his typing, so no save
  const bpDecos = useRef<monaco.editor.IEditorDecorationsCollection | null>(null);
  const lineDeco = useRef<monaco.editor.IEditorDecorationsCollection | null>(null);
  const paintBps = (lines: number[]) => bpDecos.current?.set(lines.map((line) => ({
    range: new monaco.Range(line, 1, line, 1),
    options: { glyphMarginClassName: 'bp-glyph', glyphMarginHoverMessage: { value: 'Breakpoint: click to remove' }, stickiness: monaco.editor.TrackedRangeStickiness.NeverGrowsWhenTypingAtEdges },
  })));
  const bpLines = () => [...new Set((bpDecos.current?.getRanges() ?? []).map((r) => r.startLineNumber))].sort((a, b) => a - b);

  useEffect(() => {
    let gone = false;
    // the kit defines the "gym" theme; wait for it so the editor never paints in the default theme first
    void loadMonaco().then(() => {
      if (gone) return;
      const ed = monaco.editor.create(host.current!, {
        value: latest.current.code,
        language: latest.current.lang,
        theme: 'gym',
        automaticLayout: true,
        ...editorPrefs(),
        fontFamily: token('--mono'),
        fontLigatures: false, // <= and == paint as typed
        tabSize: 4,
        minimap: { enabled: true, renderCharacters: false },
        scrollBeyondLastLine: false,
        renderWhitespace: 'none',
        padding: { top: 8 },
        // typing it himself is the point: no suggestions, no inline completions
        quickSuggestions: false,
        suggestOnTriggerCharacters: false,
        wordBasedSuggestions: 'off',
        inlineSuggest: { enabled: false },
        parameterHints: { enabled: false },
        snippetSuggestions: 'none',
        glyphMargin: true, // breakpoints
        readOnly: latest.current.readOnly,
      });
      editor.current = ed;
      bpDecos.current = ed.createDecorationsCollection();
      lineDeco.current = ed.createDecorationsCollection();
      paintBps(latest.current.breakpoints);
      ed.onDidChangeModelContent(() => {
        if (swapping.current) return;
        latest.current.onChange(ed.getValue());
        // breakpoints ride along with their lines as he types; a deleted line takes its breakpoint with it
        const lines = bpLines();
        if (lines.join() !== latest.current.breakpoints.join()) latest.current.onBreakpoints(lines);
      });
      // a click in the gutter (left of the line numbers, or on them) sets or clears a breakpoint
      ed.onMouseDown((e) => {
        const T = monaco.editor.MouseTargetType;
        if ((e.target.type !== T.GUTTER_GLYPH_MARGIN && e.target.type !== T.GUTTER_LINE_NUMBERS) || !e.target.position) return;
        const line = e.target.position.lineNumber;
        const now = latest.current.breakpoints;
        latest.current.onBreakpoints(now.includes(line) ? now.filter((l) => l !== line) : [...now, line].sort((a, b) => a - b));
      });
      for (const [key, shift, ctrl, action] of DEBUG_KEYS) {
        ed.addCommand((shift ? monaco.KeyMod.Shift : 0) | (ctrl ? monaco.KeyMod.CtrlCmd : 0) | monaco.KeyCode[key as 'F9'], () => latest.current.onDebugKey(action));
      }
      ed.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.Enter, () => latest.current.onRun());
      ed.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyMod.Shift | monaco.KeyCode.Enter, () => latest.current.onSubmit());
      // Insert never switches to overwrite: he pressed it by accident and lost the bar cursor. Monaco 0.57 binds nothing to
      // it (its input mode has no setter), and VS Code binds it to overwrite mode, so this keeps a later Monaco the same.
      ed.addCommand(monaco.KeyCode.Insert, () => {});
    });
    const prefs = () => editor.current?.updateOptions(editorPrefs()); // Settings changed the size or the cursor
    addEventListener(EDITOR_PREFS, prefs);
    return () => {
      gone = true;
      removeEventListener(EDITOR_PREFS, prefs);
      editor.current?.dispose();
      editor.current = null;
    };
  }, []);

  // another problem: swap the text without firing a save of the old problem's code
  useEffect(() => {
    const ed = editor.current;
    const model = ed?.getModel();
    if (model) monaco.editor.setModelLanguage(model, props.lang);
    if (!ed || ed.getValue() === props.code) return;
    swapping.current = true;
    ed.setValue(props.code);
    swapping.current = false;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props.docKey]);

  useEffect(() => {
    const model = editor.current?.getModel();
    if (!model) return;
    monaco.editor.setModelMarkers(
      model,
      'g++',
      props.diagnostics
        .filter((d) => d.line >= 1 && d.line <= model.getLineCount())
        .map((d) => ({
          startLineNumber: d.line,
          startColumn: d.col,
          endLineNumber: d.line,
          endColumn: model.getLineMaxColumn(d.line),
          message: d.message,
          severity: d.severity === 'error' ? monaco.MarkerSeverity.Error : monaco.MarkerSeverity.Warning,
        })),
    );
  }, [props.diagnostics]);

  useEffect(() => {
    paintBps(props.breakpoints);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props.breakpoints, props.docKey]);

  useEffect(() => {
    const ed = editor.current;
    const line = props.debugLine;
    lineDeco.current?.set(line ? [{ range: new monaco.Range(line, 1, line, 1), options: { isWholeLine: true, className: 'debug-line', glyphMarginClassName: 'debug-arrow' } }] : []);
    if (ed && line) ed.revealLineInCenterIfOutsideViewport(line);
  }, [props.debugLine]);

  useEffect(() => { editor.current?.updateOptions({ readOnly: props.readOnly }); }, [props.readOnly]);

  useImperativeHandle(ref, () => ({
    getValue: () => editor.current?.getValue() ?? latest.current.code,
    // an edit, not setValue: setValue clears the undo stack, and Ctrl+Z must bring back the code a restore replaced
    setValue: (code) => {
      const ed = editor.current;
      const model = ed?.getModel();
      if (!ed || !model) return;
      ed.pushUndoStop();
      ed.executeEdits('restore', [{ range: model.getFullModelRange(), text: code }]);
      ed.pushUndoStop();
    },
    focus: () => editor.current?.focus(),
  }));

  return <div className="editor-host" ref={host} />;
});
