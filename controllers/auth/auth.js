const Database = require("../../connections/connection");
const Auth = Database.user;
// const ArchivedUser = Database.archivedUser;
const Wallet = Database.wallet;
const Inbox = Database.inbox;
const FavoriteUsers = Database.favoriteUsers;
const jwt = require("jsonwebtoken");
const axios = require("axios");
const { generateToken04 } = require("../../services/zegoCloudService");
const appID = 886950579;
const serverSecret = "5037c5dc318b8483b6c0229c44564e38";
const UserBlock = Database.blockUser;
const Gift = Database.gift;
const Session = Database.session;
const Recharge = Database.userRecharge;
const ListenerProfile = Database.listenerProfile;
const listenerWallet = Database.listenerWallet;
const userRecharge = Database.userRecharge;
const listenerActivities = Database.listenerActivity;
const Leave = Database.leaves;
const Form = Database.form;
const userName = Database.userName;
const ListenerBlock = Database.blockListener;
const { Op, Sequelize } = require("sequelize");
const { sequelize } = require("../../connections/connection");
const crypto = require("crypto");
const { uploadToS3 } = require("../../helpers/amazons3");
const fs = require("fs");
const path = require("path");
const BlockedListener = Database.blockListener;
const BlockedUser = Database.blockUser;
const MutedListener = Database.muteListener;
const MutedUser = Database.muteUser;
// manual otp //

const register = async (req, res) => {
  try {
    const {
      fullName,
      email,
      mobile_number,
      state,
      country_code,
      role,
      device_type,
      nationality,
      fcm_token,
      referal_code,
    } = req.body;

    // Validate mandatory fields
    if (!fullName) {
      return res.status(400).json({
        message: "Full name is required",
      });
    }
    if (!email) {
      return res.status(400).json({
        message: "Email is required",
      });
    }
    if (!mobile_number) {
      return res.status(400).json({
        message: "Mobile number is required",
      });
    }
    if (!state) {
      return res.status(400).json({
        message: "State is required",
      });
    }
    if (!country_code) {
      return res.status(400).json({
        message: "Country code is required",
      });
    }
    if (!nationality) {
      return res.status(400).json({
        message: "Nationality is required",
      });
    }

    const userExists = await Auth.findOne({ where: { mobile_number, is_soft_delete: false } });

    if (userExists) {
      return res.status(409).json({
        message: "User already exists",
      });
    }

    // Check if email already exists
    if (email) {
      const emailExists = await Auth.findOne({ where: { email, is_soft_delete: false } });

      if (emailExists) {
        return res.status(409).json({
          message: "Email already exists",
        });
      }
    }

    const generatedCodes = new Set();
    function generateRandomCode() {
      const characters = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ";
      let code = "";

      for (let i = 0; i < 6; i++) {
        const randomIndex = Math.floor(Math.random() * characters.length);
        code += characters[randomIndex];
      }

      if (generatedCodes.has(code)) {
        return generateRandomCode();
      }

      generatedCodes.add(code);
      return code;
    }

    const newReferralCode = generateRandomCode();
    const otpResponse = await sendOtp(mobile_number);

    const userData = {
      fullName,
      email,
      user_image: null,
      mobile_number,
      role,
      device_type,
      country_code,
      listener_request_status: "no request",
      isVerified: false,
      isActivate: true,
      deactivateDate: null,
      nationality,
      fcm_token,
      state,
      referal_code,
      your_referal_code: newReferralCode,
      otp_session_id: otpResponse.Details,
    };

    const newUser = await Auth.create(userData);
    const staticImagePath = path.join(__dirname, "../../public", "display.png");
    const staticImageBuffer = fs.readFileSync(staticImagePath);
    const staticImageFile = {
      buffer: staticImageBuffer,
      mimetype: "image/png",
    };

    const profileImageName = `profiles/${newUser.id}`;
    const uploadedImageUrl = await uploadToS3(
      staticImageFile,
      "user_profiles",
      profileImageName
    );

    await Auth.update(
      { user_image: uploadedImageUrl },
      { where: { id: newUser.id } }
    );

    newUser.user_image = uploadedImageUrl;

    await Wallet.create({
      user_id: newUser.id,
      balance: 0.0,
    });

    res.status(201).send({
      message: "User created",
      result: { ...newUser.dataValues, user_image: newUser.user_image },
    });
  } catch (error) {
    console.error("Error creating user:", error);
    res.status(500).send({
      message: error.message,
      error: error.message,
    });
  }
};
const updateUser = async (req, res) => {
  try {
    const {
      id,
      firstName,
      lastName,
      nationality,
      state,
      mobile_number,
      email,
    } = req.body;

    // Basic validation
    if (!firstName || !nationality || !state || !mobile_number || !email) {
      return res.status(400).json({ message: "All fields are required." });
    }

    const user = await Auth.findByPk(id);
    if (!user) return res.status(404).json({ message: "User not found." });

    // Check if email already exists for another user
    const existingEmailUser = await Auth.findOne({
      where: {
        email,
        id: { [Sequelize.Op.ne]: id }, // Exclude current user
      },
    });

    if (existingEmailUser) {
      return res
        .status(400)
        .json({ message: "Email is already in use by another user." });
    }

    // Update user data
    await user.update({
      fullName: `${firstName} ${lastName}`,
      nationality,
      state,
      mobile_number,
      email,
    });

    res.status(200).json({ message: "User updated successfully", user });
  } catch (error) {
    console.error("Error updating user:", error);
    res.status(500).json({ message: "Internal server error" });
  }
};
const login = async (req, res) => {
  const mobile = req.body.mobile_number;

  try {
    const user = await Auth.findOne({ where: { mobile_number: mobile, is_soft_delete: false } });

    if (!user) {
      return res.status(409).json({
        message: "User does not exist",
      });
    }

    const random4DigitNumber = Math.floor(1000 + Math.random() * 9000);

    await Auth.update(
      { otp: random4DigitNumber },
      { where: { mobile_number: mobile, is_soft_delete: false } }
    );

    const updatedUser = await Auth.findOne({
      where: { mobile_number: mobile, is_soft_delete: false },
    });

    res.status(200).json({
      message: "User login successfully",
      result: updatedUser,
    });
  } catch (error) {
    console.error("Error logging in user:", error);
    res.status(500).json({
      message: "Error logging in user",
      error: error.message,
    });
  }
};
const verification = async (req, res) => {
  const { mobile_number, otp_input } = req.body;

  try {
    const user = await Auth.findOne({
      where: { mobile_number: mobile_number, is_soft_delete: false },
    });
    if (!user) {
      return res.status(409).json({
        message: "User does not exist",
      });
    }
    if (user.otp == otp_input) {
      const jwtToken = jwt.sign(
        { id: user.id, mobile_number: user.mobile_number },
        process.env.JWT_SECRET,
        { expiresIn: "24h" }
      );

      const roomID = `${user.id}-${Date.now()}`;
      const payload = {
        app_id: appID,
        room_id: roomID,
        user_id: user.id,
        privilege: {
          1: 1,
          2: 1,
        },
      };
      const roomToken = generateToken04(
        appID,
        user.id,
        serverSecret,
        3600,
        payload
      );

      await Auth.update(
        { isverified: true, token: jwtToken, otp: null, deactivateDate: null },
        { where: { id: user.id } }
      );

      const updatedUser = await Auth.findOne({ where: { id: user.id } });

      return res.status(200).json({
        isverified: true,
        message: "Verified successfully",
        roomToken,
        user: updatedUser,
      });
    } else {
      return res.status(400).json({
        isverified: false,
        message: "Invalid OTP",
      });
    }
  } catch (error) {
    console.error("Verification error:", error);
    return res.status(500).json({
      message: "Internal server error",
      error: error,
    });
  }
};

