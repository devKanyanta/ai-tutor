import type { BoardItem } from './types';

/** Plain-text version of an item for screen readers. */
export function describe(item: BoardItem): string {
  switch (item.op) {
    case 'write': return item.text;
    case 'math': return `Maths: ${item.latex}`;
    case 'icon': return `Drawing of a ${item.name.replace(/-/g, ' ')}${item.label ? `, labelled ${item.label}` : ''}`;
    case 'draw': return item.shape === 'text' ? item.label : `${item.shape}${item.label ? ` labelled ${item.label}` : ''}`;
    case 'plot': return `Graph of ${item.exprs.join(' and ')}`;
    case 'figure': return `Interactive visual${item.title ? `: ${item.title}` : ''}`;
    default: return '';
  }
}
