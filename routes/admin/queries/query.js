const express = require("express");
const queryController = require("../../../controllers/admin/queries/query");
const secure = require("../../../middlewares/auth/secure");
const queryControllerRouter = express.Router();

queryControllerRouter.post("/query",secure(["user","listener","admin"]), queryController.query);
queryControllerRouter.get("/queries",secure(["user","listener","admin"]), queryController.queryData);
queryControllerRouter.post("/reply",secure(["user","listener","admin"]), queryController.reply);
queryControllerRouter.get("/replies",secure(["user","listener","admin"]), queryController.replyByQueries);

module.exports = queryControllerRouter;
