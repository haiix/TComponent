import { describe, it, expect, vi, afterEach } from 'vitest';
import {
  isSafeTagName,
  createNativeElement,
  mergeClass,
  mergeStyle,
  applyAttributes,
  HTML_NAMESPACE_URI,
  SVG_NAMESPACE_URI,
  MATHML_NAMESPACE_URI,
} from '../../src/internal/dom';

describe('isSafeTagName', () => {
  it('returns true for valid tag names', () => {
    expect(isSafeTagName('div')).toBe(true);
    expect(isSafeTagName('custom-element')).toBe(true);
    expect(isSafeTagName('h1')).toBe(true);
  });

  it('returns false for invalid or potentially dangerous tag names', () => {
    expect(isSafeTagName('<script>')).toBe(false);
    expect(isSafeTagName('div onload="alert(1)"')).toBe(false);
    expect(isSafeTagName('123div')).toBe(false); // Cannot start with a number
  });
});

describe('createNativeElement', () => {
  it('creates standard HTML elements without a namespace', () => {
    const { element, childNs } = createNativeElement('div');
    expect(element.namespaceURI).toBe(HTML_NAMESPACE_URI);
    expect(childNs).toBeUndefined();
  });

  it('assigns the correct namespace for SVG elements', () => {
    const { element, childNs } = createNativeElement('svg');
    expect(element.namespaceURI).toBe(SVG_NAMESPACE_URI);
    expect(childNs).toBe(SVG_NAMESPACE_URI); // Children should inherit the SVG namespace
  });

  it('assigns the correct namespace for MathML elements', () => {
    const { element, childNs } = createNativeElement('math');
    expect(element.namespaceURI).toBe(MATHML_NAMESPACE_URI);
    expect(childNs).toBe(MATHML_NAMESPACE_URI);
  });

  it.each(['foreignObject', 'foreignobject'])(
    'resets the child namespace to HTML when creating %s inside SVG',
    (tag) => {
      // Parent namespace is passed down as SVG
      const { element, childNs } = createNativeElement(tag, SVG_NAMESPACE_URI);

      expect(element.namespaceURI).toBe(SVG_NAMESPACE_URI);
      expect(childNs).toBe(null); // Children of foreignObject should revert to HTML
    },
  );

  it('throws an error for invalid tag names', () => {
    expect(() => createNativeElement('<invalid>')).toThrow(
      '[TComponent] Invalid tag name: <invalid>',
    );
  });

  describe('customized built-in elements', () => {
    afterEach(() => {
      vi.restoreAllMocks();
    });

    it.each([undefined, null] as const)(
      'passes the "is" option to createElement when namespace is %s',
      (ns) => {
        const tag = `dom-btn-${ns === null ? 'null' : 'undef'}`;
        class DomButton extends HTMLButtonElement {}
        customElements.define(tag, DomButton, { extends: 'button' });

        const create = vi.spyOn(document, 'createElement');
        const { element, childNs } = createNativeElement('button', ns, {
          is: tag,
        });

        expect(create).toHaveBeenCalledExactlyOnceWith('button', { is: tag });
        expect(element).toBeInstanceOf(DomButton);
        expect(element.namespaceURI).toBe(HTML_NAMESPACE_URI);
        expect(childNs).toBe(ns);
      },
    );

    it('passes the "is" option to createElementNS for the HTML namespace', () => {
      class HtmlNsButton extends HTMLButtonElement {}
      customElements.define('dom-html-ns-btn', HtmlNsButton, {
        extends: 'button',
      });

      const createNS = vi.spyOn(document, 'createElementNS');
      const { element, childNs } = createNativeElement(
        'button',
        HTML_NAMESPACE_URI,
        { is: 'dom-html-ns-btn' },
      );

      expect(createNS).toHaveBeenCalledExactlyOnceWith(
        HTML_NAMESPACE_URI,
        'button',
        { is: 'dom-html-ns-btn' },
      );
      expect(element).toBeInstanceOf(HtmlNsButton);
      expect(childNs).toBe(HTML_NAMESPACE_URI);
    });

    it.each([
      { label: 'undefined options', options: undefined },
      { label: 'empty options object', options: {} },
      { label: 'empty "is" value', options: { is: '' } },
    ])(
      'omits creation options for HTML elements with $label',
      ({ options }) => {
        const create = vi.spyOn(document, 'createElement');
        const createNS = vi.spyOn(document, 'createElementNS');

        createNativeElement('button', undefined, options);
        createNativeElement('button', HTML_NAMESPACE_URI, options);

        expect(create).toHaveBeenCalledExactlyOnceWith('button');
        expect(createNS).toHaveBeenCalledExactlyOnceWith(
          HTML_NAMESPACE_URI,
          'button',
        );
      },
    );

    it.each([
      { tagName: 'rect', ns: SVG_NAMESPACE_URI, expectedNs: SVG_NAMESPACE_URI },
      {
        tagName: 'mrow',
        ns: MATHML_NAMESPACE_URI,
        expectedNs: MATHML_NAMESPACE_URI,
      },
      { tagName: 'button', ns: 'urn:custom', expectedNs: 'urn:custom' },
      { tagName: 'svg', ns: undefined, expectedNs: SVG_NAMESPACE_URI },
      { tagName: 'svg', ns: HTML_NAMESPACE_URI, expectedNs: SVG_NAMESPACE_URI },
      { tagName: 'math', ns: undefined, expectedNs: MATHML_NAMESPACE_URI },
    ])(
      'omits the "is" option for non-HTML element <$tagName> (ns: $ns)',
      ({ tagName, ns, expectedNs }) => {
        const createNS = vi.spyOn(document, 'createElementNS');
        const { element } = createNativeElement(tagName, ns, {
          is: 'non-html-custom',
        });

        expect(createNS).toHaveBeenCalledExactlyOnceWith(expectedNs, tagName);
        expect(element.namespaceURI).toBe(expectedNs);
      },
    );
  });
});

