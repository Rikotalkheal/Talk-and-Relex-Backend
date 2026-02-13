const { Server } = require("socket.io");
const admin = require("../config/firebase");
const { recentUsersList, accountFreeze } = require("../controllers/auth/auth");
const Database = require("../connections/connection");
const Log = Database.log;
const Wallet = Database.wallet;
const Session = Database.session;
const Gift = Database.gift;
const listenerWallet = Database.listenerWallet;
const listenerProfile = Database.listenerProfile;
const UserName = Database.userName;
const FavoriteUsers = Database.favoriteUsers;
const userRecharge = Database.userRecharge;
const Auth = Database.user;
const User = Database.user;
const Notification = Database.notification;
const OfflineNotification = Database.offlineNotification;
const BlockedListener = Database.blockListener;
const BlockedUser = Database.blockUser;
const MutedListener = Database.muteListener;
const MutedUser = Database.muteUser;
const moment = require("moment-timezone");
const momentTimezone = require("moment-timezone");
const sessionRejections = Database.sessionRejections;
const Leaves = Database.leaves;
const ListenerActivity = Database.listenerActivity;
const Chat = Database.chat;
const Inbox = Database.inbox;
const store = require("./database");
const { Op } = require("sequelize");
const { createAdapter } = require("@socket.io/redis-adapter");
const { createClient } = require("redis");
const jwt = require("jsonwebtoken");
require("dotenv").config({ path: "./connections/config.env" });

let io;

// Helper function to extract real IP address (handles IPv6, localhost, proxied connections)
const extractRealIp = (socket) => {
  // Priority order: x-forwarded-for > x-real-ip > socket address > connection remoteAddress
  const forwardedFor = socket.handshake.headers['x-forwarded-for'];
  if (forwardedFor) {
    const ips = forwardedFor.split(',').map(ip => ip.trim());
    // Get the first non-localhost IP
    for (const ip of ips) {
      if (ip && ip !== '::1' && ip !== '127.0.0.1' && !ip.startsWith('::ffff:127.0.0.1')) {
        return ip;
      }
    }
  }

  const realIp = socket.handshake.headers['x-real-ip'];
  if (realIp && realIp !== '::1' && realIp !== '127.0.0.1') {
    return realIp;
  }

  // Try socket.handshake.address (Socket.IO's address)
  let address = socket.handshake.address;
  if (address) {
    // Remove IPv6 prefix if present (::ffff:192.168.1.1 -> 192.168.1.1)
    if (address.startsWith('::ffff:')) {
      address = address.replace('::ffff:', '');
    }
    if (address !== '::1' && address !== '127.0.0.1') {
      return address;
    }
  }

  // Try connection remoteAddress
  const remoteAddress = socket.request?.connection?.remoteAddress ||
    socket.conn?.remoteAddress;
  if (remoteAddress) {
    if (remoteAddress.startsWith('::ffff:')) {
      const ipv4 = remoteAddress.replace('::ffff:', '');
      if (ipv4 !== '127.0.0.1') {
        return ipv4;
      }
    }
    if (remoteAddress !== '::1' && remoteAddress !== '127.0.0.1') {
      return remoteAddress;
    }
  }

  // If all are localhost, return null (don't store localhost IPs)
  return null;
};

// Helper function to normalize user-agent
const normalizeUserAgent = (userAgent) => {
  if (!userAgent || userAgent.trim() === '') {
    return null;
  }

  // Handle Dart/Flutter apps - extract more meaningful info if possible
  if (userAgent.includes('Dart/') || userAgent.includes('dart:io')) {
    // Try to get more info from socket if available, otherwise return a normalized version
    return 'Flutter/Dart App';
  }

  return userAgent.substring(0, 500); // Limit length to prevent DB issues
};

const calcListenerActivityTime = async (listenerId) => {
  const todayIST = moment().tz("Asia/Kolkata").startOf("day");
  const endOfDayIST = moment(todayIST).endOf("day");

  const listenerActivities = await ListenerActivity.findAll({
    where: {
      listenerId,
      timestamp: {
        [Op.gte]: todayIST.toDate(),
        [Op.lte]: endOfDayIST.toDate(),
      },
    },
    order: [["timestamp", "ASC"]],
  });

  let totalActiveTime = 0;
  let lastActiveTimestamp = null;
  let lastStatus = null;

  for (const activity of listenerActivities) {
    const ts = new Date(activity.timestamp);
    if (activity.status === "active") {
      if (lastStatus !== "active") lastActiveTimestamp = ts;
      lastStatus = "active";
    } else if (activity.status === "inactive" && lastActiveTimestamp) {
      totalActiveTime += ts - lastActiveTimestamp;
      lastActiveTimestamp = null;
      lastStatus = "inactive";
    }
  }

  if (lastStatus === "active" && lastActiveTimestamp) {
    totalActiveTime += Date.now() - lastActiveTimestamp.getTime();
  }

  const totalActiveMinutes = Math.round(totalActiveTime / (1000 * 60));
  return { totalActiveMinutes, listenerActivities };
};

const listenerActivitySocketHandler = async (socket, { listenerId }) => {
  try {
    const active = await Auth.findOne({
      where: { id: listenerId, role: "listener" },
    });

    const isOnline = active.is_online;
    // const isOnline = !!(
    //   active?.is_audio_call_option ||
    //   active?.is_video_call_option ||
    //   active?.is_chat_option
    // );

    if (socket.data.listenerActivityTimeout) {
      console.log(`⏳ Already tracking listenerId: ${listenerId}`);
      return;
    }

    console.log(`✅ Started tracking for listenerId: ${listenerId}`);

    const sendListenerActivity = async () => {
      try {
        const { totalActiveMinutes, listenerActivities } =
          await calcListenerActivityTime(listenerId);

        socket.emit("listenerActivityUpdate", {
          message: "Updated listener stats",
          totalActiveMinutes,
          listenerActivities,
        });

        if (socket.data.keepTracking) {
          // Only schedule next update if we're still tracking
          socket.data.listenerActivityTimeout = setTimeout(
            sendListenerActivity,
            5 * 60 * 1000
          );
          console.log("🕒 Scheduled recurring updates every 5 minutes");
        }
      } catch (err) {
        console.error("❌ Error in listener activity loop:", err);
      }
    };
    console.log("online", isOnline);

    // Start logic
    if (isOnline) {
      socket.data.keepTracking = true;
      await sendListenerActivity(); // First trigger
    } else {
      console.log("----------------------------------ttttt");

      await sendListenerActivity(); // Only one-time data for offline users
    }

    // Cleanup logic
    socket.once(`stop-tracking-${listenerId}`, () => {
      socket.data.keepTracking = false;
      if (socket.data.listenerActivityTimeout) {
        clearTimeout(socket.data.listenerActivityTimeout);
        delete socket.data.listenerActivityTimeout;
        console.log(`🧹 Cleaned up tracking for listenerId: ${listenerId}`);
      }
    });
  } catch (error) {
    console.error("❌ Error setting up listener tracking:", error);
    socket.emit("listenerActivityError", {
      message: "Error fetching listener activity",
      error: error.message,
    });
  }
};

const stopListenerTracking = (socket) => {
  if (socket.data.listenerActivityTimeout) {
    clearTimeout(socket.data.listenerActivityTimeout);
    delete socket.data.listenerActivityTimeout;
    console.log("Stopped tracking manually.");
  }
};

const getListener = async (listenerId) => {
  try {
    const user = await Database.user.findOne({
      where: {
        id: listenerId,
        role: "listener",
        is_soft_delete: false,
      },
      attributes: [
        "id",
        "is_video_call_option",
        "is_audio_call_option",
        "is_chat_option",
        "is_session_running",
        "is_online",
      ],
      include: [
        {
          model: Database.listenerProfile,
          as: "listenerProfileData",
          required: true,
          attributes: [
            "id",
            "listenerId",
            "voice_charge",
            "chat_charge",
            "video_charge",
          ],
        },
      ],
    });

    if (!user) return null;

    const profile = Array.isArray(user.listenerProfileData)
      ? user.listenerProfileData[0] || {}
      : user.listenerProfileData || {};

    return {
      listenerId: user.id,
      is_video_call_option: user.is_video_call_option,
      is_audio_call_option: user.is_audio_call_option,
      is_chat_option: user.is_chat_option,
      is_session_running: user.is_session_running,
      is_online: user.is_online,
      voice_charge: profile.voice_charge,
      chat_charge: profile.chat_charge,
      video_charge: profile.video_charge,
    };
  } catch (error) {
    console.error("Error fetching listener:", error);
    throw new Error("Internal server error");
  }
};

// write getUser function to get user data from database
const getUser = async (userId) => {
  try {
    const user = await Database.user.findOne({ where: { id: userId } });
    return {
      userId: user.id,
      is_session_running: user.is_session_running,
      is_online: user.is_online,
    };
  } catch (error) {
    console.error("Error fetching user:", error);
    throw new Error("Internal server error");
  }
};

const sendNotification = async (userId, listenerId, type) => {
  try {
    // Fetch user and listener from your database
    const user = await Database.user.findOne({
      where: { id: userId, role: "user" },
    });
    const listener = await Database.user.findOne({
      where: { id: listenerId, role: "listener" },
    });

    if (!user || !listener) {
      throw new Error("User or Listener not found");
    }

    const userFcmToken = user.fcm_token;
    const listenerFcmToken = listener.fcm_token;

    if (!userFcmToken || !listenerFcmToken) {
      throw new Error("FCM tokens are missing");
    }

    // Prepare the notification messages
    const userMessage = {
      notification: {
        title: "Call Status",
        body: `You are not able to attend the ${type} session`,
      },
      token: userFcmToken,
    };

    const listenerMessage = {
      notification: {
        title: "Incoming Call",
        body: `Someone is calling you for ${type} session`,
      },
      token: listenerFcmToken,
    };

    // Send the notifications
    const userResponse = await admin.messaging().send(userMessage);
    const listenerResponse = await admin.messaging().send(listenerMessage);

    // Save notification in the database for the user
    await Notification.create({
      user_id: user.id, // Save the user ID
      title: userMessage.notification.title,
      body: userMessage.notification.body,
      is_read: false,
    });

    // Save notification in the database for the listener
    await Notification.create({
      user_id: listener.id, // Save the listener ID as user_id for the listener
      title: listenerMessage.notification.title,
      body: listenerMessage.notification.body,
      is_read: false,
    });
  } catch (error) {
    console.error("Error sending notification:", error);
  }
};

const sendGiftNotification = async (
  userId,
  listenerId,
  amount,
  listenerAmount
) => {
  try {
    const user = await Database.user.findOne({ where: { id: userId } });
    const listener = await Database.user.findOne({ where: { id: listenerId } });

    if (!user || !listener) {
      console.warn("sendGiftNotification: user or listener not found");
      return;
    }

    const userFcmToken = user.fcm_token;
    const listenerFcmToken = listener.fcm_token;

    const amountStr = Number(amount).toString();
    const listenerAmountStr = Number(listenerAmount).toString();
    // Prefer a nickname (user_names table) scoped to this listener when available
    let senderName = "Anonymous",
      senderImage = "";
    const nick = await Database.userName.findOne({
      where: { listenerId: listenerId, userId: userId },
      raw: true,
    });
    if (nick && nick.name) senderName = nick.name;
    if (nick && nick.image) senderImage = nick.image;

    // Prefer listener profile display name when available
    let listenerName = listener.display_name || "Listener";

    const listenerBody = `${listenerAmountStr} amount sent by ${senderName} as gift`;
    const userBody = `${amountStr} amount sent to ${listenerName} as gift`;

    // Build messages
    const listenerMessage = {
      notification: { title: "Gift Received", body: listenerBody },
      data: {
        type: "gift_received",
        amount: amountStr,
        userId: userId,
        userName: senderName,
        userImage: senderImage,
      },
    };

    const userMessage = {
      notification: { title: "Gift Sent", body: userBody },
      data: { type: "gift_sent", amount: amountStr, listenerId: listenerId },
    };

    // Send push notifications if token exists
    if (listenerFcmToken) {
      try {
        listenerMessage.token = listenerFcmToken;
        await admin.messaging().send(listenerMessage);
      } catch (err) {
        console.error(
          "Error sending gift notification to listener:",
          err.message || err
        );
      }
    }

    if (userFcmToken) {
      try {
        userMessage.token = userFcmToken;
        await admin.messaging().send(userMessage);
      } catch (err) {
        console.error(
          "Error sending gift notification to user:",
          err.message || err
        );
      }
    }

    // Persist notifications in DB
    try {
      await Notification.create({
        user_id: listener.id,
        title: listenerMessage.notification.title,
        body: listenerMessage.notification.body,
        is_read: false,
      });
    } catch (err) {
      console.error(
        "Error saving listener notification to DB:",
        err.message || err
      );
    }

    try {
      await Notification.create({
        user_id: user.id,
        title: userMessage.notification.title,
        body: userMessage.notification.body,
        is_read: false,
      });
    } catch (err) {
      console.error(
        "Error saving user notification to DB:",
        err.message || err
      );
    }
  } catch (error) {
    console.error("sendGiftNotification error:", error.message || error);
  }
};

const logAndEmit = (socket, event, data) => {
  console.log("logAndEmit", event, data);
  socket.emit(event, data);
};

