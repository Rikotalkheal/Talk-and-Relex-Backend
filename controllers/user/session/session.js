const crypto = require("crypto");
const Database = require("../../../connections/connection");
const { sequelize } = require("../../../connections/connection");
const Session = Database.session;
const User = Database.user;
const listenerWallet = Database.listenerWallet;
const adminWallet = Database.adminWallet;
const Admin = Database.admin;
const Gift = Database.gift;
const listenerProfile = Database.listenerProfile;
const Wallet = Database.wallet;
const { generateToken04 } = require("../../../services/zegoCloudService");
const socketService = require("../../../services/socketService");
const sessionRejections = Database.sessionRejections;
const { sendPushNotification } = require("../../../services/firebaseService");
const OfflineNotification = Database.offlineNotification;
const Inbox = Database.inbox;
const appID = 886950579;
const serverSecret = "5037c5dc318b8483b6c0229c44564e38";
const REDIS_KEY_PREFIX = "session:";
const sessionIntervals = new Map();
const { Op } = require("sequelize");
const { connection, billingQueue } = require("../../../queues/billingQueue");
const store = require("../../../services/database");
const createSession = async (req, res) => {
  try {
    const {
      user_id,
      listener_id,
      type,

      start_time,
      end_time,
      total_duration,
      amount_deducted,
      listener_credit,
      admin_credit,
    } = req.body;

    // ✅ Validate required fields
    if (!user_id || !listener_id || !start_time) {
      return res.status(400).json({
        success: false,
        message: "user_id, listener_id, and start_time are required",
      });
    }
    const generateRoomId = () => {
      const randomHex = () =>
        Math.random().toString(16).substring(2) + Date.now().toString(16);
      return `${randomHex()}-${randomHex()}-${Date.now()}`;
    };

    // Example usage
    const room_id = generateRoomId();

    const newSession = await Session.create({
      user_id,
      listener_id,
      type,
      room_id: room_id,
      start_time,
      end_time,
      total_duration,
      amount_deducted,
      listener_credit,
      admin_credit,
      status: "completed",
    });

    // Update inbox entries for both user and listener (even for completed sessions)
    await socketService.updateInbox(
      "session",
      newSession.id,
      user_id,
      listener_id,
      type
    );

    return res.status(201).json({
      success: true,
      message: "Session created successfully",
      data: newSession,
    });
  } catch (error) {
    console.error("Error creating session:", error);
    return res.status(500).json({
      success: false,
      message: "Server error while creating session",
      error: error.message,
    });
  }
};

const startSession = async (req, res) => {
  const { user_id, listener_id } = req.body;

  try {
    const user = await User.findOne({ where: { id: user_id, role: "user" } });
    const listener = await User.findOne({
      where: { id: listener_id, role: "listener" },
    });

    if (!user || !listener) {
      return res.status(404).json({ message: "User or listener not found" });
    }

    if (listener.is_session_running) {
      return res
        .status(400)
        .json({ message: "Listener is already in a session" });
    }

    const wallet = await Wallet.findOne({ where: { user_id: user.id } });
    if (!wallet) {
      return res.status(404).json({ message: "Wallet not found" });
    }
    if (wallet.balance < 3) {
      return res
        .status(400)
        .json({ message: "Insufficient wallet balance (Minimum ₹3 required)" });
    }

    const roomID = `${user.id}-${listener.id}-${Date.now()}`;
    const session = await Session.create({
      user_id: user.id,
      listener_id: listener.id,
      room_id: roomID,
      start_time: new Date(),
      status: "active",
      total_duration: 0,
      amount_deducted: 0,
    });

    // Update inbox entries for both user and listener
    await socketService.updateInbox(
      "session",
      session.id,
      user.id,
      listener.id,
      type
    );

    listener.is_session_running = true;
    await listener.save();

    const payload = {
      app_id: appID,
      room_id: roomID,
      user_id: user.id,
      privilege: {
        1: 1,
        2: 1,
      },
    };
    const token = generateToken04(appID, user.id, serverSecret, 3600, payload);

    socketService.startSessionSocket(roomID, token);

    socketService.emitSessionData(roomID, {
      sessionId: session.id,
      duration: session.total_duration,
      balance: wallet.balance,
      amountDeducted: session.amount_deducted,
    });

    let elapsedTimeInSeconds = 0;
    const deductionPerSecond = 3 / 60;

    const interval = setInterval(async () => {
      const wallet = await Wallet.findOne({
        where: { user_id: session.user_id },
      });

      if (!wallet || wallet.balance < deductionPerSecond) {
        await endSession(session.id, "Insufficient wallet balance");
        clearInterval(interval);
        sessionIntervals.delete(session.id);
      } else {
        wallet.balance -= deductionPerSecond;
        elapsedTimeInSeconds += 1;
        session.amount_deducted += deductionPerSecond;

        if (elapsedTimeInSeconds % 60 === 0) {
          session.total_duration += 1;
        }

        await wallet.save();
        await session.save();

        socketService.emitSessionData(roomID, {
          sessionId: session.id,
          duration: session.total_duration,
          balance: wallet.balance,
          amountDeducted: session.amount_deducted,
        });
      }
    }, 1000);

    sessionIntervals.set(session.id, interval);
    res.json({ roomID, token, initialDuration: session.total_duration });
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: "Error starting session" });
  }
};

