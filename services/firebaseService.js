const admin = require("firebase-admin");

// Initialize Firebase Admin SDK
// Ensure you have your service account key file and have set GOOGLE_APPLICATION_CREDENTIALS
if (!admin.apps.length) {
  admin.initializeApp({
    // credential: admin.credential.cert(serviceAccount), // If using a cert file
  });
}

const sendPushNotification = async (fcmToken, title, body, data) => {
  if (!fcmToken) {
    console.warn("Attempted to send push notification without an FCM token.");
    return;
  }

  const message = {
    notification: {
      title,
      body,
    },
    data: data || {},
    token: fcmToken,
  };

  try {
    const response = await admin.messaging().send(message);
    console.log("Successfully sent message:", response);
  } catch (error) {
    console.error("Error sending push notification:", error);
  }
};

module.exports = { sendPushNotification };
