import { describe, it, expect } from 'vitest';
import { render } from '../../src/utils/renderGuide';

const text = node => (typeof node === 'string' ? node
    : Array.isArray(node) ? node.map(text).join('')
        : text(node?.props?.children ?? ''));

describe('the user guide renderer', () => {
    it('keeps a wrapped paragraph and a wrapped bullet whole', () => {
        const out = render('One **bold\nwords** here.\n\n- first\n  continued\n- second\nAfter the list.');
        expect(out.map(e => e.type)).toEqual(['p', 'ul', 'p']);
        expect(text(out[0])).toBe('One bold words here.');
        expect(out[1].props.children.map(text)).toEqual(['first continued', 'second']);
    });
});
