const sendEmail = require("../../../middlewares/email-sender/emailSender");
const Database = require("../../../connections/connection");
const { uploadToS3 } = require("../../../helpers/amazons3");
const Auth = Database.user;
const { Op, fn, col, where } = require("sequelize");
const { Sequelize } = require("sequelize");
const Questions = Database.questions;
const { getSocket, updateInbox } = require("../../../services/socketService");
const Session = Database.session;
const sessionRejections = Database.sessionRejections;
const Leaves = Database.leaves;
const Form = Database.form;
const Salary = Database.salary;
const Story = Database.story;
const userRecharge = Database.userRecharge;
const userWallet = Database.wallet;
const Gifts = Database.gift;
const User = Database.user;
const momentTimezone = require("moment-timezone");
const listenerWallet = Database.listenerWallet;
const ListenerActivity = Database.listenerActivity;
const ListenerProfile = Database.listenerProfile;
const ListenerWallet = Database.listenerWallet;
const OfflineNotification = Database.offlineNotification;
const BlockedListener = Database.blockListener;
const BlockedUser = Database.blockUser;
const MutedListener = Database.muteListener;
const MutedUser = Database.muteUser;
const userName = Database.userName;
const Views = Database.views;
const moment = require("moment");
const { storyList, calcListenerActivityTime } = require("../../../services/socketService");
const admin = require("../../../config/firebase");
const { default: axios } = require("axios");
const isLive = process.env.NODE_ENV === "production";
console.log("Firebase apps:", admin.apps.length);

const sendOfflineNotification = async (req, res) => {
  try {
    let userId, listenerId;
    const role = req.user.role;
    const { id, title, type } = req.body;



    if (role == "user") {
      userId = req.user.id;
      listenerId = id;
    } else {
      listenerId = req.user.id;
      userId = id;
    }

    let fcm_token, device_type;
    // Prefer a nickname (user_names table) scoped to this listener when available
    let senderName = "Anonymous",
      senderImage = "",
      receiverName = "";

    let inviteType = "chatInvitation";
    let sesssionTitle = "chat";
    if (type == "call") {
      inviteType = "callInvitation";
      sesssionTitle = "call";
    } else if (type == "video") {
      inviteType = "videoInvitation";
      sesssionTitle = "video call";
    }
    let body = "";
    if (role == "user") {
      const listener = await Database.user.findOne({
        where: { id: listenerId },
      });
      fcm_token = listener.fcm_token;
      device_type = listener.device_type;

      const listerProfile = await Database.listenerProfile.findOne({
        where: { listenerId: listenerId },
      });

      receiverName = listerProfile.display_name;

      const nick = await Database.userName.findOne({
        where: { listenerId: listenerId, userId: userId },
        raw: true,
      });
      if (nick && nick.name) senderName = nick.name;
      if (nick && nick.image) senderImage = nick.image;

      body = `Hey ${receiverName.trim()}, ${senderName.trim()} want to talk to you, please ${sesssionTitle} back.`;

    } else {
      const listener = await Database.listenerProfile.findOne({
        where: { listenerId: listenerId },
      });
      const user = await Database.user.findOne({ where: { id: userId } });

      const nick = await Database.userName.findOne({
        where: { listenerId: listenerId, userId: userId },
        raw: true,
      });
      if (nick && nick.name) receiverName = nick.name;

      fcm_token = user.fcm_token;
      device_type = user.device_type;

      senderName = listener.display_name;
      senderImage = listener.display_image;

      body = `Hey, ${senderName.trim()} want to talk to you, please ${sesssionTitle} back.`;
    }

    if (!fcm_token) {
      return res.status(200).json({ message: "user not active" });
    }




    let listenerMessage = {
      token: fcm_token,
      notification: {
        title,
        body,
      },
      data: {
        title: `${senderName} is requesting a ${type || "chat"} session`,
        type: inviteType,
        senderName: senderName,
        senderImage: senderImage,
        senderId: role == "user" ? userId : listenerId,
        senderRole: role,
      },
    };

    if (device_type.toLowerCase() === "android") {
      listenerMessage.android = {
        notification: {
          sound: "default",
          priority: "high",
        },
      };
    } else if (device_type.toLowerCase() === "ios") {
      listenerMessage.apns = {
        payload: {
          aps: {
            sound: "default",
            alert: {
              title,
              body,
            },
          },
        },
      };
    }

    try {
      const listenerResponse = await admin.messaging().send(listenerMessage);

      await OfflineNotification.create({
        userId: userId,
        listenerId: listenerId,
        type: type || "chat",
        inviteByRole: role,
      });

      let lastMessageType = "invite for chat";
      if (type == "chat") {
        lastMessageType = "invite for chat";
      } else if (type == "call") {
        lastMessageType = "invite for call";
      } else if (type == "video") {
        lastMessageType = "invite for video";
      }

      // Update inbox entries for both user and listener
      await updateInbox(
        "offline_notification",
        "",
        userId,
        listenerId,
        lastMessageType
      );

      return res.status(200).json({
        message: "Notification sent successfully",
        listenerResponse,
      });
    } catch (firebaseError) {
      if (
        firebaseError.code === "messaging/registration-token-not-registered"
      ) {
        console.log("Invalid token, removing from database:", fcm_token);

        // Optional: remove or nullify the token in DB
        await Database.user.update({ fcm_token: null }, { where: { id } });

        return res.status(200).json({
          message: "FCM token is no longer valid. It has been removed.",
        });
      }

      // Other Firebase messaging errors
      console.error("Firebase messaging error:", firebaseError);
      return res.status(500).json({
        message: "Error sending notification",
        error: firebaseError.message,
      });
    }
  } catch (error) {
    console.error("Unexpected error:", error);
    res.status(500).json({
      message: "Unexpected error sending notification",
      error: error.message,
    });
  }
};

const listenerRequestList = async (req, res) => {
  try {
    const listener_request_list = await Auth.findAll({
      where: { listener_request_status: "pending" },
    });

    if (!listener_request_list) {
      return res.status(404).json({
        message: "requests not found",
      });
    }

    return res.status(200).json({
      message: "listener request list",
      requestList: listener_request_list,
    });
  } catch (error) {
    console.error("Error finding listener request :", error);
    return res.status(500).json({
      message: "Error finding listener request ",
      error: error.message,
    });
  }
};

const listenerFormLink = async (req, res) => {
  const userId = req.body.id;

  try {
    const user = await Auth.findOne({ where: { id: userId } });

    if (!user) {
      return res.status(404).json({ message: "User not found" });
    }

    // if (
    //   user.listener_request_status === "processing" ||
    //   user.listener_request_status === "no request" || 
    // ) {
      const emailSent = await sendEmail({
        to: user.email,
        subject: "Complete Your Listener Onboarding Form",
        text: `Dear Listener,

Please click the link below to access and complete your onboarding form:

https://talkandrelax.in/listerner-questions?userId=${userId}

Thank you,
Talk and Relax Team`,
      });

      if (!emailSent) {
        return res.status(500).json({
          message: "Failed to send onboarding email. Status not updated.",
        });
      }

      await Auth.update(
        { listener_request_status: "processing" },
        { where: { id: userId } }
      );

      return res.status(200).json({
        message:
          "User listener request status updated to 'processing' and confirmation email sent.",
      });
    // } else {
    //   return res.status(400).json({
    //     message: "Form link has already been sent previously.",
    //   });
    // }
  } catch (error) {
    console.error("Error in listenerFormLink:", error);
    return res.status(500).json({
      message: "Unexpected server error",
      error: error.message,
    });
  }
};

const listenerProfileFormLink = async (req, res) => {
  const userId = req.body.id;

  try {
    const user = await Auth.findOne({ where: { id: userId } });

    if (!user) {
      return res.status(404).json({ message: "User not found" });
    }

    const emailSent = await sendEmail({
      to: user.email,
      subject: "Complete Your Listener Profile",
      text: `Dear Listener,

Please click the link below to access the profile form:

https://talkandrelax.app.link?islisternerForm=true

Thank you,
Talk and Relax Team`,
    });

    if (!emailSent) {
      return res.status(500).json({
        message: "Failed to send profile form email. Status not updated.",
      });
    }

    await Auth.update(
      { listener_request_status: "profile in process" },
      { where: { id: userId } }
    );

    return res.status(200).json({
      message:
        "Profile form email sent and listener request status updated to 'profile in process'.",
    });
  } catch (error) {
    console.error("Error in listenerProfileFormLink:", error);
    return res.status(500).json({
      message: "Unexpected server error",
      error: error.message,
    });
  }
};

const storeQuestions = async (req, res) => {
  try {
    const { question1, question2, question3, question4, question5 } = req.body;

    const questionsData = {
      question1,
      question2,
      question3,
      question4,
      question5,
    };

    const newQuestions = await Questions.create(questionsData);

    return res.status(201).json({
      message: "Questions stored successfully",
      questions: newQuestions,
    });
  } catch (error) {
    console.error("Error storing questions:", error);
    return res.status(500).json({
      message: "Error storing questions",
      error: error.message,
    });
  }
};

const updateQuestions = async (req, res) => {
  try {
    const questionId = req.params.id;
    const { question1, question2, question3, question4, question5 } = req.body;

    const questions = await Questions.findByPk(questionId);

    if (!questions) {
      return res.status(404).json({
        message: "Questions not found",
      });
    }
    questions.question1 = question1;
    questions.question2 = question2;
    questions.question3 = question3;
    questions.question4 = question4;
    questions.question5 = question5;
    await questions.save();
    return res.status(200).json({
      message: "Questions updated successfully",
      questions,
    });
  } catch (error) {
    console.error("Error updating questions:", error);
    return res.status(500).json({
      message: "Error updating questions",
      error: error.message,
    });
  }
};

const listenerRequestApproval = async (req, res) => {
  const { userId } = req.body;

  try {
    // Find the user
    const user = await Auth.findOne({ where: { id: userId } });

    if (!user) {
      return res.status(404).json({
        message: "User not found",
      });
    }

    // Find the user's wallet
    const userWalletData = await userWallet.findOne({
      where: { user_id: user.id },
    });

    if (userWalletData) {
      await listenerWallet.create({
        listener_id: user.id,
        balance: userWalletData.balance || 0.0,
      });
    } else {
      await listenerWallet.create({
        listener_id: user.id,
        balance: 0.0,
      });
    }

    // Update user status to listener
    await Auth.update(
      {
        listener_request_status: "approved",
        role: "listener",
        is_new_listener: true,
      },
      { where: { id: userId } }
    );

    return res.status(200).json({
      message:
        "User listener request status updated and wallet transferred to listener",
    });
  } catch (error) {
    console.error("Error updating listener request status:", error);
    return res.status(500).json({
      message: "Error updating listener request status",
      error: error.message,
    });
  }
};
// const listenersList = async (req, res) => {
//   try {
//     const page = parseInt(req.query.page) || 1;
//     const pageSize = parseInt(req.query.pageSize) || 10;
//     const offset = (page - 1) * pageSize;

//     const { count: totalRecordsData, rows: users } =
//       await Database.user.findAndCountAll({
//         where: {
//           role: "listener",
//         },
//         attributes: {
//           exclude: [
//             "referal_code",
//             "role",
//             "otp",
//             "country_code",
//             "isVerified",
//             "mobile_number",
//             "email",
//             "fcm_token",
//             "token",
//             "listener_request_status",
//             "deactivateDate",
//           ],
//         },
//         include: [
//           {
//             model: Database.listenerProfile,
//             as: "listenerProfileData",
//             required: false,
//           },
//           {
//             model: Database.feedback,
//             as: "ratingData",
//             required: false,
//           },
//           {
//             model: Database.session,
//             as: "listenerSessionData",
//             required: false,
//           },
//         ],
//         limit: pageSize,
//         offset,
//       });
//     const { count: totalRecords, rows: usersData } =
//       await Database.user.findAndCountAll({
//         where: {
//           role: "listener",
//         },
//       });
//     const processedUsers = users.map((user) => {
//       const listenerProfile = user.listenerProfileData?.[0] || null;

