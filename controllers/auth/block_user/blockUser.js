const Database = require("../../../connections/connection");
const BlockedUser = Database.blockUser;
const Listener = Database.listenerProfile;
const User = Database.user;
const { Op, fn, col, where, literal } = require("sequelize");

const blockUser = async (req, res) => {
  const { userId, listenerId } = req.body;

  try {
    const existingBlock = await BlockedUser.findOne({
      where: { userId, listenerId },
      raw: true, // Return plain JavaScript object for faster existence check
    });

    if (existingBlock) {
      return res
        .status(400)
        .json({ message: "User is already blocked by this Listener." });
    }
    const blockEntry = await BlockedUser.create({ userId, listenerId });

    return res
      .status(200)
      .json({ message: "User blocked successfully.", blockEntry });
  } catch (error) {
    return res
      .status(500)
      .json({ message: "An error occurred while blocking the listener." });
  }
};

const getBlockUserData = async (req, res) => {
  try {
    const { page = 1, limit = 10, search = "" } = req.query;
    const offset = (parseInt(page) - 1) * parseInt(limit);

    const whereSearch = search
      ? {
          [Op.or]: [
            literal(
              `LOWER(listenerInfo.display_name) LIKE '%${search.toLowerCase()}%'`
            ),
            literal(
              `LOWER(userInfo.fullName) LIKE '%${search.toLowerCase()}%'`
            ),
          ],
        }
      : {};

    const { count, rows } = await BlockedUser.findAndCountAll({
      where: whereSearch,
      offset,
      limit: parseInt(limit),
      include: [
        {
          model: Listener,
          as: "listenerInfo",
          attributes: ["display_name"],
          required: false,
        },
        {
          model: User,
          as: "userInfo",
          attributes: ["fullName"],
          where: { role: "user" },
          required: false,
        },
      ],
      raw: true, // Return plain JavaScript objects instead of Sequelize instances
      nest: true, // Nest included associations properly
      distinct: true, // Required for accurate count when using includes
    });

    return res.status(200).json({
      message: "Blocked listener data retrieved successfully",
      data: rows,
      meta: {
        total: count,
        page: parseInt(page),
        limit: parseInt(limit),
        totalPages: Math.ceil(count / limit),
      },
    });
  } catch (error) {
    return res.status(500).json({
      message: "An error occurred while retrieving the listener data.",
      error: error.message,
    });
  }
};

const unblockUser = async (req, res) => {
  const { listenerId, userId } = req.body;

  try {
    // Destroy directly - more efficient than find then destroy
    const deletedCount = await BlockedUser.destroy({
      where: { userId, listenerId },
    });

    if (deletedCount === 0) {
      return res
        .status(404)
        .json({ message: "User is not blocked by this Listener." });
    }

    return res.status(200).json({ message: "User unblocked successfully." });
  } catch (error) {
    return res
      .status(500)
      .json({ message: "An error occurred while unblocking the User." });
  }
};

module.exports = {
  blockUser,
  getBlockUserData,
  unblockUser,
};
