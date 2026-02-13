const express = require("express");
const muteListener = require("../../controllers/user/mute_listener/muteListener");
const secure = require("../../middlewares/auth/secure");
const muteListenerControllerRouter = express.Router();

muteListenerControllerRouter.post(
  "/mute/listener",
  secure(["user", "listener", "admin"]),
  muteListener.muteListener
);

muteListenerControllerRouter.get(
  "/mute/listener-list",
  secure(["user", "listener", "admin"]),
  muteListener.getMuteListenerData
);

muteListenerControllerRouter.delete(
  "/unmute/listener",
  secure(["user", "listener", "admin"]),
  muteListener.unmuteListener
);

module.exports = muteListenerControllerRouter;
