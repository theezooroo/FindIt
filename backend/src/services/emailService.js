import nodemailer from 'nodemailer';
import {
  getActiveEmailProvider,
  getRequiredBrevoConfig,
  getRequiredSmtpConfig,
} from '../config/env.js';

let cachedTransporter = null;

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function createEmailError(code, message) {
  const err = new Error(message);
  err.code = code;
  err.statusCode = 503;
  return err;
}

function getTransporter() {
  if (cachedTransporter) {
    return cachedTransporter;
  }

  const smtp = getRequiredSmtpConfig();
  cachedTransporter = nodemailer.createTransport({
    host: smtp.host,
    port: smtp.port,
    secure: smtp.secure,
    auth: {
      user: smtp.user,
      pass: smtp.pass,
    },
    connectionTimeout: 10000,
    greetingTimeout: 10000,
    socketTimeout: 15000,
  });

  return cachedTransporter;
}

async function sendViaBrevo({ to, toName, subject, text, html }) {
  const { apiKey, apiUrl, timeoutMs, sender } = getRequiredBrevoConfig();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  let response;
  try {
    response = await fetch(apiUrl, {
      method: 'POST',
      headers: {
        accept: 'application/json',
        'content-type': 'application/json',
        'api-key': apiKey,
      },
      body: JSON.stringify({
        sender,
        to: [toName ? { email: to, name: toName } : { email: to }],
        subject,
        htmlContent: html,
        textContent: text,
      }),
      signal: controller.signal,
    });
  } catch (error) {
    if (error?.name === 'AbortError') {
      throw createEmailError('BREVO_TIMEOUT', 'Email delivery timed out. Please try again shortly.');
    }
    throw createEmailError(
      'BREVO_NETWORK_ERROR',
      'Unable to reach the email delivery service. Please try again shortly.'
    );
  } finally {
    clearTimeout(timer);
  }

  if (response.ok) {
    return;
  }

  // Classify strictly by HTTP status — never log or echo API keys, OTPs, or raw provider payloads.
  if (response.status === 429 || response.status === 402) {
    throw createEmailError(
      'BREVO_QUOTA_EXCEEDED',
      'Email delivery quota reached. Please try again later.'
    );
  }
  if (response.status === 401 || response.status === 403) {
    throw createEmailError(
      'BREVO_AUTH_FAILED',
      'Email delivery authentication failed.'
    );
  }
  if (response.status >= 500) {
    throw createEmailError(
      'BREVO_PROVIDER_ERROR',
      'Email delivery service is temporarily unavailable. Please try again shortly.'
    );
  }

  throw createEmailError(
    'BREVO_REQUEST_FAILED',
    'Email delivery request was rejected. Please try again shortly.'
  );
}

async function dispatchEmail({ to, toName, subject, text, html }) {
  const provider = getActiveEmailProvider();

  if (provider === 'brevo') {
    await sendViaBrevo({ to, toName, subject, text, html });
    return;
  }

  if (provider === 'smtp') {
    const { mailFrom } = getRequiredSmtpConfig();
    const transporter = getTransporter();
    await transporter.sendMail({
      from: mailFrom,
      to,
      subject,
      text,
      html,
    });
    return;
  }

  throw createEmailError('EMAIL_PROVIDER_INVALID', 'Unsupported email provider configuration.');
}

