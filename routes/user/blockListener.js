const express = require("express");
const blockListener = require("../../controllers/user/block_listener/blockListener");
const secure = require("../../middlewares/auth/secure");
const blockListenerControllerRouter = express.Router();

blockListenerControllerRouter.post(
  "/block/listener",
  secure(["user", "listener", "admin"]),
  blockListener.blockListener
);

blockListenerControllerRouter.get(
  "/block/listener-list",
  secure(["user", "listener", "admin"]),
  blockListener.getBlockListenerData
);

blockListenerControllerRouter.delete(
  "/unblock/listener",
  secure(["user", "listener", "admin"]),
  blockListener.unblockListener
);
module.exports = blockListenerControllerRouter;
