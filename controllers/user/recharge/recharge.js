const Database = require("../../../connections/connection");
const { Op } = require("sequelize");
const Wallet = Database.wallet;
const ListenerWallet = Database.listenerWallet;
const userRecharge = Database.userRecharge;
const Razorpay = require("razorpay");
const crypto = require("crypto");
const {
  getSocket,
  refreshUserWallet,
} = require("../../../services/socketService");
const GstRecords = Database.GstRecords;
const Gst = Database.Gst;
const Coupen = Database.coupen;
const Gift = Database.gift;
const Auth = Database.user;
const User = Database.user;
const Names = Database.userName;
const Session = Database.session;
const ListenerProfile = Database.listenerProfile;
const RechargePlans = Database.rechargePlan;
const ReferralAmount = Database.referralAmount;

const isLive = process.env.NODE_ENV === "production";

const razorpay = new Razorpay({
  key_id: isLive
    ? process.env.RAZORPAY_LIVE_KEY_ID
    : process.env.RAZORPAY_TEST_KEY_ID,
  key_secret: isLive
    ? process.env.RAZORPAY_LIVE_KEY_SECRET
    : process.env.RAZORPAY_TEST_KEY_SECRET,
});

const generateTransactionId = async () => {
  const lastRecharge = await userRecharge.findOne({
    order: [["transaction_id", "DESC"]],
  });

  if (!lastRecharge || !lastRecharge.transaction_id) return "ABC_00000001";

  const lastTxnNum = parseInt(lastRecharge.transaction_id.split("_")[1], 10);
  const nextTxnNum = lastTxnNum + 1;
  return `ABC_${String(nextTxnNum).padStart(8, "0")}`;
};

const applyReferralBonusIfEligible = async ({ userId, currentOrderId }) => {
  try {
    //console.log("userId", userId);

    const referralConfig = await ReferralAmount.findOne();
    if (!referralConfig) return;

    const user = await Auth.findOne({ where: { id: userId } });
    if (!user || !user.referal_code) return;

    const previousSuccessfulRecharges = await userRecharge.count({
      where: {
        user_id: userId,
        status: "success",
        ...(currentOrderId && { id: { [Op.ne]: currentOrderId } }),
      },
    });

    //console.log("previousSuccessfulRecharges", previousSuccessfulRecharges);
    if (previousSuccessfulRecharges > 0) return;
    //console.log("referal_code", user.referal_code);
    const referrer = await Auth.findOne({
      where: { your_referal_code: user.referal_code },
    });

    //console.log("Step 1");
    if (!referrer || referrer.role === "listener") return;

    //console.log("referrer", referrer.id);

    const [referrerWallet, referenceWallet] = await Promise.all([
      Wallet.findOne({ where: { user_id: referrer.id } }),
      Wallet.findOne({ where: { user_id: userId } }),
    ]);

    //console.log("user_amount", referralConfig.user_amount);
    //console.log("referred_user_amount", referralConfig.referred_user_amount);

    const updates = [];
    const referrerBonus = parseFloat(referralConfig.user_amount || 0);
    if (referrerWallet && referrerBonus > 0) {
      //console.log("Step 3", referrerWallet.balance);
      referrerWallet.balance =
        parseFloat(referrerWallet.balance || 0) + referrerBonus;
      updates.push(referrerWallet.save());
    }

    const userBonus = parseFloat(referralConfig.referred_user_amount || 0);
    if (referenceWallet && userBonus > 0) {
      //console.log("Step 4", referenceWallet.balance);
      referenceWallet.balance =
        parseFloat(referenceWallet.balance || 0) + userBonus;
      updates.push(referenceWallet.save());
    }

    await Promise.all(updates);
  } catch (error) {
    console.error("Error applying referral bonus:", error);
  }
};
const recharge = async (req, res) => {
  try {
    const { user_id, type, name, country, state, coupen_id, plan_id } =
      req.body;

    if (!user_id || !type || !name || !country || !state) {
      return res.status(400).json({
        message: "user_id, type, name, country, and state are required",
      });
    }

    const plan = await RechargePlans.findOne({ where: { id: plan_id } });
    if (!plan) {
      return res.status(404).json({ message: "Invalid plan_id" });
    }

    const gstData = await Gst.findOne({});
    if (!gstData) {
      return res.status(404).json({ message: "GST data not found" });
    }
    const gstPercentage = gstData.percentage;

    let discount = 0;
    let netRecharge = parseFloat(plan.recharge_amount);
    let discount_percentage = 0;
    let discount_amount = 0;
    let is_coupon_used = false;
    if (coupen_id) {
      const coupon = await Coupen.findOne({ where: { id: coupen_id } });
      if (!coupon) {
        return res.status(404).json({ message: "Invalid coupen_id" });
      }

      const currentDate = new Date();
      if (new Date(coupon.expire_date) < currentDate) {
        return res
          .status(400)
          .json({ message: "Coupon is not valid (expired)" });
      }

      if (coupon.user_count >= coupon.user_limit) {
        return res.status(400).json({ message: "Coupon limit reached" });
      }

      discount = (netRecharge * coupon.percentage) / 100;
      discount_percentage = coupon.percentage;
      discount_amount = discount;
      is_coupon_used = true;
    }
    netRecharge = netRecharge - discount;
    const gstAmount = (netRecharge * gstPercentage) / 100;
    const grossAmount = netRecharge + gstAmount;

    if (grossAmount <= 0) {
      return res.status(400).json({ message: "Invalid final amount" });
    }

    const options = {
      amount: Math.round(grossAmount * 100),
      currency: "INR",
      receipt: `receipt_${Date.now()}`,
    };

    const order = await razorpay.orders.create(options);
    const txnId = await generateTransactionId();
    await userRecharge.create({
      transaction_id: txnId,
      coupen_id: coupen_id,
      user_id,
      amount: grossAmount,
      type,
      razorpay_order_id: order.id,
      status: "pending",
      name,
      country,
      state,
      recharge_amount: grossAmount,
      net_recharge: netRecharge,
      transaction_date: new Date(),
      gst_amount: gstAmount,
      discount_percentage: discount_percentage,
      discount_amount: discount_amount,
      is_coupon_used: is_coupon_used,
    });

    console.log("order", order);

    return res.status(200).json({
      message: "Order created successfully",
      order: {
        ...order,
        recharge_amount: grossAmount,
        gst_amount: gstAmount,
        net_recharge: netRecharge,
      },
    });
  } catch (error) {
    console.error("Error creating Razorpay order:", error);
    res.status(500).json({
      message: "Error creating Razorpay order",
      error: error.message,
    });
  }
};