const endSession = async ({ sessionId, reason }) => {
  // try {
  // 1 Fetch session safely
  const session = await Session.findOne({ where: { id: sessionId } });
  if (!session) {
    console.warn(`Session not found: ${sessionId}`);
    return;
  }

  // 2 Only update if active
  if (session.status !== "active") {
    console.log(`Session ${sessionId} is already ${session.status}`);
    return;
  }

  // 3 End session timing
  const endTime = new Date();
  const startTime = new Date(session.start_time);
  const durationMinutes = Math.ceil(
    Math.max(
      0,
      (endTime - startTime) / (1000 * 60) // convert ms → minutes
    )
  );

  // 4 Update session details
  await session.update({
    status: "completed",
    reason: reason || "",
    end_time: endTime,
    total_duration: durationMinutes,
  });

  // 5 Update listener and user session flags in parallel
  // Update listener’s totalDuration in their profile
  await Promise.all([
    User.update(
      { is_session_running: false },
      { where: { id: session.user_id } }
    ),
    User.update(
      { is_session_running: false },
      { where: { id: session.listener_id } }
    ),
    listenerProfile.increment(
      { total_duration_minutes: durationMinutes },
      { where: { listenerId: session.listener_id } }
    ),
  ]);

  //7  Verify and finalize deduction
  await verifyAndFinalizeSessionCharge(sessionId);

  // 8 Emit socket event
  console.log(
    `Session ended — ID: ${sessionId}, Listener: ${
      session.listener_id
    }, User: ${session.user_id}, Duration: ${durationMinutes.toFixed(2)} min`
  );
  //socketService.endSessionSocket(session.room_id, reason || "completed");

  // Notify users who requested offline notification in last 24 hours
  await socketService.notifyPendingSessionUsers(session.listener_id);
  // } catch (error) {
  //   console.error("Error ending session:", error);
  // }
};