const initSocket = (server) => {
  if (!io) {
    io = new Server(server, {
      path: process.env.SOCKET_PATH || undefined,
      cors: {
        origin: "*",
        methods: ["GET", "POST"],
      },
      pingTimeout: 4000, // Reduced from 60000 - Time to wait for pong response (15 seconds)
      pingInterval: 2000, // Reduced from 25000 - How often to send ping (5 seconds)
      transports: ['websocket', 'polling'], // Ensure both transports are available
      allowEIO3: true, // Allow Engine.IO v3 clients for better compatibility
    });

    (async () => {
      const pubClient = createClient({ url: process.env.REDIS_URL });
      const subClient = pubClient.duplicate();
      await pubClient.connect();
      await subClient.connect();
      io.adapter(createAdapter(pubClient, subClient));
    })();

    // Socket Authentication Middleware
    io.use(async (socket, next) => {
      try {
        // Extract token from Authorization header or auth object
        const authHeader = socket.handshake.headers.authorization || socket.handshake.auth.authorization;

        if (!authHeader || authHeader === "") {
          return next(new Error("Authorization header missing"));
        }

        // Extract token from "Bearer <token>" format or use directly if it's just the token
        const token = authHeader.startsWith("Bearer ")
          ? authHeader.split(" ")[1]
          : authHeader;

        if (!token) {
          return next(new Error("Token missing or malformed"));
        }

        // Verify JWT token
        const decoded = jwt.verify(token, "riko_talk!!!!##$$@##@#");

        // Handle admin users
        if (decoded.role === "admin") {
          socket.data.user = decoded;
          socket.data.userId = decoded.id;
          socket.data.role = decoded.role;
          return next();
        }

        // Handle regular users (listener/user)
        const user = await Auth.findOne({ where: { id: decoded.id } });

        if (!user) {
          return next(new Error("User not found"));
        }

        const uniqueCodeNumber = parseInt(decoded.unique_code, 10);

        if (user.unique_code !== uniqueCodeNumber) {
          return next(new Error("Token and unique code do not match"));
        }

        // Attach user data to socket
        socket.data.user = decoded;
        socket.data.userId = decoded.id;
        socket.data.role = decoded.role;
        socket.data.unique_code = decoded.unique_code;

        next();
      } catch (error) {
        console.error("Socket authentication error:", error.message);
        return next(new Error("Authentication failed: " + error.message));
      }
    });

    io.on("connection", async (socket) => {
      // Set user in store immediately on connection if userId is provided via authentication
      const userId = socket.data.userId;

      console.log("userId", userId);
      console.log("authHeader", socket.handshake.headers.authorization || socket.handshake.auth.authorization);

      // If no userId from auth, try to re-associate using IP + User-Agent from database
      if (!userId) {
        try {
          // Get IP address and User-Agent using helper functions
          const ip = extractRealIp(socket);
          const ua = normalizeUserAgent(socket.handshake.headers['user-agent']);

          // Debug logging
          if (!ip) {
            console.log("⚠️ Could not extract real IP (localhost detected). Headers:", {
              'x-forwarded-for': socket.handshake.headers['x-forwarded-for'],
              'x-real-ip': socket.handshake.headers['x-real-ip'],
              address: socket.handshake.address,
              remoteAddress: socket.request?.connection?.remoteAddress
            });
          }

          // Check database for existing session with matching IP + User-Agent (within 5 min window)
          if (ip && ua) {
            const existingSession = await store.findUserByIpAndUserAgent(ip, ua, 5);

            if (existingSession) {
              const sessionUserId = existingSession.userId;
              socket.userId = sessionUserId;

              handleUserLogin(socket, sessionUserId);
              console.log("🔁 Reattached user:", sessionUserId, "via IP+UA match from database");
            }
          }
        } catch (err) {
          console.error("Error during IP+UA re-association:", err);
        }
      } else {
        console.log("user-login-called in socket on connection");
        handleUserLogin(socket, userId);
      }

      socket.removeAllListeners();
      socket.on("setAvailabilityToggle", async (data) => {
        console.log("set Availability Toggle called in socket");
        await setAvailabilityToggle(socket, data);
      });

      // Convenience: always return all messages without pagination
      socket.on("fetchAllRecivedMessages", async (data, ack) => {
        try {
          const payload = parseSocketPayload(data) || data || {};
          const userId = payload.userId || payload.user_id;
          const listenerId = payload.listenerId || payload.listener_id;
          const sessionId = payload.sessionId || payload.session_id;

          if (!userId || !listenerId || !sessionId) {
            return logAndEmit(socket, "error", {
              message:
                "Missing required parameters: userId, listenerId, or sessionId",
            });
          }

          const messages = await Chat.findAndCountAll({
            where: {
              user_id: userId,
              listener_id: listenerId,
              session_id: sessionId,
              is_deleted: false,
              status: "active",
            },
            order: [["createdAt", "DESC"]],
          });

          const formattedMessages = messages.rows.map((msg) => ({
            id: msg.id,
            userId: msg.user_id,
            listenerId: msg.listener_id,
            sessionId: msg.session_id,
            message: msg.message,
            messageType: msg.message_type,
            sentBy: msg.sent_by || null,
            timestamp: msg.createdAt,
            isDelivered: msg.is_delivered,
            isRead: msg.is_read,
            deliveredAt: msg.delivered_at,
            readAt: msg.read_at,
            reactions: msg.reactions ? JSON.parse(msg.reactions) : [],
          }));

          const payloadOut = {
            messages: formattedMessages.reverse(),
            totalCount: messages.count,
            currentPage: 1,
            totalPages: 1,
            all: true,
            pageSize: messages.count,
          };

          socket.emit("recivedmessages", payloadOut);
          // Echo back on the request event
          socket.emit("fetchAllRecivedMessages", payloadOut);
          if (typeof ack === "function") {
            ack({ status: "ok", ...payloadOut });
          }
        } catch (error) {
          console.error("Error fetching all recivedmessages:", error);
          logAndEmit(socket, "error", {
            message: "Failed to fetch all recivedmessages",
          });
        }
      });

      socket.on("toggleData", async ({ listenerId }) => {
        await toggleDataList(socket, { listenerId });
      });

      socket.on("stopToggleData", ({ listenerId }) => {
        socket.emit(`stop-tracking-${listenerId}`);
      });

      // Handle ping from client and respond with pong
      socket.on("ping", (data) => {
        // Send pong back to the client
        socket.emit("pong", {
          timestamp: data.timestamp,
          serverTime: Date.now(),
        });
      });

      socket.on(
        "listenersList",
        ({
          page,
          pageSize,
          gender,
          service,
          topic,
          age,
          languages,
          search,
          userId,
        }) => {
          listenersList(socket, {
            page,
            pageSize,
            gender,
            service,
            topic,
            age,
            languages,
            search,
            userId,
          });
        }
      );

      socket.on("storyList", ({ page, pageSize }) => {
        storyList(socket, { page, pageSize });
      });

      socket.on("fetchTransactions", async ({ user_id }) => {
        await rechargeDataSocketHandler(socket, user_id);
      });

      // socket.on("fetchListenerActivity", async ({ listenerId }) => {
      //   await listenerActivitySocketHandler(socket, { listenerId });
      // });

      recentUsersList(socket);

      socket.on("endSessionReason", (data) => {
        const userSocket = activeUsers[data.userId]?.socketId;
        const listenerSocket = activeUsers[data.listenerId]?.socketId;

        // Emit the sessionEnded event to the user
        if (userSocket) {
          io.to(userSocket).emit("sessionEnded", {
            message: data.message,
            userId: data.userId,
            listenerId: data.listenerId,
            sessionId: data.sessionId,
            reason: data.message,
            roomID: data.roomID,
          });
        } else {
          console.log(`User with ID ${data.userId} is not connected.`);
        }
      });

      // socket.on("user-login", async (data) => {
      //   try {
      //     console.log("user-login-data", data);
      //     const userId = data.userId;
      //     console.log("user-login-called in socket");
      //     handleUserLogin(socket, userId);
      //   } catch (err) {
      //     console.error("Login error:", err);
      //     logAndEmit(socket, "error", { message: "Internal error occurred" });
      //   }
      // });

      socket.on("chat-request", async (data) => {
        try {
          // Accept both object and string payloads (engine.io/Postman may send string)
          let payload = data;
          if (typeof data === "string") {
            try {
              payload = JSON.parse(data);
            } catch (e) {
              console.log("chat-request: invalid JSON payload", data);
              return logAndEmit(socket, "error", {
                message: "Invalid payload format for chat-request",
              });
            }
          }

          const { userId, listenerId, type, requestedBy } = payload || {};

          console.log("userId--request------", userId);
          console.log("listenerId--request------", listenerId);
          console.log("Incoming chat request:", { userId, listenerId, type });

          if (!userId || !listenerId) {
            return logAndEmit(socket, "error", {
              message: "Missing required parameters: userId and listenerId",
            });
          }
          // Run all DB fetches in parallel
          const [
            listener,
            user,
            listenerProfileRecord,
            userWallet,
            blockListener,
            blocksUser,
            listenerRecord,
            userRecord,
          ] = await Promise.all([
            store.getUser(listenerId),
            store.getUser(userId),
            listenerProfile.findOne({ where: { listenerId } }),
            Wallet.findOne({ where: { user_id: userId } }),
            BlockedListener.findOne({ where: { listenerId, userId } }),
            BlockedUser.findOne({ where: { listenerId, userId } }),
            Auth.findOne({ where: { id: listenerId } }),
            Auth.findOne({ where: { id: userId } }),
          ]);

          console.log("chat-request-active-user---", user);
          console.log("chat-request-active-listener---", listener);
          // Check for freeze status
          if (
            listenerRecord &&
            userRecord &&
            listenerRecord.account_freeze == true &&
            userRecord.account_freeze == true
          )
            return logAndEmit(socket, "error", {
              message: "Both listener and user accounts are frozen.",
            });
          if (listenerRecord && listenerRecord.account_freeze == true)
            return logAndEmit(socket, "error", {
              message: "Listener account is frozen.",
            });
          if (userRecord && userRecord.account_freeze == true)
            return logAndEmit(socket, "error", {
              message: "User account is frozen.",
            });

          // Check block conditions (directional based on who sent the request)
          // blockListener  => user has blocked the listener
          // blocksUser     => listener has blocked the user
          if (blocksUser && blockListener) {
            return logAndEmit(socket, "error", {
              message: "Both user and listener have blocked each other.",
            });
          }

          // If the request is initiated by the USER:
          // - It should be blocked ONLY when the listener has blocked the user (blocksUser)
          // - If the user has blocked the listener (blockListener), user can still send a request
          if (requestedBy === "user" && blocksUser) {
            return logAndEmit(socket, "error", {
              message: "Listener has blocked this user.",
            });
          }

          // If the request is initiated by the LISTENER:
          // - It should be blocked ONLY when the user has blocked the listener (blockListener)
          // - If the listener has blocked the user (blocksUser), listener can still send a request
          if (requestedBy === "listener" && blockListener) {
            return logAndEmit(socket, "error", {
              message: "User has blocked this listener.",
            });
          }

          if (requestedBy === "user" && listenerRecord.is_online == false) {
            return logAndEmit(socket, "error", {
              message: "Listener is not online",
            });
          }

          if (requestedBy === "listener" && userRecord.is_online == false) {
            return logAndEmit(socket, "error", {
              message: "User is not online",
            });
          }

          if(userRecord.is_session_running) {
            return logAndEmit(socket, "error", {
              message: "User is busy in a session",
            });
          }

          if (listenerRecord.is_session_running) {
            return logAndEmit(socket, "error", {
              message: "Listener is already in a session",
            });
          }

          // Calculate charges
          const chargePerMinute =
            type === "video"
              ? listenerProfileRecord?.video_charge
              : type === "call"
                ? listenerProfileRecord?.voice_charge
                : type === "chat"
                  ? listenerProfileRecord?.chat_charge
                  : 0;

          if (!chargePerMinute) {
            return logAndEmit(socket, "error", {
              message: "Listener charge not found or invalid chat type.",
            });
          }

          const requiredBalance = chargePerMinute * 3;
          if (!userWallet || userWallet.balance < requiredBalance) {
            return logAndEmit(socket, "error", {
              message:
                "Insufficient balance. Please recharge your wallet to proceed.",
            });
          }

          // Prefer a nickname (user_names table) scoped to this listener when available
          let senderName = "Anonymous",
            senderImage = "";
          const nick = await Database.userName.findOne({
            where: { listenerId: listenerId, userId: userId },
            raw: true,
          });
          if (nick && nick.name) senderName = nick.name;
          if (nick && nick.image) senderImage = nick.image;

          if (!senderImage) {
            senderImage = user?.user_image || null;
          }

          const notificationData = {
            userId,
            listenerId,
            state: "requested",
            requestBy: requestedBy === "listener" ? listenerId : userId,
            requestByUserName:
              (requestedBy === "listener"
                ? listenerProfileRecord?.display_name
                : senderName) || "",
            requestByImage:
              (requestedBy === "listener"
                ? listenerProfileRecord?.display_image
                : senderImage) || "",
            type: type || "",
          };

          console.log("notificationData", notificationData);

          // Update status
          if (listener) {
            await store.setUser(listenerId, "", "", type);

            if (listener.socketId) {
              console.log("emitting to listenerSocket", listener.socketId);
              io.to(listener.socketId).emit(
                "receiveChatRequest",
                notificationData
              );
            }
          } else {
            // Listener not connected send fcm notification
            if (listenerRecord.fcm_token) {
              await admin.messaging().send({
                notification: {
                  title: "Incoming Call",
                  body: `Someone is calling you for ${type} session`,
                },
                token: listenerRecord.fcm_token,
                data: notificationData,
              });
            }
          }

          if (user) {
            await store.setUser(userId, "", "", type);
            if (user.socketId) {
              console.log("emitting to userSocket", user.socketId);
              io.to(user.socketId).emit("receiveChatRequest", notificationData);
            }
          } else {
            // User not connected send fcm notification
            if (userRecord.fcm_token) {
              await admin.messaging().send({
                notification: {
                  title: "Incoming Call",
                  body: `Someone is calling you for ${type} session`,
                },
                token: userRecord.fcm_token,
                data: notificationData,
              });
            }
          }
        } catch (error) {
          console.error("chat-request error:", error);
          logAndEmit(socket, "error", {
            message: "Internal error. Please try again later.",
          });
        }
      });

      socket.on(
        "accept-request",
        async ({ userId, listenerId, type, acceptedBy }) => {
          try {
            console.log("accept-request-userId", userId);
            console.log("accept-request-listenerId", listenerId);
            console.log("accept-request-type", type);
            console.log("accept-request-acceptedBy", acceptedBy);
            // Parallel fetching of user and listener
            const [listener, user] = await Promise.all([
              store.getUser(listenerId),
              store.getUser(userId),
            ]);
            console.log("accept-request-user", user);
            console.log("accept-request-listener", listener);
            const userSocket = user?.socketId;
            const listenerSocket = listener?.socketId;
            //const type = user?.chatType || listener?.chatType;


            if (!userSocket || !listenerSocket) {
              return logAndEmit(socket, "error", {
                message: "User or listener socket not connected",
              });
              console.log("userSocket or listenerSocket not found");
            }
            console.log("userSocket && listenerSocke checked");
            const listenerProfileRecord = await listenerProfile.findOne({
              where: { listenerId },
            });

            // Prefer a nickname (user_names table) scoped to this listener when available
            let userName = "Anonymous",
              userImage = "";
            const nick = await Database.userName.findOne({
              where: { listenerId: listenerId, userId: userId },
              raw: true,
            });
            if (nick && nick.name) userName = nick.name;
            if (nick && nick.image) userImage = nick.image;

            if (!userImage) {
              userImage = user?.user_image || null;
            }

            const acceptedId = acceptedBy === "listener" ? listenerId : userId;
            const receiverName =
              acceptedBy === "listener" ? listener?.name : user?.name;

            const basePayload = {
              userId,
              listenerId,
              state: "accepted",
              type,
              acceptedBy: acceptedId,
              receiverName,
              userName,
              userImage,
              display_name: listenerProfileRecord.display_name,
              display_image: listenerProfileRecord.display_image,
            };

            console.log("basePayload", basePayload);

            console.log("requestAccepted");
            // Emit requestAccepted to both sockets
            io.to(userSocket).emit("requestAccepted", basePayload);
            console.log("emitted to userSocket", basePayload);
            io.to(listenerSocket).emit("requestAccepted", basePayload);
            console.log("emitted to listenerSocket", basePayload);

            const activeUsers = {
              userSocket,
              listenerSocket,
            };

            // DO NOT CHANGE: Your important session start block
            const {
              startSessionSocket,
              endSession,
            } = require("../controllers/user/session/session");
            const { roomID, token, sessionId, initialDuration } =
              await startSessionSocket({
                user_id: userId,
                listener_id: listenerId,
                type: type,
                io,
                activeUsers,
              });

            console.log("sessionStarted");

            const sessionStartDateTime = new Date().toISOString();
            const sessionPayload = {
              roomID,
              token,
              sessionId,
              initialDuration,
              type,
              acceptedBy: acceptedId,
              receiverName,
              sessionStartDateTime,
              userName,
              userImage,
              display_name: listenerProfileRecord.display_name,
              display_image: listenerProfileRecord.display_image,
            };

            console.log("sessionPayload", sessionPayload);

            io.to(userSocket).emit("sessionStarted", sessionPayload);
            console.log("sessionStarted emitted to userSocket", sessionPayload);
            io.to(listenerSocket).emit("sessionStarted", sessionPayload);
            console.log(
              "sessionStarted emitted to listenerSocket",
              sessionPayload
            );

            const listenersDatas = await getListener(listenerId);
            const userDatas = await getUser(userId);
            if (listenersDatas) {
              io.emit("updatedListenerData", listenersDatas);
            }
            if (userDatas) {
              io.emit("updatedUserData", userDatas);
            }
          } catch (error) {
            // await Log.create({
            //   type: "error",
            //   message: error.message,
            //   stack: error.stack,
            //   method: "accept-request",
            //   url: req.originalUrl,
            //   headers: req.headers,
            //   body: req.body,
            //   query_params: req.query,
            //   ip_address: req.ip,
            // });

            console.error("accept-request error:", error);

            logAndEmit(socket, "error", {
              message: "Unable to accept chat request",
            });
          }
        }
      );

      socket.on(
        "reject-request",
        async ({ userId, listenerId, rejectedBy, type }) => {
          try {
            console.log("reject-request-listenerId", listenerId);
            console.log("reject-request-userId", userId);
            console.log("reject-request-rejectedBy", rejectedBy);
            console.log("reject-request-type", type);

            await refreshListenerWallet("", listenerId);
            // Parallel fetch from in-memory store
            const [listener, user] = await Promise.all([
              store.getUser(listenerId),
              store.getUser(userId),
            ]);

            const userSocket = user?.socketId;
            const listenerSocket = listener?.socketId;

            console.log("reject-request-userSocket", userSocket);
            console.log("reject-request-listenerSocket", listenerSocket);

            if (!userSocket || !listenerSocket) {
              return logAndEmit(socket, "error", {
                message: "User or listener socket not connected",
              });
            }

            // Reset both users' availability
            await Promise.all([
              store.setUser(listenerId, "", "", null),
              store.setUser(userId, "", "", null),
            ]);

            const payload = {
              userId,
              listenerId,
              state: "rejected",
              processBy: rejectedBy === "listener" ? listenerId : userId,
              type,
              time: new Date(),
            };

            // Immediately emit to both sockets
            io.to(userSocket).emit("requestRejected", payload);
            io.to(listenerSocket).emit("requestRejected", payload);

            // Track session rejection when listener rejects
            if (rejectedBy === "listener") {
              try {
                await sendNotification(userId, listenerId, type);
              } catch (e) {
                console.error("Notification error:", e.message);
              }

              try {
                // Create session rejection record
                await sessionRejections.create({
                  userId,
                  listenerId,
                  rejectedAt: new Date(),
                });

                // Check for 3 consecutive rejections from the same user
                const IST = "Asia/Kolkata";
                const today = momentTimezone().tz(IST).startOf("day");
                const todayEnd = momentTimezone().tz(IST).endOf("day");

                // Get last 3 rejections for this listener-user pair today
                const recentRejections = await sessionRejections.findAll({
                  where: {
                    listenerId,
                    userId,
                    rejectedAt: {
                      [Op.between]: [today.toDate(), todayEnd.toDate()],
                    },
                  },
                  order: [["rejectedAt", "DESC"]],
                  limit: 3,
                });

                // If 3 consecutive rejections, this counts as 1 missed session penalty
                // The penalty calculation is done in leaveRecords function
                if (recentRejections.length % 3 === 0) {
                  console.log(
                    `⚠️ Listener ${listenerId} has 3 consecutive rejections from user ${userId} - missed session penalty applies`
                  );
                }

                console.log("Session rejection recorded successfully.");
              } catch (err) {
                console.error("Failed to insert session rejection record:", err.message);
              }
            }
            const listenersDatas = await getListener(listenerId);
            if (listenersDatas) {
              io.emit("updatedListenerData", listenersDatas);
            }
            const userDatas = await getUser(userId);
            if (userDatas) {
              io.emit("updatedUserData", userDatas);
            }
          } catch (err) {
            console.error("Error in reject-request:", err);
            logAndEmit(socket, "error", {
              message: "Failed to reject request. Please try again.",
            });
          }
        }
      );

      // socket.on(
      //   "reject-request",
      //   async ({ userId, listenerId, rejectedBy, type }) => {
      //     const listener = await store.getUser(listenerId);
      //     const user = await store.getUser(userId);

      //     console.log("reject-request-user", user);
      //     console.log("reject-reques-listenett", listener);
      //     const userSocket = user?.socketId;
      //     const listenerSocket = listener?.socketId;
      //     if (userSocket && listenerSocket) {
      //       await store.setUser(listenerId, "","", null);
      //       await store.setUser(userId, "","", null);
      //       // if (
      //       //   activeUsers[listenerId].status === "requested" &&
      //       //   activeUsers[userId].status === "requested"
      //       // ) {
      //       // activeUsers[listenerId].status = "available";
      //       // activeUsers[userId].status = "available";
      //       // io.emit("activeUsersUpdate", activeUsers);
      //       if (rejectedBy === "listener") {
      //         try {
      //           sendNotification(userId, listenerId, type);

      //           await Leaves.create({
      //             userId: userId,
      //             listenerId: listenerId,
      //             rejectedAt: new Date(),
      //           });
      //           console.log("Rejection stored successfully.");
      //         } catch (error) {
      //           console.error("Error storing rejection:", error);
      //         }
      //       }

      //       io.to(userSocket).emit("requestRejected", {
      //         userId: userId,
      //         listenerId: listenerId,
      //         state: "rejected",
      //         processBy: rejectedBy === "listener" ? listenerId : userId,
      //         time: new Date(),
      //         type: type,
      //       });

      //       io.to(listenerSocket).emit("requestRejected", {
      //         userId: userId,
      //         listenerId: listenerId,
      //         state: "rejected",
      //         processBy: rejectedBy === "listener" ? listenerId : userId,
      //         type: type,
      //         time: new Date(),
      //       });
      //       const defaultParams = {
      //         page: 1,
      //         pageSize: 10,
      //         gender: "",
      //         service: [],
      //         topic: [],
      //         age: "",
      //       };

      //       const listenersData = await getListenersList(defaultParams);
      //       io.emit("listenersList", listenersData);
      //     } else {
      //       logAndEmit(socket, "error", {
      //         message: "User or listener socket not connected",
      //       });
      //     }
      //   }
      // );

      socket.on(
        "session-end",
        async ({ userId, listenerId, rejectedBy, sessionId, reason, type, functionName, role }) => {
          try {
            // can I get from where this request is coming from?

            console.log("session-end-request-userId", userId);
            console.log("session-end-request-listenerId", listenerId);
            console.log("session-end-request-rejectedBy", rejectedBy);
            console.log("session-end-request-sessionId", sessionId);
            console.log("session-end-request-reason", reason);
            console.log("session-end-request-type", type);
            console.log("session-end-request-functionName", functionName);
            console.log("session-end-request-role", role);

            const [listener, user] = await Promise.all([
              store.getUser(listenerId),
              store.getUser(userId),
            ]);
      
            const userSocket = user?.socketId;
            const listenerSocket = listener?.socketId;

            console.log("end-session-request-user", userSocket);
            console.log("end-session-reques-listenett", listenerSocket);

            if (!userSocket || !listenerSocket) {
              return logAndEmit(socket, "error", {
                message: "User or listener socket not connected",
              });
            }

            // Update availability in memory fast
            await Promise.all([
              store.setUser(listenerId, "", null),
              store.setUser(userId, "", null),
            ]);

            // Fetch session metadata for emit
            const sessionData = await Session.findOne({
              where: { id: sessionId },
            });

            if (!sessionData) {
              return logAndEmit(socket, "error", {
                message: "Session not found",
              });
            }

            if (sessionData.status === "completed") {
              return logAndEmit(socket, "error", {
                message: "Session is already completed",
              });
            }

            // Run endSession logic
            const {
              endSession,
            } = require("../controllers/user/session/session");
            await endSession({ sessionId, reason });
            

            const payload = {
              userId,
              listenerId,
              sessionId,
              reason,
              type,
              sessionEndedBy: rejectedBy === "listener" ? listenerId : userId,
              start: sessionData?.start_time,
              end: sessionData?.end_time,
            };

            // Emit immediately to both clients
            io.to(userSocket).emit("sessionEnded", payload);
            io.to(listenerSocket).emit("sessionEnded", payload);
            const listenersDatas = await getListener(listenerId);
            if (listenersDatas) {
              io.emit("updatedListenerData", listenersDatas);
            }
            const userDatas = await getUser(userId);
            if (userDatas) {
              io.emit("updatedUserData", userDatas);
            }
            // Refresh wallets for both user and listener
            await refreshListenerWallet(listenerSocket, listenerId);
            await refreshUserWallet(userSocket, userId);
          } catch (err) {
            console.error("session-end error:", err);
            logAndEmit(socket, "error", {
              message: "Unable to end session. Try again later.",
            });
          }
        }
      );

      // socket.on(
      //   "session-end",
      //   async ({ userId, listenerId, rejectedBy, sessionId, reason, type }) => {
      //     const listener = await store.getUser(listenerId);
      //     const user = await store.getUser(userId);
      //     const userSocket = user?.socketId;
      //     const listenerSocket = listener?.socketId;

      //     console.log("end-session-request-user", user);
      //     console.log("end-session-reques-listenett", listener);
      //     if (userSocket && listenerSocket) {
      //       await store.setUser(listenerId, "", null);
      //       await store.setUser(userId, "", null);
      //       // if (
      //       //   activeUsers[listenerId].status === "in_chat" &&
      //       //   activeUsers[userId].status === "in_chat"
      //       // ) {
      //       const {
      //         endSession,
      //       } = require("../controllers/user/session/session");
      //       await endSession({ sessionId: sessionId, reason: reason }).then(
      //         (result) => {
      //           // activeUsers[listenerId].status = "available";
      //           // activeUsers[userId].status = "available";
      //           // io.emit("activeUsersUpdate", activeUsers);
      //         }
      //       );
      //       const sessionData = await Session.findOne({
      //         where: { id: sessionId },
      //       });

      //       io.to(userSocket).emit("sessionEnded", {
      //         userId: userId,
      //         listenerId: listenerId,
      //         sessionId: sessionId,
      //         reason: reason,
      //         type: type,
      //         sessionEndedBy: rejectedBy === "listener" ? listenerId : userId,
      //         start: sessionData.start_time,
      //         end: sessionData.end_time,
      //       });

      //       io.to(listenerSocket).emit("sessionEnded", {
      //         userId: userId,
      //         listenerId: listenerId,
      //         sessionId: sessionId,
      //         type: type,
      //         reason: reason,
      //         sessionEndedBy: rejectedBy === "listener" ? listenerId : userId,
      //         start: sessionData.start_time,
      //         end: sessionData.end_time,
      //       });
      //       const defaultParams = {
      //         page: 1,
      //         pageSize: 10,
      //         gender: "",
      //         service: [],
      //         topic: [],
      //         age: "",
      //       };
      //       const listenersData = await getListenersList(defaultParams);
      //       io.emit("listenersList", listenersData);
      //       // }
      //     } else {
      //       logAndEmit(socket, "error", {
      //         message: "User or listener socket not connected",
      //       });
      //     }
      //   }
      // );
      // Start session

      socket.on("startSession", async ({ user_id, listener_id }) => {
        try {
          const { roomID, token } = await sessionController.startSessionSocket({
            user_id,
            listener_id,
          });
          logAndEmit(socket, "sessionStarted", { roomID, token });
        } catch (error) {
          logAndEmit(socket, "error", { message: error.message });
        }
      });

      // End session

      socket.on("endSession", async ({ sessionId, reason }) => {
        try {
          await sessionController.endSession({ sessionId, reason });
          logAndEmit(socket, "sessionEnded", {
            sessionId: sessionId,
            reason: reason,
          });
        } catch (error) {
          logAndEmit(socket, "error", { message: error.message });
        }
      });

      // Chat functionality
      socket.on("sendMessage", async (data, ack) => {
        try {
          // Handle both object and string payloads
          let payload = data;
          if (typeof data === "string") {
            try {
              payload = JSON.parse(data);
            } catch (e) {
              return logAndEmit(socket, "error", {
                message: "Invalid payload format",
              });
            }
          }
          const { userId, listenerId, sessionId, message } = payload;
          // Validate required parameters
          if (!userId || !listenerId || !sessionId || !message) {
            return logAndEmit(socket, "error", {
              message:
                "Missing required parameters: userId, listenerId, sessionId, or message",
            });
          }
          // Validate users exist and are not blocked
          const [user, listener, blockCheck] = await Promise.all([
            Auth.findOne({ where: { id: userId, role: "user" } }),
            Auth.findOne({ where: { id: listenerId, role: "listener" } }),
            Promise.all([
              BlockedListener.findOne({ where: { listenerId, userId } }),
              BlockedUser.findOne({ where: { listenerId, userId } }),
            ]),
          ]);
          if (!user || !listener) {
            return logAndEmit(socket, "error", {
              message: "User or listener not found",
            });
          }
          const [blockListener, blockUser] = blockCheck;
          if (blockListener || blockUser) {
            return logAndEmit(socket, "error", {
              message: "Cannot send message to blocked user",
            });
          }
          const [userSocketInfo, listenerSocketInfo, senderRecord] =
            await Promise.all([
              store.getUser(userId),
              store.getUser(listenerId),
              store.getUserSocket(socket.id), // who owns this socket
            ]);

          let sentBy = null;
          // Primary: direct socketId match
          if (socket.id === userSocketInfo?.socketId) sentBy = "user";
          else if (socket.id === listenerSocketInfo?.socketId)
            sentBy = "listener";
          // Fallback: map socket -> userId via store
          else if (senderRecord?.userId) {
            const senderIdStr = String(senderRecord.userId);
            if (senderIdStr === String(userId)) sentBy = "user";
            else if (senderIdStr === String(listenerId)) sentBy = "listener";
          }
          // Final fallback: accept client-provided hint(s)
          if (!sentBy) {
            const hintedRaw =
              payload.sentBy ||
              payload.sent_by ||
              payload.sender ||
              payload.sendBy ||
              payload.send_by ||
              payload.from ||
              payload.role ||
              payload.by ||
              "";
            const hinted = String(hintedRaw).toLowerCase();
            if (hinted === "user" || hinted === "listener") sentBy = hinted;
          }

          // Extra fallback: infer via senderId-like hints
          if (!sentBy) {
            const hintedId =
              payload.senderId ||
              payload.sender_id ||
              payload.fromId ||
              payload.from_id ||
              payload.byId ||
              payload.by_id ||
              null;
            if (hintedId) {
              if (String(hintedId) === String(userId)) sentBy = "user";
              else if (String(hintedId) === String(listenerId))
                sentBy = "listener";
            }
          }

          // Last resort: default to 'user' to avoid null writes (can be adjusted by client)
          if (!sentBy) sentBy = "user";
          // Create chat message
          const chatMessage = await Chat.create({
            user_id: userId,
            listener_id: listenerId,
            session_id: sessionId,
            message: message,
            message_type: "text",
            sent_by: sentBy,
            is_delivered: true,
            delivered_at: new Date(),
            is_read: false,
            status: "active",
          });
          // Get user and listener socket info
          const userSocket = userSocketInfo || (await store.getUser(userId));
          const listenerSocket =
            listenerSocketInfo || (await store.getUser(listenerId));
          const messageData = {
            id: chatMessage.id,
            userId: userId,
            listenerId: listenerId,
            sessionId: sessionId,
            message: message,
            messageType: "text",
            sentBy: chatMessage.sent_by || sentBy || null,
            timestamp: chatMessage.createdAt,
            isDelivered: true,
            delivered_at: chatMessage.createdAt,
            isRead: false,
            reactions: [],
          };
          // Build a unified payload so "recivedmessages" always has the same shape as history
          const appendPayload = {
            messages: [messageData],
            totalCount: 1,
            currentPage: 1,
            totalPages: 1,
            all: true,
            pageSize: 1,
            append: true,
          };
          // Always echo back to the originating socket so Postman/dev clients see a response
          socket.emit("messageSent", messageData);
          socket.emit("recivedmessages", appendPayload);
          // Echo on the same event name as the request for convenience
          socket.emit("sendMessage", messageData);
          if (typeof ack === "function") {
            ack({ status: "ok", message: messageData });
          }
          // Emit to sender
          if (userSocket?.socketId) {
            io.to(userSocket.socketId).emit("messageSent", messageData);
            // Also emit unified received stream with consistent shape
            io.to(userSocket.socketId).emit("recivedmessages", appendPayload);
            // Echo on request event name
            io.to(userSocket.socketId).emit("sendMessage", messageData);
          } else {
          }
          // Emit to receiver
          if (listenerSocket?.socketId) {
            io.to(listenerSocket.socketId).emit("newMessage", messageData);
            // Also emit unified received stream with consistent shape
            io.to(listenerSocket.socketId).emit(
              "recivedmessages",
              appendPayload
            );
            // Echo on request event name as well (helps Postman on listener tab)
            io.to(listenerSocket.socketId).emit("sendMessage", messageData);
          } else {
          }
        } catch (error) {
          logAndEmit(socket, "error", {
            message: "Failed to send message: " + error.message,
          });
        }
      });

      // Add reaction to a message
      socket.on("addReaction", async (data) => {
        try {
          // Accept either object or stringified JSON from clients like Postman
          let payload = data;
          if (typeof data === "string") {
            try {
              payload = JSON.parse(data);
            } catch (e) {
              // keep as string if it's just a plain id
              payload = { messageId: data };
            }
          }

          const { messageId, userId, reaction } = payload || {};
          console.log("addReaction payload:", payload);

          if (
            !messageId ||
            !userId ||
            reaction === undefined ||
            reaction === null ||
            reaction === ""
          ) {
            return logAndEmit(socket, "error", {
              message: "Missing parameters",
            });
          }

          // Try to find the message by id. Accept both string and numeric ids (fallback)
          let message = await Chat.findOne({ where: { id: messageId } });
          if (!message && !isNaN(Number(messageId))) {
            message = await Chat.findOne({ where: { id: Number(messageId) } });
          }
          if (!message) {
            return logAndEmit(socket, "error", {
              message: "Message not found",
            });
          }

          // Normalize id types for comparisons
          const strUserId = String(userId);
          const msgUserId = String(message.user_id);
          const msgListenerId = String(message.listener_id);

          // Determine who reacted (user or listener)
          let reactedBy = "unknown";
          if (strUserId === msgUserId) reactedBy = "user";
          else if (strUserId === msgListenerId) reactedBy = "listener";

          // Load existing reactions safely (ensure array)
          let reactions = Array.isArray(message.reactions)
            ? message.reactions.slice()
            : [];

          // Remove previous reaction(s) by this user so one reaction per user (optional behavior)
          reactions = reactions.filter((r) => String(r.userId) !== strUserId);

          // Push new reaction
          reactions.push({
            userId: strUserId,
            reaction,
            reactedAt: new Date(),
            reactedBy,
          });

          // Save using the instance (preferred so field types are respected)
          message.reactions = reactions;
          await message.save();

          // Build updatedMessage payload to emit
          const updatedMessage = {
            id: message.id,
            userId: message.user_id,
            listenerId: message.listener_id,
            sessionId: message.session_id,
            message: message.message,
            messageType: message.message_type,
            sentBy: message.sent_by,
            timestamp: message.createdAt,
            isDelivered: message.is_delivered,
            delivered_at: message.delivered_at,
            isRead: message.is_read,
            readAt: message.read_at,
            reactions,
          };

          // Build recivedmessages payload (same format as sendMessage)
          const reactionUpdatePayload = {
            messages: [updatedMessage],
            totalCount: 1,
            currentPage: 1,
            totalPages: 1,
            all: true,
            pageSize: 1,
            append: true,
            reactionUpdate: true,
          };

          // Notify both sides if they are online (store.getUser should return socket info)
          try {
            const userSocket = await store.getUser(message.user_id);
            const listenerSocket = await store.getUser(message.listener_id);

            // Emit to message owner
            if (userSocket?.socketId) {
              io.to(userSocket.socketId).emit(
                "messageReactionUpdated",
                updatedMessage
              );
              io.to(userSocket.socketId).emit(
                "recivedmessages",
                reactionUpdatePayload
              );
            }

            // Emit to listener
            if (listenerSocket?.socketId) {
              io.to(listenerSocket.socketId).emit(
                "messageReactionUpdated",
                updatedMessage
              );
              io.to(listenerSocket.socketId).emit(
                "recivedmessages",
                reactionUpdatePayload
              );
            }

            // Also send ack to the client who sent the reaction (current socket)
            socket.emit("messageReactionUpdated", updatedMessage);
            socket.emit("recivedmessages", reactionUpdatePayload);
          } catch (emitErr) {
            console.error("Error emitting reaction update:", emitErr);
          }
        } catch (error) {
          console.error("Error adding reaction:", error);
          logAndEmit(socket, "error", { message: "Failed to add reaction" });
        }
      });

      socket.on("markMessageAsRead", async (data) => {
        try {
          // Handle both object and string payloads
          let payload = data;
          if (typeof data === "string") {
            try {
              payload = JSON.parse(data);
            } catch (e) {
              console.log("❌ Could not parse string payload:", data);
              return logAndEmit(socket, "error", {
                message: "Invalid payload format",
              });
            }
          }
          const { messageId, userId, listenerId } = payload;
          // Validate required parameters
          if (!messageId || !userId || !listenerId) {
            return logAndEmit(socket, "error", {
              message:
                "Missing required parameters: messageId, userId, or listenerId",
            });
          }
          await Chat.update(
            {
              is_read: true,
              read_at: new Date(),
            },
            { where: { id: messageId } }
          );
          // Notify sender about read status
          const userSocket = await store.getUser(userId);
          if (userSocket?.socketId) {
            io.to(userSocket.socketId).emit("messageRead", { messageId });
          }
        } catch (error) {
          console.error("Error marking message as read:", error);
        }
      });

      socket.on("getChatHistory", async (data, ack) => {
        try {
          const payload = parseSocketPayload(data) || data || {};
          const userId = payload.userId || payload.user_id;
          const listenerId = payload.listenerId || payload.listener_id;
          const sessionId = payload.sessionId || payload.session_id;
          const allFlag =
            payload.all === true ||
            String(payload.page || "").toLowerCase() === "all" ||
            String(
              payload.pageSize || payload.page_size || ""
            ).toLowerCase() === "all" ||
            Number(payload.pageSize || payload.page_size) === -1;
          const page = allFlag ? 1 : Number(payload.page) || 1;
          const pageSize = allFlag
            ? undefined
            : Number(payload.pageSize || payload.page_size) || 50;

          // Validate required parameters
          if (!userId || !listenerId || !sessionId) {
            return logAndEmit(socket, "error", {
              message:
                "Missing required parameters: userId, listenerId, or sessionId",
            });
          }

          const offset = allFlag ? undefined : (page - 1) * pageSize;

          const messages = await Chat.findAndCountAll({
            where: {
              user_id: userId,
              listener_id: listenerId,
              session_id: sessionId,
              is_deleted: false,
              status: "active",
            },
            order: [["createdAt", "DESC"]],
            limit: pageSize,
            offset: offset,
          });

          const formattedMessages = messages.rows.map((msg) => ({
            id: msg.id,
            userId: msg.user_id,
            listenerId: msg.listener_id,
            sessionId: msg.session_id,
            message: msg.message,
            messageType: msg.message_type,
            sentBy: msg.sent_by || null,
            timestamp: msg.createdAt,
            isDelivered: msg.is_delivered,
            isRead: msg.is_read,
            deliveredAt: msg.delivered_at,
            readAt: msg.read_at,
          }));

          const historyPayload = {
            messages: formattedMessages.reverse(), // Reverse to show oldest first
            totalCount: messages.count,
            currentPage: page,
            totalPages: allFlag ? 1 : Math.ceil(messages.count / pageSize),
            all: !!allFlag,
            pageSize: allFlag ? messages.count : pageSize,
          };
          socket.emit("chatHistory", historyPayload);

          // Additionally, emit via unified stream if client prefers one channel
          socket.emit("recivedmessages", historyPayload);
          // Echo back on the request event name for Postman convenience
          socket.emit("getChatHistory", historyPayload);
          if (typeof ack === "function") {
            ack({ status: "ok", ...historyPayload });
          }
        } catch (error) {
          console.error("Error fetching chat history:", error);
          logAndEmit(socket, "error", {
            message: "Failed to fetch chat history",
          });
        }
      });

      // Unified fetch: client can request and receive on recivedmessages
      socket.on("fetchRecivedMessages", async (data, ack) => {
        try {
          const payload = parseSocketPayload(data) || data || {};
          const userId = payload.userId || payload.user_id;
          const listenerId = payload.listenerId || payload.listener_id;
          const sessionId = payload.sessionId || payload.session_id;
          const allFlag =
            payload.all === true ||
            String(payload.page || "").toLowerCase() === "all" ||
            String(
              payload.pageSize || payload.page_size || ""
            ).toLowerCase() === "all" ||
            Number(payload.pageSize || payload.page_size) === -1;
          const page = allFlag ? 1 : Number(payload.page) || 1;
          const pageSize = allFlag
            ? undefined
            : Number(payload.pageSize || payload.page_size) || 50;

          if (!userId || !listenerId || !sessionId) {
            return logAndEmit(socket, "error", {
              message:
                "Missing required parameters: userId, listenerId, or sessionId",
            });
          }

          const offset = allFlag ? undefined : (page - 1) * pageSize;
          const messages = await Chat.findAndCountAll({
            where: {
              user_id: userId,
              listener_id: listenerId,
              session_id: sessionId,
              is_deleted: false,
              status: "active",
            },
            order: [["createdAt", "DESC"]],
            limit: pageSize,
            offset: offset,
          });

          const formattedMessages = messages.rows.map((msg) => ({
            id: msg.id,
            userId: msg.user_id,
            listenerId: msg.listener_id,
            sessionId: msg.session_id,
            message: msg.message,
            messageType: msg.message_type,
            sentBy: msg.sent_by || null,
            timestamp: msg.createdAt,
            isDelivered: msg.is_delivered,
            isRead: msg.is_read,
            deliveredAt: msg.delivered_at,
            readAt: msg.read_at,
            reactions: Array.isArray(msg.reactions) ? msg.reactions : [],
          }));

          const historyPayload = {
            messages: formattedMessages.reverse(),
            totalCount: messages.count,
            currentPage: page,
            totalPages: allFlag ? 1 : Math.ceil(messages.count / pageSize),
            all: !!allFlag,
            pageSize: allFlag ? messages.count : pageSize,
          };
          socket.emit("recivedmessages", historyPayload);
          // Echo back on the request event name for Postman convenience
          socket.emit("fetchRecivedMessages", historyPayload);
          if (typeof ack === "function") {
            ack({ status: "ok", ...historyPayload });
          }
        } catch (error) {
          console.error("Error fetching recivedmessages:", error);
          logAndEmit(socket, "error", {
            message: "Failed to fetch recivedmessages",
          });
        }
      });

      // Recent chats for user using Inbox model
      socket.on("recentChat", async (data) => {
        console.log("recentChat raw data:", data, "(type:", typeof data, ")");
        try {
          const payload = parseSocketPayload(data);

          if (!payload) {
            console.log("recentChat: invalid payload", data);
            return logAndEmit(socket, "error", {
              message: "Invalid payload format for recentChat",
            });
          }

          // Support both camelCase and snake_case keys
          const userId = payload?.userId || payload?.user_id;
          console.log("parsed userId:", userId);
          const page = Number(payload?.page) || 1;
          const pageSize =
            Number(payload?.pageSize) || Number(payload?.page_size) || 20;

          if (!userId) {
            return logAndEmit(socket, "error", { message: "Missing userId" });
          }

          // Fetch inbox entries with all related data in a single query using joins
          const { count: total, rows: inboxEntries } =
            await Inbox.findAndCountAll({
              where: {
                owner_id: userId,
                is_deleted: false,
                is_archived: false,
              },
              include: [
                {
                  model: Database.user,
                  as: "peer",
                  attributes: [
                    "id",
                    "is_video_call_option",
                    "is_audio_call_option",
                    "is_chat_option",
                    "is_online",
                    "is_session_running",
                  ],
                  required: false,
                  include: [
                    {
                      model: Database.listenerProfile,
                      as: "listenerProfileData",
                      required: false,
                      attributes: [
                        "listenerId",
                        "display_name",
                        "display_image",
                        "image",
                        "voice_charge",
                        "chat_charge",
                        "video_charge",
                      ],
                    },
                  ],
                },
                {
                  model: Database.session,
                  as: "recentSession",
                  required: false,
                  attributes: [
                    "id",
                    "type",
                    "start_time",
                    "end_time",
                    "total_duration",
                    "status",
                  ],
                },
              ],
              order: [
                ["updatedAt", "DESC"], // Then by last message time
              ],
              limit: pageSize,
              offset: (page - 1) * pageSize,
              distinct: true, // Required for accurate count with includes
            });

          // Batch fetch online status for all peers
          const peerIds = inboxEntries.map((inbox) => inbox.peer_id);
          const onlineStatusMap = {};
          await Promise.all(
            peerIds.map(async (peerId) => {
              try {
                const listenerRecord = await store.getUser(peerId);
                onlineStatusMap[peerId] = !!listenerRecord?.socketId;
              } catch (e) {
                onlineStatusMap[peerId] = false;
              }
            })
          );

          // Batch fetch blocked listeners for the user (userId blocks listenerId)
          const blockedListeners = await BlockedListener.findAll({
            where: {
              userId: userId,
              listenerId: { [Op.in]: peerIds },
            },
            attributes: ["listenerId"],
            raw: true, // Return plain objects for better performance
          });

          // Batch fetch muted listeners for the user (user mutes listener)
          const mutedListeners = peerIds.length
            ? await MutedListener.findAll({
              where: {
                userId: userId,
                listenerId: { [Op.in]: peerIds },
              },
              attributes: ["listenerId"],
              raw: true,
            })
            : [];

          // Create a map of blocked listener IDs for quick lookup
          const blockedListenerMap = {};
          blockedListeners.forEach((block) => {
            blockedListenerMap[block.listenerId] = true;
          });

          // Create a map of muted listener IDs for quick lookup
          const mutedListenerMap = {};
          mutedListeners.forEach((m) => {
            mutedListenerMap[m.listenerId] = true;
          });

          // Batch fetch listeners who have blocked this user (listener -> user)
          const blockedByListener = peerIds.length
            ? await BlockedUser.findAll({
              where: {
                listenerId: { [Op.in]: peerIds },
                userId: userId,
              },
              attributes: ["listenerId"],
              raw: true,
            })
            : [];

          // Batch fetch listeners who have muted this user (listener -> user)
          const mutedByListener = peerIds.length
            ? await MutedUser.findAll({
              where: {
                listenerId: { [Op.in]: peerIds },
                userId: userId,
              },
              attributes: ["listenerId"],
              raw: true,
            })
            : [];

          const blockedByListenerMap = {};
          blockedByListener.forEach((b) => {
            blockedByListenerMap[b.listenerId] = true;
          });

          const mutedByListenerMap = {};
          mutedByListener.forEach((m) => {
            mutedByListenerMap[m.listenerId] = true;
          });

          // Build final response
          const chats = inboxEntries.map((inbox) => {
            const peer = inbox.peer || {};
            const prof =
              peer.listenerProfileData?.[0] || peer.listenerProfileData || {};

            // Process session data if exists
            let lastLog = null;
            if (inbox.recentSession) {
              const lastSession = inbox.recentSession;
              let eventType = "Call Session";
              let icon = "call";
              let duration = lastSession.total_duration
                ? `${lastSession.total_duration} Min`
                : null;
              if (
                lastSession.type &&
                lastSession.type.toLowerCase() === "video"
              ) {
                eventType = "Video Call Session";
                icon = "video";
              } else if (
                lastSession.type &&
                lastSession.type.toLowerCase() === "chat"
              ) {
                eventType = "Chat Session";
                icon = "chat";
              }

              lastLog = {
                id: lastSession.id,
                eventType,
                icon,
                startTime: lastSession.start_time,
                endTime: lastSession.end_time,
                duration,
                status: lastSession.status,
              };
            } else {
              lastLog = {
                id: "",
                eventType: inbox.last_message_type,
                icon: "",
                startTime: inbox.updatedAt,
                endTime: null,
                duration: 0,
                status: "",
              };
            }

            const isOnline = onlineStatusMap[inbox.peer_id] || false;
            // Flags for whether the user has blocked/muted the listener
            const isBlockedByUser = !!blockedListenerMap[inbox.peer_id];
            const isMutedByUser = !!mutedListenerMap[inbox.peer_id];
            // Flags for whether the listener has blocked/muted the user
            const isBlockedByListener = !!blockedByListenerMap[inbox.peer_id];
            const isMutedByListener = !!mutedByListenerMap[inbox.peer_id];

            return {
              listenerId: inbox.peer_id,
              displayName: prof.display_name || null,
              image: prof.display_image || prof.image || null,
              voice_charge: prof.voice_charge || "0",
              chat_charge: prof.chat_charge || "0",
              video_charge: prof.video_charge || "0",
              // Availability flags from DB (authoritative), plus live socket status
              is_video_call_option: !!peer.is_video_call_option || false,
              is_audio_call_option: !!peer.is_audio_call_option || false,
              is_chat_option: !!peer.is_chat_option || false,
              is_online: !!peer.is_online || false,
              is_session_running: !!peer.is_session_running || false,
              isOnline,
              isBlockedByListener, // Whether the listener has blocked this user
              isMutedByListener, // Whether the listener has muted this user
              isBlockedByUser, // Whether the user has blocked this listener
              isMutedByUser, // Whether the user has muted this listener
              lastLog,
              unreadCount: inbox.unread_count || 0,
              //lastMessage: inbox.last_message || null,
              //lastMessageType: inbox.last_message_type || null,
              //lastMessageAt: inbox.last_message_at || null,
              //isPinned: inbox.is_pinned || false,
              //isMuted: inbox.is_muted || false,
            };
          });

          socket.emit("recentChat", {
            message: "Recent chats fetched",
            total,
            page,
            pageSize,
            chats,
          });
        } catch (err) {
          console.error("Error fetching recent chats:", err);
          logAndEmit(socket, "error", {
            message: "Error fetching recent chats",
            error: err.message,
          });
        }
      });

      // Recent chats view for listener using Inbox model (shows users as Anonymous unless a nickname exists)
      socket.on("recentChatListener", async (data) => {
        console.log(
          "recentChatListener raw data:",
          data,
          "(type:",
          typeof data,
          ")"
        );
        try {
          const payload = parseSocketPayload(data);
          if (!payload) {
            console.log("recentChatListener: invalid payload", data);
            return logAndEmit(socket, "error", {
              message: "Invalid payload format for recentChatListener",
            });
          }

          const listenerId = payload?.listenerId || payload?.listener_id;
          const page = Number(payload?.page) || 1;
          const pageSize =
            Number(payload?.pageSize) || Number(payload?.page_size) || 20;

          if (!listenerId)
            return logAndEmit(socket, "error", {
              message: "Missing listenerId",
            });

          // Fetch inbox entries for this listener (listener is the owner)
          const { count: total, rows: inboxEntries } =
            await Inbox.findAndCountAll({
              where: {
                owner_id: listenerId,
                is_deleted: false,
                is_archived: false,
              },
              include: [
                {
                  model: Database.user,
                  as: "peer",
                  attributes: ["id", "is_session_running", "is_online"],
                  required: false,
                },
                {
                  model: Database.session,
                  as: "recentSession",
                  required: false,
                  attributes: [
                    "id",
                    "type",
                    "start_time",
                    "end_time",
                    "total_duration",
                    "status",
                  ],
                },
              ],
              order: [
                ["updatedAt", "DESC"], // Then by last message time
              ],
              limit: pageSize,
              offset: (page - 1) * pageSize,
              distinct: true, // Required for accurate count with includes
            });

          const userIds = inboxEntries.map((inbox) => inbox.peer_id);

          // Batch fetch online status for all users
          const onlineStatusMap = {};
          await Promise.all(
            userIds.map(async (userId) => {
              try {
                const userRecord = await store.getUser(userId);
                onlineStatusMap[userId] = !!userRecord?.socketId;
              } catch (e) {
                onlineStatusMap[userId] = false;
              }
            })
          );

          // Load nicknames in bulk for this listener
          const nameRecords = userIds.length
            ? await UserName.findAll({
              where: { listenerId: listenerId, userId: userIds },
              attributes: ["listenerId", "userId", "name", "image"],
            })
            : [];

          const nameMap = {};
          const imageMap = {};
          nameRecords.forEach((r) => {
            nameMap[r.userId] = r.name;
            imageMap[r.userId] = r.image;
          });

          // Load favorites in bulk
          const favoriteRecords = userIds.length
            ? await FavoriteUsers.findAll({
              where: { listenerId, userId: userIds },
              attributes: ["userId"],
            })
            : [];

          const favoriteSet = new Set(favoriteRecords.map((f) => f.userId));

          // Batch fetch blocked users for the listener (listenerId blocks userId)
          const blockedUsers = userIds.length
            ? await BlockedUser.findAll({
              where: {
                listenerId: listenerId,
                userId: { [Op.in]: userIds },
              },
              attributes: ["userId"],
              raw: true, // Return plain objects for better performance
            })
            : [];

          // Batch fetch muted users for the listener (listener mutes user)
          const mutedUsers = userIds.length
            ? await MutedUser.findAll({
              where: {
                listenerId: listenerId,
                userId: { [Op.in]: userIds },
              },
              attributes: ["userId"],
              raw: true,
            })
            : [];

          // Batch fetch whether each user has blocked/muted this listener (user -> listener)
          const blockedByUserMap = {};
          const mutedByUserMap = {};
          if (userIds.length) {
            const blockedByUsers = await BlockedListener.findAll({
              where: {
                userId: { [Op.in]: userIds },
                listenerId: listenerId,
              },
              attributes: ["userId"],
              raw: true,
            });
            blockedByUsers.forEach((b) => {
              blockedByUserMap[b.userId] = true;
            });

            const mutedByUsers = await MutedListener.findAll({
              where: {
                userId: { [Op.in]: userIds },
                listenerId: listenerId,
              },
              attributes: ["userId"],
              raw: true,
            });
            mutedByUsers.forEach((m) => {
              mutedByUserMap[m.userId] = true;
            });
          }

          // Create a map of blocked user IDs for quick lookup
          const blockedUserMap = {};
          blockedUsers.forEach((block) => {
            blockedUserMap[block.userId] = true;
          });

          // Create a map of muted user IDs for quick lookup
          const mutedUserMap = {};
          mutedUsers.forEach((m) => {
            mutedUserMap[m.userId] = true;
          });

          // Build final response
          const chats = inboxEntries.map((inbox) => {
            const userId = inbox.peer_id;
            const nickname = nameMap[userId] || null;
            const image = imageMap[userId] || null;

            // Process session data if exists
            let lastLog = null;
            if (inbox.recentSession) {
              const lastSession = inbox.recentSession;
              let eventType = "Call Session";
              let icon = "call";
              let duration = lastSession.total_duration
                ? `${lastSession.total_duration} Min`
                : null;
              if (
                lastSession.type &&
                lastSession.type.toLowerCase() === "video"
              ) {
                eventType = "Video Call Session";
                icon = "video";
              } else if (
                lastSession.type &&
                lastSession.type.toLowerCase() === "chat"
              ) {
                eventType = "Chat Session";
                icon = "chat";
              }

              lastLog = {
                id: lastSession.id,
                eventType,
                icon,
                startTime: lastSession.start_time,
                endTime: lastSession.end_time,
                duration,
                status: lastSession.status,
              };
            } else {
              lastLog = {
                id: "",
                eventType: inbox.last_message_type,
                icon: "",
                startTime: inbox.updatedAt,
                endTime: null,
                duration: 0,
                status: "",
              };
            }

            const isBlockedByListener = !!blockedUserMap[userId];
            const isMutedByListener = !!mutedUserMap[userId];
            const isBlockedByUser = !!blockedByUserMap[userId];
            const isMutedByUser = !!mutedByUserMap[userId];
            const peer = inbox.peer || {};
            const isOnline = onlineStatusMap[userId] || false;

            return {
              userId: userId,
              displayName: nickname || "Anonymous",
              image: image || null,
              lastLog,
              isFavorite: favoriteSet.has(userId) ? true : false,
              isBlockedByListener, // Whether the user is blocked by the listener
              isMutedByListener, // Whether the user is muted by the listener
              isBlockedByUser, // Whether the user has blocked the listener
              isMutedByUser, // Whether the user has muted the listener
              is_session_running: !!peer.is_session_running || false,
              is_online: !!peer.is_online || isOnline || false,
              isOnline,
              unreadCount: inbox.unread_count || 0,
            };
          });

          socket.emit("recentChatListener", {
            message: "Recent users for listener fetched",
            total,
            page,
            pageSize,
            chats,
          });
        } catch (err) {
          console.error("Error in recentChatListener:", err);
          logAndEmit(socket, "error", {
            message: "Error fetching recent users for listener",
            error: err.message,
          });
        }
      });

      socket.on("typingStart", async (data) => {
        try {
          const userId = data.userId;
          const listenerId = data.listenerId;
          const sessionId = data.sessionId;

          // Validate required parameters
          if (!userId || !listenerId || !sessionId) {
            return logAndEmit(socket, "error", {
              message:
                "Missing required parameters: userId, listenerId, or sessionId",
            });
          }

          const listenerSocket = await store.getUser(listenerId);
          if (listenerSocket?.socketId) {
            io.to(listenerSocket.socketId).emit("userTyping", {
              userId,
              listenerId,
              sessionId,
              isTyping: true,
            });
          }
        } catch (error) {
          console.error("Error handling typing start:", error);
        }
      });

      socket.on("typingStop", async (data) => {
        try {
          const userId = data.userId;
          const listenerId = data.listenerId;
          const sessionId = data.sessionId;

          // Validate required parameters
          if (!userId || !listenerId || !sessionId) {
            return logAndEmit(socket, "error", {
              message:
                "Missing required parameters: userId, listenerId, or sessionId",
            });
          }

          const listenerSocket = await store.getUser(listenerId);
          if (listenerSocket?.socketId) {
            io.to(listenerSocket.socketId).emit("userTyping", {
              userId,
              listenerId,
              sessionId,
              isTyping: false,
            });
          }
        } catch (error) {
          console.error("Error handling typing stop:", error);
        }
      });

      socket.on("deleteMessage", async (data) => {
        try {
          const messageId = data.messageId;
          const userId = data.userId;
          const deletedBy = data.deletedBy;

          // Validate required parameters
          if (!messageId || !userId || !deletedBy) {
            return logAndEmit(socket, "error", {
              message:
                "Missing required parameters: messageId, userId, or deletedBy",
            });
          }

          const message = await Chat.findOne({ where: { id: messageId } });
          if (!message) {
            return logAndEmit(socket, "error", {
              message: "Message not found",
            });
          }

          // Check if user has permission to delete
          if (message.user_id !== userId && message.listener_id !== userId) {
            return logAndEmit(socket, "error", {
              message: "Unauthorized to delete message",
            });
          }

          await Chat.update(
            {
              is_deleted: true,
              deleted_by: deletedBy,
            },
            { where: { id: messageId } }
          );

          // Notify both users about message deletion
          const userSocket = await store.getUser(message.user_id);
          const listenerSocket = await store.getUser(message.listener_id);

          if (userSocket?.socketId) {
            io.to(userSocket.socketId).emit("messageDeleted", { messageId });
          }
          if (listenerSocket?.socketId) {
            io.to(listenerSocket.socketId).emit("messageDeleted", {
              messageId,
            });
          }
        } catch (error) {
          console.error("Error deleting message:", error);
          logAndEmit(socket, "error", { message: "Failed to delete message" });
        }
      });

      socket.on("refreshListenerWallet", (data) => {
        refreshListenerWallet("", data.listenerId);
      });

      socket.on("refreshUserWallet", (data) => {
        refreshUserWallet("", data.userId);
      });

      // Handle disconnect
      socket.on("disconnect", async (reason) => {
        try {
          // Detect if disconnect was triggered by server (network issues, timeout, etc.)
          const isServerSideDisconnect = [
            "ping timeout",
            //"transport close",
            //"transport error",
            //"server shutting down"
          ].includes(reason);

          console.log(`Socket disconnect - Reason: ${reason}, Server-side: ${isServerSideDisconnect}`);

          const userRecord = await store.getUserSocket(socket.id);
          if (socket.data.listenerActivityTimeout) {
            const { totalActiveMinutes, listenerActivities } =
              calcListenerActivityTime(userRecord.userId);

            socket.emit("listenerActivityUpdate", {
              message: "Updated listener stats",
              totalActiveMinutes,
              listenerActivities,
            });

            clearTimeout(socket.data.listenerActivityTimeout);
            delete socket.data.listenerActivityTimeout;
            console.log("Stopped tracking manually.");
          }
          console.log("socket-interval", socket.data.listenerActivityTimeout);

          if (!userRecord) return;

          const { userId } = userRecord;
          console.log("disconnect-------------------id", userId);

          // Update lastSeen in database for IP+UA re-association
          if (socket.userId) {
            await store.updateLastSeen(socket.userId);
          } else if (userId) {
            await store.updateLastSeen(userId);
          }

          const user = await Auth.findOne({
            where: { id: userId, role: "listener" },
          });

          if (user) {
            // ============================================
            // CUSTOM CODE FOR SERVER-SIDE DISCONNECTS
            // ============================================
            // This block executes only when disconnect is detected by server
            // (e.g., internet off, network timeout, etc.)
            if (isServerSideDisconnect) {
              user.is_internet_disconnected = true;
            }
            user.is_online = false;
            await user.save();
          }
          // ============================================
          console.log("socket-interval", socket.data.listenerActivityTimeout);
          if (socket.data.listenerActivityTimeout && user) {
            clearTimeout(socket.data.listenerActivityTimeout);
            delete socket.data.listenerActivityTimeout;
            console.log("Stopped tracking manually.");
          }
          console.log("socket-interval", socket.data.listenerActivityTimeout);
          const activeSession = await Session.findOne({
            where: {
              [Op.or]: [{ user_id: userId }, { listener_id: userId }],
              status: "active",
            },
          });

          console.log("activeSession", activeSession);

          if (activeSession) {
            console.log("In Side activeSession");
            const {
              user_id: sessionUserId,
              listener_id: sessionListenerId,
              id: sessionId,
              type,
              start_time,
            } = activeSession;

            const sessionEndPayload = {
              userId: sessionUserId,
              listenerId: sessionListenerId,
              sessionId,
              reason: "Socket disconnected",
              type,
              sessionEndedBy: "network",
              start: start_time,
              end: new Date(),
            };

            // Get active user sockets
            const sessionUserSocket = await store.getUser(sessionUserId);
            const listenerSocket = await store.getUser(sessionListenerId);
            await store.setUser(sessionListenerId, "", "", null);
            await store.setUser(sessionUserId, "", "", null);

            console.log("sessionUserSocket", sessionUserSocket);
            console.log("listenerSocket", listenerSocket);
            if (sessionUserSocket) {
              console.log(
                "In Side sessionUserSocket",
                sessionUserSocket.socketId
              );
              io.to(sessionUserSocket.socketId).emit(
                "sessionEnded",
                sessionEndPayload
              );
            }
            if (listenerSocket) {
              console.log("In Side sessionUserSocket", listenerSocket.socketId);
              io.to(listenerSocket.socketId).emit(
                "sessionEnded",
                sessionEndPayload
              );
            }

            const {
              endSession,
            } = require("../controllers/user/session/session");
            await endSession({ sessionId, reason: "Socket disconnected" });
          }
          const user2 = await Auth.findOne({
            where: { id: userId, role: "user" },
          });
          // Update user status
          if (user2) {
            await Auth.update(
              {
                is_online: false,
                last_seen: new Date(),
                is_video_call_option: false,
                is_chat_option: false,
                is_audio_call_option: false,
              },
              { where: { id: userId } }
            );

            io.emit("updatedUserData", {
              userId: userId,
              is_session_running: false,
              is_online: false,
            });
          }

          if (user) {
            // Get the most recent activity for this listener
            const lastActivity = await ListenerActivity.findOne({
              where: { listenerId: user.id },
              order: [["timestamp", "DESC"]],
            });

            // Only create a new "inactive" entry if the last one was "active"
            if (!lastActivity || lastActivity.status === "active") {
              await ListenerActivity.create({
                listenerId: user.id,
                status: "inactive",
                timestamp: new Date(),
              });
            }

            // await Auth.update(
            //   {
            //     is_online: false,
            //     is_video_call_option: false,
            //     is_chat_option: false,
            //     is_audio_call_option: false,
            //   },
            //   { where: { id: userId } }
            // );
          }

          // Delete active user
          await store.deleteUser(userId);

          // Emit updated list
          const activeUsersList = await store.getAllUsers();
          io.emit("activeUsersUpdate", activeUsersList);

          if (user) {
            const listenersDatas = await getListener(user.id);
            if (listenersDatas) {
              io.emit("updatedListenerData", listenersDatas);
              console.log("updatedListenerData emitted for listener");
            }
            const userDatas = await getUser(userId);
            if (userDatas) {
              io.emit("updatedUserData", userDatas);
            }
          }
        } catch (err) {
          console.error("Error during disconnect:", err);
        } finally {
          socket.removeAllListeners();
        }
      });
    });
  }
};

