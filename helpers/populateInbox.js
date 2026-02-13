const Database = require("../connections/connection");
const { Op, DataTypes } = require("sequelize");

/**
 * Maintenance script to populate inbox table from existing Sessions, offlineNotifications, and Chat records
 * This creates inbox entries for all user-listener pairs that have existing interactions
 */
const populateInbox = async () => {
  const sequelize = Database.sequelize;
  const Inbox = Database.inbox;
  const Session = Database.session;
  const OfflineNotification = Database.offlineNotification;
  const Chat = Database.chat;

  try {
    console.log("Starting inbox population...");

    // Start transaction
    const transaction = await sequelize.transaction();

    try {
      // Step 1: Get all unique user-listener pairs from Sessions
      // Note: Converting UUID to STRING(30) to match User.id type
      const sessionPairs = await sequelize.query(
        `SELECT DISTINCT 
          CAST(user_id AS CHAR(30)) as user_id,
          CAST(listener_id AS CHAR(30)) as listener_id
        FROM Sessions
        WHERE user_id IS NOT NULL AND listener_id IS NOT NULL`,
        {
          type: sequelize.QueryTypes.SELECT,
          transaction,
        }
      );

      // Step 2: Get all unique user-listener pairs from offlineNotifications
      // Note: Converting UUID to STRING(30) to match User.id type
      const notificationPairs = await sequelize.query(
        `SELECT DISTINCT 
          CAST(userId AS CHAR(30)) as userId,
          CAST(listenerId AS CHAR(30)) as listenerId
        FROM offline_notification
        WHERE userId IS NOT NULL AND listenerId IS NOT NULL`,
        {
          type: sequelize.QueryTypes.SELECT,
          transaction,
        }
      );

      // Step 3: Get all valid user IDs from users table
      const validUserIds = await Database.user.findAll({
        attributes: ["id"],
        raw: true,
        transaction,
      });
      const validUserIdSet = new Set(validUserIds.map((u) => u.id));
      console.log(`Found ${validUserIdSet.size} valid users in database`);

      // Step 4: Combine and deduplicate pairs, filtering out invalid user IDs
      const allPairs = new Set();
      let invalidPairs = 0;

      sessionPairs.forEach((pair) => {
        const userId = pair.user_id?.toString().trim();
        const listenerId = pair.listener_id?.toString().trim();
        if (userId && listenerId) {
          // Validate both IDs exist in users table
          if (validUserIdSet.has(userId) && validUserIdSet.has(listenerId)) {
            allPairs.add(`${userId}|${listenerId}`);
            // Also add reverse pair (listener as owner, user as peer)
            allPairs.add(`${listenerId}|${userId}`);
          } else {
            invalidPairs++;
          }
        }
      });

      notificationPairs.forEach((pair) => {
        const userId = pair.userId?.toString().trim();
        const listenerId = pair.listenerId?.toString().trim();
        if (userId && listenerId) {
          // Validate both IDs exist in users table
          if (validUserIdSet.has(userId) && validUserIdSet.has(listenerId)) {
            allPairs.add(`${userId}|${listenerId}`);
            // Also add reverse pair
            allPairs.add(`${listenerId}|${userId}`);
          } else {
            invalidPairs++;
          }
        }
      });

      console.log(`Found ${allPairs.size} unique valid pairs to process`);
      if (invalidPairs > 0) {
        console.log(`⚠️  Skipped ${invalidPairs} pairs with invalid user IDs`);
      }

      // Step 5: Process each pair
      let created = 0;
      let updated = 0;
      let skipped = 0;

      for (const pairKey of allPairs) {
        const [ownerId, peerId] = pairKey.split("|");

        // Get last message from Chat table for this pair
        const lastChat = await Chat.findOne({
          where: {
            [Op.or]: [
              { user_id: ownerId, listener_id: peerId },
              { user_id: peerId, listener_id: ownerId },
            ],
            is_deleted: false,
            status: "active",
          },
          order: [["createdAt", "DESC"]],
          transaction,
        });

        // Get most recent session
        const recentSession = await Session.findOne({
          where: {
            [Op.or]: [
              { user_id: ownerId, listener_id: peerId },
              { user_id: peerId, listener_id: ownerId },
            ],
          },
          order: [["start_time", "DESC"]],
          transaction,
        });

        // Count unread messages
        const unreadCount = await Chat.count({
          where: {
            user_id: ownerId,
            listener_id: peerId,
            is_read: false,
            is_deleted: false,
            status: "active",
          },
          transaction,
        });

        // Prepare inbox data
        const inboxData = {
          owner_id: ownerId,
          peer_id: peerId,
          last_message: lastChat?.message || null,
          last_message_type: lastChat?.message_type || null,
          last_message_at: lastChat?.createdAt || null,
          last_sender_id:
            lastChat?.sent_by === "user"
              ? ownerId
              : lastChat?.sent_by === "listener"
              ? peerId
              : null,
          unread_count: unreadCount || 0,
          recent_session_id: recentSession?.id || null,
          is_pinned: false,
          is_muted: false,
          is_archived: false,
          is_deleted: false,
        };

        // Check if inbox entry already exists
        const existingInbox = await Inbox.findOne({
          where: {
            owner_id: ownerId,
            peer_id: peerId,
          },
          transaction,
        });

        try {
          if (existingInbox) {
            // Update existing inbox
            await existingInbox.update(inboxData, { transaction });
            updated++;
          } else {
            // Create new inbox entry with UUID
            const newInbox = await Inbox.create(
              {
                ...inboxData,
                id: Database.sequelize.fn("UUID"),
              },
              { transaction }
            );
            created++;
          }
        } catch (error) {
          // Skip entries that fail (e.g., foreign key constraints)
          if (
            error.name === "SequelizeDatabaseError" &&
            error.original?.code === "ER_NO_REFERENCED_ROW_2"
          ) {
            skipped++;
            console.warn(
              `⚠️  Skipped pair ${ownerId} -> ${peerId}: User ID not found in users table`
            );
          } else if (
            error.name === "SequelizeDatabaseError" &&
            error.original?.errno === 1452
          ) {
            skipped++;
            console.warn(
              `⚠️  Skipped pair ${ownerId} -> ${peerId}: Foreign key constraint failed`
            );
          } else {
            // Re-throw unexpected errors
            throw error;
          }
        }
      }

      // Commit transaction
      await transaction.commit();

      console.log(`\n✅ Inbox population completed successfully!`);
      console.log(`   Created: ${created} entries`);
      console.log(`   Updated: ${updated} entries`);
      console.log(`   Skipped: ${skipped} entries`);
      console.log(`   Total processed: ${allPairs.size} pairs`);

      return {
        success: true,
        created,
        updated,
        skipped,
        total: allPairs.size,
      };
    } catch (error) {
      // Rollback transaction on error
      await transaction.rollback();
      throw error;
    }
  } catch (error) {
    console.error("❌ Error populating inbox:", error);
    throw error;
  }
};

