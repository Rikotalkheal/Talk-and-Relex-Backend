const { log } = require("console");
const Database = require("../../../connections/connection");
const { uploadToS3, deleteS3File } = require("../../../helpers/amazons3");
const Auth = Database.user;
const Form = Database.form;
const ListenerProfile = Database.listenerProfile;
const Questions = Database.questions;
const sendEmail = require("../../../middlewares/email-sender/emailSender");

const listenerRequest = async (req, res) => {
  const userId = req.body.id;

  //console.log("listenerRequest called");

  try {
    const user = await Auth.findOne({ where: { id: userId } });

    if (!user) {
      return res.status(404).json({
        message: "User not found",
      });
    }

    // send email to user
    const emailSent = await sendEmail({
      to: user.email,
      subject: "Complete Your Listener Onboarding Form",
      text: `Dear Listener,

Please click the link below to access and complete your onboarding form:

https://talkandrelax.in/listerner-questions?userId=${userId}

Thank you,
Talk and Relax Team`,
    });

    if (!emailSent) {
      return res.status(500).json({
        message: "Failed to send onboarding email. Status not updated.",
      });
    }

    await Auth.update(
      { listener_request_status: "processing" },
      { where: { id: userId } }
    );

    return res.status(200).json({
      message: "User listener request status updated to pending",
    });
  } catch (error) {
    return res.status(500).json({
      message: "Error updating listener request status",
      error: error.message,
    });
  }
};
const storeListenerProfile = async (req, res) => {
  try {
    const {
      listenerId,
      display_name,
      gender,
      age,
      topic,
      service,
      about,
      call_availability_duration,
      dob,
      languages,
    } = req.body;
    const exist = await ListenerProfile.findOne({
      where: { listenerId: listenerId },
    });
    if (exist) {
      return res.status(400).send({
        message: "profile already exist",
      });
    } else {
      const profileImage = req?.files?.profileImage?.[0];
      const displayImage = req?.files?.displayImage?.[0];
      const adharFront = req?.files?.adharFront?.[0];
      const adharBack = req?.files?.adharBack?.[0];
      const panCard = req?.files?.pancard?.[0];

      if (
        !listenerId ||
        !display_name ||
        !gender ||
        !age ||
        !topic ||
        !service ||
        !about ||
        !call_availability_duration ||
        !dob ||
        !profileImage ||
        !displayImage ||
        !adharFront ||
        !adharBack ||
        !panCard ||
        !languages
      ) {
        return res.status(400).json({ message: "All fields are required." });
      }

      // Create unique file names using listenerId
      const profileImageName = `profiles/${listenerId}`;
      const displayImageName = `profiles/${listenerId}`;
      const adharFrontName = `proofs/${listenerId}_adharFront.${adharFront.mimetype.split("/")[1]
        }`;
      const adharBackName = `proofs/${listenerId}_adharBack.${adharBack.mimetype.split("/")[1]
        }`;
      const panCardName = `proofs/${listenerId}_pancard.${panCard.mimetype.split("/")[1]
        }`;

      // Upload files to S3 with custom names
      const profileImageUrl = await uploadToS3(
        profileImage,
        "profiles",
        profileImageName
      );
      const displayImageUrl = await uploadToS3(
        displayImage,
        "profiles",
        displayImageName
      );
      const adharFrontUrl = await uploadToS3(
        adharFront,
        "proofs",
        adharFrontName
      );
      const adharBackUrl = await uploadToS3(adharBack, "proofs", adharBackName);
      const panCardUrl = await uploadToS3(panCard, "proofs", panCardName);

      // Parse JSON strings to JSON format
      let parsedTopic, parsedService, parsedLanguages;
      try {
        parsedTopic = typeof topic === 'string' ? JSON.parse(topic) : topic;
        parsedService = typeof service === 'string' ? JSON.parse(service) : service;
        parsedLanguages = typeof languages === 'string' ? JSON.parse(languages) : languages;
      } catch (parseError) {
        return res.status(400).json({
          message: "Invalid JSON format for topic, service, or languages",
          error: parseError.message,
        });
      }

      // Store URLs in the database
      const newListenerProfile = await ListenerProfile.create({
        listenerId,
        display_name,
        gender,
        age: parseInt(age),
        topic: parsedTopic,
        service: parsedService,
        about,
        call_availability_duration,
        dob,
        image: profileImageUrl,
        display_image: displayImageUrl,
        adhar_front: adharFrontUrl,
        adhar_back: adharBackUrl,
        pancard: panCardUrl,
        voice_charge: 6,
        chat_charge: 6,
        video_charge: 15,
        languages: parsedLanguages,
      });

      // Update listener status
      await Auth.update(
        { listener_request_status: "documents in review" },
        { where: { id: listenerId } }
      );

      return res.status(201).json({
        message: "Listener profile created successfully.",
        profile: newListenerProfile,
      });
    }
  } catch (error) {
    return res.status(500).json({
      message: "Error storing listener profile.",
      error: error.message,
    });
  }
};

