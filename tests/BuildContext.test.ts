import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { BuildContext } from '../src/BuildContext';
import { AbstractComponent } from '../src/AbstractComponent';
import { parseTemplate } from '../src/utils/parse';
import { resetWarnings } from '../src/internal/messages';
import type { ComponentParams, TNode } from '../src/types';
import { TComponent } from '../src/TComponent';
import { SVG_NAMESPACE_URI, MATHML_NAMESPACE_URI } from '../src/internal/dom';

const HTML_NAMESPACE_URI = 'http://www.w3.org/1999/xhtml';

class DummyOwner extends AbstractComponent {
  element = document.createElement('div');

  handleClick() {}
}

describe('BuildContext - Namespace selection', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it.each([[], [undefined], [null]] as const)(
    'uses default creation APIs for HTML descendants with namespace arguments %j',
    (...args) => {
      const context = new BuildContext(new DummyOwner(), {});
      const create = vi.spyOn(document, 'createElement');
      const createNS = vi.spyOn(document, 'createElementNS');
      const root = context.build(
        {
          t: 'div',
          a: {},
          c: [{ t: 'span', a: {}, c: [{ t: 'b', a: {}, c: [] }] }],
        },
        ...args,
      );

      expect(create.mock.calls).toEqual([['div']]);
      expect(createNS.mock.calls).toEqual([
        [HTML_NAMESPACE_URI, 'span'],
        [HTML_NAMESPACE_URI, 'b'],
      ]);
      expect(
        [root, ...root.querySelectorAll('*')].map((el) => el.namespaceURI),
      ).toEqual([HTML_NAMESPACE_URI, HTML_NAMESPACE_URI, HTML_NAMESPACE_URI]);
    },
  );

  it.each([
    HTML_NAMESPACE_URI,
    SVG_NAMESPACE_URI,
    MATHML_NAMESPACE_URI,
    'urn:custom',
  ])('preserves explicit namespace %s and nested tag inference', (ns) => {
    const context = new BuildContext(new DummyOwner(), {});
    const create = vi.spyOn(document, 'createElement');
    const createNS = vi.spyOn(document, 'createElementNS');
    const root = context.build(
      {
        t: 'root',
        a: {},
        c: [
          { t: 'child', a: {}, c: [] },
          { t: 'svg', a: {}, c: [{ t: 'path', a: {}, c: [] }] },
          { t: 'math', a: {}, c: [{ t: 'mrow', a: {}, c: [] }] },
        ],
      },
      ns,
    );

    expect(create).not.toHaveBeenCalled();
    expect(createNS.mock.calls).toEqual([
      [ns, 'root'],
      [ns, 'child'],
      [SVG_NAMESPACE_URI, 'svg'],
      [SVG_NAMESPACE_URI, 'path'],
      [MATHML_NAMESPACE_URI, 'math'],
      [MATHML_NAMESPACE_URI, 'mrow'],
    ]);
    expect(root.namespaceURI).toBe(ns);
    expect(root.firstElementChild?.namespaceURI).toBe(ns);
  });

  it.each([undefined, null])(
    'preserves integration boundary creation APIs with namespace %s',
    (ns) => {
      const context = new BuildContext(new DummyOwner(), {});
      const htmlChild: TNode = {
        t: 'div',
        a: {},
        c: [{ t: 'span', a: {}, c: [] }],
      };
      const boundaries: TNode[] = [
        ...['foreignObject', 'desc', 'title'].map((t) => ({
          t: 'svg',
          a: {},
          c: [{ t, a: {}, c: [htmlChild] }],
        })),
        ...['text/html', 'APPLICATION/XHTML+XML'].map((encoding) => ({
          t: 'math',
          a: {},
          c: [{ t: 'annotation-xml', a: { encoding }, c: [htmlChild] }],
        })),
        ...['mi', 'mo', 'mn', 'ms', 'mtext'].map((t) => ({
          t: 'math',
          a: {},
          c: [
            {
              t,
              a: {},
              c: [
                htmlChild,
                { t: 'mglyph', a: {}, c: [] },
                { t: 'malignmark', a: {}, c: [] },
              ],
            },
          ],
        })),
      ];
      const create = vi.spyOn(document, 'createElement');
      const createNS = vi.spyOn(document, 'createElementNS');

      for (const ast of boundaries) {
        create.mockClear();
        createNS.mockClear();
        const root = context.build(ast, ns);
        expect(create.mock.calls).toEqual([['div'], ['span']]);
        expect(root.querySelector('div')?.namespaceURI).toBe(
          HTML_NAMESPACE_URI,
        );
        expect(root.querySelector('span')?.namespaceURI).toBe(
          HTML_NAMESPACE_URI,
        );
        const exceptions = [...root.querySelectorAll('mglyph, malignmark')];
        const expectedExceptions = ['mi', 'mo', 'mn', 'ms', 'mtext'].includes(
          root.firstElementChild!.localName,
        )
          ? ['mglyph', 'malignmark']
          : [];
        expect(exceptions.map((el) => el.localName)).toEqual(
          expectedExceptions,
        );
        for (const exception of exceptions) {
          expect(exception.namespaceURI).toBe(MATHML_NAMESPACE_URI);
          expect(createNS).toHaveBeenCalledWith(
            MATHML_NAMESPACE_URI,
            exception.localName,
          );
        }
      }
    },
  );

  it.each([undefined, null])(
    'preserves native template content and nested namespaces with namespace %s',
    (ns) => {
      const context = new BuildContext(new DummyOwner(), {});
      const template = context.build(
        {
          t: 'template',
          a: {},
          c: [
            'Before',
            { t: 'span', a: {}, c: ['HTML'] },
            {
              t: 'svg',
              a: {},
              c: [
                {
                  t: 'foreignObject',
                  a: {},
                  c: [{ t: 'math', a: {}, c: [{ t: 'mrow', a: {}, c: [] }] }],
                },
              ],
            },
          ],
        },
        ns,
      ) as HTMLTemplateElement;

      expect(template.childNodes).toHaveLength(0);
      expect(template.content.childNodes).toHaveLength(3);
      expect(template.content.textContent).toBe('BeforeHTML');
      expect(template.content.querySelector('span')?.namespaceURI).toBe(
        HTML_NAMESPACE_URI,
      );
      expect(template.content.querySelector('svg')?.namespaceURI).toBe(
        SVG_NAMESPACE_URI,
      );
      expect(template.content.querySelector('math')?.namespaceURI).toBe(
        MATHML_NAMESPACE_URI,
      );
      expect(template.content.querySelector('mrow')?.namespaceURI).toBe(
        MATHML_NAMESPACE_URI,
      );
    },
  );

  it.each([undefined, null])(
    'forwards the third argument signal to events and custom children with namespace %s',
    (ns) => {
      const owner = new DummyOwner();
      const context = new BuildContext(owner, { child: DummyOwner });
      const controller = new AbortController();
      const click = vi.spyOn(owner, 'handleClick');
      const root = context.build(
        {
          t: 'button',
          a: { onclick: 'handleClick' },
          c: [
            { t: 'button', a: { onclick: 'handleClick' }, c: [] },
            { t: 'child', a: { id: 'child' }, c: [] },
          ],
        },
        ns,
        controller.signal,
      ) as HTMLButtonElement;
      const nested = root.firstElementChild as HTMLButtonElement;
      const child = context.idMap.child as DummyOwner;

      expect(child.parent).toBe(owner);
      expect(child.signal.aborted).toBe(false);
      root.click();
      nested.click();
      expect(click).toHaveBeenCalledTimes(3);
      controller.abort();
      root.click();
      nested.click();
      expect(click).toHaveBeenCalledTimes(3);
      expect(child.signal.aborted).toBe(true);
      expect(owner.signal.aborted).toBe(false);
      owner.destroy();
    },
  );

  it.each([
    {
      ns: undefined,
      expectedCreate: [],
      expectedCreateNS: [
        ['urn:custom', 'child'],
        ['urn:custom', 'grandchild'],
      ],
      expectedNamespace: 'urn:custom',
    },
    {
      ns: null,
      expectedCreate: [['child'], ['grandchild']],
      expectedCreateNS: [],
      expectedNamespace: HTML_NAMESPACE_URI,
    },
  ])(
    'preserves appendChildren namespace propagation for $ns',
    ({ ns, expectedCreate, expectedCreateNS, expectedNamespace }) => {
      const context = new BuildContext(new DummyOwner(), {});
      const parent = document.createElementNS('urn:custom', 'parent');
      const create = vi.spyOn(document, 'createElement');
      const createNS = vi.spyOn(document, 'createElementNS');
      context.appendChildren(
        parent,
        [{ t: 'child', a: {}, c: [{ t: 'grandchild', a: {}, c: [] }] }],
        ns,
      );

      expect(create.mock.calls).toEqual(expectedCreate);
      expect(createNS.mock.calls).toEqual(expectedCreateNS);
      expect(parent.firstElementChild?.namespaceURI).toBe(expectedNamespace);
    },
  );
});