const startSessionSocket = (roomID, token) => {
  io.emit("session_started", { roomID, token });
};

const emitSessionData = (roomID, data) => {
  io.to(roomID).emit("sessionUpdate", data);
};

const endSessionSocket = (roomID, reason) => {
  io.to(roomID).emit("session_ended", { reason });
};
const getSocket = () => io;

const refreshListenerWallet = async (socketId, listenerId) => {
  let listenerSocket = socketId;
  if (!listenerSocket) {
    const listener = await store.getUser(listenerId);
    listenerSocket = listener?.socketId;
  }

  const wallet = await listenerWallet.findOne({
    where: { listener_id: listenerId },
  });
  console.log("Refreshing listener wallet:", {
    listenerId,
    balance: wallet?.balance,
  });
  // const io = getSocket();
  io.to(listenerSocket).emit("refreshWallet", {
    balance: wallet.balance || 0,
  });
  // socket.emit("refreshWallet", {
  //   balance: wallet.balance || 0,
  // });
  console.log("Event emitted to socket:", listenerSocket);
};

const refreshUserWallet = async (socketId, userId) => {
  let userSocket = socketId;
  if (!userSocket) {
    const user = await store.getUser(userId);
    userSocket = user?.socketId;
  }
  const wallet = await Wallet.findOne({ where: { user_id: userId } });
  console.log("Refreshing user wallet:", { userId, balance: wallet?.balance });
  io.to(userSocket).emit("refreshWallet", { balance: wallet.balance || 0 });
  console.log("Event emitted to socket:", userSocket);
};