async function startSessionSocket({
  user_id,
  listener_id,
  type,
  io,
  activeUsers,
}) {
  try {
    console.log("🎧 Starting session of type:", type);

    // 1. Load data in parallel
    const [
      user,
      listener,
      listenerCharges,
      adminRec,
      admin_wallet,
      listener_wallet,
    ] = await Promise.all([
      User.findOne({ where: { id: user_id, role: "user" } }),
      User.findOne({ where: { id: listener_id, role: "listener" } }),
      listenerProfile.findOne({ where: { listenerId: listener_id } }),
      Admin.findOne({ where: { id: process.env.ADMIN_ID } }),
      adminWallet.findOne({
        where: { admin_id: process.env.ADMIN_ID },
      }),
      listenerWallet.findOne({ where: { listener_id } }),
    ]);

    if (
      !user ||
      !listener ||
      !listenerCharges ||
      !adminRec ||
      !admin_wallet ||
      !listener_wallet
    ) {
      throw new Error("Required data not found");
    }

    if (listener.is_session_running)
      throw new Error("Listener is already in a session");

    const wallet = await Wallet.findOne({ where: { user_id: user.id } });
    if (!wallet) throw new Error("Wallet not found");

    // 2. Determine charge per minute
    const chargePerMinute = parseFloat(
      type.toLowerCase() === "video"
        ? listenerCharges.video_charge
        : type.toLowerCase() === "call"
        ? listenerCharges.voice_charge
        : type.toLowerCase() === "chat"
        ? listenerCharges.chat_charge
        : 0
    );

    if (wallet.balance < chargePerMinute * 3)
      throw new Error("Insufficient wallet balance");

    const adminChargeRatio = parseFloat(adminRec.charge_ratio);
    const listenerChargeRatio = 100 - adminChargeRatio;

    // 3. Create session (Sequelize will generate session.id)
    const roomID = `${user.id}-${listener.id}-${Date.now()}`;
    const session = await Session.create({
      user_id: user.id,
      listener_id: listener.id,
      room_id: roomID,
      type,
      start_time: new Date(),
      status: "active",
      total_duration: 0,
      amount_deducted: 0.0,
      listener_credit: 0.0,
      admin_credit: 0.0,
    });

    // Update inbox entries for both user and listener
    await socketService.updateInbox(
      "session",
      session.id,
      user.id,
      listener.id,
      type
    );

    // 4. Mark participants as in-session and save
    listener.is_session_running = true;
    user.is_session_running = true;
    await Promise.all([listener.save(), user.save()]);

    // 5. Generate Zego token and start session socket
    const payload = {
      app_id: appID,
      room_id: roomID,
      user_id: user.id,
      privilege: { 1: 1, 2: 1 },
    };
    const token = generateToken04(appID, user.id, serverSecret, 3600, payload);

    // Let socketService initialize/start anything required for this room
    // socketService.startSessionSocket(roomID, token);

    // Emit initial session data to relevant sockets (rooms/ids)
    // Your socketService APIs may accept io or use redis adapter; adapt if needed.
    // socketService.emitSessionData(roomID, {
    //   sessionId: session.id,
    //   duration: session.total_duration,
    //   balance: wallet.balance,
    //   amountDeducted: session.amount_deducted,
    // });

    // 6. Persist ephemeral session state in Redis so worker / endSession can coordinate
    const redisKey = `${REDIS_KEY_PREFIX}${session.id}`;
    await connection.hset(redisKey, {
      sessionId: session.id,
      roomID,
      userId: user.id,
      listenerId: listener.id,
      chargePerMinute: String(chargePerMinute),
      adminChargeRatio: String(adminChargeRatio),
      listenerChargeRatio: String(listenerChargeRatio),
      status: "active",
    });
    // safety TTL: e.g., 24 hours
    await connection.expire(redisKey, 24 * 60 * 60);

    // 7. Enqueue firstCharge job (delayed by 15s to preserve your original 15s behavior)
    const firstJob = await billingQueue.add(
      "firstCharge",
      {
        sessionId: session.id,
        userId: user.id,
        listenerId: listener.id,
        roomID,
        chargePerMinute,
        adminRatio: adminChargeRatio,
        listenerRatio: listenerChargeRatio,
      },
      {
        delay: 15 * 1000, // 15 seconds
        removeOnComplete: true,
        attempts: 3,
        backoff: { type: "exponential", delay: 1000 },
      }
    );

    // store job id for cancellation if needed
    await connection.hset(redisKey, "firstJobId", String(firstJob.id));

    // Return the important info to caller (frontend)
    return {
      roomID,
      token,
      initialDuration: session.total_duration,
      sessionId: session.id,
    };
  } catch (err) {
    console.error("❌ Error in startSessionSocket:", err.message || err);
    throw err;
  }
}

module.exports = { startSessionSocket };

// const startSessionSocket = async ({
//   user_id,
//   listener_id,
//   type,
//   io,
//   activeUsers,
// }) => {
//   try {
//     // Fetch required data
//     console.log("type----start-session", type);

