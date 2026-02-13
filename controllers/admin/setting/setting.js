const Database = require("../../../connections/connection");
const Versions = Database.versions;
const { sendPushNotification } = require("../../../services/firebaseService");

const addVersions = async (req, res) => {
  try {
    const { versions, buildNumber } = req.body;

    // Assuming 'id' is the unique identifier for the Versions table
    const [result, created] = await Versions.upsert(
      { id: 1, versions: versions, buildNumber: buildNumber }, // Replace '1' with the actual unique identifier
      { returning: true }
    );

    if (created) {
      res.status(200).send({
        message: "Version added successfully",
        versions: result,
      });
    } else {
      res.status(200).send({
        message: "Version updated successfully",
        versions: result,
      });
    }
  } catch (error) {
    console.error("Error adding or updating version:", error);
    res.status(500).send({
      message: "Error adding or updating version",
      error: error.message,
    });
  }
};


const versionsData = async (req, res) => {
  try {
    const { versions: reqVersions } = req.body; // Version/buildNumber and platform sent in the request body
    const versionsFromDb = await Versions.findAll({}); // Fetch all versions from the database
    
    let matchedVersion = null; // To store the matched version

    // Detect platform based on the format of reqVersions
    // If it's of the form "2.0.3" (contains "."), set to "android"
    // If it's a string of digits (e.g., "16"), set to "android" as well (per instructions)
    let platform = "";
    if (typeof reqVersions === "string" && (reqVersions.includes(".") )) {
      platform = "android";
    } else {
      platform = "ios";
    }

    //console.log("reqVersions", reqVersions);
    //console.log("versionsFromDb", versionsFromDb);
    
    // Iterate over all versions from the database
    for (const version of versionsFromDb) {
      let parsedVersion = [];

      try {
        if (platform === 'ios') {
          // For iOS, check buildNumber
          if (version.buildNumber == reqVersions) {
            matchedVersion = {
              ...version.toJSON(),
              versions: Array.isArray(parsedVersion) ? parsedVersion : [],
              isMatch: true, // Mark as matched
            };
            break; // Exit loop after finding the first match
          }
        } else {
          // Check if the versions field is already an array
          if (Array.isArray(version.versions)) {
            parsedVersion = version.versions; // Use it directly if it's already an array
          } else {
            parsedVersion = JSON.parse(version.versions); // Parse only if it's a stringified array
          }

          // If the parsed version includes the requested version, mark it as a match
          if (parsedVersion.includes(reqVersions)) {
            matchedVersion = {
              ...version.toJSON(),
              versions: Array.isArray(parsedVersion) ? parsedVersion : [],
              isMatch: true, // Mark as matched
            };
            break; // Exit loop after finding the first match
          }
        }

      } catch (err) {
        console.warn("Failed to parse versions:", version.versions);
      }
    }

    // If a match was found, send the matched version, otherwise send an empty response with isMatch: false
    if (matchedVersion) {
      //console.log("matchedVersion", matchedVersion);
      res.status(200).send({
        message: "Version matched",
        isMatch: true,
      });
    } else {
      //console.log("No version matched");
      res.status(200).send({
        message: "No version matched",
        isMatch: false,
      });
    }
  } catch (error) {
    console.error("Error fetching versions:", error);
    res.status(500).send({
      message: "Error fetching versions",
      error: error.message,
    });
  }
};






const sendVersionUpdateNotification = async (req, res) => {
  try {
    // Fetch all users where fcm_token is not null and not empty
    const users = await Database.user.findAll({
      where: {
        fcm_token: {
          [Database.sequelize.Sequelize.Op.not]: null,
          [Database.sequelize.Sequelize.Op.ne]: ''
        }
      },
      attributes: ['id', 'fullName', 'fcm_token'] // Only fetch necessary fields
    });

    if (!users || users.length === 0) {
      return res.status(404).send({
        message: "No users found with valid FCM tokens",
        usersNotified: 0
      });
    }

    let successCount = 0;
    let failureCount = 0;
    const failedTokens = [];

    // Send push notification to each user
    for (const user of users) {
      try {
        if (user.fcm_token) {
          await sendPushNotification(
            user.fcm_token,
            "New Version Available",
            "A new version of the app is available. Please update to ensure the best performance and security.",
            {
              type: "version_update",
              timestamp: new Date().toISOString()
            }
          );
          successCount++;
        }
      } catch (error) {
        console.error(`Failed to send notification to user ${user.id}:`, error);
        failureCount++;
        failedTokens.push({
          userId: user.id,
          fullName: user.fullName,
          error: error.message
        });
      }
    }

    res.status(200).send({
      message: "Version update notifications sent successfully",
      totalUsers: users.length,
      successfulNotifications: successCount,
      failedNotifications: failureCount,
      failedTokens: failedTokens.length > 0 ? failedTokens : null
    });

  } catch (error) {
    console.error("Error sending version update notifications:", error);
    res.status(500).send({
      message: "Error sending version update notifications",
      error: error.message
    });
  }
};

module.exports = {
  addVersions,
  versionsData,
  sendVersionUpdateNotification
};
