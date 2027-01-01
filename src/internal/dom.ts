import { throwError } from './messages';

export const HTML_NAMESPACE_URI = 'http://www.w3.org/1999/xhtml';
export const SVG_NAMESPACE_URI = 'http://www.w3.org/2000/svg';
export const MATHML_NAMESPACE_URI = 'http://www.w3.org/1998/Math/MathML';

/**
 * Normalizes attribute names where the DOM treats them as ASCII case-insensitive.
 * Preserves case for SVG, MathML, and XML documents.
 */
export function normalizeAttributeName(target: Element, name: string): string {
  return target.namespaceURI === HTML_NAMESPACE_URI &&
    target.ownerDocument.contentType === 'text/html'
    ? name.replace(/[A-Z]/gu, (letter) => letter.toLowerCase())
    : name;
}

/**
 * Sets an attribute, preserving XML namespaces and the XLink namespace for SVG xlink:href.
 */
export function setAttribute(
  target: Element,
  name: string,
  value: string,
): void {
  if (name.startsWith('xml:')) {
    target.setAttributeNS('http://www.w3.org/XML/1998/namespace', name, value);
    // Namespaced assignment does not replace an existing unnamespaced attribute.
    target.removeAttributeNS(null, name);
  } else if (
    name === 'xlink:href' &&
    target.namespaceURI === SVG_NAMESPACE_URI
  ) {
    target.setAttributeNS('http://www.w3.org/1999/xlink', name, value);
  } else {
    target.setAttribute(name, value);
  }
}

/**
 * Resolves a native child's namespace, including HTML integration boundaries.
 *
 * @param target - The parent element, with its attributes already applied.
 * @param tagName - The child's tag name, when resolving MathML text exceptions.
 * @param ns - The inherited namespace; defaults to the target's namespace.
 * @returns The namespace for the child, or null to create an HTML element.
 */
export function getChildNamespace(
  target: Element,
  tagName?: string,
  ns: string | null | undefined = target.namespaceURI,
): string | null | undefined {
  const name = target.localName.toLowerCase();
  if (
    target.namespaceURI === SVG_NAMESPACE_URI &&
    ['foreignobject', 'desc', 'title'].includes(name)
  ) {
    return null;
  }
  if (target.namespaceURI === MATHML_NAMESPACE_URI) {
    if (name === 'annotation-xml') {
      const encoding = target.getAttribute('encoding');
      if (/^(?:text\/html|application\/xhtml\+xml)$/iu.test(encoding ?? '')) {
        return null;
      }
    } else if (['mi', 'mo', 'mn', 'ms', 'mtext'].includes(name)) {
      return tagName === 'mglyph' || tagName === 'malignmark'
        ? MATHML_NAMESPACE_URI
        : null;
    }
  }
  return ns;
}

/**
 * Checks whether the given string is a valid HTML/XML tag name.
 *
 * @param tagName - The tag name to check.
 * @returns True if the tag name is valid.
 */
export function isSafeTagName(tagName: string): boolean {
  return /^[a-zA-Z][a-zA-Z0-9-]*$/u.test(tagName);
}

/**
 * Creates a native DOM element with optional namespace and creation options handling.
 *
 * @param tagName - The tag name of the element to create. Must be a valid HTML/XML tag name.
 * @param ns - Optional namespace URI to use for element creation. If not provided,
 *             the function may infer it based on the tag name (e.g., `svg`, `math`).
 * @param options - Optional element creation options (such as `is` for customized built-in elements).
 *                  Only applied to HTML-namespace elements when a non-empty `is` value is provided.
 *
 * @returns An object containing:
 * - `element`: The created DOM element.
 * - `childNs`: The namespace URI to be used for this element's children.
 */
export function createNativeElement(
  tagName: string,
  ns?: string | null,
  options?: ElementCreationOptions,
): { element: Element; childNs?: string | null } {
  if (!isSafeTagName(tagName)) {
    throwError(`Invalid tag name: ${tagName}`);
  }

  let elementNs = ns;
  if (tagName === 'svg') {
    elementNs = SVG_NAMESPACE_URI;
  } else if (tagName === 'math') {
    elementNs = MATHML_NAMESPACE_URI;
  }

  const creationOptions =
    options?.is && (!elementNs || elementNs === HTML_NAMESPACE_URI)
      ? { is: options.is }
      : undefined;

  let element: Element;
  if (elementNs) {
    element = creationOptions
      ? document.createElementNS(elementNs, tagName, creationOptions)
      : document.createElementNS(elementNs, tagName);
  } else {
    element = creationOptions
      ? document.createElement(tagName, creationOptions)
      : document.createElement(tagName);
  }

  const childNs =
    tagName.toLowerCase() === 'foreignobject' && elementNs === SVG_NAMESPACE_URI
      ? null
      : elementNs;

  return { element, childNs };
}

/**
 * Safely merges a class string into the target element's classList.
 *
 * @param target - The DOM element to apply the classes to.
 * @param classValue - A space-separated string of class names.
 */
export function mergeClass(target: Element, classValue: string): void {
  const classes = classValue.trim().split(/\s+/u).filter(Boolean);
  if (classes.length) {
    target.classList.add(...classes);
  }
}

/**
 * Safely merges an inline style string into the target element's existing styles.
 * Ensures proper semicolon separation.
 *
 * @param target - The DOM element to apply the styles to.
 * @param styleValue - The CSS style string to append.
 */
export function mergeStyle(target: Element, styleValue: string): void {
  const existingStyle = target.getAttribute('style')?.trim() ?? '';
  const appendStyle = styleValue.trim();

  if (!appendStyle) return;

  if (existingStyle) {
    const separator = existingStyle.endsWith(';') ? ' ' : '; ';
    target.setAttribute('style', existingStyle + separator + appendStyle);
  } else {
    target.setAttribute('style', appendStyle);
  }
}

/**
 * Applies a dictionary of attributes to a target DOM element.
 * Intentionally skips 'id' and 'on*' attributes to prevent DOM collisions
 * and unsafe inline event handlers. Routes 'class' and 'style' to their respective merge functions.
 *
 * @param target - The DOM element to receive the attributes.
 * @param attributes - A record of attribute names and values.
 */
export function applyAttributes(
  target: Element,
  attributes: Readonly<Record<string, string>>,
): void {
  for (const [originalName, value] of Object.entries(attributes)) {
    const name = normalizeAttributeName(target, originalName);
    if (name === 'id' || name.startsWith('on')) {
      // Skip specific attributes
      continue;
    }

    if (name === 'class') {
      mergeClass(target, value);
    } else if (name === 'style') {
      mergeStyle(target, value);
    } else {
      setAttribute(target, name, value);
    }
  }
}