//     const user = await User.findOne({ where: { id: user_id, role: "user" } });
//     const listener = await User.findOne({
//       where: { id: listener_id, role: "listener" },
//     });
//     const listenerCharges = await listenerProfile.findOne({
//       where: { listenerId: listener_id },
//     });
//     const admin_wallet = await adminWallet.findOne({
//       where: { admin_id: process.env.ADMIN_ID },
//     });
//     const listener_wallet = await listenerWallet.findOne({
//       where: { listener_id: listener_id },
//     });
//     const admin = await Admin.findOne({
//       where: { id: process.env.ADMIN_ID },
//     });

//     if (
//       !user ||
//       !listener ||
//       !listenerCharges ||
//       !admin ||
//       !admin_wallet ||
//       !listener_wallet
//     ) {
//       throw new Error("Required data not found");
//     }

//     if (listener.is_session_running)
//       throw new Error("Listener is already in a session");

//     const wallet = await Wallet.findOne({ where: { user_id: user.id } });
//     if (!wallet) throw new Error("Wallet not found");

//     const chargePerMinute = parseFloat(
//       type.toLowerCase() === "video"
//         ? listenerCharges.video_charge
//         : type.toLowerCase() === "call"
//         ? listenerCharges.voice_charge
//         : type.toLowerCase() === "chat"
//         ? listenerCharges.chat_charge
//         : 0
//     );

//     if (wallet.balance < chargePerMinute)
//       throw new Error("Insufficient wallet balance");

//     const adminChargeRatio = parseFloat(admin.charge_ratio);
//     const listenerChargeRatio = 100 - adminChargeRatio;

//     const roomID = `${user.id}-${listener.id}-${Date.now()}`;
//     const session = await Session.create({
//       user_id: user.id,
//       listener_id: listener.id,
//       room_id: roomID,
//       type,
//       start_time: new Date(),
//       status: "active",
//       total_duration: 0,
//       amount_deducted: 0,
//       listener_credit: 0.0,
//       admin_credit: 0.0,
//     });

//     listener.is_session_running = true;
//     user.is_session_running = true;
//     await Promise.all([user.save(), listener.save()]);

//     const payload = {
//       app_id: appID,
//       room_id: roomID,
//       user_id: user.id,
//       privilege: { 1: 1, 2: 1 },
//     };
//     const token = generateToken04(appID, user.id, serverSecret, 3600, payload);

//     socketService.startSessionSocket(roomID, token);
//     socketService.emitSessionData(roomID, {
//       sessionId: session.id,
//       duration: session.total_duration,
//       balance: wallet.balance,
//       amountDeducted: session.amount_deducted,
//     });

//     // Billing times (in ms)
//     const FIRST_CHARGE_DELAY = 15 * 1000; // 15 seconds
//     const SECOND_CHARGE_DELAY = 45 * 1000; // 45 seconds after first charge
//     const SUBSEQUENT_CHARGE_INTERVAL = 60 * 1000; // every 60 seconds after second charge

//     // Track billing state
//     let chargeCount = 0;

//     const billSession = async () => {
//       const freshSession = await Session.findOne({ where: { id: session.id } });

//       if (!freshSession || freshSession.status === "completed") {
//         console.log(`Session ${session.id} is completed. Stopping billing.`);
//         clearBilling();
//         return;
//       }
//       const updatedWallet = await Wallet.findOne({
//         where: { user_id: user.id },
//       });
//       if (!updatedWallet) {
//         clearBilling();
//         return;
//       }

//       if (updatedWallet.balance < chargePerMinute) {
//         // Insufficient balance - end session
//         const userSocket = activeUsers?.userSocket;
//         const listenerSocket = activeUsers?.listenerSocket;

//         const sessionEndPayload = {
//           userId: user.id,
//           listenerId: listener.id,
//           sessionId: session.id,
//           reason: "Insufficient wallet balance",
//           type,
//           sessionEndedBy: "system",
//           start: session.start_time,
//           end: new Date(),
//         };

