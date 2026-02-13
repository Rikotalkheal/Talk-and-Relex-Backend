const express = require("express");
const walletController = require("../../controllers/auth/listener_wallet/listenerWallet");
const secure = require("../../middlewares/auth/secure");
const walletControllerRouter = express.Router();

walletControllerRouter.get(
  "/:listener_id/balance",secure(["listener","admin"]),
  walletController.getWalletBalance
);
walletControllerRouter.post("/create",secure(["user","listener","admin"]), walletController.createWallet);

module.exports = walletControllerRouter;
