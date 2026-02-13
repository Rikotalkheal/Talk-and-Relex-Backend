const Database = require("../../../connections/connection");
const { Op } = require("sequelize");

const Coupen = Database.coupen;

const listAvailableCoupens = async (req, res) => {
  try {
    const now = new Date();

    const coupens = await Coupen.findAll({
      where: {
        isActive: true,
        expire_date: {
          [Op.gt]: now,
        },
      },
      order: [["expire_date", "ASC"]],
    });

    return res.status(200).json({
      message: "Coupens fetched successfully",
      coupens,
    });
  } catch (error) {
    console.error("Error fetching coupens:", error);
    return res.status(500).json({
      message: "Error fetching coupens",
      error: error.message,
    });
  }
};

module.exports = {
  listAvailableCoupens,
};