//         if (userSocket)
//           io.to(userSocket).emit("sessionEnded", sessionEndPayload);
//         if (listenerSocket)
//           io.to(listenerSocket).emit("sessionEnded", sessionEndPayload);

//         await endSession({
//           sessionId: session.id,
//           reason: "Insufficient wallet balance",
//         });
//         clearBilling();
//         return;
//       }

//       chargeCount++;

//       const adminShare = parseFloat(
//         ((chargePerMinute * adminChargeRatio) / 100).toFixed(2)
//       );
//       const listenerShare = parseFloat(
//         ((chargePerMinute * listenerChargeRatio) / 100).toFixed(2)
//       );

//       updatedWallet.balance = Number(
//         (parseFloat(updatedWallet.balance) - chargePerMinute).toFixed(2)
//       );
//       admin_wallet.balance = Number(
//         (parseFloat(admin_wallet.balance || 0) + adminShare).toFixed(2)
//       );
//       listener_wallet.balance = Number(
//         (parseFloat(listener_wallet.balance || 0) + listenerShare).toFixed(2)
//       );

//       session.total_duration = chargeCount; // count in minutes charged
//       session.amount_deducted = Number(
//         (session.amount_deducted + chargePerMinute).toFixed(2)
//       );
//       session.admin_credit = Number(
//         (session.admin_credit + adminShare).toFixed(2)
//       );
//       session.listener_credit = Number(
//         (session.listener_credit + listenerShare).toFixed(2)
//       );

//       await Promise.all([
//         updatedWallet.save(),
//         session.save(),
//         admin_wallet.save(),
//         listener_wallet.save(),
//       ]);

//       socketService.emitSessionData(roomID, {
//         sessionId: session.id,
//         duration: session.total_duration,
//         balance: updatedWallet.balance,
//         amountDeducted: session.amount_deducted,
//       });
//     };

//     let subsequentInterval = null;
//     const clearBilling = () => {
//       if (subsequentInterval) {
//         clearInterval(subsequentInterval);
//         subsequentInterval = null;
//       }
//       sessionIntervals.delete(session.id);
//     };

//     // Start billing timer chain:

//     // 1. Charge at 15 seconds
//     const firstTimeout = setTimeout(async () => {
//       await billSession();

//       // 2. Charge at 60 seconds (15 + 45)
//       const secondTimeout = setTimeout(async () => {
//         await billSession();

//         // 3. Charge every 60 seconds after second charge
//         subsequentInterval = setInterval(
//           billSession,
//           SUBSEQUENT_CHARGE_INTERVAL
//         );
//         sessionIntervals.set(session.id, subsequentInterval);
//       }, SECOND_CHARGE_DELAY);

//       sessionIntervals.set(session.id, secondTimeout);
//     }, FIRST_CHARGE_DELAY);

//     sessionIntervals.set(session.id, firstTimeout);

//     return {
//       roomID,
//       token,
//       initialDuration: session.total_duration,
//       sessionId: session.id,
//     };
//   } catch (err) {
//     console.error("Error in startSessionSocket:", err.message);
//     throw err;
//   }
// };

