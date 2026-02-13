const express = require("express");
const listenerController = require("../../../controllers/admin/listener/listener");
const blockUser = require("../../../controllers/auth/block_user/blockUser");
const muteUser = require("../../../controllers/auth/mute_user/muteUser");
const listenerControllerRouter = express.Router();
const multer = require("multer");
const secure = require("../../../middlewares/auth/secure");

const storage = multer.memoryStorage();

const upload = multer({
  storage,
  limits: { fileSize: 100 * 1024 * 1024 },
});
listenerControllerRouter.get(
  "/listener-request-list",
  secure(["user"]),
  listenerController.listenerRequestList
);
listenerControllerRouter.post(
  "/listener-form-link",
  listenerController.listenerFormLink
);
listenerControllerRouter.post(
  "/listener-profile-form-link",
  listenerController.listenerProfileFormLink
);
listenerControllerRouter.post(
  "/questions",
  secure(["user", "listener", "admin"]),
  listenerController.storeQuestions
);
listenerControllerRouter.put(
  "/questions/:id",
  secure(["user", "listener", "admin"]),
  listenerController.updateQuestions
);
listenerControllerRouter.post(
  "/listener-request-approval",
  listenerController.listenerRequestApproval
);
listenerControllerRouter.get(
  "/listeners-list",
  secure(["user", "listener", "admin"]),
  listenerController.listenersList
);
listenerControllerRouter.get(
  "/listener-profile/:id",
  secure(["user", "listener", "admin"]),
  listenerController.listenerProfile
);
listenerControllerRouter.get(
  "/listener-profile-recent/:userId",
  secure(["user", "listener", "admin"]),
  listenerController.listenerProfileRecent
);
listenerControllerRouter.get(
  "/listener-rating-list/:userId",
  secure(["user", "listener", "admin"]),
  listenerController.ratingList
);
listenerControllerRouter.put(
  "/listener-nickname",
  secure(["listener", "user", "admin"]),
  listenerController.updateNickName
);
listenerControllerRouter.get("/stories", listenerController.getAllStories);
listenerControllerRouter.get(
  "/my-stories",
  secure(["listener", "admin"]),
  listenerController.getListenerStories
);
listenerControllerRouter.get(
  "/story/viewers",
  secure(["listener", "admin"]),
  listenerController.getStoryViewers
);
listenerControllerRouter.delete(
  "/story/:storyId",
  listenerController.deleteStory
);
listenerControllerRouter.post(
  "/story",
  upload.fields([{ name: "story", maxCount: 1 }]),
  listenerController.story
);
listenerControllerRouter.post(
  "/approve-story",
  secure(["admin"]),
  listenerController.approvedStory
);
listenerControllerRouter.get(
  "/listener-activity/:listenerId",
  secure(["listener"]),
  listenerController.listenerActivity
);
listenerControllerRouter.post(
  "/story/add-views",
  secure(["user", "listener", "admin"]),
  listenerController.views
);
listenerControllerRouter.get(
  "/story/views-list/:id",
  secure(["user", "listener", "admin"]),
  listenerController.viewData
);
listenerControllerRouter.get(
  "/daily-session-records/:listenerId",
  secure(["user", "listener", "admin"]),
  listenerController.sessionRecords
);
listenerControllerRouter.get(
  "/leaves-record/:listenerId",
  secure(["user", "listener", "admin"]),
  listenerController.leaveRecords
);
listenerControllerRouter.post(
  "/add/user-name",
  secure(["user", "listener", "admin"]),
  listenerController.addUserName
);
listenerControllerRouter.get(
  "/user-names/list/:listenerId",
  secure(["user", "listener", "admin"]),
  listenerController.userNames
);
listenerControllerRouter.post(
  "/block-user",
  secure(["user", "listener", "admin"]),
  blockUser.blockUser
);
listenerControllerRouter.delete(
  "/unblock-user",
  secure(["user", "listener", "admin"]),
  blockUser.unblockUser
);
listenerControllerRouter.get(
  "/block/user-list",
  secure(["user", "listener", "admin"]),
  blockUser.getBlockUserData
);
// Mute endpoints for listeners to mute users
listenerControllerRouter.post(
  "/mute-user",
  secure(["user", "listener", "admin"]),
  muteUser.muteUser
);
listenerControllerRouter.delete(
  "/unmute-user",
  secure(["user", "listener", "admin"]),
  muteUser.unmuteUser
);
listenerControllerRouter.get(
  "/mute/user-list",
  secure(["user", "listener", "admin"]),
  muteUser.getMuteUserData
);
// Admin // -----------------------------------------------------------------

listenerControllerRouter.get("/listener-list", listenerController.listenerList);
listenerControllerRouter.get(
  "/sessions-list",
  listenerController.allSessionsData
);
listenerControllerRouter.get("/gifts-list", listenerController.allGiftList);
listenerControllerRouter.get("/revenue", listenerController.revenue);
listenerControllerRouter.get(
  "/recharges-list",
  listenerController.allRechargeList
);
listenerControllerRouter.get(
  "/listener-applications",

  listenerController.listenerApplications
);
listenerControllerRouter.get(
  "/listener-profiles",
  listenerController.listenerProfileApproval
);
listenerControllerRouter.post(
  "/listener-profile-form-link",
  listenerController.listenerProfileFormLink
);
listenerControllerRouter.post(
  "/reject-request",
  listenerController.rejectRequest
);
listenerControllerRouter.post(
  "/offline-notification",
  secure(["user", "listener"]),
  listenerController.sendOfflineNotification
);
listenerControllerRouter.get(
  "/charges-list",
  listenerController.listenerChargeList
);
listenerControllerRouter.get("/payouts-list", listenerController.payoutList);
listenerControllerRouter.get("/single-payout", listenerController.singlePayout);
listenerControllerRouter.put("/update-payout", listenerController.updatePayout);
listenerControllerRouter.post("/salary-payout", listenerController.payout);
listenerControllerRouter.post("/pay-salary", listenerController.salaryPayment);

listenerControllerRouter.get(
  "/listeners-search",
  secure(["user", "listener", "admin"]),
  listenerController.searchListeners
);
module.exports = listenerControllerRouter;