// 2factor otp //

// const register = async (req, res) => {
//   try {
//     const mobile = req.body.mobile_number;
//     const user = await Auth.findOne({ where: { mobile_number: mobile } });

//     if (user) {
//       return res.status(409).json({
//         message: "User already exists",
//       });
//     }
//     const generatedCodes = new Set();

//     function generateRandomCode() {
//       const characters = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ';
//       let code = '';

//       for (let i = 0; i < 6; i++) {
//         const randomIndex = Math.floor(Math.random() * characters.length);
//         code += characters[randomIndex];
//       }

//       if (generatedCodes.has(code)) {
//         return generateRandomCode();
//       }

//       generatedCodes.add(code);
//       return code;
//     }

//     const newCode = generateRandomCode();

//     const otpResponse = await sendOtp(mobile);
//     const userData = {
//       fullName: req.body.fullName,
//       email: req.body.email,
//       mobile_number: req.body.mobile_number,
//       role: req.body.role,
//       country_code: req.body.country_code,
//       listener_request_status: "no request",
//       isVerified: false,
//       isActivate: true,
//       deactivateDate: null,
//       nationality: req.body.nationality,
//       fcm_token: req.body.fcm_token,
//       state: req.body.state,
//       referal_code: req.body.referal_code,
//       yoour_referal_code: newCode,
//       otp_session_id: otpResponse.Details,
//     };

//     const newUser = await Auth.create(userData);

//     await Database.wallet.create({
//       user_id: newUser.id,
//       balance: 0.0,
//     });

//     res.status(201).send({
//       message: "User created",
//       result: newUser,
//     });
//   } catch (error) {
//     console.error("Error creating user:", error);
//     res.status(500).send({
//       message: "Error creating user",
//       error: error.message,
//     });
//   }
// };

const login2Factor = async (req, res) => {
  const mobile = req.body.mobile_number;

  try {
    if (
      mobile == 9988776655 ||
      mobile == 9978895047 ||
      mobile == 9999888811 ||
      mobile == 9999888800
    ) {
      const user = await Auth.findOne({ where: { mobile_number: mobile, is_soft_delete: false } });
      if (user.is_new_listener === true) {
        await Wallet.destroy({ where: { user_id: user.id } });
      }
      if (!user) {
        return res.status(409).json({
          message: "User does not exist",
        });
      }
      if (user?.account_freeze === true) {
        return res.status(409).json({
          message:
            "currently your account is freeze please contact to support ",
        });
      }
      return res.status(200).json({
        message: "OTP sent successfully",
        result: user,
      });
    }
    const user = await Auth.findOne({ where: { mobile_number: mobile, is_soft_delete: false } });
    if (user?.is_new_listener === true) {
      await Wallet.destroy({ where: { user_id: user.id } });
    }
    if (!user) {
      return res.status(409).json({
        message: "User does not exist",
      });
    }
    if (user?.account_freeze === true) {
      return res.status(409).json({
        message: "currently your account is freeze please contact to support ",
      });
    }
    const otpResponse = await sendOtp(mobile);
    await Auth.update(
      { otp_session_id: otpResponse.Details, is_new_listener: false },
      { where: { mobile_number: mobile, is_soft_delete: false } }
    );

    const updatedUser = await Auth.findOne({
      where: { mobile_number: mobile, is_soft_delete: false },
    });

    return res.status(200).json({
      message: "OTP sent successfully",
      result: updatedUser,
    });
  } catch (error) {
    console.error("Error logging in user:", error);
    return res.status(500).json({
      message: "Error logging in user",
      error: error.message,
    });
  }
};
function generateRandomString() {
  const characters = "0123456789"; // Only numbers (0-9)
  let result = "";
  for (let i = 0; i < 4; i++) {
    // Length of the string will be 4
    const randomIndex = Math.floor(Math.random() * characters.length);
    result += characters[randomIndex];
  }
  return result;
}