// const recharge = async (req, res) => {
//   try {
//     const { user_id, amount, type, name, country, state, coupen_id, plan_id } =
//       req.body;

//     if (!user_id || !amount || !type || !name || !country || !state) {
//       return res.status(400).json({
//         message: "user_id, amount, type, name, country, and state are required",
//       });
//     }
//     const plan = await RechargePlans.findOne({ where: { id:plan_id } });
//     let discount = 0;

//     if (coupen_id) {
//       const coupon = await Coupen.findOne({ where: { id: coupen_id } });
//       console.log("coupon", coupon);
//       if (!coupon) {
//         return res.status(404).json({ message: "Invalid coupen_id" });
//       }
//       discount = (amount * coupon.percentage) / 100;
//     }
//     console.log("discount", discount);
//     const grossAmount = parseFloat(amount) - discount;
//     console.log("grossAmount", grossAmount);
//     if (grossAmount <= 0) {
//       return res.status(400).json({ message: "Invalid final amount" });
//     }

//     const gstPercentage = 18;
//     const gstAmount = (amount * gstPercentage) / 100;
//     const netAmount = amount - gstAmount;
//     console.log("gst", gstAmount);

//     const options = {
//       amount: Math.round(grossAmount * 100),
//       currency: "INR",
//       receipt: `receipt_${Date.now()}`,
//     };

//     const order = await razorpay.orders.create(options);

//     await userRecharge.create({
//       user_id,
//       amount: amount,
//       type,
//       razorpay_order_id: order.id,
//       status: "pending",
//       name,
//       gst: gstPercentage,
//       country,
//       state,
//       recharge_amount: grossAmount,
//       net_recharge: netAmount,
//       transaction_date: new Date(),
//       gst_amount: gstAmount,
//     });

//     console.log("order", order);

