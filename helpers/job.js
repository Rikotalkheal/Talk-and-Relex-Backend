const { Op } = require("sequelize");
const { Sequelize } = require("sequelize");
const moment = require("moment-timezone");
const momentTimezone = require("moment-timezone");
const Database = require("../connections/connection");
const ListenerActivityLog = Database.listenerActivity;
const Story = Database.story;
const Listener = Database.user;
const Leave = Database.leaves;
const Auth = Database.user;
const Notification = Database.notification;
const userRecharge = Database.userRecharge;
const Sessions = Database.session;
const ListenerProfile = Database.listenerProfile;
const Gifts = Database.gift;
const Salary = Database.salary;
const SessionsReject = Database.sessionRejections;
const Leaves = Database.leaves;
const Wallet = Database.wallet;
const OfflineNotification = Database.offlineNotification;

const deleteOldInactiveUsers = async () => {
  try {
    const todayIST = momentTimezone().tz("Asia/Kolkata").startOf("day");
    const thirtyDaysAgoIST = momentTimezone(todayIST)
      .subtract(30, "days")
      .startOf("day");

    const usersToDelete = await Auth.findAll({
      where: {
        role: "user",
        isActivate: false,
        deactivateDate: {
          [Op.lte]: thirtyDaysAgoIST.toDate(),
        },
      },
    });

    for (const user of usersToDelete) {
      await Auth.destroy({ where: { id: user.id } });
    }
  } catch (error) {
    console.error("Error deleting old inactive users:", error);
  }
};
const calculateDailyActiveTime = async () => {
  try {
    const IST = "Asia/Kolkata";
    const dayStart = moment().tz(IST).subtract(1, "day").startOf("day");
    const dayEnd = moment().tz(IST).subtract(1, "day").endOf("day");
    const dateStr = dayStart.format("YYYY-MM-DD");
    
    // Get all listeners
    const allListeners = await Auth.findAll({
      where: { role: "listener" },
      attributes: ["id"],
    });

    // Get all activity logs for yesterday
    const logs = await ListenerActivityLog.findAll({
      where: {
        timestamp: {
          [Op.between]: [dayStart.toDate(), dayEnd.toDate()],
        },
      },
      order: [
        ["listenerId", "ASC"],
        ["timestamp", "ASC"],
      ],
    });

    // Group logs by listenerId
    const userLogsMap = logs.reduce((acc, log) => {
      const id = log.listenerId;
      if (!acc[id]) acc[id] = [];
      acc[id].push(log);
      return acc;
    }, {});

    // Process each listener
    for (const listener of allListeners) {
      const listenerId = listener.id;
      const logList = userLogsMap[listenerId] || [];

      // If no activity records, listener never came online - count as leave
      if (logList.length === 0) {
        const existingLeave = await Leave.findOne({
          where: {
            listenerId,
            [Op.and]: [
              Sequelize.where(
                Sequelize.fn("DATE", Sequelize.col("leave_date")),
                dateStr
              ),
            ],
          },
        });

        if (!existingLeave) {
          await Leave.create({
            listenerId,
            leave_date: dateStr,
            leave_type: "system_generated",
            reason: "Listener did not come online",
          });

          console.log(
            `📌 Leave created for listener ${listenerId} on ${dateStr} (never came online)`
          );
        }
        continue;
      }

      // Calculate active time
      let totalActiveMs = 0;
      let lastActiveTimestamp = null;
      let lastStatus = null;

      logList.forEach((entry) => {
        const ts = new Date(entry.timestamp);

        if (entry.status === "active") {
          if (lastStatus !== "active") {
            lastActiveTimestamp = ts;
          }
          lastStatus = "active";
        } else if (entry.status === "inactive" && lastActiveTimestamp) {
          totalActiveMs += ts - lastActiveTimestamp;
          lastActiveTimestamp = null;
          lastStatus = "inactive";
        }
      });

      // If still active at end of day, calculate until end of day
      if (lastStatus === "active" && lastActiveTimestamp) {
        totalActiveMs += dayEnd.toDate() - lastActiveTimestamp;
      }

      const totalActiveHours = totalActiveMs / (1000 * 60 * 60);
      const totalActiveMinutes = totalActiveMs / (1000 * 60);

      // Mark attendance if >= 3 hours
      if (totalActiveHours >= 3) {
        console.log(
          `✅ Attendance marked for listener ${listenerId} on ${dateStr} (${totalActiveHours.toFixed(2)} hours)`
        );
      }

      // If active time < 3 hours, create leave
      if (totalActiveHours < 3) {
        const existingLeave = await Leave.findOne({
          where: {
            listenerId,
            [Op.and]: [
              Sequelize.where(
                Sequelize.fn("DATE", Sequelize.col("leave_date")),
                dateStr
              ),
            ],
          },
        });

        if (!existingLeave) {
          await Leave.create({
            listenerId,
            leave_date: dateStr,
            leave_type: "system_generated",
            reason: `Active time less than 3 hours (${totalActiveMinutes.toFixed(0)} minutes)`,
          });

          console.log(
            `📌 Leave created for listener ${listenerId} on ${dateStr} (active hours: ${totalActiveHours.toFixed(2)})`
          );
        }
      }
    }

    console.log("✅ Daily active time check completed.");
  } catch (error) {
    console.error("❌ Error calculating daily active time:", error);
  }
};
const archiveStories = async () => {
  const batchSize = 500;
  let hasMore = true;

  try {
    const currentTimeIST = momentTimezone().tz("Asia/Kolkata");
    const expiredTimeIST = currentTimeIST.clone().subtract(24, "hours");

    while (hasMore) {
      // Find stories that were approved at least 24 hours ago and are not yet archived
      const expiredStories = await Story.findAll({
        where: {
          approved_time: { [Op.lte]: expiredTimeIST.toDate() },
          is_archived: { [Op.ne]: true },
          is_approved: true, // Only archive approved stories
        },
        limit: batchSize,
      });

      if (expiredStories.length === 0) {
        hasMore = false;
        break;
      }

      const storyIds = expiredStories.map((story) => story.id);

      // Mark stories as archived after 24 hours
      await Story.update(
        { is_archived: true },
        {
          where: {
            id: storyIds,
          },
        }
      );

      console.log(`✅ Archived ${storyIds.length} stories (older than 24 hours)...`);
    }
  } catch (error) {
    console.error("❌ Error archiving stories:", error);
  }
};