const endSessionManually = async (req, res) => {
  // try {
  const { sessionId, reason } = req.body;

  // 1 Validate request input
  if (!sessionId) {
    return res.status(400).json({ message: "Session ID is required" });
  }

  // 2 Find session
  const session = await Session.findOne({ where: { id: sessionId } });
  if (!session) {
    return res.status(404).json({ message: "Session not found" });
  }

  // 3 Check if active
  if (session.status !== "active") {
    return res
      .status(400)
      .json({ message: `Session already ${session.status}` });
  }

  // 4 Calculate session duration
  const endTime = new Date();
  const startTime = new Date(session.start_time);
  const durationMinutes = Math.ceil(
    Math.max(
      0,
      (endTime - startTime) / (1000 * 60) // ms → minutes
    )
  );

  // 5 Update session in DB
  await session.update({
    status: "completed",
    end_time: endTime,
    total_duration: durationMinutes,
  });

  // 6 Update listener’s active status & total duration in parallel
  await Promise.all([
    User.update(
      { is_session_running: false },
      { where: { id: session.listener_id } }
    ),
    listenerProfile.increment(
      { total_duration_minutes: durationMinutes },
      { where: { listenerId: session.listener_id } }
    ),
  ]);

  // 7 Clear any ongoing timer
  if (sessionIntervals.has(session.id)) {
    clearInterval(sessionIntervals.get(session.id));
    sessionIntervals.delete(session.id);
  }

  //7  Verify and finalize deduction
  await verifyAndFinalizeSessionCharge(sessionId);

  // 8 Send real-time socket update
  socketService.endSessionSocket(session.room_id, reason || "manual end");

  // 9 Log event
  console.log(
    `Session manually ended | SessionID: ${session.id} | Listener: ${
      session.listener_id
    } | Duration: ${durationMinutes.toFixed(2)} mins`
  );

  // 10 Send response
  return res.status(200).json({
    message: "Session ended successfully",
    data: {
      sessionId,
      listenerId: session.listener_id,
      durationMinutes: parseFloat(durationMinutes.toFixed(2)),
    },
  });
  // } catch (error) {
  //   console.error("❌ Error ending session manually:", error);
  //   return res
  //     .status(500)
  //     .json({ message: "Internal server error", error: error.message });
  // }
};

let activeCalls = {};

const joinCall = (req, res) => {
  const { userId, listenerId, type, status } = req.body;

  if (activeCalls[listenerId]) {
    return res.json({ message: "Listener is already in a call." });
  }

  activeCalls[listenerId] = {
    userId,
    listenerId,
    socketId: "fake-socket-id",
    type,
    status,
  };

  return res.json({
    message: "Call started successfully",
    userId,
    listenerId,
  });
};

const updateCallStatus = (req, res) => {
  const { listenerId, status } = req.body;

  if (activeCalls[listenerId]) {
    if (status === "accepted") {
      return res.json({ message: "Call accepted", listenerId });
    } else if (status === "rejected") {
      delete activeCalls[listenerId];
      return res.json({ message: "Call rejected", listenerId });
    }
  }

  return res.json({ message: "No active call found." });
};

const endCall = (req, res) => {
  const { listenerId } = req.body;

  if (activeCalls[listenerId]) {
    delete activeCalls[listenerId];
    return res.json({ message: "Call has ended.", listenerId });
  }

  return res.json({ message: "No active call to end." });
};

