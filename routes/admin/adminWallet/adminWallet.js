const express = require("express");
const walletController = require("../../../controllers/admin/adminWallet/adminWallet");
const secure = require("../../../middlewares/auth/secure");
const walletControllerRouter = express.Router();

walletControllerRouter.get(
  "/:admin_id/balance",secure(["admin"]),
  walletController.getWalletBalance
);
walletControllerRouter.post("/create",secure(["admin"]), walletController.createWallet);

module.exports = walletControllerRouter;