const verifyOtp2factor = async (req, res) => {
  const { mobile_number, otp_input, fcm_token, device_type } = req.body;

  try {
    const user = await Auth.findOne({ where: { mobile_number, is_soft_delete: false } });
    const unique = generateRandomString();

    if (!user) {
      return res.status(404).json({ message: "User not found" });
    }

    // Hardcoded mobile number bypass for OTP
    if (
      mobile_number == 9988776655 ||
      mobile_number == 9978895047 ||
      mobile_number == 9999888811 ||
      mobile_number == 9999888800
    ) {
      //console.log("Inside Side IF 2");
      if (user?.otp == otp_input) {
        const token = jwt.sign(
          {
            id: user.id,
            unique_code: unique,
            role: user.role,
          },
          "riko_talk!!!!##$$@##@#",
          { expiresIn: "365d" }
        );

        const roomID = `${user.id}-${Date.now()}`;
        const payload = {
          app_id: appID,
          room_id: roomID,
          user_id: user.id,
          privilege: {
            1: 1,
            2: 1,
          },
        };

        const roomToken = generateToken04(
          appID,
          user.id,
          serverSecret,
          3600,
          payload
        );

        // Update user verification and token
        const [updated] = await Auth.update(
          {
            isVerified: true,
            token: token,
            otp_session_id: null,
            unique_code: unique,
            fcm_token: fcm_token,
            device_type: device_type,
          },
          { where: { id: user?.id, is_soft_delete: false } }
        );

        if (updated) {
          const updatedUser = await Auth.findOne({ where: { mobile_number, is_soft_delete: false } });

          let listenerProfile = null;
          if (updatedUser.role === "listener") {
            listenerProfile = await ListenerProfile.findOne({
              where: { listenerId: updatedUser.id },
            });
          }
          //console.log("Inside Side IF 1");
          return res.status(200).json({
            isverified: true,
            message: "Verified successfully",
            roomToken,
            user: {
              ...updatedUser.toJSON(), // Spread user data into the object
              display_image: listenerProfile
                ? listenerProfile.display_image
                : null, // Add display_image field
              display_name: listenerProfile
                ? listenerProfile.display_name
                : null,
            },
          });
        } else {
          return res.status(500).json({
            message: "Failed to update user data",
          });
        }
      }
    }

    //console.log("Out Side IF");
    if (!user || !user.otp_session_id) {
      return res.status(404).json({ message: "User or OTP session not found" });
    }

    const apiKey = "c381bda3-7b3e-11ef-8b17-0200cd936042";
    const url = `https://2factor.in/API/V1/${apiKey}/SMS/VERIFY/${user.otp_session_id}/${otp_input}`;

    const response = await axios.get(url);

    if (response.data.Status === "Success") {
      const token = jwt.sign(
        {
          id: user.id,
          unique_code: unique,
          role: user.role,
        },
        "riko_talk!!!!##$$@##@#",
        { expiresIn: "365d" }
      );

      const roomID = `${user.id}-${Date.now()}`;
      const payload = {
        app_id: appID,
        room_id: roomID,
        user_id: user.id,
        privilege: {
          1: 1,
          2: 1,
        },
      };

      const roomToken = generateToken04(
        appID,
        user.id,
        serverSecret,
        3600,
        payload
      );

      // Update user verification and token
      const [updated] = await Auth.update(
        {
          isVerified: true,
          token: token,
          otp_session_id: null,
          unique_code: unique,
          fcm_token: fcm_token,
        },
        { where: { id: user?.id, is_soft_delete: false } }
      );

      if (updated) {
        const updatedUser = await Auth.findOne({ where: { mobile_number, is_soft_delete: false } });

        let listenerProfile = null;
        if (updatedUser.role === "listener") {
          listenerProfile = await ListenerProfile.findOne({
            where: { listenerId: updatedUser.id },
          });
        }

        return res.status(200).json({
          isverified: true,
          message: "Verified successfully",
          roomToken,
          user: {
            ...updatedUser.toJSON(), // Spread user data into the object
            display_image: listenerProfile
              ? listenerProfile.display_image
              : null,
            display_name: listenerProfile ? listenerProfile.display_name : null,
          },
        });
      } else {
        return res.status(500).json({
          message: "Failed to update user data",
        });
      }
    } else {
      return res.status(400).json({
        isverified: false,
        message: "Invalid OTP",
      });
    }
  } catch (error) {
    console.error("Error verifying OTP:", error);
    return res.status(500).json({
      message: "Error verifying OTP",
      error: error.message,
    });
  }
};

const ProfilesData = async (req, res) => {
  const userId = req.params.id;

  try {
    const user = await Database.user.findOne({
      where: { id: userId },
    });

    if (!user) {
      return res.status(404).json({ message: "User  not found" });
    }

    if (user.role === "listener") {
      const listenerProfile = await Database.listenerProfile.findOne({
        where: { listenerId: userId },
        attributes: [
          "id",
          "listenerId",
          "nick_name",
          "voice_charge",
          "video_charge",
          "chat_charge",
          "display_name",
          "display_image",
          "topic",
          "service",
          "createdAt",
          "updatedAt",
        ],
      });

      if (!listenerProfile) {
        return res.status(404).json({ message: "Listener profile not found" });
      }

      const profileData = listenerProfile.toJSON();
      try {
        profileData.topic = JSON.parse(profileData.topic);
      } catch (err) {
        console.warn("Failed to parse topic:", profileData.topic);
        profileData.topic = [];
      }

      try {
        profileData.service = JSON.parse(profileData.service);
      } catch (err) {
        console.warn("Failed to parse service:", profileData.service);
        profileData.service = [];
      }

      // Include the additional fields for listener
      return res.status(200).json({
        message: "Profile found",
        profile: {
          id: profileData.id,
          listenerId: profileData.listenerId,
          nick_name: profileData.nick_name,
          display_name: profileData.display_name,
          display_image: profileData.display_image,
          voice_charge: profileData.voice_charge,
          video_charge: profileData.video_charge,
          chat_charge: profileData.chat_charge,
          topic: profileData.topic,
          service: profileData.service,
          createdAt: profileData.createdAt,
          updatedAt: profileData.updatedAt,
          is_video_call_option: user.is_video_call_option, // Add this field
          is_audio_call_option: user.is_audio_call_option, // Add this field
          is_chat_option: user.is_chat_option, // Add this field
          is_online: user.is_online,
          is_session_running: user.is_session_running, // Add this field
          last_seen: user.last_seen,
        },
      });
    } else {
      // Fetch data for non-listener profiles
      const profile = await Database.user.findOne({
        where: { id: userId },
        attributes: [
          "id",
          "fullName",
          "user_image",
          "is_video_call_option",
          "is_audio_call_option",
          "is_chat_option",
          "is_session_running",
          "createdAt",
          "updatedAt",
          "is_online",
          "last_seen",
        ],
      });

      if (!profile) {
        return res.status(404).json({ message: "Profile not found" });
      }

      const profileData = profile.toJSON();

      // Modify profile data for non-listener user
      profileData.userId = profileData.id;
      profileData.nick_name = "";
      profileData.display_name = profileData.fullName;
      profileData.display_image = "";
      profileData.chat_charge = profileData.chat_charge || 0; // Ensure chat_charge is defined
      profileData.voice_charge = profileData.voice_charge || 0; // Ensure voice_charge is defined
      profileData.video_charge = profileData.video_charge || 0; // Ensure video_charge is defined

      delete profileData.fullName;

      // Include the additional fields for non-listener
      profileData.is_video_call_option = profile.is_video_call_option; // Add this field
      profileData.is_audio_call_option = profile.is_audio_call_option; // Add this field
      profileData.is_chat_option = profile.is_chat_option; // Add this field
      profileData.is_online = profile.is_online; // Add this field
      profileData.is_session_running = profile.is_session_running;
      profileData.last_seen = profile.last_seen;
      // Send the response with non-listener profile data
      return res.status(200).send({
        message: "Profile found",
        profile: profileData,
      });
    }
  } catch (error) {
    console.error("Error fetching profile:", error);
    return res.status(500).json({
      message: "Internal server error",
    });
  }
};

