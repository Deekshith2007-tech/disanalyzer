/**
 * SMS / Email Fallback Service
 *
 * Used when push notifications are unavailable. Twilio for SMS,
 * Nodemailer + SendGrid SMTP for email.
 */

const twilio = require('twilio');
const nodemailer = require('nodemailer');

let twilioClient = null;
let emailTransporter = null;

function initTwilio() {
  try {
    const { TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN } = process.env;
    if (TWILIO_ACCOUNT_SID && TWILIO_AUTH_TOKEN) {
      twilioClient = twilio(TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN);
      console.log('[SMS] Twilio initialized');
    } else {
      console.warn('[SMS] Twilio not configured');
    }
  } catch (err) {
    console.warn('[SMS] Twilio init failed:', err.message);
  }
}

function initEmail() {
  try {
    const { SENDGRID_API_KEY, SENDGRID_FROM_EMAIL, SENDGRID_FROM_NAME } = process.env;
    if (SENDGRID_API_KEY) {
      emailTransporter = nodemailer.createTransport({
        host: 'smtp.sendgrid.net',
        port: 587,
        secure: false,
        auth: { user: 'apikey', pass: SENDGRID_API_KEY },
      });
      console.log('[Email] SendGrid transporter initialized');
    } else {
      console.warn('[Email] SendGrid not configured');
    }
  } catch (err) {
    console.warn('[Email] transporter init failed:', err.message);
  }
}

initTwilio();
initEmail();

/** Send SMS fallback for flash alert */
async function sendSMS(to, body) {
  if (!twilioClient) {
    return { success: false, reason: 'twilio_not_configured' };
  }
  try {
    const from = process.env.TWILIO_FROM_NUMBER;
    const message = await twilioClient.messages.create({
      body,
      from,
      to,
    });
    return { success: true, messageId: message.sid };
  } catch (err) {
    console.error('[SMS] send error:', err.message);
    return { success: false, reason: err.message };
  }
}

/** Send email fallback for flash alert */
async function sendEmail(to, subject, html) {
  if (!emailTransporter) {
    return { success: false, reason: 'sendgrid_not_configured' };
  }
  try {
    const info = await emailTransporter.sendMail({
      from: `"${process.env.SENDGRID_FROM_NAME || 'Disanalyzer'}" <${process.env.SENDGRID_FROM_EMAIL}>`,
      to,
      subject,
      html,
    });
    return { success: true, messageId: info.messageId };
  } catch (err) {
    console.error('[Email] send error:', err.message);
    return { success: false, reason: err.message };
  }
}

