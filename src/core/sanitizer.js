import sanitizeHtml from 'sanitize-html';

const ALLOWED_TAGS = [
  'h1',
  'h2',
  'h3',
  'h4',
  'h5',
  'h6',
  'p',
  'div',
  'span',
  'a',
  'img',
  'table',
  'thead',
  'tbody',
  'tfoot',
  'tr',
  'th',
  'td',
  'ul',
  'ol',
  'li',
  'blockquote',
  'pre',
  'code',
  'em',
  'strong',
  'del',
  's',
  'hr',
  'br',
  'sup',
  'sub',
  'details',
  'summary',
  'section',
  'article',
  'figure',
  'figcaption',
];

const ALLOWED_ATTRIBUTES = {
  '*': ['id', 'class', 'title', 'data-*'],
  img: ['src', 'alt', 'width', 'height', 'loading', 'decoding'],
  a: ['href', 'title', 'target', 'rel'],
  code: ['class'],
  pre: ['class'],
  table: ['class'],
  th: ['colspan', 'rowspan'],
  td: ['colspan', 'rowspan'],
};

export function sanitize(htmlString) {
  return sanitizeHtml(htmlString, {
    allowedTags: ALLOWED_TAGS,
    allowedAttributes: ALLOWED_ATTRIBUTES,
    allowedSchemes: ['http', 'https', 'data', 'mailto'],
    allowedSchemesByTag: {
      img: ['http', 'https', 'data'],
      a: ['http', 'https', 'mailto'],
    },
    allowProtocolRelative: false,
    disallowedTagsMode: 'discard',
    parser: {
      lowerCaseTags: true,
      lowerCaseAttributeNames: true,
    },
    transformTags: {
      a: (tagName, attribs) => {
        const out = { ...attribs };
        if (out.target === '_blank') {
          out.rel = 'noopener noreferrer';
        }
        return { tagName, attribs: out };
      },
    },
  });
}