const safeParseJSON = (value) => {
  try {
    const parsed = JSON.parse(value);
    return typeof parsed === "string" ? JSON.parse(parsed) : parsed;
  } catch {
    return [];
  }
};

// Robust parser for socket payloads. Accepts objects, valid JSON strings,
// and common JS object-literal strings (unquoted keys, single quotes, trailing commas).
/**
 * Update inbox entries when a new session starts
 * Creates or updates inbox for both user and listener
 */
const updateInbox = async (
  type,
  sessionId,
  userId,
  listenerId,
  lastMessageType
) => {
  try {
    if (!userId || !listenerId) {
      console.warn("updateInbox: Missing required parameters");
      return;
    }

    // Update inbox for user (user is owner, listener is peer)
    const [userInbox, userCreated] = await Inbox.findOrCreate({
      where: {
        owner_id: userId,
        peer_id: listenerId,
      },
      defaults: {
        owner_id: userId,
        peer_id: listenerId,
        recent_session_id: sessionId,
        unread_count: 1,
        is_pinned: false,
        is_muted: false,
        is_archived: false,
        is_deleted: false,
        ...(lastMessageType && { last_message_type: lastMessageType }),
      },
    });

    if (!userCreated) {
      const updates = { recent_session_id: sessionId };
      if (lastMessageType) {
        updates.last_message_type = lastMessageType;
      }
      updates.unread_count = updates.unread_count + 1;
      await userInbox.update(updates);
    }

    // Update inbox for listener (listener is owner, user is peer)
    const [listenerInbox, listenerCreated] = await Inbox.findOrCreate({
      where: {
        owner_id: listenerId,
        peer_id: userId,
      },
      defaults: {
        owner_id: listenerId,
        peer_id: userId,
        recent_session_id: sessionId,
        unread_count: 1,
        is_pinned: false,
        is_muted: false,
        is_archived: false,
        is_deleted: false,
        ...(lastMessageType && { last_message_type: lastMessageType }),
      },
    });

    if (!listenerCreated) {
      const updates = { recent_session_id: sessionId };
      if (lastMessageType) {
        updates.last_message_type = lastMessageType;
      }
      updates.unread_count = updates.unread_count + 1;
      await listenerInbox.update(updates);
    }

    console.log(
      `✅ Updated inbox entries for session ${sessionId} (user: ${userId}, listener: ${listenerId})`
    );
  } catch (error) {
    console.error("Error updating inbox on session start:", error);
    // Don't throw - inbox update failure shouldn't break session creation
  }
};

