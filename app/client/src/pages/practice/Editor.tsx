// Monaco, C++ only. No AI completion of any kind: he types the solution himself.
import 'monaco-editor/features/register.all';
import 'monaco-editor/languages/definitions/cpp/register';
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
  docKey: string; // changes when another problem is opened
  diagnostics: Diagnostic[];
  onChange(code: string): void;
  onRun(): void;
  onSubmit(): void;
}

export const Editor = forwardRef<EditorHandle, Props>(function Editor(props, ref) {
  const host = useRef<HTMLDivElement>(null);
  const editor = useRef<monaco.editor.IStandaloneCodeEditor | null>(null);
  const latest = useRef(props);
  latest.current = props;
  const swapping = useRef(false); // a problem switch replaces the text: that is not his typing, so no save

  useEffect(() => {
    let gone = false;
    // the kit defines the "gym" theme; wait for it so the editor never paints in the default theme first
    void loadMonaco().then(() => {
      if (gone) return;
      const ed = monaco.editor.create(host.current!, {
        value: latest.current.code,
        language: 'cpp',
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
      });
      editor.current = ed;
      ed.onDidChangeModelContent(() => { if (!swapping.current) latest.current.onChange(ed.getValue()); });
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
