const express = require("express");
const favoriteUsersController = require("../../controllers/user/favorite_users/favoriteUsers");
const secure = require("../../middlewares/auth/secure");
const favoriteUsersRouter = express.Router();

// Add user to favorites (listener can add user to favorites)
favoriteUsersRouter.post(
  "/add-favorite",
  secure(["listener", "admin"]),
  favoriteUsersController.addToFavorites
);

// Remove user from favorites (listener can remove user from favorites)
favoriteUsersRouter.delete(
  "/remove-favorite",
  secure(["listener", "admin"]),
  favoriteUsersController.removeFromFavorites
);

// Get favorite users list for a listener
favoriteUsersRouter.get(
  "/favorite-users/:listenerId",
  secure(["listener", "admin"]),
  favoriteUsersController.getFavoriteUsers
);

// Check if user is in listener's favorites
favoriteUsersRouter.get(
  "/check-favorite-status",
  secure(["user", "listener", "admin"]),
  favoriteUsersController.checkFavoriteStatus
);

// Get listeners who have favorited a specific user
favoriteUsersRouter.get(
  "/favorited-by-listeners/:userId",
  secure(["user", "listener", "admin"]),
  favoriteUsersController.getFavoritedByListeners
);

module.exports = favoriteUsersRouter;