const parseSocketPayload = (data) => {
  if (!data && data !== 0) return null;
  if (typeof data === "object") return data;
  if (typeof data !== "string") return null;

  // First try strict JSON.parse
  try {
    return JSON.parse(data);
  } catch (err) {
    // Attempt to sanitize common non-JSON formats:
    // 1) replace single quotes with double quotes
    // 2) quote unquoted keys: { key: ... } -> { "key": ... }
    // 3) remove trailing commas before } or ]
    let s = data.trim();
    // Replace smart quotes if any
    s = s.replace(/[“”‘’]/g, '"');
    // Replace single quotes with double quotes
    s = s.replace(/'/g, '"');
    // Quote unquoted keys (handles keys with letters, digits, underscore)
    s = s.replace(/([,{\s])([A-Za-z0-9_\-]+)\s*:/g, '$1"$2":');
    // Remove trailing commas
    s = s.replace(/,\s*([}\]])/g, "$1");

    try {
      return JSON.parse(s);
    } catch (err2) {
      // Give up
      return null;
    }
  }
};

const listenersList = async (
  socket,
  {
    page = 1,
    pageSize = 10,
    gender,
    age,
    service = [],
    topic = [],
    languages = [],
    search = "",
    userId = null,
  }
) => {
  try {
    const offset = (page - 1) * pageSize;
    const limit = parseInt(pageSize);

    // 1 Build dynamic WHERE clauses
    const whereClauses = ["u.role = 'listener'", "u.is_soft_delete = false"];
    const replacements = {};
    let userIdJoin = "",
      userIdSelect = "";
    if (userId) {
      userIdJoin = `, un.name AS userName
              , un.image AS userImage`;
      userIdSelect = `
              LEFT JOIN user_names un 
              ON un.listenerId = u.id
              AND un.userId = :userId`;
      replacements.userId = userId;
    }
    if (search) {
      whereClauses.push("lp.display_name LIKE :search");
      replacements.search = `%${search}%`;
    }

    if (gender) {
      whereClauses.push("lp.gender = :gender");
      replacements.gender = gender;
    }

    if (age) {
      const [minAge, maxAge] = age.split("-").map(Number);
      whereClauses.push("lp.age BETWEEN :minAge AND :maxAge");
      replacements.minAge = minAge;
      replacements.maxAge = maxAge;
    }

    if (service.length) {
      whereClauses.push("JSON_OVERLAPS(lp.service, :service)");
      replacements.service = JSON.stringify(service);
    }

    if (topic.length) {
      whereClauses.push("JSON_OVERLAPS(lp.topic, :topic)");
      replacements.topic = JSON.stringify(topic);
    }

    if (languages.length) {
      whereClauses.push("JSON_OVERLAPS(lp.languages, :languages)");
      replacements.languages = JSON.stringify(languages);
    }

    const whereSQL = whereClauses.length
      ? "WHERE " + whereClauses.join(" AND ")
      : "";

    // 3 Count total records
    const countQuery = `
      SELECT COUNT(*) AS total
      FROM users u
      JOIN listenerProfiles lp ON lp.listenerId = u.id
      ${whereSQL};
    `;
    const result = await Database.sequelize.query(countQuery, {
      replacements,
      type: Database.sequelize.QueryTypes.SELECT,
    });
    const totalRecords = result?.[0]?.total || 0;

    // 3 Fetch paginated listener data using pre-stored totals
    const dataQuery = `
            SELECT
              u.id,
              u.is_video_call_option,
              u.is_audio_call_option,
              u.is_chat_option,
              u.is_session_running,
              u.is_online,
              u.createdAt AS userCreatedAt,
              lp.id AS profileId,
              lp.display_name,
              lp.gender,
              lp.age,
              lp.topic,
              lp.languages,
              lp.about,
              lp.image,
              lp.voice_charge,
              lp.chat_charge,
              lp.video_charge,
              lp.total_feedbacks AS totalFeedbacks,
              lp.average_rating AS averageRating,
              lp.total_duration_minutes AS totalDurationMinutes,
              lp.createdAt AS profileCreatedAt
              ${userIdJoin}
            FROM users u
            JOIN listenerProfiles lp ON lp.listenerId = u.id
            ${userIdSelect}
            ${whereSQL}
            ORDER BY u.is_online DESC, u.is_session_running ASC, u.id ASC
            LIMIT :limit OFFSET :offset;
          `;

    const listeners = await Database.sequelize.query(dataQuery, {
      replacements: { ...replacements, limit, offset },
      type: Database.sequelize.QueryTypes.SELECT,
    });

    // Batch fetch blocked listeners for the user (userId blocks listenerId)
    const blockedListenerMap = {};
    if (userId && listeners.length > 0) {
      const listenerIds = listeners.map((listener) => listener.id);
      const blockedListeners = await BlockedListener.findAll({
        where: {
          userId: userId,
          listenerId: { [Op.in]: listenerIds },
        },
        attributes: ["listenerId"],
        raw: true, // Return plain objects for better performance
      });

      blockedListeners.forEach((block) => {
        blockedListenerMap[block.listenerId] = true;
      });
    }

    // Batch fetch muted listeners for the user (user mutes listenerId)
    const mutedListenerMap = {};
    if (userId && listeners.length > 0) {
      const listenerIds = listeners.map((listener) => listener.id);
      const mutedListeners = await MutedListener.findAll({
        where: {
          userId: userId,
          listenerId: { [Op.in]: listenerIds },
        },
        attributes: ["listenerId"],
        raw: true,
      });

      mutedListeners.forEach((mute) => {
        mutedListenerMap[mute.listenerId] = true;
      });
    }

    // Batch fetch whether each listener has blocked/muted this user (listener -> user)
    const blockedByListenerMap = {};
    const mutedByListenerMap = {};
    if (userId && listeners.length > 0) {
      const listenerIds = listeners.map((listener) => listener.id);
      const blockedByListener = await BlockedUser.findAll({
        where: {
          listenerId: { [Op.in]: listenerIds },
          userId: userId,
        },
        attributes: ["listenerId"],
        raw: true,
      });
      blockedByListener.forEach((b) => {
        blockedByListenerMap[b.listenerId] = true;
      });

      const mutedByListener = await MutedUser.findAll({
        where: {
          listenerId: { [Op.in]: listenerIds },
          userId: userId,
        },
        attributes: ["listenerId"],
        raw: true,
      });
      mutedByListener.forEach((m) => {
        mutedByListenerMap[m.listenerId] = true;
      });
    }

    // 4 Map results for client
    const processedUsers = listeners.map((row) => {
      const formattedDuration =
        !row.totalDurationMinutes || row.totalDurationMinutes < 1
          ? `${(row.totalDurationMinutes * 60 || 0).toFixed(0)} sec`
          : row.totalDurationMinutes < 60
            ? `${row.totalDurationMinutes.toFixed(2)} min`
            : `${(row.totalDurationMinutes / 60).toFixed(2)} hr`;

      const isBlockedByUser = userId ? !!blockedListenerMap[row.id] : false;
      const isMutedByUser = userId ? !!mutedListenerMap[row.id] : false;
      const isBlockedByListener = userId
        ? !!blockedByListenerMap[row.id]
        : false;
      const isMutedByListener = userId ? !!mutedByListenerMap[row.id] : false;

      return {
        id: row.id,
        is_video_call_option: row.is_video_call_option,
        is_audio_call_option: row.is_audio_call_option,
        is_chat_option: row.is_chat_option,
        is_session_running: row.is_session_running,
        is_online: row.is_online,
        createdAt: row.userCreatedAt,
        voice_charge: row.voice_charge,
        chat_charge: row.chat_charge,
        video_charge: row.video_charge,
        userName: row.userName || "Anonymous",
        userImage: row.userImage || "",
        isBlockedByListener, // Whether the listener has blocked this user
        isMutedByListener, // Whether the listener has muted this user
        isBlockedByUser, // Whether the user has blocked this listener
        isMutedByUser, // Whether the user has muted this listener
        listenerProfileData: {
          id: row.profileId,
          displayName: row.display_name,
          gender: row.gender,
          age: row.age,
          topic: row.topic || [],
          languages: row.languages || [],
          about: row.about,
          image: row.image,
          createdAt: row.profileCreatedAt,
        },
        feedbackStats: {
          totalCount: row.totalFeedbacks || 0,
          averageRating: parseFloat(row.averageRating || 0).toFixed(2),
        },
        sessionStats: {
          totalDurationMinutes: row.totalDurationMinutes || 0,
          formattedDuration,
        },
      };
    });

    // 5 Emit response
    socket.emit("listenersList", {
      totalRecords,
      totalPages: Math.ceil(totalRecords / pageSize),
      currentPage: page,
      pageSize,
      users: processedUsers,
    });

    console.log(`✅ Sent ${processedUsers.length} listeners`);
  } catch (error) {
    console.error("❌ Error fetching listeners list:", error);
    socket.emit("error", { message: "Internal server error" });
  }
};

