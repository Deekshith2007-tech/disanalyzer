/**
 * Push Notification Service (FCM)
 *
 * Sends high-priority data messages to Android devices to simulate
 * carrier "flash" alerts. Falls back gracefully if Firebase is not configured.
 */

const admin = require('firebase-admin');

let messaging = null;

function initFCM() {
  try {
    const { FIREBASE_PROJECT_ID, FIREBASE_CLIENT_EMAIL, FIREBASE_PRIVATE_KEY } = process.env;
    if (!FIREBASE_PROJECT_ID || !FIREBASE_CLIENT_EMAIL || !FIREBASE_PRIVATE_KEY) {
      console.warn('[Push] Firebase not configured - push notifications disabled');
      return;
    }

    admin.initializeApp({
      credential: admin.credential.cert({
        projectId: FIREBASE_PROJECT_ID,
        clientEmail: FIREBASE_CLIENT_EMAIL,
        privateKey: FIREBASE_PRIVATE_KEY.replace(/\\n/g, '\n'),
      }),
    });

    messaging = admin.messaging();
    console.log('[Push] FCM initialized');
  } catch (err) {
    console.warn('[Push] FCM init failed:', err.message);
  }
}

initFCM();

/**
 * Send a flash-style alert to a device token.
 * @param {string} deviceToken - FCM registration token
 * @param {Object} payload - { title, body, blockId, ... }
 */
async function sendFlashAlert(deviceToken, payload) {
  if (!messaging || !deviceToken) {
    return { success: false, reason: 'fcm_not_available_or_no_token' };
  }

  const message = {
    token: deviceToken,
    data: {
      type: 'STUDY_ALERT',
      title: payload.title || 'Study Alert',
      body: payload.body || 'Your child needs attention during study time.',
      blockId: payload.blockId || '',
      studentId: payload.studentId || '',
      actionDismiss: payload.actionDismiss || 'dismiss',
      actionConfirm: payload.actionConfirm || 'confirm_block',
      ...payload.extraData,
    },
    android: {
      priority: 'high',
      ttl: 0, // expire immediately if device offline (flash-style)
      notification: {
        title: payload.title || 'Study Alert',
        body: payload.body || 'Your child needs attention during study time.',
        icon: 'ic_notification',
        color: '#EF4444',
        sound: 'default',
      },
    },
    apns: {
      headers: { 'apns-priority': '10' },
      payload: {
        aps: {
          alert: { title: payload.title, body: payload.body },
          sound: 'default',
          'content-available': 1,
        },
      },
    },
  };

  try {
    const response = await messaging.send(message);
    return { success: true, messageId: response };
  } catch (err) {
    console.error('[Push] FCM send error:', err.message);
    return { success: false, reason: err.message };
  }
}

/** Send to multiple tokens */
async function sendFlashAlerts(deviceTokens, payload) {
  const results = [];
  for (const token of deviceTokens) {
    results.push(await sendFlashAlert(token, payload));
  }
  return results;
}

module.exports = { sendFlashAlert, sendFlashAlerts, messaging };
