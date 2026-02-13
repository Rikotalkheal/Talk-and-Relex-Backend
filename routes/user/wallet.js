const express = require("express");
const walletController = require("../../controllers/user/wallet/wallet");
const secure = require("../../middlewares/auth/secure");
const walletControllerRouter = express.Router();

walletControllerRouter.get(
  "/:user_id/balance",secure(["user","listener","admin"]),
  walletController.getWalletBalance
);
walletControllerRouter.post("/create",secure(["user","listener","admin"]), walletController.createWallet);

module.exports = walletControllerRouter;