const logout = async (req, res) => {
  const id = req.body.id;
  try {
    const user = await Auth.findOne({ where: { id: id } });
    if (!user) {
      return res.status(409).json({
        message: "User does not exist",
      });
    } else {
      await Auth.update(
        {
          isVerified: false,
          token: null,
          is_online: false,
          is_video_call_option: false,
          is_chat_option: false,
          is_audio_call_option: false,
          fcm_token: null,
        },
        { where: { id: user?.id } }
      );
      return res.status(200).json({
        message: "logout successfully",
      });
    }
  } catch (error) {
    console.error("logout error:", error);
    return res.status(500).json({
      message: "Internal server error",
      error: error,
    });
  }
};
const deleteProfile = async (req, res) => {
  try {
    const { id } = req.body;
    const user = await Auth.update(
      { isActivate: false, deactivateDate: new Date() },
      { where: { id: id } }
    );
    return res.status(200).json({
      message: "account deactivated",
      user: user,
    });
  } catch (error) {
    console.error("deleting error:", error);
    return res.status(500).json({
      message: "Internal server error",
      error: error,
    });
  }
};
const resendOtp = async (req, res) => {
  const mobile = req.body.mobile_number;

  try {
    const user = await Auth.findOne({ where: { mobile_number: mobile, is_soft_delete: false } });

    if (!user) {
      return res.status(409).json({
        message: "User not exists",
      });
    }
    const otpResponse = await sendOtp(mobile);
    await Auth.update(
      { otp_session_id: otpResponse.Details },
      { where: { mobile_number: mobile, is_soft_delete: false } }
    );

    const updatedUser = await Auth.findOne({
      where: { mobile_number: mobile, is_soft_delete: false },
    });

    return res.status(200).json({
      message: "OTP resent successfully",
      result: updatedUser,
    });
  } catch (error) {
    console.error("Error resending OTP:", error);
    return res.status(500).json({
      message: "Error resending OTP",
      error: error.message,
    });
  }
};

const sendOtp = async (phoneNumber) => {
  const apiKey = "c381bda3-7b3e-11ef-8b17-0200cd936042";
  const url = `https://2factor.in/API/V1/${apiKey}/SMS/${phoneNumber}/AUTOGEN3/otp - template`;

  try {
    const response = await axios.get(url);

    if (response.data.Status === "Success") {
      return response.data;
    } else {
      throw new Error("OTP sending failed");
    }
  } catch (error) {
    console.error("Error:", error.message);
    throw new Error("Failed to send OTP");
  }
};

// const recentUsersList = async (req, res) => {
//   try {
//     const recentUsers = await Auth.findAll({
//       where: { role: "user" },
//       order: [["createdAt", "DESC"]],
//       limit: 10,
//     });

//     res.status(200).send({
//       message: "recent users list",
//       recentUsersList: recentUsers,
//     });
//   } catch (error) {
//     return res.status(500).json({
//       message: "Error fetching recent users list",
//       error: error.message,
//     });
//   }
// };
const recentUsersList = async (socket) => {
  try {
    const recentUsers = await Auth.findAll({
      where: { role: "user", isVerified: true, is_soft_delete: false },
      order: [["createdAt", "DESC"]],
      limit: 10,
    });

    socket.emit("recentUsersList", {
      message: "recent users list",
      recentUsersList: recentUsers,
    });
  } catch (error) {
    socket.emit("error", {
      message: "Error fetching recent users list",
      error: error.message,
    });
  }
};

const accountFreeze = async (req, res) => {
  const id = req.body.id;
  try {
    const user = await Auth.findOne({ where: { id: id } });

    if (!user) {
      return res.status(409).json({
        message: "User does not exist",
      });
    }

    const newStatus = !user.account_freeze;
    await Auth.update(
      { account_freeze: newStatus },
      { where: { id: user.id } }
    );

    return res.status(200).json({
      message: `Account freeze status updated to ${newStatus}`,
    });
  } catch (error) {
    console.error("Error toggling account freeze status:", error);
    return res.status(500).json({
      message: "Internal server error",
      error: error,
    });
  }
};
const blockData = async (req, res) => {
  try {
    const { userId, listenerId } = req.query;
    const userBlock = await UserBlock.findOne({
      where: { userId: userId, listenerId: listenerId },
    });
    const listenerBlock = await ListenerBlock.findOne({
      where: { userId: userId, listenerId: listenerId },
    });
    if (userBlock || listenerBlock) {
      return res.status(200).json({
        message: "block candidate",
        isBlock: true,
      });
    } else {
      return res.status(200).json({
        message: "block candidate",
        isBlock: false,
      });
    }
  } catch (error) {
    console.error("Error fetching block status:", error);
    return res.status(500).json({
      message: "Internal server error",
      error: error,
    });
  }
};
const walletFreeze = async (req, res) => {
  const id = req.body.id;
  try {
    const user = await Auth.findOne({ where: { id: id } });

    if (!user) {
      return res.status(409).json({
        message: "User does not exist",
      });
    }

    const newStatus = !user.wallet_freeze;
    await Auth.update({ wallet_freeze: newStatus }, { where: { id: user.id } });

    return res.status(200).json({
      message: `Wallet freeze status updated to ${newStatus}`,
    });
  } catch (error) {
    console.error("Error toggling Wallet freeze status:", error);
    return res.status(500).json({
      message: "Internal server error",
      error: error,
    });
  }
};
const userList = async (req, res) => {
  try {
    const {
      page = 1,
      pageSize = "10",
      searchParams,
      fromDate,
      toDate,
      archived,
    } = req.query;
    const parsedPage = parseInt(page, 10);
    const size = pageSize === "all" ? null : parseInt(pageSize, 10);
    const offset = size ? (parsedPage - 1) * size : null;

    const whereClause = {
      role: "user",
      is_soft_delete: archived === "true" ? true : false,
    };

    if (searchParams) {
      const term = `%${searchParams.toLowerCase()}%`;
      whereClause[Op.or] = [
        Sequelize.where(Sequelize.fn("LOWER", Sequelize.col("fullName")), {
          [Op.like]: term,
        }),
        Sequelize.where(Sequelize.fn("LOWER", Sequelize.col("mobile_number")), {
          [Op.like]: term,
        }),
      ];
    }

    if (fromDate && toDate) {
      const start = new Date(fromDate);
      start.setHours(0, 0, 0, 0);
      const end = new Date(toDate);
      end.setHours(23, 59, 59, 999);
      whereClause.createdAt = { [Op.between]: [start, end] };
    }

    const queryOptions = {
      where: whereClause,
      order: [["createdAt", "DESC"]],
      ...(size && { limit: size, offset }),
    };

    const { count, rows } = await Auth.findAndCountAll(queryOptions);

    const userIds = rows.map((u) => u.id);
    const wallets = await Wallet.findAll({
      where: { user_id: { [Op.in]: userIds } },
    });

    const usersWithBalance = rows.map((user) => {
      const wallet = wallets.find((w) => w.user_id === user.id);
      return {
        ...user.toJSON(),
        balance: wallet ? wallet.balance : "0.00",
      };
    });

    return res.status(200).json({
      message: "User list fetched successfully",
      data: {
        pagination: size
          ? {
            currentPage: parsedPage,
            pageSize: size,
            totalRecords: count,
            totalPages: Math.ceil(count / size),
          }
          : null,
        users: usersWithBalance,
      },
    });
  } catch (error) {
    console.error("Error fetching user list:", error);
    return res.status(500).json({
      message: "Internal server error",
      error: error.message,
    });
  }
};

