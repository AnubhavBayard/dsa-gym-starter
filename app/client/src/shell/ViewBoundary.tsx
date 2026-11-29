// A view that throws while rendering shows this block in its place. Without a boundary React unmounts the whole
// app: the window went black on 2026-11-21 when the Notes page met a value an older build had saved.
import { Component, type ReactNode } from 'react';
import { BlockError, Button } from '../ui';

/** Stored view state (folds, selections, an unsent note draft) is the one cause a reload does not clear. Pane sizes stay. */
const forgetViewState = () => {
  try {
    for (const k of Object.keys(localStorage)) if (!k.startsWith('pane.')) localStorage.removeItem(k);
  } catch {
    /* storage blocked: nothing is stored, so nothing to forget */
  }
  location.reload();
};

export class ViewBoundary extends Component<{ name: string; children: ReactNode }, { error: Error | null }> {
  state: { error: Error | null } = { error: null };
  static getDerivedStateFromError(error: Error) {
    return { error };
  }
  render() {
    const { error } = this.state;
    if (!error) return this.props.children;
    return (
      <div className="pad view-crash">
        <BlockError title={`${this.props.name} hit an error`} detail={<code>{error.message}</code>} onRetry={() => this.setState({ error: null })}
          action={<Button size="sm" tip="Forgets folds, selections and an unsent note draft, then reloads. Pane sizes stay." onClick={forgetViewState}>Reset saved view state</Button>} />
      </div>
    );
  }
}