const storyList = async (socket, { page, pageSize }) => {
  try {
    const offset = (page - 1) * pageSize;

    const { count: totalRecords, rows: listenerStories } =
      await Database.story.findAndCountAll({
        where: { is_approved: true },
        include: [
          {
            model: Database.listenerProfile,
            as: "listenerStoryData",
            required: false,
            attributes: ["nick_name", "display_name", "display_image"],
          },
        ],
        limit: parseInt(pageSize),
        offset: parseInt(offset),
      });

    const flattenedStories = listenerStories.map((story) => {
      const { listenerStoryData, ...storyData } = story.toJSON();
      return {
        ...storyData,
        nick_name: listenerStoryData?.nick_name || null,
        display_name: listenerStoryData?.display_name || null,
        display_image: listenerStoryData?.display_image || null,
      };
    });

    socket.emit("storyList", {
      message: "Stories fetched successfully",
      totalRecords,
      totalPages: Math.ceil(totalRecords / pageSize),
      currentPage: parseInt(page),
      pageSize: parseInt(pageSize),
      StoriesList: flattenedStories,
    });
  } catch (error) {
    console.error("Error fetching stories:", error);
    socket.emit("error", {
      message: "Error fetching stories",
      error: error.message,
    });
  }
};

const toggleDataList = async (socket, { listenerId }) => {
  try {
    const toggleData = await Auth.findOne({
      where: { id: listenerId, role: "listener" },
    });

    socket.emit("toggleData", { toggleData });
  } catch (error) {
    console.error("Error Fetching Data:", error);
    socket.emit("error", {
      message: "Error Fetching Data",
      error: error.message,
    });
  }
};

