const Database = require("../../../connections/connection");
const crypto = require("crypto");
const axios = require("axios");
const qs = require("qs");
const appID = "886950579";
const serverSecret = "5037c5dc318b8483b6c0229c44564e38";
const userID = "5f674d341ae9c57fbefd35ed1baaf4"; // Replace with the user ID
const socketService = require("../../../services/socketService");

const generateToken = async (req, res) => {
  const currentTime = Math.floor(Date.now() / 1000);
  const expireTime = currentTime + 3600; // Token valid for 1 hour

  const payload = {
    appID,
    userID,
    expireTime,
  };

  const payloadStr = JSON.stringify(payload);
  const signature = crypto
    .createHmac("sha256", serverSecret)
    .update(payloadStr)
    .digest("hex");

  const token = Buffer.from(`${payloadStr}.${signature}`).toString("base64");

  console.log("Generated Token:", token);

  res.status(200).send({
    message: "banners list",
    token: token,
  });
};

function makeCommonParams() {
  // The ZIM server API docs mention “common request parameters” — e.g., AppID, Timestamp, Signature, etc.
  // You must assemble those. This is just a placeholder.
  const timestamp = Date.now();
  return {
    AppID: appID,
    Timestamp: timestamp,
    // e.g. Signature: some HMAC or encoding based on serverSecret, etc.
  };
}

// Helper: Generate MD5 Signature
function makeSignature(appId, nonce, serverSecret, timestamp) {
  const str = `${appId}${nonce}${serverSecret}${timestamp}`;
  return crypto.createHash("md5").update(str).digest("hex");
}

const getInbox = async (req, res) => {
  await socketService.notifyPendingSessionUsers(req.body.listener_id);
  res.status(200).send({
    message: "Notifications sent",
  });
};

module.exports = { generateToken, getInbox };