/**
 * Alternative approach using raw SQL for better performance on large datasets
 * This version uses a single SQL query to populate inbox
 */
const populateInboxWithSQL = async () => {
  const sequelize = Database.sequelize;

  try {
    console.log("Starting inbox population using SQL...");

    const query = `
      INSERT INTO inboxes (
        id,
        owner_id,
        peer_id,
        last_message,
        last_message_type,
        last_message_at,
        last_sender_id,
        unread_count,
        recent_session_id,
        is_pinned,
        is_muted,
        is_archived,
        is_deleted,
        createdAt,
        updatedAt
      )
      SELECT
        UUID() as id,
        pair.owner_id,
        pair.peer_id,
        last_chat.message as last_message,
        last_chat.message_type as last_message_type,
        last_chat.createdAt as last_message_at,
        CASE 
          WHEN last_chat.sent_by = 'user' THEN pair.owner_id
          WHEN last_chat.sent_by = 'listener' THEN pair.peer_id
          ELSE NULL
        END as last_sender_id,
        COALESCE(unread.unread_count, 0) as unread_count,
        recent_session.id as recent_session_id,
        false as is_pinned,
        false as is_muted,
        false as is_archived,
        false as is_deleted,
        NOW() as createdAt,
        NOW() as updatedAt
      FROM (
        -- Get unique pairs from Sessions (only valid user IDs)
        SELECT DISTINCT CAST(s.user_id AS CHAR(30)) as owner_id, CAST(s.listener_id AS CHAR(30)) as peer_id
        FROM Sessions s
        INNER JOIN users u1 ON CAST(s.user_id AS CHAR(30)) = u1.id
        INNER JOIN users u2 ON CAST(s.listener_id AS CHAR(30)) = u2.id
        WHERE s.user_id IS NOT NULL AND s.listener_id IS NOT NULL
        
        UNION
        
        SELECT DISTINCT CAST(s.listener_id AS CHAR(30)) as owner_id, CAST(s.user_id AS CHAR(30)) as peer_id
        FROM Sessions s
        INNER JOIN users u1 ON CAST(s.listener_id AS CHAR(30)) = u1.id
        INNER JOIN users u2 ON CAST(s.user_id AS CHAR(30)) = u2.id
        WHERE s.user_id IS NOT NULL AND s.listener_id IS NOT NULL
        
        UNION
        
        -- Get unique pairs from offline_notification (only valid user IDs)
        SELECT DISTINCT CAST(off.userId AS CHAR(30)) as owner_id, CAST(off.listenerId AS CHAR(30)) as peer_id
        FROM offline_notification off
        INNER JOIN users u1 ON CAST(off.userId AS CHAR(30)) = u1.id
        INNER JOIN users u2 ON CAST(off.listenerId AS CHAR(30)) = u2.id
        WHERE off.userId IS NOT NULL AND off.listenerId IS NOT NULL
        
        UNION
        
        SELECT DISTINCT CAST(off.listenerId AS CHAR(30)) as owner_id, CAST(off.userId AS CHAR(30)) as peer_id
        FROM offline_notification off
        INNER JOIN users u1 ON CAST(off.listenerId AS CHAR(30)) = u1.id
        INNER JOIN users u2 ON CAST(off.userId AS CHAR(30)) = u2.id
        WHERE off.userId IS NOT NULL AND off.listenerId IS NOT NULL
      ) as pair
      
      -- Get last message for each pair
      LEFT JOIN (
        SELECT 
          user_id,
          listener_id,
          message,
          message_type,
          sent_by,
          createdAt,
          ROW_NUMBER() OVER (
            PARTITION BY 
              CASE WHEN user_id < listener_id THEN user_id ELSE listener_id END,
              CASE WHEN user_id < listener_id THEN listener_id ELSE user_id END
            ORDER BY createdAt DESC
          ) as rn
        FROM chats
        WHERE is_deleted = false AND status = 'active'
      ) as last_chat ON (
        (last_chat.user_id = pair.owner_id AND last_chat.listener_id = pair.peer_id)
        OR (last_chat.user_id = pair.peer_id AND last_chat.listener_id = pair.owner_id)
      ) AND last_chat.rn = 1
      
      -- Get unread count
      LEFT JOIN (
        SELECT 
          user_id,
          listener_id,
          COUNT(*) as unread_count
        FROM chats
        WHERE is_read = false AND is_deleted = false AND status = 'active'
        GROUP BY user_id, listener_id
      ) as unread ON unread.user_id = pair.owner_id AND unread.listener_id = pair.peer_id
      
      -- Get most recent session
      LEFT JOIN (
        SELECT 
          user_id,
          listener_id,
          id,
          ROW_NUMBER() OVER (
            PARTITION BY 
              CASE WHEN user_id < listener_id THEN user_id ELSE listener_id END,
              CASE WHEN user_id < listener_id THEN listener_id ELSE user_id END
            ORDER BY start_time DESC
          ) as rn
        FROM Sessions
      ) as recent_session ON (
        (recent_session.user_id = pair.owner_id AND recent_session.listener_id = pair.peer_id)
        OR (recent_session.user_id = pair.peer_id AND recent_session.listener_id = pair.owner_id)
      ) AND recent_session.rn = 1
      
      -- Exclude existing entries
      WHERE NOT EXISTS (
        SELECT 1 FROM inboxes i
        WHERE i.owner_id = pair.owner_id AND i.peer_id = pair.peer_id
      )
      
      ON DUPLICATE KEY UPDATE
        last_message = VALUES(last_message),
        last_message_type = VALUES(last_message_type),
        last_message_at = VALUES(last_message_at),
        last_sender_id = VALUES(last_sender_id),
        unread_count = VALUES(unread_count),
        recent_session_id = VALUES(recent_session_id),
        updatedAt = NOW();
    `;

    const [results] = await sequelize.query(query);

    console.log(`✅ Inbox population completed using SQL!`);
    console.log(`   Affected rows: ${results.affectedRows || 0}`);

    return {
      success: true,
      affectedRows: results.affectedRows || 0,
    };
  } catch (error) {
    console.error("❌ Error populating inbox with SQL:", error);
    throw error;
  }
};

// Export functions
module.exports = {
  populateInbox,
  populateInboxWithSQL,
};

// If run directly, execute the script
if (require.main === module) {
  const method = process.argv[2] || "sequelize"; // 'sequelize' or 'sql'

  if (method === "sql") {
    populateInboxWithSQL()
      .then(() => {
        console.log("Script completed successfully");
        process.exit(0);
      })
      .catch((error) => {
        console.error("Script failed:", error);
        process.exit(1);
      });
  } else {
    populateInbox()
      .then(() => {
        console.log("Script completed successfully");
        process.exit(0);
      })
      .catch((error) => {
        console.error("Script failed:", error);
        process.exit(1);
      });
  }
}