//     return res.status(200).json({
//       message: "Order created successfully",
//       order: { ...order, recharge_amount: grossAmount },
//     });
//   } catch (error) {
//     console.error("Error creating Razorpay order:", error);
//     res.status(500).json({
//       message: "Error creating Razorpay order",
//       error: error.message,
//     });
//   }
// };
const verifyRecharge = async (req, res) => {
  try {
    const { order_id, payment_id, signature, user_id, type, state } = req.body;
    console.log("verifyRecharge called");
    if (!order_id || !payment_id || !signature || !user_id || !type || !state) {
      return res.status(400).json({ message: "Invalid payment details" });
    }
    const user = await Auth.findOne({ where: { id: user_id } });
    const gstData = await Gst.findOne({});
    if (!gstData) {
      return res.status(404).json({ message: "GST data not found" });
    }

    const gstPercentage = gstData.percentage;

    const hmac = crypto.createHmac("sha256", razorpay.key_secret);
    hmac.update(order_id + "|" + payment_id);
    const generatedSignature = hmac.digest("hex");

    if (generatedSignature !== signature) {
      await userRecharge.update(
        { status: "failed" },
        { where: { razorpay_order_id: order_id } }
      );
      return res.status(400).json({ message: "Invalid payment signature" });
    }

    const wallet = await Wallet.findOne({ where: { user_id } });
    if (!wallet) {
      return res.status(404).json({ message: "Wallet not found for user" });
    }

    const order = await userRecharge.findOne({
      where: { razorpay_order_id: order_id },
    });
    if (!order) {
      return res.status(404).json({ message: "Order not found" });
    }
    if (order?.status === "success") {
      return res.status(200).json({
        message: "Payment verified",
        order,
      });
    } else {
      const payment = await razorpay.payments.fetch(payment_id);
      console.log("payment--------", payment);

      const upi_id = payment.method === "upi" ? payment.vpa : null;
      const bank_account_number =
        payment.method === "bank_transfer" ? payment.bank_account : null;
      console.log("upi_id", upi_id);
      console.log("bank_account_number", bank_account_number);

      const gstAmount = (order.amount * gstPercentage) / 100;
      const netAmount = parseFloat(order.net_recharge);

      console.log("order.is_coupon_used", order.is_coupon_used);
      console.log("order.coupen_id", order.coupen_id);

      if (order.is_coupon_used && order.coupen_id) {
        const coupon = await Coupen.findOne({ where: { id: order.coupen_id } });
        coupon.user_count = coupon.user_count + 1;
        await coupon.save();
        wallet.balance = parseFloat(wallet.balance) + netAmount + parseFloat(order.discount_amount);
        console.log("wallet.balance", wallet.balance);
      } else {
        wallet.balance = parseFloat(wallet.balance) + netAmount;
        console.log("wallet.balance", wallet.balance);
      }
      await wallet.save();

      order.status = "success";
      order.razorpay_payment_id = payment_id;
      order.razorpay_signature = signature;
      order.upi_id = upi_id;
      order.bank_account_number = bank_account_number;
      order.gst = gstPercentage;
      order.net_recharge = netAmount;
      order.transaction_date = new Date();
      await order.save();

      await GstRecords.create({
        percentage: gstPercentage,
        type,
        amount: gstAmount,
        state,
      });
      await applyReferralBonusIfEligible({
        userId: user_id,
        currentOrderId: order.id,
      });

      // Refresh user wallet
      await refreshUserWallet("", user_id);

      console.log("payment----------------done");

      return res.status(200).json({
        message: "Payment verified",
        order,
      });
    }
  } catch (error) {
    console.error("Error verifying payment:", error);
    res.status(500).json({
      message: "Error verifying payment",
      error: error.message,
    });
  }
};
// const recharge = async (req, res) => {
//   try {
//     const { user_id, amount, type, name, country, state, coupen_id, plan_id } =
//       req.body;

//     if (!user_id || !amount || !type || !name || !country || !state) {
//       return res.status(400).json({
//         message: "user_id, amount, type, name, country, and state are required",
//       });
//     }

//     const plan = await RechargePlans.findOne({ where: { id: plan_id } });
//     if (!plan) {
//       return res.status(404).json({ message: "Invalid plan_id" });
//     }

//     let discount = 0;

//     if (coupen_id) {
//       const coupon = await Coupen.findOne({ where: { id: coupen_id } });
//       if (!coupon) {
//         return res.status(404).json({ message: "Invalid coupen_id" });
//       }

//       const currentDate = new Date();
//       if (new Date(coupon.expire_date) < currentDate) {
//         return res
//           .status(400)
//           .json({ message: "Coupon is not valid (expired)" });
//       }