async function verifyAndFinalizeSessionCharge(sessionId) {
  const session = await Session.findOne({ where: { id: sessionId } });
  if (!session) return console.warn("Session not found", sessionId);

  // 1️⃣ Load all required data
  const [
    user,
    listener,
    listenerCharges,
    adminRec,
    admin_wallet,
    listener_wallet,
  ] = await Promise.all([
    User.findOne({ where: { id: session.user_id, role: "user" } }),
    User.findOne({ where: { id: session.listener_id, role: "listener" } }),
    listenerProfile.findOne({ where: { listenerId: session.listener_id } }),
    Admin.findOne({ where: { id: process.env.ADMIN_ID } }),
    adminWallet.findOne({
      where: { admin_id: process.env.ADMIN_ID },
    }),
    listenerWallet.findOne({ where: { listener_id: session.listener_id } }),
  ]);

  // 2️⃣ Determine charge per minute
  const chargePerMinute = parseFloat(
    session.type.toLowerCase() === "video"
      ? listenerCharges.video_charge
      : session.type.toLowerCase() === "call"
      ? listenerCharges.voice_charge
      : session.type.toLowerCase() === "chat"
      ? listenerCharges.chat_charge
      : 0
  );
  let adminChargeRatio = parseFloat(adminRec.charge_ratio);
  let listenerChargeRatio = 100 - adminChargeRatio;

  // Actual duration in minutes (wall-clock). Used for "ended before 1 min" check.
  const endTime = session.end_time ? new Date(session.end_time) : null;
  const startTime = new Date(session.start_time);
  const actualDurationMinutes = endTime
    ? (endTime - startTime) / (1000 * 60)
    : 0;
  const endedBeforeOneMin = actualDurationMinutes < 1;

  // If session ended before 1 min and listener was credited, we must reverse:
  // deduct from listener wallet, credit to admin, zero listener_credit, add to admin_credit.
  const listenerCreditToReverse = parseFloat(session.listener_credit || 0);
  const toReverse =
    endedBeforeOneMin && listenerCreditToReverse > 0 ? listenerCreditToReverse : 0;

  // Compute remaining deduction (partial last minute, etc.)
  const durationMinutes = session.total_duration;
  const expectedAmount = durationMinutes * chargePerMinute;
  const alreadyDeducted = parseFloat(session.amount_deducted || 0);
  const remaining = parseFloat(expectedAmount - alreadyDeducted);

  if (remaining <= 0 && toReverse === 0) {
    console.log(`✅ Session ${session.id}: all deductions already processed.`);
    return;
  }

  if (toReverse > 0) {
    console.log(
      `🔄 Session ${session.id}: ended before 1 min — reversing listener credit ₹${toReverse} to admin.`
    );
  }
  if (remaining > 0) {
    console.log(
      `⚠️ Session ${session.id}: missing ₹${remaining}, applying final deduction...`
    );
  }

  await sequelize.transaction(async (t) => {
    // 1️⃣ Reversal: session ended < 1 min but listener was credited → move to admin
    if (toReverse > 0) {
      const listenerBal = parseFloat(listener_wallet.balance || 0);
      if (listenerBal < toReverse) {
        console.warn(
          `⚠️ Session ${session.id}: listener wallet balance (${listenerBal}) < toReverse (${toReverse}), clamping deduction.`
        );
      }
      const deduct = Math.min(toReverse, listenerBal);
      listener_wallet.balance = parseFloat((listenerBal - deduct).toFixed(2));
      admin_wallet.balance = parseFloat(
        (parseFloat(admin_wallet.balance || 0) + deduct).toFixed(2)
      );
      await listener_wallet.save({ transaction: t });
      await admin_wallet.save({ transaction: t });

      await Session.update(
        {
          listener_credit: "0.00",
          admin_credit: (
            parseFloat(session.admin_credit || 0) + deduct
          ).toFixed(2),
        },
        { where: { id: sessionId }, transaction: t }
      );
      session.listener_credit = 0;
      session.admin_credit = parseFloat(session.admin_credit || 0) + deduct;
    }

    // 2️⃣ Remaining deduction (partial last minute, etc.)
    if (remaining <= 0) return;

    const wallet = await Wallet.findOne({
      where: { user_id: session.user_id },
      lock: t.LOCK.UPDATE,
      transaction: t,
    });
    if (!wallet) throw new Error("Wallet not found");

    const balance = parseFloat(wallet.balance);
    if (balance < remaining) {
      console.warn(
        `⚠️ Session ${session.id}: insufficient balance for final deduction.`
      );
      return;
    }

    wallet.balance = (balance - remaining).toFixed(2);
    await wallet.save({ transaction: t });

    // Below 1 min: credit only admin. >= 1 min: split.
    const ratioAdmin = endedBeforeOneMin ? 100 : adminChargeRatio;
    const ratioListener = endedBeforeOneMin ? 0 : listenerChargeRatio;
    const listenerCredit = parseFloat(
      ((remaining * ratioListener) / 100).toFixed(2)
    );
    const adminCredit = parseFloat(
      ((remaining * ratioAdmin) / 100).toFixed(2)
    );

    admin_wallet.balance = parseFloat(
      (parseFloat(admin_wallet.balance || 0) + adminCredit).toFixed(2)
    );
    await admin_wallet.save({ transaction: t });
    if (listenerCredit > 0) {
      listener_wallet.balance = parseFloat(
        (parseFloat(listener_wallet.balance || 0) + listenerCredit).toFixed(2)
      );
      await listener_wallet.save({ transaction: t });
    }

    await Session.update(
      {
        amount_deducted: (alreadyDeducted + remaining).toFixed(2),
        listener_credit: (
          parseFloat(session.listener_credit || 0) + parseFloat(listenerCredit)
        ).toFixed(2),
        admin_credit: (
          parseFloat(session.admin_credit || 0) + parseFloat(adminCredit)
        ).toFixed(2),
        total_duration: durationMinutes,
      },
      { where: { id: sessionId }, transaction: t }
    );
  });

  console.log(
    `✅ Session ${session.id}: ${toReverse > 0 ? `reversed ₹${toReverse} to admin; ` : ""}${remaining > 0 ? `final deduction ₹${remaining} applied.` : "reversal complete."}`
  );
}