const recentUserList = async (req, res) => {
  try {
    const loggedInUser = req.user;
    const page = parseInt(req.query.page) || 1;
    const pageSize = parseInt(req.query.pageSize) || 10;
    const offset = (page - 1) * pageSize;
    const searchParams = req.query.searchParams || null;
    const selectedDate = req.query.date || null;
    const listenerId = req.query.listenerId || null;

    const whereClause = { role: "user" };

    if (searchParams) {
      whereClause[Op.and] = [
        Sequelize.where(
          Sequelize.fn("LOWER", Sequelize.col("fullName")),
          "LIKE",
          `%${searchParams.toLowerCase()}%`
        ),
      ];
    }

    if (selectedDate) {
      const dateStart = new Date(selectedDate);
      dateStart.setHours(0, 0, 0, 0);
      const dateEnd = new Date(selectedDate);
      dateEnd.setHours(23, 59, 59, 999);

      whereClause.createdAt = {
        [Op.between]: [dateStart, dateEnd],
      };
    }

    const { count: totalRecords, rows: users } = await Auth.findAndCountAll({
      where: whereClause,
      limit: pageSize,
      offset,
      order: [["updatedAt", "DESC"]],
    });

    const userIds = users.map((user) => user.id);

    const [listenerBlocks, userNames, favoriteUsers, mutedUsers] =
      await Promise.all([
        listenerId
          ? ListenerBlock.findAll({
            where: {
              userId: { [Op.in]: userIds },
              listenerId,
            },
          })
          : Promise.resolve([]),
        listenerId
          ? userName.findAll({
            where: {
              listenerId: listenerId,
              userId: { [Op.in]: userIds },
            },
            raw: true,
          })
          : Promise.resolve([]),
        listenerId
          ? FavoriteUsers.findAll({
            where: {
              listenerId: listenerId,
              userId: { [Op.in]: userIds },
            },
            attributes: ["userId"],
            raw: true,
          })
          : Promise.resolve([]),
        listenerId
          ? MutedUser.findAll({
            where: {
              listenerId: listenerId,
              userId: { [Op.in]: userIds },
            },
            attributes: ["userId"],
            raw: true,
          })
          : Promise.resolve([]),
      ]);

    // Create sets for quick lookup
    const favoriteUserSet = new Set(
      favoriteUsers.map((f) => String(f.userId))
    );
    const mutedUserSet = new Set(mutedUsers.map((m) => String(m.userId)));

    const usersWithDetails = users.map((user) => {
      const nick = listenerId
        ? userNames.find(
          (n) =>
            String(n.listenerId) === String(listenerId) &&
            String(n.userId) === String(user.id)
        )
        : null;

      const isOnline = user.is_online;

      let displayName = nick && nick.name ? nick.name : "Anonymous";
      if (loggedInUser.role == "admin") {
        displayName = user.fullName;
      }

      const displayImage = nick && nick.image ? nick.image : "";

      const isFavourite = listenerId
        ? favoriteUserSet.has(String(user.id)) ? true : false
        : false;
      const isMuted = listenerId ? mutedUserSet.has(String(user.id)) : false;

      return {
        id: user.id,
        user_image: displayImage,
        fullName: displayName,
        is_video_call_option: user.is_video_call_option,
        is_audio_call_option: user.is_audio_call_option,
        is_chat_option: user.is_chat_option,
        isActivate: user.isActivate,
        is_session_running: user.is_session_running,
        is_online: user.is_online,
        isFavourite: isFavourite,
        isMuted: isMuted,
      };
    });

    const totalPages = Math.ceil(totalRecords / pageSize);

    return res.status(200).json({
      message: "User list fetched successfully",
      data: {
        pagination: {
          currentPage: page,
          pageSize,
          totalRecords,
          totalPages,
        },
        users: usersWithDetails,
      },
    });
  } catch (error) {
    console.error("Error fetching user list:", error);
    return res.status(500).json({
      message: "Internal server error",
      error: error.message,
    });
  }
};