//       const listenerProfileUpdate = {
//         id: listenerProfile?.id || null,
//         listenerId: listenerProfile?.listenerId || null,
//         displayName: listenerProfile?.display_name || null,
//         nichName: listenerProfile?.nick_name || null,
//         gender: listenerProfile?.gender || null,
//         age: listenerProfile?.age || null,
//         topic: listenerProfile?.topic || null,
//         service: listenerProfile?.service || null,
//         about: listenerProfile?.about || null,
//         image: listenerProfile?.image || null,
//       };

//       const feedbacks = user.ratingData || [];
//       const totalFeedbacks = feedbacks.length;

//       const starCounts = [0, 0, 0, 0, 0];
//       let totalStars = 0;

//       feedbacks.forEach((feedback) => {
//         const rating = feedback.rating;
//         if (rating >= 1 && rating <= 5) {
//           starCounts[rating - 1] += 1;
//           totalStars += rating;
//         }
//       });

//       const percentage = starCounts.map((count) =>
//         totalFeedbacks ? (count / totalFeedbacks) * 100 : 0
//       );
//       const averageRating = totalFeedbacks
//         ? (totalStars / totalFeedbacks).toFixed(2)
//         : 0;

//       let totalDurationMinutes = 0;
//       const sessions = user.listenerSessionData || [];
//       sessions.forEach((session) => {
//         totalDurationMinutes += session.total_duration;
//       });

//       let formattedDuration;
//       if (totalDurationMinutes < 1) {
//         formattedDuration = `${(totalDurationMinutes * 60).toFixed(0)} seconds`;
//       } else if (totalDurationMinutes < 60) {
//         formattedDuration = `${totalDurationMinutes.toFixed(2)} minutes`;
//       } else {
//         formattedDuration = `${(totalDurationMinutes / 60).toFixed(2)} hours`;
//       }

//       const { listenerSessionData, ratingData, ...userWithoutSessions } =
//         user.toJSON();

//       return {
//         ...userWithoutSessions,
//         listenerProfileData: listenerProfile ? listenerProfileUpdate : null,
//         feedbackStats: {
//           totalCount: totalFeedbacks,
//           averageRating: parseFloat(averageRating),
//         },
//         sessionStats: {
//           totalDurationMinutes,
//           formattedDuration,
//         },
//       };
//     });

//     res.status(200).json({
//       totalRecords,
//       totalPages: Math.ceil(totalRecords / pageSize),
//       currentPage: page,
//       pageSize,
//       users: processedUsers,
//     });
//   } catch (error) {
//     console.error("Error fetching listeners list:", error);
//     res.status(500).json({ message: "Internal server error" });
//   }
// };
const safeParseJSON = (value) => {
  try {
    const parsedValue = JSON.parse(value);
    return typeof parsedValue === "string"
      ? JSON.parse(parsedValue)
      : parsedValue;
  } catch (error) {
    console.warn("Failed to parse JSON:", value);
    return [];
  }
};

const listenersList = async (req, res) => {
  try {
    const page = parseInt(req.query.page || "1", 10);
    const limit = parseInt(req.query.limit || "10", 10);
    const offset = (page - 1) * limit;
    const search = req.query.search?.trim().toLowerCase() || "";

    const whereCondition = {
      role: "listener",
      is_soft_delete: false,
    };

    const includeCondition = [
      {
        model: Database.listenerProfile,
        as: "listenerProfileData",
        required: !!search, // Make join INNER JOIN only if searching
        where: search
          ? {
            [Op.and]: [
              where(fn("LOWER", col("listenerProfileData.display_name")), {
                [Op.like]: `%${search}%`,
              }),
            ],
          }
          : undefined,
      },
      {
        model: Database.feedback,
        as: "ratingData",
        attributes: ["rating"],
        required: false,
      },
      {
        model: Database.session,
        as: "listenerSessionData",
        attributes: ["total_duration"],
        required: false,
      },
    ];

    const { rows: users, count } = await Database.user.findAndCountAll({
      where: whereCondition,
      include: includeCondition,
      offset,
      limit,
      attributes: {
        exclude: [
          "referal_code",
          "role",
          "otp",
          "country_code",
          "isVerified",
          "mobile_number",
          "email",
          "fcm_token",
          "token",
          "listener_request_status",
          "deactivateDate",
        ],
      },
      distinct: true, // Required to get accurate count when using include
    });

    const processedUsers = users.map((user) => {
      const u = user.toJSON();
      const profile = u.listenerProfileData?.[0] ?? null;

      const listenerProfileUpdate = profile && {
        id: profile.id ?? null,
        listenerId: profile.listenerId ?? null,
        displayName: profile.display_name ?? null,
        nichName: profile.nick_name ?? null,
        gender: profile.gender ?? null,
        age: profile.age ?? null,
        topic: safeParseJSON(profile.topic),
        service: safeParseJSON(profile.service),
        languages: safeParseJSON(profile.languages),
        about: profile.about ?? null,
        image: profile.image ?? null,
      };

      const feedbacks = u.ratingData ?? [];
      const { totalStars, count } = feedbacks.reduce(
        (acc, f) => {
          if (f.rating >= 1 && f.rating <= 5) {
            acc.totalStars += f.rating;
            acc.count++;
          }
          return acc;
        },
        { totalStars: 0, count: 0 }
      );

      const averageRating = count
        ? parseFloat((totalStars / count).toFixed(2))
        : 0;

      const totalDurationMinutes = (u.listenerSessionData ?? []).reduce(
        (sum, s) => sum + (s.total_duration || 0),
        0
      );

      const formattedDuration =
        totalDurationMinutes < 1
          ? `${Math.round(totalDurationMinutes * 60)} seconds`
          : totalDurationMinutes < 60
            ? `${totalDurationMinutes.toFixed(2)} minutes`
            : `${(totalDurationMinutes / 60).toFixed(2)} hours`;

      const {
        listenerSessionData,
        ratingData,
        listenerProfileData,
        ...userWithoutExtras
      } = u;

      return {
        ...userWithoutExtras,
        listenerProfileData: listenerProfileUpdate ?? null,
        feedbackStats: {
          totalCount: count,
          averageRating,
        },
        sessionStats: {
          totalDurationMinutes,
          formattedDuration,
        },
      };
    });

    res.status(200).json({
      message: "Listeners list",
      listenersList: processedUsers,
      totalRecords: count,
      totalPages: Math.ceil(count / limit),
      currentPage: page,
    });
  } catch (error) {
    console.error("❌ Error fetching listeners list:", error);
    res.status(500).json({
      message: "Internal server error",
    });
  }
};

const listenerProfile = async (req, res) => {
  const userId = req.params.id;
  const user = req.user;

  try {
    const listenerWallet = await ListenerWallet.findOne({
      where: { listener_id: userId },
    });

    let isBlockedByListener = false;
    let isMutedByListener = false;
    let isBlockedByUser = false;
    let isMutedByUser = false;

    let senderName = "Anonymous",
      senderImage = "";
    if (user && user.role == "user") {
      let listenerId = userId;
      // Batch fetch blocked users for the listener (listenerId blocks userId)
      const blockedUsers = await BlockedUser.findOne({
        where: {
          listenerId: listenerId,
          userId: user.id,
        },
        attributes: ["userId"],
        raw: true, // Return plain objects for better performance
      });

      // Batch fetch muted users for the listener (listener mutes user)
      const mutedUsers = await MutedUser.findOne({
        where: {
          listenerId: listenerId,
          userId: user.id,
        },
        attributes: ["userId"],
        raw: true,
      });

      const blockedByUsers = await BlockedListener.findOne({
        where: {
          userId: user.id,
          listenerId: listenerId,
        },
        attributes: ["userId"],
        raw: true,
      });

      const mutedByUsers = await MutedListener.findOne({
        where: {
          userId: user.id,
          listenerId: listenerId,
        },
        attributes: ["userId"],
        raw: true,
      });

      isBlockedByListener = blockedUsers ? true : false;
      isMutedByListener = mutedUsers ? true : false;
      isBlockedByUser = blockedByUsers ? true : false;
      isMutedByUser = mutedByUsers ? true : false;

      // Prefer a nickname (user_names table) scoped to this listener when available

      const nick = await userName.findOne({
        where: { listenerId: userId, userId: user.id },
        raw: true,
      });
      if (nick && nick.name) senderName = nick.name;
      if (nick && nick.image) senderImage = nick.image;
    }

    const listenerProfile = await Database.user.findOne({
      where: { id: userId },
      attributes: {
        exclude: [
          "referal_code",
          "role",
          "otp",
          "country_code",
          "isVerified",
          "fcm_token",
          "token",
          "isActivate",
          "listener_request_status",
          "deactivateDate",
        ],
      },
      include: [
        {
          model: Database.listenerProfile,
          as: "listenerProfileData",
          required: false,
        },
      ],
    });

    if (!listenerProfile) {
      return res.status(404).json({
        message: "Listener profile not found",
      });
    }

    const profileData = listenerProfile.toJSON();

    // Parse JSON fields in listenerProfileData
    if (
      profileData.listenerProfileData &&
      profileData.listenerProfileData.length > 0
    ) {
      profileData.listenerProfileData = profileData.listenerProfileData.map(
        (data) => {
          let parsedTopic = [];
          let parsedService = [];
          let parsedLanguages = [];

          try {
            parsedTopic = JSON.parse(data.topic);
            if (typeof parsedTopic === "string") {
              parsedTopic = JSON.parse(parsedTopic);
            }
          } catch { }

          try {
            parsedService = JSON.parse(data.service);
            if (typeof parsedService === "string") {
              parsedService = JSON.parse(parsedService);
            }
          } catch { }

          try {
            parsedLanguages = JSON.parse(data.languages);
            if (typeof parsedLanguages === "string") {
              parsedLanguages = JSON.parse(parsedLanguages);
            }
          } catch { }

          return {
            ...data,
            topic: data.topic || [],
            service: data.service || [],
            languages: data.languages || [],
          };
        }
      );
    }

    // ✅ Calculate total session duration and income
    const sessions = await Database.session.findAll({
      where: { listener_id: userId },
    });

    // ⏱ Total Duration
    const totalDuration = sessions.reduce(
      (sum, session) => sum + (parseFloat(session.total_duration) || 0),
      0
    );

    // 💰 Total Income (from listener_credit)
    const totalIncome = sessions.reduce(
      (sum, session) => sum + (parseFloat(session.listener_credit) || 0),
      0
    );

    const formattedDuration =
      totalDuration >= 60
        ? `${(totalDuration / 60).toFixed(2)} hours`
        : `${totalDuration.toFixed(2)} minutes`;

    res.status(200).json({
      message: "Listener profile found",
      profile: {
        ...profileData,
        isBlockedByListener,
        isMutedByListener,
        isBlockedByUser,
        isMutedByUser,
        userNickNameSetByListener: senderName,
        userImageSetByListener: senderImage,
        balance: listenerWallet?.balance ? listenerWallet.balance : 0,
        totalSessionDuration: formattedDuration,
        totalIncome: parseFloat(totalIncome.toFixed(2)),
      },
    });
  } catch (error) {
    console.error("Error fetching listener profile:", error);
    res.status(500).json({
      message: "Internal server error",
    });
  }
};