//       if (coupon.user_count >= coupon.user_limit) {
//         return res.status(400).json({ message: "Coupon limit reached" });
//       }
//       const without_gst_amount = amount - plan.gst_amount;

//       discount = (without_gst_amount * coupon.percentage) / 100;
//     }
//     console.log("discount", discount);

//     const grossAmount = parseFloat(amount) - discount;

//     if (grossAmount <= 0) {
//       return res.status(400).json({ message: "Invalid final amount" });
//     }

//     const gstAmount = plan.gst_amount;

//     const netRecharge = amount - gstAmount;

//     if (netRecharge <= 0) {
//       return res.status(400).json({ message: "Invalid net recharge amount" });
//     }

//     const options = {
//       amount: Math.round(grossAmount * 100),
//       currency: "INR",
//       receipt: `receipt_${Date.now()}`,
//     };

//     const order = await razorpay.orders.create(options);

//     await userRecharge.create({
//       user_id,
//       amount: amount,
//       type,
//       razorpay_order_id: order.id,
//       status: "pending",
//       name,
//       country,
//       state,
//       recharge_amount: grossAmount,
//       net_recharge: netRecharge,
//       transaction_date: new Date(),
//       gst_amount: gstAmount,
//     });

//     if (coupen_id) {
//       await Coupen.update(
//         { user_count: Coupen.user_count + 1 },
//         { where: { id: coupen_id } }
//       );
//     }

//     console.log("order", order);

//     return res.status(200).json({
//       message: "Order created successfully",
//       order: {
//         ...order,
//         recharge_amount: grossAmount,
//         gst_amount: gstAmount,
//         net_recharge: netRecharge,
//       },
//     });
//   } catch (error) {
//     console.error("Error creating Razorpay order:", error);
//     res.status(500).json({
//       message: "Error creating Razorpay order",
//       error: error.message,
//     });
//   }
// }

// const verifyRecharge = async (req, res) => {
//   try {
//     const { order_id, payment_id, signature, user_id, type, state } = req.body;

//     if (!order_id || !payment_id || !signature || !user_id || !type || !state) {
//       return res.status(400).json({ message: "Invalid payment details" });
//     }

//     const gstData = await Gst.findOne({});
//     if (!gstData) {
//       return res.status(404).json({ message: "GST data not found" });
//     }

//     const gstPercentage = gstData.percentage;

//     const hmac = crypto.createHmac("sha256", razorpay.key_secret);
//     hmac.update(order_id + "|" + payment_id);
//     const generatedSignature = hmac.digest("hex");

//     if (generatedSignature !== signature) {
//       await userRecharge.update(
//         { status: "failed" },
//         { where: { razorpay_order_id: order_id } }
//       );
//       return res.status(400).json({ message: "Invalid payment signature" });
//     }

//     const wallet = await Wallet.findOne({ where: { user_id } });

//     if (!wallet) {
//       return res.status(404).json({ message: "Wallet not found for user" });
//     }

//     const order = await userRecharge.findOne({
//       where: { razorpay_order_id: order_id },
//     });
//     if (!order) {
//       return res.status(404).json({ message: "Order not found" });
//     }

//     const gstAmount = (order.amount * gstPercentage) / 100;
//     const netAmount = parseFloat(order.net_recharge);

//     wallet.balance = parseFloat(wallet.balance) + netAmount;
//     await wallet.save();

//     order.status = "success";
//     order.razorpay_payment_id = payment_id;
//     order.razorpay_signature = signature;
//     order.gst = gstPercentage;
//     order.net_recharge = netAmount;
//     order.transaction_date = new Date();
//     await order.save();

//     await GstRecords.create({
//       percentage: gstPercentage,
//       type,
//       amount: gstAmount,
//       state,
//     });

//     const recharges = await userRecharge.findAll({
//       where: { user_id: user_id },
//       order: [["createdAt", "DESC"]],
//     });

//     const gifts = await Gift.findAll({
//       where: { user_id: user_id },
//       order: [["createdAt", "DESC"]],
//     });

//     const sessions = await Session.findAll({
//       where: { user_id: user_id },
//       order: [["createdAt", "DESC"]],
//     });

//     const listeners = await User.findAll({ where: { role: "listener" } });

