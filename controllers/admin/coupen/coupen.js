const Database = require("../../../connections/connection");
const Coupen = Database.coupen;
const { Op } = require("sequelize");
const coupen = async (req, res) => {
  try {
    const { title, percentage, minimum_amount, expire_date, user_limit } =
      req.body;
    console.log("body", req.body);

    const data = {
      title: title,
      percentage: percentage,
      instruction: `on recharge of minimum ${minimum_amount} Rs`,
      isActive: true,
      minimum_amount: minimum_amount,
      expire_date: expire_date,
      user_limit: user_limit,
      user_count: 0,
    };
    Coupen.create(data).then((result) => {
      res.status(200).send({
        message: "coupen created successfully",
        coupen: result,
      });
    });
  } catch (error) {
    console.error("Error creating coupen:", error);
    res.status(500).send({
      message: "Error creating coupen",
      error: error,
    });
  }
};

const coupenData = async (req, res) => {
  try {
    const coupens = await Coupen.findAll({});
    res.status(200).send({
      message: "coupens data",
      coupens: coupens,
    });
  } catch (error) {
    console.error("Error fetching coupens:", error);
    res.status(500).send({
      message: "Error fetching coupens",
      error: error,
    });
  }
};
const coupenDataAdmin = async (req, res) => {
  try {
    const { page = 1, limit = 10, search = "" } = req.query;

    const offset = (parseInt(page) - 1) * parseInt(limit);
    const queryLimit = parseInt(limit);

    const whereClause = {};

    // If search term is present, apply search on name or code
    if (search) {
      whereClause[Op.or] = [
        { title: { [Op.like]: `%${search}%` } },
        { percentage: { [Op.like]: `%${search}%` } },
      ];
    }

    const { rows: coupens, count: total } = await Coupen.findAndCountAll({
      where: whereClause,
      offset,
      limit: queryLimit,
      order: [["createdAt", "DESC"]],
    });

    return res.status(200).send({
      message: "Coupens data fetched successfully",
      data: coupens,
      meta: {
        total,
        page: parseInt(page),
        limit: queryLimit,
        totalPages: Math.ceil(total / queryLimit),
      },
    });
  } catch (error) {
    console.error("Error fetching coupens:", error);
    res.status(500).send({
      message: "Error fetching coupens",
      error: error.message,
    });
  }
};
const updateCoupen = async (req, res) => {
  try {
    const { id, title, percentage, minimum_amount, expire_date, user_limit } =
      req.body;
      console.log("req",req.body);
      
    const updated = await Coupen.update(
      { title, percentage, minimum_amount, expire_date, user_limit },
      { where: { id: id }, returning: true }
    );

    if (updated) {
      const updatedCoupen = await Coupen.findOne({ where: { id: id } });
      res.status(200).send({
        message: "Coupen updated successfully",
        coupen: updatedCoupen,
      });
    } else {
      res.status(404).send({
        message: "Coupen not found",
      });
    }
  } catch (error) {
    console.error("Error updating coupen:", error);
    res.status(500).send({
      message: "Error updating coupen",
      error: error,
    });
  }
};

const deleteCoupen = async (req, res) => {
  try {
    const { id } = req.body;

    const deleted = await Coupen.destroy({ where: { id } });

    if (deleted) {
      res.status(200).send({
        message: "Coupen deleted successfully",
      });
    } else {
      res.status(404).send({
        message: "Coupen not found",
      });
    }
  } catch (error) {
    console.error("Error deleting coupen:", error);
    res.status(500).send({
      message: "Error deleting coupen",
      error: error,
    });
  }
};

const toggleCoupenStatus = async (req, res) => {
  try {
    const { id } = req.params;

    const coupen = await Coupen.findOne({ where: { id } });

    if (!coupen) {
      return res.status(404).send({
        message: "Coupen not found",
      });
    }

    const newIsActiveStatus = !coupen.isActive;

    const [updated] = await Coupen.update(
      { isActive: newIsActiveStatus },
      { where: { id }, returning: true }
    );

    if (updated) {
      const updatedCoupen = await Coupen.findOne({ where: { id } });
      res.status(200).send({
        message: `Coupen ${
          newIsActiveStatus ? "activated" : "deactivated"
        } successfully`,
        coupen: updatedCoupen,
      });
    } else {
      res.status(404).send({
        message: "Coupen not found",
      });
    }
  } catch (error) {
    console.error("Error toggling coupen status:", error);
    res.status(500).send({
      message: "Error toggling coupen status",
      error: error,
    });
  }
};

module.exports = {
  coupen,
  coupenData,
  updateCoupen,
  deleteCoupen,
  toggleCoupenStatus,
  coupenDataAdmin,
};