const listenerProfileRecent = async (req, res) => {
  const { userId } = req.params;

  try {
    const sessionData = await Session.findAll({
      where: {
        user_id: userId,
      },
    });

    if (!sessionData || sessionData.length === 0) {
      return res.status(404).json({
        message: "Session data not found",
      });
    }

    const latestSessionsByListener = {};

    sessionData.forEach((session) => {
      const listenerId = session.listener_id;
      if (
        !latestSessionsByListener[listenerId] ||
        new Date(session.createdAt) >
        new Date(latestSessionsByListener[listenerId].createdAt)
      ) {
        latestSessionsByListener[listenerId] = session;
      }
    });

    const latestSessionsArray = Object.values(latestSessionsByListener);

    const listenerIds = latestSessionsArray.map(
      (session) => session.listener_id
    );

    const listeners = await ListenerProfile.findAll({
      where: {
        listenerId: listenerIds,
      },
    });

    const profiles = latestSessionsArray.map((session) => {
      const listenerProfile = listeners.find(
        (listener) => listener.listenerId === session.listener_id
      );

      let parsedTopic = [];
      let parsedService = [];
      let parsedLanguages = [];

      if (listenerProfile) {
        try {
          parsedTopic = JSON.parse(listenerProfile.topic);
          if (typeof parsedTopic === "string") {
            parsedTopic = JSON.parse(parsedTopic);
          }
        } catch (error) {
          console.warn("Failed to parse topic:", listenerProfile.topic);
        }

        try {
          parsedService = JSON.parse(listenerProfile.service);
          if (typeof parsedService === "string") {
            parsedService = JSON.parse(parsedService);
          }
        } catch (error) {
          console.warn("Failed to parse service:", listenerProfile.service);
        }
        try {
          parsedLanguages = JSON.parse(listenerProfile.languages);
          if (typeof parsedLanguages === "string") {
            parsedLanguages = JSON.parse(parsedLanguages);
          }
        } catch (error) {
          console.warn("Failed to parse languages:", listenerProfile.languages);
        }
      }

      const sessionData = {
        user_id: session.user_id,
        listener_id: listenerProfile?.listenerId || null,
        display_name: listenerProfile?.display_name || null,
        gender: listenerProfile?.gender || null,
        topic:
          Array.isArray(parsedTopic) && parsedTopic.length > 0
            ? parsedTopic
            : null,
        service:
          Array.isArray(parsedService) && parsedService.length > 0
            ? parsedService
            : null,
        languages:
          Array.isArray(parsedLanguages) && parsedLanguages.length > 0
            ? parsedLanguages
            : null,
        about: listenerProfile?.about || null,
        image: listenerProfile?.image || null,
      };

      return sessionData;
    });

    res.status(200).json({
      message: "Latest listener profiles found",
      profiles,
    });
  } catch (error) {
    console.error("Error fetching listener profiles:", error);
    res.status(500).json({
      message: "Internal server error",
    });
  }
};
const ratingList = async (req, res) => {
  try {
    const { userId } = req.params;
    const page = parseInt(req.query.page) || 1;
    const pageSize = parseInt(req.query.pageSize) || 10;
    const offset = (page - 1) * pageSize;

    const user = await Database.user.findOne({
      where: {
        id: userId,
        role: "listener",
      },
      attributes: {
        exclude: [
          "id",
          "fullName",
          "nationality",
          "is_video_call",
          "state",
          "createdAt",
          "updatedAt",
          "isActivate",
          "referal_code",
          "role",
          "otp",
          "country_code",
          "isVerified",
          "mobile_number",
          "email",
          "fcm_token",
          "token",
          "listener_request_status",
          "deactivateDate",
        ],
      },
      include: [
        {
          model: Database.session,
          as: "listenerSessionData",
          required: false,
        },
      ],
    });

    if (!user) {
      return res.status(404).json({ message: "User not found" });
    }

    // Fetch feedbacks in descending order by creation date
    const feedbacks = await Database.feedback.findAll({
      where: {
        listenerId: userId,
      },
      order: [["createdAt", "DESC"]], // Sort by `createdAt` in descending order
      limit: pageSize,
      offset: offset,
    });

    const totalFeedbackCount = await Database.feedback.count({
      where: {
        listenerId: userId,
      },
    });

    const totalFeedbacks = feedbacks.length;

    const starCounts = [0, 0, 0, 0, 0];
    let totalStars = 0;

    feedbacks.forEach((feedback) => {
      const rating = feedback.rating;
      if (rating >= 1 && rating <= 5) {
        starCounts[rating - 1] += 1;
        totalStars += rating;
      }
    });

    const percentage = starCounts.map((count) =>
      totalFeedbacks ? (count / totalFeedbacks) * 100 : 0
    );
    const averageRating = totalFeedbacks
      ? (totalStars / totalFeedbacks).toFixed(2)
      : 0;

    let totalDurationMinutes = 0;
    const sessions = user.listenerSessionData || [];
    sessions.forEach((session) => {
      totalDurationMinutes += session.total_duration;
    });

    let formattedDuration;
    if (totalDurationMinutes < 1) {
      formattedDuration = `${(totalDurationMinutes * 60).toFixed(0)} seconds`;
    } else if (totalDurationMinutes < 60) {
      formattedDuration = `${totalDurationMinutes.toFixed(2)} minutes`;
    } else {
      formattedDuration = `${(totalDurationMinutes / 60).toFixed(2)} hours`;
    }

    const { listenerSessionData, ...userWithoutSessions } = user.toJSON();

    const response = {
      pagination: {
        currentPage: page,
        pageSize,
        totalRecords: totalFeedbackCount,
        totalPages: Math.ceil(totalFeedbackCount / pageSize),
      },
      feedbackStats: {
        totalCount: totalFeedbackCount,
        percentage,
        averageRating: parseFloat(averageRating),
      },
      sessionStats: {
        totalDurationMinutes,
        formattedDuration,
      },
      ...userWithoutSessions,
      ratingData: feedbacks, // Feedback data in descending order
    };

    res.status(200).json({
      user: response,
    });
  } catch (error) {
    console.error("Error fetching listener data:", error);
    res.status(500).json({ message: "Internal server error" });
  }
};

const updateNickName = async (req, res) => {
  const { listenerId, nickName } = req.body;

  try {
    const listener = await ListenerProfile.findOne({
      where: { listenerId: listenerId },
    });

    if (!listener) {
      return res.status(404).json({
        message: "listener not found",
      });
    }

    await ListenerProfile.update(
      { nick_name: nickName },
      { where: { listenerId: listenerId } }
    );

    return res.status(200).json({
      message: "Nick name updated successfully",
    });
  } catch (error) {
    console.error("Error updating nick name:", error);
    return res.status(500).json({
      message: "Error updating nick name",
      error: error.message,
    });
  }
};

const story = async (req, res) => {
  try {
    const { listenerId } = req.body;
    const file = req.files?.story?.[0];

    if (!listenerId || !file) {
      return res.status(400).json({
        message: "listenerId and story (image or video) are required",
      });
    }

    const timeoutPromise = new Promise((_, reject) => {
      setTimeout(() => reject(new Error("Request timed out")), 30000);
    });

    const uploadUrl = await Promise.race([
      uploadToS3(file, "stories"),
      timeoutPromise,
    ]);

    const storyData = await Story.create({
      listenerId,
      story: uploadUrl,
      is_approved: false,
    });

    return res.status(201).json({
      message: "Story created successfully",
      story: storyData,
    });
  } catch (error) {
    console.error("Error storing listener profile:", error);
    return res.status(500).json({
      message: "Error storing story",
      error: error.message,
    });
  }
};

const approvedStory = async (req, res) => {
  try {
    const { listenerId } = req.body;

    if (!listenerId) {
      return res.status(400).json({ message: "listenerId is required" });
    }

    const listenerStory = await Story.findOne({
      where: { listenerId: listenerId },
    });
    if (!listenerStory) {
      return res.status(404).json({ message: "Listener story not found" });
    }

    await Story.update(
      { is_approved: true, approved_time: new Date() },
      {
        where: { listenerId: listenerId },
        returning: true,
      }
    );

    const updatedStory = await Story.findOne({
      where: { listenerId: listenerId },
    });

    const io = getSocket();
    if (io) {
      const page = 1;
      const pageSize = 10;

      const socket = io;
      storyList(socket, { page, pageSize });
    }

    return res.status(200).json({
      message: "Story approved successfully",
      Story: updatedStory,
    });
  } catch (error) {
    return res.status(500).json({
      message: "Error approving story",
      error: error.message,
    });
  }
};
const getAllStories = async (req, res) => {
  try {
    let { page = 1, pageSize = 10, search = "" } = req.query;
    page = parseInt(page);
    pageSize = parseInt(pageSize);

    const offset = (page - 1) * pageSize;

    const includeCondition = [
      {
        model: ListenerProfile,
        as: "listenerStoryData", // MUST match association alias
        attributes: ["id", "display_name", "nick_name", "image"],
        where: search
          ? {
            [Op.or]: [
              { display_name: { [Op.like]: `%${search}%` } },
              { nick_name: { [Op.like]: `%${search}%` } },
            ],
          }
          : undefined,
        required: !!search, // ⬅ true when searching, false otherwise
      },
    ];

    const { rows: stories, count: total } = await Story.findAndCountAll({
      include: includeCondition,
      order: [["createdAt", "DESC"]],
      limit: pageSize,
      offset,
      distinct: true,
    });

    // If searching & no match, return empty array
    if (search && total === 0) {
      return res.status(200).json({
        message: "No stories found for given search",
        stories: [],
        pagination: { total: 0, page, pageSize, totalPages: 0 },
      });
    }

    return res.status(200).json({
      message: "Stories fetched successfully",
      stories,
      pagination: {
        total,
        page,
        pageSize,
        totalPages: Math.ceil(total / pageSize),
      },
    });
  } catch (error) {
    console.error("Error fetching stories:", error);
    return res.status(500).json({
      message: "Error fetching stories",
      error: error.message,
    });
  }
};

const getListenerStories = async (req, res) => {
  try {
    const { listenerId } = req.query;
    const page = parseInt(req.query.page) || 1;
    const pageSize = parseInt(req.query.pageSize) || 10;
    const offset = (page - 1) * pageSize;

    if (!listenerId) {
      return res.status(400).json({
        message: "listenerId is required",
      });
    }

    const { rows: stories, count: total } = await Story.findAndCountAll({
      where: {
        listenerId: listenerId,
      },
      order: [["createdAt", "DESC"]],
      limit: pageSize,
      offset,
      attributes: [
        "id",
        "listenerId",
        "story",
        "is_approved",
        "approved_time",
        "viewCount",
        "likeCount",
        "createdAt",
        "updatedAt",
      ],
    });

    const totalPages = Math.ceil(total / pageSize);

    return res.status(200).json({
      message: "Stories fetched successfully",
      stories,
      pagination: {
        total,
        page,
        pageSize,
        totalPages,
      },
    });
  } catch (error) {
    console.error("Error fetching listener stories:", error);
    return res.status(500).json({
      message: "Error fetching listener stories",
      error: error.message,
    });
  }
};