const newUserList = async (req, res) => {
  try {
    const loggedInUser = req.user;
    const page = parseInt(req.query.page) || 1;
    const pageSize = parseInt(req.query.pageSize) || 10;
    const offset = (page - 1) * pageSize;
    const searchParams = req.query.searchParams || null;
    const selectedDate = req.query.date || null;
    const listenerId = req.query.listenerId || null;

    const whereClause = { role: "user" };

    if (searchParams) {
      whereClause[Op.and] = [
        Sequelize.where(
          Sequelize.fn("LOWER", Sequelize.col("fullName")),
          "LIKE",
          `%${searchParams.toLowerCase()}%`
        ),
      ];
    }

    if (selectedDate) {
      const dateStart = new Date(selectedDate);
      dateStart.setHours(0, 0, 0, 0);
      const dateEnd = new Date(selectedDate);
      dateEnd.setHours(23, 59, 59, 999);

      whereClause.createdAt = {
        [Op.between]: [dateStart, dateEnd],
      };
    }

    const { count: totalRecords, rows: users } = await Auth.findAndCountAll({
      where: whereClause,
      limit: pageSize,
      offset,
      order: [["createdAt", "DESC"]],
    });

    const userIds = users.map((user) => user.id);

    const [listenerBlocks, userNames, favoriteUsers, mutedUsers] =
      await Promise.all([
        listenerId
          ? ListenerBlock.findAll({
            where: {
              userId: { [Op.in]: userIds },
              listenerId,
            },
          })
          : Promise.resolve([]),
        listenerId
          ? userName.findAll({
            where: {
              listenerId: listenerId,
              userId: { [Op.in]: userIds },
            },
            raw: true,
          })
          : Promise.resolve([]),
        listenerId
          ? FavoriteUsers.findAll({
            where: {
              listenerId: listenerId,
              userId: { [Op.in]: userIds },
            },
            attributes: ["userId"],
            raw: true,
          })
          : Promise.resolve([]),
        listenerId
          ? MutedUser.findAll({
            where: {
              listenerId: listenerId,
              userId: { [Op.in]: userIds },
            },
            attributes: ["userId"],
            raw: true,
          })
          : Promise.resolve([]),
      ]);

    // Create sets for quick lookup
    const favoriteUserSet = new Set(
      favoriteUsers.map((f) => String(f.userId))
    );
    const mutedUserSet = new Set(mutedUsers.map((m) => String(m.userId)));

    const usersWithDetails = users.map((user) => {
      const nick = listenerId
        ? userNames.find(
          (n) =>
            String(n.listenerId) === String(listenerId) &&
            String(n.userId) === String(user.id)
        )
        : null;

      const isOnline = user.is_online;

      let displayName = nick && nick.name ? nick.name : "Anonymous";
      const displayImage = nick && nick.image ? nick.image : "";

      const isFavourite = listenerId
        ? favoriteUserSet.has(String(user.id)) ? true : false
        : false;
      const isMuted = listenerId ? mutedUserSet.has(String(user.id)) : false;

      return {
        id: user.id,
        user_image: displayImage,
        fullName: displayName,
        is_video_call_option: user.is_video_call_option,
        is_audio_call_option: user.is_audio_call_option,
        is_chat_option: user.is_chat_option,
        isActivate: user.isActivate,
        is_session_running: user.is_session_running,
        is_online: user.is_online,
        isFavourite: isFavourite,
        isMuted: isMuted,
      };
    });

    const totalPages = Math.ceil(totalRecords / pageSize);

    return res.status(200).json({
      message: "New user list fetched successfully",
      data: {
        pagination: {
          currentPage: page,
          pageSize,
          totalRecords,
          totalPages,
        },
        users: usersWithDetails,
      },
    });
  } catch (error) {
    console.error("Error fetching user list:", error);
    return res.status(500).json({
      message: "Internal server error",
      error: error.message,
    });
  }
};



const activeUserList = async (req, res) => {
  try {
    const page = parseInt(req.query.page) || 1;
    const pageSize =
      req.query.pageSize && req.query.pageSize !== "all"
        ? parseInt(req.query.pageSize)
        : null; // null means "all"
    const searchParams = req.query.searchParams || null;
    const fromDate = req.query.fromDate || null;
    const toDate = req.query.toDate || null;

    const whereClause = { role: "user" };

    if (searchParams) {
      whereClause[Op.and] = [
        Sequelize.where(
          Sequelize.fn("LOWER", Sequelize.col("fullName")),
          "LIKE",
          `%${searchParams.toLowerCase()}%`
        ),
      ];
    }

    if (fromDate || toDate) {
      const dateFilter = {};
      if (fromDate) {
        const start = new Date(fromDate);
        start.setHours(0, 0, 0, 0);
        dateFilter[Op.gte] = start;
      }
      if (toDate) {
        const end = new Date(toDate);
        end.setHours(23, 59, 59, 999);
        dateFilter[Op.lte] = end;
      }
      whereClause.createdAt = dateFilter;
    }

    // Fetch all users
    const { count: totalUsers, rows: users } = await Auth.findAndCountAll({
      where: whereClause,
    });

    const recharges = await userRecharge.findAll({
      where: { status: "success" },
    });
    const gifts = await Gift.findAll({ where: { status: "success" } });
    const wallets = await Wallet.findAll();

    // Filter active users (within 30 days of registration)
    const activeUsers = users.filter((user) => {
      const registrationDate = new Date(user.createdAt);
      const rechargeEndDate = new Date(registrationDate);
      rechargeEndDate.setDate(rechargeEndDate.getDate() + 30);

      return recharges.some((recharge) => {
        const rechargeDate = new Date(recharge.transaction_date);
        return (
          recharge.user_id === user.id &&
          rechargeDate >= registrationDate &&
          rechargeDate <= rechargeEndDate
        );
      });
    });

    // Map with extra details
    const usersWithDetails = activeUsers.map((user) => {
      const wallet = wallets.find((w) => w.user_id === user.id);
      const totalRechargeAmount = recharges
        .filter((recharge) => recharge.user_id === user.id)
        .reduce((sum, recharge) => sum + parseFloat(recharge.amount), 0);
      const totalGiftAmount = gifts
        .filter((gift) => gift.user_id === user.id)
        .reduce((sum, gift) => sum + parseFloat(gift.amount), 0);

      return {
        ...user.toJSON(),
        balance: wallet ? wallet.balance : "0.00",
        totalRechargeAmount: totalRechargeAmount.toFixed(2),
        totalGiftAmount: totalGiftAmount.toFixed(2),
      };
    });

    // Sort by createdAt desc
    const sortedUsers = usersWithDetails.sort(
      (a, b) => new Date(b.createdAt) - new Date(a.createdAt)
    );

    // ✅ Pagination logic
    const paginatedUsers = pageSize
      ? sortedUsers.slice((page - 1) * pageSize, page * pageSize)
      : sortedUsers; // return all if pageSize is null ("all")

    const response = {
      pagination: {
        currentPage: page,
        pageSize: pageSize || "all",
        totalRecords: sortedUsers.length,
        totalPages: pageSize ? Math.ceil(sortedUsers.length / pageSize) : 1,
      },
      users: paginatedUsers,
    };

    return res.status(200).json({
      message: "Active user list fetched successfully",
      data: response,
    });
  } catch (error) {
    console.error("Error fetching user list:", error);
    return res.status(500).json({
      message: "Internal server error",
      error: error.message,
    });
  }
};

