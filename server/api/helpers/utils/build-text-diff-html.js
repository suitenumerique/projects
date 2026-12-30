const { diffWordsWithSpace } = require('diff');

// Bounds the time actually spent, whereas `maxEditLength` would also reject cheap
// diffs, such as a long text added to an empty one.
const TIMEOUT_MS = 200;

const CONTEXT_LENGTH = 100;
// Shorter unchanged passages are shown whole.
const MAX_UNCHANGED_LENGTH = 300;
// Keeps a long removed passage from hiding what replaces it.
const MAX_REMOVED_LENGTH = 1000;
const MAX_LENGTH = 4000;
// Many small changes add up to a lot of tags, and Gmail clips emails around 100 KB.
const MAX_HTML_LENGTH = 50000;

const INS_STYLE = 'background-color:#d9f5e1;color:#14532d;text-decoration:underline;';
const DEL_STYLE = 'background-color:#fde3e3;color:#8a1c1c;text-decoration:line-through;';

// Both cut at a space when there is one, and never inside a surrogate pair.
const takeStart = (text, length) =>
  text
    .slice(0, length)
    .replace(/[\uD800-\uDBFF]$/, '')
    .replace(/(\s)\S*$/, '$1');

const takeEnd = (text, length) =>
  text
    .slice(-length)
    .replace(/^[\uDC00-\uDFFF]/, '')
    .replace(/^\S*\s/, '');

const isReplacement = ({ removed, added }) => !!removed && !!added;

// Turns the diff parts into passages, either `{ unchanged }` or `{ removed, added }`.
// Replacements only separated by spaces are joined: a rewritten sentence reads better
// as one replacement than word by word.
const buildPassages = (parts) => {
  const passages = [];

  parts.forEach(({ value, added, removed }) => {
    if (!added && !removed) {
      passages.push({ unchanged: value });
      return;
    }

    let passage = _.last(passages);
    if (!passage || !_.isUndefined(passage.unchanged)) {
      passage = { removed: '', added: '' };
      passages.push(passage);
    }

    passage[added ? 'added' : 'removed'] += value;
  });

  return passages.reduce((result, passage) => {
    const [previous, separator] = result.slice(-2);

    if (
      isReplacement(passage) &&
      separator &&
      /^[^\S\n]+$/.test(separator.unchanged) &&
      isReplacement(previous)
    ) {
      result.splice(-2, 2, {
        removed: previous.removed + separator.unchanged + passage.removed,
        added: previous.added + separator.unchanged + passage.added,
      });
    } else {
      result.push(passage);
    }

    return result;
  }, []);
};

const collapseUnchanged = (text, isFirst, isLast) => {
  if (text.length <= MAX_UNCHANGED_LENGTH) {
    return text;
  }

  const start = isFirst ? '' : takeStart(text, CONTEXT_LENGTH);
  const end = isLast ? '' : ` ${takeEnd(text, CONTEXT_LENGTH)}`;

  return `${start}[…]${end}`;
};

const formatText = (text) => _.escape(text).replace(/\n/g, '<br>');

const Formatters = {
  unchanged: formatText,
  removed: (text) => `<del style="${DEL_STYLE}">${formatText(text)}</del>`,
  added: (text) => `<ins style="${INS_STYLE}">${formatText(text)}</ins>`,
};

// Shows the changes between two plain texts as safe HTML for emails. Returns null when
// there is nothing to show, or when the diff takes too long to compute.
module.exports = {
  inputs: {
    // Not required, as Sails rejects empty strings for required inputs.
    previousText: {
      type: 'string',
      defaultsTo: '',
    },
    text: {
      type: 'string',
      defaultsTo: '',
    },
  },

  sync: true,

  fn(inputs) {
    const [previousText, text] = [inputs.previousText, inputs.text].map((value) =>
      value.replace(/\r\n/g, '\n'),
    );

    if (previousText === text) {
      return null;
    }

    const parts = diffWordsWithSpace(previousText, text, { timeout: TIMEOUT_MS });

    if (!parts) {
      return null;
    }

    const passages = buildPassages(parts);

    const segments = passages.flatMap(({ unchanged, removed, added }, index) =>
      _.isUndefined(unchanged)
        ? [
            { type: 'removed', text: removed, maxLength: MAX_REMOVED_LENGTH },
            { type: 'added', text: added, maxLength: Infinity },
          ]
        : {
            type: 'unchanged',
            text: collapseUnchanged(unchanged, index === 0, index === passages.length - 1),
            maxLength: Infinity,
          },
    );

    let html = '';
    let remainingLength = MAX_LENGTH;

    // Texts are cut before being escaped, so that no tag or entity is ever broken.
    _.reject(segments, { text: '' }).every((segment) => {
      if (remainingLength === 0 || html.length > MAX_HTML_LENGTH) {
        html += '…';
        return false;
      }

      const maxLength = Math.min(segment.maxLength, remainingLength);
      const isCut = segment.text.length > maxLength;
      const shownText = isCut ? takeStart(segment.text, maxLength) : segment.text;

      html += Formatters[segment.type](shownText) + (isCut ? '…' : '');
      remainingLength -= shownText.length;

      // A removed passage cut to its own limit does not end the diff.
      return !isCut || maxLength === segment.maxLength;
    });

    return html;
  },
};