const getStoryViewers = async (req, res) => {
  try {
    const { storyId } = req.query;
    const page = parseInt(req.query.page) || 1;
    const pageSize = parseInt(req.query.pageSize) || 10;
    const filter = req.query.filter || "all"; // "all", "viewed", "liked"
    const offset = (page - 1) * pageSize;

    if (!storyId) {
      return res.status(400).json({
        message: "storyId is required",
      });
    }

    // Verify story exists and get listenerId
    const story = await Story.findOne({ where: { id: storyId } });
    if (!story) {
      return res.status(404).json({
        message: "Story not found",
      });
    }

    const listenerId = story.listenerId;

    // Build where clause based on filter
    const whereClause = {
      storyId: storyId,
    };

    if (filter === "liked") {
      whereClause.is_liked = true;
    }

    const { rows: views, count: total } = await Views.findAndCountAll({
      where: whereClause,
      order: [["createdAt", "DESC"]],
      limit: pageSize,
      offset,
      distinct: true,
    });

    // Get user IDs from views
    const userIds = views.map((view) => view.userId);

    // Fetch user names from user_names table for this listener
    const userNamesData = userIds.length
      ? await userName.findAll({
        where: {
          listenerId: listenerId,
          userId: { [Op.in]: userIds },
        },
        attributes: ["userId", "name", "image"],
      })
      : [];

    // Create a map of user names for quick lookup
    const userNameMap = {};
    userNamesData.forEach((userNameRecord) => {
      userNameMap[userNameRecord.userId] = {
        name: userNameRecord.name,
        image: userNameRecord.image,
      };
    });

    // Fetch user data for all user IDs
    const usersData = userIds.length
      ? await Auth.findAll({
        where: {
          id: { [Op.in]: userIds },
        },
        attributes: [
          "id",
          "fullName",
          "user_image",
          "email",
          "mobile_number",
          "is_online",
        ],
      })
      : [];

    // Create a map of user data for quick lookup
    const userMap = {};
    usersData.forEach((user) => {
      userMap[user.id] = user.toJSON();
    });

    // Format response
    const users = views.map((view) => {
      const viewData = view.toJSON();
      const userData = userMap[viewData.userId] || {};
      const userNameData = userNameMap[viewData.userId];

      return {
        userId: viewData.userId,
        name: userNameData?.name || "Anonymous",
        image: userNameData?.image || null,
        fullName: userData.fullName || null,
        email: userData.email || null,
        mobile_number: userData.mobile_number || null,
        is_online: userData.is_online || false,
        is_liked: viewData.is_liked || false,
        viewedAt: viewData.createdAt || null,
      };
    });

    const totalPages = Math.ceil(total / pageSize);

    return res.status(200).json({
      message: "Story viewers fetched successfully",
      users,
      pagination: {
        total,
        page,
        pageSize,
        totalPages,
      },
    });
  } catch (error) {
    console.error("Error fetching story viewers:", error);
    return res.status(500).json({
      message: "Error fetching story viewers",
      error: error.message,
    });
  }
};

const deleteStory = async (req, res) => {
  try {
    const { storyId } = req.params;

    if (!storyId) {
      return res.status(400).json({ message: "Story ID is required" });
    }

    const story = await Story.findByPk(storyId);
    if (!story) {
      return res.status(404).json({ message: "Story not found" });
    }

    // If you want to delete from DigitalOcean Spaces too
    if (story.story) {
      try {
        const { deleteS3File } = require("../../../helpers/amazons3");
        await deleteS3File(story.story);
      } catch (err) {
        console.warn("Failed to delete from DigitalOcean Spaces:", err.message);
      }
    }

    await Views.destroy({ where: { storyId: storyId } });
    await Story.destroy({ where: { id: storyId } });

    return res.status(200).json({
      message: "Story deleted successfully",
    });
  } catch (error) {
    console.error("Error deleting story:", error);
    return res.status(500).json({
      message: "Error deleting story",
      error: error.message,
    });
  }
};

const views = async (req, res) => {
  try {
    const { storyId, listenerId, userId } = req.body;
    const existView = await Views.findOne({
      where: { storyId: storyId, listenerId: listenerId, userId: userId },
    });

    if (existView) {
      res.status(400).send({
        message: "alreay view added",
      });
    } else {
      const data = {
        storyId,
        listenerId,
        userId,
      };
      Views.create(data).then((result) => {
        res.status(200).send({
          message: "view added successfulyy",
          view: result,
        });
      });
    }
  } catch (error) {
    console.error("Error adding views:", error);
    res.status(500).send({
      message: "Error adding views",
      error: error,
    });
  }
};

const viewData = async (req, res) => {
  try {
    const { id } = req.params;
    const viewsData = await Views.findAll({
      where: { storyId: id },
    });
    res.status(200).send({
      message: "views list",
      views: viewsData.length,
    });
  } catch (error) {
    console.error("Error fetching views:", error);
    res.status(500).send({
      message: "Error fetching views",
      error: error,
    });
  }
};

const leaveRecords = async (req, res) => {
  try {
    const listenerId = req.params.listenerId;
    const IST = "Asia/Kolkata";
    const today = momentTimezone().tz(IST);
    const currentDay = today.date();

    let periodStart, periodEnd, salaryMonth;

    if (currentDay >= 26) {
      periodStart = today.clone().date(26).startOf("day");
      periodEnd = today.clone().add(1, "month").date(25).endOf("day");
      salaryMonth = today.format("MM/YYYY");
    } else {
      periodStart = today.clone().subtract(1, "month").date(26).startOf("day");
      periodEnd = today.clone().date(25).endOf("day");
      salaryMonth = today.clone().subtract(1, "month").format("MM/YYYY");
    }

    const todayStartIST = today.clone().startOf("day").toDate();
    const todayEndIST = today.clone().endOf("day").toDate();

    // Fetch missed sessions with proper date range
    const sessionRejection = await sessionRejections.findAll({
      where: {
        listenerId,
        [Op.and]: [
          Sequelize.where(Sequelize.fn("DATE", Sequelize.col("rejectedAt")), {
            [Op.between]: [
              periodStart.clone().tz(IST).format("YYYY-MM-DD"),
              periodEnd.clone().tz(IST).format("YYYY-MM-DD"),
            ],
          }),
        ],
      },
    });

    // Fetch leaves using DATE-only comparison to avoid timezone errors
    const leaveData = await Leaves.findAll({
      where: {
        listenerId,
        [Op.and]: [
          Sequelize.where(Sequelize.fn("DATE", Sequelize.col("leave_date")), {
            [Op.between]: [
              periodStart.clone().tz(IST).format("YYYY-MM-DD"),
              periodEnd.clone().tz(IST).format("YYYY-MM-DD"),
            ],
          }),
        ],
      },
    });

    const noSessionData = !sessionRejection || sessionRejection.length === 0;
    const noLeaveData = !leaveData || leaveData.length === 0;

    // if (noSessionData && noLeaveData) {
    //   return res.status(200).send({
    //     message: "No leave records found for this cycle",
    //     salaryMonth,
    //     leavesCount: 0,
    //     allowedLeaves: 6,
    //     remainingLeaves: 6,
    //     extraLeaves: 0,
    //     extraCharges: 0,
    //     penalty2: 0,
    //     todayMissedSessions: 0,
    //     todayLeaveCount: 0,
    //     totalMissedSessionsThisMonth: 0,
    //   });
    // }

    // Group session rejections by day and user to find 3 consecutive rejections
    const rejectionsByDay = {};
    sessionRejection.forEach((rejection) => {
      const dateObj = momentTimezone(rejection.rejectedAt).tz(IST);
      const dateKey = dateObj.format("YYYY-MM-DD");
      if (!rejectionsByDay[dateKey]) {
        rejectionsByDay[dateKey] = {};
      }
      if (!rejectionsByDay[dateKey][rejection.userId]) {
        rejectionsByDay[dateKey][rejection.userId] = [];
      }
      rejectionsByDay[dateKey][rejection.userId].push(rejection);
    });

    // Count missed session penalties (3 consecutive rejections from same user = 1 penalty)
    let missedSessionPenaltyCount = 0;
    Object.keys(rejectionsByDay).forEach((dateKey) => {
      Object.keys(rejectionsByDay[dateKey]).forEach((userId) => {
        const rejections = rejectionsByDay[dateKey][userId];
        // If 3 or more rejections from same user on same day, count as 1 missed session penalty
          missedSessionPenaltyCount +=  rejections.length;
      });
    });

    // Group records by day for display
    const groupedLeaves = [...sessionRejection, ...leaveData].reduce(
      (acc, record) => {
        const dateObj = momentTimezone(
          record.rejectedAt || record.leave_date
        ).tz(IST);
        const dateKey = dateObj.format("DD/MM/YYYY");

        if (!acc[dateKey]) {
          acc[dateKey] = {
            date: dateKey,
            totalLeaves: 0,
            missedSessions: 0,
          };
        }

        if (record.leave_date) acc[dateKey].totalLeaves += 1;
        if (record.rejectedAt) acc[dateKey].missedSessions += 1;

        return acc;
      },
      {}
    );

    // Today's data
    const todayLeaves = leaveData.filter((l) => {
      const leaveDateIST = momentTimezone(l.leave_date).tz(IST).toDate();
      return leaveDateIST >= todayStartIST && leaveDateIST <= todayEndIST;
    });

    const todayMissed = sessionRejection.filter((s) => {
      const rejectedAtIST = momentTimezone(s.rejectedAt).tz(IST).toDate();
      return rejectedAtIST >= todayStartIST && rejectedAtIST <= todayEndIST;
    });

    // Counts
    const todayMissedSessions = todayMissed.length;
    const todayLeaveCount = todayLeaves.length;
    const leaveCount = leaveData.length;
    const totalMissedSessionsThisMonth = sessionRejection.length;

    // Charges
    const maxAllowedLeaves = 6;
    const leaveChargePerDay = 100;
    const missedSessionPenaltyCharge = 150;
    
    // Calculate missed session penalty (150 Rs per occurrence of 3 consecutive rejections)
    const missedSessionPenalty = Math.floor(missedSessionPenaltyCount / 3) * missedSessionPenaltyCharge;

    let leavePenalty = 0;
    if (leaveCount > maxAllowedLeaves) {
      leavePenalty = (leaveCount - maxAllowedLeaves) * leaveChargePerDay;
    }

    const { totalActiveMinutes } =
              await calcListenerActivityTime(listenerId);

    return res.status(200).send({
      message: "Leave + Missed session report (26th–25th cycle)",
      salaryMonth,
      totalActiveMinutes: totalActiveMinutes,
      totalPenalty: leavePenalty + missedSessionPenalty,
      totalLeaves : leaveCount,
      allowedLeaves: maxAllowedLeaves,
      leavesLeft : Math.max(maxAllowedLeaves - leaveCount, 0),
      extraLeaves: Math.max(leaveCount - maxAllowedLeaves, 0),
      penaltyPerExtraLeaves: leaveChargePerDay,
      leavePenalty: leavePenalty,
      missedSession: missedSessionPenaltyCount,
      penaltyPer3MissedSession: missedSessionPenaltyCharge,
      missedSessionPenalty: missedSessionPenalty,
      // extraCharges,
      // missedSessionPenaltyCount ,
      // penalty2,
      // todayMissedSessions,
      // todayLeaveCount,
      // totalMissedSessionsThisMonth,
    });
  } catch (error) {
    console.error("Error fetching leave records:", error);
    return res.status(500).json({
      message: "Error fetching leave records",
      error: error.message,
    });
  }
};