const notifyPendingSessionUsers = async (listenerId) => {
  try {
    const pendingRequests = await OfflineNotification.findAll({
      where: { listenerId: listenerId, is_resent_user: false, inviteByRole: "user" },
    });

    if (!pendingRequests.length) {
      return;
    }

    const uniqueUserIds = [
      ...new Set(pendingRequests.map((request) => request.userId)),
    ];

    // Create a map of userId to type (use the first pending request's type for each user)
    const userTypeMap = {};
    pendingRequests.forEach((request) => {
      if (!userTypeMap[request.userId]) {
        userTypeMap[request.userId] = request.type || "chat";
      }
    });

    const listenerRecord = await Auth.findOne({
      where: { id: listenerId, role: "listener" },
      include: [
        {
          model: listenerProfile,
          as: "listenerProfileData",
          attributes: [
            "display_name",
            "display_image",
            "chat_charge",
            "voice_charge",
            "video_charge",
          ],
          required: false,
        },
      ],
    });

    const listenerName =
      listenerRecord?.listenerProfileData[0]?.display_name || "Listener";

    const users = await Auth.findAll({
      where: {
        id: uniqueUserIds,
        role: "user",
      },
    });

    // if (!users.length) {
    //   await OfflineNotification.destroy({ where: { listenerId } });
    //   return;
    // }

    const notificationTitle = "Listener Online";

    const notificationsToCreate = [];

    // Batch fetch blocked users for the listener (listenerId blocks userId)
    const blockedUsers = uniqueUserIds.length
      ? await BlockedUser.findAll({
        where: {
          listenerId: listenerId,
          userId: { [Op.in]: uniqueUserIds },
        },
        attributes: ["userId"],
        raw: true, // Return plain objects for better performance
      })
      : [];

    // Batch fetch muted users for the listener (listener mutes user)
    const mutedUsers = uniqueUserIds.length
      ? await MutedUser.findAll({
        where: {
          listenerId: listenerId,
          userId: { [Op.in]: uniqueUserIds },
        },
        attributes: ["userId"],
        raw: true,
      })
      : [];

    // Batch fetch whether each user has blocked/muted this listener (user -> listener)
    const blockedByUserMap = {};
    const mutedByUserMap = {};
    if (uniqueUserIds.length) {
      const blockedByUsers = await BlockedListener.findAll({
        where: {
          userId: { [Op.in]: uniqueUserIds },
          listenerId: listenerId,
        },
        attributes: ["userId"],
        raw: true,
      });
      blockedByUsers.forEach((b) => {
        blockedByUserMap[b.userId] = true;
      });

      const mutedByUsers = await MutedListener.findAll({
        where: {
          userId: { [Op.in]: uniqueUserIds },
          listenerId: listenerId,
        },
        attributes: ["userId"],
        raw: true,
      });
      mutedByUsers.forEach((m) => {
        mutedByUserMap[m.userId] = true;
      });
    }

    // Create a map of blocked user IDs for quick lookup
    const blockedUserMap = {};
    blockedUsers.forEach((block) => {
      blockedUserMap[block.userId] = true;
    });

    // Create a map of muted user IDs for quick lookup
    const mutedUserMap = {};
    mutedUsers.forEach((m) => {
      mutedUserMap[m.userId] = true;
    });

    for (const user of users) {
      const isBlockedByListener = !!blockedUserMap[user.id];
      const isMutedByListener = !!mutedUserMap[user.id];
      const isBlockedByUser = !!blockedByUserMap[user.id];
      const isMutedByUser = !!mutedByUserMap[user.id];

      // Get the type for this specific user
      const userType = userTypeMap[user.id] || "chat";
      let sessionTitle = "chat";
      if (userType === "call") {
        sessionTitle = "call";
      } else if (userType === "video") {
        sessionTitle = "video call";
      }

      // Create notification body based on user's specific type
      const notificationBody = `Hey, ${listenerName.trim()} is available to take ${sessionTitle}. Please ${sessionTitle} back.`;

      const baseMessage = {
        notification: {
          title: notificationTitle,
          body: notificationBody,
        },
        data: {
          type: "listener_online",
          sessionType: userType,
          listenerId: listenerId,
          isOnline: String(listenerRecord.is_online),
          userName: listenerRecord?.listenerProfileData[0]?.display_name,
          image: listenerRecord?.listenerProfileData[0]?.display_image,
          isVideoCallOption: String(listenerRecord.is_video_call_option),
          isAudioCallOption: String(listenerRecord.is_audio_call_option),
          isSessionRunning: String(listenerRecord.is_session_running),
          isChatOption: String(listenerRecord.is_chat_option),
          chatCharge: listenerRecord?.listenerProfileData[0]?.chat_charge,
          audioCallCharge: listenerRecord?.listenerProfileData[0]?.voice_charge,
          videoCallCharge: listenerRecord?.listenerProfileData[0]?.video_charge,
          isBlockedByListener: String(isBlockedByListener),
          isMutedByListener: String(isMutedByListener),
          isBlockedByUser: String(isBlockedByUser),
          isMutedByUser: String(isMutedByUser),
        },
      };

      const deviceType = user.device_type?.toLowerCase();
      if (deviceType === "android") {
        baseMessage.android = {
          notification: {
            sound: "default",
            priority: "high",
          },
        };
      } else if (deviceType === "ios") {
        baseMessage.apns = {
          payload: {
            aps: {
              sound: "default",
              alert: {
                title: notificationTitle,
                body: notificationBody,
              },
            },
          },
        };
        baseMessage.data = {
          ...baseMessage.data,
          type: "listener_online",
          listenerId: String(listenerId),
        };
      }

      if (user?.fcm_token) {
        baseMessage.token = user.fcm_token;
        try {
          await admin.messaging().send(baseMessage);
        } catch (error) {
          console.error(
            `Error notifying user ${user.id} about listener ${listenerId} online:`,
            error
          );
        }
      } else {
        console.warn(
          `Skipping push notification for user ${user.id}; missing fcm_token.`
        );
      }

      // notificationsToCreate.push({
      //   user_id: user.id,
      //   title: notificationTitle,
      //   body: notificationBody,
      //   is_read: false,
      // });
    }

    // if (notificationsToCreate.length) {
    //   await Notification.bulkCreate(notificationsToCreate);
    // }

    console.log(`listenerId`, listenerId);
    const [affected] = await OfflineNotification.update(
      { is_resent_user: true },
      {
        where: {
          listenerId: listenerId,
          is_resent_user: false,
          inviteByRole: "user",
        },
      }
    );
    console.log("Updated rows:", affected);
  } catch (error) {
    console.error("Error notifying users about listener availability:", error);
  }
};