const updateListenerProfile = async (req, res) => {
  try {
    const {
      id,
      fullName,
      email,
      mobile_number,
      dob,
      gender,
      age,
      services,
      topics,
      availability,
      about,
      story,
      bank_name,
      account_number,
      ifsc_code,
      upi_id,
      languages,
    } = req.body;

    // Find the existing listener profile
    const listenerProfile = await ListenerProfile.findOne({ where: { listenerId: id } });
    const listener = await Auth.findOne({ where: { id: id } });

    if (!listenerProfile || !listener) {
      return res.status(404).json({ message: "Listener data not found" });
    }

    // Handle file uploads if new files are provided
    const profileImage = req?.files?.profileImage?.[0];
    const displayImage = req?.files?.displayImage?.[0];
    const adharFront = req?.files?.adharFront?.[0];
    const adharBack = req?.files?.adharBack?.[0];
    const panCard = req?.files?.pancard?.[0];

    // Delete old images if new ones are provided
    if (profileImage && listenerProfile.image) {
      await deleteS3File(listenerProfile.image); // Delete old profile image
    }
    if (displayImage && listenerProfile.display_image) {
      await deleteS3File(listenerProfile.display_image); // Delete old display image
    }
    if (adharFront && listenerProfile.adhar_front) {
      await deleteS3File(listenerProfile.adhar_front); // Delete old adhar front image
    }
    if (adharBack && listenerProfile.adhar_back) {
      await deleteS3File(listenerProfile.adhar_back); // Delete old adhar back image
    }
    if (panCard && listenerProfile.pancard) {
      await deleteS3File(listenerProfile.pancard); // Delete old pan card image
    }

    // Upload new images
    let profileImageUrl = profileImage ? await uploadToS3(profileImage, "profiles", `profiles/${id}`) : listenerProfile.image;
    let displayImageUrl = displayImage ? await uploadToS3(displayImage, "profiles", `profiles/${id}`) : listenerProfile.display_image;
    let adharFrontUrl = adharFront ? await uploadToS3(adharFront, "proofs", `proofs/${id}_adharFront.${adharFront.mimetype.split("/")[1]}`) : listenerProfile.adhar_front;
    let adharBackUrl = adharBack ? await uploadToS3(adharBack, "proofs", `proofs/${id}_adharBack.${adharBack.mimetype.split("/")[1]}`) : listenerProfile.adhar_back;
    let panCardUrl = panCard ? await uploadToS3(panCard, "proofs", `proofs/${id}_pancard.${panCard.mimetype.split("/")[1]}`) : listenerProfile.pancard;

    // Parse JSON strings to JSON format if provided
    let parsedTopic = topics;
    let parsedService = services;
    let parsedLanguages = languages;

    if (topics !== undefined && topics !== null) {
      try {
        parsedTopic = typeof topics === 'string' ? JSON.parse(topics) : topics;
      } catch (parseError) {
        return res.status(400).json({
          message: "Invalid JSON format for topics",
          error: parseError.message,
        });
      }
    }

    if (services !== undefined && services !== null) {
      try {
        parsedService = typeof services === 'string' ? JSON.parse(services) : services;
      } catch (parseError) {
        return res.status(400).json({
          message: "Invalid JSON format for services",
          error: parseError.message,
        });
      }
    }

    if (languages !== undefined && languages !== null) {
      try {
        parsedLanguages = typeof languages === 'string' ? JSON.parse(languages) : languages;
      } catch (parseError) {
        return res.status(400).json({
          message: "Invalid JSON format for languages",
          error: parseError.message,
        });
      }
    }

    // Build update object with only provided fields
    const updateData = {
      display_name: fullName,
      dob,
      gender,
      age: parseInt(age),
      call_availability_duration: availability,
      about,
      story,
      bank_name,
      account_number: account_number || null,
      ifsc_code,
      upi_id,
      display_image: displayImageUrl,
      image: profileImageUrl,
      adhar_front: adharFrontUrl,
      adhar_back: adharBackUrl,
      pancard: panCardUrl,
    };

    // Only include JSON fields if they were provided
    if (topics !== undefined && topics !== null) {
      updateData.topic = parsedTopic;
    }
    if (services !== undefined && services !== null) {
      updateData.service = parsedService;
    }
    if (languages !== undefined && languages !== null) {
      updateData.languages = parsedLanguages;
    }

    // Update listener profile with the new data
    await Auth.update({ mobile_number, email }, { where: { id: id } });
    await ListenerProfile.update(
      updateData,
      { where: { listenerId: id } }
    );

    return res.status(200).json({ message: "Listener profile updated successfully" });
  } catch (error) {
    console.error("Error updating listener profile:", error);
    return res.status(500).json({ message: "Internal server error", error: error.message });
  }
};