//     const giftsWithFullName = gifts.map((gift) => {
//       const listener = listeners.find(
//         (listener) => listener.id === gift.listener_id
//       );
//       return {
//         ...gift.toJSON(),
//         giftTo: listener ? listener.fullName : "Unknown",
//       };
//     });

//     const sessionsWithType = sessions.map((session) => ({
//       ...session.toJSON(),
//       type: "session",
//       sessionType: session.session_type,
//     }));

//     const combinedData = [
//       ...recharges.map((r) => ({ ...r.toJSON(), type: "recharge" })),
//       ...giftsWithFullName.map((g) => ({ ...g, type: "gift" })),
//       ...sessionsWithType,
//     ];

//     combinedData.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));

//     const io = getSocket();
//     io.emit("updatedTransaction", {
//       message:
//         "Updated transaction data including recharges, gifts, and sessions",
//       transactions: combinedData,
//     });

//     return res.status(200).json({
//       message: "Payment verified",
//       order,
//     });
//   } catch (error) {
//     console.error("Error verifying payment:", error);
//     res.status(500).json({
//       message: "Error verifying payment",
//       error: error.message,
//     });
//   }
// };

const webhookHandler = async (req, res) => {
  try {
    const webhookSecret = "hqUw@3@Vu35b6Z2";
    const signature = req.headers["x-razorpay-signature"];
    const body = JSON.stringify(req.body);
    console.log("webhookHandler called");
    const hmac = crypto.createHmac("sha256", webhookSecret);
    hmac.update(body);
    const generatedSignature = hmac.digest("hex");

    if (generatedSignature !== signature) {
      return res.status(400).json({ message: "Invalid webhook signature" });
    }

    const { event, payload } = req.body;
    console.log("event", event);
    console.log("payload", payload);

    if (event === "payment.captured") {
      const payment = payload.payment.entity;

      const order = await userRecharge.findOne({
        where: { razorpay_order_id: payment.order_id },
      });

      if (!order) {
        return res.status(404).json({ message: "Order not found" });
      }

      if (!["pending", "failed"].includes(order.status)) {
        return res
          .status(200)
          .json({ message: "Payment already processed or not allowed" });
      }

      const wallet = await Wallet.findOne({
        where: { user_id: order.user_id },
      });

      if (!wallet) {
        return res.status(404).json({ message: "Wallet not found" });
      }

      const netAmount = parseFloat(order.net_recharge || 0);
      const currentBalance = parseFloat(wallet.balance || 0);

      console.log("wallet.balance before:", currentBalance);
      console.log("netAmount:", netAmount);

      console.log("order.is_coupon_used", order.is_coupon_used);
      console.log("order.coupen_id", order.coupen_id);

      if (order.is_coupon_used && order.coupen_id) {
        await Coupen.update(
          { user_count: Coupen.user_count + 1 },
          { where: { id: order.coupen_id } }
        );
        wallet.balance = parseFloat(wallet.balance) + netAmount + parseFloat(order.discount_amount);
        console.log("1 wallet.balance after:", wallet.balance);
      } else {
        wallet.balance = parseFloat(wallet.balance) + netAmount;
        console.log("2 wallet.balance after:", wallet.balance);
      }
      await wallet.save();

      order.status = "success";
      order.razorpay_payment_id = payment.id;
      await order.save();

      // GST logging
      const gstData = await Gst.findOne({});
      const gstPercentage = gstData.percentage;
      const gstAmount = parseFloat(order.amount) - netAmount;

      await GstRecords.create({
        percentage: gstPercentage,
        type: order.type,
        amount: gstAmount,
        state: order.state,
      });

      // Referral Bonus
      await applyReferralBonusIfEligible({
        userId: order.user_id,
        currentOrderId: order.id,
      });

      await refreshUserWallet("", order.user_id);

      return res.status(200).json({
        message: "Payment processed and wallet credited successfully",
      });
    }

    res.status(200).json({ message: "Webhook received" });
  } catch (error) {
    console.error("Error processing webhook:", error);
    res.status(500).json({ message: "Webhook error", error: error.message });
  }
};

