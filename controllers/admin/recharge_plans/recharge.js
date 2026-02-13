const Database = require("../../../connections/connection");
const rechargePlan = Database.rechargePlan;
const { Op } = require("sequelize");
const createNewRecharPlan = async (req, res) => {
  try {
    const recharge_amount = req.body.amount.recharge_amount;
    console.log("req", req.body);

    if (!recharge_amount) {
      return res.status(400).send({ message: "Recharge amount is required" });
    }

    const gstPercentage = 18;
    const gstAmount = (recharge_amount * gstPercentage) / 100;
    const netAmount = recharge_amount;
    const payable_amount = recharge_amount + gstAmount;
    const data = {
      recharge_amount,
      payable_amount,
      gst_amount: gstAmount,
      net_amount: netAmount,
      isHighlight: false,
    };

    const result = await rechargePlan.create(data);

    res.status(200).send({
      message: "Recharge plan created successfully",
      plan: result,
    });
  } catch (error) {
    console.error("Error creating recharge plan:", error);
    res.status(500).send({
      message: "Error creating recharge plan",
      error: error.message,
    });
  }
};

const plansData = async (req, res) => {
  try {
    const plans = await rechargePlan.findAll({
      order: [['recharge_amount', 'ASC']],
    });

    // Format numeric fields to remove trailing decimals
    const formattedPlans = plans.map(plan => ({
      ...plan.dataValues,
      recharge_amount: parseInt(plan.recharge_amount),
      gst_amount: parseInt(plan.gst_amount),
      net_amount: parseInt(plan.net_amount),
      payable_amount: parseInt(plan.payable_amount),
    }));

    res.status(200).send({
      message: "Recharge plans data",
      plans: formattedPlans,
    });
  } catch (error) {
    console.error("Error fetching plans:", error);
    res.status(500).send({
      message: "Error fetching plans",
      error: error.message,
    });
  }
};


const updateRechargePlan = async (req, res) => {
  try {
    const { id, updates } = req.body.amount;

    if (!id || !updates || updates.recharge_amount === undefined) {
      return res.status(400).send({
        message: "Plan ID and recharge_amount are required",
      });
    }

    const plan = await rechargePlan.findOne({ where: { id } });

    if (!plan) {
      return res.status(404).send({
        message: "Recharge plan not found",
      });
    }

    const recharge_amount = updates.recharge_amount;
    const gstPercentage = 18;
    const gstAmount = (recharge_amount * gstPercentage) / 100;
    const netAmount = recharge_amount;
    const payable_amount = recharge_amount + gstAmount;

    const updatedData = {
      recharge_amount,
      gst_amount: gstAmount,
      net_amount: netAmount,
      payable_amount,
    };

    await plan.update(updatedData);

    return res.status(200).send({
      message: "Recharge plan updated successfully",
      plan,
    });
  } catch (error) {
    console.error("Error updating recharge plan:", error);
    return res.status(500).send({
      message: "Error updating recharge plan",
      error: error.message,
    });
  }
};

const highlightPlan = async (req, res) => {
  try {
    const { id } = req.body;
    console.log("id", req.body);

    if (!id) {
      return res.status(400).send({
        message: "Recharge plan ID is required.",
      });
    }

    const plan = await rechargePlan.findOne({ where: { id } });

    if (!plan) {
      return res.status(404).send({
        message: "Recharge plan not found.",
      });
    }

    const newHighlightValue = !plan.isHighlight;

    await plan.update({ isHighlight: newHighlightValue });

    return res.status(200).send({
      message: `isHighlight toggled to ${newHighlightValue}`,
      plan,
    });
  } catch (error) {
    console.error("Error toggling isHighlight:", error);
    return res.status(500).send({
      message: "Error toggling isHighlight",
      error: error.message,
    });
  }
};

const deleteRechargePlan = async (req, res) => {
  try {
    const { id } = req.body;

    if (!id) {
      return res.status(400).send({
        message: "Recharge plan ID is required.",
      });
    }

    const plan = await rechargePlan.findOne({ where: { id } });

    if (!plan) {
      return res.status(404).send({
        message: "Recharge plan not found.",
      });
    }

    await plan.destroy();

    return res.status(200).send({
      message: "Recharge plan deleted successfully.",
    });
  } catch (error) {
    console.error("Error deleting recharge plan:", error);
    return res.status(500).send({
      message: "Error deleting recharge plan",
      error: error.message,
    });
  }
};

const plansListAdmin = async (req, res) => {
  try {
    const { page = 1, limit = 10, search = "" } = req.query;

    const pageNumber = parseInt(page, 10);
    const limitNumber = parseInt(limit, 10);
    const offset = (pageNumber - 1) * limitNumber;

    const whereClause = search
      ? {
          [Op.or]: [{ recharge_amount: { [Op.like]: `%${search}%` } }],
        }
      : {};

    const { count, rows: plans } = await rechargePlan.findAndCountAll({
      where: whereClause,
      limit: limitNumber,
      offset,
      order: [["createdAt", "DESC"]],
    });

    res.status(200).send({
      message: "Recharge plans fetched successfully",
      data: {
        plans,
        total: count,
        page: pageNumber,
        totalPages: Math.ceil(count / limitNumber),
      },
    });
  } catch (error) {
    console.error("Error fetching plans:", error);
    res.status(500).send({
      message: "Error fetching plans",
      error: error.message,
    });
  }
};

module.exports = {
  createNewRecharPlan,
  plansData,
  updateRechargePlan,
  plansListAdmin,
  highlightPlan,
  deleteRechargePlan,
};