const sessionRecords = async (req, res) => {
  try {
    const listenerId = req.params.listenerId;
    const listener = await ListenerProfile.findOne({
      where: { listenerId: listenerId },
    });

    if (!listener || !listener.active_date) {
      return res.status(400).json({
        message: "Listener not found or active_date not available",
      });
    }

    const timeZone = "Asia/Kolkata";
    const now = momentTimezone().tz(timeZone);
    const todayDate = now.date();

    let startDate;
    if (todayDate < 26) {
      startDate = now.clone().subtract(1, "month").date(26).startOf("day");
    } else {
      startDate = now.clone().date(26).startOf("day");
    }

    const endDate = now.clone().endOf("day");

    const todayKey = now.format("DD/MM/YYYY");

    const sessions = await Session.findAll({
      where: {
        listener_id: listenerId,
        createdAt: {
          [Op.between]: [startDate.toDate(), endDate.toDate()],
        },
      },
    });

    const groupedSessions = sessions.reduce((acc, session) => {
      const dateKey = momentTimezone(session.createdAt)
        .tz(timeZone)
        .format("DD/MM/YYYY");

      if (!acc[dateKey]) {
        acc[dateKey] = {
          date: dateKey,
          totalUsers: 0,
          listeningTime: 0,
          totalEarnings: 0,
        };
      }

      acc[dateKey].totalUsers += 1;
      acc[dateKey].listeningTime += session.total_duration || 0;
      acc[dateKey].totalEarnings += parseFloat(session.listener_credit) || 0;

      return acc;
    }, {});

    const allDays = [];
    for (
      let d = startDate.clone();
      d.isSameOrBefore(endDate);
      d.add(1, "day")
    ) {
      const dateKey = d.tz(timeZone).format("DD/MM/YYYY");

      if (!groupedSessions[dateKey]) {
        groupedSessions[dateKey] = {
          date: dateKey,
          totalUsers: 0,
          listeningTime: 0,
          totalEarnings: 0,
        };
      }

      allDays.push(groupedSessions[dateKey]);
    }

    const reportData = await Promise.all(
      allDays
        .filter((session) => session.date !== todayKey)
        .map(async (session) => {
          const [day, month, year] = session.date.split("/");
          const start = momentTimezone(`${year}-${month}-${day}`)
            .tz(timeZone)
            .startOf("day");
          const end = start.clone().add(1, "day");

          const listenerActivities = await ListenerActivity.findAll({
            where: {
              listenerId,
              timestamp: {
                [Op.gte]: start.toDate(),
                [Op.lt]: end.toDate(),
              },
            },
            order: [["timestamp", "ASC"]],
          });

          let totalActiveTime = 0;
          let lastActiveTimestamp = null;
          let lastStatus = null;

          // If no activities, listener never came online
          if (listenerActivities.length === 0) {
            return {
              dailyReport: session.date,
              totalUsers: session.totalUsers,
              listeningTime: `${session.listeningTime.toFixed(2)} Min`,
              avgListeningTime: session.totalUsers
                ? (session.listeningTime / session.totalUsers).toFixed(2)
                : "0",
              earning: `₹ ${session.totalEarnings.toFixed(2)}`,
              activeTime: "0 Min",
              activeHours: "0.00",
              attendanceStatus: "Leave",
              isMarkedAttendance: false,
            };
          }

          listenerActivities.forEach((activity) => {
            if (activity.status === "active") {
              if (lastStatus !== "active") {
                lastActiveTimestamp = new Date(activity.timestamp);
              }
              lastStatus = "active";
            } else if (activity.status === "inactive" && lastActiveTimestamp) {
              const inactiveTimestamp = new Date(activity.timestamp);
              const duration = inactiveTimestamp - lastActiveTimestamp;
              totalActiveTime += duration;
              lastActiveTimestamp = null;
              lastStatus = "inactive";
            }
          });

          // If still active at end of day, calculate until end of day
          if (lastStatus === "active" && lastActiveTimestamp) {
            totalActiveTime += end.toDate() - lastActiveTimestamp;
          }

          const totalActiveMinutes = Math.round(totalActiveTime / (1000 * 60));
          const totalActiveHours = totalActiveMinutes / 60;
          const avgListeningTime = session.totalUsers
            ? (session.listeningTime / session.totalUsers).toFixed(2)
            : "0";

          // Mark attendance: >= 3 hours = present, < 3 hours = leave
          const attendanceStatus = totalActiveHours >= 3 ? "Present" : "Leave";
          const isMarkedAttendance = totalActiveHours >= 3;

          return {
            dailyReport: session.date,
            totalUsers: session.totalUsers,
            listeningTime: `${session.listeningTime.toFixed(2)} Min`,
            avgListeningTime: `${avgListeningTime} Min`,
            earning: `₹ ${session.totalEarnings.toFixed(2)}`,
            activeTime: `${totalActiveMinutes} Min`,
            activeHours: totalActiveHours.toFixed(2),
            attendanceStatus,
            isMarkedAttendance,
          };
        })
    );

    reportData.sort((a, b) => {
      const [dayA, monthA, yearA] = a.dailyReport.split("/");
      const [dayB, monthB, yearB] = b.dailyReport.split("/");

      const dateA = new Date(`${yearA}-${monthA}-${dayA}`);
      const dateB = new Date(`${yearB}-${monthB}-${dayB}`);

      return dateB - dateA;
    });

    res.status(200).send({
      message: "Daily session reports",
      reports: reportData,
    });
  } catch (error) {
    console.error("Error fetching session records:", error);
    return res.status(500).json({
      message: "Error fetching session records",
      error: error.message,
    });
  }
};

// Controller function
const addUserName = async (req, res) => {
  try {
    const { name, listenerId, userId, dpName } = req.body;
    let profileDpUrl;

    if (dpName === "happy") {
      profileDpUrl = `${process.env.DO_CDN_ENDPOINT}/profile-dp/happy.png`;
    } else if (dpName === "sweet") {
      profileDpUrl = `${process.env.DO_CDN_ENDPOINT}/profile-dp/sweet.png`;
    } else if (dpName === "evil_naughty") {
      profileDpUrl = `${process.env.DO_CDN_ENDPOINT}/profile-dp/evil_naughty.png`;
    } else if (dpName === "frustrating") {
      profileDpUrl = `${process.env.DO_CDN_ENDPOINT}/profile-dp/frustrating.png`;
    } else if (dpName === "boring") {
      profileDpUrl = `${process.env.DO_CDN_ENDPOINT}/profile-dp/boring.png`;
    } else if (dpName === "talkative") {
      profileDpUrl = `${process.env.DO_CDN_ENDPOINT}/profile-dp/talkative.png`;
    } else if (dpName === "calm") {
      profileDpUrl = `${process.env.DO_CDN_ENDPOINT}/profile-dp/calm.png`;
    } else if (dpName === "crazy_fun") {
      profileDpUrl = `${process.env.DO_CDN_ENDPOINT}/profile-dp/crazy_fun.png`;
    } else if (dpName === "sassy") {
      profileDpUrl = `${process.env.DO_CDN_ENDPOINT}/profile-dp/sassy.png`;
    } else if (dpName === "emotional") {
      profileDpUrl = `${process.env.DO_CDN_ENDPOINT}/profile-dp/emotional.png`;
    } else if (dpName === "angry") {
      profileDpUrl = `${process.env.DO_CDN_ENDPOINT}/profile-dp/angry.png`;
    } else if (dpName === "cool_chill") {
      profileDpUrl = `${process.env.DO_CDN_ENDPOINT}/profile-dp/cool_chill.png`;
    } else if (dpName === "bear-face") {
      profileDpUrl = `${process.env.DO_CDN_ENDPOINT}/profile-dp/bear-face.png`;
    } else if (dpName === "brown-bear") {
      profileDpUrl = `${process.env.DO_CDN_ENDPOINT}/profile-dp/brown-bear.png`;
    } else if (dpName === "dog-face") {
      profileDpUrl = `${process.env.DO_CDN_ENDPOINT}/profile-dp/dog-face.png`;
    } else if (dpName === "dog") {
      profileDpUrl = `${process.env.DO_CDN_ENDPOINT}/profile-dp/dog.png`;
    } else if (dpName === "fox") {
      profileDpUrl = `${process.env.DO_CDN_ENDPOINT}/profile-dp/fox.png`;
    } else if (dpName === "koala") {
      profileDpUrl = `${process.env.DO_CDN_ENDPOINT}/profile-dp/koala.png`;
    } else if (dpName === "lion") {
      profileDpUrl = `${process.env.DO_CDN_ENDPOINT}/profile-dp/lion.png`;
    } else if (dpName === "monkey-face") {
      profileDpUrl = `${process.env.DO_CDN_ENDPOINT}/profile-dp/monkey-face.png`;
    } else if (dpName === "puppy") {
      profileDpUrl = `${process.env.DO_CDN_ENDPOINT}/profile-dp/puppy.png`;
    } else if (dpName === "smiling-star") {
      profileDpUrl = `${process.env.DO_CDN_ENDPOINT}/profile-dp/smiling-star.png`;
    } else if (dpName === "tiger") {
      profileDpUrl = `${process.env.DO_CDN_ENDPOINT}/profile-dp/tiger.png`;
    }

    // Check if record already exists
    const existingUserName = await userName.findOne({
      where: { listenerId, userId },
    });

    let result;
    if (existingUserName) {
      // Update existing record
      await existingUserName.update({ name: name, image: profileDpUrl });
      result = existingUserName;
    } else {
      // Insert new record
      result = await userName.create({
        name: name,
        listenerId: listenerId,
        userId: userId,
        image: profileDpUrl,
      });
    }

    res.status(200).send({
      message: existingUserName
        ? "Nick name updated successfully"
        : "Nick name added successfully",
      username: result,
    });
  } catch (error) {
    console.error("Error adding/updating nick name:", error);
    res.status(500).send({
      message: "Error adding/updating nick name",
      error: error.message,
    });
  }
};

const userNames = async (req, res) => {
  try {
    const listenerId = req.params.listenerId;
    const userNames = await userName.findAll({
      where: { listenerId: listenerId },
    });
    res.status(200).send({
      message: "usernames list",
      userNamesList: userNames,
    });
  } catch (error) {
    console.error("Error fetching usernames list:", error);
    return res.status(500).json({
      message: "Internal server error",
      error: error,
    });
  }
};

const listenerActivity = async (req, res) => {
  try {
    const { listenerId } = req.params;
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    const tomorrow = new Date(today);
    tomorrow.setDate(today.getDate() + 1);

    const listenerActivities = await ListenerActivity.findAll({
      where: {
        listenerId,
        timestamp: {
          [Op.gte]: today,
          [Op.lt]: tomorrow,
        },
      },
      order: [["timestamp", "ASC"]],
    });

    if (listenerActivities.length === 0) {
      return res.status(200).send({
        message: "No activity records found for today",
        totalActiveMinutes: 0,
        totalInactiveMinutes: 0,
        listenerActivities: [],
      });
    }

    let totalActiveTime = 0;
    let totalInactiveTime = 0;
    let lastActiveTimestamp = null;

    listenerActivities.forEach((activity) => {
      if (activity.status === "active") {
        lastActiveTimestamp = new Date(activity.timestamp);
      } else if (activity.status === "inactive" && lastActiveTimestamp) {
        const inactiveTimestamp = new Date(activity.timestamp);
        const duration = inactiveTimestamp - lastActiveTimestamp;
        totalActiveTime += duration;
        totalInactiveTime += duration;
        lastActiveTimestamp = null;
      }
    });

    const totalActiveMinutes = Math.round(totalActiveTime / (1000 * 60));
    const totalInactiveMinutes = Math.round(totalInactiveTime / (1000 * 60));

    res.status(200).send({
      message: "Listener activity and online time for today",
      totalActiveMinutes,
      totalInactiveMinutes,
      listenerActivities,
    });
  } catch (error) {
    console.error("Error fetching listener activity:", error);
    return res.status(500).json({
      message: "Internal server error",
      error: error.message,
    });
  }
};

