// A drawing the coach wrote (a ```visual block in a gym markdown file), drawn through OpenUI's renderer
// (@openuidev/react-lang, MIT) with the gym's own parts. <Markdown> loads this module the first time a page has a
// drawing, so every page without one pays nothing for it.
// A drawing either draws whole or not at all: the check the coach runs (`gym check-visual`) is the check run here, and
// what fails it shows its source under the reason. Half a picture would teach him something wrong.
import '../../../../shared/zod-csp'; // first: see that file
import { Renderer, createLibrary, defineComponent } from '@openuidev/react-lang';
import { useEffect, useMemo, useState } from 'react';
import { ROOT, SPECS, type Props, checkVisual } from '../../../../shared/visual';
import { api } from '../../api';
import { Button } from '../Button';
import { BotMessageSquare, ChevronRight, CircleAlert } from '../icons';
import { toast } from '../toast';
import { VIEWS } from './parts';
import '../../styles/visual.css';

const library = createLibrary({
  root: ROOT,
  components: SPECS.map((s) => defineComponent({ name: s.name, description: s.description, props: s.props, component: VIEWS[s.name as keyof Props] as never })),
});

/** Types a line into the coach's chat as his own message, and brings the coach's tab forward (the dock listens). */
function askCoach(text: string) {
  return api('POST', 'coach/ask', { text }).then(
    () => { dispatchEvent(new Event('gym-asked-coach')); },
    (e) => { toast({ tone: 'error', message: `The coach did not get it: ${e.message}` }); },
  );
}

/** Draws `source`, or says that it cannot be drawn. (<Markdown> hides the block's own source either way.) */
export default function VisualBlock({ source }: { source: string; host: HTMLElement }) {
  const problems = useMemo(() => checkVisual(source), [source]);
  const [broke, setBroke] = useState<string | null>(null); // a part that threw while drawing
  useEffect(() => setBroke(null), [source]);
  const bad = problems[0] ?? broke;
  if (bad) {
    return (
      // the mistake is the coach's to fix, not his to read: one line and the way out, the rest folded
      <div className="vis-broken" role="alert">
        <div className="vis-broken-head"><CircleAlert aria-hidden="true" /><b>The coach drew this one wrong</b></div>
        <Button size="sm" icon={BotMessageSquare} onClick={() => void askCoach(`A drawing of yours does not draw: ${bad} Find it with gym check-visual and fix it.`)}>Ask the coach to fix it</Button>
        <details className="vis-broken-why">
          <summary><ChevronRight className="fold-arrow" aria-hidden="true" />What the coach wrote</summary>
          <div className="vis-broken-reason">{bad.replace(/`/g, '')}</div>
          <div className="vis-broken-source">{source.trim()}</div>
        </details>
      </div>
    );
  }
  return <Renderer response={source} library={library} onAction={(e) => void askCoach(e.humanFriendlyMessage)} onError={(errors) => { if (errors.length) setBroke(errors[0].message); }} />;
}