const userStatus = async (req, res) => {
  try {
    const id = req.query.id;
    const user = await Auth.findOne({ where: { id: id } });
    if (user) {
      res.status(200).send({
        message: "user status details",
        status: {
          fullName: user?.fullName,
          id: user?.id,
          role: user?.role,
          is_new_listener: user?.is_new_listener,
        },
      });
    } else {
      res.status(404).send({ message: "User not found" });
    }
  } catch (error) {
    console.error("Error fetching user details:", error);
    return res.status(500).json({
      message: "Internal server error",
      error: error.message,
    });
  }
};
const deleteListener = async (req, res) => {
  const { id } = req.user;
  const user = await Auth.findOne({ where: { id, is_soft_delete: false } });
  if (!user) {
    return res.status(404).json({ flag: false, message: "User not found" });
  }
  await Auth.update({ is_soft_delete: true }, { where: { id } });
  return res.status(200).json({ flag: true, message: "User deleted successfully" });


  // const t = await sequelize.transaction();
  // try {
  //   const { id } = req.user;
  //   // console.log("req.user:", req.user);
  //   // const id = "301a9b3592f7365b44de8395e36848";

  //   // Find the user
  //   const user = await Auth.findOne({ where: { id }, transaction: t });
  //   if (!user) {
  //     await t.rollback();
  //     return res.status(404).json({ flag: false, message: "User not found" });
  //   }

  //   await Inbox.destroy({ where: { owner_id: id }, transaction: t });
  //   await Inbox.destroy({ where: { peer_id: id }, transaction: t });

  //   // Delete related records using same transaction
  //   await ListenerProfile.destroy({
  //     where: { listenerId: id },
  //     transaction: t,
  //   });
  //   await listenerWallet.destroy({
  //     where: { listener_id: id },
  //     transaction: t,
  //   });
  //   await listenerActivities.destroy({
  //     where: { listenerId: id },
  //     transaction: t,
  //   });
  //   await Leave.destroy({ where: { listenerId: id }, transaction: t });
  //   await userName.destroy({ where: { listenerId: id }, transaction: t });
  //   await Form.destroy({ where: { email: user.email }, transaction: t });
  //   await FavoriteUsers.destroy({ where: { listenerId: id }, transaction: t });
  //   // Finally, delete the user
  //   await Auth.destroy({ where: { id }, transaction: t });

  //   // Commit transaction if everything succeeded
  //   await t.commit();

  //   return res.status(200).json({
  //     flag: true,
  //     message: "User and related data deleted successfully",
  //   });
  // } catch (error) {
  //   // Rollback if any operation fails
  //   await t.rollback();
  //   console.error("Error removing listener details:", error);
  //   return res.status(500).json({
  //     flag: false,
  //     message: "Internal server error",
  //     error: error.message,
  //   });
  // }
};

const deleteUser = async (req, res) => {
  const { id } = req.user;
  const user = await Auth.findOne({ where: { id: id, is_soft_delete: false } });
  if (!user) {
    return res.status(404).json({ flag: false, message: "User not found" });
  }
  await Auth.update({ is_soft_delete: true }, { where: { id } });
  return res.status(200).json({ flag: true, message: "User deleted successfully" });

  // const t = await sequelize.transaction(); // start transaction
  // try {
  //   const { id } = req.user;
  //   // const id = "21b8f99e1decd266d8b74441238511";

  //   // Find the user inside transaction
  //   const user = await Auth.findOne({ where: { id }, transaction: t });

  //   if (!user) {
  //     await t.rollback();
  //     return res.status(404).json({
  //       flag: false,
  //       message: "User not found",
  //     });
  //   }

  //   await Inbox.destroy({ where: { owner_id: id }, transaction: t });
  //   await Inbox.destroy({ where: { peer_id: id }, transaction: t });
  //   // Delete related wallet record
  //   await Wallet.destroy({ where: { user_id: id }, transaction: t });
  //   await FavoriteUsers.destroy({ where: { userId: id }, transaction: t });

  //   // Delete user record
  //   await Auth.destroy({ where: { id }, transaction: t });

  //   // Commit transaction if all succeed
  //   await t.commit();

  //   return res.status(200).json({
  //     flag: true,
  //     message: "User and related data deleted successfully",
  //   });
  // } catch (error) {
  //   // Rollback on any error
  //   await t.rollback();
  //   console.error("Error removing user details:", error);
  //   return res.status(500).json({
  //     flag: false,
  //     message: "Internal server error",
  //     error: error.message,
  //   });
  // }
};

// const hardDeleteUser = async (req, res) => {

//   try {
//     // move record from user table to archivedUser table
//     const { id } = req.body;
//     const user = await Auth.findOne({ where: { id } });
//     if (!user) {
//       return res.status(404).json({ flag: false, message: "User not found" });
//     }

//     // clone whole user record to archivedUser table
//     const archivedUser = await user.toJSON();
//     archivedUser.userId = user.id;
//     await ArchivedUser.create(archivedUser);
//     await Auth.destroy({ where: { id } });
//     return res.status(200).json({ flag: true, message: "User hard deleted successfully" });

//   } catch (error) {
//     console.error("Error hard deleting user:", error);
//     return res.status(500).json({
//       message: "Internal server error",
//       error: error.message,
//     });
//   }
// }

const softDeleteUser = async (req, res) => {
  const { id, status, mobile_number } = req.body;

  if (status === true) {
    const user = await Auth.update({ is_soft_delete: true }, { where: { id } });
    return res.status(200).json({ flag: true, message: "User deleted successfully" });
  } else {
    // please check user with same mobile number again create new user
    const user = await Auth.findOne({ where: { mobile_number: mobile_number, is_soft_delete: false } });
    if (user) {
      return res.status(404).json({ flag: false, message: "User has created account with same mobile number" });
    }
    await Auth.update({ is_soft_delete: false }, { where: { id } });
    return res.status(200).json({ flag: true, message: "User added back in system" });
  }
};

const softDeleteListener = async (req, res) => {
  try {
    const { id, status, mobile_number } = req.body;
    if (status === true) {
      const listener = await Auth.update(
        { is_soft_delete: true },
        { where: { id: id } }
      );
      res.status(200).send({
        message: "listener add back in system ",
        listener: listener,
      });
    }
    if (status === false) {
      // please check listener with same mobile number again create new listener
      const listener = await Auth.findOne({ where: { mobile_number: mobile_number, is_soft_delete: false } });
      if (listener) {
        return res.status(404).json({ flag: false, message: "Listener has created account with same mobile number" });
      }
      await Auth.update(
        { is_soft_delete: false },
        { where: { id: id } }
      );
      res.status(200).send({
        message: "temporary listener remove from system",
        listener: listener,
      });
    }
  } catch (error) {
    console.error("Error removing listener details:", error);
    return res.status(500).json({
      message: "Internal server error",
      error: error.message,
    });
  }
};