// Admin //-----------------------------------------------------------------
const listenerList = async (req, res) => {
  try {
    const page = parseInt(req.query.page) || 1;
    const limit = req.query.pageSize || 10;
    const pageSize = limit === "all" ? null : parseInt(limit, 10);
    const offset = pageSize ? (page - 1) * pageSize : 0;

    const searchParams = req.query.searchParams?.toLowerCase() || null;
    const fromDateQuery = req.query.fromDate || null;
    const toDateQuery = req.query.toDate || null;
    const archived = req.query.archived || false;
    const whereClause = {
      role: "listener",
      is_soft_delete: archived === "true" ? true : false,
    };
    if (fromDateQuery && toDateQuery) {
      const dateStart = new Date(fromDateQuery);
      dateStart.setHours(0, 0, 0, 0);
      const dateEnd = new Date(toDateQuery);
      dateEnd.setHours(23, 59, 59, 999);
      whereClause.createdAt = {
        [Op.between]: [dateStart, dateEnd],
      };
    }
    let users = await Auth.findAll({ where: whereClause });

    const userIds = users.map((user) => user.id);
    const [wallets, profiles] = await Promise.all([
      ListenerWallet.findAll({ where: { listener_id: userIds } }),
      ListenerProfile.findAll({ where: { listenerId: userIds } }),
    ]);
    if (searchParams) {
      users = users.filter((user) => {
        const profile = profiles.find((p) => p.listenerId === user.id);
        const mobileMatch = String(user.mobile_number || "")
          .toLowerCase()
          .includes(searchParams);
        const displayNameMatch = String(profile?.display_name || "")
          .toLowerCase()
          .includes(searchParams);
        return mobileMatch || displayNameMatch;
      });
    }

    const totalUsers = users.length;
    const paginatedUsers = pageSize
      ? users.slice(offset, offset + pageSize)
      : users;
    const usersWithBalance = paginatedUsers.map((user) => {
      const wallet = wallets.find((w) => w.listener_id === user.id);
      const profile = profiles.find((p) => p.listenerId === user.id);
      return {
        ...user.toJSON(),
        balance: wallet ? parseFloat(wallet.balance) : 0,
        display_name: profile ? profile.display_name : "",
        walletDate: wallet ? wallet.createdAt : "",
      };
    });
    usersWithBalance.sort(
      (a, b) => new Date(b.walletDate) - new Date(a.walletDate)
    );

    return res.status(200).json({
      message: "User list fetched successfully",
      data: {
        pagination: pageSize
          ? {
            currentPage: page,
            pageSize,
            totalRecords: totalUsers,
            totalPages: Math.ceil(totalUsers / pageSize),
          }
          : {
            currentPage: 1,
            pageSize: totalUsers,
            totalRecords: totalUsers,
            totalPages: 1,
          },
        users: usersWithBalance,
      },
    });
  } catch (error) {
    console.error("Error fetching user list:", error);
    return res.status(500).json({
      message: "Internal server error",
      error: error.message,
    });
  }
};

const listenerChargeList = async (req, res) => {
  try {
    const { page = 1, limit = 10, search = "" } = req.query;

    const pageNumber = parseInt(page);
    const limitNumber = parseInt(limit);
    const offset = (pageNumber - 1) * limitNumber;

    // Build search condition
    const whereClause = {};
    if (search) {
      whereClause[Op.or] = [{ display_name: { [Op.like]: `%${search}%` } }];
    }

    const { count, rows } = await ListenerProfile.findAndCountAll({
      where: whereClause,
      limit: limitNumber,
      offset: offset,
      order: [["createdAt", "DESC"]],
    });

    return res.status(200).json({
      message: "Listener list fetched successfully",
      data: rows,
      pagination: {
        total: count,
        page: pageNumber,
        limit: limitNumber,
      },
    });
  } catch (error) {
    console.error("Error fetching listener list:", error);
    return res.status(500).json({
      message: "Internal server error",
      error: error.message,
    });
  }
};
// const listenerList = async (req, res) => {
//   try {
//     const page = parseInt(req.query.page) || 1;
//     const pageSize = parseInt(req.query.pageSize) || 10;
//     const offset = (page - 1) * pageSize;
//     const searchParams = req.query.searchParams || null;
//     const selectedDate = req.query.date || null;

//     const whereClause = { role: "listener" };

//     if (searchParams) {
//       whereClause[Op.and] = [
//         Sequelize.where(
//           Sequelize.fn("LOWER", Sequelize.col("fullName")),
//           "LIKE",
//           `%${searchParams.toLowerCase()}%`
//         ),
//       ];
//     }

//     if (selectedDate) {
//       const dateStart = new Date(selectedDate);
//       dateStart.setHours(0, 0, 0, 0);
//       const dateEnd = new Date(selectedDate);
//       dateEnd.setHours(23, 59, 59, 999);

//       whereClause.createdAt = {
//         [Op.between]: [dateStart, dateEnd],
//       };
//     }

//     const { count: totalUsers, rows: users } = await Auth.findAndCountAll({
//       where: whereClause,
//       limit: pageSize,
//       offset,
//     });

//     const wallets = await ListenerWallet.findAll();

//     const usersWithBalance = users.map((user) => {
//       const wallet = wallets.find((w) => w.listener_id === user.id);
//       return {
//         ...user.toJSON(),
//         balance: wallet ? wallet.balance : "0.00",
//       };
//     });

//     const response = {
//       pagination: {
//         currentPage: page,
//         pageSize,
//         totalRecords: totalUsers,
//         totalPages: Math.ceil(totalUsers / pageSize),
//       },
//       users: usersWithBalance,
//     };

//     return res.status(200).json({
//       message: "User list fetched successfully",
//       data: response,
//     });
//   } catch (error) {
//     console.error("Error fetching user list:", error);
//     return res.status(500).json({
//       message: "Internal server error",
//       error: error.message,
//     });
//   }
// };
const listenerApplications = async (req, res) => {
  try {
    const page = parseInt(req.query.page) || 1;
    const pageSize = parseInt(req.query.pageSize) || 10;
    const offset = (page - 1) * pageSize;
    const searchParams = req.query.searchParams?.trim() || null; // Trim search string if exists
    const selectedDate = req.query.date || null;

    // Define base where clause for filtering by role and status
    const whereClause = {
      role: "user",
      listener_request_status: {
        [Op.or]: ["confirmation request", "profile in process"],
      },
    };

    // Add search filtering by fullName if searchParams is provided
    if (searchParams) {
      whereClause[Op.and] = [
        Sequelize.where(
          Sequelize.fn("LOWER", Sequelize.col("fullName")),
          "LIKE",
          `%${searchParams.toLowerCase()}%`
        ),
      ];
    }

    // Add date filtering if selectedDate is provided
    if (selectedDate) {
      const dateStart = new Date(selectedDate);
      dateStart.setHours(0, 0, 0, 0);
      const dateEnd = new Date(selectedDate);
      dateEnd.setHours(23, 59, 59, 999);

      whereClause.createdAt = {
        [Op.between]: [dateStart, dateEnd],
      };
    }

    // Query the database for users and count for pagination
    const { count: totalUsers, rows: users } = await Auth.findAndCountAll({
      where: whereClause,
      limit: pageSize,
      offset,
      order: [["updatedAt", "DESC"]], // Add sorting by creation date
    });

    // Fetch all listener wallets
    const wallets = await ListenerWallet.findAll();

    // Map users and include their wallet balance if available
    const usersWithBalance = users.map((user) => {
      const wallet = wallets.find((w) => w.listener_id === user.id);
      return {
        ...user.toJSON(),
        balance: wallet ? wallet.balance : "0.00",
      };
    });

    // Prepare pagination and response data
    const response = {
      pagination: {
        currentPage: page,
        pageSize,
        totalRecords: totalUsers,
        totalPages: Math.ceil(totalUsers / pageSize),
      },
      users: usersWithBalance,
    };

    // Send the response
    return res.status(200).json({
      message: "User list fetched successfully",
      data: response,
    });
  } catch (error) {
    console.error("Error fetching user list:", error);
    return res.status(500).json({
      message: "Internal server error",
      error: error.message,
    });
  }
};

const listenerProfileApproval = async (req, res) => {
  try {
    const page = parseInt(req.query.page) || 1;
    const pageSize = parseInt(req.query.pageSize) || 10;
    const offset = (page - 1) * pageSize;
    const searchParams = req.query.searchParams || null;
    const selectedDate = req.query.date || null;

    // Initialize whereClause with both role and listener_request_status
    const whereClause = {
      role: "user",
      listener_request_status: "documents in review", // This condition is ensured
    };

    // Add search filter if searchParams is provided
    if (searchParams) {
      whereClause[Op.and] = [
        { role: "user" }, // Ensure role is listener
        { listener_request_status: "documents in review" }, // Ensure status is documents in review
        Sequelize.where(
          Sequelize.fn("LOWER", Sequelize.col("fullName")),
          "LIKE",
          `%${searchParams.toLowerCase()}%`
        ),
      ];
    }

    // Add date filter if selectedDate is provided
    if (selectedDate) {
      const dateStart = new Date(selectedDate);
      dateStart.setHours(0, 0, 0, 0);
      const dateEnd = new Date(selectedDate);
      dateEnd.setHours(23, 59, 59, 999);

      // Ensure the date filter is applied in addition to role and status
      whereClause[Op.and] = [
        ...(whereClause[Op.and] || [
          { role: "user" },
          { listener_request_status: "documents in review" },
        ]),
        { createdAt: { [Op.between]: [dateStart, dateEnd] } },
      ];
    }

    // Fetch users based on the whereClause and pagination, and order by createdAt DESC
    const { count: totalUsers, rows: users } = await Auth.findAndCountAll({
      where: whereClause,
      limit: pageSize,
      offset,
      order: [["createdAt", "DESC"]], // Order by createdAt in descending order
    });

    // Fetch all listener wallets
    const wallets = await ListenerWallet.findAll();

    // Map users and add their wallet balance (defaulting to "0.00" if not found)
    const usersWithBalance = users.map((user) => {
      const wallet = wallets.find((w) => w.listener_id === user.id);
      return {
        ...user.toJSON(),
        balance: wallet ? wallet.balance : "0.00",
      };
    });

    // Build the response with pagination info and users data
    const response = {
      pagination: {
        currentPage: page,
        pageSize,
        totalRecords: totalUsers,
        totalPages: Math.ceil(totalUsers / pageSize),
      },
      users: usersWithBalance,
    };

    // Return the response with success message
    return res.status(200).json({
      message: "User list fetched successfully",
      data: response,
    });
  } catch (error) {
    // Handle errors
    console.error("Error fetching user list:", error);
    return res.status(500).json({
      message: "Internal server error",
      error: error.message,
    });
  }
};

