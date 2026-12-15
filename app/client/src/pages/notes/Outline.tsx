// The same tree as a foldable document: headings in order, an open heading shows its note under it.
// Shares fold state, selection and search with the graph.
import { Markdown } from '../../ui';
import { ChevronDown, ChevronRight, Code, FileText, TextAlignStart } from '../../ui/icons';
import { type TNode, hasCode, hasProse } from './tree';

export function Outline({ topics, isOpen, show, selected, onToggle, onSelect }: {
  topics: TNode[]; isOpen(id: string): boolean; show(n: TNode): boolean; selected: string | null;
  onToggle(id: string): void; onSelect(id: string): void;
}) {
  const row = (n: TNode) => {
    const body = n.body.trim();
    const kids = n.children.filter(show);
    const foldable = !!body || kids.length > 0; // saved problems are chips in the Questions body, so unfolding it shows them
    const solved = n.problems.filter((p) => p.status === 'solved').length;
    const open = foldable && isOpen(n.id);
    const H = n.depth === 0 ? 'h2' : 'h3';
    return (
      <div key={n.id} className={`ol-node ol-d${Math.min(n.depth, 3)}`}>
        <H className={`ol-row${n.id === selected ? ' is-selected' : ''}`}>
          <button type="button" className="ol-knob" disabled={!foldable} aria-expanded={foldable ? open : undefined}
            aria-label={`${open ? 'Fold' : 'Unfold'} ${n.title}`} onClick={() => onToggle(n.id)}>
            {open ? <ChevronDown aria-hidden="true" /> : <ChevronRight aria-hidden="true" />}
          </button>
          <button type="button" className="ol-title" data-select={n.id} aria-current={n.id === selected || undefined} onClick={() => onSelect(n.id)}>
            {n.depth === 0 && <FileText aria-hidden="true" />}{n.title}
          </button>
          {n.depth > 0 && hasProse(body) && !n.problems.length && <TextAlignStart className="node-mark" aria-label="has prose" />}
          {n.depth > 0 && hasCode(body) && <Code className="node-mark" aria-label="has code" />}
          {n.problems.length > 0 && <span className="node-fig num" aria-label={`${solved} of ${n.problems.length} saved problems solved`}><i className="glyph glyph-solved" aria-hidden="true" />{solved}/{n.problems.length}</span>}
          {!open && kids.length > 0 && <span className="ol-count num" aria-label={`${kids.length} branches`}>{kids.length}</span>}
        </H>
        {open && (
          <div className="ol-in">
            {body && <Markdown text={body} inlineColors />}
            {kids.map(row)}
          </div>
        )}
      </div>
    );
  };
  return <section className="outline panel" aria-label="Notes outline"><div className="ol-doc">{topics.filter(show).map(row)}</div></section>;
}