describe('mergeClass', () => {
  it('appends multiple classes and ignores extra spaces', () => {
    const el = document.createElement('div');
    el.className = 'base';
    mergeClass(el, '  extra1   extra2  ');

    expect(el.className).toBe('base extra1 extra2');
  });

  it('does nothing if class value is empty or only contains spaces', () => {
    const el = document.createElement('div');
    el.className = 'base';
    mergeClass(el, '   ');

    expect(el.className).toBe('base');
  });
});

describe('mergeStyle', () => {
  it('merges styles correctly and adds a missing semicolon', () => {
    const el = document.createElement('div');
    el.setAttribute('style', 'color: blue'); // No trailing semicolon
    mergeStyle(el, 'margin: 10px;');

    expect(el.getAttribute('style')).toBe('color: blue; margin: 10px;');
  });

  it('sets style directly if element has no existing style', () => {
    const el = document.createElement('div');
    mergeStyle(el, 'color: red;');

    expect(el.getAttribute('style')).toBe('color: red;');
  });

  it('does nothing if the appended style is empty', () => {
    const el = document.createElement('div');
    el.setAttribute('style', 'color: red;');
    mergeStyle(el, '   ');

    expect(el.getAttribute('style')).toBe('color: red;');
  });
});

describe('applyAttributes', () => {
  it.each([
    SVG_NAMESPACE_URI,
    MATHML_NAMESPACE_URI,
    HTML_NAMESPACE_URI,
    'urn:custom',
  ])(
    'sets xml:* attributes in the XML namespace on elements in "%s"',
    (namespace) => {
      const el = document.createElementNS(namespace, 'text');
      const xmlNS = 'http://www.w3.org/XML/1998/namespace';
      const attributes = {
        'xml:lang': 'ja',
        'xml:space': 'preserve',
        'xml:base': 'images/',
      };
      applyAttributes(el, attributes);

      for (const [name, value] of Object.entries(attributes)) {
        expect(el.getAttributeNode(name)?.namespaceURI).toBe(xmlNS);
        expect(el.getAttributeNode(name)?.localName).toBe(name.slice(4));
        expect(el.getAttributeNS(xmlNS, name.slice(4))).toBe(value);
      }
    },
  );

  it.each(['sprite.svg#icon', '#icon', ''])(
    'sets SVG xlink:href "%s" in the XLink namespace and keeps href separate',
    (value) => {
      const el = document.createElementNS(SVG_NAMESPACE_URI, 'use');
      applyAttributes(el, { 'xlink:href': value, href: 'other.svg#icon' });

      expect(el.getAttributeNS('http://www.w3.org/1999/xlink', 'href')).toBe(
        value,
      );
      expect(el.getAttributeNode('xlink:href')?.namespaceURI).toBe(
        'http://www.w3.org/1999/xlink',
      );
      expect(el.getAttributeNS(null, 'href')).toBe('other.svg#icon');
    },
  );

  it.each([HTML_NAMESPACE_URI, MATHML_NAMESPACE_URI, 'urn:custom'])(
    'keeps xlink:href unnamespaced on elements in "%s"',
    (namespace) => {
      const el = document.createElementNS(namespace, 'use');
      applyAttributes(el, { 'xlink:href': 'sprite.svg#icon' });

      expect(el.getAttribute('xlink:href')).toBe('sprite.svg#icon');
      expect(el.getAttributeNode('xlink:href')?.namespaceURI).toBeNull();
      expect(
        el.getAttributeNS('http://www.w3.org/1999/xlink', 'href'),
      ).toBeNull();
    },
  );

  it.each(['OnClick', 'ONCLICK', 'ID', 'Id'])(
    'skips the HTML attribute "%s" without changing the DOM ID',
    (name) => {
      const el = document.createElement('div');
      el.id = 'original-id';
      applyAttributes(el, Object.freeze({ [name]: 'window.inlineRan = true' }));

      expect(el.id).toBe('original-id');
      expect(el.hasAttribute('onclick')).toBe(false);
    },
  );

  it('merges mixed-case HTML class and style attributes in input order', () => {
    const el = document.createElement('div');
    el.className = 'base';
    el.setAttribute('style', 'color: blue;');
    applyAttributes(el, {
      CLASS: 'first',
      class: 'second',
      STYLE: 'margin: 10px;',
      'DATA-Custom': 'value',
    });

    expect(el.className).toBe('base first second');
    expect(el.getAttribute('style')).toBe('color: blue; margin: 10px;');
    expect(el.getAttribute('data-custom')).toBe('value');
  });

  it.each([SVG_NAMESPACE_URI, MATHML_NAMESPACE_URI])(
    'preserves attribute case in namespace "%s"',
    (namespace) => {
      const el = document.createElementNS(namespace, 'svg');
      applyAttributes(el, { viewBox: '0 0 10 10', 'DATA-Custom': 'value' });

      expect(el.getAttribute('viewBox')).toBe('0 0 10 10');
      expect(el.hasAttribute('viewbox')).toBe(false);
      expect(el.getAttribute('DATA-Custom')).toBe('value');
      expect(el.hasAttribute('data-custom')).toBe(false);
    },
  );

  it('preserves attribute case on XHTML elements in an XML document', () => {
    const xml = document.implementation.createDocument(
      HTML_NAMESPACE_URI,
      'div',
    );
    const el = xml.documentElement;
    applyAttributes(el, { CLASS: 'value' });

    expect(el.getAttribute('CLASS')).toBe('value');
    expect(el.hasAttribute('class')).toBe(false);
  });

  it('applies general attributes and routes class/style to merge functions', () => {
    const el = document.createElement('div');
    applyAttributes(el, {
      class: 'my-class',
      style: 'color: red;',
      'data-custom': '123',
    });

    expect(el.className).toBe('my-class');
    expect(el.getAttribute('style')).toBe('color: red;');
    expect(el.getAttribute('data-custom')).toBe('123');
  });

  it('explicitly skips "id" and "on*" attributes to prevent collisions and unsafe events', () => {
    const el = document.createElement('div');
    el.id = 'original-id';

    applyAttributes(el, {
      id: 'hacked-id',
      onclick: 'alert(1)',
      onmouseover: 'hover()',
      valid: 'yes',
    });

    expect(el.id).toBe('original-id'); // ID is unchanged
    expect(el.hasAttribute('onclick')).toBe(false);
    expect(el.hasAttribute('onmouseover')).toBe(false);
    expect(el.getAttribute('valid')).toBe('yes');
  });
});
