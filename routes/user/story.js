const express = require("express");
const secure = require("../../middlewares/auth/secure");
const storyController = require("../../controllers/user/story/story");

const userStoryRouter = express.Router();

userStoryRouter.get(
  "/list",
  secure(["user", "listener", "admin"]),
  storyController.getStoriesList
);

userStoryRouter.post(
  "/view",
  secure(["user", "listener", "admin"]),
  storyController.addStoryView
);

userStoryRouter.post(
  "/like",
  secure(["user", "listener", "admin"]),
  storyController.toggleStoryLike
);

module.exports = userStoryRouter;
