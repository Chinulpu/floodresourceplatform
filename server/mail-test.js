// Checks the SMTP settings in .env by sending one real verification-style email.
//
//   npm run mail:test                 → sends to SMTP_USER
//   npm run mail:test -- someone@x.y  → sends to that address
//
// Use it after adding a Gmail App Password to .env, before trying /register.
require('dotenv').config();
const { sendOtpEmail, isMailConfigured } = require('./lib/mailer');

async function main() {
  if (!isMailConfigured()) {
    console.log(
      [
        'Email delivery is NOT configured, so /register shows the code on screen.',
        '',
        'Add these two lines to .env (values from your own Google account):',
        '  SMTP_USER=your.address@gmail.com',
        '  SMTP_PASS=the 16-character App Password',
        '',
        'Google Account → Security → 2-Step Verification → App passwords.',
        'Then run `npm run mail:test` again.',
      ].join('\n'),
    );
    process.exitCode = 1;
    return;
  }

  const to = process.argv[2] || process.env.SMTP_USER;
  process.stdout.write(`Sending a test code to ${to} … `);
  try {
    await sendOtpEmail(to, '123456', 10);
    console.log('sent. Check the inbox (and the spam folder).');
  } catch (error) {
    console.log('failed.');
    console.error(`\n${error.message}\n`);
    console.error(
      'Gmail rejects normal account passwords: SMTP_PASS must be a 16-character App Password,\nand the account needs 2-Step Verification turned on.',
    );
    process.exitCode = 1;
  }
}

main();
