const Database = require("../../../connections/connection");
const FavoriteUsers = Database.favoriteUsers;
const User = Database.user;
const UserName = Database.userName;
const ListenerProfile = Database.listenerProfile;
const BlockedUser = Database.blockUser;
const MutedUser = Database.muteUser;
const BlockedListener = Database.blockListener;
const MutedListener = Database.muteListener;
const { Op, fn, col, where, literal } = require("sequelize");

// Add user to favorite list
const addToFavorites = async (req, res) => {
  const { userId, listenerId } = req.body;

  try {
    const user = await User.findOne({
      where: { id: userId, role: "user" },
    });
    const listener = await User.findOne({
      where: { id: listenerId, role: "listener" },
    });

    if (!user) {
      return res.status(404).json({
        success: false,
        message: "User not found",
      });
    }

    if (!listener) {
      return res.status(404).json({
        success: false,
        message: "Listener not found",
      });
    }

    const existingFavorite = await FavoriteUsers.findOne({
      where: { userId, listenerId },
    });

    if (existingFavorite) {
      return res.status(400).json({
        success: false,
        message: "User is already in favorites",
      });
    }

    const favoriteEntry = await FavoriteUsers.create({
      userId,
      listenerId,
    });

    return res.status(200).json({
      success: true,
      message: "User added to favorites successfully",
      data: favoriteEntry,
    });
  } catch (error) {
    console.error("Error adding to favorites:", error);
    return res.status(500).json({
      success: false,
      message: "An error occurred while adding user to favorites",
    });
  }
};

// Remove user from favorite list
const removeFromFavorites = async (req, res) => {
  const { userId, listenerId } = req.body;

  try {
    const existingFavorite = await FavoriteUsers.findOne({
      where: { userId, listenerId },
    });

    if (!existingFavorite) {
      return res.status(404).json({
        success: false,
        message: "User is not in favorites",
      });
    }

    await existingFavorite.destroy();

    return res.status(200).json({
      success: true,
      message: "User removed from favorites successfully",
    });
  } catch (error) {
    console.error("Error removing from favorites:", error);
    return res.status(500).json({
      success: false,
      message: "An error occurred while removing user from favorites",
    });
  }
};

// Get favorite users list for a listener
const getFavoriteUsers = async (req, res) => {
  try {
    const listenerId = req.params.listenerId;
    const page = parseInt(req.query.page, 10) || 1;
    const pageSize = parseInt(req.query.pageSize, 10) || 10;

    if (!listenerId) {
      return res.status(400).json({
        success: false,
        message: "listenerId is required",
      });
    }

    const offset = (page - 1) * pageSize;

    const { rows: favoriteUsersRaw, count: totalCount } =
      await FavoriteUsers.findAndCountAll({
        where: { listenerId },
        include: [
          {
            model: User,
            as: "userInfo",
            attributes: [
              "id",
              "user_image",
              "is_online",
              "is_session_running",
              "last_seen",
              "is_video_call_option",
              "is_audio_call_option",
              "is_chat_option",
            ],
          },
        ],
        order: [["addedAt", "DESC"]],
        offset,
        limit: pageSize,
      });

    // Collect userIds from favorites
    const userIds = favoriteUsersRaw.map((f) => f.userId).filter(Boolean);

    // Fetch nicknames & custom images from `user_names` for this listener in batch
    let nameMap = {};
    let imageMap = {};
    if (userIds.length > 0) {
      const userNames = await UserName.findAll({
        where: { listenerId, userId: userIds },
        attributes: ["userId", "name", "image"],
      });
      userNames.forEach((u) => {
        nameMap[u.userId] = u.name;
        imageMap[u.userId] = u.image;
      });
    }

    // Fetch blocked users for this listener in batch (listener blocks user)
    let blockedMap = {};
    if (userIds.length > 0) {
      const blockedUsers = await BlockedUser.findAll({
        where: {
          listenerId,
          userId: { [Op.in]: userIds },
        },
        attributes: ["userId"],
        raw: true,
      });
      blockedUsers.forEach((b) => {
        blockedMap[b.userId] = true;
      });
    }

    // Fetch muted users for this listener in batch (listener mutes user)
    let mutedMap = {};
    if (userIds.length > 0) {
      const mutedUsers = await MutedUser.findAll({
        where: {
          listenerId,
          userId: { [Op.in]: userIds },
        },
        attributes: ["userId"],
        raw: true,
      });
      mutedUsers.forEach((m) => {
        mutedMap[m.userId] = true;
      });
    }

    // Convert to plain objects and attach:
    // Fetch blocked listeners for these users (users block this listener)
    let blockedByUserMap = {};
    if (userIds.length > 0) {
      const blockedListeners = await BlockedListener.findAll({
        where: {
          userId: { [Op.in]: userIds },
          listenerId: listenerId,
        },
        attributes: ["userId"],
        raw: true,
      });
      blockedListeners.forEach((b) => {
        blockedByUserMap[b.userId] = true;
      });
    }

    // Fetch muted listeners for these users (users mute this listener)
    let mutedByUserMap = {};
    if (userIds.length > 0) {
      const mutedListeners = await MutedListener.findAll({
        where: {
          userId: { [Op.in]: userIds },
          listenerId: listenerId,
        },
        attributes: ["userId"],
        raw: true,
      });
      mutedListeners.forEach((m) => {
        mutedByUserMap[m.userId] = true;
      });
    }

    // Convert to plain objects and attach:
    // - `name` (fallback to 'Anonymous')
    // - `image` from user_names (fallback to user.user_image if present)
    // - `isBlockedByListener` flag (whether listener has blocked this user)
    // - `isMutedByListener` flag (whether listener has muted this user)
    // - `isBlockedByUser` flag (whether user has blocked this listener)
    // - `isMutedByUser` flag (whether user has muted this listener)
    const favoriteUsers = favoriteUsersRaw.map((f) => {
      const obj = f.toJSON();
      const uid = f.userId;
      const nickname = nameMap[uid] || "Anonymous";
      const customImage = imageMap[uid] || null;
      const isBlockedByListener = !!blockedMap[uid];
      const isMutedByListener = !!mutedMap[uid];
      const isBlockedByUser = !!blockedByUserMap[uid];
      const isMutedByUser = !!mutedByUserMap[uid];

      if (obj.userInfo) {
        if (obj.userInfo.fullName) delete obj.userInfo.fullName;
        obj.userInfo.name = nickname;
        // Prefer custom image from user_names, then fallback to user_image if available
        obj.userInfo.image = customImage || obj.userInfo.user_image || null;
      } else {
        obj.userInfo = {
          name: nickname,
          image: customImage,
        };
      }

      obj.isBlockedByListener = isBlockedByListener;
      obj.isMutedByListener = isMutedByListener;
      obj.isBlockedByUser = isBlockedByUser;
      obj.isMutedByUser = isMutedByUser;

      return obj;
    });

    return res.status(200).json({
      success: true,
      message: "Favorite users retrieved successfully",
      data: {
        favoriteUsers,
        pagination: {
          currentPage: page,
          pageSize,
          totalCount,
          totalPages: Math.ceil(totalCount / pageSize),
        },
      },
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: "An error occurred while retrieving favorite users",
    });
  }
};