const notifyPendingSessionListeners = async (userId) => {
  try {
    const pendingRequests = await OfflineNotification.findAll({
      where: { userId: userId, is_resent_user: false, inviteByRole: "listener" },
    });

    if (!pendingRequests.length) {
      return;
    }

    const uniqueListenerIds = [
      ...new Set(pendingRequests.map((request) => request.listenerId)),
    ];

    // Create a map of listenerId to type (use the first pending request's type for each listener)
    const listenerTypeMap = {};
    pendingRequests.forEach((request) => {
      if (!listenerTypeMap[request.listenerId]) {
        listenerTypeMap[request.listenerId] = request.type || "chat";
      }
    });

    const userRecord = await Auth.findOne({
      where: { id: userId, role: "user" },
    });

    const listeners = await Auth.findAll({
      where: {
        id: uniqueListenerIds,
        role: "listener",
      },
    });

    // Fetch usernames for all listeners (each listener may have different nickname for the user)
    const userNames = uniqueListenerIds.length
      ? await UserName.findAll({
        where: {
          listenerId: { [Op.in]: uniqueListenerIds },
          userId: userId,
        },
        attributes: ["listenerId", "name", "image"],
        raw: true,
      })
      : [];

    // Create a map of listenerId to nickname
    const listenerNicknameMap = {};
    userNames.forEach((nick) => {
      listenerNicknameMap[nick.listenerId] = {
        name: nick.name || "Anonymous",
        image: nick.image || "",
      };
    });

    const notificationTitle = "User Online";

    // Batch fetch blocked listeners for the user (userId blocks listenerId)
    const blockedListeners = uniqueListenerIds.length
      ? await BlockedListener.findAll({
        where: {
          userId: userId,
          listenerId: { [Op.in]: uniqueListenerIds },
        },
        attributes: ["listenerId"],
        raw: true,
      })
      : [];

    // Batch fetch muted listeners for the user (user mutes listener)
    const mutedListeners = uniqueListenerIds.length
      ? await MutedListener.findAll({
        where: {
          userId: userId,
          listenerId: { [Op.in]: uniqueListenerIds },
        },
        attributes: ["listenerId"],
        raw: true,
      })
      : [];

    // Batch fetch whether each listener has blocked/muted this user (listener -> user)
    const blockedByListenerMap = {};
    const mutedByListenerMap = {};
    if (uniqueListenerIds.length) {
      const blockedByListeners = await BlockedUser.findAll({
        where: {
          listenerId: { [Op.in]: uniqueListenerIds },
          userId: userId,
        },
        attributes: ["listenerId"],
        raw: true,
      });
      blockedByListeners.forEach((b) => {
        blockedByListenerMap[b.listenerId] = true;
      });

      const mutedByListeners = await MutedUser.findAll({
        where: {
          listenerId: { [Op.in]: uniqueListenerIds },
          userId: userId,
        },
        attributes: ["listenerId"],
        raw: true,
      });
      mutedByListeners.forEach((m) => {
        mutedByListenerMap[m.listenerId] = true;
      });
    }

    // Create a map of blocked listener IDs for quick lookup
    const blockedListenerMap = {};
    blockedListeners.forEach((block) => {
      blockedListenerMap[block.listenerId] = true;
    });

    // Create a map of muted listener IDs for quick lookup
    const mutedListenerMap = {};
    mutedListeners.forEach((m) => {
      mutedListenerMap[m.listenerId] = true;
    });

    for (const listener of listeners) {
      const isBlockedByUser = !!blockedListenerMap[listener.id];
      const isMutedByUser = !!mutedListenerMap[listener.id];
      const isBlockedByListener = !!blockedByListenerMap[listener.id];
      const isMutedByListener = !!mutedByListenerMap[listener.id];

      // Get the type for this specific listener
      const listenerType = listenerTypeMap[listener.id] || "chat";
      let sessionTitle = "chat";
      if (listenerType === "call") {
        sessionTitle = "call";
      } else if (listenerType === "video") {
        sessionTitle = "video call";
      }

      // Get nickname for this listener, default to "Anonymous"
      const nickname = listenerNicknameMap[listener.id];
      const displayName = nickname?.name || "Anonymous";
      const displayImage = nickname?.image || userRecord?.user_image || "";

      // Create notification body based on listener's specific type
      const notificationBody = `Hey, ${displayName.trim()} is available to take call. Please ${sessionTitle} back.`;

      const baseMessage = {
        notification: {
          title: notificationTitle,
          body: notificationBody,
        },
        data: {
          type: "user_online",
          sessionType: listenerType,
          userId: userId,
          isOnline: String(userRecord.is_online),
          userName: displayName,
          image: displayImage,
          isVideoCallOption: String(userRecord.is_video_call_option),
          isAudioCallOption: String(userRecord.is_audio_call_option),
          isSessionRunning: String(userRecord.is_session_running),
          isChatOption: String(userRecord.is_chat_option),
          isBlockedByUser: String(isBlockedByUser),
          isMutedByUser: String(isMutedByUser),
          isBlockedByListener: String(isBlockedByListener),
          isMutedByListener: String(isMutedByListener),
        },
      };

      const deviceType = listener.device_type?.toLowerCase();
      if (deviceType === "android") {
        baseMessage.android = {
          notification: {
            sound: "default",
            priority: "high",
          },
        };
      } else if (deviceType === "ios") {
        baseMessage.apns = {
          payload: {
            aps: {
              sound: "default",
              alert: {
                title: notificationTitle,
                body: notificationBody,
              },
            },
          },
        };
        baseMessage.data = {
          ...baseMessage.data,
          type: "user_online",
          userId: String(userId),
        };
      }

      if (listener?.fcm_token) {
        baseMessage.token = listener.fcm_token;
        try {
          await admin.messaging().send(baseMessage);
        } catch (error) {
          console.error(
            `Error notifying listener ${listener.id} about user ${userId} online:`,
            error
          );
        }
      } else {
        console.warn(
          `Skipping push notification for listener ${listener.id}; missing fcm_token.`
        );
      }
    }

    console.log(`userId`, userId);
    const [affected] = await OfflineNotification.update(
      { is_resent_user: true },
      {
        where: {
          userId: userId,
          is_resent_user: false,
          inviteByRole: "listener",
        },
      }
    );
    console.log("Updated rows:", affected);
  } catch (error) {
    console.error("Error notifying listeners about user availability:", error);
  }
};

const setAvailabilityToggle = async (socket, data) => {
  const { listenerId, is_video_call, is_audio_call, is_chat_option, isOnline } =
    data;
  console.log('Socket Data : ', JSON.stringify(data));
  try {
    const user = await Auth.findOne({
      where: { id: listenerId, role: "listener" },
    });

    if (!user) {
      return socket.emit("error", {
        message: "Listener not found",
      });
    }

    // const isOnline = !!(is_audio_call || is_video_call || is_chat_option);
    // console.log("online------", isOnline);

    await Auth.update(
      {
        is_video_call_option: is_video_call,
        is_audio_call_option: is_audio_call,
        is_chat_option: is_chat_option,
        is_online: isOnline,
        role: "listener",
      },
      { where: { id: listenerId } }
    );
    console.log("set Availability Toggle called");
    await ListenerActivity.create({
      listenerId,
      status: isOnline ? "active" : "inactive",
      timestamp: new Date(),
    });

    const listenersDatas = await getListener(listenerId);
    if (listenersDatas) {
      io.emit("updatedListenerData", listenersDatas);
    }
    const userDatas = await getUser(listenerId);
    if (userDatas) {
      io.emit("updatedUserData", userDatas);
    }
    if (isOnline) {
      await notifyPendingSessionUsers(listenerId);
      await listenerActivitySocketHandler(socket, { listenerId });
      console.log("-------------------------------------------");
    } else {
      console.log("-------------------------------------------");

      await listenerActivitySocketHandler(socket, { listenerId });
      stopListenerTracking(socket);
      await Auth.update(
        {
          last_seen: new Date(),
        },
        { where: { id: listenerId } }
      );
    }
  } catch (error) {
    console.error("Error updating listener availability:", error);
    socket.emit("error", {
      message: "Error updating listener availability",
      error: error.message,
    });
  }
};

const rechargeDataSocketHandler = async (socket, user_id) => {
  try {
    console.log("Fetching data for User ID:", user_id);

    const recharges = await userRecharge.findAll({
      where: { user_id: user_id },
      order: [["createdAt", "DESC"]],
    });

    const gifts = await Gift.findAll({
      where: { user_id: user_id },
      order: [["createdAt", "DESC"]],
    });

    const sessions = await Session.findAll({
      where: { user_id: user_id },
      order: [["createdAt", "DESC"]],
    });

    const listeners = await User.findAll({ where: { role: "listener" } });

    const giftsWithFullName = gifts.map((gift) => {
      const listener = listeners.find(
        (listener) => listener.id === gift.listener_id
      );
      return {
        ...gift.toJSON(),
        giftTo: listener ? listener.fullName : "Unknown",
      };
    });

    const sessionsWithType = sessions.map((session) => ({
      ...session.toJSON(),
      type: "session",
      sessionType: session.session_type,
    }));

    const combinedData = [
      ...recharges.map((r) => ({ ...r.toJSON(), type: "recharge" })),
      ...giftsWithFullName.map((g) => ({ ...g, type: "gift" })),
      ...sessionsWithType,
    ];

    combinedData.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));

    const io = getSocket();
    io.emit("updatedTransaction", {
      message:
        "Updated transaction data including recharges, gifts, and sessions",
      transactions: combinedData,
    });
  } catch (error) {
    console.error("Error fetching recharge data:", error);

    socket.emit("transactionError", {
      message: "Error fetching recharge and gift data",
      error: error.message,
    });
  }
};

const handleUserLogin = async (socket, userId) => {
  try {
    if (typeof userId !== "string") {
      logAndEmit(socket, "error", { message: "Invalid user ID format" });
      return;
    }

    const status = await Auth.findOne({ where: { id: userId } });

    if (status?.role === "user") {
      await Auth.update(
        {
          is_online: true,
          is_video_call_option: true,
          is_chat_option: true,
          is_audio_call_option: true,
        },
        { where: { id: userId } }
      );
      io.emit("updatedUserData", {
        userId: userId,
        is_session_running: false,
        is_online: true,
      });
      console.log("updatedUserData emitted for user");

      // Notify listeners about user being online
      await notifyPendingSessionListeners(userId);
    } else if (status?.role === "listener") {
      const { totalActiveMinutes, listenerActivities } =
        calcListenerActivityTime(userId);

      socket.emit("listenerActivityUpdate", {
        message: "Updated listener stats",
        totalActiveMinutes,
        listenerActivities,
      });

      console.log("totalActiveMinutes", totalActiveMinutes);
      console.log("listenerActivities", listenerActivities);

      if(status.is_online)
      {
        // Get the most recent activity for this listener
        const lastActivity = await ListenerActivity.findOne({
          where: { listenerId: userId },
          order: [["timestamp", "DESC"]],
        });

        // Only create a new "active" entry if the last one was "inactive"
        if (!lastActivity || lastActivity.status === "inactive") {
          await ListenerActivity.create({
            listenerId: userId,
            status: "active",
            timestamp: new Date(),
          });
        }

      }

      if (status?.is_internet_disconnected) {
        await Auth.update(
          { is_online: true, is_internet_disconnected: false },
          { where: { id: userId } }
        );
        const listenersDatas = await getListener(userId);
        if (listenersDatas) {
          io.emit("updatedListenerData", listenersDatas);
        }
      }
    }

    info = { socketId: socket.id };
    console.log("login--------", info);

    let name = "";

    if (status.role === "user") {
      name = status.fullName || "User";
    } else {
      const listener = await listenerProfile.findOne({
        where: { listenerId: userId },
      });
      name = listener?.display_name || "Listener";
      await listenerActivitySocketHandler(socket, { listenerId: userId });
    }

    // Get IP and User-Agent for storage in database using helper functions
    const ip = extractRealIp(socket);
    const ua = normalizeUserAgent(socket.handshake.headers['user-agent']);

    // Store user with IP and User-Agent in database (only if we have valid IP)
    await store.setUser(userId, socket.id, name, null, ip, ua);
    socket.userId = userId;

    logAndEmit(socket, "loginStatus", info);
    console.log("user-login", name);
  } catch (error) {
    console.error("Error handling user login:", error);
    socket.emit("loginError", { message: "Internal error occurred" });
  }
};

module.exports = {
  initSocket,
  startSessionSocket,
  emitSessionData,
  endSessionSocket,
  getSocket,
  storyList,
  setAvailabilityToggle,
  rechargeDataSocketHandler,
  listenerActivitySocketHandler,
  refreshListenerWallet,
  refreshUserWallet,
  updateInbox,
  sendGiftNotification,
  notifyPendingSessionUsers,
  calcListenerActivityTime,
};