describe('BuildContext - DOM Building & ID Resolution', () => {
  it('retains distinct IDs across repeated builds after DOM removal', () => {
    const owner = new DummyOwner();
    const context = new BuildContext(owner, {});
    const targets = ['first', 'second', 'third'].map((id) => {
      const target = context.build({ t: 'span', a: { id }, c: [] });
      owner.element.append(target);
      target.remove();
      return target;
    });

    owner.destroy();

    expect(Object.keys(context.idMap)).toEqual(['first', 'second', 'third']);
    expect(Object.values(context.idMap)).toEqual(targets);
    expect(owner.element.children).toHaveLength(0);
  });

  it('keeps the first child registration when its ID is rebuilt after destruction', () => {
    resetWarnings();
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      const owner = new DummyOwner();
      const context = new BuildContext(owner, { child: TComponent });
      const template = parseTemplate(
        '<div><child id="reused-child"></child></div>',
      );
      const firstRoot = context.build(template);
      const firstChild = context.idMap['reused-child'] as TComponent;
      firstChild.destroy();
      expect(firstRoot.children).toHaveLength(0);

      const secondRoot = context.build(template);
      const secondChild = TComponent.from(secondRoot.firstElementChild);

      expect(secondChild).toBeInstanceOf(TComponent);
      expect(secondChild).not.toBe(firstChild);
      expect(context.idMap['reused-child']).toBe(firstChild);
      expect(firstChild.signal.aborted).toBe(true);
      expect(secondChild?.signal.aborted).toBe(false);
      expect(warnSpy).toHaveBeenCalledExactlyOnceWith(
        '[TComponent] Duplicate id "reused-child" found in template. Only the first instance will be mapped.',
      );
      owner.destroy();
    } finally {
      warnSpy.mockRestore();
      resetWarnings();
    }
  });

  it('resolves page links and SVG use references with distinct IDs per instance', () => {
    class Links extends TComponent {
      static template = `
        <div>
          <a href="#section">Go</a>
          <label for="section">Section</label>
          <section id="section">Target</section>
          <svg>
            <defs><path id="shape" d="M0 0 L10 10"></path></defs>
            <use href="#shape"></use>
            <use xlink:href="#shape"></use>
          </svg>
        </div>
      `;
    }
    const first = new Links();
    const second = new Links();
    for (const links of [first, second]) {
      document.body.append(links.element);
      try {
        const section = links.getById('section', HTMLElement);
        const shape = links.getById('shape', SVGElement);
        expect(section.id).not.toBe('');
        expect(shape.id).not.toBe('');
        expect(links.element.querySelector('a')!.getAttribute('href')).toBe(
          `#${section.id}`,
        );
        expect(links.element.querySelector('label')!.htmlFor).toBe(section.id);
        expect(links.element.querySelector('use')!.getAttribute('href')).toBe(
          `#${shape.id}`,
        );
        expect(
          links.element
            .querySelectorAll('use')[1]!
            .getAttributeNS('http://www.w3.org/1999/xlink', 'href'),
        ).toBe(`#${shape.id}`);
        expect(document.getElementById(section.id)).toBe(section);
        expect(document.getElementById(shape.id)).toBe(shape);
        expect(links.context.idReferenceMap).toHaveLength(0);
      } finally {
        links.element.remove();
      }
    }
    expect(first.getById('section', HTMLElement).id).not.toBe(
      second.getById('section', HTMLElement).id,
    );
    expect(first.getById('shape', SVGElement).id).not.toBe(
      second.getById('shape', SVGElement).id,
    );
  });

  it.each(['href', 'xlink:href'])(
    'preserves nonlocal and unresolved %s values',
    (name) => {
      const context = new BuildContext(new DummyOwner(), {});
      const values = [
        'https://example.com/page#target',
        '/page#target',
        'other.svg#target',
        '#missing',
        '#',
        '',
        '  #missing  ',
      ];
      const root = context.build({
        t: 'svg',
        a: {},
        c: [
          ...values.map((value) => ({ t: 'use', a: { [name]: value }, c: [] })),
          { t: 'path', a: { id: 'target' }, c: [] },
        ],
      });
      context.resolveIdReferences();
      expect(
        Array.from(root.querySelectorAll('use'), (el) => el.getAttribute(name)),
      ).toEqual(values);
      for (const el of root.querySelectorAll('use')) {
        expect(el.getAttributeNode(name)?.namespaceURI).toBe(
          name === 'xlink:href' ? 'http://www.w3.org/1999/xlink' : null,
        );
        expect(
          el.getAttributeNS(
            name === 'xlink:href' ? 'http://www.w3.org/1999/xlink' : null,
            'href',
          ),
        ).toBe(el.getAttribute(name));
      }
      expect(root.querySelector('path')!.id).toBe('');
    },
  );

  it.each([
    'fill',
    'stroke',
    'filter',
    'clip-path',
    'mask',
    'marker',
    'marker-start',
    'marker-mid',
    'marker-end',
  ])(
    'resolves local SVG %s URLs while preserving syntax and other values',
    (name) => {
      const context = new BuildContext(new DummyOwner(), {});
      const value = `url(#paint) url( '#paint' ) URL( "#paint" ) red url(#missing) url(other.svg#paint)`;
      const root = context.build({
        t: 'svg',
        a: {},
        c: [
          { t: 'path', a: { [name]: value }, c: [] },
          {
            t: 'defs',
            a: {},
            c: [{ t: 'linearGradient', a: { id: 'paint' }, c: [] }],
          },
        ],
      });
      context.resolveIdReferences();
      const paint = context.idMap.paint as Element;
      expect(paint.id).not.toBe('');
      expect(root.querySelector('path')!.getAttribute(name)).toBe(
        `url(#${paint.id}) url( '#${paint.id}' ) URL( "#${paint.id}" ) red url(#missing) url(other.svg#paint)`,
      );
    },
  );

  it('keeps unsupported URL values and CSS intact without generating target IDs', () => {
    const context = new BuildContext(new DummyOwner(), {});
    const root = context.build(
      parseTemplate(`
      <div fill="url(#paint)">
        <svg>
          <defs><path id="paint"></path></defs>
          <path fill="url('#paint&quot;)" stroke="url()" filter="url(#missing)" style="fill: url(#paint)"></path>
          <style>path { fill: url(#paint); }</style>
        </svg>
      </div>
    `),
    );
    context.resolveIdReferences();
    const path = root.querySelectorAll('path')[1]!;
    expect(root.getAttribute('fill')).toBe('url(#paint)');
    expect(path.getAttribute('fill')).toBe(`url('#paint")`);
    expect(path.getAttribute('stroke')).toBe('url()');
    expect(path.getAttribute('filter')).toBe('url(#missing)');
    expect(path.getAttribute('style')).toBe('fill: url(#paint)');
    expect(root.querySelector('style')!.textContent).toBe(
      'path { fill: url(#paint); }',
    );
    expect((context.idMap.paint as Element).id).toBe('');
  });

  it('preserves fragment references to custom components and uses the first duplicate native ID', () => {
    const context = new BuildContext(new DummyOwner(), {});
    context.idMap.child = new DummyOwner();
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const root = context.build(
      parseTemplate(`
      <div><a href="#child">Child</a><a href="  #target  ">Target</a>
      <section id="target"></section><section id="target"></section></div>
    `),
    );
    context.resolveIdReferences();
    const sections = root.querySelectorAll('section');
    expect(root.querySelector('a')!.getAttribute('href')).toBe('#child');
    expect(sections[0]!.id).not.toBe('');
    expect(sections[1]!.id).toBe('');
    expect(root.querySelectorAll('a')[1]!.getAttribute('href')).toBe(
      `  #${sections[0]!.id}  `,
    );
  });

  it('appends native template children to content when building or adding children', () => {
    const context = new BuildContext(new DummyOwner(), {});
    const template = context.build({
      t: 'template',
      a: { class: 'row-template' },
      c: ['Before', { t: 'span', a: {}, c: ['Row'] }],
    }) as HTMLTemplateElement;
    context.appendChildren(template, ['After']);

    expect(template).toBeInstanceOf(HTMLTemplateElement);
    expect(template.className).toBe('row-template');
    expect(template.childNodes).toHaveLength(0);
    expect(template.content.childNodes).toHaveLength(3);
    expect(template.content.textContent).toBe('BeforeRowAfter');
    expect(template.content.querySelector('span')?.namespaceURI).toBe(
      'http://www.w3.org/1999/xhtml',
    );
  });

  it('keeps ordinary children for a template tag in a non-HTML namespace', () => {
    const context = new BuildContext(new DummyOwner(), {});
    const template = context.build(
      { t: 'template', a: {}, c: [{ t: 'child', a: {}, c: ['Row'] }] },
      'urn:custom',
    );

    expect(template).not.toBeInstanceOf(HTMLTemplateElement);
    expect(template.firstElementChild?.namespaceURI).toBe('urn:custom');
    expect(template.textContent).toBe('Row');
  });

  beforeEach(() => {
    resetWarnings();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it.each(['toString', 'constructor', '__proto__'])(
    'resolves references to registered ID "%s" and preserves unregistered references',
    (id) => {
      const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
      const context = new BuildContext(new DummyOwner(), {});
      const ast = parseTemplate(`
        <div>
          <label for="${id}" aria-labelledby="${id} unknown-id">Name</label>
          <input id="${id}" />
        </div>
      `);
      const root = context.build(ast);
      context.resolveIdReferences();

      const label = root.querySelector('label')!;
      const input = root.querySelector('input')!;
      expect(input.id).not.toBe('');
      expect(label.htmlFor).toBe(input.id);
      expect(label.getAttribute('aria-labelledby')).toBe(
        `${input.id} unknown-id`,
      );
      expect(context.idMap[id]).toBe(input);
      expect(warnSpy).not.toHaveBeenCalled();

      const emptyContext = new BuildContext(new DummyOwner(), {});
      const unresolved = emptyContext.build(
        parseTemplate(`<label for="${id}">Name</label>`),
      );
      emptyContext.resolveIdReferences();
      expect(unresolved.getAttribute('for')).toBe(id);
    },
  );

  it('builds elements and resolves id reference attributes (for, aria-*) with UUIDs', () => {
    const owner = new DummyOwner();
    const context = new BuildContext(owner, {});

    const ast = parseTemplate(`
      <div>
        <label for="input-1" id="label-1">Name</label>
        <input id="input-1" aria-labelledby="label-1" type="text" />
      </div>
    `);

    context.build(ast);
    context.resolveIdReferences();

    const label = context.idMap['label-1'] as HTMLLabelElement;
    const input = context.idMap['input-1'] as HTMLInputElement;

    expect(label.id).toMatch(/^uid-|^[0-9a-f-]{36}$/);
    expect(input.id).toMatch(/^uid-|^[0-9a-f-]{36}$/);

    expect(label.getAttribute('for')).toBe(input.id);
    expect(input.getAttribute('aria-labelledby')).toBe(label.id);
  });

  it('resolves multiple space-separated IDs and preserves unresolvable/custom component IDs', () => {
    const owner = new DummyOwner();
    const context = new BuildContext(owner, {});
    const ast = parseTemplate(`
      <div>
        <h1 id="title-1">Title</h1>
        <p id="desc-1">Description</p>
        <div aria-labelledby="  title-1    desc-1   unknown-id  ">Content</div>
      </div>
    `);

    const rootElement = context.build(ast);
    context.resolveIdReferences();

    const h1 = context.idMap['title-1'] as HTMLHeadingElement;
    const p = context.idMap['desc-1'] as HTMLParagraphElement;
    const div = rootElement.querySelector('div')!;

    expect(div.getAttribute('aria-labelledby')).toBe(
      `${h1.id} ${p.id} unknown-id`,
    );
  });
});

describe('BuildContext - Event Binding', () => {
  it('binds events to the owner component methods successfully', () => {
    const owner = new DummyOwner();
    const context = new BuildContext(owner, {});
    const ast = parseTemplate(`<button onclick="handleClick">Click</button>`);

    const clickSpy = vi.spyOn(owner, 'handleClick');

    const button = context.build(ast) as HTMLButtonElement;
    button.click();

    expect(clickSpy).toHaveBeenCalledTimes(1);
  });

  it('throws SecurityError for invalid or malicious event handler syntaxes', () => {
    const owner = new DummyOwner();
    const context = new BuildContext(owner, {});

    const maliciousAst1 = parseTemplate(
      `<button onclick="alert('XSS')">Invalid</button>`,
    );
    const maliciousAst2 = parseTemplate(
      `<button onclick="console.log(event)">Invalid</button>`,
    );
    const forbiddenAst1 = parseTemplate(
      `<button onclick="constructor">Forbidden</button>`,
    );

    expect(() => context.build(maliciousAst1)).toThrow(
      /SecurityError: Invalid event handler signature/,
    );
    expect(() => context.build(maliciousAst2)).toThrow(
      /SecurityError: Invalid event handler signature/,
    );
    expect(() => context.build(forbiddenAst1)).toThrow(
      /SecurityError: Access to "constructor" is forbidden/,
    );
  });
});

describe('BuildContext - Custom Components (uses)', () => {
  it.each(['constructor', 'toString', 'hasOwnProperty'])(
    'builds unregistered %s children as native DOM elements',
    (tag) => {
      const context = new BuildContext(new DummyOwner(), {});
      const root = context.build({
        t: 'div',
        a: {},
        c: [{ t: tag, a: { id: 'child', class: 'native' }, c: ['Content'] }],
      });

      const child = context.idMap.child;
      expect(child).toBeInstanceOf(HTMLElement);
      expect(root.firstElementChild).toBe(child);
      expect(root.firstElementChild!.localName).toBe(tag);
      expect(root.firstElementChild!.className).toBe('native');
      expect(root.firstElementChild!.textContent).toBe('Content');
    },
  );

  it('ignores custom components inherited from the uses dictionary prototype', () => {
    const uses = {};
    Object.setPrototypeOf(uses, { inherited: DummyOwner });
    const context = new BuildContext(new DummyOwner(), uses);
    const root = context.build(
      parseTemplate('<div><inherited id="child">Content</inherited></div>'),
    );

    expect(context.idMap.child).toBeInstanceOf(HTMLElement);
    expect(root.firstElementChild!.localName).toBe('inherited');
    expect(root.firstElementChild!.textContent).toBe('Content');
  });

  it.each(['constructor', 'toString', 'hasOwnProperty'])(
    'instantiates an explicitly registered %s child component',
    (tag) => {
      const owner = new DummyOwner();
      const context = new BuildContext(owner, { [tag]: DummyOwner });
      const root = context.build({
        t: 'div',
        a: {},
        c: [{ t: tag, a: { id: 'child' }, c: [] }],
      });

      const child = context.idMap.child as DummyOwner;
      expect(child).toBeInstanceOf(DummyOwner);
      expect(child.parent).toBe(owner);
      expect(root.firstElementChild).toBe(child.element);
    },
  );

  it('instantiates custom components and registers them in idMap', () => {
    class ChildComp extends AbstractComponent {
      element = document.createElement('span');
      constructor(params: ComponentParams) {
        super(params);
        this.element.className = 'child-span';
      }
    }

    const owner = new DummyOwner();
    const context = new BuildContext(owner, { childcomp: ChildComp });
    const ast = parseTemplate(
      `<div><childcomp id="my-child"></childcomp></div>`,
    );

    const rootElement = context.build(ast);

    const childInstance = context.idMap['my-child'];

    expect(childInstance).toBeInstanceOf(ChildComp);

    expect(rootElement.querySelector('.child-span')).toBeTruthy();
  });
});

describe('BuildContext - Customized Built-in Elements', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it.each([
    { ns: undefined, suffix: 'undef' },
    { ns: null, suffix: 'null' },
    { ns: HTML_NAMESPACE_URI, suffix: 'xhtml' },
  ] as const)(
    'passes "is" creation options for root and descendant HTML elements with namespace $ns',
    ({ ns, suffix }) => {
      const rootIs = `ctx-root-${suffix}`;
      const childIs = `ctx-child-${suffix}`;
      class RootSection extends HTMLElement {}
      class ChildButton extends HTMLButtonElement {}
      customElements.define(rootIs, RootSection, { extends: 'section' });
      customElements.define(childIs, ChildButton, { extends: 'button' });

      const ast = parseTemplate(
        `<section is="${rootIs}"><button is="${childIs}">Go</button></section>`,
      );
      const context = new BuildContext(new DummyOwner(), {});
      const create = vi.spyOn(document, 'createElement');
      const createNS = vi.spyOn(document, 'createElementNS');
      const root = context.build(ast, ns);
      const button = root.firstElementChild!;

      const expectedCreate =
        ns === HTML_NAMESPACE_URI ? [] : [['section', { is: rootIs }]];
      const expectedCreateNS =
        ns === HTML_NAMESPACE_URI
          ? [
              [HTML_NAMESPACE_URI, 'section', { is: rootIs }],
              [HTML_NAMESPACE_URI, 'button', { is: childIs }],
            ]
          : [[HTML_NAMESPACE_URI, 'button', { is: childIs }]];

      expect(create.mock.calls).toEqual(expectedCreate);
      expect(createNS.mock.calls).toEqual(expectedCreateNS);
      expect(root).toBeInstanceOf(RootSection);
      expect(root.getAttribute('is')).toBe(rootIs);
      expect(button).toBeInstanceOf(ChildButton);
      expect(button.getAttribute('is')).toBe(childIs);
      expect(button.textContent).toBe('Go');
    },
  );

  it('instantiates customized built-in elements inside SVG and MathML HTML integration boundaries', () => {
    class BoundaryButton extends HTMLButtonElement {}
    customElements.define('ctx-boundary-btn', BoundaryButton, {
      extends: 'button',
    });

    const context = new BuildContext(new DummyOwner(), {});
    const svgRoot = context.build(
      parseTemplate(
        '<svg><foreignObject><button is="ctx-boundary-btn">SVG</button></foreignObject></svg>',
      ),
    );
    const mathRoot = context.build(
      parseTemplate(
        '<math><mi><button is="ctx-boundary-btn">Math</button></mi></math>',
      ),
    );

    const svgBtn = svgRoot.querySelector('button')!;
    const mathBtn = mathRoot.querySelector('button')!;
    expect(svgBtn).toBeInstanceOf(BoundaryButton);
    expect(svgBtn.namespaceURI).toBe(HTML_NAMESPACE_URI);
    expect(svgBtn.getAttribute('is')).toBe('ctx-boundary-btn');
    expect(mathBtn).toBeInstanceOf(BoundaryButton);
    expect(mathBtn.namespaceURI).toBe(HTML_NAMESPACE_URI);
    expect(mathBtn.getAttribute('is')).toBe('ctx-boundary-btn');
  });

  it('preserves customized built-in elements inside native template content and clones', () => {
    class TemplateButton extends HTMLButtonElement {}
    customElements.define('ctx-template-btn', TemplateButton, {
      extends: 'button',
    });

    const context = new BuildContext(new DummyOwner(), {});
    const template = context.build(
      parseTemplate(
        '<template><button is="ctx-template-btn">Row</button></template>',
      ),
    ) as HTMLTemplateElement;

    const innerButton = template.content.querySelector('button')!;
    expect(innerButton).toBeInstanceOf(TemplateButton);
    expect(innerButton.getAttribute('is')).toBe('ctx-template-btn');

    const clone = document.importNode(template.content, true);
    const clonedButton = clone.querySelector('button')!;
    expect(clonedButton).toBeInstanceOf(TemplateButton);
    expect(clonedButton.getAttribute('is')).toBe('ctx-template-btn');
  });

  it('retains the internal "is" value for deferred custom element upgrades', () => {
    const context = new BuildContext(new DummyOwner(), {});
    const button = context.build(
      parseTemplate('<button is="ctx-deferred-btn">Later</button>'),
    );
    expect(button).toBeInstanceOf(HTMLButtonElement);
    expect(button.getAttribute('is')).toBe('ctx-deferred-btn');

    class DeferredButton extends HTMLButtonElement {}
    customElements.define('ctx-deferred-btn', DeferredButton, {
      extends: 'button',
    });

    document.body.append(button);
    try {
      expect(button).toBeInstanceOf(DeferredButton);
    } finally {
      button.remove();
    }
  });

  it('does not pass "is" creation options for non-HTML namespaces, empty values, or prototype-inherited attributes', () => {
    class InheritedButton extends HTMLButtonElement {}
    customElements.define('ctx-inherited-btn', InheritedButton, {
      extends: 'button',
    });

    const svgAst = parseTemplate(
      '<svg is="ctx-svg"><rect is="ctx-rect"></rect></svg>',
    );
    const emptyIsAst = parseTemplate('<button is="">Empty</button>');
    const context = new BuildContext(new DummyOwner(), {});
    const create = vi.spyOn(document, 'createElement');
    const createNS = vi.spyOn(document, 'createElementNS');

    const svg = context.build(svgAst);
    const customNs = context.build(
      { t: 'button', a: { is: 'ctx-inherited-btn' }, c: [] },
      'urn:custom',
    );
    const emptyIs = context.build(emptyIsAst);
    const inheritedAttrs = Object.create({ is: 'ctx-inherited-btn' }) as Record<
      string,
      string
    >;
    const inherited = context.build({ t: 'button', a: inheritedAttrs, c: [] });

    expect(createNS.mock.calls).toEqual([
      [SVG_NAMESPACE_URI, 'svg'],
      [SVG_NAMESPACE_URI, 'rect'],
      ['urn:custom', 'button'],
    ]);
    expect(create.mock.calls).toEqual([['button'], ['button']]);
    expect(svg.getAttribute('is')).toBe('ctx-svg');
    expect(svg.firstElementChild?.getAttribute('is')).toBe('ctx-rect');
    expect(customNs.namespaceURI).toBe('urn:custom');
    expect(customNs.getAttribute('is')).toBe('ctx-inherited-btn');
    expect(customNs).not.toBeInstanceOf(InheritedButton);
    expect(emptyIs.getAttribute('is')).toBe('');
    expect(inherited).not.toBeInstanceOf(InheritedButton);
    expect(inherited.hasAttribute('is')).toBe(false);
  });
});