const rechargeData = async (req, res) => {
  try {
    const userId = req.query.userId;
    const page = parseInt(req.query.page) || 1;
    const pageSize = parseInt(req.query.pageSize) || 10;

    // Validate inputs
    if (!userId) {
      return res.status(400).json({
        message: "userId is required",
      });
    }

    if (page < 1) {
      return res.status(400).json({
        message: "Page must be greater than 0",
      });
    }
    if (pageSize < 1) {
      return res.status(400).json({
        message: "Page size must be greater than 0",
      });
    }

    const offset = (page - 1) * pageSize;

    // Get table names dynamically from models
    const rechargeTableName = userRecharge.getTableName();
    const giftTableName = Gift.getTableName();
    const sessionTableName = Session.getTableName();

    // Get total count using UNION query
    // Note: recharges don't have listener_id, so we use NULL
    const countQuery = `
      SELECT COUNT(*) as total
      FROM (
        SELECT id, NULL as listener_id, createdAt, 'recharge' as record_type
        FROM \`${rechargeTableName}\`
        WHERE user_id = :userId
        UNION ALL
        SELECT id, listener_id, createdAt, 'gift' as record_type
        FROM \`${giftTableName}\`
        WHERE user_id = :userId
        UNION ALL
        SELECT id, listener_id, createdAt, 'session' as record_type
        FROM \`${sessionTableName}\`
        WHERE user_id = :userId
      ) as combined
    `;

    const countResult = await Database.sequelize.query(countQuery, {
      replacements: { userId },
      type: Database.sequelize.QueryTypes.SELECT,
    });

    const totalRecords = parseInt(countResult[0]?.total || 0);
    const totalPages = Math.ceil(totalRecords / pageSize);

    // Get paginated IDs with UNION query
    const idsQuery = `
      SELECT id, listener_id, record_type
      FROM (
        SELECT id, NULL as listener_id, createdAt, 'recharge' as record_type
        FROM \`${rechargeTableName}\`
        WHERE user_id = :userId
        UNION ALL
        SELECT id, listener_id, createdAt, 'gift' as record_type
        FROM \`${giftTableName}\`
        WHERE user_id = :userId
        UNION ALL
        SELECT id, listener_id, createdAt, 'session' as record_type
        FROM \`${sessionTableName}\`
        WHERE user_id = :userId
      ) as combined
      ORDER BY createdAt DESC
      LIMIT :limit OFFSET :offset
    `;

    const paginatedIds = await Database.sequelize.query(idsQuery, {
      replacements: { userId, limit: pageSize, offset },
      type: Database.sequelize.QueryTypes.SELECT,
    });

    // Separate IDs by record type
    const rechargeIds = paginatedIds
      .filter((item) => item.record_type === "recharge")
      .map((item) => item.id);
    const giftIds = paginatedIds
      .filter((item) => item.record_type === "gift")
      .map((item) => item.id);
    const sessionIds = paginatedIds
      .filter((item) => item.record_type === "session")
      .map((item) => item.id);

    // Get unique listener IDs from paginated results
    const listenerIds = [
      ...new Set(
        paginatedIds
          .filter((item) => item.listener_id)
          .map((item) => item.listener_id)
      ),
    ];

    // Fetch full records only for paginated IDs
    const [recharges, gifts, sessions, listenerProfiles] = await Promise.all([
      rechargeIds.length > 0
        ? userRecharge.findAll({
            where: { id: { [Op.in]: rechargeIds } },
          })
        : [],
      giftIds.length > 0
        ? Gift.findAll({
            where: { id: { [Op.in]: giftIds } },
          })
        : [],
      sessionIds.length > 0
        ? Session.findAll({
            where: { id: { [Op.in]: sessionIds } },
          })
        : [],
      listenerIds.length > 0
        ? ListenerProfile.findAll({
            where: { listenerId: { [Op.in]: listenerIds } },
          })
        : [],
    ]);

    // Create listener profile map for quick lookup
    const listenerProfileMap = new Map();
    listenerProfiles.forEach((profile) => {
      listenerProfileMap.set(profile.listenerId, profile);
    });

    // Create a map of records by ID for quick lookup
    const recordsMap = new Map();

    // Process recharges
    recharges.forEach((recharge) => {
      recordsMap.set(recharge.id, {
        ...recharge.toJSON(),
        type: "recharge",
      });
    });

    // Process gifts
    gifts.forEach((gift) => {
      const listenerProfile = listenerProfileMap.get(gift.listener_id);
      recordsMap.set(gift.id, {
        ...gift.toJSON(),
        type: "gift",
        net_gift_amount: gift.amount,
        display_name: listenerProfile
          ? listenerProfile.display_name
          : "Unknown",
      });
    });

    // Process sessions
    sessions.forEach((session) => {
      const listenerProfile = listenerProfileMap.get(session.listener_id);

      let charge = 0;
      // Determine charge based on session type
      if (listenerProfile) {
        if (session?.type === "chat") {
          charge = listenerProfile.chat_charge || 0;
        } else if (session?.type === "video") {
          charge = listenerProfile.video_charge || 0;
        } else if (session?.type === "call") {
          charge = listenerProfile.voice_charge || 0;
        }
      }

      recordsMap.set(session.id, {
        ...session.toJSON(),
        type: "session",
        sessionType: session.type,
        charge,
        display_name: listenerProfile
          ? listenerProfile.display_name
          : "Unknown",
      });
    });

    // Reconstruct the paginated data in the correct order
    const paginatedData = paginatedIds.map((item) => recordsMap.get(item.id));

    return res.status(200).json({
      message: "Recharge and gift data",
      transactions: paginatedData,
      pagination: {
        currentPage: page,
        pageSize: pageSize,
        totalRecords: totalRecords,
        totalPages: totalPages,
        hasNextPage: page < totalPages,
        hasPreviousPage: page > 1,
      },
    });
  } catch (error) {
    console.error("Error fetching recharge data:", error);
    res.status(500).json({
      message: "Error fetching recharge data",
      error: error.message,
    });
  }
};