const deleteStories = async () => {
  const batchSize = 500;
  let hasMore = true;

  try {
    const currentTimeIST = momentTimezone().tz("Asia/Kolkata");
    const expiredTimeIST = currentTimeIST.clone().subtract(24, "hours");

    while (hasMore) {
      // Find stories that were approved at least 24 hours ago and are not yet archived
      const expiredStories = await Story.findAll({
        where: {
          approved_time: { [Op.lte]: expiredTimeIST.toDate() },
          is_archived: { [Op.ne]: true },
        },
        limit: batchSize,
      });

      if (expiredStories.length === 0) {
        hasMore = false;
        break;
      }

      const storyIds = expiredStories.map((story) => story.id);

      // Mark stories as archived instead of deleting them
      await Story.update(
        { is_archived: true },
        {
          where: {
            id: storyIds,
          },
        }
      );

      console.log(`✅ Archived ${storyIds.length} stories...`);
    }
  } catch (error) {
    console.error("❌ Error deleting stories:", error);
  }
};
const generateTransactionId = async () => {
  const lastSalary = await Salary.findOne({
    order: [["transaction_id", "DESC"]],
  });

  if (!lastSalary || !lastSalary.transaction_id) return "ABC_00000001";

  const lastTxnNum = parseInt(lastSalary.transaction_id.split("_")[1], 10);
  const nextTxnNum = lastTxnNum + 1;
  return `ABC_${String(nextTxnNum).padStart(8, "0")}`;
};
const salaries = async () => {
  const IST = "Asia/Kolkata";

  // Use Indian timezone
  const currentMonth25 = moment.tz(IST).date(25).endOf("day");
  const previousMonth26 = moment
    .tz(IST)
    .subtract(1, "month")
    .date(26)
    .startOf("day");
  const salaryMonth = moment.tz(IST).subtract(1, "month").format("MM/YYYY");

  try {
    const listeners = await Auth.findAll({
      where: { role: "listener" },
      include: [
        {
          model: ListenerProfile,
          as: "listenerProfileData",
          attributes: [
            "display_name",
            "ifsc_code",
            "upi_id",
            "account_number",
            "bank_name",
          ],
        },
      ],
    });

    const existingSalaries = await Salary.findAll({
      where: { month: salaryMonth },
      attributes: ["listener_id"],
    });

    const paidListenerIds = new Set(existingSalaries.map((s) => s.listener_id));

    const [sessions, gifts, allLeaves, allRejections] = await Promise.all([
      Sessions.findAll({
        where: {
          createdAt: {
            [Op.between]: [previousMonth26.toDate(), currentMonth25.toDate()],
          },
        },
      }),
      Gifts.findAll({
        where: {
          createdAt: {
            [Op.between]: [previousMonth26.toDate(), currentMonth25.toDate()],
          },
        },
      }),
      Leaves.findAll({
        where: {
          createdAt: {
            [Op.between]: [previousMonth26.toDate(), currentMonth25.toDate()],
          },
        },
      }),
      SessionsReject.findAll({
        where: {
          createdAt: {
            [Op.between]: [previousMonth26.toDate(), currentMonth25.toDate()],
          },
        },
      }),
    ]);

    for (const listener of listeners) {
      const listenerId = listener.id;

      if (paidListenerIds.has(listenerId)) {
        console.log(
          `Salary already generated for listener: ${listenerId}, skipping...`
        );
        continue;
      }

      const listenerSessions = sessions.filter(
        (s) => s.listener_id === listenerId
      );
      const listenerGifts = gifts.filter((g) => g.listener_id === listenerId);
      const listenerLeaves = allLeaves.filter(
        (l) => l.listenerId === listenerId
      );
      const listenerRejections = allRejections.filter(
        (r) => r.listenerId === listenerId
      );

      const callSessions = listenerSessions.filter((s) => s.type === "call");
      const chatSessions = listenerSessions.filter((s) => s.type === "chat");
      const videoSessions = listenerSessions.filter((s) => s.type === "video");

      const callTime = callSessions.reduce(
        (sum, s) => sum + (s.total_duration || 0),
        0
      );
      const chatTime = chatSessions.reduce(
        (sum, s) => sum + (s.total_duration || 0),
        0
      );
      const videoTime = videoSessions.reduce(
        (sum, s) => sum + (s.total_duration || 0),
        0
      );

      const callAmount = callSessions.reduce(
        (sum, s) => sum + parseFloat(s.listener_credit || 0),
        0
      );
      const chatAmount = chatSessions.reduce(
        (sum, s) => sum + parseFloat(s.listener_credit || 0),
        0
      );
      const videoAmount = videoSessions.reduce(
        (sum, s) => sum + parseFloat(s.listener_credit || 0),
        0
      );
      const giftAmount = listenerGifts.reduce(
        (sum, g) => sum + parseFloat(g.net_gift_amount || 0),
        0
      );

      const missedPenalty = listenerRejections.length > 3 ? 150 : 0;
      const leaveCount = listenerLeaves.length;
      const leavePenalty = leaveCount > 6 ? (leaveCount - 6) * 100 : 0;

      const totalListenerCredit = callAmount + chatAmount + videoAmount;
      const grossPayout = totalListenerCredit + giftAmount;
      const totalPenalty = missedPenalty + leavePenalty;
      const taxableAmount = grossPayout - totalPenalty;
      const tax = 10;
      const taxAmount = (taxableAmount * tax) / 100;

      let previousPendingAmount = 0;
      const previousMonth = moment
        .tz(IST)
        .subtract(2, "month")
        .format("MM/YYYY");

      const previousSalary = await Salary.findOne({
        where: {
          listener_id: listenerId,
          month: previousMonth,
          status: "pending",
        },
        attributes: ["net_payout_amount"],
      });

      if (
        previousSalary &&
        previousSalary.net_payout_amount &&
        !isNaN(previousSalary.net_payout_amount)
      ) {
        previousPendingAmount = parseFloat(previousSalary.net_payout_amount);
        console.log(
          `Previous pending salary ₹${previousPendingAmount.toFixed(
            2
          )} added for listener: ${listenerId}`
        );
      } else {
        console.log(
          `No valid pending salary found for listener: ${listenerId}`
        );
      }

      const payoutAmount = taxableAmount - taxAmount + previousPendingAmount;
      const txnId = await generateTransactionId();

      await Salary.findOrCreate({
        where: {
          listener_id: listenerId,
          month: salaryMonth,
        },
        defaults: {
          transaction_id: txnId,
          payout_amount: grossPayout.toFixed(2),
          net_payout_amount: payoutAmount.toFixed(2),
          call_time: callTime.toFixed(2),
          call_amount: callAmount.toFixed(2),
          chat_time: chatTime.toFixed(2),
          chat_amount: chatAmount.toFixed(2),
          v_call_time: videoTime.toFixed(2),
          v_call_amount: videoAmount.toFixed(2),
          tax,
          tax_amount: Math.abs(taxAmount),
          gift_amount: giftAmount.toFixed(2),
          missed_session_penalty: missedPenalty.toFixed(2),
          leave_penalty: leavePenalty.toFixed(2),
          previous_salary: previousPendingAmount,
          status: "pending",
        },
      });

      console.log(
        `Salary generated for listener: ${listenerId}, Transaction ID: ${txnId}`
      );
    }
  } catch (err) {
    console.error("Cron job error:", err.message);
  }
};
const activeUsersOnly = async () => {
  console.log("🚀 Cron Job Started: Checking inactive users...");

  try {
    const cutoffDate = new Date("2024-09-01T00:00:00Z");
    const now = new Date();

    // ✅ Fetch only expired users in one go
    const users = await Auth.findAll({
      where: {
        role: "user",
        createdAt: { [Op.gte]: cutoffDate },
      },
    });

    // Collect expired user IDs that didn’t recharge
    const expiredUserIds = [];

    for (const user of users) {
      const registrationDate = new Date(user.createdAt);
      const expiryDate = new Date(registrationDate);
      expiryDate.setDate(expiryDate.getDate() + 30);

      if (now >= expiryDate) {
        // check recharge
        const recharge = await userRecharge.findOne({
          where: {
            user_id: user.id,
            status: "success",
            transaction_date: {
              [Op.gte]: registrationDate,
              [Op.lte]: expiryDate,
            },
          },
        });

        if (!recharge) {
          expiredUserIds.push(user.id);
        }
      }
    }

    if (expiredUserIds.length > 0) {
      console.log(`🗑️ Deleting ${expiredUserIds.length} users in bulk...`);

      // Bulk delete related records
      await Wallet.destroy({ where: { user_id: expiredUserIds } });
      await Notification.destroy({ where: { user_id: expiredUserIds } });
      await userRecharge.destroy({
        where: { user_id: expiredUserIds, status: "pending" },
      });
      await Gifts.destroy({
        where: { user_id: expiredUserIds, status: "pending" },
      });

      // Bulk delete users
      await Auth.destroy({ where: { id: expiredUserIds } });
    }

    console.log("✅ Cron Job Completed: Inactive users deleted");
  } catch (error) {
    console.error("❌ Error in cron job:", error.message);
  }
};

const deleteOldOfflineNotifications = async () => {
  try {
    const currentTimeIST = momentTimezone().tz("Asia/Kolkata");
    const expiredTimeIST = currentTimeIST.clone().subtract(24, "hours");

    // Find and delete offline notifications older than 24 hours
    const deletedCount = await OfflineNotification.destroy({
      where: {
        createdAt: {
          [Op.lte]: expiredTimeIST.toDate(),
        },
      },
    });

    if (deletedCount > 0) {
      console.log(`✅ Deleted ${deletedCount} offline notification(s) older than 24 hours`);
    }
  } catch (error) {
    console.error("❌ Error deleting old offline notifications:", error);
  }
};

module.exports = {
  deleteOldInactiveUsers,
  calculateDailyActiveTime,
  archiveStories,
  deleteStories,
  salaries,
  activeUsersOnly,
  deleteOldOfflineNotifications,
};
