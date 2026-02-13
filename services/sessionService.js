// // services/sessionService.js
// const { billingQueue, connection } = require("../queues/billingQueue");
// const { Session, Wallet } = require("../models"); // adjust import
// const { Op } = require("sequelize");
// const socketService = require("./socketService");
// const { v4: uuidv4 } = require("uuid");

// const FIRST_CHARGE_DELAY_MS = 15_000; // first charge after 15s
// const SECOND_CHARGE_DELAY_MS = 45_000; // second charge 45s later (total 60s)
// const SUBSEQUENT_INTERVAL_MS = 60_000; // every minute
// const REDIS_KEY_PREFIX = "session:";

// // Start a socket session
// async function startSessionSocket({ user_id, listener_id, type, io }) {
//   // 1. create session
//   const session = await Session.create({
//     id: uuidv4(),
//     user_id,
//     listener_id,
//     type,
//     room_id: uuidv4(),
//     start_time: new Date(),
//     status: "active",
//   });

//   const redisKey = `${REDIS_KEY_PREFIX}${session.id}`;
//   await connection.hset(redisKey, {
//     sessionId: session.id,
//     userId: user_id,
//     listenerId: listener_id,
//     chargePerMinute: 10, // dynamically load from listener’s rate
//     status: "active",
//   });
//   await connection.expire(redisKey, 24 * 60 * 60); // 24h TTL

//   // 2. enqueue first billing job
//   const firstJob = await billingQueue.add(
//     "firstCharge",
//     {
//       sessionId: session.id,
//       userId: user_id,
//       listenerId: listener_id,
//       roomID: session.room_id,
//       chargePerMinute: 10,
//     },
//     { delay: FIRST_CHARGE_DELAY_MS, removeOnComplete: true }
//   );

//   await connection.hset(redisKey, "billingJobId", firstJob.id);

//   // 3. emit to socket
//   io.to(listener_id).emit("sessionStarted", { roomID: session.room_id });
//   io.to(user_id).emit("sessionStarted", { roomID: session.room_id });

//   return session;
// }

// // End a socket session manually or by insufficient funds
// async function endSessionSocket({ sessionId, reason = "manual end" }) {
//   const redisKey = `${REDIS_KEY_PREFIX}${sessionId}`;
//   const jobId = await connection.hget(redisKey, "billingJobId");
//   const { billingQueue } = require("../queues/billingQueue");

//   if (jobId) {
//     try {
//       const jobs = await billingQueue.getJobs(["delayed", "waiting", "active"]);
//       const target = jobs.find((j) => j.id === jobId);
//       if (target) await target.remove();
//     } catch (e) {
//       console.warn("Failed to remove job", e);
//     }
//   }

//   await Session.update(
//     { status: "completed", end_time: new Date() },
//     { where: { id: sessionId } }
//   );

//   await connection.del(redisKey);

//   socketService.emitSessionEnded(sessionId, reason);
// }

// module.exports = {
//   startSessionSocket,
//   endSessionSocket,
// };
