// const jwt = require("jsonwebtoken");
// const Database = require("../../connections/connection");
// const Auth = Database.user
// module.exports = (allowedRoles) => {
//   return async (req, res, next) => {
//     try {
//       if (!req.headers.authorization) {
//         return res
//           .status(401)
//           .json({ message: "Authorization header missing" });
//       }

//       const token = req.headers.authorization.split(" ")[1];
//       console.log("Extracted Token:", token);

//       if (!token) {
//         return res.status(401).json({ message: "Token missing or malformed" });
//       }

//       const decoded = jwt.verify(token, "riko_talk!!!!##$$@##@#");
//       console.log("Decoded Token:", decoded);
//       const user = await Auth.findOne({ where: { id: decoded.id } });

//       if (!user) {
//         return res.status(401).json({ message: "User not found" });
//       }
//       const uniqueCodeNumber = parseInt(decoded.unique_code, 10);

//       console.log("token_unique",   uniqueCodeNumber)
//       console.log("database_unique",   user.unique_code)
//       if (user.unique_code !== uniqueCodeNumber) {
//         return res.status(401).json({ message: "Token and unique code do not match" });
//       }
//       if (allowedRoles.includes(decoded.role)) {
//         req.user = decoded;
//         next();
//       } else {
//         return res
//           .status(403)
//           .json({ message: "You do not have the required authority" });
//       }
//     } catch (error) {
//       console.error("JWT verification error:", error.message);
//       return res.status(401).json({
//         message: "Auth failed",
//         error: error.message,
//       });
//     }
//   };
// };
const jwt = require("jsonwebtoken");
const Database = require("../../connections/connection");
const Auth = Database.user
module.exports = (allowedRoles) => {
  return async (req, res, next) => {
    try {
    
      
      if (req.headers.authorization === "") {
        return res
          .status(401)
          .json({ message: "Authorization header missing" });
      }

      const token = req.headers.authorization.split(" ")[1];
    

      if (!token) {
        return res.status(401).json({ message: "Token missing or malformed" });
      }

      const decoded = jwt.verify(token, "riko_talk!!!!##$$@##@#");
      if(decoded.role === "admin" ) {
        if (allowedRoles.includes(decoded.role)) {
          req.user = decoded;
          next();
        } else {
          return res
            .status(403)
            .json({ message: "You do not have the required authority" });
        }
      }else {
        const user = await Auth.findOne({ where: { id:decoded.id } })
              if (!user) {
                return res.status(401).json({ message: "User not found" });
              }
              const uniqueCodeNumber = parseInt(decoded.unique_code, 10);
        
            
              if (user.unique_code !== uniqueCodeNumber) {
                return res.status(401).json({ message: "Token and unique code do not match" });
              }
              if (allowedRoles.includes(decoded.role)) {
                req.user = decoded;
                next();
              } else {
                return res
                  .status(403)
                  .json({ message: "You do not have the required authority" });
              }
      }
     
    } catch (error) {
      console.error("JWT verification error:", error.message);
      return res.status(401).json({
        message: "Auth failed",
        error: error.message,
      });
    }
  };
};