function escapeHtml(value) {
  return String(value || '').replace(/[&<>"']/g, (character) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  })[character]);
}

function appUrl(path) {
  return `${(process.env.CLIENT_URL || 'http://localhost:5173').replace(/\/+$/, '')}${path}`;
}

async function sendGuardianScheduleEmail(guardian, student, block) {
  if (!guardian.email) return { success: false, reason: 'guardian_email_missing' };
  if (guardian.emailNotificationsEnabled === false) {
    return { success: false, reason: 'email_notifications_disabled' };
  }

  const start = escapeHtml(new Date(block.startTime).toLocaleString());
  const end = escapeHtml(new Date(block.endTime).toLocaleString());
  const studentName = escapeHtml(student.fullName);
  const mode = block.mode === 'HARD_COPY' ? 'Hard Copy' : 'Soft Copy';
  const html = `
    <div style="font-family:Arial,sans-serif;background:#f8fafc;padding:24px;color:#0f172a;">
      <div style="max-width:560px;margin:auto;background:#fff;border:1px solid #e2e8f0;border-radius:12px;padding:24px;">
        <h2 style="margin:0 0 16px;">Study window scheduled</h2>
        <p>${studentName} scheduled a ${mode} study window.</p>
        <p><strong>Starts:</strong> ${start}<br><strong>Ends:</strong> ${end}</p>
        <a href="${escapeHtml(appUrl('/guardian'))}" style="display:inline-block;margin-top:8px;background:#0369a1;color:#fff;padding:12px 18px;border-radius:8px;text-decoration:none;">
          Open Disanalyzer
        </a>
      </div>
    </div>
  `;

  return sendEmail(guardian.email, 'A study window was scheduled', html);
}

async function sendGuardianBlockStartEmail(guardian, student, block) {
  if (!guardian.email) return { success: false, reason: 'guardian_email_missing' };
  if (guardian.emailNotificationsEnabled === false) {
    return { success: false, reason: 'email_notifications_disabled' };
  }

  const studentName = escapeHtml(student.fullName);
  const mode = block.mode === 'HARD_COPY' ? 'Hard Copy' : 'Soft Copy';
  const html = `
    <div style="font-family:Arial,sans-serif;background:#f8fafc;padding:24px;color:#0f172a;">
      <div style="max-width:560px;margin:auto;background:#fff;border:1px solid #e2e8f0;border-radius:12px;padding:24px;">
        <h2 style="margin:0 0 16px;">Study window started</h2>
        <p>${studentName}'s ${mode} focus window has started.</p>
        <p>If live screen sharing is configured, your student can request it from Disanalyzer after explicitly approving the browser's screen-capture prompt. You must also accept the request before the screen is sent to your viewer.</p>
        <a href="${escapeHtml(appUrl('/guardian'))}" style="display:inline-block;margin-top:8px;background:#0369a1;color:#fff;padding:12px 18px;border-radius:8px;text-decoration:none;">
          Open Guardian Dashboard
        </a>
      </div>
    </div>
  `;

  return sendEmail(guardian.email, 'A study window has started', html);
}

async function sendGuardianPageExitEmail(guardian) {
  if (!guardian.email) return { success: false, reason: 'guardian_email_missing' };
  if (guardian.emailNotificationsEnabled === false) {
    return { success: false, reason: 'email_notifications_disabled' };
  }

  return sendEmail(
    guardian.email,
    'this mail was distracted',
    '<p>this mail was distracted</p>'
  );
}

async function sendCancellationRequestEmail(guardian, student, block, requestId) {
  if (!guardian.email) return { success: false, reason: 'guardian_email_missing' };
  if (guardian.emailNotificationsEnabled === false) {
    return { success: false, reason: 'email_notifications_disabled' };
  }

  const studentName = escapeHtml(student.fullName);
  const start = escapeHtml(new Date(block.startTime).toLocaleString());
  const approvalLink = escapeHtml(
    `${appUrl('/guardian/alerts')}?requestId=${encodeURIComponent(requestId)}`
  );
  const html = `
    <div style="font-family:Arial,sans-serif;background:#f8fafc;padding:24px;color:#0f172a;">
      <div style="max-width:560px;margin:auto;background:#fff;border:1px solid #e2e8f0;border-radius:12px;padding:24px;">
        <h2 style="margin:0 0 16px;">Study window cancellation request</h2>
        <p>${studentName} is asking to cancel a scheduled study window.</p>
        <p><strong>Scheduled start:</strong> ${start}</p>
        <p>Review this request in Disanalyzer. The study window remains scheduled until you approve it.</p>
        <a href="${approvalLink}" style="display:inline-block;margin-top:8px;background:#0369a1;color:#fff;padding:12px 18px;border-radius:8px;text-decoration:none;">
          Review cancellation request
        </a>
      </div>
    </div>
  `;

  return sendEmail(guardian.email, 'A student requested a study window cancellation', html);
}

/** Send a flash alert via SMS + email to a guardian */
async function sendGuardianFlashAlert(guardian, payload) {
  const results = { sms: null, email: null, push: null };

  const phone = guardian.phone;
  const email = guardian.email;

  if (phone) {
    const body = `[DISANALYZER FLASH ALERT] ${payload.title}\n${payload.body}\nStudent: ${payload.studentName}\nTime: ${new Date().toLocaleString()}\nReply via the Disanalyzer app to Dismiss or Confirm Block.`;
    results.sms = await sendSMS(phone, body);
  }

  if (email) {
    const subject = `🚨 ${payload.title}`;
    const html = `
      <div style="font-family:sans-serif;background:#f8fafc;padding:24px;">
        <div style="background:#fff;border-radius:8px;padding:24px;box-shadow:0 2px 8px rgba(0,0,0,0.1);border-top:4px solid #ef4444;">
          <h2 style="color:#dc2626;margin:0 0 12px;">⚠️ ${payload.title}</h2>
          <p style="margin:0 0 16px;color:#334155;">${payload.body}</p>
          <p style="margin:0 0 16px;"><strong>Student:</strong> ${payload.studentName || 'Unknown'}</p>
          <p style="margin:0 0 16px;"><strong>Time:</strong> ${new Date().toLocaleString()}</p>
          <a href="${process.env.CLIENT_URL || 'https://disanalyzer.netlify.app'}/guardian/alerts/${payload.alertId}"
             style="background:#dc2626;color:#fff;padding:12px 20px;border-radius:6px;text-decoration:none;font-weight:600;">
            Respond to Alert
          </a>
        </div>
      </div>
    `;
    results.email = await sendEmail(email, subject, html);
  }

  return results;
}

module.exports = {
  sendSMS,
  sendEmail,
  sendGuardianScheduleEmail,
  sendGuardianBlockStartEmail,
  sendGuardianPageExitEmail,
  sendCancellationRequestEmail,
  sendGuardianFlashAlert,
  twilioClient,
  emailTransporter,
};
