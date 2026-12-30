const { expect } = require('chai');

const buildTextDiffHtml = (previousText, text) =>
  sails.helpers.utils.buildTextDiffHtml(previousText, text);

// Drops the styles, to compare the structure only.
const buildPlainDiff = (previousText, text) =>
  buildTextDiffHtml(previousText, text).replace(/ style="[^"]*"/g, '');

const words = (count, prefix = 'word') =>
  Array.from({ length: count }, (__, index) => `${prefix}${index}`).join(' ');

const textLength = (html) => _.unescape(html.replace(/<[^>]*>/g, '')).length;

describe('buildTextDiffHtml', () => {
  it('marks added text', () => {
    expect(buildPlainDiff('Call the office', 'Call the town office')).to.equal(
      'Call the <ins>town </ins>office',
    );
  });

  it('marks removed text', () => {
    expect(buildPlainDiff('Call the town office', 'Call the office')).to.equal(
      'Call the <del>town </del>office',
    );
  });

  it('marks replaced text, the removed one first', () => {
    expect(buildPlainDiff('Meet at 14h00, room A', 'Meet at 15h30, room A')).to.equal(
      'Meet at <del>14h00</del><ins>15h30</ins>, room A',
    );
  });

  it('joins replaced words that follow each other', () => {
    expect(buildPlainDiff('The black cat sleeps', 'The white dog sleeps')).to.equal(
      'The <del>black cat</del><ins>white dog</ins> sleeps',
    );
  });

  it('styles changes inline, with removed text struck through', () => {
    const html = buildTextDiffHtml('old', 'new');

    expect(html).to.match(/<del style="[^"]*text-decoration:line-through;[^"]*">old<\/del>/);
    expect(html).to.match(/<ins style="[^"]*text-decoration:underline;[^"]*">new<\/ins>/);
  });

  it('escapes HTML from both texts', () => {
    const html = buildPlainDiff(
      '<b>same</b> <img src=x onerror="alert(1)">',
      '<b>same</b> </ins><script>alert(\'2\')</script> & "co"',
    );

    expect(html.replace(/<\/?(ins|del)>/g, '')).to.not.match(/[<>"']/);
    expect(html.match(/<ins>/g)).to.have.lengthOf(html.match(/<\/ins>/g).length);
    expect(html).to.include('&lt;b&gt;same&lt;/b&gt;');
    expect(html).to.include('script');
    expect(html).to.include('onerror');
  });

  it('keeps line breaks, whatever their style', () => {
    expect(buildPlainDiff('one\r\ntwo', 'one\ntwo\nthree')).to.equal(
      'one<br>two<ins><br>three</ins>',
    );
  });

  it('handles an empty text on either side', () => {
    expect(buildPlainDiff('', 'New text')).to.equal('<ins>New text</ins>');
    expect(buildPlainDiff('Old text', '')).to.equal('<del>Old text</del>');
  });

  it('returns null when there is nothing to show', () => {
    expect(buildTextDiffHtml('', '')).to.equal(null);
    expect(buildTextDiffHtml('one\r\ntwo', 'one\ntwo')).to.equal(null);
  });

  it('collapses long unchanged passages, keeping some context around changes', () => {
    const [before, between, after] = ['before', 'between', 'after'].map((p) => words(200, p));
    const html = buildPlainDiff(
      `${before} old ${between} old ${after}`,
      `${before} new ${between} new ${after}`,
    );
    const change = '<del>old</del><ins>new</ins>';

    expect(html).to.match(/^\[…\] before\d+ /);
    expect(html).to.include(`before199 ${change} between0 `);
    expect(html).to.match(/ between\d+ \[…\] between\d+ /);
    expect(html).to.include(`between199 ${change} after0 `);
    expect(html).to.match(/ after\d+ \[…\]$/);
    expect(textLength(html)).to.be.below(500);
  });

  it('shows short unchanged passages whole', () => {
    const unchanged = words(20);

    expect(buildPlainDiff(`${unchanged} old`, `${unchanged} new`)).to.equal(
      `${unchanged} <del>old</del><ins>new</ins>`,
    );
  });

  it('limits the length shown, without breaking entities or tags', () => {
    const html = buildPlainDiff('', '&'.repeat(10000));

    expect(html).to.equal(`<ins>${'&amp;'.repeat(4000)}</ins>…`);
  });

  it('does not cut emojis in half', () => {
    const html = buildPlainDiff('', `a${'😀'.repeat(5000)}`);

    expect(html.isWellFormed()).to.equal(true);
  });

  it('still shows the new text when a long one is replaced', () => {
    const html = buildPlainDiff(words(2000, 'old'), words(2000, 'new'));

    expect(html).to.match(/^<del>old0 [^<]*<\/del>…<ins>new0 [^<]*<\/ins>…$/);
    expect(textLength(html)).to.be.within(3900, 4002);
  });

  it('limits the size of the HTML when there are many small changes', () => {
    const tasks = (mark) =>
      Array.from({ length: 1500 }, (__, index) => `- [${mark}] ${index}`).join('\n');

    const html = buildTextDiffHtml(tasks('a'), tasks('b'));

    expect(html.length).to.be.within(50000, 60000);
    expect(html.endsWith('…')).to.equal(true);
  });

  it('returns null when the diff takes too long to compute', () => {
    // Shuffled words from a small vocabulary: many possible matches, none obvious.
    let seed = 1;
    const shuffledWords = () =>
      Array.from({ length: 20000 }, () => {
        seed = (seed * 48271) % 2147483647;
        return `word${seed % 200}`;
      }).join(' ');

    expect(buildTextDiffHtml(shuffledWords(), shuffledWords())).to.equal(null);
  });
});