function renderEmailShell({ title, previewText, contentHtml }) {
  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width,initial-scale=1" />
    <title>${escapeHtml(title)}</title>
  </head>
  <body style="margin:0;padding:0;background-color:#f8fafc;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:#0f172a;">
    <span style="display:none;max-height:0;overflow:hidden;opacity:0;">${escapeHtml(previewText)}</span>
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="padding:32px 16px;">
      <tr>
        <td align="center">
          <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:520px;background-color:#ffffff;border:1px solid #e2e8f0;border-radius:16px;overflow:hidden;">
            <tr>
              <td style="padding:24px 28px;background-color:#4f46e5;color:#ffffff;">
                <span style="font-size:20px;font-weight:700;letter-spacing:-0.02em;">FindIt</span>
                <div style="margin-top:4px;font-size:12px;color:#e0e7ff;">Lost something? Let&apos;s find it.</div>
              </td>
            </tr>
            <tr>
              <td style="padding:28px;">
                ${contentHtml}
              </td>
            </tr>
            <tr>
              <td style="padding:18px 28px;background-color:#f8fafc;border-top:1px solid #e2e8f0;font-size:12px;color:#64748b;line-height:1.5;">
                If you didn&apos;t request this email, you can safely ignore it. Never share verification codes or reset links with anyone.
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>`;
}

export async function verifyEmailTransport() {
  const provider = getActiveEmailProvider();
  if (provider === 'brevo') {
    getRequiredBrevoConfig();
    return true;
  }
  if (provider === 'smtp') {
    const transporter = getTransporter();
    await transporter.verify();
    return true;
  }
  throw createEmailError('EMAIL_PROVIDER_INVALID', 'Unsupported email provider configuration.');
}

export async function sendRegistrationOtpEmail({
  to,
  name,
  otp,
  expiresInMinutes = 5,
}) {
  const safeName = escapeHtml(name);
  const safeOtp = escapeHtml(otp);

  const html = renderEmailShell({
    title: 'Verify your FindIt email',
    previewText: 'Your 6-digit FindIt verification code',
    contentHtml: `
      <h1 style="margin:0 0 12px;font-size:20px;font-weight:700;color:#0f172a;">Verify your email address</h1>
      <p style="margin:0 0 20px;font-size:14px;line-height:1.6;color:#475569;">
        Hi ${safeName}, use the 6-digit code below to finish creating your FindIt account.
      </p>
      <div style="margin:0 0 20px;padding:18px;border-radius:12px;background-color:#f1f5f9;border:1px solid #e2e8f0;text-align:center;">
        <span style="font-size:32px;font-weight:700;letter-spacing:0.28em;color:#4f46e5;font-family:'Courier New',monospace;">${safeOtp}</span>
      </div>
      <p style="margin:0;font-size:13px;line-height:1.6;color:#64748b;">
        This code expires in <strong>${expiresInMinutes} minutes</strong> and can only be used once.
      </p>
    `,
  });

  const text = [
    `Hi ${name},`,
    '',
    'Use the 6-digit code below to finish creating your FindIt account:',
    '',
    otp,
    '',
    `This code expires in ${expiresInMinutes} minutes and can only be used once.`,
    "If you didn't request this email, you can safely ignore it.",
  ].join('\n');

  await dispatchEmail({
    to,
    toName: name,
    subject: 'Your FindIt verification code',
    text,
    html,
  });
}

export async function sendPasswordResetEmail({
  to,
  name,
  resetUrl,
  expiresInMinutes = 15,
}) {
  const safeName = escapeHtml(name);
  const safeUrl = escapeHtml(resetUrl);

  const html = renderEmailShell({
    title: 'Reset your FindIt password',
    previewText: 'Instructions to reset your FindIt password',
    contentHtml: `
      <h1 style="margin:0 0 12px;font-size:20px;font-weight:700;color:#0f172a;">Reset your password</h1>
      <p style="margin:0 0 20px;font-size:14px;line-height:1.6;color:#475569;">
        Hi ${safeName}, we received a request to reset your FindIt password. Click the button below to choose a new password.
      </p>
      <div style="margin:0 0 22px;text-align:center;">
        <a href="${safeUrl}" style="display:inline-block;padding:12px 24px;border-radius:10px;background-color:#4f46e5;color:#ffffff;font-size:14px;font-weight:600;text-decoration:none;">
          Reset Password
        </a>
      </div>
      <p style="margin:0 0 10px;font-size:13px;line-height:1.6;color:#64748b;">
        This link expires in <strong>${expiresInMinutes} minutes</strong> and can only be used once.
      </p>
      <p style="margin:0;font-size:12px;line-height:1.5;color:#64748b;word-break:break-all;">
        If the button does not work, copy and paste this link:<br />
        <a href="${safeUrl}" style="color:#4f46e5;">${safeUrl}</a>
      </p>
    `,
  });

  const text = [
    `Hi ${name},`,
    '',
    'We received a request to reset your FindIt password.',
    `Open this link within ${expiresInMinutes} minutes to set a new password:`,
    '',
    resetUrl,
    '',
    "If you didn't request this, you can safely ignore this email.",
  ].join('\n');

  await dispatchEmail({
    to,
    toName: name,
    subject: 'Reset your FindIt password',
    text,
    html,
  });
}

export async function sendPasswordChangedEmail({ to, name }) {
  const safeName = escapeHtml(name);
  const changedAt = new Date().toUTCString();

  const html = renderEmailShell({
    title: 'Your FindIt password was changed',
    previewText: 'Security confirmation for your FindIt account',
    contentHtml: `
      <h1 style="margin:0 0 12px;font-size:20px;font-weight:700;color:#0f172a;">Password changed</h1>
      <p style="margin:0 0 16px;font-size:14px;line-height:1.6;color:#475569;">
        Hi ${safeName}, this confirms that your FindIt account password was changed on <strong>${escapeHtml(changedAt)}</strong>.
      </p>
      <p style="margin:0;font-size:13px;line-height:1.6;color:#64748b;">
        All previous sessions have been signed out for your protection. If you did not make this change, reset your password immediately.
      </p>
    `,
  });

  const text = [
    `Hi ${name},`,
    '',
    `This confirms that your FindIt account password was changed on ${changedAt}.`,
    'All previous sessions have been signed out for your protection.',
    'If you did not make this change, reset your password immediately.',
  ].join('\n');

  await dispatchEmail({
    to,
    toName: name,
    subject: 'Your FindIt password was changed',
    text,
    html,
  });
}