const rejectRequest = async (req, res) => {
  const { userId, reason, text } = req.body;
  console.log("req.body", userId, reason, text);

  try {
    // Find the user by ID
    const user = await Auth.findOne({ where: { id: userId } });

    if (!user) {
      return res.status(404).json({
        message: "User not found",
      });
    }

    // Send rejection email
    await sendEmail(
      user.email,
      "Request Rejected",
      `Dear ${user.name},\n\nYour request has been rejected for the following reason: ${reason}.\n\nAdditional Information: ${text}.\n\nThank you for your understanding.`
    );
    await Form.destroy({ where: { email: user.email } });
    // Update the user's listener request status to 'processing'
    await Auth.update(
      { listener_request_status: "application rejected" },
      { where: { id: userId } }
    );

    return res.status(200).json({
      message:
        "User listener request status updated to 'processing' and rejection email sent.",
    });
  } catch (error) {
    console.error("Error updating listener request status:", error);

    return res.status(500).json({
      message: "Error updating listener request status",
      error: error.message,
    });
  }
};
const allSessionsData = async (req, res) => {
  const transaction = await Database.sequelize.transaction();
  try {
    const {
      page = 1,
      limit = 10,
      searchUser = "",
      searchListener = "",
      fromDate,
      toDate
    } = req.query;

    const pageNumber = parseInt(page, 10);
    const pageSize = limit === "all" ? null : parseInt(limit, 10);
    const offset = (pageNumber - 1) * (pageSize || 0);

    // ---------------- DATE RANGE ----------------
    let startDate, endDate;
    const today = moment();

    if (fromDate || toDate) {
      startDate = fromDate
        ? moment(fromDate).startOf("day")
        : moment("1970-01-01");
      endDate = toDate
        ? moment(toDate).endOf("day")
        : moment();
    } else {
      if (today.date() >= 29) {
        startDate = moment().date(26).startOf("day").add(1, "second");
        endDate = moment().add(1, "month").date(28).endOf("day");
      } else {
        startDate = moment().subtract(1, "month").date(26).startOf("day").add(1, "second");
        endDate = moment().date(28).endOf("day");
      }
    }

    const replacements = {
      startDate: startDate.format("YYYY-MM-DD HH:mm:ss"),
      endDate: endDate.format("YYYY-MM-DD HH:mm:ss"),
      userSearch: `%${searchUser}%`,
      listenerSearch: `%${searchListener}%`,
      limit: pageSize || 100000,
      offset
    };

    let whereClause = "WHERE s.createdAt BETWEEN :startDate AND :endDate";
    if(searchUser){
      whereClause += " AND s.user_id IN (SELECT id FROM tmp_users)";
    }
    if(searchListener){
      whereClause += " AND s.listener_id IN (SELECT listenerId FROM tmp_listeners)";
    }
    
    // ---------------- TEMP TABLES ----------------
    await Database.sequelize.query(
      `DROP TEMPORARY TABLE IF EXISTS tmp_users`,
      { transaction }
    );

    await Database.sequelize.query(
      `
      CREATE TEMPORARY TABLE tmp_users (
        id CHAR(36) PRIMARY KEY
      ) ENGINE=MEMORY
      AS
      SELECT id
      FROM users
      WHERE fullName LIKE :userSearch
      `,
      { replacements, transaction }
    );

    await Database.sequelize.query(
      `DROP TEMPORARY TABLE IF EXISTS tmp_listeners`,
      { transaction }
    );

    await Database.sequelize.query(
      `
      CREATE TEMPORARY TABLE tmp_listeners (
        listenerId CHAR(36) PRIMARY KEY
      ) ENGINE=MEMORY
      AS
      SELECT listenerId
      FROM listenerProfiles
      WHERE display_name LIKE :listenerSearch
      `,
      { replacements, transaction }
    );

    // ---------------- COUNT QUERY ----------------
    const [[countResult]] = await Database.sequelize.query(
      `
      SELECT COUNT(s.id) as total
      FROM Sessions s
      ${whereClause}
      `,
      { replacements, transaction }
    );

    // ---------------- DATA QUERY ----------------
    const data = await Database.sequelize.query(
      `
      SELECT
        s.id,
        s.user_id AS userId,
        s.listener_id AS listenerId,
        s.total_duration AS totalDuration,
        s.createdAt,
        s.amount_deducted AS total_amount,
        s.status AS transaction_status,
        s.listener_credit,
        s.admin_credit,
        s.type AS service_type,
        u.fullName AS username,
        lp.display_name AS listenerName
      FROM (
        SELECT s.*
        FROM Sessions s
        ${whereClause}
        ORDER BY s.createdAt DESC
        LIMIT :limit OFFSET :offset
      ) s
      LEFT JOIN users u ON s.user_id = u.id
      LEFT JOIN listenerProfiles lp ON s.listener_id = lp.listenerId
      `,
      {
        replacements,
        transaction,
        type: Database.sequelize.QueryTypes.SELECT
      }
    );

    await transaction.commit();

    return res.status(200).json({
      data,
      total: countResult.total,
      page: pageNumber,
      totalPages: pageSize ? Math.ceil(countResult.total / pageSize) : 1,
      range: {
        start: startDate.format("YYYY-MM-DD HH:mm:ss"),
        end: endDate.format("YYYY-MM-DD HH:mm:ss")
      },
      message: "Session data fetched successfully."
    });

  } catch (error) {
    await transaction.rollback();
    console.error("Error fetching session data:", error);
    return res.status(500).json({
      message: "Failed to fetch session data.",
      error: error.message
    });
  }
};




const allGiftList = async (req, res) => {
  try {
    const { page = 1, limit = 10, search = "" } = req.query;
    console.log("limit", limit);

    const pageNumber = parseInt(page, 10);
    const limitNumber = parseInt(limit, 10);
    const offset = (pageNumber - 1) * limitNumber;

    const whereClause = search
      ? {
        [Op.or]: [
          Sequelize.where(
            Sequelize.fn("LOWER", Sequelize.col("razorpay_order_id")),
            {
              [Op.like]: `%${search.toLowerCase()}%`,
            }
          ),
          Sequelize.where(
            Sequelize.fn("LOWER", Sequelize.col("razorpay_payment_id")),
            {
              [Op.like]: `%${search.toLowerCase()}%`,
            }
          ),
        ],
      }
      : {};

    const totalGifts = await Gifts.count({ where: whereClause });

    const gifts = await Gifts.findAll({
      where: whereClause,
      limit: limitNumber,
      offset,
      order: [["createdAt", "DESC"]],
    });

    const userIds = [...new Set(gifts.map((gift) => gift.user_id))];
    const listenerIds = [...new Set(gifts.map((gift) => gift.listener_id))];

    const users = await Auth.findAll({
      where: { id: userIds },
      attributes: ["id", "fullName"],
    });

    const listeners = await ListenerProfile.findAll({
      where: { listenerId: listenerIds },
      attributes: ["listenerId", "display_name"],
    });

    const userMap = {};
    users.forEach((user) => {
      userMap[user.id] = user.fullName;
    });

    const listenerMap = {};
    listeners.forEach((listener) => {
      listenerMap[listener.listenerId] = listener.display_name;
    });

    const giftsWithDetails = gifts.map((gift) => ({
      ...gift.toJSON(),
      userName: userMap[gift.user_id] || null,
      listenerName: listenerMap[gift.listener_id] || null,
    }));

    return res.status(200).json({
      message: "Gifts fetched successfully",
      data: {
        total: totalGifts,
        page: pageNumber,
        totalPages: Math.ceil(totalGifts / limitNumber),
        gifts: giftsWithDetails,
      },
    });
  } catch (error) {
    console.error("Error fetching gift data:", error);
    return res.status(500).json({
      message: "Failed to fetch gift data",
      error: error.message,
    });
  }
};

const allRechargeList = async (req, res) => {
  try {
    const { page = 1, limit = 10, search = "", fromDate, toDate } = req.query;

    const pageNumber = parseInt(page, 10);
    const isAll = limit === "all";
    const limitNumber = isAll ? null : parseInt(limit, 10);
    const offset = (pageNumber - 1) * (limitNumber || 0);

    const whereClause = {};

    if (search) {
      whereClause[Op.or] = [
        { razorpay_order_id: { [Op.like]: `%${search}%` } },
        { razorpay_payment_id: { [Op.like]: `%${search}%` } },
        { name: { [Op.like]: `%${search}%` } },
      ];
    }

    // DATE-only comparison
    if (fromDate && toDate) {
      const from = moment(fromDate).format("YYYY-MM-DD");
      const to = moment(toDate).format("YYYY-MM-DD");

      whereClause[Op.and] = [
        where(fn("DATE", col("transaction_date")), ">=", from),
        where(fn("DATE", col("transaction_date")), "<=", to),
      ];
    }

    const totalRecharges = await userRecharge.count({ where: whereClause });

    const recharges = await userRecharge.findAll({
      where: whereClause,
      ...(isAll ? {} : { limit: limitNumber, offset }),
      order: [["transaction_date", "DESC"]],
    });

    const rechargeDetails = recharges.map((recharge) => recharge.toJSON());

    return res.status(200).json({
      message: "Recharges fetched successfully",
      data: {
        total: totalRecharges,
        page: pageNumber,
        totalPages: isAll ? 1 : Math.ceil(totalRecharges / limitNumber),
        recharges: rechargeDetails,
      },
    });
  } catch (error) {
    console.error("Error fetching recharge data:", error);
    return res.status(500).json({
      message: "Failed to fetch recharge data",
      error: error.message,
    });
  }
};

const revenue = async (req, res) => {
  try {
    const recharges = await userRecharge.findAll({});
    const gifts = await Gifts.findAll({});

    // Helper to safely parse float values
    const parseSafeFloat = (value) => parseFloat(value) || 0;

    // Recharge GST and Revenue
    const rechargeGst = recharges.reduce(
      (sum, item) => sum + parseSafeFloat(item.gst_amount),
      0
    );
    const rechargeRevenue = recharges.reduce(
      (sum, item) => sum + parseSafeFloat(item.amount),
      0
    );

    // Gift GST and Revenue
    const giftGst = gifts.reduce(
      (sum, item) => sum + parseSafeFloat(item.gst_amount),
      0
    );
    const giftRevenue = gifts.reduce(
      (sum, item) => sum + parseSafeFloat(item.amount),
      0
    );

    // Total
    const totalGst = rechargeGst + giftGst;
    const totalRevenue = rechargeRevenue + giftRevenue;

    return res.status(200).json({
      recharge_gst: rechargeGst.toFixed(2),
      gift_gst: giftGst.toFixed(2),
      total_gst: totalGst.toFixed(2),
      recharge_revenue: rechargeRevenue.toFixed(2),
      gift_revenue: giftRevenue.toFixed(2),
      total_revenue: totalRevenue.toFixed(2),
    });
  } catch (error) {
    console.error("Error fetching revenue data:", error);
    return res.status(500).json({
      message: "Failed to fetch revenue data",
      error: error.message,
    });
  }
};

