const { Sequelize, DataTypes } = require("sequelize");
const connect = require("./conn");

const sequelize = new Sequelize(
  connect.DATABASE,
  connect.USER,
  connect.password,

  {
    host: connect.HOST,
    port: connect.port,
    dialect: connect.dialect,
    timezone: "+05:30",
    logging: false,

    pool: {
      max: connect.pool.max,
      min: connect.pool.min,
      acquire: connect.pool.acquire,
      idle: connect.pool.idle,
    },
  }
);
try {
  sequelize.authenticate();
  console.log("connection established");
} catch (error) {
  console.log(error);
}

const Database = {};

//------------------ auth ---------------------//

Database.user = require("../models/auth/auth")(sequelize, DataTypes);
// Database.archivedUser = require("../models/auth/archived_auth")(sequelize, DataTypes);
Database.supportCategory = require("../models/admin/support/category")(
  sequelize,
  DataTypes
);
Database.supportContent = require("../models/admin/support/content")(
  sequelize,
  DataTypes
);
Database.contactCategory = require("../models/admin/contact/category")(
  sequelize,
  DataTypes
);
Database.contactContent = require("../models/admin/contact/content")(
  sequelize,
  DataTypes
);
Database.coupen = require("../models/admin/coupen/coupen")(
  sequelize,
  DataTypes
);
Database.feedback = require("../models/user/feedback/feedback")(
  sequelize,
  DataTypes
);
Database.questions = require("../models/auth/questions/questions")(
  sequelize,
  DataTypes
);
Database.form = require("../models/auth/form/form")(sequelize, DataTypes);
Database.listenerProfile =
  require("../models/auth/listener_profile_setup/listenerProfileSetup")(
    sequelize,
    DataTypes
  );
Database.session = require("../models/user/session/sesssion")(
  sequelize,
  DataTypes
);
Database.wallet = require("../models/user/wallet/wallet")(sequelize, DataTypes);
Database.blockListener = require("../models/user/block_listener/blockListener")(
  sequelize,
  DataTypes
);
Database.blockUser = require("../models/auth/block_user/blockUser")(
  sequelize,
  DataTypes
);
Database.muteListener = require("../models/user/mute_listener/muteListener")(sequelize, DataTypes);
Database.muteUser = require("../models/auth/mute_user/muteUser")(sequelize, DataTypes);
Database.story = require("../models/auth/story/story")(sequelize, DataTypes);
Database.query = require("../models/admin/queries/query")(sequelize, DataTypes);
Database.notification = require("../models/user/notification/notification")(
  sequelize,
  DataTypes
);
Database.sessionRejections = require("../models/auth/leaves/sessionRejections")(
  sequelize,
  DataTypes
);
Database.leaves = require("../models/auth/leaves/leaves")(sequelize, DataTypes);
Database.listenerActivity = require("../models/auth/leaves/listenerActivity")(
  sequelize,
  DataTypes
);
Database.views = require("../models/auth/story/views")(sequelize, DataTypes);
Database.rechargePlan = require("../models/admin/recharge_plan/rechargePlan")(
  sequelize,
  DataTypes
);
Database.admin = require("../models/admin/manage_roles/admin")(
  sequelize,
  DataTypes
);
Database.adminWallet = require("../models/admin/wallet/adminWallet")(
  sequelize,
  DataTypes
);
Database.listenerWallet =
  require("../models/auth/listener_wallet/listenerWallet")(
    sequelize,
    DataTypes
  );
Database.userRecharge = require("../models/user/recharge/recharge")(
  sequelize,
  DataTypes
);
Database.userName = require("../models/auth/user-name/userNames")(
  sequelize,
  DataTypes
);
Database.topics = require("../models/admin/topics/topics")(
  sequelize,
  DataTypes
);
Database.Gst = require("../models/admin/gst/gst")(sequelize, DataTypes);
Database.GstRecords = require("../models/admin/gst/gstRecords")(
  sequelize,
  DataTypes
);
Database.gift = require("../models/user/gift/gift")(sequelize, DataTypes);
Database.giftPlan = require("../models/admin/gift_plan/giftPlan")(
  sequelize,
  DataTypes
);
Database.banner = require("../models/admin/banner/banner")(
  sequelize,
  DataTypes
);
Database.versions = require("../models/admin/version/version")(
  sequelize,
  DataTypes
);
Database.salary = require("../models/admin/salary/salary")(
  sequelize,
  DataTypes
);
Database.activeUsers = require("../models/user/avtive_users/activeUsers")(
  sequelize,
  DataTypes
);
Database.favoriteUsers = require("../models/user/favorite_users/favoriteUsers")(
  sequelize,
  DataTypes
);
Database.chat = require("../models/chat/chat")(sequelize, DataTypes);
Database.inbox = require("../models/chat/inbox")(sequelize, DataTypes);
Database.offlineNotification = require("../models/offline-notification")(
  sequelize,
  DataTypes
);
Database.referralAmount = require("../models/admin/referral/referralAmount")(
  sequelize,
  DataTypes
);