const submitForm = async (req, res) => {
  try {
    const {
      userId,
      fullName,
      gender,
      dob,
      mobile_number,
      email,
      audio,
      reference,
      answer1,
      answer2,
      answer3,
      answer4,
    } = req.body;

    const resumeFile = req?.files?.resume?.[0];
    if (!resumeFile || !audio) {
      return res
        .status(400)
        .json({ message: "Resume and audio are required." });
    }
    const exist = await Form.findOne({ where: { email: email } });

    if (exist) {
      return res.status(400).json({ message: "already apply from this email" });
    }
    const resumeUrl = await uploadToS3(resumeFile, "resumes");
    const matches = audio.match(/^data:(.+);base64,(.+)$/);
    if (!matches || matches.length !== 3) {
      return res.status(400).json({ message: "Invalid audio format." });
    }
    const audioBuffer = Buffer.from(matches[2], "base64");
    const audioMimeType = matches[1];
    const audioFile = {
      buffer: audioBuffer,
      originalname: `audio-message-${Date.now()}.webm`,
      mimetype: audioMimeType,
    };
    const audioUrl = await uploadToS3(audioFile, "audios");
    const questions = await Questions.findOne({
      where: { id: "b82d75e2-5e32-4f2f-820d-c59506302e63" },
    });

    const formData = {
      userId,
      fullName,
      gender,
      dob,
      mobile_number,
      email,
      audio: audioUrl,
      reference,
      resume: resumeUrl,
      question1: questions.question1,
      answer1,
      question2: questions.question2,
      answer2,
      question3: questions.question3,
      answer3,
      question4: questions.question4,
      answer4,
    };

    const newForm = await Form.create(formData);

    await Auth.update(
      { listener_request_status: "confirmation request" },
      { where: { id: userId } }
    );

    return res.status(201).json({
      message: "Form submitted successfully",
      form: newForm,
    });
  } catch (error) {
    return res.status(500).json({
      message: "Error submitting form",
      error: error.message,
    });
  }
};
const updateCharges = async (req, res) => {
  try {
    const { id, updates } = req.body;

    if (!updates || Object.keys(updates).length === 0) {
      return res.status(400).send({ message: "No fields provided for update" });
    }
    console.log("id", id);

    const charges = await ListenerProfile.findOne({
      where: { id: id },
    });

    if (!charges) {
      return res.status(404).send({ message: "charges data not found" });
    }

    await charges.update(updates);

    res.status(200).send({
      message: "charges data updated successfully",
      plan: charges,
    });
  } catch (error) {
    res.status(500).send({
      message: "Error updating charges data",
      error: error.message,
    });
  }
};

const formData = async (req, res) => {
  try {
    const id = req.query.id;
    const formData = await Form.findOne({ where: { userId: id } });
    res.status(200).send({
      message: "form data",
      formData,
    });
  } catch (error) {
    return res.status(500).json({
      message: "Error retrieving form data",
      error: error.message,
    });
  }
};
module.exports = {
  listenerRequest,
  submitForm,
  storeListenerProfile,
  updateCharges,
  formData,
  updateListenerProfile,
};