const listenersTransaction = async (req, res) => {
  try {
    const listenerId = req.query.listenerId;
    const page = parseInt(req.query.page) || 1;
    const pageSize = parseInt(req.query.pageSize) || 10;

    // Validate page and pageSize
    if (page < 1) {
      return res.status(400).json({
        message: "Page must be greater than 0",
      });
    }
    if (pageSize < 1) {
      return res.status(400).json({
        message: "Page size must be greater than 0",
      });
    }

    if (!listenerId) {
      return res.status(400).json({
        message: "listenerId is required",
      });
    }

    const offset = (page - 1) * pageSize;

    // Get table names dynamically from models
    const giftTableName = Gift.getTableName();
    const sessionTableName = Session.getTableName();

    // Get total count using UNION query
    const countQuery = `
      SELECT COUNT(*) as total
      FROM (
        SELECT id, user_id, createdAt, 'gift' as record_type
        FROM \`${giftTableName}\`
        WHERE listener_id = :listenerId AND status = 'success'
        UNION ALL
        SELECT id, user_id, createdAt, 'session' as record_type
        FROM \`${sessionTableName}\`
        WHERE listener_id = :listenerId
      ) as combined
    `;

    const countResult = await Database.sequelize.query(countQuery, {
      replacements: { listenerId },
      type: Database.sequelize.QueryTypes.SELECT,
    });

    const totalRecords = parseInt(countResult[0]?.total || 0);
    const totalPages = Math.ceil(totalRecords / pageSize);

    // Get paginated IDs with UNION query
    const idsQuery = `
      SELECT id, user_id, record_type
      FROM (
        SELECT id, user_id, createdAt, 'gift' as record_type
        FROM \`${giftTableName}\`
        WHERE listener_id = :listenerId AND status = 'success'
        UNION ALL
        SELECT id, user_id, createdAt, 'session' as record_type
        FROM \`${sessionTableName}\`
        WHERE listener_id = :listenerId
      ) as combined
      ORDER BY createdAt DESC
      LIMIT :limit OFFSET :offset
    `;

    const paginatedIds = await Database.sequelize.query(idsQuery, {
      replacements: { listenerId, limit: pageSize, offset },
      type: Database.sequelize.QueryTypes.SELECT,
    });

    // Separate gift IDs and session IDs
    const giftIds = paginatedIds
      .filter((item) => item.record_type === "gift")
      .map((item) => item.id);
    const sessionIds = paginatedIds
      .filter((item) => item.record_type === "session")
      .map((item) => item.id);

    // Fetch full records only for paginated IDs
    const [gifts, sessions] = await Promise.all([
      giftIds.length > 0
        ? Gift.findAll({
            where: { id: { [Op.in]: giftIds } },
          })
        : [],
      sessionIds.length > 0
        ? Session.findAll({
            where: { id: { [Op.in]: sessionIds } },
          })
        : [],
    ]);

    // Fetching names that match listener_id and user_id
    const names = await Names.findAll({
      where: {
        listenerId: listenerId,
      },
    });

    // Map names by user_id for easy lookup
    const nameMap = names.reduce((map, name) => {
      map[name.userId] = name.name;
      return map;
    }, {});

    // Create a map of records by ID for quick lookup
    const recordsMap = new Map();
    gifts.forEach((gift) => {
      recordsMap.set(gift.id, {
        ...gift.toJSON(),
        type: "gift",
        sessionType: "gift",
        name: nameMap[gift.user_id] || "Anonymous",
      });
    });
    sessions.forEach((session) => {
      recordsMap.set(session.id, {
        ...session.toJSON(),
        type: "session",
        sessionType: session.type,
        name: nameMap[session.user_id] || "Anonymous",
      });
    });

    // Reconstruct the paginated data in the correct order
    const paginatedData = paginatedIds.map((item) => recordsMap.get(item.id));

    return res.status(200).json({
      message: "Transaction data",
      transactions: paginatedData,
      pagination: {
        currentPage: page,
        pageSize: pageSize,
        totalRecords: totalRecords,
        totalPages: totalPages,
        hasNextPage: page < totalPages,
        hasPreviousPage: page > 1,
      },
    });
  } catch (error) {
    console.error("Error fetching transaction data:", error);
    res.status(500).json({
      message: "Error fetching transaction data",
      error: error.message,
    });
  }
};