Database.sequelize = sequelize;

Database?.user?.hasMany(Database.listenerProfile, {
  foreignKey: "listenerId",
  as: "listenerProfileData",
});

Database.listenerProfile.belongsTo(Database.user, {
  foreignKey: "listenerId",
  targetKey: "id",
  as: "userData",
});
Database?.listenerProfile.hasMany(Database.salary, {
  foreignKey: "listener_id",
  sourceKey: "listenerId",
  as: "payouts",
});
Database?.user?.hasMany(Database.feedback, {
  foreignKey: "listenerId",
  as: "ratingData",
});
Database?.user?.hasMany(Database.session, {
  foreignKey: "listener_id",
  as: "listenerSessionData",
});
// Story Model Association
Database.story.belongsTo(Database.listenerProfile, {
  foreignKey: "listenerId",
  targetKey: "listenerId", // Match `listenerId` in `ListenerProfile`
  as: "listenerStoryData",
});

// Session belongs to User (Auth)
Database.session.belongsTo(Database.user, {
  foreignKey: "user_id",
  as: "user",
});

// Session belongs to ListenerProfile
Database.session.belongsTo(Database.listenerProfile, {
  foreignKey: "listener_id",
  targetKey: "listenerId",
  as: "listener",
});

// ListenerProfile Model Association (optional if you want reverse association)
Database.listenerProfile.hasMany(Database.story, {
  foreignKey: "listenerId",
  targetKey: "listenerId", // Ensure `listenerId` is used as the reference key
  as: "listenerStories",
});
// BlockedListener belongs to Listener
Database.blockListener.belongsTo(Database.listenerProfile, {
  foreignKey: "listenerId",
  targetKey: "listenerId",
  as: "listenerInfo",
});

// BlockedListener belongs to User
Database.blockListener.belongsTo(Database.user, {
  foreignKey: "userId",
  as: "userInfo",
});
Database.blockUser.belongsTo(Database.listenerProfile, {
  foreignKey: "listenerId",
  targetKey: "listenerId",
  as: "listenerInfo",
});
// MutedListener belongs to Listener
Database.muteListener.belongsTo(Database.listenerProfile, {
  foreignKey: "listenerId",
  targetKey: "listenerId",
  as: "listenerInfo",
});

// MutedListener belongs to User
Database.muteListener.belongsTo(Database.user, {
  foreignKey: "userId",
  as: "userInfo",
});

Database.muteUser.belongsTo(Database.listenerProfile, {
  foreignKey: "listenerId",
  targetKey: "listenerId",
  as: "listenerInfo",
});
Database?.salary.belongsTo(Database?.listenerProfile, {
  foreignKey: "listener_id",
  targetKey: "listenerId",
  as: "listener",
});

// BlockedListener belongs to User
Database.blockUser.belongsTo(Database.user, {
  foreignKey: "userId",
  as: "userInfo",
});
// MutedUser belongs to User
Database.muteUser.belongsTo(Database.user, {
  foreignKey: "userId",
  as: "userInfo",
});

Database.sequelize.sync({ force: false }).then(() => {
  console.log("yes sync resync done");
});

// FavoriteUsers belongs to Listener (without foreign key constraint)
Database.favoriteUsers.belongsTo(Database.listenerProfile, {
  foreignKey: "listenerId",
  targetKey: "listenerId",
  as: "listenerInfo",
});

// FavoriteUsers belongs to User (without foreign key constraint)
Database.favoriteUsers.belongsTo(Database.user, {
  foreignKey: "userId",
  targetKey: "id",
  as: "userInfo",
});

// Chat belongs to User (sender)
Database.chat.belongsTo(Database.user, {
  foreignKey: "user_id",
  targetKey: "id",
  as: "sender",
});

// Chat belongs to User (receiver/listener)
Database.chat.belongsTo(Database.user, {
  foreignKey: "listener_id",
  targetKey: "id",
  as: "receiver",
});

Database.chat.belongsTo(Database.session, {
  foreignKey: "session_id",
  targetKey: "id",
  as: "session",
});

// Inbox belongs to User (owner)
Database.inbox.belongsTo(Database.user, {
  foreignKey: "owner_id",
  targetKey: "id",
  as: "owner",
});

// Inbox belongs to User (peer)
Database.inbox.belongsTo(Database.user, {
  foreignKey: "peer_id",
  targetKey: "id",
  as: "peer",
});

// Inbox belongs to Session (recent session)
Database.inbox.belongsTo(Database.session, {
  foreignKey: "recent_session_id",
  targetKey: "id",
  as: "recentSession",
});

Database.offlineNotification.belongsTo(Database.user, {
  foreignKey: "userId",
  targetKey: "id",
  as: "sender",
});

Database.offlineNotification.belongsTo(Database.user, {
  foreignKey: "listenerId",
  targetKey: "id",
  as: "receiver",
});

module.exports = { sequelize };
module.exports = Database;
