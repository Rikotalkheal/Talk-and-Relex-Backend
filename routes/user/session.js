const express = require("express");
const sessionController = require("../../controllers/user/session/session");
const sessionControllerRouter = express.Router();

sessionControllerRouter.post("/start-session", sessionController.startSession);
// sessionControllerRouter.post(
//   "/start-session",
//   sessionController.startSessionSocket
// );
sessionControllerRouter.post(
  "/create-session",
  sessionController.createSession
);
sessionControllerRouter.post(
  "/end-session",
  sessionController.endSessionManually
);
sessionControllerRouter.post("/join-call", sessionController.joinCall);
sessionControllerRouter.post(
  "/update-call-status",
  sessionController.updateCallStatus
);
sessionControllerRouter.post("/end-call", sessionController.endCall);
sessionControllerRouter.get(
  "/history",
  sessionController.getSessionHistoryBetweenUsers
);
module.exports = sessionControllerRouter;