const toNumber = (val) => Number.parseFloat(val) || 0;

const userManualRefund = async (req, res) => {
  try {
    const { userId, amount, type } = req.body;

    if (!userId || amount === undefined || !type) {
      return res
        .status(400)
        .json({ error: "userId, amount and type are required" });
    }

    const numericAmount = toNumber(amount);
    if (numericAmount <= 0) {
      return res.status(400).json({ error: "Amount must be greater than 0" });
    }

    if (!["credit", "debit"].includes(type.toLowerCase())) {
      return res
        .status(400)
        .json({ error: "Type must be 'credit' or 'debit'" });
    }

    // Find wallet
    const wallet = await Wallet.findOne({ where: { user_id: userId } });
    if (!wallet) {
      return res.status(404).json({ error: "Wallet not found for this user" });
    }

    let balance = toNumber(wallet.balance);

    if (type.toLowerCase() === "debit") {
      if (balance < numericAmount) {
        return res.status(400).json({ error: "Insufficient balance" });
      }
      balance -= numericAmount;
    } else {
      balance += numericAmount;
    }

    wallet.balance = balance.toFixed(2);
    await wallet.save();

    return res.json({
      message: `Wallet ${type} successful`,
      balance: wallet.balance,
    });
  } catch (error) {
    console.error("Wallet transaction error:", error);
    return res.status(500).json({ error: "Internal Server Error" });
  }
};

// 🔹 Listener Wallet Refund API
const listenerManualRefund = async (req, res) => {
  try {
    const { listenerId, amount, type } = req.body;

    if (!listenerId || amount === undefined || !type) {
      return res
        .status(400)
        .json({ error: "listenerId, amount and type are required" });
    }

    const numericAmount = toNumber(amount);
    if (numericAmount <= 0) {
      return res.status(400).json({ error: "Amount must be greater than 0" });
    }

    if (!["credit", "debit"].includes(type.toLowerCase())) {
      return res
        .status(400)
        .json({ error: "Type must be 'credit' or 'debit'" });
    }

    // Find wallet
    const wallet = await ListenerWallet.findOne({
      where: { listener_id: listenerId },
    });
    if (!wallet) {
      return res
        .status(404)
        .json({ error: "Wallet not found for this listener" });
    }

    let balance = toNumber(wallet.balance);

    if (type.toLowerCase() === "debit") {
      if (balance < numericAmount) {
        return res.status(400).json({ error: "Insufficient balance" });
      }
      balance -= numericAmount;
    } else {
      balance += numericAmount;
    }

    wallet.balance = balance.toFixed(2);
    await wallet.save();

    return res.json({
      message: `Wallet ${type} successful`,
      balance: wallet.balance,
    });
  } catch (error) {
    console.error("Wallet transaction error:", error);
    return res.status(500).json({ error: "Internal Server Error" });
  }
};

module.exports = {
  recharge,
  verifyRecharge,
  webhookHandler,
  rechargeData,
  listenersTransaction,
  userManualRefund,
  listenerManualRefund,
};
