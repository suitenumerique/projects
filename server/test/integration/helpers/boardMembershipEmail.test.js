const { expect } = require('chai');

describe('board sharing email', () => {
  const BOARD_ID = '4300011';
  const USER_ID = '4300002';

  let smtp;
  let originalIsActive;
  let originalGetTransporter;
  let sentEmails;

  beforeEach(() => {
    sentEmails = [];
    ({ smtp } = sails.hooks);
    originalIsActive = smtp.isActive;
    originalGetTransporter = smtp.getTransporter;

    smtp.isActive = () => true;
    smtp.getTransporter = () => ({
      sendMail: async (email) => {
        sentEmails.push(email);
        return { messageId: 'test' };
      },
    });
  });

  afterEach(async () => {
    smtp.isActive = originalIsActive;
    smtp.getTransporter = originalGetTransporter;

    await BoardMembership.destroy({ boardId: BOARD_ID });
  });

  it('escapes the names of the board and of the user sharing it', async () => {
    await sails.helpers.boardMemberships.createOne.with({
      values: {
        board: { id: BOARD_ID, name: '<a href="https://example.net">Board</a>' },
        user: { id: USER_ID, email: 'board-sharing@example.net' },
        role: 'editor',
      },
      project: { id: '4300010' },
      actorUser: { id: '4300001', name: '<i>Actor</i>', email: 'actor@example.net' },
    });

    expect(sentEmails).to.have.lengthOf(1);

    const [{ subject, html }] = sentEmails;
    expect(subject).to.equal('Nouveau tableau partagé : <a href="https://example.net">Board</a>');
    expect(html).to.include(
      '<strong>&lt;a href=&quot;https://example.net&quot;&gt;Board&lt;/a&gt;</strong>',
    );
    expect(html).to.include('<strong>&lt;i&gt;Actor&lt;/i&gt; (actor@example.net)</strong>');
    expect(html).to.not.include('<a href="https://example.net">');
    expect(html).to.not.include('<i>Actor</i>');
  });
});
