// workers/billingWorker.js
const dotenv = require("dotenv");
dotenv.config({ path: "./connections/config.env" });
const { Worker } = require("bullmq");
const { connection, billingQueue } = require("../queues/billingQueue");
const Redlock = require("redlock");
const Database = require("../connections/connection");
const Wallet = Database.wallet;
const Session = Database.session;
const User = Database.user;
const AdminWallet = Database.adminWallet;
const ListenerWallet = Database.listenerWallet;
const { sequelize } = require("../connections/connection");
const socketServiceClient = require("../services/socketClient"); // small emitter using redis adapter or socket.io-client
const ADMIN_ID = process.env.ADMIN_ID;
console.log("ADMIN_ID : ", ADMIN_ID);
const redlock = new Redlock([connection], { retryCount: 3, retryDelay: 200 });
const store = require("../services/database");
// It means that for each billing job, whether it's "firstCharge", "secondCharge", or "repeatCharge",
// the worker fetches the latest socketId for both user and listener by calling await store.getUser().
// This ensures the socketId is always up to date for every charge interval and is not cached from session start.

// worker concurrency tuned to DB capacity
const worker = new Worker(
  "billing",
  async (job) => {
    const { name, data } = job;
    // job.data: { sessionId, userId, listenerId, roomID, chargePerMinute, adminRatio, listenerRatio }
    const { sessionId } = data;
    const lockKey = `lock:session:${sessionId}`;

    const lock = await redlock.lock([lockKey], 1500).catch(() => null);
    if (!lock) {
      // couldn't lock; re-try later via job retry
      return;
    }
    try {
      // ensure session active
      const session = await Session.findOne({ where: { id: sessionId } });
      if (!session || session.status !== "active") {
        await redlock.unlock(lock);
        return;
      }
      // NOTE: The following two lines fetch the current/latest socketId for each user
      const user = await store.getUser(session.user_id);
      const userSocket = user?.socketId;

      const listener = await store.getUser(session.listener_id);
      const listenerSocket = listener?.socketId;

      await sequelize.transaction(async (t) => {
        const wallet = await Wallet.findOne({
          where: { user_id: data.userId },
          lock: t.LOCK.UPDATE,
          transaction: t,
        });
        if (!wallet) throw new Error("Wallet missing");

        console.log("User wallet balance:", wallet.balance);
        const charge = Number(data.chargePerMinute);

        if (Number(wallet.balance) < charge * 3) {
          socketServiceClient.emitToRoom(userSocket, "lowBalance", {
            message: "Low on balance",
            balance: wallet.balance,
            charge: charge,
          });
          console.log("Low balance warning for user:", {
            message: "Low on balance",
            balance: wallet.balance,
          });
        }

        if (Number(wallet.balance) < charge) {
          // Not enough -> end session
          await Session.update(
            { status: "completed", end_time: new Date() },
            { where: { id: sessionId }, transaction: t }
          );

          await Promise.all([
            User.update(
              { is_session_running: false },
              { where: { id: session.user_id } }
            ),
            User.update(
              { is_session_running: false },
              { where: { id: session.listener_id } }
            ),
          ]);

          const payload = {
            userId: session.user_id,
            listenerId: session.listener_id,
            sessionId: sessionId,
            reason: "Insufficient wallet balance",
            type: session.type,
            sessionEndedBy: session.user_id,
            start: session?.start_time,
            end: session?.end_time,
          };
          socketServiceClient.emitToRoom(userSocket, "sessionEnded", payload);
          socketServiceClient.emitToRoom(
            listenerSocket,
            "sessionEnded",
            payload
          );
          // cleanup redis keys: worker can remove a session key if present
          await connection.del(`session:${sessionId}`);
          return;
        }

        // Deduct wallet
        wallet.balance = (Number(wallet.balance) - charge).toFixed(2);
        await wallet.save({ transaction: t });

        // Update session numerics
        const adminShare = Number(
          ((charge * data.adminRatio) / 100).toFixed(2)
        );
        const listenerShare = Number(
          ((charge * data.listenerRatio) / 100).toFixed(2)
        );

        await Session.update(
          {
            total_duration: sequelize.literal("total_duration + 1"),
            amount_deducted: sequelize.literal(`amount_deducted + ${charge}`),
            admin_credit: sequelize.literal(`admin_credit + ${adminShare}`),
            listener_credit: sequelize.literal(
              `listener_credit + ${listenerShare}`
            ),
          },
          { where: { id: sessionId }, transaction: t }
        );

        // update admin/listener wallets (assume AdminWallet / ListenerWallet models exist)
        await AdminWallet.increment(
          { balance: adminShare },
          { where: { admin_id: ADMIN_ID }, transaction: t }
        );
        await ListenerWallet.increment(
          { balance: listenerShare },
          { where: { listener_id: data.listenerId }, transaction: t }
        );
      });

      // emit session update
      socketServiceClient.emitToRoom(userSocket, "sessionUpdate", {
        sessionId,
        charged: data.chargePerMinute,
      });
      socketServiceClient.emitToRoom(listenerSocket, "sessionUpdate", {
        sessionId,
        charged: data.chargePerMinute,
      });
      console.log("Session charged:", {
        sessionId,
        charged: data.chargePerMinute,
      });

      // schedule next job depending on job name
      if (name === "firstCharge") {
        await billingQueue.add("secondCharge", data, {
          delay: 45 * 1000,
          removeOnComplete: true,
        });
      } else if (name === "secondCharge" || name === "repeatCharge") {
        // re-enqueue repeatCharge after 60s
        await billingQueue.add("repeatCharge", data, {
          delay: 60 * 1000,
          removeOnComplete: true,
        });
      }

      await redlock.unlock(lock);
      return;
    } catch (err) {
      try {
        await redlock.unlock(lock);
      } catch (_) {}
      console.error("billing worker error", err);
      throw err;
    }
  },
  { connection, concurrency: 40 }
);

worker.on("failed", (job, err) => console.error("job failed", job.id, err));