const getSessionHistoryBetweenUsers = async (req, res) => {
  try {
    const userId = req.query.userId;
    const listenerId = req.query.listenerId;
    if (!userId || !listenerId) {
      return res.status(400).json({ message: "Missing userId or listenerId" });
    }

    // Find all sessions between these two users (regardless of who initiated)
    const sessions = await Session.findAll({
      where: {
        [Op.or]: [
          { user_id: userId, listener_id: listenerId },
          { user_id: listenerId, listener_id: userId },
        ],
      },
      order: [["start_time", "ASC"]],
    });

    // Find all session rejections between these two users
    const rejections = await sessionRejections.findAll({
      where: {
        [Op.or]: [
          { userId: userId, listenerId: listenerId },
          { userId: listenerId, listenerId: userId },
        ],
      },
      order: [["rejectedAt", "ASC"]],
    });

    // Find all offline notifications between these two users
    const offlineNotifications = await OfflineNotification.findAll({
      where: {
        [Op.or]: [
          { userId: userId, listenerId: listenerId },
          { userId: listenerId, listenerId: userId },
        ],
      },
      order: [["createdAt", "ASC"]],
    });

    // Map sessions to history format
    const sessionHistory = sessions.map((session) => {
      let eventType = "Call Session";
      let icon = "call";
      let duration = session.total_duration
        ? `${session.total_duration} Min`
        : null;
      if (session.type && session.type.toLowerCase() === "video") {
        eventType = "Video Call Session";
        icon = "video";
      } else if (session.type && session.type.toLowerCase() === "chat") {
        eventType = "Chat Session";
        icon = "chat";
      }
      return {
        id: session.id,
        eventType,
        icon,
        startTime: session.start_time,
        endTime: session.end_time,
        duration,
        status: session.status,
        userId: session.user_id,
        listenerId: session.listener_id,
        timestamp: session.start_time, // For sorting
        inviteByRole: "",
        type: session.type || "",
      };
    });

    // Map rejections to history format
    const rejectionHistory = rejections.map((rejection) => {
      return {
        id: rejection.id,
        eventType: "Call Rejected",
        icon: "rejected",
        startTime: rejection.rejectedAt,
        endTime: null,
        duration: null,
        status: "rejected",
        userId: rejection.userId,
        listenerId: rejection.listenerId,
        timestamp: rejection.rejectedAt, // For sorting
        inviteByRole: "",
        type: rejection.type || "",
      };
    });

    // Map rejections to history format
    const offlineNotificationsHistory = offlineNotifications.map((on) => {
      return {
        id: on.id,
        eventType: "Offline Notification",
        icon: "callback",
        startTime: on.createdAt,
        endTime: null,
        duration: null,
        status: "",
        userId: on.userId,
        listenerId: on.listenerId,
        timestamp: on.createdAt, // For sorting
        inviteByRole: on.inviteByRole || "",
        type: on.type || "",
      };
    });

    // Combine and sort by timestamp (oldest first)
    const history = [
      ...sessionHistory,
      ...rejectionHistory,
      ...offlineNotificationsHistory,
    ].sort((a, b) => new Date(a.timestamp) - new Date(b.timestamp));

    // Remove the temporary timestamp field
    history.forEach((item) => delete item.timestamp);

    return res.json({ history });
  } catch (error) {
    console.error("Error fetching session history:", error);
    return res.status(500).json({ message: "Internal server error" });
  }
};

module.exports = {
  startSession,
  startSessionSocket,
  endSession,
  endSessionManually,
  joinCall,
  updateCallStatus,
  endCall,
  createSession,
  getSessionHistoryBetweenUsers,
};
