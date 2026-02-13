const express = require("express");
const topicController = require("../../../controllers/admin/topics/topics");
const secure = require("../../../middlewares/auth/secure");
const topicControllerRouter = express.Router();

topicControllerRouter.post("/topics",secure(["admin"]), topicController.topic);
topicControllerRouter.get("/topics",secure(["user","listener","admin"]), topicController.topicsData);
topicControllerRouter.put("/topics/:id",secure(["admin"]), topicController.editTopic);
topicControllerRouter.patch("/topics/:id",secure(["user","listener","admin"]), topicController.toggleTopicStatus);
topicControllerRouter.delete(
  "/topics/:id",
  topicController.deleteTopic
);

module.exports = topicControllerRouter;