// Check if user is in listener's favorites
const checkFavoriteStatus = async (req, res) => {
  const { userId, listenerId } = req.query;

  try {
    const favoriteEntry = await FavoriteUsers.findOne({
      where: { userId, listenerId },
    });

    return res.status(200).json({
      success: true,
      message: "Favorite status retrieved successfully",
      data: {
        isFavorite: !!favoriteEntry ? true : false,
        addedAt: favoriteEntry?.addedAt || null,
      },
    });
  } catch (error) {
    console.error("Error checking favorite status:", error);
    return res.status(500).json({
      success: false,
      message: "An error occurred while checking favorite status",
    });
  }
};

// Get listeners who have favorited a specific user
const getFavoritedByListeners = async (req, res) => {
  const { page = 1, pageSize = 10 } = req.query;
  const { userId } = req.params;

  try {
    const offset = (page - 1) * pageSize;
    console.log("userId", userId);

    // Total count
    const totalCount = await FavoriteUsers.count({ where: { userId } });

    // Listeners who favorited this user with nested profile + user info
    const favoritedBy = await FavoriteUsers.findAll({
      where: { userId },
      include: [
        {
          model: ListenerProfile,
          as: "listenerInfo",
          attributes: [
            "id",
            "listenerId",
            "display_name",
            "gender",
            "age",
            "topic",
            "languages",
            "about",
            "image",
            "display_image",
          ],
          include: [
            {
              model: User,
              as: "userData",
              attributes: [
                "id",
                "is_online",
                "is_session_running",
                "last_seen",
                "is_video_call_option",
                "is_audio_call_option",
                "is_chat_option",
              ],
            },
          ],
        },
      ],
      order: [["addedAt", "DESC"]],
      offset,
      limit: parseInt(pageSize, 10),
    });

    return res.status(200).json({
      success: true,
      message: "Favorited by listeners retrieved successfully",
      data: {
        favoritedBy,
        pagination: {
          currentPage: parseInt(page, 10),
          pageSize: parseInt(pageSize, 10),
          totalCount,
          totalPages: Math.ceil(totalCount / pageSize),
        },
      },
    });
  } catch (err) {
    console.error("Error getting favorited by listeners:", err);
    res.status(500).json({
      success: false,
      message: "An error occurred while retrieving favorited by listeners",
    });
  }
};

module.exports = {
  addToFavorites,
  removeFromFavorites,
  getFavoriteUsers,
  checkFavoriteStatus,
  getFavoritedByListeners,
};