//admin//
const userProfileDetails = async (req, res) => {
  try {
    const loggedUser = req.user;
    const { id } = req.query;

    let user = await Auth.findOne({ where: { id } });

    const wallet = await Wallet.findOne({ where: { user_id: id } });
    const wallet_balance = wallet
      ? parseFloat(wallet.balance).toFixed(2)
      : "0.00";

    const gifts = await Gift.findAll({ where: { user_id: id } });
    const recharges = await Recharge.findAll({
      where: { user_id: id, status: "success" },
    });

    // ✅ Sum gift and recharge amounts
    const total_gift_amount = gifts.reduce(
      (sum, item) => sum + (parseFloat(item.gift_amount) || 0),
      0
    );
    const total_recharge_amount = recharges.reduce(
      (sum, item) => sum + (parseFloat(item.recharge_amount) || 0),
      0
    );
    const total_spend_amount = parseFloat(
      (total_gift_amount + total_recharge_amount).toFixed(2)
    );

    // ✅ If user role is 'user', calculate session spend (user_id)
    let total_chat_amount = 0;
    let total_video_amount = 0;
    let total_voice_amount = 0;

    const sessions = await Session.findAll({ where: { user_id: id } });

    sessions.forEach((session) => {
      const amount = parseFloat(session.amount_deducted) || 0;
      switch (session.type) {
        case "chat":
          total_chat_amount += amount;
          break;
        case "video":
          total_video_amount += amount;
          break;
        case "call":
          total_voice_amount += amount;
          break;
      }
    });

    // ✅ If listener, calculate total_duration from listener_id
    let listener_total_duration = "00 minutes";

    // Prefer a nickname (user_names table) scoped to this listener when available
    let senderName = "Anonymous",
      senderImage = "";
    let isBlockedByListener = false;
    let isMutedByListener = false;
    let isBlockedByUser = false;
    let isMutedByUser = false;
    let isFavorite = false;
    if (loggedUser.role === "listener") {
      // Batch fetch blocked users for the listener (listenerId blocks userId)
      const blockedUsers = await BlockedUser.findOne({
        where: {
          listenerId: loggedUser.id,
          userId: user.id,
        },
        attributes: ["userId"],
        raw: true, // Return plain objects for better performance
      });

      // Batch fetch muted users for the listener (listener mutes user)
      const mutedUsers = await MutedUser.findOne({
        where: {
          listenerId: loggedUser.id,
          userId: user.id,
        },
        attributes: ["userId"],
        raw: true,
      });

      const blockedByUsers = await BlockedListener.findOne({
        where: {
          userId: user.id,
          listenerId: loggedUser.id,
        },
        attributes: ["userId"],
        raw: true,
      });

      const mutedByUsers = await MutedListener.findOne({
        where: {
          userId: user.id,
          listenerId: loggedUser.id,
        },
        attributes: ["userId"],
        raw: true,
      });

      isBlockedByListener = blockedUsers ? true : false;
      isMutedByListener = mutedUsers ? true : false;
      isBlockedByUser = blockedByUsers ? true : false;
      isMutedByUser = mutedByUsers ? true : false;

      const nick = await userName.findOne({
        where: { listenerId: loggedUser.id, userId: user.id },
        raw: true,
      });
      if (nick && nick.name) senderName = nick.name;
      if (nick && nick.image) senderImage = nick.image;

      const favoriteUserSet = await FavoriteUsers.findOne({ where: { listenerId: loggedUser.id, userId: user.id } });

      isFavorite = favoriteUserSet ? true : false;
    }

    if (loggedUser.role === "listener") {
      user.fullName = senderName;
      user.user_image = senderImage;
    }



    return res.status(200).json({
      user,
      wallet_balance,
      total_spend_amount,
      isBlockedByListener,
      isMutedByListener,
      isBlockedByUser,
      isMutedByUser,
      total_chat_amount: parseFloat(total_chat_amount.toFixed(2)),
      total_video_amount: parseFloat(total_video_amount.toFixed(2)),
      total_voice_amount: parseFloat(total_voice_amount.toFixed(2)),
      listener_total_duration,
      isFavorite: isFavorite,
    });
  } catch (error) {
    console.error("Error fetching user details:", error);
    return res.status(500).json({
      message: "Internal server error",
      error: error.message,
    });
  }
};
const searchListener = async (req, res) => {
  try {
    const search = req.query.query;

    if (!search) {
      return res.status(400).json({
        success: false,
        message: "Search query is required",
      });
    }

    // 🔹 Find users with role = listener and match mobile_number
    const listenersByMobile = await Auth.findAll({
      where: {
        role: "listener",
        mobile_number: { [Op.like]: `%${search}%` },
      },
      attributes: ["id"],
    });

    // 🔹 Find display_name in listenerProfile
    const listenersByName = await ListenerProfile.findAll({
      where: {
        display_name: { [Op.like]: `%${search}%` },
      },
      attributes: ["listenerId", "display_name"],
    });

    // 🔹 Combine results manually
    const formatted = [];

    // From mobile search → need id only
    listenersByMobile.forEach((listener) => {
      formatted.push({
        id: listener.id,
        fullName: null, // no display_name from Auth table
      });
    });

    // From display_name search → need id + display_name
    listenersByName.forEach((listener) => {
      formatted.push({
        id: listener.listenerId,
        fullName: listener.display_name,
      });
    });

    return res.status(200).json({
      success: true,
      data: formatted,
    });
  } catch (error) {
    console.error("Error searching listeners:", error);
    return res.status(500).json({
      success: false,
      message: "Server error while searching listeners",
    });
  }
};
const searchUser = async (req, res) => {
  try {
    const search = req.query.query;

    if (!search) {
      return res.status(400).json({
        success: false,
        message: "Search query is required",
      });
    }

    const users = await Auth.findAll({
      where: {
        role: "user",
        [Op.or]: [
          { fullName: { [Op.like]: `%${search}%` } },
          { mobile_number: { [Op.like]: `%${search}%` } },
        ],
      },
      attributes: ["id", "fullName"],
    });

    return res.status(200).json({
      success: true,
      data: users,
    });
  } catch (error) {
    console.error("Error searching users:", error);
    return res.status(500).json({
      success: false,
      message: "Server error while searching users",
    });
  }
};
module.exports = {
  register,
  login,
  verification,
  logout,
  deleteProfile,
  resendOtp,
  login2Factor,
  verifyOtp2factor,
  recentUsersList,
  ProfilesData,
  accountFreeze,
  blockData,
  userList,
  activeUserList,
  recentUserList,
  newUserList,
  walletFreeze,
  userStatus,
  deleteListener,
  deleteUser,
  softDeleteListener,
  userProfileDetails,
  updateUser,
  searchListener,
  searchUser,
  //hardDeleteUser,
  softDeleteUser,
};
