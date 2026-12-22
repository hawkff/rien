const domParser = new DOMParser();

/**
 * Creates a DOM element from an HTML string
 * @param html The HTML string
 * @returns The DOM element
 */
export const ElementFromHtml = (html: string): HTMLElement => {
  return domParser.parseFromString(html, 'text/html').body
    .firstElementChild as HTMLElement;
};
