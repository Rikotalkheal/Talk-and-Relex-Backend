const nodemailer = require("nodemailer");
const axios = require("axios");
const isSendThroughFirebase = true;

const transporter = nodemailer.createTransport({
  host: "smtp.gmail.com",
  port: 465,
  secure: true,
  service: "gmail",
  auth: {
    user: "hr@talkandrelax.com",
    pass: "sskqavvlhulabmvg",
  },
});

const sendEmail = async ({ to, subject, text }) => {
  if (isSendThroughFirebase) {
    
    const response =  await axios.post("https://sendemail-ckwuvhhkmq-el.a.run.app/sendEmail", {
      to: to,
      subject: subject,
      text: text,
    });

    if (response.data.success) {
      console.log("Email sent:", response.data.message);
      return true;
    } else {
      console.error("❌ Error sending email:", response.data.error);
      return false;
    }

  } else {

    const mailOptions = {
      from: `"Talk and Relax HR" <hr@talkandrelax.com>`,
      to,
      subject,
      text,
      headers: {
        "X-Priority": "1",
        "X-MSMail-Priority": "High",
        Importance: "High",
      },
    };

    try {
      const info = await transporter.sendMail(mailOptions);
      console.log("Email sent:", info.messageId);
      return true;
    } catch (error) {
      console.error("❌ Error sending email:", error);
      return false;
    }

  }
};

module.exports = sendEmail;
