// Turns stored comment text into safe HTML for emails (mentions shown as `@Name`).
// The name is bounded to keep matching linear on texts such as `@[@[@[…`.
const MENTION_TOKEN_REGEX = /@\[([^\]\n]{1,200})\]\(\d+\)/g;

module.exports = {
  inputs: {
    text: {
      type: 'string',
      required: true,
    },
    // Longer texts are cut, with an ellipsis.
    maxLength: {
      type: 'number',
    },
  },

  sync: true,

  fn(inputs) {
    let text = inputs.text.replace(MENTION_TOKEN_REGEX, '@$1');

    // Cut before escaping, so that neither mention tokens nor HTML entities are split,
    // and never inside a surrogate pair.
    if (inputs.maxLength && text.length > inputs.maxLength) {
      text = `${text.slice(0, inputs.maxLength).replace(/[\uD800-\uDBFF]$/, '')}…`;
    }

    return _.escape(text).replace(/\n/g, '<br>');
  },
};
