# Inbox Population Maintenance Script

This script populates the `inboxes` table from existing data in `Sessions`, `offline_notification`, and `chats` tables.

## Usage

### Method 1: Using Sequelize (Recommended for smaller datasets)

```bash
node helpers/populateInbox.js sequelize
```

### Method 2: Using Raw SQL (Recommended for larger datasets - faster)

```bash
node helpers/populateInbox.js sql
```

## What it does

1. **Finds all unique user-listener pairs** from:

   - `Sessions` table (both directions: user→listener and listener→user)
   - `offline_notification` table (both directions)

2. **For each pair, creates/updates inbox entries** with:

   - `last_message`: Last message from `chats` table
   - `last_message_type`: Type of last message
   - `last_message_at`: Timestamp of last message
   - `last_sender_id`: ID of the sender of last message
   - `unread_count`: Count of unread messages for the owner
   - `recent_session_id`: Most recent session ID between the pair

3. **Creates inbox entries for both directions**:
   - One entry with `owner_id = user_id` and `peer_id = listener_id`
   - One entry with `owner_id = listener_id` and `peer_id = user_id`

## Important Notes

- The script uses transactions to ensure data consistency
- Existing inbox entries are updated, not duplicated
- The script handles data type conversions (UUID to STRING(30)) to match User.id type
- Both methods are idempotent - safe to run multiple times

## Integration

You can also import and use this in your code:

```javascript
const {
  populateInbox,
  populateInboxWithSQL,
} = require("./helpers/populateInbox");

// Using Sequelize method
await populateInbox();

// Or using SQL method (faster for large datasets)
await populateInboxWithSQL();
```

## Troubleshooting

If you encounter errors:

1. Ensure all tables exist and are accessible
2. Check that user IDs in Sessions/offline_notification match the format in User table (STRING(30))
3. Verify database connection is working
4. Check for any foreign key constraints that might prevent inserts