const payoutList = async (req, res) => {
  try {
    const { page = 1, limit = 10, search = "", fromDate, toDate } = req.query;

    const isAll = limit === "all";
    const pageNumber = parseInt(page, 10);
    const limitNumber = isAll ? null : parseInt(limit, 10);
    const offset = (pageNumber - 1) * limitNumber;

    // Base where clause for Salary table
    const whereClause = {};

    // Date range filter
    if (fromDate && toDate) {
      whereClause.createdAt = {
        [Op.between]: [new Date(fromDate), new Date(toDate)],
      };
    }

    // Build include clause with filtering on ListenerProfile.display_name
    const includeClause = [
      {
        model: ListenerProfile,
        as: "listener",
        required: true, // set to true to apply the filter
        attributes: [
          "display_name",
          "account_number",
          "upi_id",
          "ifsc_code",
          "bank_name",
        ],
        where: search
          ? {
            display_name: {
              [Op.like]: `%${search}%`,
            },
          }
          : undefined,
        include: [
          {
            model: User,
            as: "userData",
            attributes: ["email", "mobile_number", "country_code"],
            required: false,
          },
        ],
      },
    ];

    const totalPayouts = await Salary.count({
      where: whereClause,
      include: includeClause,
    });

    const payouts = await Salary.findAll({
      where: whereClause,
      include: includeClause,
      order: [["transaction_id", "DESC"]],
      ...(isAll ? {} : { limit: limitNumber, offset }),
    });

    const payoutDetails = payouts.map((payout) => {
      const payoutJSON = payout.toJSON();
      const listener = payoutJSON.listener || {};
      const userData = listener.userData || {};

      return {
        ...payoutJSON,
        display_name: listener.display_name || null,
        account_number: listener.account_number || null,
        upi_id: listener.upi_id || null,
        email: userData.email || null,
        bank_name: userData.bank_name || null,
        mobile: `${userData?.country_code || ""}${userData?.mobile_number || ""
          }`,
      };
    });

    return res.status(200).json({
      message: "Payouts fetched successfully",
      data: {
        total: totalPayouts,
        page: pageNumber,
        totalPages: isAll ? 1 : Math.ceil(totalPayouts / limitNumber),
        payouts: payoutDetails,
      },
    });
  } catch (error) {
    console.error("Error fetching salary data:", error);
    return res.status(500).json({
      message: "Failed to fetch salary data",
      error: error.message,
    });
  }
};
const singlePayout = async (req, res) => {
  try {
    const { id } = req.query;
    console.log("req", req.query);

    if (!id) {
      return res.status(400).json({ message: "ID is required" });
    }

    const salary = await Salary.findOne({ where: { id: id } });
    const listener = await ListenerProfile.findOne({
      where: { listenerId: salary?.listener_id },
    });
    const listenerEmail = await Auth.findOne({
      where: { id: salary?.listener_id },
    });
    if (!salary) {
      return res.status(404).json({ message: "Payout not found" });
    }
    const wallet = await ListenerWallet.findOne({
      where: { listener_id: salary?.listener_id },
    });
    return res.status(200).json({
      message: "Payout fetched successfully",
      data: salary,
      listener: {
        ...listener.toJSON(),
        email: listenerEmail?.email,
        mobile: `${listenerEmail?.country_code} ${listenerEmail?.mobile_number}`,
      },
      wallet: wallet,
    });
  } catch (error) {
    console.error("Error fetching salary data:", error);
    return res.status(500).json({
      message: "Failed to fetch salary data",
      error: error.message,
    });
  }
};
const payout = async (req, res) => {
  try {
    const {
      account_number,
      ifsc,
      name,
      email,
      mobile,
      amount,
      id,
      listener_id,
    } = req.body;

    if (!account_number || !ifsc || !name || !amount || !email || !mobile) {
      return res.status(400).json({ message: "Missing required fields" });
    }

    const salary = await Salary.findOne({ where: { id } });
    const wallet = await listenerWallet.findOne({ where: { listener_id } });

    if (!salary) {
      return res.status(404).json({ message: "Salary record not found" });
    }

    if (!wallet) {
      return res.status(404).json({ message: "Listener wallet not found" });
    }

    // Ensure wallet has enough balance
    if (wallet.balance < amount) {
      return res.status(400).json({ message: "Insufficient wallet balance" });
    }

    // Make Razorpay payout request
    const response = await axios.post(
      "https://api.razorpay.com/v1/payouts",
      {
        account_number: "YOUR_RAZORPAY_ACCOUNT_NUMBER", // static
        fund_account: {
          account_type: "bank_account",
          bank_account: {
            name,
            ifsc,
            account_number,
          },
          contact: {
            name,
            type: "employee",
            reference_id: `user_${Date.now()}`,
            email: email,
            contact: mobile,
          },
        },
        amount: amount * 100, // in paise
        currency: "INR",
        mode: "IMPS",
        purpose: "payout",
        queue_if_low_balance: true,
      },
      {
        auth: {
          username: isLive
            ? process.env.RAZORPAY_LIVE_KEY_ID
            : process.env.RAZORPAY_TEST_KEY_ID,
          password: isLive
            ? process.env.RAZORPAY_LIVE_KEY_SECRET
            : process.env.RAZORPAY_TEST_KEY_SECRET,
        },
      }
    );

    // ✅ Update salary status and deduct wallet balance
    await salary.update({ status: "success" }); // or use any status string like "paid"
    await wallet.update({ balance: wallet.balance - amount });

    return res.json({
      success: true,
      message: "Payout successful and status updated",
      data: response.data,
    });
  } catch (error) {
    console.error(
      "Razorpay payout error:",
      error.response?.data || error.message
    );
    return res.status(500).json({
      success: false,
      message: error.response?.data || error.message,
    });
  }
};

const updatePayout = async (req, res) => {
  try {
    const { id, updates } = req.body;

    if (!id) {
      return res.status(400).json({ message: "ID is required" });
    }

    const salary = await Salary.findOne({ where: { id } });

    if (!salary) {
      return res.status(404).json({ message: "Payout not found" });
    }

    await salary.update(updates);

    return res.status(200).json({
      message: "Payout updated successfully",
      data: salary,
    });
  } catch (error) {
    console.error("Error updating salary data:", error);
    return res.status(500).json({
      message: "Failed to update salary data",
      error: error.message,
    });
  }
};

const salaryPayment = async (req, res) => {
  try {
    const { id, transaction_id, amount } = req.body;

    const [salary, wallet, user] = await Promise.all([
      Salary.findOne({ where: { listener_id: id, transaction_id } }),
      listenerWallet.findOne({ where: { listener_id: id } }),
      Auth.findOne({ where: { id } }),
    ]);

    if (!salary)
      return res.status(404).json({ message: "Salary record not found" });
    if (!wallet) return res.status(404).json({ message: "Wallet not found" });

    // Only process if salary status is "pending"
    if (salary.status !== "pending") {
      return res.status(400).json({
        message: `Salary already processed with status: ${salary.status}`,
      });
    }

    let deductedAmount = 0;
    if (wallet.balance >= amount) {
      deductedAmount = amount;
      wallet.balance -= amount;
    } else {
      deductedAmount = wallet.balance;
      wallet.balance = 0;
    }

    salary.status = "success";

    await Promise.all([wallet.save(), salary.save()]);

    const currentMonth = new Date().toLocaleString("default", {
      month: "long",
      year: "numeric",
    });

    const emailSent = await sendEmail({
      to: user.email,
      subject: `Salary Processed - ${currentMonth}`,
      text: `Dear Listener,

We’re pleased to inform you that your salary for the month of ${currentMonth} has been successfully processed.

💼 Salary Amount: ₹${salary?.payout_amount}
📅 Date: ${moment().format("DD/MM/YYYY")}

Thank you for your continued dedication and service.

Best regards,
Talk and Relax Team
      `,
    });

    if (!emailSent) {
      return res.status(500).json({
        message: "Salary processed but failed to send email",
        salary,
        deductedAmount,
        walletBalance: wallet.balance,
      });
    }

    return res.status(200).json({
      message: "Salary processed and email sent",
      salary,
      deductedAmount,
      walletBalance: wallet.balance,
    });
  } catch (error) {
    console.error("Error in salaryPayment:", error);
    return res.status(500).json({
      message: "Unexpected error processing salary",
      error: error.message,
    });
  }
};

const searchListeners = async (req, res) => {
  try {
    const { fullName } = req.query;

    if (!fullName) {
      return res.status(400).json({
        message: "Please provide a fullName query parameter",
      });
    }

    // console.log(`Searching listeners by profile displayName: ${fullName}`);

    const { count: totalRecords, rows: users } =
      await Database.user.findAndCountAll({
        where: {
          role: "listener",
          is_soft_delete: false,
        },
        attributes: {
          exclude: [
            "referal_code",
            "role",
            "otp",
            "country_code",
            "isVerified",
            "mobile_number",
            "email",
            "fcm_token",
            "token",
            "listener_request_status",
            "deactivateDate",
          ],
        },
        include: [
          {
            model: Database.listenerProfile,
            as: "listenerProfileData",
            required: true,
            where: {
              display_name: {
                [Op.like]: `%${fullName}%`, // ✅ search only by display_name
              },
            },
          },
          {
            model: Database.feedback,
            as: "ratingData",
            required: false,
          },
          {
            model: Database.session,
            as: "listenerSessionData",
            required: false,
          },
        ],
      });

    // 🟢 Processing users (same as before)
    const processedUsers = users.map((user) => {
      const listenerProfile = user.listenerProfileData?.[0] || null;

      const parsedTopic = listenerProfile?.topic
        ? safeParseJSON(listenerProfile.topic)
        : [];
      const parsedService = listenerProfile?.service
        ? safeParseJSON(listenerProfile.service)
        : [];
      const parsedLanguages = listenerProfile?.languages
        ? safeParseJSON(listenerProfile.languages)
        : [];

      const listenerProfileUpdate = {
        id: listenerProfile?.id || null,
        listenerId: listenerProfile?.listenerId || null,
        displayName: listenerProfile?.display_name || null,
        nickName: listenerProfile?.nick_name || null,
        gender: listenerProfile?.gender || null,
        age: listenerProfile?.age || null,
        topic: Array.isArray(parsedTopic) ? parsedTopic : [],
        service: Array.isArray(parsedService) ? parsedService : [],
        languages: Array.isArray(parsedLanguages) ? parsedLanguages : [],
        about: listenerProfile?.about || null,
        image: listenerProfile?.image || null,
      };

      const feedbacks = user.ratingData || [];
      const totalFeedbacks = feedbacks.length;
      let totalStars = 0;

      feedbacks.forEach((feedback) => {
        const rating = feedback.rating;
        if (rating >= 1 && rating <= 5) {
          totalStars += rating;
        }
      });

      const averageRating = totalFeedbacks
        ? (totalStars / totalFeedbacks).toFixed(2)
        : 0;

      let totalDurationMinutes = 0;
      const sessions = user.listenerSessionData || [];
      sessions.forEach((session) => {
        totalDurationMinutes += session.total_duration;
      });

      let formattedDuration;
      if (totalDurationMinutes < 1) {
        formattedDuration = `${(totalDurationMinutes * 60).toFixed(0)} seconds`;
      } else if (totalDurationMinutes < 60) {
        formattedDuration = `${totalDurationMinutes.toFixed(2)} minutes`;
      } else {
        formattedDuration = `${(totalDurationMinutes / 60).toFixed(2)} hours`;
      }

      const { listenerSessionData, ratingData, ...userWithoutSessions } =
        user.toJSON();

      return {
        ...userWithoutSessions,
        listenerProfileData: listenerProfile ? listenerProfileUpdate : null,
        feedbackStats: {
          totalCount: totalFeedbacks,
          averageRating: parseFloat(averageRating),
        },
        sessionStats: {
          totalDurationMinutes,
          formattedDuration,
        },
      };
    });

    res.status(200).json({
      message: "Search results",
      totalRecords,
      listeners: processedUsers,
    });
  } catch (error) {
    console.error("Error searching listeners:", error);
    res.status(500).json({
      message: "Internal server error",
    });
  }
};

module.exports = {
  listenerRequestList,
  listenerFormLink,
  storeQuestions,
  updateQuestions,
  listenerRequestApproval,
  listenersList,
  listenerProfile,
  listenerProfileRecent,
  ratingList,
  updateNickName,
  story,
  approvedStory,
  listenerActivity,

  sessionRecords,
  leaveRecords,
  views,
  viewData,
  addUserName,
  userNames,
  listenerApplications,
  listenerProfileFormLink,
  sendOfflineNotification,
  listenerList,
  listenerProfileApproval,
  rejectRequest,
  allSessionsData,
  allGiftList,
  allRechargeList,
  revenue,
  listenerChargeList,
  payoutList,
  singlePayout,
  updatePayout,
  payout,
  salaryPayment,
  deleteStory,
  getAllStories,
  getListenerStories,
  getStoryViewers,
  searchListeners,
};
