require("dotenv").config();
const express = require("express");
const multer = require("multer");
const path = require("path");
const fs = require("fs");
const crypto = require("crypto");
const zlib = require("zlib");
const cors = require("cors");
const { BlobServiceClient } = require("@azure/storage-blob");
const sql = require("mssql");
const cron = require("node-cron");
const imaps = require("imap-simple");
const { simpleParser } = require("mailparser");
const PDFDocument = require("pdfkit");
const {
  APPLICATIONS,
  getLocationEntitlements,
} = require("./applicationEntitlements");
const {
  ROOT_TOKEN_TTL_MS,
  createRootToken,
  hashPassword,
  secretsMatch,
  verifyPassword,
  verifyRootToken,
} = require("./rootAdminAuth");
const { parseVehicleInwardSelection } = require("./materialVehicleLink");
const { LANGUAGES } = require("./src/i18n/languages");

const PERMIT_SYNC_INSTANCE_ID = `${process.env.HOSTNAME || process.env.COMPUTERNAME || "unknown-host"}:${process.pid}:${crypto.randomUUID()}`;
const UPLOAD_DIR = path.join(__dirname, "uploads");
if (!fs.existsSync(UPLOAD_DIR)) {
  fs.mkdirSync(UPLOAD_DIR, { recursive: true });
}

const useAzureStorage = !!process.env.AZURE_STORAGE_CONNECTION_STRING;
const useAzureStorage_1 = !!process.env.AZURE_STORAGE_CONNECTION_STRING_1;
const memoryStorage = multer.memoryStorage();
const diskStorage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, UPLOAD_DIR),
  filename: (req, file, cb) => {
    const safeName = file.originalname.replace(/[^a-zA-Z0-9.-_]/g, "_");
    cb(null, `${Date.now()}-${file.fieldname}-${safeName}`);
  },
});

const upload = multer({
  storage: useAzureStorage ? memoryStorage : diskStorage,
  limits: { fileSize: 30 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    const allowed = [
      "application/pdf",
      "image/png",
      "image/jpeg",
      "image/jpg",
      "image/webp",
    ];
    cb(null, allowed.includes(file.mimetype));
  },
});

const uploadExcel = multer({
  storage: useAzureStorage ? memoryStorage : diskStorage,
  limits: { fileSize: 30 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    const allowed = [
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "application/vnd.ms-excel",
    ];
    cb(null, allowed.includes(file.mimetype));
  },
});

const app = express();
const otpStore = {};
const generateOtp = () => String(Math.floor(100000 + Math.random() * 900000));
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const FREE_EMAIL_DOMAINS = new Set([
  "gmail.com",
  "googlemail.com",
  "yahoo.com",
  "yahoo.co.in",
  "ymail.com",
  "rediffmail.com",
  "rediff.com",
  "hotmail.com",
  "outlook.com",
  "live.com",
  "msn.com",
  "icloud.com",
  "me.com",
  "aol.com",
  "protonmail.com",
  "proton.me",
  "mail.com",
  "zoho.com",
]);
const isValidEmail = (value) =>
  EMAIL_REGEX.test(
    String(value || "")
      .trim()
      .toLowerCase(),
  );
const isBusinessEmail = (value) => {
  const domain = String(value || "")
    .trim()
    .toLowerCase()
    .split("@")[1];
  return Boolean(domain) && !FREE_EMAIL_DOMAINS.has(domain);
};
const trimTextValues = (value) => {
  if (typeof value === "string") return value.trim();
  if (Array.isArray(value)) return value.map(trimTextValues);
  if (
    value &&
    typeof value === "object" &&
    (Object.getPrototypeOf(value) === Object.prototype ||
      Object.getPrototypeOf(value) === null)
  ) {
    const trimmedValue = Object.create(Object.getPrototypeOf(value));
    for (const [key, nestedValue] of Object.entries(value)) {
      trimmedValue[key] = trimTextValues(nestedValue);
    }
    return trimmedValue;
  }
  return value;
};
const trimRequestBody = (req, res, next) => {
  req.body = trimTextValues(req.body);
  next();
};
const getSqlConfig = () => ({
  user: process.env.AZURE_SQL_USER,
  password: process.env.AZURE_SQL_PASSWORD,
  server: process.env.AZURE_SQL_SERVER,
  database: process.env.AZURE_SQL_DATABASE,
  options: {
    encrypt: process.env.AZURE_SQL_ENCRYPT !== "false",
    trustServerCertificate: process.env.AZURE_SQL_TRUST_CERT === "true",
  },
});
app.use(cors());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(trimRequestBody);
app.use((req, res, next) => {
  Object.defineProperty(req, "query", {
    configurable: true,
    enumerable: true,
    value: trimTextValues(req.query),
  });
  next();
});
app.use("/uploads", express.static(UPLOAD_DIR));

const ROOT_PASSWORD_MIN_LENGTH = 6;
const ROOT_BOOTSTRAP_KEY_MIN_LENGTH = 32;
const ROOT_SESSION_SECRET_MIN_LENGTH = 32;

const getRootSessionSecret = () =>
  String(process.env.ROOT_ADMIN_SESSION_SECRET || "");

const requireRootSessionSecret = (res) => {
  if (getRootSessionSecret().length >= ROOT_SESSION_SECRET_MIN_LENGTH) {
    return true;
  }
  res.status(503).json({
    success: false,
    message:
      "Root admin sessions are not configured. Set ROOT_ADMIN_SESSION_SECRET to a random value of at least 32 characters.",
  });
  return false;
};

const parseRootDate = (value, fieldName) => {
  if (value === null || value === "") return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    const error = new Error(`${fieldName} must be a valid date.`);
    error.status = 400;
    throw error;
  }
  return date;
};

const requireRootAdmin = async (req, res, next) => {
  if (!requireRootSessionSecret(res)) return;

  const authorization = String(req.get("authorization") || "");
  const tokenMatch = authorization.match(/^Bearer\s+(.+)$/i);
  const claims = tokenMatch
    ? verifyRootToken(tokenMatch[1], getRootSessionSecret())
    : null;
  if (!claims) {
    return res.status(401).json({
      success: false,
      message: "Root admin authentication is required. Please sign in again.",
    });
  }

  try {
    await sql.connect(sqlConfig);
    const request = new sql.Request();
    request.input("id", sql.Int, claims.userId);
    const result = await request.query(`
      SELECT ID, EMAIL
      FROM dbo.RootAdminUsers
      WHERE ID = @id AND IS_ACTIVE = 1
    `);
    if (!result.recordset?.length) {
      return res.status(401).json({
        success: false,
        message: "Root admin account is inactive or no longer exists.",
      });
    }

    req.rootAdmin = result.recordset[0];
    return next();
  } catch (error) {
    console.error("Root admin authentication failed:", error);
    return res.status(500).json({
      success: false,
      message: "Unable to verify root admin access.",
    });
  }
};

app.get("/api/root-admin/setup-status", async (req, res) => {
  try {
    await sql.connect(sqlConfig);
    const result = await sql.query(`
      SELECT CASE WHEN EXISTS (
        SELECT 1 FROM dbo.RootAdminUsers
      ) THEN CAST(1 AS BIT) ELSE CAST(0 AS BIT) END AS IS_INITIALIZED
    `);
    return res.json({
      success: true,
      initialized: Boolean(result.recordset[0].IS_INITIALIZED),
    });
  } catch (error) {
    console.error("Root admin setup status error:", error);
    return res.status(500).json({
      success: false,
      message: "Unable to load root admin setup status.",
    });
  }
});

app.post("/api/root-admin/bootstrap", async (req, res) => {
  const bootstrapSecret = String(process.env.ROOT_ADMIN_BOOTSTRAP_KEY || "");
  if (bootstrapSecret.length < ROOT_BOOTSTRAP_KEY_MIN_LENGTH) {
    return res.status(503).json({
      success: false,
      message: `Set ROOT_ADMIN_BOOTSTRAP_KEY to a random value of at least ${ROOT_BOOTSTRAP_KEY_MIN_LENGTH} characters before setup.`,
    });
  }
  if (!requireRootSessionSecret(res)) return;
  if (!secretsMatch(req.get("x-root-bootstrap-key"), bootstrapSecret)) {
    return res.status(401).json({
      success: false,
      message: "Invalid root setup key.",
    });
  }

  const email = String(req.body.email || "")
    .trim()
    .toLowerCase();
  const password = String(req.body.password || "");
  if (!isValidEmail(email)) {
    return res.status(400).json({
      success: false,
      message: "Enter a valid root admin email address.",
    });
  }
  if (password.length < ROOT_PASSWORD_MIN_LENGTH) {
    return res.status(400).json({
      success: false,
      message: `Root admin password must be at least ${ROOT_PASSWORD_MIN_LENGTH} characters.`,
    });
  }
  if (password.length > 256) {
    return res.status(400).json({
      success: false,
      message: "Root admin password cannot exceed 256 characters.",
    });
  }

  const passwordRecord = hashPassword(password);
  const transaction = new sql.Transaction();
  let transactionStarted = false;
  try {
    await sql.connect(sqlConfig);
    await transaction.begin(sql.ISOLATION_LEVEL.SERIALIZABLE);
    transactionStarted = true;

    const existingRequest = new sql.Request(transaction);
    const existing = await existingRequest.query(`
      SELECT COUNT_BIG(*) AS ROOT_COUNT
      FROM dbo.RootAdminUsers WITH (UPDLOCK, HOLDLOCK)
    `);
    if (Number(existing.recordset[0].ROOT_COUNT) > 0) {
      await transaction.rollback();
      transactionStarted = false;
      return res.status(409).json({
        success: false,
        message: "Root admin setup has already been completed.",
      });
    }

    const insertRequest = new sql.Request(transaction);
    insertRequest.input("email", sql.NVarChar(254), email);
    insertRequest.input("passwordSalt", sql.Char(32), passwordRecord.salt);
    insertRequest.input("passwordHash", sql.Char(128), passwordRecord.hash);
    const created = await insertRequest.query(`
      INSERT INTO dbo.RootAdminUsers (EMAIL, PASSWORD_SALT, PASSWORD_HASH)
      OUTPUT INSERTED.ID, INSERTED.EMAIL
      VALUES (@email, @passwordSalt, @passwordHash)
    `);
    await transaction.commit();
    transactionStarted = false;

    const token = createRootToken(
      created.recordset[0].ID,
      getRootSessionSecret(),
    );
    return res.status(201).json({
      success: true,
      token,
      expiresIn: ROOT_TOKEN_TTL_MS,
      rootAdmin: created.recordset[0],
    });
  } catch (error) {
    if (transactionStarted) await transaction.rollback();
    console.error("Root admin bootstrap error:", error);
    return res.status(500).json({
      success: false,
      message: "Unable to create the initial root admin account.",
    });
  }
});

app.post("/api/root-admin/login", async (req, res) => {
  if (!requireRootSessionSecret(res)) return;

  const email = String(req.body.email || "")
    .trim()
    .toLowerCase();
  const password = String(req.body.password || "");
  if (!isValidEmail(email) || !password || password.length > 256) {
    return res.status(400).json({
      success: false,
      message: "Enter a valid email address and password.",
    });
  }

  try {
    await sql.connect(sqlConfig);
    const request = new sql.Request();
    request.input("email", sql.NVarChar(254), email);
    const result = await request.query(`
      SELECT ID, EMAIL, PASSWORD_SALT, PASSWORD_HASH,
             FAILED_LOGIN_ATTEMPTS, LOCKED_UNTIL
      FROM dbo.RootAdminUsers
      WHERE LOWER(EMAIL) = @email AND IS_ACTIVE = 1
    `);
    const rootAdmin = result.recordset?.[0];
    if (!rootAdmin) {
      return res.status(401).json({
        success: false,
        message: "Invalid root admin email or password.",
      });
    }
    if (
      rootAdmin.LOCKED_UNTIL &&
      new Date(rootAdmin.LOCKED_UNTIL).getTime() > Date.now()
    ) {
      return res.status(423).json({
        success: false,
        message: "Root admin sign-in is temporarily locked. Try again later.",
      });
    }

    if (!verifyPassword(password, rootAdmin.PASSWORD_SALT, rootAdmin.PASSWORD_HASH)) {
      const failedAttempts = Number(rootAdmin.FAILED_LOGIN_ATTEMPTS || 0) + 1;
      const isLocked = failedAttempts >= 5;
      const failureRequest = new sql.Request();
      failureRequest.input("id", sql.Int, rootAdmin.ID);
      failureRequest.input(
        "failedAttempts",
        sql.Int,
        isLocked ? 0 : failedAttempts,
      );
      failureRequest.input(
        "lockedUntil",
        sql.DateTime2,
        isLocked ? new Date(Date.now() + 15 * 60 * 1000) : null,
      );
      await failureRequest.query(`
        UPDATE dbo.RootAdminUsers
        SET FAILED_LOGIN_ATTEMPTS = @failedAttempts,
            LOCKED_UNTIL = @lockedUntil
        WHERE ID = @id
      `);
      return res.status(isLocked ? 423 : 401).json({
        success: false,
        message: isLocked
          ? "Too many failed sign-in attempts. Try again in 15 minutes."
          : "Invalid root admin email or password.",
      });
    }

    const updateRequest = new sql.Request();
    updateRequest.input("id", sql.Int, rootAdmin.ID);
    await updateRequest.query(`
      UPDATE dbo.RootAdminUsers
      SET LAST_LOGIN_AT = SYSUTCDATETIME(),
          FAILED_LOGIN_ATTEMPTS = 0,
          LOCKED_UNTIL = NULL
      WHERE ID = @id
    `);
    return res.json({
      success: true,
      token: createRootToken(rootAdmin.ID, getRootSessionSecret()),
      expiresIn: ROOT_TOKEN_TTL_MS,
      rootAdmin: { ID: rootAdmin.ID, EMAIL: rootAdmin.EMAIL },
    });
  } catch (error) {
    console.error("Root admin login error:", error);
    return res.status(500).json({
      success: false,
      message: "Unable to verify root admin credentials.",
    });
  }
});

app.post("/api/credentials/request-otp", async (req, res) => {
  try {
    const email = String(req.body.email || "")
      .trim()
      .toLowerCase();
    const credentialType = String(req.body.credentialType || "")
      .trim()
      .toLowerCase();
    const role = String(req.body.role || "")
      .trim()
      .toUpperCase();
    if (!["officer", "contractor"].includes(credentialType)) {
      return res
        .status(400)
        .json({ success: false, message: "Invalid credential type." });
    }
    if (!isValidEmail(email)) {
      return res
        .status(400)
        .json({ success: false, message: "Enter a valid email address." });
    }
    if (
      credentialType === "officer" &&
      role === "ADMIN" &&
      !isBusinessEmail(email)
    ) {
      return res
        .status(400)
        .json({
          success: false,
          message: "ADMIN must use a business email address.",
        });
    }

    const otp = generateOtp();
    const otpKey = `credentials:${credentialType}:${email}`;
    otpStore[otpKey] = { otp, expiresAt: Date.now() + 5 * 60 * 1000 };

    await transporter.sendMail({
      from: '"IOCL Utility App" <ioclcbe4149@gmail.com>',
      to: email,
      subject: `${credentialType === "officer" ? "Officer" : "Contractor"} Email Verification OTP`,
      text: `Your email verification OTP for the IOCL Utility App is ${otp}. It is valid for 5 minutes. If you did not request this code, please ignore this email.`,
      html: `<div style="font-family: Arial, sans-serif; max-width: 420px; margin: 0 auto; padding: 20px; border: 1px solid #ddd; border-radius: 8px;">
          <h3 style="margin-bottom: 12px; color: #1a73e8;">Email Verification OTP</h3>
          <p>Your verification code for the IOCL Utility App is:</p>
          <p style="font-size: 28px; font-weight: bold; letter-spacing: 4px; margin: 16px 0;">${otp}</p>
          <p>This code is valid for 5 minutes.</p>
          <p style="color: #666; font-size: 12px;">If you did not request this code, please ignore this email.</p>
        </div>`,
    });

    return res.json({
      success: true,
      message: "OTP sent to the email address.",
    });
  } catch (error) {
    console.error("Credential OTP request failed:", error);
    return res
      .status(500)
      .json({ success: false, message: "Unable to send OTP." });
  }
});

app.post("/api/credentials/verify-otp", (req, res) => {
  const email = String(req.body.email || "")
    .trim()
    .toLowerCase();
  const credentialType = String(req.body.credentialType || "")
    .trim()
    .toLowerCase();
  const otp = String(req.body.otp || "").trim();
  const otpKey = `credentials:${credentialType}:${email}`;
  const storedEntry = otpStore[otpKey];

  if (
    !["officer", "contractor"].includes(credentialType) ||
    !isValidEmail(email) ||
    !/^\d{6}$/.test(otp)
  ) {
    return res
      .status(400)
      .json({
        success: false,
        message: "Enter a valid email address and six-digit OTP.",
      });
  }
  if (!storedEntry || Date.now() > storedEntry.expiresAt) {
    delete otpStore[otpKey];
    return res
      .status(400)
      .json({ success: false, message: "OTP expired or not requested." });
  }
  if (storedEntry.otp !== otp) {
    return res.status(401).json({ success: false, message: "Invalid OTP." });
  }

  delete otpStore[otpKey];
  return res.json({ success: true, message: "Email verified successfully." });
});

app.post("/api/admin/request-otp", async (req, res) => {
  try {
    const email = String(req.body.email || "")
      .trim()
      .toLowerCase();
    const role = String(req.body.role || "")
      .trim()
      .toUpperCase();
    const locationCode = String(req.body.locationCode || "").trim();
    if (!email) {
      return res
        .status(400)
        .json({ success: false, message: "Email address is required." });
    }
    if (!isValidEmail(email)) {
      return res
        .status(400)
        .json({ success: false, message: "Enter a valid email address." });
    }

    const config = getSqlConfig();
    if (
      !config.server ||
      !config.database ||
      !config.user ||
      !config.password
    ) {
      return res.status(500).json({
        success: false,
        message:
          "Database configuration is missing. Please set AZURE_SQL_SERVER, AZURE_SQL_DATABASE, AZURE_SQL_USER and AZURE_SQL_PASSWORD.",
      });
    }

    await sql.connect(config);
    const request = new sql.Request();
    request.input("email", sql.NVarChar, email);
    request.input("role", sql.NVarChar, role);
    request.input("locationCode", sql.NVarChar, locationCode);
    let sql_query = "";
    if (role == "CONTRACTOR") {
      sql_query = `
        SELECT CONTRACTOR_NAME
        FROM ContractorCredentials
        WHERE LOWER(LTRIM(RTRIM(MAIL_ID))) = @email
          AND (LOCATION_CODE = @locationCode)
      `;
    } else {
      sql_query = `
        SELECT [ROLE], [STATUS]
        FROM OfficerCredentials
        WHERE LOWER(LTRIM(RTRIM(MAIL_ID))) = @email
          AND (LOCATION_CODE = @locationCode)
      `;
    }
    const result = await request.query(sql_query);

    if (!result.recordset || result.recordset.length === 0) {
      return res.status(404).json({
        success: false,
        message: `${role != "CONTRACTOR" ? `The Email Address is not registered or associated with the Role opted for the location selected.` : ""} ${role == "CONTRACTOR" ? "Check Email Address. For first time Contractor login, please login as Normal User and then register yourself through Contractor Master Data under Worker Entry Section" : ""}`,
      });
    }
    if (
      role != "CONTRACTOR" &&
      String(result.recordset[0].STATUS || "ACTIVE").toUpperCase() ===
        "INACTIVE"
    ) {
      return res.status(403).json({
        success: false,
        message:
          "Your officer status is INACTIVE. Ask the location Admin or Super Admin to validate your email and make your status ACTIVE.",
      });
    }
    const otp = generateOtp();
    otpStore[email] = {
      otp,
      expiresAt: Date.now() + 5 * 60 * 1000,
      role:
        role != "CONTRACTOR"
          ? String(result.recordset[0].ROLE).toUpperCase()
          : "CONTRACTOR",
    };

    const mailOptions = {
      from: '"IOCL Utility App" <ioclcbe4149@gmail.com>',
      to: email,
      subject: "Admin OTP Verification",
      text: `Your OTP for admin verification in the IOCL Utility App is ${otp}. It is valid for 5 minutes. If you did not request this code, please ignore this email.`,
      html: `
        <div style="font-family: Arial, sans-serif; max-width: 420px; margin: 0 auto; padding: 20px; border: 1px solid #ddd; border-radius: 8px;">
          <h3 style="margin-bottom: 12px; color: #1a73e8;">Admin Verification OTP</h3>
          <p>Your OTP is:</p>
          <p style="font-size: 28px; font-weight: bold; letter-spacing: 4px; margin: 16px 0;">${otp}</p>
          <p>This OTP is valid for 5 minutes.</p>
          <p style="color: #666; font-size: 12px;">If you did not request this code, please ignore this email.</p>
        </div>
      `,
    };

    await transporter.sendMail(mailOptions);
    return res.status(200).json({
      success: true,
      message: "OTP sent to the registered officer email address.",
    });
  } catch (error) {
    console.error("OTP request failed:", error);
    return res.status(500).json({ success: false, message: error.message });
  }
});

app.post("/api/admin/verify-otp", async (req, res) => {
  try {
    const email = String(req.body.email || "")
      .trim()
      .toLowerCase();
    const otp = String(req.body.otp || "").trim();

    if (!email || !otp) {
      return res
        .status(400)
        .json({
          success: false,
          message: "Email address and OTP are required.",
        });
    }
    if (!isValidEmail(email)) {
      return res
        .status(400)
        .json({ success: false, message: "Enter a valid email address." });
    }

    const storedEntry = otpStore[email];
    if (!storedEntry) {
      return res
        .status(400)
        .json({ success: false, message: "OTP expired or not requested." });
    }

    if (Date.now() > storedEntry.expiresAt) {
      delete otpStore[email];
      return res.status(400).json({ success: false, message: "OTP expired." });
    }

    if (storedEntry.otp !== otp) {
      return res.status(401).json({ success: false, message: "Invalid OTP." });
    }

    delete otpStore[email];
    return res.status(200).json({
      success: true,
      message: "Admin verified successfully.",
      userType: "admin",
      role: storedEntry.role,
    });
  } catch (error) {
    console.error("OTP verification failed:", error);
    return res.status(500).json({ success: false, message: error.message });
  }
});

app.post("/api/utility-locations/register/request-otp", async (req, res) => {
  try {
    const email = String(req.body.email || "")
      .trim()
      .toLowerCase();
    if (!email) {
      return res
        .status(400)
        .json({ success: false, message: "Admin email is required." });
    }
    if (!isValidEmail(email)) {
      return res
        .status(400)
        .json({
          success: false,
          message: "Enter a valid admin email address.",
        });
    }
    if (!isBusinessEmail(email)) {
      return res
        .status(400)
        .json({
          success: false,
          message: "You must use a business email address.",
        });
    }

    const otp = generateOtp();
    const otpKey = `register:${email}`;
    otpStore[otpKey] = {
      otp,
      expiresAt: Date.now() + 5 * 60 * 1000,
    };

    await transporter.sendMail({
      from: '"IOCL Utility App" <ioclcbe4149@gmail.com>',
      to: email,
      subject: "Location Registration OTP",
      text: `Your OTP for location registration in the IOCL Utility App is ${otp}. It is valid for 5 minutes. If you did not request this code, please ignore this email.`,
      html: `
        <div style="font-family: Arial, sans-serif; max-width: 420px; margin: 0 auto; padding: 20px; border: 1px solid #ddd; border-radius: 8px;">
          <h3 style="margin-bottom: 12px; color: #1a73e8;">Location Registration OTP</h3>
          <p>Your OTP is:</p>
          <p style="font-size: 28px; font-weight: bold; letter-spacing: 4px; margin: 16px 0;">${otp}</p>
          <p>This OTP is valid for 5 minutes.</p>
          <p style="color: #666; font-size: 12px;">If you did not request this code, please ignore this email.</p>
        </div>
      `,
    });

    return res.status(200).json({
      success: true,
      message: "OTP sent to the email id provided for registration.",
    });
  } catch (error) {
    console.error("Location registration OTP request failed:", error);
    return res.status(500).json({ success: false, message: error.message });
  }
});

app.post("/api/utility-locations/register/verify-otp", async (req, res) => {
  try {
    const email = String(req.body.email || "")
      .trim()
      .toLowerCase();
    const otp = String(req.body.otp || "").trim();

    if (!email || !otp) {
      return res
        .status(400)
        .json({
          success: false,
          message: "Email address and OTP are required.",
        });
    }
    if (!isValidEmail(email)) {
      return res
        .status(400)
        .json({
          success: false,
          message: "Enter a valid admin email address.",
        });
    }

    const otpKey = `register:${email}`;
    const storedEntry = otpStore[otpKey];
    if (!storedEntry) {
      return res
        .status(400)
        .json({ success: false, message: "OTP expired or not requested." });
    }

    if (Date.now() > storedEntry.expiresAt) {
      delete otpStore[otpKey];
      return res.status(400).json({ success: false, message: "OTP expired." });
    }

    if (storedEntry.otp !== otp) {
      return res.status(401).json({ success: false, message: "Invalid OTP." });
    }

    delete otpStore[otpKey];
    return res.status(200).json({
      success: true,
      message:
        "Email verified successfully. You can proceed with registration.",
    });
  } catch (error) {
    console.error("Location registration OTP verification failed:", error);
    return res.status(500).json({ success: false, message: error.message });
  }
});

app.post(
  "/api/upload-temp-pass",
  upload.fields([
    { name: "request_letter", maxCount: 1 },
    { name: "id_proof", maxCount: 1 },
    { name: "driving_licence_front", maxCount: 1 },
    { name: "driving_licence_back", maxCount: 1 },
    { name: "additional_doc", maxCount: 1 },
  ]),
  trimRequestBody,
  async (req, res) => {
    try {
      const bodyData = req.body || {};
      const files = req.files || {};

      const getFileUrl = (fieldName) => {
        const file = files[fieldName]?.[0];
        return file ? `uploads/${file.filename}` : null;
      };

      const filePaths = {
        request_letter: getFileUrl("request_letter"),
        id_proof: getFileUrl("id_proof"),
        driving_licence_front: getFileUrl("driving_licence_front"),
        driving_licence_back: getFileUrl("driving_licence_back"),
        additional_doc: getFileUrl("additional_doc"),
      };

      if (useAzureStorage) {
        const blobServiceClient = BlobServiceClient.fromConnectionString(
          process.env.AZURE_STORAGE_CONNECTION_STRING,
        );
        const containerName = process.env.AZURE_STORAGE_CONTAINER || "uploads";
        const containerClient =
          blobServiceClient.getContainerClient(containerName);
        await containerClient.createIfNotExists({ access: "container" });

        for (const field of [
          "request_letter",
          "id_proof",
          "driving_licence_front",
          "driving_licence_back",
          "additional_doc",
        ]) {
          const file = files[field]?.[0];
          if (!file) continue;
          const safeName = file.originalname.replace(/[^a-zA-Z0-9.-_]/g, "_");
          const blobName = `${Date.now()}-${field}-${safeName}`;
          const blockBlobClient = containerClient.getBlockBlobClient(blobName);
          await blockBlobClient.uploadData(file.buffer, {
            blobHTTPHeaders: { blobContentType: file.mimetype },
          });
          filePaths[field] = blockBlobClient.url;
        }
      }

      const sqlConfig = {
        user: process.env.AZURE_SQL_USER,
        password: process.env.AZURE_SQL_PASSWORD,
        server: process.env.AZURE_SQL_SERVER,
        database: process.env.AZURE_SQL_DATABASE,
        options: {
          encrypt: process.env.AZURE_SQL_ENCRYPT !== "false",
          trustServerCertificate: process.env.AZURE_SQL_TRUST_CERT === "true",
        },
      };

      await sql.connect(sqlConfig);
      const request = new sql.Request();
      request.input(
        "location_code",
        sql.NVarChar,
        bodyData["location_code"]?.trim() || null,
      );
      request.input("vendor", sql.NVarChar, bodyData["vendor"]?.trim() || null);
      request.input(
        "crew_type",
        sql.NVarChar,
        bodyData["crew_type"]?.trim() || null,
      );
      request.input(
        "crew_name",
        sql.NVarChar,
        bodyData["crew_name"]?.trim() || null,
      );
      request.input("tt_no", sql.NVarChar, bodyData["tt_no"]?.trim() || null);
      request.input(
        "mobile_no",
        sql.NVarChar,
        bodyData["mobile_no"]?.trim() || null,
      );
      request.input(
        "govt_id",
        sql.NVarChar,
        bodyData["govt_id"]?.trim() || null,
      );
      request.input(
        "driving_licence_no",
        sql.NVarChar,
        bodyData["driving_licence_no"]?.trim() || null,
      );
      request.input(
        "request_from",
        sql.Date,
        new Date(bodyData["request_from"]) || null,
      );
      request.input(
        "request_to",
        sql.Date,
        new Date(bodyData["request_to"]) || null,
      );
      request.input(
        "request_letter_path",
        sql.NVarChar,
        filePaths.request_letter || null,
      );
      request.input("id_proof_path", sql.NVarChar, filePaths.id_proof || null);
      request.input(
        "driving_licence_front_path",
        sql.NVarChar,
        filePaths.driving_licence_front || null,
      );
      request.input(
        "driving_licence_back_path",
        sql.NVarChar,
        filePaths.driving_licence_back || null,
      );
      request.input(
        "additional_doc_path",
        sql.NVarChar,
        filePaths.additional_doc || null,
      );
      request.input(
        "approval_history",
        sql.NVarChar(sql.MAX),
        bodyData["approval_history"] || null,
      );

      const insertSql = `INSERT INTO dbo.temp_pass_records (
        location_code, vendor, crew_type, crew_name, tt_no,
        mobile_no, govt_id, driving_licence_no, request_from, request_to,
        request_letter_path, id_proof_path, driving_licence_front_path,
        driving_licence_back_path, additional_doc_path, approval_history, created_at
      ) VALUES (@location_code, @vendor, @crew_type, @crew_name, @tt_no,
        @mobile_no, @govt_id, @driving_licence_no, @request_from, @request_to,
        @request_letter_path, @id_proof_path, @driving_licence_front_path,
        @driving_licence_back_path, @additional_doc_path, @approval_history,
        SYSUTCDATETIME());`;
      await request.query(insertSql);

      return res.status(200).json({ success: true });
    } catch (error) {
      console.error("Upload error:", error);
      res.status(500).json({ error: error.message });
    }
  },
);

app.get("/", (req, res) => {
  res.send("API server is running");
});

const sqlConfig = getSqlConfig();

app.post("/api/records/:id/approve", async (req, res) => {
  try {
    const recordId = Number(req.params.id);
    if (!recordId) {
      return res.status(400).json({ error: "Invalid record id." });
    }
    const todayLabel = new Date()
      .toLocaleDateString("en-GB")
      .replace(/\//g, "-");
    await sql.connect(sqlConfig);

    const existingRequest = new sql.Request();
    existingRequest.input("id", sql.Int, recordId);
    const existingResult = await existingRequest.query(
      "SELECT approval_history FROM dbo.temp_pass_records WHERE id = @id",
    );
    const existingHistory =
      existingResult.recordset?.[0]?.approval_history || "";
    const dates = existingHistory
      .split(",")
      .map((item) => item.trim())
      .filter(Boolean);
    if (!dates.includes(todayLabel)) {
      dates.push(todayLabel);
    }
    const updatedHistory = dates.join(",");
    const updateRequest = new sql.Request();
    updateRequest.input("id", sql.Int, recordId);
    updateRequest.input(
      "approval_history",
      sql.NVarChar(sql.MAX),
      updatedHistory,
    );
    await updateRequest.query(
      "UPDATE dbo.temp_pass_records SET approval_history = @approval_history WHERE id = @id",
    );
    return res
      .status(200)
      .json({ success: true, approval_history: updatedHistory });
  } catch (error) {
    console.error("Approval update error:", error);
    res.status(500).json({ error: error.message });
  }
});

app.get("/api/temp_pass_records", (req, res) => {
  (async () => {
    try {
      res.set(
        "Cache-Control",
        "no-store, no-cache, must-revalidate, proxy-revalidate",
      );
      res.set("Pragma", "no-cache");
      res.set("Expires", "0");
      const {
        location_code,
        vendor,
        tt_no,
        up_to_date,
        requestFrom,
        requestTill,
      } = req.query;
      const sqlConfig = {
        user: process.env.AZURE_SQL_USER,
        password: process.env.AZURE_SQL_PASSWORD,
        server: process.env.AZURE_SQL_SERVER,
        database: process.env.AZURE_SQL_DATABASE,
        options: {
          encrypt: process.env.AZURE_SQL_ENCRYPT !== "false",
          trustServerCertificate: process.env.AZURE_SQL_TRUST_CERT === "true",
        },
      };

      let whereClauses = [];
      let query = "SELECT * FROM temp_pass_records";

      if (requestFrom) {
        whereClauses.push(
          `request_from >= '${requestFrom.replace(/'/g, "''")}'`,
        );
      }

      if (requestTill) {
        whereClauses.push(`request_to <= '${requestTill.replace(/'/g, "''")}'`);
      }

      if (up_to_date) {
        whereClauses.push(`request_to >= '${up_to_date.replace(/'/g, "''")}'`);
      }

      if (location_code) {
        whereClauses.push(
          `location_code = '${location_code.replace(/'/g, "''")}'`,
        );
      }
      if (vendor) {
        whereClauses.push(`vendor = '${vendor.replace(/'/g, "''")}'`);
      }
      if (tt_no) {
        whereClauses.push(`tt_no = '${tt_no.replace(/'/g, "''")}'`);
      }

      if (whereClauses.length > 0) {
        query += " WHERE " + whereClauses.join(" AND ");
      }

      query += " ORDER BY id DESC";

      await sql.connect(sqlConfig);
      const result = await sql.query(query);

      res.json(result.recordset);
    } catch (error) {
      console.error("Query error:", error);
      res.status(500).json({ error: error.message });
    }
  })();
});

const xlsx = require("xlsx");
const { log } = require("console");

const sanitizeValue = (val) => {
  if (val === undefined || val === null) return null;

  const cleaned = String(val).trim();
  const lower = cleaned.toLowerCase();

  // If the string is empty or contains garbage text fallbacks, turn it into a real null
  if (lower === "" || lower === "null" || lower === "nil" || lower === "0") {
    return null;
  }

  return cleaned;
};

const toTitleCase = (value) =>
  String(value || "")
    .replace(/\s+/g, " ")
    .replace(/\b\w+/g, (word) => {
      if (/[A-Z]/.test(word.slice(1))) return word;
      return word.charAt(0).toUpperCase() + word.slice(1).toLowerCase();
    });

const toProperCase = (value) =>
  String(value || "")
    .toLowerCase()
    .replace(/\b[a-z]/g, (character) => character.toUpperCase());

const normalizeOfficerEmpId = (value, role) => {
  const empId = sanitizeValue(value)?.toLowerCase();
  return role == "SECURITY" ? empId.padStart(8, "0") : empId;
};

const isValidMobile = (value) => /^\d{10}$/.test(String(value || "").trim());
const isValidAadhaar = (value) => /^\d{12}$/.test(String(value || "").trim());
const bulkValidationResponse = (errors, res) => {
  if (errors.length === 0) return false;
  return res.status(400).json({
    success: false,
    message: `Bulk upload validation failed:\n${errors.slice(0, 20).join("\n")}${errors.length > 20 ? "\nMore validation errors were found." : ""}`,
  });
};

const validateExcelUploadLocation = (req, res, sheetData) => {
  const requestedLocationCode = sanitizeValue(req.query.locationCode);
  if (!requestedLocationCode) {
    res
      .status(400)
      .json({
        success: false,
        message: "Location code is required for this upload.",
      });
    return null;
  }

  const unauthorizedLocationCodes = new Set();
  sheetData.forEach((row) => {
    const rowLocationCode = sanitizeValue(row["LOCATION CODE"]);
    if (rowLocationCode !== requestedLocationCode) {
      unauthorizedLocationCodes.add(rowLocationCode || "(blank)");
    }
  });
  if (unauthorizedLocationCodes.size) {
    res.status(403).json({
      success: false,
      message: [...unauthorizedLocationCodes]
        .map(
          (locationCode) =>
            `You are not authorized for location code ${locationCode}. Remove rows with this location code.`,
        )
        .join("; "),
    });
    return null;
  }
  return requestedLocationCode;
};

// Using a dedicated multer uploadExcel middleware for the incoming Excel file
app.post(
  "/api/upload-ttcrew-excel",
  uploadExcel.single("excel_file"),
  trimRequestBody,
  async (req, res) => {
    try {
      if (!req.file) {
        return res
          .status(400)
          .json({ success: false, message: "No file uploaded" });
      }

      const workbook = req.file.buffer
        ? xlsx.read(req.file.buffer, { type: "buffer" })
        : xlsx.readFile(req.file.path);

      const sheetName = workbook.SheetNames[0];
      if (!sheetName) {
        return res
          .status(400)
          .json({ success: false, message: "Excel file contains no sheets" });
      }

      const sheetData = xlsx.utils
        .sheet_to_json(workbook.Sheets[sheetName])
        .map(trimTextValues);
      if (!Array.isArray(sheetData) || sheetData.length === 0) {
        return res
          .status(400)
          .json({ success: false, message: "Excel sheet is empty or invalid" });
      }
      const authorizedLocationCode = validateExcelUploadLocation(
        req,
        res,
        sheetData,
      );
      if (!authorizedLocationCode) return;

      const validationErrors = [];
      sheetData.forEach((row, index) => {
        const rowNumber = index + 2;
        const mobile = sanitizeValue(row["MOBILE NO"]);
        if (!isValidMobile(mobile))
          validationErrors.push(
            `Row ${rowNumber}: MOBILE NO must contain exactly 10 digits.`,
          );
      });
      if (bulkValidationResponse(validationErrors, res)) return;

      const pool = await sql.connect(sqlConfig);
      let count = 0;
      let responseText = "";
      for (const row of sheetData) {
        try {
          const locationCode = authorizedLocationCode;
          const crewName = toProperCase(
            sanitizeValue(row["CREW NAME"])?.replace(/\s+/g, " "),
          );
          const vendor = toTitleCase(sanitizeValue(row["VENDOR"]));
          const crewType = sanitizeValue(row["CREW TYPE"]);
          const ttNo = sanitizeValue(row["TT NO"])?.toUpperCase();
          const mobile = sanitizeValue(row["MOBILE NO"]);
          const govtID = sanitizeValue(row["GOVT ID"]);
          const drivingLicence = sanitizeValue(row["DRIVING LICENCE"]);

          await pool
            .request()
            .input("locationCode", sql.VarChar, locationCode)
            .input("crewName", sql.VarChar, crewName)
            .input("vendor", sql.VarChar, vendor)
            .input("crewType", sql.VarChar, crewType)
            .input("ttNo", sql.VarChar, ttNo)
            .input("mobile", sql.VarChar, mobile)
            .input("govtID", sql.VarChar, govtID)
            .input("drivingLicence", sql.VarChar, drivingLicence).query(`
                INSERT INTO VendorMasterRecord (LOCATION_CODE, CREW_NAME, VENDOR, CREW_TYPE, TT_NO, MOBILE_NO, GOVT_ID, DRIVING_LICENCE)
                VALUES (@locationCode, @crewName, @vendor, @crewType, @ttNo, @mobile, @govtID, @drivingLicence)
                `);
        } catch (err) {
          // Check if the error is specifically a unique constraint violation
          if (err.number === 2627 || err.number === 2601) {
            count = count + 1;
            responseText = `${err.message}`;
            console.warn(
              `Skipping duplicate row. Identifier already exists. Detail: ${err.message}`,
            );
            continue; // This skips the current bad row and moves to the next Excel row safely!
          }

          // If it's a different error (e.g., connection drop, bad data type), you might want to throw it
          throw err;
        }
      }

      res.status(200).json({
        success: true,
        message: `${count != sheetData.length ? `Successfully imported ${sheetData.length - count} records into Azure SQL!` : ""}\n${count > 0 ? `Upload failed for ${count} records due to ${responseText}` : ""}`,
      });
    } catch (error) {
      console.error("Excel import failed:", error);
      res.status(500).json({ error: error.message });
    }
  },
);

app.get("/api/ttcrew-master-data", (req, res) => {
  (async () => {
    try {
      await sql.connect(sqlConfig);
      const result = await sql.query("SELECT * FROM VendorMasterRecord");
      res.json(result.recordset);
    } catch (error) {
      console.error("Query error:", error);
      res.status(500).json({ error: error.message });
    }
  })();
});

app.post("/api/upload-master", async (req, res) => {
  try {
    const bodyData = req.body || {};

    const sqlConfig = {
      user: process.env.AZURE_SQL_USER,
      password: process.env.AZURE_SQL_PASSWORD,
      server: process.env.AZURE_SQL_SERVER,
      database: process.env.AZURE_SQL_DATABASE,
      options: {
        encrypt: process.env.AZURE_SQL_ENCRYPT !== "false",
        trustServerCertificate: process.env.AZURE_SQL_TRUST_CERT === "true",
      },
    };
    await sql.connect(sqlConfig);
    const request = new sql.Request();
    request.input(
      "location_code",
      sql.NVarChar,
      bodyData["location_code"]?.trim() || null,
    );
    request.input("vendor", sql.NVarChar, bodyData["vendor"]?.trim() || null);
    request.input(
      "crew_type",
      sql.NVarChar,
      bodyData["crew_type"]?.trim() || null,
    );
    request.input(
      "crew_name",
      sql.NVarChar,
      bodyData["crew_name"]?.trim() || null,
    );
    request.input("tt_no", sql.NVarChar, bodyData["tt_no"]?.trim() || null);
    request.input(
      "mobile_no",
      sql.NVarChar,
      bodyData["mobile_no"]?.trim() || null,
    );
    request.input("govt_id", sql.NVarChar, bodyData["govt_id"]?.trim() || null);
    request.input(
      "driving_licence_no",
      sql.NVarChar,
      bodyData["driving_licence_no"]?.trim() || null,
    );

    const insertSql = `INSERT INTO dbo.VendorMasterRecord (
        LOCATION_CODE, CREW_NAME, VENDOR, CREW_TYPE, TT_NO, MOBILE_NO, GOVT_ID, DRIVING_LICENCE
      ) VALUES (@location_code, @crew_name, @vendor, @crew_type, @tt_no,
        @mobile_no, @govt_id, @driving_licence_no)`;
    await request.query(insertSql);

    return res.json({ success: true });
  } catch (error) {
    console.error("Upload error:", error);
    res.status(500).json({ error: error.message });
  }
});

app.post(
  "/api/upload-labour-excel",
  uploadExcel.single("excel_file"),
  trimRequestBody,
  async (req, res) => {
    try {
      if (!req.file) {
        return res
          .status(400)
          .json({ success: false, message: "No file uploaded" });
      }

      const workbook = req.file.buffer
        ? xlsx.read(req.file.buffer, { type: "buffer" })
        : xlsx.readFile(req.file.path);

      const sheetName = workbook.SheetNames[0];
      if (!sheetName) {
        return res
          .status(400)
          .json({ success: false, message: "Excel file contains no sheets" });
      }

      const sheetData = xlsx.utils
        .sheet_to_json(workbook.Sheets[sheetName])
        .map(trimTextValues);
      if (!Array.isArray(sheetData) || sheetData.length === 0) {
        return res
          .status(400)
          .json({ success: false, message: "Excel sheet is empty or invalid" });
      }
      const authorizedLocationCode = validateExcelUploadLocation(
        req,
        res,
        sheetData,
      );
      if (!authorizedLocationCode) return;

      const validationErrors = [];
      sheetData.forEach((row, index) => {
        const rowNumber = index + 2;
        const mobile = sanitizeValue(row["MOBILE NO"]);
        const aadhaar = sanitizeValue(row["AADHAAR NO"]);
        if (!isValidMobile(mobile))
          validationErrors.push(
            `Row ${rowNumber}: MOBILE NO must contain exactly 10 digits.`,
          );
        if (!isValidAadhaar(aadhaar))
          validationErrors.push(
            `Row ${rowNumber}: AADHAAR NO must contain exactly 12 digits.`,
          );
      });
      if (bulkValidationResponse(validationErrors, res)) return;

      const pool = await sql.connect(sqlConfig);
      const checkedContractors = new Set();
      const unavailableContractors = new Set();
      for (const row of sheetData) {
        const locationCode = authorizedLocationCode;
        const contractor = toTitleCase(sanitizeValue(row["CONTRACTOR"]));
        const contractorKey = `${locationCode}:${contractor.toLowerCase()}`;
        if (checkedContractors.has(contractorKey)) continue;
        checkedContractors.add(contractorKey);

        const contractorResult = await pool
          .request()
          .input("locationCode", sql.NVarChar, locationCode)
          .input("contractor", sql.NVarChar, contractor).query(`
          SELECT TOP 1 ID
          FROM dbo.ContractorCredentials
          WHERE LOCATION_CODE = @locationCode
            AND UPPER(LTRIM(RTRIM(CONTRACTOR_NAME))) = UPPER(@contractor)
        `);
        if (!contractorResult.recordset.length) {
          unavailableContractors.add(contractor);
        }
      }
      if (unavailableContractors.size) {
        return res.status(400).json({
          success: false,
          message: [...unavailableContractors]
            .map(
              (contractor) =>
                `Contractor ${contractor} not available in ContractorCredentials database`,
            )
            .join("; "),
        });
      }

      let count = 0;
      let responseText = "";
      for (const row of sheetData) {
        try {
          const locationCode = authorizedLocationCode;
          const labourName = toProperCase(
            sanitizeValue(row["WORKER NAME"])?.replace(/\s+/g, " "),
          );
          const contractor = toTitleCase(sanitizeValue(row["CONTRACTOR"]));
          const mobile = sanitizeValue(row["MOBILE NO"]);
          const aadhaar = sanitizeValue(row["AADHAAR NO"]);
          const address =
            sanitizeValue(row["ADDRESS"])
              ?.replace(/\s+/g, " ")
              .toLowerCase()
              .replace(/\b\w/g, (char) => char.toUpperCase()) || "";

          await pool
            .request()
            .input("locationCode", sql.VarChar, locationCode)
            .input("labourName", sql.VarChar, labourName)
            .input("contractor", sql.VarChar, contractor)
            .input("mobile", sql.VarChar, mobile)
            .input("aadhaar", sql.VarChar, aadhaar)
            .input("address", sql.VarChar, address).query(`
                INSERT INTO LabourMasterRecord (LOCATION_CODE, LABOUR_NAME, CONTRACTOR, MOBILE_NO, AADHAAR_NO, ADDRESS)
                VALUES (@locationCode, @labourName, @contractor, @mobile, @aadhaar, @address)
                `);
        } catch (err) {
          // Check if the error is specifically a unique constraint violation
          if (err.number === 2627 || err.number === 2601) {
            count = count + 1;
            responseText = `${err.message}`;
            console.warn(
              `Skipping duplicate row. Identifier already exists. Detail: ${err.message}`,
            );
            continue; // This skips the current bad row and moves to the next Excel row safely!
          }

          // If it's a different error (e.g., connection drop, bad data type), you might want to throw it
          throw err;
        }
      }

      res.status(200).json({
        success: true,
        message: `${count != sheetData.length ? `Successfully imported ${sheetData.length - count} records into Azure SQL!` : ""}\n${count > 0 ? `Upload failed for ${count} records due to ${responseText}` : ""}`,
      });
    } catch (error) {
      console.error("Excel import failed:", error);
      res.status(500).json({ error: error.message });
    }
  },
);

app.post("/api/upload-labour-single", async (req, res) => {
  try {
    const bodyData = req.body || {};

    const sqlConfig = {
      user: process.env.AZURE_SQL_USER,
      password: process.env.AZURE_SQL_PASSWORD,
      server: process.env.AZURE_SQL_SERVER,
      database: process.env.AZURE_SQL_DATABASE,
      options: {
        encrypt: process.env.AZURE_SQL_ENCRYPT !== "false",
        trustServerCertificate: process.env.AZURE_SQL_TRUST_CERT === "true",
      },
    };
    await sql.connect(sqlConfig);
    const request = new sql.Request();
    request.input(
      "locationCode",
      sql.NVarChar,
      bodyData["locationCode"]?.trim() || null,
    );
    request.input(
      "contractor",
      sql.NVarChar,
      bodyData["contractor"]?.trim() || null,
    );
    request.input(
      "labourName",
      sql.NVarChar,
      bodyData["labourName"]?.trim() || null,
    );
    request.input(
      "mobileNo",
      sql.NVarChar,
      bodyData["mobileNo"]?.trim() || null,
    );
    request.input(
      "aadhaarNo",
      sql.NVarChar,
      bodyData["aadhaarNo"]?.trim() || null,
    );
    request.input("address", sql.NVarChar, bodyData["address"]?.trim() || null);

    const insertSql = `INSERT INTO dbo.LabourMasterRecord (
        LOCATION_CODE, LABOUR_NAME, CONTRACTOR, MOBILE_NO, AADHAAR_NO, ADDRESS
      ) VALUES (@locationCode, @labourName, @contractor, @mobileNo, @aadhaarNo,
        @address)`;
    await request.query(insertSql);

    res.status(200).json({ success: true });
  } catch (error) {
    console.error("Upload error:", error);
    res.status(500).json({ error: error.message });
  }
});

app.get("/api/labour-master-data", (req, res) => {
  (async () => {
    try {
      const { location_code, contractor } = req.query;
      let whereClauses = [];
      let query = "SELECT * FROM LabourMasterRecord";
      if (location_code) {
        whereClauses.push(
          `LOCATION_CODE = '${location_code.replace(/'/g, "''")}'`,
        );
      }
      if (contractor) {
        whereClauses.push(`CONTRACTOR = '${contractor.replace(/'/g, "''")}'`);
      }
      if (whereClauses.length > 0) {
        query += " WHERE " + whereClauses.join(" AND ");
      }

      await sql.connect(sqlConfig);
      const result = await sql.query(query);
      res.json(result.recordset);
    } catch (error) {
      console.error("Query error:", error);
      res.status(500).json({ error: error.message });
    }
  })();
});

app.post(
  "/api/upload-contractor-excel",
  uploadExcel.single("excel_file"),
  trimRequestBody,
  async (req, res) => {
    try {
      if (!req.file)
        return res
          .status(400)
          .json({ success: false, message: "No file uploaded" });
      const workbook = req.file.buffer
        ? xlsx.read(req.file.buffer, { type: "buffer" })
        : xlsx.readFile(req.file.path);
      const sheetName = workbook.SheetNames[0];
      if (!sheetName)
        return res
          .status(400)
          .json({ success: false, message: "Excel file contains no sheets" });
      const sheetData = xlsx.utils
        .sheet_to_json(workbook.Sheets[sheetName])
        .map(trimTextValues);
      if (!Array.isArray(sheetData) || sheetData.length === 0) {
        return res
          .status(400)
          .json({ success: false, message: "Excel sheet is empty or invalid" });
      }
      const authorizedLocationCode = validateExcelUploadLocation(
        req,
        res,
        sheetData,
      );
      if (!authorizedLocationCode) return;

      const validationErrors = [];
      sheetData.forEach((row, index) => {
        const rowNumber = index + 2;
        const mailID = sanitizeValue(row["MAIL ID"]);
        const mobile = sanitizeValue(row["MOBILE NO"]);
        if (!isValidEmail(mailID))
          validationErrors.push(
            `Row ${rowNumber}: MAIL ID must be a valid email address.`,
          );
        if (!isValidMobile(mobile))
          validationErrors.push(
            `Row ${rowNumber}: MOBILE NO must contain exactly 10 digits.`,
          );
      });
      if (bulkValidationResponse(validationErrors, res)) return;

      const pool = await sql.connect(sqlConfig);
      let duplicateCount = 0;
      for (const row of sheetData) {
        try {
          await pool
            .request()
            .input("locationCode", sql.NVarChar, authorizedLocationCode)
            .input(
              "contractorName",
              sql.NVarChar,
              toTitleCase(sanitizeValue(row["CONTRACTOR NAME"])),
            )
            .input(
              "mailID",
              sql.NVarChar,
              sanitizeValue(row["MAIL ID"])?.toLowerCase(),
            )
            .input("mobileNo", sql.NVarChar, sanitizeValue(row["MOBILE NO"]))
            .query(`
            INSERT INTO dbo.ContractorCredentials (LOCATION_CODE, CONTRACTOR_NAME, MAIL_ID, MOBILE_NO)
            VALUES (@locationCode, @contractorName, @mailID, @mobileNo)
          `);
        } catch (error) {
          if (error.number === 2627 || error.number === 2601) {
            duplicateCount += 1;
            continue;
          }
          throw error;
        }
      }
      return res.json({
        success: true,
        message: `Successfully imported ${sheetData.length - duplicateCount} contractor records${duplicateCount ? `; skipped ${duplicateCount} duplicate records` : ""}.`,
      });
    } catch (error) {
      console.error("Contractor Excel import failed:", error);
      return res.status(500).json({ error: error.message });
    }
  },
);

app.post("/api/upload-contractor-single", async (req, res) => {
  try {
    const bodyData = req.body || {};
    const mailID = String(bodyData["mailID"] || "")
      .trim()
      .toLowerCase();
    if (!isValidEmail(mailID)) {
      return res
        .status(400)
        .json({ error: "Please provide a valid contractor email address." });
    }

    const sqlConfig = {
      user: process.env.AZURE_SQL_USER,
      password: process.env.AZURE_SQL_PASSWORD,
      server: process.env.AZURE_SQL_SERVER,
      database: process.env.AZURE_SQL_DATABASE,
      options: {
        encrypt: process.env.AZURE_SQL_ENCRYPT !== "false",
        trustServerCertificate: process.env.AZURE_SQL_TRUST_CERT === "true",
      },
    };
    await sql.connect(sqlConfig);
    const request = new sql.Request();
    request.input(
      "locationCode",
      sql.NVarChar,
      bodyData["locationCode"]?.trim() || null,
    );
    request.input(
      "contractorName",
      sql.NVarChar,
      bodyData["contractorName"]?.trim() || null,
    );
    request.input("mailID", sql.NVarChar, mailID);
    request.input(
      "mobileNo",
      sql.NVarChar,
      bodyData["mobileNo"]?.trim() || null,
    );

    const insertSql = `INSERT INTO dbo.ContractorCredentials (
        LOCATION_CODE, CONTRACTOR_NAME, MAIL_ID, MOBILE_NO) 
        VALUES (@locationCode, @contractorName, @mailID, @mobileNo)`;
    await request.query(insertSql);

    return res.status(200).json({ success: true });
  } catch (error) {
    console.error("Upload error:", error);
    res.status(500).json({ error: error.message });
  }
});

app.get("/api/contractor-master-data", (req, res) => {
  (async () => {
    try {
      await sql.connect(sqlConfig);
      const locationCode = String(req.query.locationCode || "").trim();
      const request = new sql.Request();
      request.input("locationCode", sql.NVarChar, locationCode);
      const result = await request.query(`
        SELECT * FROM ContractorCredentials
        WHERE (@locationCode = '' OR LOCATION_CODE = @locationCode)
      `);
      res.json(result.recordset);
    } catch (error) {
      console.error("Query error:", error);
      res.status(500).json({ error: error.message });
    }
  })();
});

app.patch("/api/contractor-master-data/:id", async (req, res) => {
  try {
    if (String(req.get("x-user-role") || "").toUpperCase() !== "SUPER_ADMIN") {
      return res
        .status(403)
        .json({ error: "Only a super user can edit contractor records." });
    }

    const id = Number(req.params.id);
    const locationCode = String(req.body?.locationCode || "").trim();
    const contractorName = String(req.body?.contractorName || "").trim();
    const mailID = String(req.body?.mailID || "")
      .trim()
      .toLowerCase();
    const mobileNo = String(req.body?.mobileNo || "").trim();
    if (
      !Number.isInteger(id) ||
      id <= 0 ||
      !locationCode ||
      !contractorName ||
      !isValidEmail(mailID) ||
      !/^\d{10}$/.test(mobileNo)
    ) {
      return res.status(400).json({ error: "Enter valid contractor details." });
    }

    await sql.connect(sqlConfig);
    const request = new sql.Request();
    request.input("id", sql.Int, id);
    request.input("locationCode", sql.NVarChar, locationCode);
    request.input("contractorName", sql.NVarChar, contractorName);
    request.input("mailID", sql.NVarChar, mailID);
    request.input("mobileNo", sql.NVarChar, mobileNo);
    const result = await request.query(`
      UPDATE dbo.ContractorCredentials
      SET CONTRACTOR_NAME = @contractorName, MAIL_ID = @mailID, MOBILE_NO = @mobileNo
      WHERE ID = @id AND LOCATION_CODE = @locationCode
    `);
    if (result.rowsAffected[0] === 0) {
      return res
        .status(404)
        .json({ error: "Contractor record not found for this location." });
    }
    return res.json({ success: true });
  } catch (error) {
    console.error("Contractor update error:", error);
    return res.status(500).json({ error: error.message });
  }
});

app.patch("/api/contractor-master-data/:id/status", async (req, res) => {
  try {
    if (
      String(req.get("x-user-role") || "").toUpperCase() !== "SUPER_ADMIN" &&
      String(req.get("x-user-role") || "").toUpperCase() !== "ADMIN" &&
      String(req.get("x-user-role") || "").toUpperCase() !== "SECURITY"
    ) {
      return res
        .status(403)
        .json({
          error: "Only a admin or security user can change contractor status.",
        });
    }

    const contractorId = Number(req.params.id);
    const status = String(req.body?.status || "")
      .trim()
      .toUpperCase();
    if (!Number.isInteger(contractorId) || contractorId <= 0) {
      return res.status(400).json({ error: "Invalid contractor id." });
    }
    if (!["ACTIVE", "INACTIVE"].includes(status)) {
      return res.status(400).json({ error: "Invalid contractor status." });
    }

    await sql.connect(sqlConfig);
    const request = new sql.Request();
    request.input("id", sql.Int, contractorId);
    request.input("status", sql.NVarChar, status);
    const result = await request.query(
      "UPDATE dbo.ContractorCredentials SET [STATUS] = @status WHERE ID = @id",
    );
    if (result.rowsAffected[0] === 0) {
      return res.status(404).json({ error: "Contractor record not found." });
    }

    return res.status(200).json({ success: true, id: contractorId, status });
  } catch (error) {
    console.error("Contractor status update error:", error);
    res.status(500).json({ error: error.message });
  }
});

app.delete("/api/contractor-master-data/:id", async (req, res) => {
  try {
    if (String(req.get("x-user-role") || "").toUpperCase() !== "SUPER_ADMIN") {
      return res
        .status(403)
        .json({ error: "Only a super user can delete contractor records." });
    }

    const id = Number(req.params.id);
    const locationCode = String(req.body?.locationCode || "").trim();
    if (!Number.isInteger(id) || id <= 0 || !locationCode) {
      return res
        .status(400)
        .json({ error: "Invalid contractor record or location." });
    }

    await sql.connect(sqlConfig);
    const request = new sql.Request();
    request.input("id", sql.Int, id);
    request.input("locationCode", sql.NVarChar, locationCode);
    const result = await request.query(
      "DELETE FROM dbo.ContractorCredentials WHERE ID = @id AND LOCATION_CODE = @locationCode",
    );
    if (result.rowsAffected[0] === 0) {
      return res
        .status(404)
        .json({ error: "Contractor record not found for this location." });
    }
    return res.json({ success: true, id });
  } catch (error) {
    console.error("Contractor delete error:", error);
    return res.status(500).json({ error: error.message });
  }
});

app.patch("/api/labour-master-data/:id", async (req, res) => {
  try {
    // if (String(req.get("x-user-role") || "").toUpperCase() !== "SUPER_ADMIN") {
    //   return res.status(403).json({ error: "Only a super user can edit worker records." });
    // }
    const id = Number(req.params.id);
    const locationCode = String(req.body?.locationCode || "").trim();
    const contractor = String(req.body?.contractor || "").trim();
    const labourName = String(req.body?.labourName || "").trim();
    const mobileNo = String(req.body?.mobileNo || "").trim();
    const aadhaarNo = String(req.body?.aadhaarNo || "").trim();
    const address = String(req.body?.address || "").trim();
    if (
      !Number.isInteger(id) ||
      id <= 0 ||
      !locationCode ||
      !contractor ||
      !labourName ||
      !/^\d{10}$/.test(mobileNo) ||
      !aadhaarNo ||
      !address
    ) {
      return res.status(400).json({ error: "Enter valid worker details." });
    }

    await sql.connect(sqlConfig);
    const request = new sql.Request();
    request.input("id", sql.Int, id);
    request.input("locationCode", sql.NVarChar, locationCode);
    request.input("contractor", sql.NVarChar, contractor);
    request.input("labourName", sql.NVarChar, labourName);
    request.input("mobileNo", sql.NVarChar, mobileNo);
    request.input("aadhaarNo", sql.NVarChar, aadhaarNo);
    request.input("address", sql.NVarChar, address);
    const result = await request.query(`
      UPDATE dbo.LabourMasterRecord
      SET LABOUR_NAME = @labourName, CONTRACTOR = @contractor,
          MOBILE_NO = @mobileNo, AADHAAR_NO = @aadhaarNo, ADDRESS = @address
      WHERE ID = @id AND LOCATION_CODE = @locationCode
    `);
    if (result.rowsAffected[0] === 0) {
      return res
        .status(404)
        .json({ error: "Worker record not found for this location." });
    }
    return res.json({ success: true });
  } catch (error) {
    console.error("Worker update error:", error);
    return res.status(500).json({ error: error.message });
  }
});

app.delete("/api/labour-master-data/:id", async (req, res) => {
  try {
    if (String(req.get("x-user-role") || "").toUpperCase() !== "SUPER_ADMIN") {
      return res
        .status(403)
        .json({ error: "Only a super user can delete worker records." });
    }

    const id = Number(req.params.id);
    const locationCode = String(req.body?.locationCode || "").trim();
    if (!Number.isInteger(id) || id <= 0 || !locationCode) {
      return res
        .status(400)
        .json({ error: "Invalid worker record or location." });
    }

    await sql.connect(sqlConfig);
    const request = new sql.Request();
    request.input("id", sql.Int, id);
    request.input("locationCode", sql.NVarChar, locationCode);
    const result = await request.query(
      "DELETE FROM dbo.LabourMasterRecord WHERE ID = @id AND LOCATION_CODE = @locationCode",
    );
    if (result.rowsAffected[0] === 0) {
      return res
        .status(404)
        .json({ error: "Worker record not found for this location." });
    }
    return res.json({ success: true, id });
  } catch (error) {
    console.error("Worker delete error:", error);
    return res.status(500).json({ error: error.message });
  }
});

app.get("/api/locations-master", (req, res) => {
  (async () => {
    try {
      await sql.connect(sqlConfig);
      const result = await sql.query("SELECT * FROM LocationMasterDatabase");
      res.json(result.recordset);
    } catch (error) {
      console.error("Query error:", error);
      res.status(500).json({ error: error.message });
    }
  })();
});

app.get("/api/utility-locations", (req, res) => {
  (async () => {
    try {
      await sql.connect(sqlConfig);
      const result = await sql.query(
        "SELECT ID, STATE_OFFICE, LOCATION_NAME, LOCATION_CODE, ADMIN_MAIL_ID FROM IOCLUtilityCredentials",
      );
      res.json(result.recordset);
    } catch (error) {
      console.error("Query error:", error);
      res.status(500).json({ error: error.message });
    }
  })();
});

app.get("/api/root-admin/utility-locations", requireRootAdmin, async (req, res) => {
  try {
    await sql.connect(sqlConfig);
    const applicationColumns = APPLICATIONS.flatMap((application) => [
      application.startedAtColumn,
      application.paidOnColumn,
      application.validTillColumn,
    ]);
    const result = await sql.query(`
      SELECT ID, STATE_OFFICE, LOCATION_NAME, LOCATION_CODE, ADMIN_MAIL_ID,
             ACTIVE, LOCAL_LANGUAGE_CODE, TRIAL_ELIGIBLE, TRIAL_STARTED_AT, TRIAL_ENDS_AT,
             ${applicationColumns.join(", ")}
      FROM dbo.IOCLUtilityCredentials
      ORDER BY STATE_OFFICE, LOCATION_NAME
    `);
    const pricing = await sql.query(`
      SELECT PLAN_CODE, PLAN_NAME, ANNUAL_PRICE, IS_BUNDLE, IS_ACTIVE
      FROM dbo.IOCLUtilityApplicationPricing
      ORDER BY IS_BUNDLE, PLAN_CODE
    `);
    return res.json({
      success: true,
      locations: result.recordset.map((location) => {
        const entitlements = getLocationEntitlements(location);
        return {
          ...location,
          isAllPaid: entitlements.isAllPaid,
          applicationStatuses: Object.fromEntries(
            entitlements.applications.map((application) => [
              application.code,
              application.status,
            ]),
          ),
        };
      }),
      pricing: pricing.recordset,
    });
  } catch (error) {
    console.error("Root admin location list error:", error);
    return res.status(500).json({
      success: false,
      message: "Unable to load location access records.",
    });
  }
});

app.patch(
  "/api/root-admin/utility-locations/:id/access",
  requireRootAdmin,
  async (req, res) => {
    const locationId = Number(req.params.id);
    if (!Number.isInteger(locationId) || locationId <= 0) {
      return res.status(400).json({
        success: false,
        message: "Invalid location ID.",
      });
    }

    const requestBody =
      req.body && typeof req.body === "object" ? req.body : {};
    const assignments = [];
    const boundValues = [];

    const addValue = (column, parameter, type, value) => {
      assignments.push(`${column} = @${parameter}`);
      boundValues.push({ parameter, type, value });
    };

    if (Object.prototype.hasOwnProperty.call(requestBody, "active")) {
      const active = String(requestBody.active || "")
        .trim()
        .toUpperCase();
      if (!["Y", "N"].includes(active)) {
        return res.status(400).json({
          success: false,
          message: "Location access must be Y or N.",
        });
      }
      addValue("ACTIVE", "active", sql.NVarChar(1), active);
    }
    if (Object.prototype.hasOwnProperty.call(requestBody, "adminMailId")) {
      const adminMailId =
        typeof requestBody.adminMailId === "string"
          ? requestBody.adminMailId.trim().toLowerCase()
          : "";
      if (!isValidEmail(adminMailId)) {
        return res.status(400).json({
          success: false,
          message: "Enter a valid admin email address.",
        });
      }
      addValue("ADMIN_MAIL_ID", "adminMailId", sql.NVarChar, adminMailId);
    }
    if (Object.prototype.hasOwnProperty.call(requestBody, "localLanguageCode")) {
      const language = requestBody.localLanguageCode;
      if (!LANGUAGES.some((item) => item.code === language)) {
        return res.status(400).json({
          success: false,
          message: "Choose a supported location language.",
        });
      }
      addValue("LOCAL_LANGUAGE_CODE", "localLanguageCode", sql.NVarChar(10), language);
    }
    if (Object.prototype.hasOwnProperty.call(requestBody, "trialEligible")) {
      if (typeof requestBody.trialEligible !== "boolean") {
        return res.status(400).json({
          success: false,
          message: "Legacy access must be true or false.",
        });
      }
      addValue(
        "TRIAL_ELIGIBLE",
        "trialEligible",
        sql.Bit,
        requestBody.trialEligible,
      );
    }
    if (Object.prototype.hasOwnProperty.call(requestBody, "trialStartedAt")) {
      try {
        const trialStartedAt = parseRootDate(
          requestBody.trialStartedAt,
          "Trial start date",
        );
        if (!trialStartedAt) {
          return res.status(400).json({
            success: false,
            message: "Trial start date cannot be cleared.",
          });
        }
        addValue(
          "TRIAL_STARTED_AT",
          "trialStartedAt",
          sql.DateTime2,
          trialStartedAt,
        );
      } catch (error) {
        return res.status(error.status || 400).json({
          success: false,
          message: error.message,
        });
      }
    }

    const applicationUpdates = requestBody.applications;
    if (
      applicationUpdates !== undefined &&
      (!applicationUpdates ||
        typeof applicationUpdates !== "object" ||
        Array.isArray(applicationUpdates))
    ) {
      return res.status(400).json({
        success: false,
        message: "Application updates must be an object keyed by application code.",
      });
    }

    for (const application of APPLICATIONS) {
      const update = applicationUpdates?.[application.code];
      if (!update || typeof update !== "object" || Array.isArray(update)) {
        continue;
      }

      const paidOnKey = `${application.code}_paidOn`;
      if (Object.prototype.hasOwnProperty.call(update, "paidOn")) {
        try {
          const paidOn = parseRootDate(
            update.paidOn,
            `${application.name} paid date`,
          );
          addValue(
            application.paidOnColumn,
            paidOnKey,
            sql.DateTime2,
            paidOn,
          );
        } catch (error) {
          return res.status(error.status || 400).json({
            success: false,
            message: error.message,
          });
        }
      }
    }

    if (!assignments.length) {
      return res.status(400).json({
        success: false,
        message: "No location access changes were provided.",
      });
    }

    const transaction = new sql.Transaction();
    let transactionStarted = false;
    try {
      await sql.connect(sqlConfig);
      await transaction.begin();
      transactionStarted = true;

      if (assignments.length) {
        const request = new sql.Request(transaction);
        request.input("locationId", sql.Int, locationId);
        for (const value of boundValues) {
          request.input(value.parameter, value.type, value.value);
        }
        const result = await request.query(`
          UPDATE dbo.IOCLUtilityCredentials
          SET ${assignments.join(", ")}
          WHERE ID = @locationId
        `);
        if (result.rowsAffected[0] === 0) {
          await transaction.rollback();
          transactionStarted = false;
          return res.status(404).json({
            success: false,
            message: "Location was not found.",
          });
        }
      }

      await transaction.commit();
      transactionStarted = false;
      return res.json({ success: true, id: locationId });
    } catch (error) {
      if (transactionStarted) await transaction.rollback();
      console.error("Root admin location update error:", error);
      return res.status(500).json({
        success: false,
        message: "Unable to update location access.",
      });
    }
  },
);

app.get("/api/root-admin/location-master", requireRootAdmin, async (req, res) => {
  try {
    await sql.connect(sqlConfig);
    const result = await sql.query(`
      SELECT ID, STATE_OFFICE, LOCATION_NAME, LOCATION_CODE, CREATED_AT
      FROM dbo.LocationMasterDatabase
      ORDER BY STATE_OFFICE, LOCATION_NAME
    `);
    return res.json({ success: true, locations: result.recordset });
  } catch (error) {
    console.error("Root admin location master list error:", error);
    return res.status(500).json({
      success: false,
      message: "Unable to load the location master list.",
    });
  }
});

app.post(
  "/api/root-admin/location-master",
  requireRootAdmin,
  async (req, res) => {
    const stateOffice = String(req.body.stateOffice || "").trim();
    const locationName = String(req.body.locationName || "").trim();
    const locationCode = String(req.body.locationCode || "").trim();
    if (!stateOffice || !locationName) {
      return res.status(400).json({
        success: false,
        message: "State office and location name are required.",
      });
    }
    if (stateOffice.length > 100 || locationName.length > 150 || locationCode.length > 50) {
      return res.status(400).json({
        success: false,
        message: "One or more location fields exceed their maximum length.",
      });
    }

    try {
      await sql.connect(sqlConfig);
      const request = new sql.Request();
      request.input("stateOffice", sql.NVarChar(100), stateOffice);
      request.input("locationName", sql.NVarChar(150), locationName);
      request.input(
        "locationCode",
        sql.NVarChar(50),
        locationCode || null,
      );
      const duplicate = await request.query(`
        SELECT TOP 1 ID
        FROM dbo.LocationMasterDatabase
        WHERE LOWER(LTRIM(RTRIM(LOCATION_NAME))) = LOWER(@locationName)
          OR (@locationCode IS NOT NULL AND LOCATION_CODE = @locationCode)
      `);
      if (duplicate.recordset.length) {
        return res.status(409).json({
          success: false,
          message: "A location with this name or code already exists.",
        });
      }

      const insertRequest = new sql.Request();
      insertRequest.input("stateOffice", sql.NVarChar(100), stateOffice);
      insertRequest.input("locationName", sql.NVarChar(150), locationName);
      insertRequest.input(
        "locationCode",
        sql.NVarChar(50),
        locationCode || null,
      );
      const result = await insertRequest.query(`
        INSERT INTO dbo.LocationMasterDatabase
          (STATE_OFFICE, LOCATION_NAME, LOCATION_CODE)
        OUTPUT INSERTED.ID, INSERTED.STATE_OFFICE, INSERTED.LOCATION_NAME,
               INSERTED.LOCATION_CODE, INSERTED.CREATED_AT
        VALUES (@stateOffice, @locationName, @locationCode)
      `);
      return res.status(201).json({
        success: true,
        location: result.recordset[0],
      });
    } catch (error) {
      console.error("Root admin location master create error:", error);
      return res.status(500).json({
        success: false,
        message: "Unable to add the master location.",
      });
    }
  },
);

app.patch(
  "/api/root-admin/location-master/:id",
  requireRootAdmin,
  async (req, res) => {
    const id = Number(req.params.id);
    const stateOffice = String(req.body.stateOffice || "").trim();
    const locationName = String(req.body.locationName || "").trim();
    const locationCode = String(req.body.locationCode || "").trim();
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ success: false, message: "Invalid location ID." });
    }
    if (!stateOffice || !locationName) {
      return res.status(400).json({
        success: false,
        message: "State office and location name are required.",
      });
    }
    if (stateOffice.length > 100 || locationName.length > 150 || locationCode.length > 50) {
      return res.status(400).json({
        success: false,
        message: "One or more location fields exceed their maximum length.",
      });
    }

    try {
      await sql.connect(sqlConfig);
      const request = new sql.Request();
      request.input("id", sql.Int, id);
      request.input("stateOffice", sql.NVarChar(100), stateOffice);
      request.input("locationName", sql.NVarChar(150), locationName);
      request.input("locationCode", sql.NVarChar(50), locationCode || null);
      const duplicate = await request.query(`
        SELECT TOP 1 ID
        FROM dbo.LocationMasterDatabase
        WHERE ID <> @id
          AND (
            LOWER(LTRIM(RTRIM(LOCATION_NAME))) = LOWER(@locationName)
            OR (@locationCode IS NOT NULL AND LOCATION_CODE = @locationCode)
          )
      `);
      if (duplicate.recordset.length) {
        return res.status(409).json({
          success: false,
          message: "A location with this name or code already exists.",
        });
      }

      const updateRequest = new sql.Request();
      updateRequest.input("id", sql.Int, id);
      updateRequest.input("stateOffice", sql.NVarChar(100), stateOffice);
      updateRequest.input("locationName", sql.NVarChar(150), locationName);
      updateRequest.input("locationCode", sql.NVarChar(50), locationCode || null);
      const result = await updateRequest.query(`
        UPDATE dbo.LocationMasterDatabase
        SET STATE_OFFICE = @stateOffice,
            LOCATION_NAME = @locationName,
            LOCATION_CODE = @locationCode
        WHERE ID = @id
      `);
      if (!result.rowsAffected[0]) {
        return res.status(404).json({
          success: false,
          message: "Master location was not found.",
        });
      }
      return res.json({ success: true, id });
    } catch (error) {
      console.error("Root admin location master update error:", error);
      return res.status(500).json({
        success: false,
        message: "Unable to update the master location.",
      });
    }
  },
);

app.delete(
  "/api/root-admin/location-master/:id",
  requireRootAdmin,
  async (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ success: false, message: "Invalid location ID." });
    }

    try {
      await sql.connect(sqlConfig);
      const request = new sql.Request();
      request.input("id", sql.Int, id);
      const location = await request.query(`
        SELECT LOCATION_NAME, LOCATION_CODE
        FROM dbo.LocationMasterDatabase
        WHERE ID = @id
      `);
      if (!location.recordset.length) {
        return res.status(404).json({
          success: false,
          message: "Master location was not found.",
        });
      }
      const referenceRequest = new sql.Request();
      referenceRequest.input(
        "locationName",
        sql.NVarChar(150),
        location.recordset[0].LOCATION_NAME,
      );
      referenceRequest.input(
        "locationCode",
        sql.NVarChar(50),
        location.recordset[0].LOCATION_CODE || null,
      );
      const registered = await referenceRequest.query(`
        SELECT TOP 1 ID
        FROM dbo.IOCLUtilityCredentials
        WHERE LOCATION_NAME = @locationName
          OR (@locationCode IS NOT NULL AND LOCATION_CODE = @locationCode)
      `);
      if (registered.recordset.length) {
        return res.status(409).json({
          success: false,
          message: "This location is referenced by a registered utility location and cannot be deleted.",
        });
      }

      const deleteRequest = new sql.Request();
      deleteRequest.input("id", sql.Int, id);
      await deleteRequest.query(`
        DELETE FROM dbo.LocationMasterDatabase WHERE ID = @id
      `);
      return res.json({ success: true, id });
    } catch (error) {
      console.error("Root admin location master delete error:", error);
      return res.status(500).json({
        success: false,
        message: "Unable to delete the master location.",
      });
    }
  },
);

app.post("/api/utility-locations/register", async (req, res) => {
  try {
    const stateOffice = String(req.body.stateOffice || "").trim();
    const locationName = String(req.body.locationName || "").trim();
    const locationCode = String(req.body.locationCode || "").trim();
    const passcode = String(req.body.passcode || "").trim();
    const adminMailId = String(req.body.adminMailId || "")
      .trim()
      .toLowerCase();

    if (
      !stateOffice ||
      !locationName ||
      !locationCode ||
      !passcode ||
      !adminMailId
    ) {
      return res
        .status(400)
        .json({
          success: false,
          message: "All location registration fields are required.",
        });
    }
    if (!isValidEmail(adminMailId)) {
      return res
        .status(400)
        .json({
          success: false,
          message: "Enter a valid admin email address.",
        });
    }

    await sql.connect(sqlConfig);
    const request = new sql.Request();
    request.input("stateOffice", sql.NVarChar, stateOffice);
    request.input("locationName", sql.NVarChar, locationName);
    request.input("locationCode", sql.NVarChar, locationCode);
    request.input("passcode", sql.NVarChar, passcode);
    request.input("adminMailId", sql.NVarChar, adminMailId);
    const existing = await request.query(`
      SELECT TOP 1 ID
      FROM IOCLUtilityCredentials
      WHERE LOCATION_CODE = @locationCode OR LOCATION_NAME = @locationName
    `);

    if (existing.recordset?.length) {
      return res
        .status(409)
        .json({
          success: false,
          message: "A location with this name or code already exists.",
        });
    }

    await request.query(`
      INSERT INTO IOCLUtilityCredentials
        (STATE_OFFICE, LOCATION_NAME, PASSCODE, LOCATION_CODE, ADMIN_MAIL_ID, ACTIVE, TRIAL_ELIGIBLE)
      VALUES (@stateOffice, @locationName, @passcode, @locationCode, @adminMailId, 'N', 0)
    `);
    return res
      .status(201)
      .json({
        success: true,
        message:
          "Registration successful. Please ask the administrator to activate your location.",
      });
  } catch (error) {
    console.error("Location registration error:", error);
    return res
      .status(500)
      .json({ success: false, message: "Unable to register the location." });
  }
});

app.post("/api/utility-locations/change/request-otp", async (req, res) => {
  try {
    const locationName = String(req.body.locationName || "").trim();
    const currentEmail = String(req.body.currentEmail || "")
      .trim()
      .toLowerCase();
    if (!locationName || !currentEmail) {
      return res
        .status(400)
        .json({
          success: false,
          message: "Location and current admin email are required.",
        });
    }
    if (!isValidEmail(currentEmail)) {
      return res
        .status(400)
        .json({
          success: false,
          message: "Enter a valid current admin email address.",
        });
    }

    if (!isBusinessEmail(currentEmail)) {
      return res
        .status(400)
        .json({
          success: false,
          message: "Admin email must be a business email address.",
        });
    }

    await sql.connect(sqlConfig);
    const request = new sql.Request();
    request.input("locationName", sql.NVarChar, locationName);
    request.input("currentEmail", sql.NVarChar, currentEmail);
    const result = await request.query(`
      SELECT TOP 1 LOCATION_CODE
      FROM IOCLUtilityCredentials
      WHERE LOCATION_NAME = @locationName
        AND LOWER(LTRIM(RTRIM(ADMIN_MAIL_ID))) = @currentEmail
        AND ACTIVE = 'Y'
    `);
    if (!result.recordset?.length) {
      return res
        .status(404)
        .json({
          success: false,
          message: "Current admin email does not match this location.",
        });
    }

    const otp = generateOtp();
    const locationCode = result.recordset[0].LOCATION_CODE;
    otpStore[`location:${currentEmail}:${locationCode}`] = {
      otp,
      expiresAt: Date.now() + 5 * 60 * 1000,
    };
    await transporter.sendMail({
      from: '"IOCL Utility App" <ioclcbe4149@gmail.com>',
      to: currentEmail,
      subject: "Location credential change verification",
      text: `Your OTP for the location credential change in the IOCL Utility App is ${otp}. It is valid for 5 minutes. If you did not request this change, please ignore this email.`,
      html: `<div style="font-family: Arial, sans-serif; max-width: 420px; margin: 0 auto; padding: 20px; border: 1px solid #ddd; border-radius: 8px;">
          <h3 style="margin-bottom: 12px; color: #1a73e8;">Credential Change OTP</h3>
          <p>Your OTP is:</p>
          <p style="font-size: 28px; font-weight: bold; letter-spacing: 4px; margin: 16px 0;">${otp}</p>
          <p>This OTP is valid for 5 minutes.</p>
          <p style="color: #666; font-size: 12px;">If you did not request this change, please ignore this email.</p>
        </div>`,
    });
    return res.json({
      success: true,
      message: "OTP sent to the current admin email.",
    });
  } catch (error) {
    console.error("Location change OTP error:", error);
    return res
      .status(500)
      .json({ success: false, message: "Unable to send verification OTP." });
  }
});

app.post(
  "/api/utility-locations/change/request-new-email-otp",
  async (req, res) => {
    try {
      const locationName = String(req.body.locationName || "").trim();
      const currentEmail = String(req.body.currentEmail || "")
        .trim()
        .toLowerCase();
      const newAdminMailId = String(req.body.newAdminMailId || "")
        .trim()
        .toLowerCase();
      if (!locationName || !currentEmail || !newAdminMailId) {
        return res
          .status(400)
          .json({
            success: false,
            message:
              "Location, current email, and new admin email are required.",
          });
      }
      if (!isValidEmail(currentEmail) || !isValidEmail(newAdminMailId)) {
        return res
          .status(400)
          .json({ success: false, message: "Enter valid email addresses." });
      }
      if (!isBusinessEmail(newAdminMailId)) {
        return res
          .status(400)
          .json({
            success: false,
            message: "The new admin email must be a business email address.",
          });
      }

      await sql.connect(sqlConfig);
      const request = new sql.Request();
      request.input("locationName", sql.NVarChar, locationName);
      request.input("currentEmail", sql.NVarChar, currentEmail);
      const result = await request.query(`
      SELECT TOP 1 LOCATION_CODE
      FROM IOCLUtilityCredentials
      WHERE LOCATION_NAME = @locationName
        AND LOWER(LTRIM(RTRIM(ADMIN_MAIL_ID))) = @currentEmail
        AND ACTIVE = 'Y'
    `);
      if (!result.recordset?.length) {
        return res
          .status(404)
          .json({
            success: false,
            message: "Current admin email does not match this location.",
          });
      }

      const otp = generateOtp();
      const otpKey = `location-new-email:${locationName}:${currentEmail}:${newAdminMailId}`;
      otpStore[otpKey] = {
        otp,
        expiresAt: Date.now() + 5 * 60 * 1000,
      };
      await transporter.sendMail({
        from: '"IOCL Utility App" <ioclcbe4149@gmail.com>',
        to: newAdminMailId,
        subject: "New admin email verification",
        text: `Your OTP for verifying the new admin email in the IOCL Utility App is ${otp}. It is valid for 5 minutes. If you did not request this change, please ignore this email.`,
        html: `<div style="font-family: Arial, sans-serif; max-width: 420px; margin: 0 auto; padding: 20px; border: 1px solid #ddd; border-radius: 8px;">
          <h3 style="margin-bottom: 12px; color: #1a73e8;">New Admin Email Verification</h3>
          <p>Your verification code is:</p>
          <p style="font-size: 28px; font-weight: bold; letter-spacing: 4px; margin: 16px 0;">${otp}</p>
          <p>This code is valid for 5 minutes.</p>
        </div>`,
      });
      return res.json({
        success: true,
        message: "OTP sent to the new admin email.",
      });
    } catch (error) {
      console.error("New admin email OTP request failed:", error);
      return res
        .status(500)
        .json({ success: false, message: "Unable to send verification OTP." });
    }
  },
);

app.post("/api/utility-locations/change/verify-new-email-otp", (req, res) => {
  const locationName = String(req.body.locationName || "").trim();
  const currentEmail = String(req.body.currentEmail || "")
    .trim()
    .toLowerCase();
  const newAdminMailId = String(req.body.newAdminMailId || "")
    .trim()
    .toLowerCase();
  const otp = String(req.body.otp || "").trim();
  const otpKey = `location-new-email:${locationName}:${currentEmail}:${newAdminMailId}`;
  const stored = otpStore[otpKey];

  if (
    !locationName ||
    !isValidEmail(currentEmail) ||
    !isValidEmail(newAdminMailId) ||
    !/^\d{6}$/.test(otp)
  ) {
    return res
      .status(400)
      .json({
        success: false,
        message: "Enter valid email addresses and a six-digit OTP.",
      });
  }
  if (!stored || Date.now() > stored.expiresAt) {
    delete otpStore[otpKey];
    return res
      .status(400)
      .json({ success: false, message: "OTP expired or not requested." });
  }
  if (stored.otp !== otp) {
    return res.status(401).json({ success: false, message: "Invalid OTP." });
  }

  delete otpStore[otpKey];
  const verificationToken = crypto.randomUUID();
  otpStore[`location-new-email-verified:${verificationToken}`] = {
    locationName,
    currentEmail,
    newAdminMailId,
    expiresAt: Date.now() + 10 * 60 * 1000,
  };
  return res.json({
    success: true,
    message: "New admin email verified successfully.",
    verificationToken,
  });
});

app.patch("/api/utility-locations/change", async (req, res) => {
  try {
    const locationName = String(req.body.locationName || "").trim();
    const currentEmail = String(req.body.currentEmail || "")
      .trim()
      .toLowerCase();
    const otp = String(req.body.otp || "").trim();
    const newPasscode = String(req.body.newPasscode || "").trim();
    const newAdminMailId = String(req.body.newAdminMailId || "")
      .trim()
      .toLowerCase();
    const newAdminOtpToken = String(req.body.newAdminOtpToken || "").trim();

    if (
      !locationName ||
      !currentEmail ||
      !otp ||
      (!newPasscode && !newAdminMailId)
    ) {
      return res
        .status(400)
        .json({
          success: false,
          message: "OTP and at least one new value are required.",
        });
    }
    if (!isValidEmail(currentEmail)) {
      return res
        .status(400)
        .json({
          success: false,
          message: "Enter a valid current admin email address.",
        });
    }
    if (newAdminMailId && !isValidEmail(newAdminMailId)) {
      return res
        .status(400)
        .json({
          success: false,
          message: "Enter a valid new admin email address.",
        });
    }
    if (newAdminMailId && !isBusinessEmail(newAdminMailId)) {
      return res
        .status(400)
        .json({
          success: false,
          message: "The new admin email must be a business email address.",
        });
    }

    await sql.connect(sqlConfig);
    const locationRequest = new sql.Request();
    locationRequest.input("locationName", sql.NVarChar, locationName);
    const locationResult = await locationRequest.query(`
      SELECT TOP 1 LOCATION_CODE
      FROM IOCLUtilityCredentials
      WHERE LOCATION_NAME = @locationName
        AND ACTIVE = 'Y'
    `);
    const locationCode = locationResult.recordset?.[0]?.LOCATION_CODE;
    if (!locationCode) {
      return res
        .status(404)
        .json({ success: false, message: "Selected location was not found." });
    }

    const stored = otpStore[`location:${currentEmail}:${locationCode}`];
    if (!stored || Date.now() > stored.expiresAt || stored.otp !== otp) {
      return res
        .status(401)
        .json({ success: false, message: "Invalid or expired OTP." });
    }
    if (newAdminMailId) {
      const verifiedKey = `location-new-email-verified:${newAdminOtpToken}`;
      const verified = otpStore[verifiedKey];
      if (
        !verified ||
        Date.now() > verified.expiresAt ||
        verified.locationName !== locationName ||
        verified.currentEmail !== currentEmail ||
        verified.newAdminMailId !== newAdminMailId
      ) {
        return res
          .status(401)
          .json({
            success: false,
            message: "Verify the new admin email with OTP before updating.",
          });
      }
      delete otpStore[verifiedKey];
    }

    const request = new sql.Request();
    request.input("locationCode", sql.NVarChar, locationCode);
    request.input("currentEmail", sql.NVarChar, currentEmail);
    request.input("newPasscode", sql.NVarChar, newPasscode || null);
    request.input("newAdminMailId", sql.NVarChar, newAdminMailId || null);
    const result = await request.query(`
      UPDATE IOCLUtilityCredentials
      SET PASSCODE = COALESCE(@newPasscode, PASSCODE),
          ADMIN_MAIL_ID = COALESCE(@newAdminMailId, ADMIN_MAIL_ID)
      WHERE LOCATION_CODE = @locationCode
        AND LOWER(LTRIM(RTRIM(ADMIN_MAIL_ID))) = @currentEmail
        AND ACTIVE = 'Y'
    `);
    if (!result.rowsAffected?.[0]) {
      return res
        .status(404)
        .json({
          success: false,
          message: "Location or current admin email was not found.",
        });
    }
    delete otpStore[`location:${currentEmail}:${locationCode}`];
    return res.json({
      success: true,
      message: "Location credentials updated successfully.",
    });
  } catch (error) {
    console.error("Location credential update error:", error);
    return res
      .status(500)
      .json({
        success: false,
        message: "Unable to update location credentials.",
      });
  }
});

app.post("/api/auth/login", async (req, res) => {
  try {
    const locationName = String(req.body.locationName || "").trim();
    const passcode = String(req.body.passcode || "").trim();
    const role = String(req.body.role || "User").trim();
    const email = String(req.body.email || "")
      .trim()
      .toLowerCase();
    const acceptedRoles =
      role === "Admin" ? ["ADMIN", "SUPER_ADMIN"] : [role.toUpperCase()];

    if (
      !locationName ||
      !passcode ||
      !["User", "Admin", "Security", "Contractor"].includes(role)
    ) {
      return res.status(400).json({
        success: false,
        message: "Location, passcode, and a valid role are required.",
      });
    }

    await sql.connect(sqlConfig);
    const request = new sql.Request();
    request.input("locationName", sql.NVarChar, locationName);
    request.input("passcode", sql.NVarChar, passcode);

    const result = await request.query(`
        SELECT TOP 1 LOCATION_CODE, ACTIVE, LOCAL_LANGUAGE_CODE
          , TRIAL_ELIGIBLE, TRIAL_STARTED_AT, TRIAL_ENDS_AT
          , TT_CREW_TEMP_PASS_STARTED_AT, TT_CREW_TEMP_PASS_PAID_ON, TT_CREW_TEMP_PASS_VALID_TILL
          , PERMIT_DASHBOARD_STARTED_AT, PERMIT_DASHBOARD_PAID_ON, PERMIT_DASHBOARD_VALID_TILL
          , WORKER_ENTRY_STARTED_AT, WORKER_ENTRY_PAID_ON, WORKER_ENTRY_VALID_TILL
          , MATERIAL_MANAGEMENT_STARTED_AT, MATERIAL_MANAGEMENT_PAID_ON, MATERIAL_MANAGEMENT_VALID_TILL
        FROM IOCLUtilityCredentials
        WHERE LOCATION_NAME = @locationName
          AND PASSCODE = @passcode
      `);

    if (!result.recordset?.length) {
      return res.status(401).json({
        success: false,
        message: "Invalid passcode for the selected location.",
      });
    }

    if (String(result.recordset[0].ACTIVE || "").trim().toUpperCase() !== "Y") {
      return res.status(403).json({
        success: false,
        message:
          "Login credentials are correct, but the location is in a deactivated state. Contact Administrator.",
      });
    }

    let authenticatedRole = role;
    let userName = "";
    if (role !== "User" && role !== "Contractor") {
      if (!email) {
        return res.status(400).json({
          success: false,
          message: "For this role email is required.",
        });
      }
      if (!isValidEmail(email)) {
        return res.status(400).json({
          success: false,
          message: "Enter a valid email address.",
        });
      }

      const officerRequest = new sql.Request();
      officerRequest.input("email", sql.NVarChar, email);
      officerRequest.input(
        "locationCode",
        sql.NVarChar,
        result.recordset[0].LOCATION_CODE,
      );
      const officerResult = await officerRequest.query(`
          SELECT TOP 1 [ROLE], [STATUS], [OFFICER_NAME]
          FROM OfficerCredentials
          WHERE LOWER(LTRIM(RTRIM(MAIL_ID))) = @email
            AND LOCATION_CODE = @locationCode
            AND UPPER(LTRIM(RTRIM([ROLE]))) IN ('${acceptedRoles.join("','")}')
        `);

      if (!officerResult.recordset?.length) {
        return res.status(403).json({
          success: false,
          message: "You are not authorized for this role and location.",
        });
      }
      if (
        String(officerResult.recordset[0].STATUS || "ACTIVE").toUpperCase() ===
        "INACTIVE"
      ) {
        return res.status(403).json({
          success: false,
          message:
            "Your officer status is INACTIVE. Ask the location Admin or Super Admin to validate your email and make your status ACTIVE.",
        });
      }
      authenticatedRole = String(officerResult.recordset[0].ROLE)
        .trim()
        .toUpperCase();
      userName = officerResult.recordset[0].OFFICER_NAME || "";
    } else if (role === "Contractor" && email && isValidEmail(email)) {
      const contractorRequest = new sql.Request();
      contractorRequest.input("email", sql.NVarChar, email);
      contractorRequest.input(
        "locationCode",
        sql.NVarChar,
        result.recordset[0].LOCATION_CODE,
      );
      const contractorResult = await contractorRequest.query(`
          SELECT TOP 1 CONTRACTOR_NAME
          FROM ContractorCredentials
          WHERE LOWER(LTRIM(RTRIM(MAIL_ID))) = @email
            AND LOCATION_CODE = @locationCode
            AND [STATUS] = 'ACTIVE'
        `);
      userName = contractorResult.recordset?.[0]?.CONTRACTOR_NAME || "";
    }

    const pricingResult = await new sql.Request().query(`
      SELECT PLAN_CODE, PLAN_NAME, ANNUAL_PRICE, IS_BUNDLE
      FROM dbo.IOCLUtilityApplicationPricing
      WHERE IS_ACTIVE = 1
      ORDER BY IS_BUNDLE, PLAN_CODE
    `);

    return res.json({
      success: true,
      role: authenticatedRole,
      locationCode: result.recordset[0].LOCATION_CODE,
      localLanguageCode: result.recordset[0].LOCAL_LANGUAGE_CODE,
      userName,
      applicationEntitlements: getLocationEntitlements(result.recordset[0]),
      applicationPricing: pricingResult.recordset,
    });
  } catch (error) {
    console.error("Login query error:", error);
    return res.status(500).json({
      success: false,
      message: 'Unable to verify access.',
    });
  }
});

app.post(
  "/api/upload-officer-excel",
  uploadExcel.single("excel_file"),
  trimRequestBody,
  async (req, res) => {
    try {
      if (!req.file) {
        return res
          .status(400)
          .json({ success: false, message: "No file uploaded" });
      }

      const workbook = req.file.buffer
        ? xlsx.read(req.file.buffer, { type: "buffer" })
        : xlsx.readFile(req.file.path);

      const sheetName = workbook.SheetNames[0];
      if (!sheetName) {
        return res
          .status(400)
          .json({ success: false, message: "Excel file contains no sheets" });
      }

      const sheetData = xlsx.utils
        .sheet_to_json(workbook.Sheets[sheetName])
        .map(trimTextValues);
      if (!Array.isArray(sheetData) || sheetData.length === 0) {
        return res
          .status(400)
          .json({ success: false, message: "Excel sheet is empty or invalid" });
      }
      const authorizedLocationCode = validateExcelUploadLocation(
        req,
        res,
        sheetData,
      );
      if (!authorizedLocationCode) return;

      const validationErrors = [];
      sheetData.forEach((row, index) => {
        const rowNumber = index + 2;
        const mobile = sanitizeValue(row["MOBILE NO"]);
        const mailID = sanitizeValue(row["MAIL ID"])?.toLowerCase();
        const role = String(sanitizeValue(row["ROLE"]) || "").toUpperCase();
        const name = String(sanitizeValue(row["NAME"]) || "").trim();
        const designation = String(
          sanitizeValue(row["DESIGNATION"]) || "",
        ).trim();
        const empID = normalizeOfficerEmpId(row["EMPLOYEE ID"], role);
        if (!name) validationErrors.push(`Row ${rowNumber}: NAME is required.`);
        if (!["ADMIN", "SECURITY"].includes(role))
          validationErrors.push(
            `Row ${rowNumber}: ROLE must be ADMIN or SECURITY.`,
          );
        if (role !== "SECURITY") {
          if (!empID)
            validationErrors.push(
              `Row ${rowNumber}: EMPLOYEE ID is required for officer role.`,
            );
          else if (!/^[0-9]{8}$/.test(empID))
            validationErrors.push(
              `Row ${rowNumber}: EMPLOYEE ID should be exactly 8 digits for officer role.`,
            );
          if (!designation)
            validationErrors.push(
              `Row ${rowNumber}: DESIGNATION is required for officer role.`,
            );
        }
        if (!mobile)
          validationErrors.push(`Row ${rowNumber}: MOBILE NO is required.`);
        else if (!isValidMobile(mobile))
          validationErrors.push(
            `Row ${rowNumber}: MOBILE NO must contain exactly 10 digits.`,
          );
        if (!mailID)
          validationErrors.push(`Row ${rowNumber}: MAIL ID is required.`);
        else if (!isValidEmail(mailID))
          validationErrors.push(
            `Row ${rowNumber}: MAIL ID must be a valid email address.`,
          );
        if (role === "ADMIN" && !isBusinessEmail(mailID))
          validationErrors.push(
            `Row ${rowNumber}: ADMIN role user must use a business email address.`,
          );
      });
      if (bulkValidationResponse(validationErrors, res)) return;

      const pool = await sql.connect(sqlConfig);
      let count = 0;
      let responseText = "";
      for (const row of sheetData) {
        try {
          const locationCode = authorizedLocationCode;
          const name = toProperCase(
            sanitizeValue(row["NAME"])?.replace(/\s+/g, " "),
          );
          const mobile = sanitizeValue(row["MOBILE NO"]);
          const mailID = (
            sanitizeValue(row["MAIL ID"]) || ""
          ).toLocaleLowerCase();
          const role = String(sanitizeValue(row["ROLE"])).toUpperCase();
          const designation = toTitleCase(sanitizeValue(row["DESIGNATION"]));

          if (!isValidEmail(mailID)) {
            throw new Error(
              `Invalid email for officer ${name || "(unknown)"}.`,
            );
          }

          if (!["ADMIN", "SUPER_ADMIN", "SECURITY"].includes(role)) {
            throw new Error(
              `Invalid ROLE for officer ${name || "(unknown)"}: ${role}`,
            );
          }
          const empID = normalizeOfficerEmpId(row["EMPLOYEE ID"], role);

          await pool
            .request()
            .input("locationCode", sql.VarChar, locationCode)
            .input("name", sql.VarChar, name)
            .input("empID", sql.VarChar, empID)
            .input("designation", sql.VarChar, designation)
            .input("mobile", sql.VarChar, mobile)
            .input("mailID", sql.VarChar, mailID)
            .input("role", sql.VarChar, role).query(`
                INSERT INTO OfficerCredentials (LOCATION_CODE, OFFICER_NAME, Emp_ID, DESIGNATION, MOBILE_NO, MAIL_ID, [ROLE], [STATUS])
                VALUES (@locationCode, @name, @empID, @designation, @mobile, @mailID, @role, 'INACTIVE')
                `);
        } catch (err) {
          // Check if the error is specifically a unique constraint violation
          if (err.number === 2627 || err.number === 2601) {
            count = count + 1;
            responseText = `${err.message}`;
            console.warn(
              `Skipping duplicate row. Identifier already exists. Detail: ${err.message}`,
            );
            continue; // This skips the current bad row and moves to the next Excel row safely!
          }

          // If it's a different error (e.g., connection drop, bad data type), you might want to throw it
          throw err;
        }
      }

      res.status(200).json({
        success: true,
        message: `${count != sheetData.length ? `Successfully imported ${sheetData.length - count} records into Azure SQL!` : ""}\n${count > 0 ? `Upload failed for ${count} records due to ${responseText}` : ""}`,
      });
    } catch (error) {
      console.error("Excel import failed:", error);
      res.status(500).json({ error: error.message });
    }
  },
);

app.post("/api/upload-officer-single", async (req, res) => {
  try {
    const bodyData = req.body || {};
    const mailID = String(bodyData["mailID"] || "")
      .trim()
      .toLowerCase();
    const role = String(bodyData["role"] || "ADMIN").toUpperCase();
    if (!isValidEmail(mailID)) {
      return res
        .status(400)
        .json({ error: "Please provide a valid officer email address." });
    }
    if (
      (role === "ADMIN" || role === "SUPER_ADMIN") &&
      !isBusinessEmail(mailID)
    ) {
      return res
        .status(400)
        .json({ error: "You must use a business email address." });
    }

    const sqlConfig = {
      user: process.env.AZURE_SQL_USER,
      password: process.env.AZURE_SQL_PASSWORD,
      server: process.env.AZURE_SQL_SERVER,
      database: process.env.AZURE_SQL_DATABASE,
      options: {
        encrypt: process.env.AZURE_SQL_ENCRYPT !== "false",
        trustServerCertificate: process.env.AZURE_SQL_TRUST_CERT === "true",
      },
    };
    await sql.connect(sqlConfig);
    const request = new sql.Request();
    if (!["ADMIN", "SUPER_ADMIN", "SECURITY"].includes(role)) {
      return res.status(400).json({ error: "Invalid officer role." });
    }
    request.input(
      "locationCode",
      sql.NVarChar,
      bodyData["locationCode"]?.trim() || null,
    );
    request.input("name", sql.NVarChar, bodyData["name"]?.trim() || null);
    request.input(
      "empID",
      sql.NVarChar,
      normalizeOfficerEmpId(bodyData["empID"], role),
    );
    request.input(
      "mobileNo",
      sql.NVarChar,
      bodyData["mobileNo"]?.trim() || null,
    );
    request.input("mailID", sql.NVarChar, mailID);
    request.input("role", sql.NVarChar, role);
    request.input(
      "designation",
      sql.NVarChar,
      bodyData["designation"]?.trim() || null,
    );

    const insertSql = `INSERT INTO dbo.OfficerCredentials (
        LOCATION_CODE, OFFICER_NAME, Emp_ID, DESIGNATION, MOBILE_NO, MAIL_ID, [ROLE], [STATUS]) 
        VALUES (@locationCode, @name, @empID, @designation, @mobileNo, @mailID, @role, 'ACTIVE')`;
    await request.query(insertSql);

    res.status(200).json({ success: true });
  } catch (error) {
    console.error("Upload error:", error);
    res.status(500).json({ error: error.message });
  }
});

app.get("/api/officer-master-data", (req, res) => {
  (async () => {
    try {
      await sql.connect(sqlConfig);
      const locationCode = String(req.query.locationCode || "").trim();
      const requestedRoles = String(req.query.roles || "")
        .split(",")
        .map((role) => role.trim().toUpperCase())
        .filter((role) =>
          ["ADMIN", "SUPER_ADMIN", "SECURITY", "USER"].includes(role),
        );
      const request = new sql.Request();
      request.input("locationCode", sql.NVarChar, locationCode);
      request.input("role1", sql.NVarChar, requestedRoles[0] || "");
      request.input("role2", sql.NVarChar, requestedRoles[1] || "");
      const result = await request.query(`
        SELECT *
        FROM OfficerCredentials
        WHERE (@locationCode = '' OR LOCATION_CODE = @locationCode)
          AND (@role1 = '' OR UPPER(LTRIM(RTRIM([ROLE]))) IN (@role1, @role2))
      `);
      res.json(result.recordset);
    } catch (error) {
      console.error("Query error:", error);
      res.status(500).json({ error: error.message });
    }
  })();
});

app.get("/api/root-admin/officers", requireRootAdmin, async (req, res) => {
  try {
    await sql.connect(sqlConfig);
    const locationCode = String(req.query.locationCode || "").trim();
    const request = new sql.Request();
    request.input("locationCode", sql.NVarChar(50), locationCode);
    const result = await request.query(`
      SELECT ID, LOCATION_CODE, OFFICER_NAME, MAIL_ID, MOBILE_NO, CREATED_AT,
             [ROLE], Emp_ID, [STATUS], DESIGNATION
      FROM dbo.OfficerCredentials
      WHERE (@locationCode = '' OR LOCATION_CODE = @locationCode)
      ORDER BY LOCATION_CODE, OFFICER_NAME
    `);
    return res.json({ success: true, officers: result.recordset });
  } catch (error) {
    console.error("Root admin officer list error:", error);
    return res.status(500).json({
      success: false,
      message: "Unable to load officer records.",
    });
  }
});

app.patch(
  "/api/root-admin/officers/:id",
  requireRootAdmin,
  async (req, res) => {
    const id = Number(req.params.id);
    const locationCode = String(req.body.locationCode || "").trim();
    const officerName = String(req.body.officerName || "").trim();
    const mailId = String(req.body.mailId || "")
      .trim()
      .toLowerCase();
    const mobileNo = String(req.body.mobileNo || "").trim();
    const role = String(req.body.role || "")
      .trim()
      .toUpperCase();
    const status = String(req.body.status || "")
      .trim()
      .toUpperCase();
    const empId = String(req.body.empId || "").trim();
    const designation = String(req.body.designation || "").trim();

    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ success: false, message: "Invalid officer ID." });
    }
    if (!locationCode || !officerName || !mobileNo) {
      return res.status(400).json({
        success: false,
        message: "Location code, officer name, and mobile number are required.",
      });
    }
    if (!mailId || !isValidEmail(mailId)) {
      return res.status(400).json({
        success: false,
        message: "Enter a valid officer email address.",
      });
    }
    if (!["ADMIN", "SUPER_ADMIN", "SECURITY", "USER"].includes(role)) {
      return res.status(400).json({ success: false, message: "Invalid officer role." });
    }
    if (!["ACTIVE", "INACTIVE"].includes(status)) {
      return res.status(400).json({ success: false, message: "Invalid officer status." });
    }
    if (
      locationCode.length > 50 ||
      officerName.length > 150 ||
      mailId.length > 150 ||
      mobileNo.length > 50 ||
      empId.length > 50 ||
      designation.length > 150
    ) {
      return res.status(400).json({
        success: false,
        message: "One or more officer fields exceed their maximum length.",
      });
    }

    try {
      await sql.connect(sqlConfig);
      if (mailId) {
        const duplicateRequest = new sql.Request();
        duplicateRequest.input("id", sql.Int, id);
        duplicateRequest.input("locationCode", sql.NVarChar(50), locationCode);
        duplicateRequest.input("mailId", sql.NVarChar(150), mailId);
        const duplicate = await duplicateRequest.query(`
          SELECT TOP 1 ID
          FROM dbo.OfficerCredentials
          WHERE ID <> @id
            AND LOCATION_CODE = @locationCode
            AND LOWER(LTRIM(RTRIM(MAIL_ID))) = @mailId
        `);
        if (duplicate.recordset.length) {
          return res.status(409).json({
            success: false,
            message: "This email is already assigned to an officer at this location.",
          });
        }
      }

      const updateRequest = new sql.Request();
      updateRequest.input("id", sql.Int, id);
      updateRequest.input("locationCode", sql.NVarChar(50), locationCode);
      updateRequest.input("officerName", sql.NVarChar(150), officerName);
      updateRequest.input("mailId", sql.NVarChar(150), mailId);
      updateRequest.input("mobileNo", sql.NVarChar(50), mobileNo);
      updateRequest.input("role", sql.NVarChar(20), role);
      updateRequest.input("status", sql.NVarChar(20), status);
      updateRequest.input("empId", sql.NVarChar(50), empId || null);
      updateRequest.input("designation", sql.NVarChar(150), designation || null);
      const result = await updateRequest.query(`
        UPDATE dbo.OfficerCredentials
        SET LOCATION_CODE = @locationCode,
            OFFICER_NAME = @officerName,
            MAIL_ID = @mailId,
            MOBILE_NO = @mobileNo,
            [ROLE] = @role,
            [STATUS] = @status,
            Emp_ID = @empId,
            DESIGNATION = @designation
        WHERE ID = @id
      `);
      if (!result.rowsAffected[0]) {
        return res.status(404).json({
          success: false,
          message: "Officer was not found.",
        });
      }
      return res.json({ success: true, id });
    } catch (error) {
      console.error("Root admin officer update error:", error);
      const status = error.number === 2601 || error.number === 2627 ? 409 : 500;
      return res.status(status).json({
        success: false,
        message: error.message || "Unable to update the officer.",
      });
    }
  },
);

app.delete(
  "/api/root-admin/officers/:id",
  requireRootAdmin,
  async (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ success: false, message: "Invalid officer ID." });
    }

    try {
      await sql.connect(sqlConfig);
      const request = new sql.Request();
      request.input("id", sql.Int, id);
      const officerResult = await request.query(`
        SELECT LOCATION_CODE, [ROLE], [STATUS]
        FROM dbo.OfficerCredentials
        WHERE ID = @id
      `);
      const officer = officerResult.recordset[0];
      if (!officer) {
        return res.status(404).json({
          success: false,
          message: "Officer was not found.",
        });
      }

      if (
        String(officer.ROLE || "").trim().toUpperCase() === "SUPER_ADMIN" &&
        String(officer.STATUS || "").trim().toUpperCase() === "ACTIVE"
      ) {
        const dependencyRequest = new sql.Request();
        dependencyRequest.input(
          "id",
          sql.Int,
          id,
        );
        dependencyRequest.input(
          "locationCode",
          sql.NVarChar(50),
          officer.LOCATION_CODE,
        );
        const remainingAdmins = await dependencyRequest.query(`
          SELECT COUNT(*) AS ADMIN_COUNT
          FROM dbo.OfficerCredentials
          WHERE ID <> @id
            AND LOCATION_CODE = @locationCode
            AND UPPER(LTRIM(RTRIM([ROLE]))) = 'SUPER_ADMIN'
            AND UPPER(LTRIM(RTRIM([STATUS]))) = 'ACTIVE'
        `);
        if (Number(remainingAdmins.recordset[0].ADMIN_COUNT) === 0) {
          return res.status(409).json({
            success: false,
            message: "Cannot delete the location's last active super admin.",
          });
        }
      }

      const deleteRequest = new sql.Request();
      deleteRequest.input("id", sql.Int, id);
      await deleteRequest.query(`
        DELETE FROM dbo.OfficerCredentials WHERE ID = @id
      `);
      return res.json({ success: true, id });
    } catch (error) {
      console.error("Root admin officer delete error:", error);
      if (Number(error.number) === 547) {
        return res.status(409).json({
          success: false,
          message: "Officer is referenced by other records and cannot be deleted.",
        });
      }
      return res.status(500).json({
        success: false,
        message: "Unable to delete the officer.",
      });
    }
  },
);

app.delete("/api/officer-master-data/:id", async (req, res) => {
  try {
    if (String(req.get("x-user-role") || "").toUpperCase() !== "SUPER_ADMIN") {
      return res
        .status(403)
        .json({ error: "Only a super admin can delete officer records." });
    }

    const officerId = Number(req.params.id);
    if (!Number.isInteger(officerId) || officerId <= 0) {
      return res.status(400).json({ error: "Invalid officer id." });
    }

    await sql.connect(sqlConfig);
    const request = new sql.Request();
    request.input("id", sql.Int, officerId);
    const result = await request.query(
      "DELETE FROM dbo.OfficerCredentials WHERE ID = @id",
    );
    if (result.rowsAffected[0] === 0) {
      return res.status(404).json({ error: "Officer record not found." });
    }

    return res.status(200).json({ success: true, id: officerId });
  } catch (error) {
    console.error("Officer delete error:", error);
    res.status(500).json({ error: error.message });
  }
});

app.patch("/api/officer-master-data/:id", async (req, res) => {
  try {
    if (String(req.get("x-user-role") || "").toUpperCase() !== "SUPER_ADMIN") {
      return res
        .status(403)
        .json({ error: "Only a super admin can update officer records." });
    }

    const officerId = Number(req.params.id);
    const name = String(req.body?.name || "").trim();
    const empID = String(req.body?.empID || "").trim();
    const designation = String(req.body?.designation || "").trim();
    const mobileNo = String(req.body?.mobileNo || "").trim();
    const mailID = String(req.body?.mailID || "")
      .trim()
      .toLowerCase();

    await sql.connect(sqlConfig);
    const request = new sql.Request();
    request.input("id", sql.Int, officerId);
    request.input("name", sql.NVarChar, name);
    request.input("empID", sql.NVarChar, empID);
    request.input("designation", sql.NVarChar, designation);
    request.input("mobileNo", sql.NVarChar, mobileNo);
    request.input("mailID", sql.NVarChar, mailID);
    const result = await request.query(`
      UPDATE dbo.OfficerCredentials
      SET OFFICER_NAME = @name,
          Emp_ID = @empID,
          DESIGNATION = @designation,
          MOBILE_NO = @mobileNo,
          MAIL_ID = @mailID
      WHERE ID = @id
    `);
    if (result.rowsAffected[0] === 0) {
      return res.status(404).json({ error: "Officer record not found." });
    }

    return res.status(200).json({
      success: true,
      id: officerId,
      officer: {
        OFFICER_NAME: name,
        Emp_ID: empID,
        DESIGNATION: designation,
        MOBILE_NO: mobileNo,
        MAIL_ID: mailID,
      },
    });
  } catch (error) {
    console.error("Officer update error:", error);
    res.status(500).json({ error: error.message });
  }
});

app.patch("/api/officer-master-data/:id/role", async (req, res) => {
  try {
    if (String(req.get("x-user-role") || "").toUpperCase() !== "SUPER_ADMIN") {
      return res
        .status(403)
        .json({ error: "Only a super admin can change officer roles." });
    }

    const officerId = Number(req.params.id);
    const role = String(req.body?.role || "")
      .trim()
      .toUpperCase();
    if (!Number.isInteger(officerId) || officerId <= 0) {
      return res.status(400).json({ error: "Invalid officer id." });
    }
    if (!["ADMIN", "SUPER_ADMIN", "SECURITY"].includes(role)) {
      return res.status(400).json({ error: "Invalid officer role." });
    }

    await sql.connect(sqlConfig);
    const request = new sql.Request();
    request.input("id", sql.Int, officerId);
    request.input("role", sql.NVarChar, role);
    const result = await request.query(
      "UPDATE dbo.OfficerCredentials SET [ROLE] = @role WHERE ID = @id",
    );
    if (result.rowsAffected[0] === 0) {
      return res.status(404).json({ error: "Officer record not found." });
    }

    return res.status(200).json({ success: true, id: officerId, role });
  } catch (error) {
    console.error("Officer role update error:", error);
    res.status(500).json({ error: error.message });
  }
});

app.patch("/api/officer-master-data/:id/status", async (req, res) => {
  try {
    if (String(req.get("x-user-role") || "").toUpperCase() !== "SUPER_ADMIN") {
      return res
        .status(403)
        .json({ error: "Only a super admin can change officer status." });
    }

    const officerId = Number(req.params.id);
    const status = String(req.body?.status || "")
      .trim()
      .toUpperCase();
    if (!Number.isInteger(officerId) || officerId <= 0) {
      return res.status(400).json({ error: "Invalid officer id." });
    }
    if (!["ACTIVE", "INACTIVE"].includes(status)) {
      return res.status(400).json({ error: "Invalid officer status." });
    }

    await sql.connect(sqlConfig);
    const request = new sql.Request();
    request.input("id", sql.Int, officerId);
    request.input("status", sql.NVarChar, status);
    const result = await request.query(
      "UPDATE dbo.OfficerCredentials SET [STATUS] = @status WHERE ID = @id",
    );
    if (result.rowsAffected[0] === 0) {
      return res.status(404).json({ error: "Officer record not found." });
    }

    return res.status(200).json({ success: true, id: officerId, status });
  } catch (error) {
    console.error("Officer status update error:", error);
    res.status(500).json({ error: error.message });
  }
});

app.patch("/api/officer-master-data/:id/verify-email", async (req, res) => {
  try {
    const verifyingRole = String(req.get("x-user-role") || "").toUpperCase();
    if (!["ADMIN", "SUPER_ADMIN"].includes(verifyingRole)) {
      return res
        .status(403)
        .json({
          error: "Only an admin or super admin can verify officer emails.",
        });
    }

    const officerId = Number(req.params.id);
    const locationCode = String(req.body?.locationCode || "").trim();
    if (!Number.isInteger(officerId) || officerId <= 0 || !locationCode) {
      return res.status(400).json({ error: "Invalid officer id or location." });
    }

    await sql.connect(sqlConfig);
    const request = new sql.Request();
    request.input("id", sql.Int, officerId);
    request.input("locationCode", sql.NVarChar, locationCode);
    const result = await request.query(`
      UPDATE dbo.OfficerCredentials
      SET [STATUS] = 'ACTIVE'
      WHERE ID = @id AND LOCATION_CODE = @locationCode
    `);
    if (result.rowsAffected[0] === 0) {
      return res
        .status(404)
        .json({ error: "Officer record not found for this location." });
    }
    return res.json({ success: true, id: officerId, status: "ACTIVE" });
  } catch (error) {
    console.error("Officer email verification update error:", error);
    return res.status(500).json({ error: error.message });
  }
});

const nodemailer = require("nodemailer");

const transporter = nodemailer.createTransport({
  service: "gmail",
  auth: {
    user: process.env.PERMIT_EMAIL_USER,
    pass: process.env.PERMIT_EMAIL_PASSWORD,
  },
});

async function ensureLabourWorkflowColumns(pool) {
  await pool.request().query(`
    IF COL_LENGTH('dbo.LabourEntryRecord', 'REQUEST_TOKEN') IS NULL
      ALTER TABLE dbo.LabourEntryRecord ADD REQUEST_TOKEN NVARCHAR(100) NULL;
    IF COL_LENGTH('dbo.LabourEntryRecord', 'REQUEST_STATUS') IS NULL
      ALTER TABLE dbo.LabourEntryRecord ADD REQUEST_STATUS NVARCHAR(20) NOT NULL CONSTRAINT DF_LabourEntryRecord_RequestStatus DEFAULT 'PENDING';
    IF COL_LENGTH('dbo.LabourEntryRecord', 'APPROVED_AT') IS NULL
      ALTER TABLE dbo.LabourEntryRecord ADD APPROVED_AT DATETIME2 NULL;
    IF COL_LENGTH('dbo.LabourEntryRecord', 'APPROVED_BY') IS NULL
      ALTER TABLE dbo.LabourEntryRecord ADD APPROVED_BY NVARCHAR(150) NULL;
  `);
}

function escapePdfText(value) {
  return String(value ?? "")
    .replace(/\\/g, "\\\\")
    .replace(/\(/g, "\\(")
    .replace(/\)/g, "\\)");
}

function createLabourApprovalPdf(rows, token) {
  rows = Array.isArray(rows) ? rows : [];
  const lines = [
    "IOCL | LABOUR ENTRY APPROVAL",
    "Temporary Pass Request",
    `Request reference: ${token.slice(0, 12).toUpperCase()}`,
    `Status: APPROVED    Approved at: ${new Date().toLocaleString("en-GB")}`,
    "",
  ];
  rows.forEach((row, index) => {
    lines.push(`${index + 1}. ${row.LABOUR_NAME || ""}`);
    lines.push(
      `   Contractor: ${row.CONTRACTOR || ""} | Mobile: ${row.MOBILE_NO || ""}`,
    );
    lines.push(`   ID proof: ${row.AADHAAR_NO || ""}`);
    lines.push(`   Address: ${row.ADDRESS || ""}`);
    lines.push(
      `   Purpose: ${row.PURPOSE || ""} | Time in: ${row.TIME_IN || ""}`,
    );
    lines.push("");
  });
  lines.push("This document confirms approval of the labour entry request.");

  const content = [
    "BT",
    "/F1 18 Tf",
    "50 760 Td",
    `(${escapePdfText(lines[0])}) Tj`,
    "/F1 11 Tf",
  ];
  lines
    .slice(1)
    .forEach((line) => content.push("0 -20 Td", `(${escapePdfText(line)}) Tj`));
  content.push("ET");
  const stream = content.join("\n");
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    `<< /Length ${Buffer.byteLength(stream, "utf8")} >>\nstream\n${stream}\nendstream`,
  ];
  let pdf = "%PDF-1.4\n";
  const offsets = [0];
  objects.forEach((object, index) => {
    offsets.push(Buffer.byteLength(pdf, "utf8"));
    pdf += `${index + 1} 0 obj\n${object}\nendobj\n`;
  });
  const xrefOffset = Buffer.byteLength(pdf, "utf8");
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  offsets.slice(1).forEach((offset) => {
    pdf += `${String(offset).padStart(10, "0")} 00000 n \n`;
  });
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF`;
  return Buffer.from(pdf, "utf8");
}

function formatReportDate(value) {
  if (!value) return "";
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? String(value)
    : date.toLocaleString("en-GB", { hour12: false });
}

function drawReportCell(doc, text, x, y, width, height, options = {}) {
  const padding = options.padding ?? 4;
  doc.rect(x, y, width, height).stroke();
  doc
    .font(options.bold ? "Helvetica-Bold" : "Helvetica")
    .fontSize(options.fontSize ?? 8)
    .text(String(text ?? ""), x + padding, y + padding, {
      width: width - padding * 2,
      height: height - padding * 2,
      align: options.align || "left",
      valign: "center",
      ellipsis: !options.wrap,
      lineBreak: options.wrap !== false,
    });
}

function drawReportCellStrikeThrough(
  doc,
  text,
  x,
  y,
  width,
  fontSize,
  padding,
) {
  const content = String(text ?? "");
  const contentWidth = width - padding * 2;
  if (!content.trim() || contentWidth <= 0) return;

  doc.font("Helvetica").fontSize(fontSize);
  const lines = [];
  content.split(/\r?\n/).forEach((paragraph) => {
    let line = "";
    paragraph
      .split(/\s+/)
      .filter(Boolean)
      .forEach((word) => {
        const candidate = line ? `${line} ${word}` : word;
        if (line && doc.widthOfString(candidate) > contentWidth) {
          lines.push(line);
          line = word;
        } else {
          line = candidate;
        }
      });
    if (line) lines.push(line);
  });

  const lineHeight = doc.currentLineHeight(true);
  const textTop = y + padding;
  lines.forEach((line, index) => {
    const lineWidth = Math.min(doc.widthOfString(line), contentWidth);
    const lineX = x + padding + (contentWidth - lineWidth) / 2;
    const lineY = textTop + index * lineHeight + fontSize * 0.55;
    doc
      .save()
      .lineWidth(0.8)
      .moveTo(lineX, lineY)
      .lineTo(lineX + lineWidth, lineY)
      .stroke()
      .restore();
  });
}

function createLabourPermissionReport(rows, locationName) {
  rows = Array.isArray(rows) ? rows : [];
  locationName = String(locationName || "").trim();
  const doc = new PDFDocument({
    size: "A4",
    layout: "landscape",
    margin: 28,
    bufferPages: true,
  });
  const buffers = [];
  doc.on("data", (chunk) => buffers.push(chunk));
  const first = rows[0] || {};
  const pageWidth =
    doc.page.width - doc.page.margins.left - doc.page.margins.right;
  const left = doc.page.margins.left;
  const right = left + pageWidth;

  const logoPath = path.join(__dirname, "public", "iocl.png");

  const approvers = [
    ...new Set(rows.map((row) => row.APPROVED_BY).filter(Boolean)),
  ];

  const time_in_multiple = [
    ...new Set(rows.map((row) => row.TIME_IN).filter(Boolean)),
  ];

  const showTimeInPerRow = time_in_multiple.length > 1;

  const showApproverPerRow = approvers.length > 1;

  const groups = 3;
  const groupWidth = pageWidth / groups;
  const rowHeight = 30;
  const headerHeight = 22;
  const rowsPerPage = groups * 7;
  const totalPages = Math.max(1, Math.ceil(rows.length / rowsPerPage));

  for (let pageIndex = 0; pageIndex < totalPages; pageIndex += 1) {
    if (pageIndex > 0) doc.addPage();
    const pageRows = rows.slice(
      pageIndex * rowsPerPage,
      (pageIndex + 1) * rowsPerPage,
    );
    let y;

    if (pageIndex === 0) {
      if (fs.existsSync(logoPath)) {
        doc.image(logoPath, left, 28, {
          fit: [78, 58],
          align: "left",
          valign: "top",
        });
      }
      doc
        .font("Helvetica-Bold")
        .fontSize(13)
        .text("INDIAN OIL CORPORATION LIMITED", left, 30, {
          align: "center",
          width: pageWidth,
        });
      doc
        .fontSize(11)
        .text(locationName.toUpperCase(), left, 47, {
          align: "center",
          width: pageWidth,
        });
      doc
        .fontSize(10)
        .text(
          `Date: ${formatReportDate(first.APPROVED_AT).split(",")[0]}`,
          right - 180,
          38,
          { width: 180, align: "right" },
        );
      !showTimeInPerRow
        ? doc
            .fontSize(10)
            .text(
              `Time In: ${formatReportDate(first.TIME_IN)}`,
              right - 180,
              58,
              { width: 180, align: "right" },
            )
        : null;
      doc
        .fontSize(12)
        .text("Sub : PERMISSION FOR ENTRY OF CONTRACTORS' WORKERS", left, 82, {
          align: "center",
          width: pageWidth,
        });
      doc
        .font("Helvetica")
        .fontSize(9)
        .text(
          `Dear Sir,\n\nWe request permission for entry into the IOCL ${locationName} for the following persons.`,
          left,
          108,
        );

      y = 145;
      drawReportCell(
        doc,
        `Name of the Work / Work's Description: ${first.PURPOSE || ""}`,
        left,
        y,
        pageWidth,
        26,
        { bold: true, fontSize: 9 },
      );
      y += 26;
      drawReportCell(
        doc,
        `Contractor: ${first.CONTRACTOR || ""}    Address: ${first.ADDRESS || ""}`,
        left,
        y,
        pageWidth,
        26,
        { bold: true, fontSize: 9 },
      );
      y += 26;
    } else {
      doc
        .font("Helvetica-Bold")
        .fontSize(11)
        .text(
          "PERMISSION FOR ENTRY OF CONTRACTORS' WORKERS (contd.)",
          left,
          32,
          { align: "center", width: pageWidth },
        );
      doc
        .font("Helvetica")
        .fontSize(9)
        .text(
          `Contractor: ${first.CONTRACTOR || ""}    Work: ${first.PURPOSE || ""}`,
          left,
          52,
          { width: pageWidth },
        );
      y = 70;
    }

    for (let group = 0; group < groups; group += 1) {
      const x = left + group * groupWidth;
      drawReportCell(doc, "Sr. No", x, y, 38, headerHeight, {
        bold: true,
        align: "center",
      });
      drawReportCell(
        doc,
        "Name of the Worker",
        x + 38,
        y,
        groupWidth - 88,
        headerHeight,
        { bold: true, align: "left" },
      );
      drawReportCell(
        doc,
        "Pass No.",
        x + groupWidth - 50,
        y,
        50,
        headerHeight,
        { bold: true, align: "center" },
      );
      for (let rowIndex = 0; rowIndex < 7; rowIndex += 1) {
        const row = pageRows[group * 7 + rowIndex];
        const rowY = y + headerHeight + rowIndex * rowHeight;
        drawReportCell(
          doc,
          row ? pageIndex * rowsPerPage + rowIndex + 1 + group * 7 : "",
          x,
          rowY,
          38,
          rowHeight,
          { fontSize: 9, align: "center" },
        );
        const approverName = row?.APPROVED_BY || "";
        const labourName = String(row?.LABOUR_NAME || "");
        drawReportCell(
          doc,
          row
            ? showApproverPerRow
              ? `${labourName} ${showTimeInPerRow ? `\nTime In: ${row.TIME_IN}` : ""}\nApproved by: ${approverName}\nApproved On: ${formatReportDate(row.APPROVED_AT)}`
              : `${labourName} ${showTimeInPerRow ? `\nTime In: ${row.TIME_IN}` : ""}`
            : "",
          x + 38,
          rowY,
          groupWidth - 88,
          rowHeight,
          {
            fontSize: 9,
            padding: 3,
          },
        );
        if (row && labourName && String(row.GATE_PASS_NO ?? "").trim() === "") {
          doc.font("Helvetica").fontSize(9);
          const nameWidth = Math.min(
            doc.widthOfString(labourName),
            groupWidth - 94,
          );
          const nameX = x + 41;
          const strikeY = rowY + 3 + 9 * 0.55;
          doc
            .save()
            .lineWidth(0.8)
            .moveTo(nameX, strikeY)
            .lineTo(nameX + nameWidth, strikeY)
            .stroke()
            .restore();
        }
        drawReportCell(
          doc,
          row?.GATE_PASS_NO || "",
          x + groupWidth - 50,
          rowY,
          50,
          rowHeight,
          { fontSize: 9, align: "center" },
        );
      }
    }

    if (pageIndex === totalPages - 1) {
      y += headerHeight + rowHeight * 7 + 20;
      doc
        .font("Helvetica")
        .fontSize(9)
        .text(
          "We hereby undertake responsibility for all activities including safety and security of all the above persons.",
          left,
          y,
          { width: pageWidth },
        );
      doc
        .font("Helvetica-Bold")
        .fontSize(9)
        .text(
          `Authorized by: ${approvers.length === 1 ? `${approvers[0]} - ${first.designation}` : "Approved by the authorized officers shown above"}`,
          left,
          y + 32,
        );
      !showApproverPerRow
        ? doc
            .font("Helvetica")
            .fontSize(8)
            .text(formatReportDate(first.APPROVED_AT), left, y + 45)
        : null;
      doc
        .font("Helvetica-Bold")
        .fontSize(9)
        .text(`Approved by: `, left + pageWidth / 2 - 30, y + 32);
      doc
        .font("Helvetica-Bold")
        .fontSize(9)
        .text(`Yours faithfully: `, right - 100, y + 32);

      doc
        .font("Helvetica-Bold")
        .font("Helvetica")
        .fontSize(8)
        .text(
          `Full Signature of the Contractor with Seal`,
          right - 100,
          y + 62,
        );
    }
  }

  const permissionPageRange = doc.bufferedPageRange();
  for (
    let pageIndex = permissionPageRange.start;
    pageIndex < permissionPageRange.start + permissionPageRange.count;
    pageIndex += 1
  ) {
    doc.switchToPage(pageIndex);
    const bottomMargin = doc.page.margins.bottom;
    doc.page.margins.bottom = 0;
    doc
      .font("Helvetica")
      .fontSize(8)
      .text(
        `Page: ${pageIndex + 1}/${permissionPageRange.count}`,
        left,
        doc.page.height - bottomMargin + 8,
        { width: pageWidth, align: "center", lineBreak: false },
      );
    doc.page.margins.bottom = bottomMargin;
  }

  return new Promise((resolve) => {
    doc.on("end", () => resolve(Buffer.concat(buffers)));
    doc.end();
  });
}

function createLabourRegisterReport(rows, locationName) {
  rows = Array.isArray(rows) ? rows : [];
  locationName = String(locationName || "").trim();
  const doc = new PDFDocument({
    size: "A4",
    layout: "landscape",
    margin: 24,
    bufferPages: true,
  });
  const buffers = [];
  doc.on("data", (chunk) => buffers.push(chunk));
  const left = doc.page.margins.left;
  const width = doc.page.width - doc.page.margins.left - doc.page.margins.right;
  const logoPath = path.join(__dirname, "public", "iocl.png");
  if (fs.existsSync(logoPath)) {
    doc.image(logoPath, left, 20, {
      fit: [58, 42],
      align: "left",
      valign: "top",
    });
  }
  doc
    .font("Helvetica-Bold")
    .fontSize(14)
    .text("REGISTER FOR DETAILS OF CONTRACTORS' WORKERS", left, 28, {
      align: "center",
      width,
    });
  doc.fontSize(10).text(`Location: ${locationName}`, left, 68);

  const columns = [
    ["Sl. No.", 34],
    ["Date", 62],
    ["Name of Contractor", 104],
    ["Name of the Worker", 104],
    ["Worker's Aadhaar No.", 82],
    ["Worker's Mobile No.", 72],
    ["Gate Pass No.", 82],
    // ["Father's Name", 88],
    ["Address", 125],
    // ["ABAT", 48],
    // ["Signature of LTI / Left Thumb Impression", 95],
    ["Time In", 62],
    ["Time Out", 62],
    ["Name & Designation of Authorizing Official", 100],
  ];
  const totalColumnWidth = columns.reduce((sum, column) => sum + column[1], 0);
  const scale = width / totalColumnWidth;
  let y = 88;
  const headerHeight = 38;
  const drawHeader = () => {
    let x = left;
    (Array.isArray(columns) ? columns : []).forEach(([label, columnWidth]) => {
      const scaledWidth = columnWidth * scale;
      drawReportCell(doc, label, x, y, scaledWidth, headerHeight, {
        bold: true,
        fontSize: 9,
        align: "center",
      });
      x += scaledWidth;
    });
  };
  drawHeader();
  const minRowHeight = 25;
  const cellPadding = 4;
  const pageBottom = () => doc.page.height - doc.page.margins.bottom;
  let rowY = y + headerHeight;
  (Array.isArray(rows) ? rows : []).forEach((row, index) => {
    const values = [
      index + 1,
      formatReportDate(row.CREATED_AT).split(",")[0] || "",
      row.CONTRACTOR,
      row.LABOUR_NAME,
      row.AADHAAR_NO,
      row.MOBILE_NO,
      row.GATE_PASS_NO,
      row.ADDRESS,
      row.TIME_IN,
      "",
      `${row.APPROVING_OFFICER}\n${row.designation}`,
    ];
    doc.font("Helvetica").fontSize(9);
    const rowHeight = Math.max(
      minRowHeight,
      ...columns.map(
        ([, columnWidth], columnIndex) =>
          doc.heightOfString(String(values[columnIndex] ?? ""), {
            width: columnWidth * scale - cellPadding * 2,
            align: "center",
          }) +
          cellPadding * 2,
      ),
    );
    if (rowY + rowHeight > pageBottom()) {
      doc.addPage();
      y = doc.page.margins.top;
      drawHeader();
      rowY = y + headerHeight;
    }
    let x = left;
    const shouldStrikeRow = String(row.GATE_PASS_NO ?? "").trim() === "";
    (Array.isArray(columns) ? columns : []).forEach(
      ([label, columnWidth], columnIndex) => {
        const scaledWidth = columnWidth * scale;
        drawReportCell(
          doc,
          values[columnIndex],
          x,
          rowY,
          scaledWidth,
          rowHeight,
          {
            fontSize: 9,
            align: "center",
            wrap: true,
            padding: cellPadding,
          },
        );
        if (shouldStrikeRow && label === "Name of the Worker") {
          drawReportCellStrikeThrough(
            doc,
            values[columnIndex],
            x,
            rowY,
            scaledWidth,
            9,
            cellPadding,
          );
        }
        x += scaledWidth;
      },
    );
    rowY += rowHeight;
  });
  const registerPageRange = doc.bufferedPageRange();
  for (
    let pageIndex = registerPageRange.start;
    pageIndex < registerPageRange.start + registerPageRange.count;
    pageIndex += 1
  ) {
    doc.switchToPage(pageIndex);
    const bottomMargin = doc.page.margins.bottom;
    doc.page.margins.bottom = 0;
    doc
      .font("Helvetica")
      .fontSize(8)
      .text(
        `Page: ${pageIndex + 1}/${registerPageRange.count}`,
        left,
        doc.page.height - bottomMargin + 6,
        { width, align: "center", lineBreak: false },
      );
    doc.page.margins.bottom = bottomMargin;
  }
  return new Promise((resolve) => {
    doc.on("end", () => resolve(Buffer.concat(buffers)));
    doc.end();
  });
}

function formatMaterialReportDate(value) {
  if (!value) return "";
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime())
    ? String(value)
    : date.toLocaleDateString("en-GB", { timeZone: "UTC" });
}

function formatMaterialReportTime(value) {
  if (!value) return "";
  if (value instanceof Date) {
    return value.toLocaleTimeString("en-GB", {
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hour12: false,
      timeZone: "UTC",
    });
  }
  const text = String(value);
  const match = text.match(/(?:T|\s)?(\d{1,2}:\d{2})(?::\d{2})?/);
  return match ? match[0] : text;
}

function isMaterialRecordApproved(row) {
  return (
    String(row?.Approval_Status || "")
      .trim()
      .toUpperCase() === "APPROVED"
  );
}

function drawMaterialGatepassField(
  doc,
  x,
  y,
  width,
  height,
  label,
  value,
  options = {},
) {
  doc.save();
  doc.lineWidth(0.45).strokeColor("#283b78").rect(x, y, width, height).stroke();
  doc
    .fillColor("#111111")
    .font("Helvetica-Bold")
    .fontSize(options.labelSize || 5.5)
    .text(label, x + 3, y + 2, {
      width: width - 6,
      height: 7,
      ellipsis: true,
      lineBreak: false,
    });
  if (options.value !== false) {
    doc
      .fillColor(value ? "#bd1833" : "#111111")
      .font("Helvetica")
      .fontSize(options.valueSize || 7)
      .text(String(value ?? ""), x + 3, y + 9, {
        width: width - 6,
        height: Math.max(6, height - 11),
        ellipsis: !options.wrap,
        lineBreak: Boolean(options.wrap),
        valign: "center",
      });
  }
  doc.restore();
}

const materialGatepassCopyHeight = 273;
const materialGatepassCopyGap = 16;

function drawMaterialGatepassCopy(
  doc,
  row,
  copyTitle,
  config,
  logoPath,
  startY,
) {
  const isApproved = isMaterialRecordApproved(row);
  const left = doc.page.margins.left;
  const width = doc.page.width - doc.page.margins.left - doc.page.margins.right;
  const x = left;
  const y = startY;
  const halfWidth = width / 2;
  const direction = config.direction === "IN" ? "INWARD" : "OUTWARD";
  const destination = config.direction === "IN" ? row.To : row.From;
  const gateTime =
    config.direction === "IN"
      ? formatMaterialReportTime(row.Time_IN)
      : formatMaterialReportTime(row.Time_OUT);

  doc.save();
  doc
    .lineWidth(0.7)
    .strokeColor("#283b78")
    .rect(x, y, width, materialGatepassCopyHeight)
    .stroke();
  doc.restore();
  doc
    .font("Helvetica-Bold")
    .fontSize(7)
    .fillColor("#111111")
    .text(copyTitle, x, y + 2, { width, align: "center", lineBreak: false });

  const headerY = y + 12;
  const logoWidth = 48;
  const metaWidth = 92;
  const centerX = x + logoWidth;
  const centerWidth = width - logoWidth - metaWidth;
  if (fs.existsSync(logoPath)) {
    doc.image(logoPath, x + 5, headerY + 2, {
      fit: [logoWidth, 28],
      align: "center",
      valign: "center",
    });
  } else {
    doc
      .font("Helvetica-Bold")
      .fontSize(6)
      .fillColor("#111111")
      .text("IndianOil", x + 4, headerY + 9, {
        width: logoWidth - 8,
        align: "center",
      });
  }
  doc
    .font("Helvetica-Bold")
    .fontSize(8)
    .fillColor("#111111")
    .text(`GATE-PASS (${direction})`, centerX + 20, headerY + 5, {
      width: centerWidth,
      align: "center",
      lineBreak: false,
    });
  drawMaterialGatepassField(
    doc,
    x + width - metaWidth,
    headerY,
    metaWidth,
    16,
    "GATE PASS NO.",
    row.Gate_Pass_No ?? row["Gate Pass No"],
  );
  drawMaterialGatepassField(
    doc,
    x + width - metaWidth,
    headerY + 16,
    metaWidth,
    17,
    "DATE",
    formatMaterialReportDate(row.Date_Entry),
  );

  let fieldY = headerY + 33;
  drawMaterialGatepassField(
    doc,
    x,
    fieldY,
    width,
    16,
    "LOCATION",
    destination || row.Location_Code,
  );
  fieldY += 16;
  drawMaterialGatepassField(
    doc,
    x,
    fieldY,
    halfWidth,
    18,
    "CONTRACTOR NAME",
    row.Contractor_Name,
  );
  drawMaterialGatepassField(
    doc,
    x + halfWidth,
    fieldY,
    halfWidth,
    18,
    "PERSON RESPONSIBLE",
    row.Person_responsible,
  );
  fieldY += 18;
  drawMaterialGatepassField(
    doc,
    x,
    fieldY,
    halfWidth,
    17,
    "MOBILE NO.",
    row.Contractor_Mobile,
  );
  drawMaterialGatepassField(
    doc,
    x + halfWidth,
    fieldY,
    halfWidth,
    17,
    "AADHAAR NO.",
    row.Contractor_Aadhaar,
  );
  fieldY += 17;
  drawMaterialGatepassField(
    doc,
    x,
    fieldY,
    width,
    16,
    "DRIVING LICENSE NO.",
    row.Driver_License,
  );
  fieldY += 16;

  doc.save();
  doc.rect(x, fieldY, width, 16).fillAndStroke("#e8edf7", "#283b78");
  doc
    .fillColor("#111111")
    .font("Helvetica-Bold")
    .fontSize(6.5)
    .text(
      config.direction === "IN"
        ? "IS AUTHORISED TO BRING THE FOLLOWING INSIDE THE GATE"
        : "IS AUTHORISED TO TAKE THE FOLLOWING OUTSIDE THE GATE",
      x + 3,
      fieldY + 6,
      { width: width - 6, align: "center", lineBreak: false },
    );
  doc.restore();
  fieldY += 16;

  drawMaterialGatepassField(
    doc,
    x,
    fieldY,
    halfWidth,
    27,
    "DESCRIPTION",
    row.Materials,
    {
      wrap: true,
    },
  );
  drawMaterialGatepassField(
    doc,
    x + halfWidth,
    fieldY,
    halfWidth,
    27,
    "NUMBER / QTY.",
    row.Quantity,
  );
  fieldY += 27;
  drawMaterialGatepassField(
    doc,
    x,
    fieldY,
    halfWidth,
    25,
    "CONTENTS",
    row.Content || "NA",
  );
  drawMaterialGatepassField(
    doc,
    x + halfWidth,
    fieldY,
    halfWidth,
    25,
    "VEHICLE NO.",
    row.Vehicle_No || "By Hand",
  );
  fieldY += 25;
  drawMaterialGatepassField(
    doc,
    x,
    fieldY,
    halfWidth,
    25,
    "PURPOSE",
    row.Purpose,
    {
      wrap: true,
    },
  );
  drawMaterialGatepassField(
    doc,
    x + halfWidth,
    fieldY,
    halfWidth,
    25,
    "CHALLAN NO. / LR NO.",
    row.Challan_No || "",
  );
  fieldY += 25;
  drawMaterialGatepassField(
    doc,
    x,
    fieldY,
    width / 3,
    24,
    "TIME (HRS)",
    gateTime,
  );
  drawMaterialGatepassField(
    doc,
    x + width / 3,
    fieldY,
    (width * 2) / 3,
    24,
    "DRIVER'S NAME",
    row.Driver_Name,
  );
  fieldY += 24;
  drawMaterialGatepassField(
    doc,
    x,
    fieldY,
    halfWidth,
    25,
    "DATE",
    formatMaterialReportDate(row.Date_Entry),
  );
  drawMaterialGatepassField(
    doc,
    x + halfWidth,
    fieldY,
    halfWidth / 2,
    25,
    "OFFICER",
    `${String(row.Officer_Name || "")
      .trim()
      .replace(/\s+/g, " ")
      .toLowerCase()
      .replace(/\b\w/g, (character) => character.toUpperCase())}`,
  );
  drawMaterialGatepassField(
    doc,
    x + halfWidth + halfWidth / 2,
    fieldY,
    halfWidth / 2,
    25,
    "SIGNATURE",
    isApproved ? `Already Approved Online` : "",
  );
  fieldY += 25;
  drawMaterialGatepassField(
    doc,
    x,
    fieldY,
    halfWidth,
    20,
    "SECURITY ON DUTY",
    row.Security_Name,
  );
  drawMaterialGatepassField(
    doc,
    x + halfWidth,
    fieldY,
    halfWidth,
    20,
    "DESIGNATION",
    isApproved ? row.Officer_Designation_For_Print || "" : "",
  );
}

function createMaterialGatepassReport(rows, config) {
  const gatepassRows = Array.isArray(rows) ? rows : [rows];
  const doc = new PDFDocument({ size: "A5", layout: "portrait", margin: 12 });
  const buffers = [];
  doc.on("data", (chunk) => buffers.push(chunk));
  const logoPath = path.join(__dirname, "public", "iocl.png");
  gatepassRows.forEach((row, index) => {
    if (index > 0) {
      doc.addPage({ size: "A5", layout: "portrait", margin: 12 });
    }
    const contentHeight =
      doc.page.height - doc.page.margins.top - doc.page.margins.bottom;
    const totalCopyHeight =
      materialGatepassCopyHeight * 2 + materialGatepassCopyGap;
    const firstCopyY =
      doc.page.margins.top + Math.max(0, (contentHeight - totalCopyHeight) / 2);
    drawMaterialGatepassCopy(
      doc,
      row,
      "Original Copy",
      config,
      logoPath,
      firstCopyY,
    );
    drawMaterialGatepassCopy(
      doc,
      row,
      "Duplicate Copy",
      config,
      logoPath,
      firstCopyY + materialGatepassCopyHeight + materialGatepassCopyGap,
    );
  });
  return new Promise((resolve, reject) => {
    doc.on("error", reject);
    doc.on("end", () => resolve(Buffer.concat(buffers)));
    doc.end();
  });
}

function createMaterialRegisterReport(
  rows,
  sourceType,
  sourceTitle,
  registerType,
  fromDate,
  toDate,
) {
  const showTimeIn = [
    "ioc_incoming",
    "contractor_incoming",
    "vehicle_inward",
  ].includes(sourceType) || registerType=="vehicle in_out";
  const showTimeOut = [
    "ioc_returnable",
    "ioc_non_return",
    "contractor_returnable",
    "contractor_non_return",
    "vehicle_outward",
  ].includes(sourceType);
  const doc = new PDFDocument({
    size: "A4",
    layout: "landscape",
    margin: 20,
    bufferPages: true,
  });
  const buffers = [];
  doc.on("data", (chunk) => buffers.push(chunk));
  const left = doc.page.margins.left;
  const width = doc.page.width - doc.page.margins.left - doc.page.margins.right;
  const logoPath = path.join(__dirname, "public", "iocl.png");
  const title =
  registerType=="vehicle in_out"? `VEHICLE ${sourceType === "vehicle_inward" ? "IN" : "IN / OUT"} REGISTER` :
    sourceType === "vehicle_outward" || sourceType === "vehicle_inward"
      ? `${sourceType === "vehicle_inward" ? "INWARD" : "OUTWARD"} REGISTER`
      : `${sourceTitle} MATERIAL REGISTER`;
  const columns =
    registerType=="vehicle in_out"
      ? [
          ["SL No", 0.4, (row, index) => index + 1],
          [
            "Date Entry",
            0.8,
            (row) => formatMaterialReportDate(sourceType === "vehicle_inward" ? row.Date_Entry : row.Inward_Date),
          ],
          ...(showTimeOut
            ? [["Date Exit", 0.8, (row) => formatMaterialReportDate(row.Date_Entry)]]
            : []),
          ["Vehicle No", 0.9, (row) => row.Vehicle_No],
          ["Driver Name", 0.8, (row) => row.Driver_Name],
          ["Driver Aadhaar", 1.0, (row) => row.Driver_Aadhaar],
          ["Driver Mobile", 0.85, (row) => row.Driver_Mobile],
          ["Driver License", 0.8, (row) => row.Driver_License],
          ["Helper Name", 0.8, (row) => row.Helper_Name],
          ["Contractor Name", 1, (row) => row.Contractor_Name],
          ["Contractor Aadhaar", 1.0, (row) => row.Contractor_Aadhaar],
          ["Contractor Mobile", 0.85, (row) => row.Contractor_Mobile],
          ...(showTimeIn
            ? [["Time In", 0.65, (row) => formatMaterialReportTime(row.Time_IN)]]
            : []),
          ...(showTimeOut
            ? [["Time Out", 0.65, (row) => formatMaterialReportTime(row.Time_OUT)]]
            : []),
          ["Security Name", 0.85, (row) => row.Security_Name],
          ["Signature of Security", 0.75, () => ""],
          ["Officer Name", 0.85, (row) => row.Officer_Name],
          [
            "Signature of Officer",
            0.75,
            (row) =>
              isMaterialRecordApproved(row)
                ? "Already Approved Online \n signature not required"
                : "",
          ],
          [
            "Approval Status",
            0.85,
            (row) => (isMaterialRecordApproved(row) ? row.Approval_Status : ""),
          ],
        ]
      : [
          ["SL No", 0.45, (row, index) => index + 1],
          [
            "Date",
            0.75,
            (row) => formatMaterialReportDate(row.Date_Entry),
          ],
          ["Vehicle No", 0.85, (row) => row.Vehicle_No || "By Hand"],
          ["From", 0.65, (row) => row.From],
          ["To", 0.65, (row) => row.To],
          ["Contractor Name", 1.15, (row) => row.Contractor_Name],
          [
            "Materials",
            1.15,
            (row) => [row.Materials, row.Content].filter(Boolean).join(" - "),
          ],
          ["Quantity", 0.65, (row) => row.Quantity],
          ["Person responsible", 1, (row) => row.Person_responsible],
          ["Challan No. / LR No.", 0.65, (row) => row.Challan_No],
          ...(showTimeIn
            ? [["Time In", 0.65, (row) => formatMaterialReportTime(row.Time_IN)]]
            : []),
          ...(showTimeOut
            ? [["Time Out", 0.65, (row) => formatMaterialReportTime(row.Time_OUT)]]
            : []),
          [
            "Gate Pass No",
            0.65,
            (row) => row.Gate_Pass_No ?? row["Gate Pass No"],
          ],
          ["Security Name", 0.85, (row) => row.Security_Name],
          ["Signature of Security", 0.75, () => ""],
          ["Officer Name", 0.85, (row) => row.Officer_Name],
          [
            "Signature of Officer",
            0.75,
            (row) =>
              isMaterialRecordApproved(row)
                ? "Already Approved Online. \n Signature is not required"
                : "",
          ],
          [
            "Approval Status",
            0.85,
            (row) => (isMaterialRecordApproved(row) ? row.Approval_Status : ""),
          ],
          ["Remarks", 1, (row) => row.Remarks],
        ];
  const totalWeight = columns.reduce((sum, [, weight]) => sum + weight, 0);
  const headerFontSize = 7;
  doc.font("Helvetica-Bold").fontSize(headerFontSize);
  const headerHeight = Math.max(
    22,
    ...columns.map(
      ([label, weight]) =>
        doc.heightOfString(String(label), {
          width: (width * weight) / totalWeight - 4,
          align: "center",
        }) + 4,
    ),
  );
  const rowPadding = 3;
  let y;

  const drawHeader = () => {
    const headerY = doc.page.margins.top;
    doc.save();
    doc.rect(left, headerY, width, 50).fillAndStroke("#00e4ed", "#111111");
    if (fs.existsSync(logoPath)) {
      doc.image(logoPath, left + 7, headerY + 6, {
        fit: [38, 38],
        align: "center",
        valign: "center",
      });
    }
    doc
      .fillColor("#111111")
      .font("Helvetica-Bold")
      .fontSize(11)
      .text(title, left + 48, headerY + 12, {
        width: width - 56,
        align: "center",
        lineBreak: false,
      });
    doc
      .font("Helvetica")
      .fontSize(7)
      .text(
        `From ${formatMaterialReportDate(fromDate)} to ${formatMaterialReportDate(toDate)}`,
        left + 48,
        headerY + 30,
        {
          width: width - 56,
          align: "center",
          lineBreak: false,
        },
      );
    doc.restore();

    y = headerY + 50;
    let x = left;
    columns.forEach(([label, weight]) => {
      const cellWidth = (width * weight) / totalWeight;
      doc.save();
      doc.rect(x, y, cellWidth, headerHeight).fill("#fff200");
      doc.restore();
      drawReportCell(doc, label, x, y, cellWidth, headerHeight, {
        bold: true,
        fontSize: headerFontSize,
        align: "center",
        padding: 2,
        wrap: true,
      });
      x += cellWidth;
    });
    y += headerHeight;
  };

  drawHeader();
  rows.forEach((row, index) => {
    const values = columns.map(([, , getValue]) =>
      String(getValue(row, index) ?? ""),
    );
    const rowFontSize = 6.5;
    doc.font("Helvetica").fontSize(rowFontSize);
    const rowHeight = Math.max(
      28,
      ...columns.map(
        ([, weight], valueIndex) =>
          doc.heightOfString(values[valueIndex], {
            width: (width * weight) / totalWeight - rowPadding * 2,
            align: "center",
          }) +
          rowPadding * 2,
      ),
    );
    if (y + rowHeight > doc.page.height - doc.page.margins.bottom) {
      doc.addPage();
      drawHeader();
    }
    let x = left;
    columns.forEach(([, weight], valueIndex) => {
      const cellWidth = (width * weight) / totalWeight;
      drawReportCell(doc, values[valueIndex], x, y, cellWidth, rowHeight, {
        fontSize: rowFontSize,
        align: "center",
        padding: rowPadding,
        wrap: true,
      });
      x += cellWidth;
    });
    y += rowHeight;
  });

  const pageRange = doc.bufferedPageRange();
  for (
    let pageIndex = pageRange.start;
    pageIndex < pageRange.start + pageRange.count;
    pageIndex += 1
  ) {
    doc.switchToPage(pageIndex);
    doc
      .font("Helvetica")
      .fontSize(7)
      .fillColor("#111111")
      .text(
        `Page ${pageIndex + 1} of ${pageRange.count}`,
        left,
        doc.page.height - doc.page.margins.bottom - 12,
        { width, align: "center", lineBreak: false },
      );
  }
  return new Promise((resolve, reject) => {
    doc.on("error", reject);
    doc.on("end", () => resolve(Buffer.concat(buffers)));
    doc.end();
  });
}

// APP_BASE_URL must be set in the environment where server.js itself runs (not the Amplify frontend build config),
// since REACT_APP_ prefixed vars are only injected into the React bundle at build time and are never visible here.
const labourWorkflowBaseUrl = (
  process.env.APP_BASE_URL || "http://localhost:3001"
).replace(/\/$/, "");

async function sendLabourWorkflowEmail(officerEmail, requestToken, rows) {
  const applicationLink = `${labourWorkflowBaseUrl}/approve-labour/${requestToken}`;
  const first = rows[0] || {};

  await transporter.sendMail({
    from: '"IOCL_Utility_App" <no-reply>',
    to: officerEmail,
    subject: `Action required: Labour pass request for ${first.CONTRACTOR || "contractor"}`,
    html: `<div style="font-family:Aptos;font-size:14px;max-width:640px;margin:auto;padding:28px;border:1px solid #d9e2ec;border-radius:10px;color:#1f2937"><h2 style="color:#0b5cab;margin:0 0 8px">Worker Entry Approval</h2><p>A request for <strong>${rows.length} worker${rows.length === 1 ? "" : "s"}</strong> is waiting for your review.</p><p><strong>Contractor:</strong> ${first.CONTRACTOR || ""}<br><br><strong>Worker${rows.length === 1 ? "" : "s"}:</strong> ${rows.map((row) => row.LABOUR_NAME || row.labourName || "").join(", ")}<br><br><strong>Purpose:</strong> ${first.PURPOSE || ""}<br><br><strong>Time In:</strong> ${first.TIME_IN || ""}</p><p style="text-align:center;margin:28px 0"><a href="${applicationLink}" style="background:#0b5cab;color:white;padding:13px 22px;text-decoration:none;border-radius:5px;font-weight:bold">Review and approve</a></p></div>`,
  });
}

const materialRequestTypes = {
  ioc_incoming: {
    table: "Material_Iocl_Incoming",
    register: "Material_Inward",
    direction: "IN",
    materialType: "IOCL",
    incoming: true,
    returnable: false,
    typeOfRequest: "IOCL Material Inward",
    destinationTable: "IOCL Incoming",
  },
  contractor_incoming: {
    table: "Material_Contractor_Incoming",
    register: "Material_Inward",
    direction: "IN",
    materialType: "Contractor",
    incoming: true,
    returnable: false,
    typeOfRequest: "Contractor Material Inward",
    destinationTable: "Contractor Incoming",
  },
  ioc_returnable: {
    table: "Material_Iocl_Return",
    register: "Material_Outward",
    direction: "OUT",
    materialType: "IOCL",
    incoming: false,
    returnable: true,
    typeOfRequest: "IOCL Material Returnable Outward",
    destinationTable:"IOCL Returnable",
  },
  ioc_non_return: {
    table: "Material_Iocl_NonReturn",
    register: "Material_Outward",
    direction: "OUT",
    materialType: "IOCL",
    incoming: false,
    returnable: false,
    typeOfRequest: "IOCL Material Non-Returnable Outward",
    destinationTable: "IOCL Non-Returnable",
  },
  contractor_returnable: {
    table: "Material_Contractor_Return",
    register: "Material_Outward",
    direction: "OUT",
    materialType: "Contractor",
    incoming: false,
    returnable: true,
    typeOfRequest: "Contractor Material Returnable Outward",
    destinationTable: "Contractor Returnable",
  },
  contractor_non_return: {
    table: "Material_Contractor_NonReturn",
    register: "Material_Outward",
    direction: "OUT",
    materialType: "Contractor",
    incoming: false,
    returnable: false,
    typeOfRequest: "Contractor Material Non-Returnable Outward",
    destinationTable: "Contractor Non-Returnable",
  },
  vehicle_inward: {
    table: null,
    register: "Material_Inward",
    direction: "IN",
    materialType: "",
    incoming: false,
    returnable: false,
    typeOfRequest: "Vehicle Inward",
    destinationTable: "Vehicle Inward",
  },
  vehicle_outward: {
    table: null,
    register: "Material_Outward",
    direction: "OUT",
    materialType: "",
    incoming: false,
    returnable: false,
    typeOfRequest: "Vehicle Outward",
    destinationTable: "Vehicle Outward",
  },
};
const materialTableNames = new Set([
  ...Object.values(materialRequestTypes).flatMap(({ table, register }) => [
    table,
    register,
  ]),
  "Material_Entry_Form",
]);
const returnableMaterialTables = new Set([
  "Material_Iocl_Return",
  "Material_Contractor_Return",
]);
const materialColumnAliases = {
  Outward_No: ["Outward_No", "Outward No"],
  Outward_Date: ["Outward_Date", "Outward Date"],
  Outward_Time: ["Outward_Time", "Outward Time"],
  Gate_Pass_No: ["Gate_Pass_No", "Gate Pass No", "GatePassNo"],
};

function resolveMaterialColumn(columns, column) {
  const candidates = materialColumnAliases[column] || [column];
  return candidates.find((candidate) => columns.has(candidate.toUpperCase()));
}

function parseMaterialDate(value) {
  const match = String(value || "").match(/^(\d{2})-(\d{2})-(\d{4})$/);
  if (!match) return null;
  const [, day, month, year] = match;
  const parsed = new Date(
    Date.UTC(Number(year), Number(month) - 1, Number(day)),
  );
  if (
    parsed.getUTCFullYear() !== Number(year) ||
    parsed.getUTCMonth() !== Number(month) - 1 ||
    parsed.getUTCDate() !== Number(day)
  ) {
    return null;
  }
  return parsed;
}

function parseMaterialEntryDate(value) {
  const text = String(value || "").trim();
  const isoDate = text.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!isoDate) return parseMaterialDate(text);
  const [, year, month, day] = isoDate;
  return parseMaterialDate(`${day}-${month}-${year}`);
}

function materialApprovalSecret() {
  const secret =
    process.env.MATERIAL_APPROVAL_SECRET || process.env.AZURE_SQL_PASSWORD;
  if (!secret) throw new Error("MATERIAL_APPROVAL_SECRET is not configured.");
  return secret;
}

function createMaterialApprovalToken(claims) {
  const encodedClaims = `z~${zlib
    .deflateRawSync(Buffer.from(JSON.stringify(claims)))
    .toString("base64url")}`;
  const signature = crypto
    .createHmac("sha256", materialApprovalSecret())
    .update(encodedClaims)
    .digest("base64url");
  return `${encodedClaims}.${signature}`;
}

function readMaterialApprovalToken(token) {
  const [encodedClaims, signature, extra] = String(token || "").split(".");
  if (!encodedClaims || !signature || extra) return null;
  const expectedSignature = crypto
    .createHmac("sha256", materialApprovalSecret())
    .update(encodedClaims)
    .digest();
  const providedSignature = Buffer.from(signature, "base64url");
  if (
    expectedSignature.length !== providedSignature.length ||
    !crypto.timingSafeEqual(expectedSignature, providedSignature)
  ) {
    return null;
  }
  let claims;
  try {
    const encodedPayload = encodedClaims.startsWith("z~")
      ? zlib
          .inflateRawSync(Buffer.from(encodedClaims.slice(2), "base64url"))
          .toString("utf8")
      : Buffer.from(encodedClaims, "base64url").toString("utf8");
    claims = JSON.parse(encodedPayload);
  } catch {
    return null;
  }
  if (
    !claims ||
    !Array.isArray(claims.targets) ||
    claims.targets.length < 1 ||
    claims.targets.length > 2 ||
    !claims.targets.every(
      (target) =>
        target &&
        materialTableNames.has(target.table) &&
        Number.isInteger(target.id) &&
        target.id > 0,
    ) ||
    !claims.locationCode ||
    !isValidEmail(claims.officerEmail) ||
    (claims.returnedOutward &&
      (!returnableMaterialTables.has(claims.returnedOutward.table) ||
        !Number.isInteger(claims.returnedOutward.id) ||
        claims.returnedOutward.id <= 0 ||
        !claims.targets.some(
          (target) => target.table === "Material_Inward",
        ))) ||
    (claims.vehicleOutward &&
      (!Number.isInteger(claims.vehicleOutward.inwardId) ||
        claims.vehicleOutward.inwardId <= 0 ||
        !claims.targets.some((target) => target.table === "Material_Outward")))
  ) {
    return null;
  }
  return claims;
}

async function getMaterialTableColumns(transaction, tableName) {
  const request = new sql.Request(transaction);
  request.input("tableName", sql.NVarChar(128), tableName);
  const result = await request.query(`
      SELECT COLUMN_NAME
      FROM INFORMATION_SCHEMA.COLUMNS
      WHERE TABLE_SCHEMA = 'dbo' AND TABLE_NAME = @tableName
    `);
  return new Set(
    (result.recordset || []).map((column) =>
      String(column.COLUMN_NAME).toUpperCase(),
    ),
  );
}

async function getNextMaterialGatePassNo(
  transaction,
  registerTable,
  locationCode,
) {
  const columns = await getMaterialTableColumns(transaction, registerTable);
  const gatePassColumn = resolveMaterialColumn(columns, "Gate_Pass_No");
  if (!gatePassColumn) {
    throw new Error(
      `The database table dbo.${registerTable} is missing the Gate_Pass_No column.`,
    );
  }
  const locationCodeColumn = resolveMaterialColumn(columns, "Location_Code");
  if (!locationCodeColumn) {
    throw new Error(
      `The database table dbo.${registerTable} is missing the Location_Code column.`,
    );
  }

  const lockRequest = new sql.Request(transaction);
  lockRequest.input(
    "resource",
    sql.NVarChar(255),
    `MaterialGatePass:${registerTable}:${locationCode}`,
  );
  const lockResult = await lockRequest.query(`
      DECLARE @lockResult INT;
      EXEC @lockResult = sys.sp_getapplock
        @Resource = @resource,
        @LockMode = 'Exclusive',
        @LockOwner = 'Transaction',
        @LockTimeout = 10000;
      SELECT @lockResult AS lockResult;
    `);
  if (lockResult.recordset?.[0]?.lockResult < 0) {
    throw new Error(
      `Could not reserve the next gate pass number for dbo.${registerTable}.`,
    );
  }

  const request = new sql.Request(transaction);
  request.input("locationCode", sql.NVarChar(100), locationCode);
  const result = await request.query(`
      SELECT
        ISNULL(MAX(TRY_CONVERT(INT, [${gatePassColumn}])), 0) + 1 AS nextGatePassNo,
        COUNT(CASE
          WHEN [${gatePassColumn}] IS NOT NULL
            AND TRY_CONVERT(INT, [${gatePassColumn}]) IS NULL
          THEN 1
        END) AS invalidGatePassCount
      FROM dbo.[${registerTable}]
      WHERE [${locationCodeColumn}] = @locationCode
    `);
  const row = result.recordset?.[0];
  if (row?.invalidGatePassCount > 0) {
    throw new Error(
      `The gate pass numbers in dbo.${registerTable} contain non-numeric values.`,
    );
  }
  const nextGatePassNo = Number(row?.nextGatePassNo);
  if (!Number.isSafeInteger(nextGatePassNo) || nextGatePassNo < 1) {
    throw new Error(`Could not calculate the next gate pass number.`);
  }
  return nextGatePassNo;
}

async function insertMaterialRecord(
  transaction,
  tableName,
  values,
  requiredColumns,
) {
  const columns = await getMaterialTableColumns(transaction, tableName);
  if (!columns.size) {
    throw new Error(`The database table dbo.${tableName} does not exist.`);
  }
  const missingColumns = requiredColumns.filter(
    (column) => !resolveMaterialColumn(columns, column),
  );
  if (missingColumns.length) {
    throw new Error(
      `The database table dbo.${tableName} is missing required columns: ${missingColumns.join(", ")}.`,
    );
  }

  const availableValues = Object.entries(values)
    .map(([column, value]) => ({
      column: resolveMaterialColumn(columns, column),
      value,
    }))
    .filter((entry) => entry.column);
  const request = new sql.Request(transaction);
  const placeholders = availableValues.map(({ column, value }, index) => {
    const parameter = `materialValue${index}`;
    const normalizedColumn = column.replace(/\s+/g, "_");
    const type =
      normalizedColumn === "Inward_Date"
        ? sql.Date
        : normalizedColumn === "Date_Entry" ||
            normalizedColumn === "Outward_Date" ||
            normalizedColumn === "CREATED_AT"
          ? sql.DateTime2
          : ["Gate_Pass_No", "GatePassNo"].includes(normalizedColumn)
            ? sql.Int
            : sql.NVarChar(sql.MAX);
    request.input(parameter, type, value);
    return `@${parameter}`;
  });
  const columnSql = availableValues
    .map(({ column }) => `[${column}]`)
    .join(", ");
  const result = await request.query(`
      INSERT INTO dbo.[${tableName}] (${columnSql})
      OUTPUT INSERTED.[ID] AS ID
      VALUES (${placeholders.join(", ")})
    `);
  const insertedId = result.recordset?.[0]?.ID;
  if (!Number.isInteger(insertedId)) {
    throw new Error(`Could not read the generated ID from dbo.${tableName}.`);
  }
  return insertedId;
}

function escapeMaterialHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

async function sendMaterialApprovalEmail(officerEmail, token, details) {
  const applicationLink = `${labourWorkflowBaseUrl}/approve-material?token=${encodeURIComponent(token)}`;
  const fields = [
    ["Type of request", details.Destination_Table],
    ["Location", details.Location_Code],
    [
      "Entry date",
      details.Date_Entry
        ? details.Date_Entry.toLocaleDateString("en-GB").replace(/\//g, "-")
        : details.Date_Entry,
    ],
    ["Time", details.direction === "IN" ? details.Time_IN : details.Time_OUT],
    ["From", details.From],
    ["To", details.To],
    ["Approving officer", details.Officer_Name],
    ["Contractor", details.Contractor_Name],
    ["Contractor mobile", details.Contractor_Mobile],
    ["Contractor Aadhaar", details.Contractor_Aadhaar],
    ["Responsible person", details.Person_responsible],
    ["Material", details.Materials],
    ["Content", details.Content],
    ["Purpose", details.Purpose],
    ["Remarks", details.Remarks],
    ["Quantity", details.Quantity],
    ["Challan No. / LR No.", details.Challan_No],
    ["Gate pass No", details.Gate_Pass_No],
    ["Vehicle No", details.Vehicle_No || "By Hand"],
    ["Driver", details.Driver_Name],
    ["Helper", details.Helper_Name],
    ["Driver mobile", details.Driver_Mobile],
    ["Driver Aadhaar", details.Driver_Aadhaar],
    ["Driver license", details.Driver_License],
    ["Security", details.Security_Name],
    ["Returnable outward No", details.Outward_No],
    [
      "Returnable outward date",
      details.Outward_Date
        ? details.Outward_Date.toLocaleDateString("en-GB").replace(/\//g, "-")
        : details.Outward_Date,
    ],
    ["Returnable outward time", details.Outward_Time],
    ["Approval status", "Pending"],
  ].filter(
    ([, value]) => value !== null && value !== undefined && value !== "",
  );
  const detailsHtml = fields
    .map(
      ([label, value]) =>
        `<tr><th style="text-align:left;padding:7px;border:1px solid #d9e2ec">${escapeMaterialHtml(label)}</th><td style="padding:7px;border:1px solid #d9e2ec">${escapeMaterialHtml(value)}</td></tr>`,
    )
    .join("");
  const detailsText = fields
    .map(([label, value]) => `${label}: ${value}`)
    .join("\n");
  await transporter.sendMail({
    from: '"IOCL_Utility_App" <no-reply>',
    to: officerEmail,
    subject: `Action required: ${details.Title} request approval`,
    text: `A ${details.Title.toLowerCase()} is waiting for your approval.\n\n${detailsText}\n\nReview and approve: ${applicationLink}`,
    html: `<div style="font-family:Arial,sans-serif;font-size:14px;max-width:720px;margin:auto;padding:28px;border:1px solid #d9e2ec;border-radius:10px;color:#1f2937"><h2 style="color:#0b5cab">${details.Title} Request Approval</h2><p>A ${details.Title.toLowerCase()} request approval is waiting for your review. Approval status: <strong>Pending</strong>.</p><table style="border-collapse:collapse;width:100%">${detailsHtml}</table><p style="text-align:center;margin:28px 0"><a href="${applicationLink}" style="background:#0b5cab;color:white;padding:13px 22px;text-decoration:none;border-radius:5px;font-weight:bold">Review and approve</a></p></div>`,
  });
}

app.get("/api/material-returns", async (req, res) => {
  let pool;
  try {
    const locationCode = String(req.query.locationCode || "").trim();
    const sourceType = String(req.query.sourceType || "").trim();
    const config = materialRequestTypes[sourceType];
    if (!locationCode || !config?.incoming) {
      return res.status(400).json({
        message: "A valid location and incoming material type are required.",
      });
    }

    pool = await new sql.ConnectionPool(getSqlConfig()).connect();
    const request = pool.request();
    request.input("locationCode", sql.NVarChar(100), locationCode);
    const returnTable =
      config.materialType === "IOCL"
        ? "Material_Iocl_Return"
        : "Material_Contractor_Return";
    const result = await request.query(`
        SELECT *
        FROM dbo.[${returnTable}]
        WHERE Location_Code = @locationCode
          AND UPPER(LTRIM(RTRIM(Approval_Status))) = 'APPROVED'
          AND UPPER(LTRIM(RTRIM(ISNULL(Return_Status, 'PENDING')))) <> 'RETURNED'
        ORDER BY ID DESC
      `);
    return res.json({
      rows: (result.recordset || []).map((row) => ({
        outwardNo: row.ID,
        outwardGatePassNo: row.Gate_Pass_No,
        dateEntry: row.Date_Entry
          ? new Date(row.Date_Entry).toLocaleDateString("en-GB")
          : "",
        contractorName: row.Contractor_Name || "",
        materials: row.Materials || "",
        formValues: {
          fromLocation: row["From"] || "",
          toLocation: row["To"] || "",
          contractorName: row.Contractor_Name || "",
          contractorMobile: row.Contractor_Mobile || "",
          contractorAadhaar: row.Contractor_Aadhaar || "",
          contractorPerson: row.Person_responsible || "",
          securityName: row.Security_Name || "",
          material: row.Materials || "",
          content: row.Content || "",
          purpose: row.Purpose || "",
          remarks: row.Remarks || "",
          vehicleNo: row.Vehicle_No || "",
          driverName: row.Driver_Name || "",
          helperName: row.Helper_Name || "",
          driverMobile: row.Driver_Mobile || "",
          driverAadhaar: row.Driver_Aadhaar || "",
          driverLicense: row.Driver_License || "",
          quantity: row.Quantity || "",
          challanNo: row.Challan_No || "",
          personOrVehicle: row.Person_OR_Vehicle || "",
        },
      })),
    });
  } catch (error) {
    console.error("Material returnable list request failed:", error);
    return res.status(500).json({ message: error.message });
  } finally {
    if (pool) await pool.close();
  }
});

app.get("/api/material-pending-tt-outward", async (req, res) => {
  let pool;
  try {
    const locationCode = String(req.query.locationCode || "").trim();
    if (!locationCode) {
      return res.status(400).json({
        message:
          "A valid location is required to load pending vehicle entries.",
      });
    }

    pool = await new sql.ConnectionPool(getSqlConfig()).connect();
    const inwardColumns = await getMaterialTableColumns(
      pool,
      "Material_Inward",
    );
    const outwardNoColumn = resolveMaterialColumn(inwardColumns, "Outward_No");
    if (!outwardNoColumn) {
      throw new Error(
        "The Material_Inward table is missing the Outward_No column.",
      );
    }

    const request = pool.request();
    request.input("locationCode", sql.NVarChar(100), locationCode);
    const result = await request.query(`
        SELECT *
        FROM dbo.Material_Inward
        WHERE Location_Code = @locationCode
          AND [${outwardNoColumn}] IS NULL
          AND Vehicle_No IS NOT NULL
          AND UPPER(LTRIM(RTRIM(Approval_Status))) = 'APPROVED'
        ORDER BY ID DESC
      `);

    return res.json({
      rows: (result.recordset || []).map((row) => ({
        inwardNo: row.ID,
        inwardGatePassNo: row.Gate_Pass_No,
        dateEntry: row.Date_Entry
          ? new Date(row.Date_Entry).toLocaleDateString("en-GB")
          : "",
        Vehicle_No: row.Vehicle_No || "",
        contractorName: row.Contractor_Name || "",
        purpose: row.Purpose || "",
        formValues: {
          fromLocation: row["From"] || "",
          toLocation: row["To"] || "",
          contractorName: row.Contractor_Name || "",
          contractorMobile: row.Contractor_Mobile || "",
          contractorAadhaar: row.Contractor_Aadhaar || "",
          contractorPerson: row.Person_responsible || "",
          material: row.Materials || "",
          content: row.Content || "",
          purpose: row.Purpose || "",
          remarks: row.Remarks || "",
          vehicleNo: row.Vehicle_No || "",
          driverName: row.Driver_Name || "",
          helperName: row.Helper_Name || "",
          driverMobile: row.Driver_Mobile || "",
          driverAadhaar: row.Driver_Aadhaar || "",
          driverLicense: row.Driver_License || "",
          quantity: row.Quantity || "",
          challanNo: row.Challan_No || "",
        },
      })),
    });
  } catch (error) {
    console.error("Pending vehicle outward list request failed:", error);
    return res.status(500).json({ message: error.message });
  } finally {
    if (pool) await pool.close();
  }
});

app.get("/api/material-register", async (req, res) => {
  let pool;
  try {
    const locationCode = String(req.query.locationCode || "").trim();
    const sourceType = String(req.query.sourceType || "").trim();
    const sourceTitle = String(req.query.sourceTitle || "").trim();
    const registerType = String(req.query.registerType || "").trim();
    const view = String(req.query.view || "").trim();
    const format = String(req.query.format || "")
      .trim()
      .toLowerCase();
    const config = materialRequestTypes[sourceType];
    if (
      !locationCode ||
      !config ||
      !["details", "not-returned"].includes(view)
    ) {
      return res.status(400).json({
        message:
          "A valid location, material type, and register view are required.",
      });
    }
    if (format && format !== "pdf") {
      return res
        .status(400)
        .json({ message: "A valid register format is required." });
    }
    if (format === "pdf" && view !== "details") {
      return res.status(400).json({
        message: "Print the register using a selected From and To date range.",
      });
    }
    if (view === "not-returned" && !config.returnable) {
      return res.status(400).json({
        message: "The selected material type does not have returnable records.",
      });
    }

    let fromDate;
    let toDate;
    if (view === "details") {
      fromDate = parseMaterialDate(req.query.fromDate);
      toDate = parseMaterialDate(req.query.toDate);
      if (!fromDate || !toDate || fromDate > toDate) {
        return res.status(400).json({
          message: "Select a valid From and To date range.",
        });
      }
    }

    const tableName =
      view === "not-returned" ? config.table : config.table || config.register;
    if (!tableName || !materialTableNames.has(tableName)) {
      return res.status(400).json({
        message: "The selected material type has no register table.",
      });
    }
    pool = await new sql.ConnectionPool(getSqlConfig()).connect();
    const request = pool.request();
    request.input("locationCode", sql.NVarChar(100), locationCode);
    const isEmptyVehicleRegister = registerType=="vehicle in_out";
    const registerAlias = "registerRecord";
    let query =`SELECT registerRecord.*
      FROM dbo.[${tableName}] AS registerRecord
      WHERE registerRecord.Location_Code = @locationCode
    `;

    // let query = isEmptyVehicleRegister
    //   ? `
    //       SELECT outward.*, inward.Remarks AS Inward_Remarks
    //       FROM dbo.Material_Outward AS outward
    //       LEFT JOIN dbo.Material_Inward AS inward
    //         ON inward.ID = TRY_CONVERT(INT, outward.Inward_No)
    //         AND inward.Location_Code = outward.Location_Code
    //       WHERE outward.Location_Code = @locationCode
    //     `
    //   : `
    //       SELECT registerRecord.*
    //       FROM dbo.[${tableName}] AS registerRecord
    //       WHERE registerRecord.Location_Code = @locationCode
    //     `;

    if (registerType=="vehicle in_out") {
      query += `
          AND UPPER(LTRIM(RTRIM(registerRecord.Type))) = 'VEHICLE'
        `;
    }
    if (view === "not-returned") {
      query += `
          AND UPPER(LTRIM(RTRIM(ISNULL(${registerAlias}.Return_Status, 'PENDING')))) <> 'RETURNED'
        `;
    } else {
      request.input("fromDate", sql.Date, fromDate);
      request.input("toDate", sql.Date, toDate);
      query += `
          AND ${registerAlias}.Date_Entry >= @fromDate
          AND ${registerAlias}.Date_Entry < DATEADD(day, 1, @toDate)
        `;
    }
    query += ` ORDER BY ${registerAlias}.Date_Entry DESC, ${registerAlias}.ID DESC`;
    const result = await request.query(query);
    if (format === "pdf") {
      const rows = result.recordset || [];
      if (!rows.length) {
        return res.status(404).json({
          message: "No register records found for the selected date range.",
        });
      }
      const pdf = await createMaterialRegisterReport(
        rows,
        sourceType,
        sourceTitle,
        registerType,
        config,
        fromDate,
        toDate,
      );
      res.setHeader("Content-Type", "application/pdf");
      res.setHeader(
        "Content-Disposition",
        `inline; filename="${isEmptyVehicleRegister ? "vehicle-in-out-register" : `material-register-${sourceType}`}.pdf"`,
      );
      return res.send(pdf);
    }
    return res.json({
      rows: (result.recordset || []).map((row, index) => ({
        ID: row.ID,
        "SL No": index + 1,
        Date: row.Date_Entry
          ? new Date(row.Date_Entry).toLocaleDateString("en-GB")
          : "",
        From: row["From"] || "",
        To: row["To"] || "",
        Contractor: row.Contractor_Name || "",
        Person: row.Person_responsible || "",
        Material: row.Materials || "",
        Quantity: row.Quantity || "",
        "Gate Pass No": row.Gate_Pass_No || row["Gate Pass No"] || "",
        "Vehicle No": row.Vehicle_No || "",
        "Return Status": row.Return_Status || "Pending",
        "Approval Status": row.Approval_Status,
      })),
    });
  } catch (error) {
    console.error("Material register query failed:", error);
    return res.status(500).json({ message: error.message });
  } finally {
    if (pool) await pool.close();
  }
});

async function handleMaterialGatepassPrint(req, res) {
  let pool;
  try {
    const payload = req.method === "GET" ? req.query : req.body || {};
    const locationCode = String(payload.locationCode || "").trim();
    const sourceType = String(payload.sourceType || "").trim();
    const rawIds = req.method === "GET" ? [payload.id] : payload.ids;
    const config = materialRequestTypes[sourceType];
    const tableName = config?.table || config?.register;
    if (
      !locationCode ||
      !config ||
      !Array.isArray(rawIds) ||
      rawIds.length === 0 ||
      rawIds.some(
        (id) =>
          !Number.isInteger(Number(id)) ||
          Number(id) <= 0 ||
          Number(id) > 2147483647,
      ) ||
      !tableName ||
      !materialTableNames.has(tableName)
    ) {
      return res.status(400).json({
        message:
          "A valid location, material type, and register row selection are required.",
      });
    }

    const ids = [...new Set(rawIds.map(Number))];
    pool = await new sql.ConnectionPool(getSqlConfig()).connect();
    const rowsById = new Map();

    for (let offset = 0; offset < ids.length; offset += 1000) {
      const batch = ids.slice(offset, offset + 1000);
      const request = pool.request();
      request.input("locationCode", sql.NVarChar(100), locationCode);
      const idParameters = batch.map((id, index) => {
        const parameter = `gatePassId${index}`;
        request.input(parameter, sql.Int, id);
        return `@${parameter}`;
      });
      const result = await request.query(`
        SELECT material.*,
          (
            SELECT TOP 1 DESIGNATION
            FROM dbo.OfficerCredentials
            WHERE LOCATION_CODE = material.Location_Code
              AND UPPER(LTRIM(RTRIM(OFFICER_NAME))) =
                UPPER(LTRIM(RTRIM(material.Officer_Name)))
          ) AS Officer_Designation_For_Print
        FROM dbo.[${tableName}] AS material
        WHERE material.ID IN (${idParameters.join(", ")})
          AND material.Location_Code = @locationCode
      `);
      (result.recordset || []).forEach((row) =>
        rowsById.set(Number(row.ID), row),
      );
    }

    const rows = ids.map((id) => rowsById.get(id)).filter(Boolean);

    if (rows.length !== ids.length) {
      return res.status(409).json({
        message: "One or more selected gate passes are no longer available.",
      });
    }

    const pdf = await createMaterialGatepassReport(rows, config);
    res.setHeader("Content-Type", "application/pdf");
    res.setHeader(
      "Content-Disposition",
      `inline; filename="material-gatepasses-${sourceType}.pdf"`,
    );
    return res.send(pdf);
  } catch (error) {
    console.error("Material gate-pass report failed:", error);
    return res.status(500).json({ message: error.message });
  } finally {
    if (pool) await pool.close();
  }
}

app.get("/api/material-gatepass/print", handleMaterialGatepassPrint);
app.post("/api/material-gatepass/print", handleMaterialGatepassPrint);

app.get("/api/material-entry-form/pending", async (req, res) => {
  let pool;
  try {
    const locationCode = String(req.query.locationCode || "").trim();
    if (!locationCode || locationCode.length > 50) {
      return res.status(400).json({
        message: "A valid location code is required to import pending entries.",
      });
    }

    pool = await new sql.ConnectionPool(getSqlConfig()).connect();
    const request = pool.request();
    request.input("locationCode", sql.NVarChar(50), locationCode);
    const result = await request.query(`
        SELECT
        *
        FROM dbo.Material_Entry_Form
        WHERE Location_Code = @locationCode
          AND UPPER(LTRIM(RTRIM(Completion_Status))) = 'PENDING'
        ORDER BY CREATED_AT DESC, ID DESC
      `);

    const formatTime = (value) => {
      if (!value) return "";
      const text = value instanceof Date ? value.toISOString() : String(value);
      const match = text.match(/(?:^|T)(\d{2}:\d{2})(?::(\d{2}))?/);
      return match ? `${match[1]}:${match[2] || "00"}` : "";
    };
    const formatDate = (value) =>
      value
        ? new Date(value).toLocaleDateString("en-GB").replace(/\//g, "-")
        : "";

    return res.json({
      rows: result.recordset,
    });
  } catch (error) {
    console.error("Pending material entry import failed:", error);
    return res.status(500).json({ message: error.message });
  } finally {
    if (pool) await pool.close();
  }
});

app.patch("/api/material-entry-form/:id", async (req, res) => {
  let pool;
  let transaction;
  try {
    const role = String(req.get("x-user-role") || "").trim().toUpperCase();
    if (!["ADMIN", "SUPER_ADMIN"].includes(role)) {
      return res.status(403).json({
        message: "Only an administrator can edit material requests.",
      });
    }

    const id = Number(req.params.id);
    const locationCode = String(req.body?.locationCode || "").trim();
    const dateEntry = parseMaterialEntryDate(req.body?.date);
    const contractorName = String(req.body?.contractorName || "").trim();
    const personResponsible = String(req.body?.personResponsible || "").trim();
    const materials = String(req.body?.materials || "").trim();
    const content = String(req.body?.content || "").trim();
    const quantity = String(req.body?.quantity || "").trim();
    const vehicleNo = String(req.body?.vehicleNo || "").trim();
    pool = await new sql.ConnectionPool(getSqlConfig()).connect();
    transaction = new sql.Transaction(pool);
    await transaction.begin();
    try {
      const recordRequest = new sql.Request(transaction);
      recordRequest.input("id", sql.Int, id);
      recordRequest.input("locationCode", sql.NVarChar(100), locationCode);
      const recordResult = await recordRequest.query(`
        SELECT TOP 1 *
        FROM dbo.Material_Entry_Form WITH (UPDLOCK, HOLDLOCK)
        WHERE ID = @id
          AND Location_Code = @locationCode
          AND UPPER(LTRIM(RTRIM(ISNULL(Completion_Status, '')))) = 'PENDING'
      `);
      const existingRecord = recordResult.recordset?.[0];
      if (!existingRecord) {
        await transaction.rollback();
        return res.status(404).json({
          message: "Pending material request not found for this location.",
        });
      }
      const updateRequest = new sql.Request(transaction);
      updateRequest.input("id", sql.Int, id);
      updateRequest.input("locationCode", sql.NVarChar(100), locationCode);
      updateRequest.input("dateEntry", sql.DateTime2, dateEntry);
      updateRequest.input(
        "contractorName",
        sql.NVarChar(sql.MAX),
        contractorName,
      );
      updateRequest.input(
        "personResponsible",
        sql.NVarChar(sql.MAX),
        personResponsible,
      );
      updateRequest.input("materials", sql.NVarChar(sql.MAX), materials);
      updateRequest.input("content", sql.NVarChar(sql.MAX), content);
      updateRequest.input("quantity", sql.NVarChar(sql.MAX), quantity);
      updateRequest.input("vehicleNo", sql.NVarChar(sql.MAX), vehicleNo || null);
      const updateResult = await updateRequest.query(`
        UPDATE dbo.Material_Entry_Form
        SET Date_Entry = @dateEntry,
            Contractor_Name = @contractorName,
            Person_responsible = @personResponsible,
            Materials = @materials,
            Content = @content,
            Quantity = @quantity,
            Vehicle_No = @vehicleNo
        WHERE ID = @id
          AND Location_Code = @locationCode
          AND UPPER(LTRIM(RTRIM(ISNULL(Completion_Status, '')))) = 'PENDING'
      `);
      if (updateResult.rowsAffected[0] !== 1) {
        throw new Error("The material request is no longer pending completion.");
      }

      const updatedRecordRequest = new sql.Request(transaction);
      updatedRecordRequest.input("id", sql.Int, id);
      updatedRecordRequest.input(
        "locationCode",
        sql.NVarChar(100),
        locationCode,
      );
      const updatedRecordResult = await updatedRecordRequest.query(`
        SELECT TOP 1 *
        FROM dbo.Material_Entry_Form
        WHERE ID = @id AND Location_Code = @locationCode
      `);
      const updatedRecord = updatedRecordResult.recordset?.[0];
      if (!updatedRecord) {
        throw new Error("Unable to read the updated material request.");
      }
      await transaction.commit();
      return res.json({
        success: true,
        message: "Material request updated.",
      });
    } catch (error) {
      await transaction.rollback();
      throw error;
    }
  } catch (error) {
    console.error("Material request update failed:", error);
    return res.status(500).json({ message: error.message });
  } finally {
    if (pool) await pool.close();
  }
});

app.delete("/api/material-entry-form/:id", async (req, res) => {
  let pool;
  try {
    const role = String(req.get("x-user-role") || "").trim().toUpperCase();
    if (!["ADMIN", "SUPER_ADMIN"].includes(role)) {
      return res.status(403).json({
        message: "Only an administrator can delete material requests.",
      });
    }
    const id = Number(req.params.id);
    const locationCode = String(req.body?.locationCode || "").trim();
    if (!Number.isInteger(id) || id <= 0 || !locationCode) {
      return res.status(400).json({
        message: "Invalid material request or location.",
      });
    }

    pool = await new sql.ConnectionPool(getSqlConfig()).connect();
    const request = pool.request();
    request.input("id", sql.Int, id);
    request.input("locationCode", sql.NVarChar(100), locationCode);
    const result = await request.query(`
      DELETE FROM dbo.Material_Entry_Form
      WHERE ID = @id
        AND Location_Code = @locationCode
        AND UPPER(LTRIM(RTRIM(ISNULL(Completion_Status, '')))) = 'PENDING'
    `);
    if (result.rowsAffected[0] !== 1) {
      return res.status(404).json({
        message: "Pending material request not found for this location.",
      });
    }
    return res.json({ success: true });
  } catch (error) {
    console.error("Material request delete failed:", error);
    return res.status(500).json({ message: error.message });
  } finally {
    if (pool) await pool.close();
  }
});

app.post("/api/material-entry-form", async (req, res) => {
  const payload = req.body || {};
  const config = materialRequestTypes[String(payload.requestType || "")];
  const locationCode = String(payload.locationCode || "").trim();
  const locationName = String(payload.locationName || "").trim();
  const locationPasscode = String(payload.locationPasscode || "").trim();
  const requestType = String(payload.requestType || "").trim();
  const dateEntry = parseMaterialEntryDate(payload.date);
  const rawTime = String(payload.time || "").trim();
  const time = /^\d{2}:\d{2}$/.test(rawTime) ? `${rawTime}:00` : rawTime;
  const officerSelection = String(payload.officerName || "").trim();
  const personOrVehicleInput = String(payload.personOrVehicle || "").trim();
  const personOrVehicle = /^vehicle$/i.test(personOrVehicleInput)
    ? "Vehicle"
    : /^person$/i.test(personOrVehicleInput)
      ? "Person"
      : "";
  const allowedRequestTypes = new Set([
    "ioc_incoming",
    "ioc_non_return",
    "ioc_returnable",
    "contractor_incoming",
    "contractor_non_return",
    "contractor_returnable",
    "vehicle_inward",
    "vehicle_outward",
  ]);
  
  const contractorMobile = String(payload.contractorMobile || "").trim();
  const contractorAadhaar = String(payload.contractorAadhaar || "").trim();
  const driverMobile = String(payload.driverMobile || "").trim();
  const driverAadhaar = String(payload.driverAadhaar || "").trim();

  const sendValidationError = (message) => {
    return res.status(400).json({
      success: false,
      message,
    });
  };

  if (!locationCode) {
    return sendValidationError("Location code is required.");
  }

  if (locationCode.length > 50) {
    return sendValidationError("Location code cannot exceed 50 characters.");
  }

  if (!allowedRequestTypes.has(requestType)) {
    return sendValidationError("Invalid request type selected.");
  }

  if (!dateEntry) {
    return sendValidationError("Date entry is required.");
  }

  if (!/^([01]\d|2[0-3]):[0-5]\d:[0-5]\d$/.test(time)) {
    return sendValidationError(
      "Invalid time. Please enter time in HH:mm:ss format.",
    );
  }

  if (!officerSelection) {
    return sendValidationError("Please select an officer.");
  }

  if (!personOrVehicle) {
    return sendValidationError("Person or vehicle details are required.");
  }

  if (!/^\d{10}$/.test(contractorMobile)) {
    return sendValidationError(
      "Contractor mobile number must contain exactly 10 digits.",
    );
  }

  if (contractorAadhaar && !/^\d{12}$/.test(contractorAadhaar)) {
    return sendValidationError(
      "Contractor Aadhaar number must contain exactly 12 digits.",
    );
  }

  if (driverMobile && !/^\d{10}$/.test(driverMobile)) {
    return sendValidationError(
      "Driver mobile number must contain exactly 10 digits.",
    );
  }

  if (driverAadhaar && !/^\d{12}$/.test(driverAadhaar)) {
    return sendValidationError(
      "Driver Aadhaar number must contain exactly 12 digits.",
    );
  }

  let pool;
  let transaction;
  try {
    pool = await new sql.ConnectionPool(getSqlConfig()).connect();

    if (locationPasscode) {
      const passcodeRequest = pool.request();
      passcodeRequest.input("locationCode", sql.NVarChar(100), locationCode);
      passcodeRequest.input("locationName", sql.NVarChar(200), locationName);
      passcodeRequest.input("locationPasscode", sql.NVarChar(50), locationPasscode);
      const passcodeResult = await passcodeRequest.query(`
        SELECT TOP 1 ID
        FROM dbo.IOCLUtilityCredentials
        WHERE
          (
            LOCATION_CODE = @locationCode
            OR (@locationName <> '' AND LOCATION_NAME = @locationName)
          )
          AND PASSCODE = @locationPasscode
      `);

      if (!passcodeResult.recordset?.length) {
        return res.status(401).json({
          success: false,
          message: "Invalid passcode for the selected location.",
        });
      }
    }

    const selectedOfficer = officerSelection.match(/^(.*?)\s*\(([^()]*)\)$/);
    const officerName = selectedOfficer
      ? selectedOfficer[1].trim()
      : officerSelection;
    const officerRequest = pool.request();
    officerRequest.input("locationCode", sql.NVarChar(100), locationCode);
    officerRequest.input("officerName", sql.NVarChar(200), officerName);
    let officerQuery = `
        SELECT TOP 1 OFFICER_NAME, MAIL_ID
        FROM dbo.OfficerCredentials
        WHERE LOCATION_CODE = @locationCode
          AND UPPER(LTRIM(RTRIM(OFFICER_NAME))) = UPPER(@officerName)
          AND UPPER(LTRIM(RTRIM([ROLE]))) IN ('ADMIN', 'SUPER_ADMIN')
          AND UPPER(ISNULL([STATUS], 'ACTIVE')) <> 'INACTIVE'
      `;
    if (selectedOfficer) {
      officerRequest.input(
        "officerEmpId",
        sql.NVarChar(30),
        selectedOfficer[2].trim(),
      );
      officerQuery += " AND Emp_ID = @officerEmpId";
    }
    const officerResult = await officerRequest.query(officerQuery);
    const officer = officerResult.recordset?.[0];
    if (!officer || !isValidEmail(officer.MAIL_ID)) {
      return res.status(400).json({
        success: false,
        message:
          "The selected officer has no valid active email for this location.",
      });
    }
    const entryValues = {
      Title: `${config.table?"Material":"Vehicle"} ${config.direction === "IN"?"Inward":"Outward"}`,
      Type_Of_Request: config.destinationTable,
      Destination_Table: config.typeOfRequest,
      Date_Entry: dateEntry,
      Location_Code: locationCode,
      From: String(payload.fromLocation).trim(),
      To: String(payload.toLocation).trim(),
      Time: time ,
      Time_IN: config.direction === "IN" ? time : null,
      Time_OUT: config.direction === "OUT" ? time : null,
      Officer_Name: officer.OFFICER_NAME,
      Contractor_Name: String(payload.contractorName).trim(),
      Contractor_Mobile: contractorMobile,
      Contractor_Aadhaar: contractorAadhaar || null,
      Person_responsible: String(payload.personResponsible).trim(),
      Materials: String(payload.materials).trim(),
      Content: String(payload.content).trim(),
      Purpose: String(payload.purpose).trim(),
      Remarks: String(payload.remarks || "").trim() || null,
      Vehicle_No: String(payload.vehicleNo || "").trim() || null,
      Person_OR_Vehicle: personOrVehicle,
      Driver_Name: String(payload.driverName || "").trim() || null,
      Helper_Name: String(payload.helperName || "").trim() || null,
      Driver_Aadhaar: driverAadhaar || null,
      Driver_Mobile: driverMobile || null,
      Driver_License: String(payload.driverLicense || "").trim() || null,
      Quantity: String(payload.quantity).trim(),
      Challan_No: String(payload.challanNo || "").trim() || null,
      Approval_Status: "Pending",
      Completion_Status: "Pending",
    };

    const requiredColumns = [
      "Location_Code",
      "Type_Of_Request",
      "From",
      "To",
      "Date_Entry",
      "Time",
      "Officer_Name",
      "Contractor_Name",
      "Contractor_Mobile",
      "Person_responsible",
      "Materials",
      "Content",
      "Purpose",
      "Person_OR_Vehicle",
      "Quantity",
      "Approval_Status",
      "Completion_Status",
    ];

    transaction = new sql.Transaction(pool);
    await transaction.begin();
    try {
      const requestId = await insertMaterialRecord(
        transaction,
        "Material_Entry_Form",
        entryValues,
        requiredColumns,
      );
      const approvalToken = createMaterialApprovalToken({
        targets: [{ table: "Material_Entry_Form", id: requestId }],
        title: `${config.table?"Material":"Vehicle"} ${config.direction === "IN"?"Inward":"Outward"}`,
        type_Of_Request: config.typeOfRequest,
        direction: config.direction,
        locationCode,
        officerEmail: String(officer.MAIL_ID).trim().toLowerCase(),
        officerName: officer.OFFICER_NAME,
      });
      await sendMaterialApprovalEmail(officer.MAIL_ID, approvalToken, {
        ...entryValues,
        direction: requestType,
      });
      await transaction.commit();
      return res.status(201).json({
        success: true,
        message:
          "Request submitted and sent to the approving officer.",
        requestId,
        approvalStatus: "Pending",
        completionStatus: "Pending",
      });
    } catch (error) {
      await transaction.rollback();
      throw error;
    }
  } catch (error) {
    console.error("Submission failed:", error);
    return res.status(500).json({
      success: false,
      message: error.message,
    });
  } finally {
    if (pool) await pool.close();
  }
});

app.post("/api/upload-material", async (req, res) => {
  const payload = req.body || {};
  const config = materialRequestTypes[String(payload.materialType || "")];
  const locationCode = String(payload.locationCode || "").trim();
  const dateEntry = parseMaterialDate(payload.date);
  const time = String(payload.time || "").trim();
  const officerSelection = String(payload.issuerName || "").trim();
  const hasMaterialEntryFormId =
    payload.materialEntryFormId !== undefined &&
    payload.materialEntryFormId !== null &&
    String(payload.materialEntryFormId).trim() !== "";
  const materialEntryFormId = hasMaterialEntryFormId
    ? Number(payload.materialEntryFormId)
    : null;
  const autoApprove = materialEntryFormId !== null;
  if (
    !config ||
    !locationCode ||
    !dateEntry ||
    !/^([01]\d|2[0-3]):[0-5]\d:[0-5]\d$/.test(time) ||
    !officerSelection
  ) {
    return res.status(400).json({
      success: false,
      message:
        "A valid material type, location, date, time and officer are required.",
    });
  }
  if (
    hasMaterialEntryFormId &&
    (!Number.isInteger(materialEntryFormId) || materialEntryFormId <= 0)
  ) {
    return res.status(400).json({
      success: false,
      message: "Select a valid source material request.",
    });
  }
  const vehicleSelection = parseVehicleInwardSelection({
    isOutward: config.register === "Material_Outward",
    requiresInward: payload.materialType === "vehicle_outward",
    personOrVehicle: payload.personOrVehicle,
    sourceInwardNo: payload.sourceInwardNo,
  });
  if (vehicleSelection.error) {
    return res.status(400).json({
      success: false,
      message: vehicleSelection.error,
    });
  }
  const vehicleInwardId = vehicleSelection.inwardId;
    const sendValidationError = (message) => {
    return res.status(400).json({
      success: false,
      message,
    });
  };

  if (!locationCode) {
    return sendValidationError("Location code is required.");
  }

  if (locationCode.length > 50) {
    return sendValidationError("Location code cannot exceed 50 characters.");
  }

  if (!dateEntry) {
    return sendValidationError("Date entry is required.");
  }

  if (!/^([01]\d|2[0-3]):[0-5]\d:[0-5]\d$/.test(time)) {
    return sendValidationError(
      "Invalid time. Please enter time in HH:mm:ss format.",
    );
  }

  if (!officerSelection) {
    return sendValidationError("Please select an officer.");
  }

  if (!payload.personOrVehicle) {
    return sendValidationError("Person or vehicle details are required.");
  }

  if (!/^\d{10}$/.test(payload.contractorMobile)) {
    return sendValidationError(
      "Contractor mobile number must contain exactly 10 digits.",
    );
  }

  if (payload.contractorAadhaar && !/^\d{12}$/.test(payload.contractorAadhaar)) {
    return sendValidationError(
      "Contractor Aadhaar number must contain exactly 12 digits.",
    );
  }

  if (payload.driverMobile && !/^\d{10}$/.test(payload.driverMobile)) {
    return sendValidationError(
      "Driver mobile number must contain exactly 10 digits.",
    );
  }

  if (payload.driverAadhaar && !/^\d{12}$/.test(payload.driverAadhaar)) {
    return sendValidationError(
      "Driver Aadhaar number must contain exactly 12 digits.",
    );
  }

  let pool;
  let transaction;
  try {
    pool = await new sql.ConnectionPool(getSqlConfig()).connect();
    const selectedOfficer = officerSelection.match(/^(.*?)\s*\(([^()]*)\)$/);
    const officerName = selectedOfficer
      ? selectedOfficer[1].trim()
      : officerSelection;
    const officerRequest = pool.request();
    officerRequest.input("locationCode", sql.NVarChar(100), locationCode);
    officerRequest.input("officerName", sql.NVarChar(200), officerName);
    let officerQuery = `
        SELECT TOP 1 OFFICER_NAME, MAIL_ID
        FROM dbo.OfficerCredentials
        WHERE LOCATION_CODE = @locationCode
          AND UPPER(LTRIM(RTRIM(OFFICER_NAME))) = UPPER(@officerName)
          AND UPPER(LTRIM(RTRIM([ROLE]))) IN ('ADMIN', 'SUPER_ADMIN')
          AND UPPER(ISNULL([STATUS], 'ACTIVE')) <> 'INACTIVE'
      `;
    if (selectedOfficer) {
      officerRequest.input(
        "officerEmpId",
        sql.NVarChar(30),
        selectedOfficer[2].trim(),
      );
      officerQuery += " AND Emp_ID = @officerEmpId";
    }
    const officerResult = await officerRequest.query(officerQuery);
    const officer = officerResult.recordset?.[0];
    if (!officer) {
      return res.status(400).json({
        success: false,
        message: "The selected officer is not active for this location.",
      });
    }
    if (!autoApprove && !isValidEmail(officer.MAIL_ID)) {
      return res.status(400).json({
        success: false,
        message:
          "The selected officer has no valid active email for this location.",
      });
    }

    let previousOutward = null;
    let previousOutwardTable = null;
    const hasOutwardSelection = String(payload.outwardNo || "").trim() !== "";
    const isReturnFromOutward =
      config.incoming && payload.isReturnable === true && hasOutwardSelection;
    if (
      config.incoming &&
      Boolean(payload.isReturnable) !== hasOutwardSelection
    ) {
      return res.status(400).json({
        success: false,
        message:
          "Select a returnable outward record only for a returnable inward.",
      });
    }
    if (isReturnFromOutward) {
      const outwardId = Number(payload.outwardNo);
      if (!Number.isInteger(outwardId) || outwardId <= 0) {
        return res.status(400).json({
          success: false,
          message: "Select a valid returnable outward record.",
        });
      }
      const returnTable =
        config.materialType === "IOCL"
          ? "Material_Iocl_Return"
          : "Material_Contractor_Return";
      previousOutwardTable = returnTable;
      const outwardRequest = pool.request();
      outwardRequest.input("outwardId", sql.Int, outwardId);
      outwardRequest.input("locationCode", sql.NVarChar(100), locationCode);
      const outwardResult = await outwardRequest.query(`
          SELECT TOP 1 ID, Date_Entry, Time_OUT, Return_Status
          FROM dbo.[${returnTable}]
          WHERE ID = @outwardId
            AND Location_Code = @locationCode
            AND UPPER(LTRIM(RTRIM(Approval_Status))) = 'APPROVED'
            AND UPPER(LTRIM(RTRIM(ISNULL(Return_Status, 'PENDING')))) <> 'RETURNED'
        `);
      previousOutward = outwardResult.recordset?.[0] || null;
      if (!previousOutward) {
        return res.status(409).json({
          success: false,
          message: "The selected outward record is not available for return.",
        });
      }
    }

    const commonValues = {
      Title: `${config.table?"Material":"Vehicle"} ${config.direction === "IN"?"Inward":"Outward"}`,
      Date_Entry: dateEntry,
      Location_Code: locationCode,
      Type_Of_Request: config.destinationTable,
      Destination_Table: config.typeOfRequest,
      Vehicle_No: String(payload.vehicleNo || "").trim() || null,
      From: String(payload.fromLocation).trim(),
      To: String(payload.toLocation).trim(),
      Contractor_Name: String(payload.contractorName).trim(),
      Contractor_Aadhaar: String(payload.contractorAadhaar).trim(),
      Contractor_Mobile: String(payload.contractorMobile).trim(),
      Materials: String(payload.material).trim(),
      Content: String(payload.content).trim(),
      Purpose: String(payload.purpose).trim(),
      Remarks: String(payload.remarks || "").trim(),
      Quantity: String(payload.quantity).trim(),
      Person_responsible: String(payload.contractorPerson).trim(),
      Challan_No: String(payload.challanNo).trim(),
      Officer_Name: officer.OFFICER_NAME,
      Security_Name: String(payload.securityName).trim(),
      Time_IN: config.direction === "IN" ? time : null,
      Time_OUT: config.direction === "OUT" ? time : null,
      Gate_Pass_No: null,
      Person_OR_Vehicle:
        payload.personOrVehicle === "Vehicle" ? "Vehicle" : "Person",
      Driver_Name: String(payload.driverName || "").trim() || null,
      Helper_Name: String(payload.helperName || "").trim() || null,
      Driver_Aadhaar: String(payload.driverAadhaar || "").trim() || null,
      Driver_Mobile: String(payload.driverMobile || "").trim() || null,
      Outward_No: previousOutward ? previousOutward.ID : null,
      Outward_Date: previousOutward ? previousOutward.Date_Entry : null,
      Outward_Time: previousOutward ? previousOutward.Time_OUT : null,
      CREATED_AT: new Date(),
      Driver_License: String(payload.driverLicense || "").trim() || null,
      Type: String(payload.type || "").trim() || null,
      Return_Status: config.returnable ? "Pending" : null,
      Approval_Status: autoApprove ? "Approved" : "Pending",
    };
    if (config.register === "Material_Outward") {
      commonValues.Inward_No = null;
      commonValues.Inward_Date = null;
    }
    const mainRequiredColumns = [
      "Date_Entry",
      "Location_Code",
      "Materials",
      "Officer_Name",
      "Approval_Status",
      "Gate_Pass_No",
      config.direction === "IN" ? "Time_IN" : "Time_OUT",
    ];
    const registerRequiredColumns = [
      "Date_Entry",
      "Location_Code",
      "Materials",
      "Type",
      "Approval_Status",
      "Gate_Pass_No",
      config.direction === "IN" ? "Time_IN" : "Time_OUT",
      ...(config.register === "Material_Outward"
        ? ["Inward_No", "Inward_Date", "Time_IN"]
        : []),
    ];
    transaction = new sql.Transaction(pool);
    await transaction.begin();
    try {
      if (materialEntryFormId !== null) {
        const sourceRequest = new sql.Request(transaction);
        sourceRequest.input("id", sql.Int, materialEntryFormId);
        sourceRequest.input("locationCode", sql.NVarChar(100), locationCode);
        const sourceResult = await sourceRequest.query(`
            SELECT TOP 1 ID
            FROM dbo.Material_Entry_Form WITH (UPDLOCK, HOLDLOCK)
            WHERE ID = @id
              AND Location_Code = @locationCode
              AND UPPER(LTRIM(RTRIM(Approval_Status))) = 'APPROVED'
              AND UPPER(LTRIM(RTRIM(ISNULL(Completion_Status, '')))) = 'PENDING'
          `);
        if (!sourceResult.recordset?.length) {
          throw new Error(
            "The selected material request is no longer approved or pending completion.",
          );
        }
      }

      if (autoApprove && previousOutward) {
        const outwardRequest = new sql.Request(transaction);
        outwardRequest.input("outwardId", sql.Int, previousOutward.ID);
        outwardRequest.input("locationCode", sql.NVarChar(100), locationCode);
        const outwardResult = await outwardRequest.query(`
            SELECT TOP 1 ID, Date_Entry, Time_OUT, Return_Status
            FROM dbo.[${previousOutwardTable}] WITH (UPDLOCK, HOLDLOCK)
            WHERE ID = @outwardId
              AND Location_Code = @locationCode
              AND UPPER(LTRIM(RTRIM(Approval_Status))) = 'APPROVED'
              AND UPPER(LTRIM(RTRIM(ISNULL(Return_Status, 'PENDING')))) <> 'RETURNED'
          `);
        previousOutward = outwardResult.recordset?.[0] || null;
        if (!previousOutward) {
          throw new Error(
            "The selected outward record is no longer available for return.",
          );
        }
      }

      if (vehicleInwardId) {
        const inwardColumns = await getMaterialTableColumns(
          transaction,
          "Material_Inward",
        );
        const outwardNoColumn = resolveMaterialColumn(
          inwardColumns,
          "Outward_No",
        );
        if (!outwardNoColumn) {
          throw new Error(
            "The Material_Inward table is missing the Outward_No column.",
          );
        }
        const sourceInwardRequest = new sql.Request(transaction);
        sourceInwardRequest.input("inwardId", sql.Int, vehicleInwardId);
        sourceInwardRequest.input(
          "locationCode",
          sql.NVarChar(100),
          locationCode,
        );
        const sourceInwardResult = await sourceInwardRequest.query(`
            SELECT TOP 1 ID, Date_Entry, Time_IN
            FROM dbo.Material_Inward WITH (UPDLOCK, HOLDLOCK)
            WHERE ID = @inwardId
              AND Location_Code = @locationCode
              AND [${outwardNoColumn}] IS NULL
              AND UPPER(LTRIM(RTRIM(Type))) = 'VEHICLE'
              AND UPPER(LTRIM(RTRIM(Approval_Status))) = 'APPROVED'
          `);
        const selectedVehicleInward = sourceInwardResult.recordset?.[0];
        const inwardTime = formatMaterialReportTime(
          selectedVehicleInward?.Time_IN,
        );
        if (!selectedVehicleInward?.Date_Entry || !inwardTime) {
          throw new Error(
            "The selected pending vehicle inward is no longer available for outward.",
          );
        }
        commonValues.Inward_No = String(selectedVehicleInward.ID);
        commonValues.Inward_Date = selectedVehicleInward.Date_Entry;
        commonValues.Time_IN = inwardTime;
      }
      commonValues.Gate_Pass_No = await getNextMaterialGatePassNo(
        transaction,
        config.register,
        locationCode,
      );
      if (previousOutward) {
        const registerColumns = await getMaterialTableColumns(
          transaction,
          config.register,
        );
        const outwardNoColumn = resolveMaterialColumn(
          registerColumns,
          "Outward_No",
        );
        if (!outwardNoColumn) {
          throw new Error(
            `The database table dbo.${config.register} is missing the Outward_No column.`,
          );
        }
        const pendingRequest = new sql.Request(transaction);
        pendingRequest.input("locationCode", sql.NVarChar(100), locationCode);
        pendingRequest.input("outwardNo", sql.Int, previousOutward.ID);
        pendingRequest.input(
          "materialType",
          sql.NVarChar(50),
          config.materialType,
        );
        const pendingResult = await pendingRequest.query(`
            SELECT TOP 1 ID
            FROM dbo.[${config.register}]
            WHERE Location_Code = @locationCode
              AND [${outwardNoColumn}] = @outwardNo
              AND UPPER(LTRIM(RTRIM(Type))) = UPPER(@materialType)
              AND UPPER(LTRIM(RTRIM(Approval_Status))) = 'PENDING'
          `);
        if (pendingResult.recordset?.length) {
          throw new Error(
            "A pending inward request already exists for this outward record.",
          );
        }
      }
      const requestValues = { ...commonValues };
      delete requestValues.Outward_No;
      delete requestValues.Outward_Date;
      delete requestValues.Outward_Time;
      const registerValues = {
        ...commonValues,
        Outward_No: null,
        Outward_Date: null,
        Outward_Time: null,
      };
      const mainId = config.table
        ? await insertMaterialRecord(
            transaction,
            config.table,
            requestValues,
            mainRequiredColumns,
          )
        : null;
      const registerId = await insertMaterialRecord(
        transaction,
        config.register,
        registerValues,
        registerRequiredColumns,
      );
      if (materialEntryFormId !== null) {
        const completionRequest = new sql.Request(transaction);
        completionRequest.input("id", sql.Int, materialEntryFormId);
        completionRequest.input(
          "locationCode",
          sql.NVarChar(100),
          locationCode,
        );
        const completionResult = await completionRequest.query(`
            UPDATE dbo.Material_Entry_Form
            SET Completion_Status = 'Completed'
            WHERE ID = @id
              AND Location_Code = @locationCode
              AND UPPER(LTRIM(RTRIM(Approval_Status))) = 'APPROVED'
              AND UPPER(LTRIM(RTRIM(ISNULL(Completion_Status, '')))) = 'PENDING'
          `);
        if (completionResult.rowsAffected[0] !== 1) {
          throw new Error(
            "The selected material request could not be marked completed.",
          );
        }
      }

      if (autoApprove && previousOutward) {
        const inwardColumns = await getMaterialTableColumns(
          transaction,
          "Material_Inward",
        );
        const outwardNoColumn = resolveMaterialColumn(
          inwardColumns,
          "Outward_No",
        );
        const outwardDateColumn = resolveMaterialColumn(
          inwardColumns,
          "Outward_Date",
        );
        const outwardTimeColumn = resolveMaterialColumn(
          inwardColumns,
          "Outward_Time",
        );
        if (!outwardNoColumn || !outwardDateColumn || !outwardTimeColumn) {
          throw new Error(
            "The Material_Inward table is missing one or more outward reference columns.",
          );
        }

        const approvedInwardRequest = new sql.Request(transaction);
        approvedInwardRequest.input("outwardId", sql.Int, previousOutward.ID);
        approvedInwardRequest.input(
          "locationCode",
          sql.NVarChar(100),
          locationCode,
        );
        approvedInwardRequest.input(
          "materialType",
          sql.NVarChar(50),
          config.materialType,
        );
        approvedInwardRequest.input("currentInwardId", sql.Int, registerId);
        const approvedInwardResult = await approvedInwardRequest.query(`
            SELECT TOP 1 ID
            FROM dbo.Material_Inward WITH (UPDLOCK, HOLDLOCK)
            WHERE Location_Code = @locationCode
              AND [${outwardNoColumn}] = @outwardId
              AND UPPER(LTRIM(RTRIM(Type))) = UPPER(@materialType)
              AND UPPER(LTRIM(RTRIM(Approval_Status))) = 'APPROVED'
              AND ID <> @currentInwardId
          `);
        if (approvedInwardResult.recordset?.length) {
          throw new Error(
            "The outward material already has an approved inward record.",
          );
        }

        const updateInwardOutwardReference = new sql.Request(transaction);
        updateInwardOutwardReference.input("inwardId", sql.Int, registerId);
        updateInwardOutwardReference.input(
          "outwardId",
          sql.Int,
          previousOutward.ID,
        );
        updateInwardOutwardReference.input(
          "locationCode",
          sql.NVarChar(100),
          locationCode,
        );
        const inwardReferenceResult = await updateInwardOutwardReference.query(`
              UPDATE inward
              SET [${outwardNoColumn}] = @outwardId,
                  [${outwardDateColumn}] = outward.Date_Entry,
                  [${outwardTimeColumn}] = outward.Time_OUT
              FROM dbo.Material_Inward AS inward
              INNER JOIN dbo.[${previousOutwardTable}] AS outward
                ON outward.ID = @outwardId
               AND outward.Location_Code = @locationCode
              WHERE inward.ID = @inwardId
                AND inward.Location_Code = @locationCode
                AND UPPER(LTRIM(RTRIM(inward.Approval_Status))) = 'APPROVED'
            `);
        if (inwardReferenceResult.rowsAffected[0] !== 1) {
          throw new Error(
            "Could not update the approved inward record with its outward reference.",
          );
        }

        const updateOutward = new sql.Request(transaction);
        updateOutward.input("outwardId", sql.Int, previousOutward.ID);
        updateOutward.input("locationCode", sql.NVarChar(100), locationCode);
        const returnResult = await updateOutward.query(`
            UPDATE dbo.[${previousOutwardTable}]
            SET Return_Status = 'Returned'
            WHERE ID = @outwardId
              AND Location_Code = @locationCode
              AND UPPER(LTRIM(RTRIM(Approval_Status))) = 'APPROVED'
              AND UPPER(LTRIM(RTRIM(ISNULL(Return_Status, 'PENDING')))) <> 'RETURNED'
          `);
        if (returnResult.rowsAffected[0] !== 1) {
          throw new Error(
            "The selected outward record is no longer available for return.",
          );
        }
      }

      if (autoApprove && vehicleInwardId) {
        const inwardColumns = await getMaterialTableColumns(
          transaction,
          "Material_Inward",
        );
        const outwardNoColumn = resolveMaterialColumn(
          inwardColumns,
          "Outward_No",
        );
        const outwardDateColumn = resolveMaterialColumn(
          inwardColumns,
          "Outward_Date",
        );
        const outwardTimeColumn = resolveMaterialColumn(
          inwardColumns,
          "Outward_Time",
        );
        if (!outwardNoColumn || !outwardDateColumn || !outwardTimeColumn) {
          throw new Error(
            "The Material_Inward table is missing one or more outward reference columns.",
          );
        }

        const updateInwardReference = new sql.Request(transaction);
        updateInwardReference.input("inwardId", sql.Int, vehicleInwardId);
        updateInwardReference.input("outwardId", sql.Int, registerId);
        updateInwardReference.input(
          "locationCode",
          sql.NVarChar(100),
          locationCode,
        );
        const updateResult = await updateInwardReference.query(`
            UPDATE inward
            SET [${outwardNoColumn}] = @outwardId,
                [${outwardDateColumn}] = outward.Date_Entry,
                [${outwardTimeColumn}] = outward.Time_OUT
            FROM dbo.Material_Inward AS inward
            INNER JOIN dbo.Material_Outward AS outward
              ON outward.ID = @outwardId
             AND outward.Location_Code = @locationCode
            WHERE inward.ID = @inwardId
              AND inward.Location_Code = @locationCode
              AND inward.[${outwardNoColumn}] IS NULL
              AND UPPER(LTRIM(RTRIM(inward.Type))) = 'VEHICLE'
              AND UPPER(LTRIM(RTRIM(inward.Approval_Status))) = 'APPROVED'
          `);
        if (updateResult.rowsAffected[0] !== 1) {
          throw new Error(
            "The selected pending vehicle inward is no longer available for outward.",
          );
        }
      }

      if (!autoApprove) {
        const approvalToken = createMaterialApprovalToken({
          targets: config.table
            ? [
                { table: config.table, id: mainId },
                { table: config.register, id: registerId },
              ]
            : [{ table: config.register, id: registerId }],
          title: `${config.table?"Material":"Vehicle"} ${config.direction === "IN"?"Inward":"Outward"}`,
          type_Of_Request: config.typeOfRequest,
          direction: config.direction,
          locationCode,
          officerEmail: String(officer.MAIL_ID).trim().toLowerCase(),
          officerName: officer.OFFICER_NAME,
          ...(previousOutward
            ? {
                returnedOutward: {
                  table: previousOutwardTable,
                  id: previousOutward.ID,
                },
              }
            : {}),
          ...(vehicleInwardId
            ? {
                vehicleOutward: {
                  inwardId: vehicleInwardId,
                },
              }
            : {}),
        });
        await sendMaterialApprovalEmail(officer.MAIL_ID, approvalToken, {
          ...commonValues,
          direction: config.direction,
        });
      }

      await transaction.commit();
      return res.status(201).json({
        success: true,
        message: autoApprove
          ? "Gate pass generated and approved."
          : "Material request submitted and sent to the approving officer.",
        approvalStatus: autoApprove ? "Approved" : "Pending",
        gatePassNo: commonValues.Gate_Pass_No,
      });
    } catch (error) {
      await transaction.rollback();
      throw error;
    }
  } catch (error) {
    console.error("Material request submission failed:", error);
    const statusCode =
      error.message ===
        "A pending inward request already exists for this outward record." ||
      error.message ===
        "The selected pending vehicle inward is no longer available for outward." ||
      error.message ===
        "The selected material request is no longer approved or pending completion." ||
      error.message ===
        "The selected material request could not be marked completed." ||
      error.message ===
        "The selected outward record is no longer available for return." ||
      error.message ===
        "The outward material already has an approved inward record." ||
      error.message ===
        "Could not update the approved inward record with its outward reference."
        ? 409
        : 500;
    return res
      .status(statusCode)
      .json({ success: false, message: error.message });
  } finally {
    if (pool) await pool.close();
  }
});

app.get("/api/material-approval/:token?", async (req, res) => {
  let pool;
  try {
    const claims = readMaterialApprovalToken(
      req.params.token || req.query.token,
    );
    if (!claims) {
      return res
        .status(400)
        .json({ message: "This material approval link is invalid." });
    }
    pool = await new sql.ConnectionPool(getSqlConfig()).connect();
    const records = [];
    for (const target of claims.targets) {
      const request = pool.request();
      request.input("id", sql.Int, target.id);
      request.input("locationCode", sql.NVarChar(100), claims.locationCode);
      const result = await request.query(`
          SELECT *
          FROM dbo.[${target.table}]
          WHERE ID = @id AND Location_Code = @locationCode
        `);
      if (!result.recordset?.length) {
        return res
          .status(404)
          .json({ message: "The material request was not found." });
      }
      records.push(result.recordset[0]);
    }
    const approvalStatus = records.every(
      (record) =>
        String(record.Approval_Status || "").toUpperCase() === "APPROVED",
    )
      ? "Approved"
      : records.some(
            (record) =>
              String(record.Approval_Status || "").toUpperCase() !== "PENDING",
          )
        ? "Unavailable"
        : "Pending";
    return res.json({
      approvalStatus,
      officerName: claims.officerName,
      title: claims.title,
      type_Of_Request: claims.type_Of_Request,
      record: records[0],
    });
  } catch (error) {
    console.error("Material approval lookup failed:", error);
    return res.status(500).json({ message: error.message });
  } finally {
    if (pool) await pool.close();
  }
});

app.post("/api/material-approval/:token?/approve", async (req, res) => {
  let pool;
  let transaction;
  try {
    const claims = readMaterialApprovalToken(
      req.params.token || req.query.token,
    );
    if (!claims) {
      return res
        .status(400)
        .json({ message: "This material approval link is invalid." });
    }
    pool = await new sql.ConnectionPool(getSqlConfig()).connect();
    const officerRequest = pool.request();
    officerRequest.input("email", sql.NVarChar(320), claims.officerEmail);
    officerRequest.input(
      "locationCode",
      sql.NVarChar(100),
      claims.locationCode,
    );
    const officerResult = await officerRequest.query(`
        SELECT TOP 1 ID
        FROM dbo.OfficerCredentials
        WHERE LOWER(LTRIM(RTRIM(MAIL_ID))) = @email
          AND LOCATION_CODE = @locationCode
          AND UPPER(LTRIM(RTRIM([ROLE]))) IN ('ADMIN', 'SUPER_ADMIN')
          AND UPPER(ISNULL([STATUS], 'ACTIVE')) <> 'INACTIVE'
      `);
    if (!officerResult.recordset?.length) {
      return res.status(403).json({
        message: "The approving officer is no longer active for this location.",
      });
    }

    transaction = new sql.Transaction(pool);
    await transaction.begin();
    try {
      for (const target of claims.targets) {
        const request = new sql.Request(transaction);
        request.input("id", sql.Int, target.id);
        request.input("locationCode", sql.NVarChar(100), claims.locationCode);
        const result = await request.query(`
            UPDATE dbo.[${target.table}]
            SET Approval_Status = 'Approved'
            WHERE ID = @id
              AND Location_Code = @locationCode
              AND UPPER(LTRIM(RTRIM(Approval_Status))) = 'PENDING'
          `);
        if (result.rowsAffected[0] !== 1) {
          throw new Error(
            "The material request is no longer pending approval.",
          );
        }
      }
      if (claims.returnedOutward) {
        const inwardTarget = claims.targets.find(
          (target) => target.table === "Material_Inward",
        );
        const inwardColumns = await getMaterialTableColumns(
          transaction,
          "Material_Inward",
        );
        const outwardNoColumn = resolveMaterialColumn(
          inwardColumns,
          "Outward_No",
        );
        const outwardDateColumn = resolveMaterialColumn(
          inwardColumns,
          "Outward_Date",
        );
        const outwardTimeColumn = resolveMaterialColumn(
          inwardColumns,
          "Outward_Time",
        );
        if (!outwardNoColumn || !outwardDateColumn || !outwardTimeColumn) {
          throw new Error(
            "The Material_Inward table is missing one or more outward reference columns.",
          );
        }

        const returnableOutward = new sql.Request(transaction);
        returnableOutward.input(
          "outwardId",
          sql.Int,
          claims.returnedOutward.id,
        );
        returnableOutward.input(
          "locationCode",
          sql.NVarChar(100),
          claims.locationCode,
        );
        const outwardResult = await returnableOutward.query(`
            SELECT Return_Status
            FROM dbo.[${claims.returnedOutward.table}] WITH (UPDLOCK, HOLDLOCK)
            WHERE ID = @outwardId
              AND Location_Code = @locationCode
              AND UPPER(LTRIM(RTRIM(Approval_Status))) = 'APPROVED'
          `);
        if (!outwardResult.recordset?.length) {
          throw new Error(
            "The selected outward record is no longer available for return.",
          );
        }

        const approvedInwardRequest = new sql.Request(transaction);
        approvedInwardRequest.input(
          "outwardId",
          sql.Int,
          claims.returnedOutward.id,
        );
        approvedInwardRequest.input(
          "locationCode",
          sql.NVarChar(100),
          claims.locationCode,
        );
        approvedInwardRequest.input(
          "materialType",
          sql.NVarChar(50),
          claims.returnedOutward.table === "Material_Iocl_Return"
            ? "IOCL"
            : "Contractor",
        );
        approvedInwardRequest.input(
          "currentInwardId",
          sql.Int,
          inwardTarget.id,
        );
        const approvedInwardResult = await approvedInwardRequest.query(`
            SELECT TOP 1 ID
            FROM dbo.Material_Inward WITH (UPDLOCK, HOLDLOCK)
            WHERE Location_Code = @locationCode
              AND [${outwardNoColumn}] = @outwardId
              AND UPPER(LTRIM(RTRIM(Type))) = UPPER(@materialType)
              AND UPPER(LTRIM(RTRIM(Approval_Status))) = 'APPROVED'
              AND ID <> @currentInwardId
          `);
        if (approvedInwardResult.recordset?.length) {
          throw new Error(
            "The outward material already has an approved inward record.",
          );
        }

        const updateInwardOutwardReference = new sql.Request(transaction);
        updateInwardOutwardReference.input(
          "inwardId",
          sql.Int,
          inwardTarget.id,
        );
        updateInwardOutwardReference.input(
          "outwardId",
          sql.Int,
          claims.returnedOutward.id,
        );
        updateInwardOutwardReference.input(
          "locationCode",
          sql.NVarChar(100),
          claims.locationCode,
        );
        const inwardReferenceResult = await updateInwardOutwardReference.query(`
              UPDATE inward
              SET [${outwardNoColumn}] = @outwardId,
                  [${outwardDateColumn}] = outward.Date_Entry,
                  [${outwardTimeColumn}] = outward.Time_OUT
              FROM dbo.Material_Inward AS inward
              INNER JOIN dbo.[${claims.returnedOutward.table}] AS outward
                ON outward.ID = @outwardId
               AND outward.Location_Code = @locationCode
              WHERE inward.ID = @inwardId
                AND inward.Location_Code = @locationCode
            `);
        if (inwardReferenceResult.rowsAffected[0] !== 1) {
          throw new Error(
            "Could not update the approved inward record with its outward reference.",
          );
        }

        const alreadyReturned =
          String(outwardResult.recordset[0].Return_Status || "")
            .trim()
            .toUpperCase() === "RETURNED";
        if (!alreadyReturned) {
          const updateOutward = new sql.Request(transaction);
          updateOutward.input("outwardId", sql.Int, claims.returnedOutward.id);
          updateOutward.input(
            "locationCode",
            sql.NVarChar(100),
            claims.locationCode,
          );
          const returnResult = await updateOutward.query(`
              UPDATE dbo.[${claims.returnedOutward.table}]
              SET Return_Status = 'Returned'
              WHERE ID = @outwardId
                AND Location_Code = @locationCode
                AND UPPER(LTRIM(RTRIM(Approval_Status))) = 'APPROVED'
                AND UPPER(LTRIM(RTRIM(ISNULL(Return_Status, 'PENDING')))) <> 'RETURNED'
            `);
          if (returnResult.rowsAffected[0] !== 1) {
            throw new Error(
              "The selected outward record is no longer available for return.",
            );
          }
        }
      }
      if (claims.vehicleOutward) {
        const outwardTarget = claims.targets.find(
          (target) => target.table === "Material_Outward",
        );
        const inwardColumns = await getMaterialTableColumns(
          transaction,
          "Material_Inward",
        );
        const outwardNoColumn = resolveMaterialColumn(
          inwardColumns,
          "Outward_No",
        );
        const outwardDateColumn = resolveMaterialColumn(
          inwardColumns,
          "Outward_Date",
        );
        const outwardTimeColumn = resolveMaterialColumn(
          inwardColumns,
          "Outward_Time",
        );
        if (!outwardNoColumn || !outwardDateColumn || !outwardTimeColumn) {
          throw new Error(
            "The Material_Inward table is missing one or more outward reference columns.",
          );
        }

        const sourceInwardRequest = new sql.Request(transaction);
        sourceInwardRequest.input(
          "inwardId",
          sql.Int,
          claims.vehicleOutward.inwardId,
        );
        sourceInwardRequest.input(
          "locationCode",
          sql.NVarChar(100),
          claims.locationCode,
        );
        const sourceInwardResult = await sourceInwardRequest.query(`
            SELECT TOP 1 ID
            FROM dbo.Material_Inward WITH (UPDLOCK, HOLDLOCK)
            WHERE ID = @inwardId
              AND Location_Code = @locationCode
              AND [${outwardNoColumn}] IS NULL
              AND UPPER(LTRIM(RTRIM(Type))) = 'VEHICLE'
              AND UPPER(LTRIM(RTRIM(Approval_Status))) = 'APPROVED'
          `);
        if (!sourceInwardResult.recordset?.length) {
          throw new Error(
            "The selected pending vehicle inward is no longer available for outward.",
          );
        }

        const updateInwardReference = new sql.Request(transaction);
        updateInwardReference.input(
          "inwardId",
          sql.Int,
          claims.vehicleOutward.inwardId,
        );
        updateInwardReference.input("outwardId", sql.Int, outwardTarget.id);
        updateInwardReference.input(
          "locationCode",
          sql.NVarChar(100),
          claims.locationCode,
        );
        const updateResult = await updateInwardReference.query(`
            UPDATE inward
            SET [${outwardNoColumn}] = @outwardId,
                [${outwardDateColumn}] = outward.Date_Entry,
                [${outwardTimeColumn}] = outward.Time_OUT
            FROM dbo.Material_Inward AS inward
            INNER JOIN dbo.Material_Outward AS outward
              ON outward.ID = @outwardId
             AND outward.Location_Code = @locationCode
            WHERE inward.ID = @inwardId
              AND inward.Location_Code = @locationCode
              AND inward.[${outwardNoColumn}] IS NULL
              AND UPPER(LTRIM(RTRIM(inward.Type))) = 'VEHICLE'
              AND UPPER(LTRIM(RTRIM(inward.Approval_Status))) = 'APPROVED'
          `);
        if (updateResult.rowsAffected[0] !== 1) {
          throw new Error(
            "The selected pending vehicle inward is no longer available for outward.",
          );
        }
      }
      await transaction.commit();
      return res.json({ success: true, approvalStatus: "Approved" });
    } catch (error) {
      await transaction.rollback();
      throw error;
    }
  } catch (error) {
    console.error("Material approval decision failed:", error);
    const statusCode =
      error.message === "The material request is no longer pending approval." ||
      error.message ===
        "The selected outward record is no longer available for return." ||
      error.message ===
        "The outward material already has an approved inward record." ||
      error.message ===
        "The selected pending vehicle inward is no longer available for outward."
        ? 409
        : 500;
    return res.status(statusCode).json({ message: error.message });
  } finally {
    if (pool) await pool.close();
  }
});

app.post("/api/labour-pass-requests", async (req, res) => {
  const {
    locationCode,
    contractor,
    purpose,
    timeIn,
    approvingOfficer,
    mailID,
    labours,
  } = req.body || {};
  if (
    !locationCode ||
    !contractor ||
    !purpose ||
    !timeIn ||
    !approvingOfficer ||
    !mailID ||
    !Array.isArray(labours) ||
    labours.length === 0
  ) {
    return res
      .status(400)
      .json({
        success: false,
        message:
          "Location, contractor, purpose, time, approver and at least one labour are required.",
      });
  }
  let pool;
  try {
    pool = await sql.connect(getSqlConfig());
    await ensureLabourWorkflowColumns(pool);
    const requestToken = crypto.randomBytes(32).toString("hex");
    const transaction = new sql.Transaction(pool);
    await transaction.begin();
    try {
      for (const labour of labours) {
        const request = new sql.Request(transaction);
        request.input(
          "locationCode",
          sql.NVarChar,
          String(locationCode).trim(),
        );
        request.input(
          "labourName",
          sql.NVarChar,
          labour.labourName?.trim() || null,
        );
        request.input("contractor", sql.NVarChar, String(contractor).trim());
        request.input(
          "mobileNo",
          sql.NVarChar,
          labour.mobileNo?.trim() || null,
        );
        request.input(
          "aadhaarNo",
          sql.NVarChar,
          labour.aadhaarNo?.trim() || null,
        );
        request.input("address", sql.NVarChar, labour.address?.trim() || null);
        request.input("purpose", sql.NVarChar, String(purpose).trim());
        request.input("timeIn", sql.NVarChar, String(timeIn).trim());
        request.input(
          "approvingOfficer",
          sql.NVarChar,
          String(approvingOfficer).trim(),
        );
        request.input("requestToken", sql.NVarChar, requestToken);
        await request.query(
          `INSERT INTO dbo.LabourEntryRecord (LOCATION_CODE, LABOUR_NAME, CONTRACTOR, MOBILE_NO, AADHAAR_NO, ADDRESS, PURPOSE, TIME_IN, APPROVING_OFFICER, REQUEST_TOKEN, REQUEST_STATUS, CREATED_AT) VALUES (@locationCode, @labourName, @contractor, @mobileNo, @aadhaarNo, @address, @purpose, @timeIn, @approvingOfficer, @requestToken, 'PENDING', SYSUTCDATETIME())`,
        );
      }
      await transaction.commit();
    } catch (error) {
      await transaction.rollback();
      throw error;
    }
    await sendLabourWorkflowEmail(
      mailID,
      requestToken,
      labours.map((labour) => ({
        ...labour,
        CONTRACTOR: contractor,
        PURPOSE: purpose,
        TIME_IN: timeIn,
      })),
    );
    return res
      .status(201)
      .json({ success: true, requestToken, count: labours.length });
  } catch (error) {
    console.error("Labour pass request failed:", error);
    return res.status(500).json({ success: false, message: error.message });
  }
});

app.get("/api/labour-pass-requests/:token", async (req, res) => {
  try {
    await sql.connect(getSqlConfig());
    const request = new sql.Request();
    request.input("token", sql.NVarChar, req.params.token);
    const result = await request.query(
      "SELECT ID, LABOUR_NAME, CONTRACTOR, MOBILE_NO, AADHAAR_NO, ADDRESS, PURPOSE, TIME_IN, APPROVING_OFFICER, REQUEST_STATUS, CREATED_AT, APPROVED_AT FROM dbo.LabourEntryRecord WHERE REQUEST_TOKEN = @token ORDER BY ID",
    );
    if (!result.recordset.length)
      return res
        .status(404)
        .json({ message: "Approval request was not found or has expired." });
    return res.json({
      rows: result.recordset,
      status: result.recordset[0].REQUEST_STATUS,
    });
  } catch (error) {
    return res.status(500).json({ message: error.message });
  }
});

app.post("/api/labour-pass-requests/:token/forward", async (req, res) => {
  try {
    const approvingOfficer = String(req.body?.approvingOfficer || "").trim();
    const mailID = String(req.body?.mailID || "")
      .trim()
      .toLowerCase();
    if (!approvingOfficer || !mailID) {
      return res
        .status(400)
        .json({
          message: "The next approving officer and email are required.",
        });
    }

    const pool = await sql.connect(getSqlConfig());
    await ensureLabourWorkflowColumns(pool);
    const request = pool.request();
    request.input("token", sql.NVarChar, req.params.token);
    const result = await request.query(
      "SELECT * FROM dbo.LabourEntryRecord WHERE REQUEST_TOKEN = @token ORDER BY ID",
    );
    const rows = Array.isArray(result.recordset) ? result.recordset : [];
    if (!rows.length) {
      return res
        .status(404)
        .json({ message: "Approval request was not found." });
    }
    if (rows.some((row) => row.REQUEST_STATUS !== "PENDING")) {
      return res
        .status(409)
        .json({ message: "Only pending labour requests can be forwarded." });
    }

    const update = pool.request();
    update.input("token", sql.NVarChar, req.params.token);
    update.input("approvingOfficer", sql.NVarChar, approvingOfficer);
    await update.query(
      "UPDATE dbo.LabourEntryRecord SET APPROVING_OFFICER = @approvingOfficer WHERE REQUEST_TOKEN = @token AND REQUEST_STATUS = 'PENDING'",
    );
    await sendLabourWorkflowEmail(mailID, req.params.token, rows);
    return res.json({ success: true, approvingOfficer });
  } catch (error) {
    console.error("Labour request forwarding error:", error);
    return res.status(500).json({ message: error.message });
  }
});

app.get("/api/labour-pass-requests", async (req, res) => {
  let pool;
  try {
    const { fetchdate, location_code, contractor } = req.query;
    pool = await new sql.ConnectionPool(sqlConfig).connect();
    const request = pool.request();
    const whereClauses = ["REQUEST_TOKEN IS NOT NULL"];

    if (fetchdate) {
      request.input("fetchdate", sql.Date, String(fetchdate));
      whereClauses.push("CAST(CREATED_AT AS DATE) = @fetchdate");
    }
    if (location_code) {
      request.input("locationCode", sql.NVarChar, String(location_code));
      whereClauses.push("LOCATION_CODE = @locationCode");
    }
    if (contractor) {
      request.input("contractor", sql.NVarChar, String(contractor));
      whereClauses.push("CONTRACTOR = @contractor");
    }

    const result = await request.query(
      `SELECT * FROM dbo.LabourEntryRecord WHERE ${whereClauses.join(" AND ")} ORDER BY CREATED_AT DESC`,
    );
    return res.json(Array.isArray(result.recordset) ? result.recordset : []);
  } catch (error) {
    console.error("Labour request query failed:", {
      message: error.message,
      code: error.code,
      fetchdate: req.query.fetchdate,
      location_code: req.query.location_code,
      contractor: req.query.contractor,
    });
    return res.status(500).json({ error: error.message });
  } finally {
    if (pool) await pool.close();
  }
});

app.get("/api/labour-pass-reports", async (req, res) => {
  try {
    const { fetchdate, location_code, locationName, contractor, format } =
      req.query;
    if (!String(locationName || "").trim()) {
      return res
        .status(400)
        .json({ error: "Location name is required." });
    }
    if (!["permission", "register"].includes(format)) {
      return res
        .status(400)
        .json({ error: "A valid report format is required." });
    }
    if (format === "permission" && (!fetchdate || !contractor)) {
      return res.status(400).json({
        error:
          "Contractor and creation date are required for the permission letter.",
      });
    }
    const pool = await sql.connect(sqlConfig);
    await ensureLabourWorkflowColumns(pool);
    let parsedOfficerList = [];
    let officersHaveDuplicateNames = false;
    if (location_code) {
      const officerRequest = pool.request();
      officerRequest.input(
        "officerLocationCode",
        sql.NVarChar,
        String(location_code),
      );
      const officerResult = await officerRequest.query(`
        SELECT OFFICER_NAME, DESIGNATION
        FROM dbo.OfficerCredentials
        WHERE LOCATION_CODE = @officerLocationCode
          AND UPPER(LTRIM(RTRIM([ROLE]))) IN ('ADMIN', 'SUPER_ADMIN')
      `);
      parsedOfficerList = (officerResult.recordset || []).filter(
        (o) => o.OFFICER_NAME,
      );
      officersHaveDuplicateNames =
        new Set(
          parsedOfficerList.map((o) =>
            String(o.OFFICER_NAME).trim().toLowerCase(),
          ),
        ).size !== parsedOfficerList.length;
    }
    const request = pool.request();
    const conditions = [
      "REQUEST_TOKEN IS NOT NULL",
      "REQUEST_STATUS = 'APPROVED'",
    ];
    if (fetchdate) {
      request.input("fetchdate", sql.NVarChar, String(fetchdate));
      conditions.push(
        "CAST(CREATED_AT AS DATE) = CONVERT(date, @fetchdate, 23)",
      );
    }
    if (location_code) {
      request.input("locationCode", sql.NVarChar, String(location_code));
      conditions.push("LOCATION_CODE = @locationCode");
    }
    if (contractor) {
      request.input("contractor", sql.NVarChar, String(contractor));
      conditions.push("CONTRACTOR = @contractor");
    }
    const result = await request.query(
      `SELECT * FROM dbo.LabourEntryRecord WHERE ${conditions.join(" AND ")} ORDER BY CREATED_AT, ID`,
    );
    const rows1 = Array.isArray(result.recordset) ? result.recordset : [];
    const rows = rows1.map((row) => {
      const approvingOfficer = String(row.APPROVING_OFFICER || "").trim();
      const normalizedOfficerName = officersHaveDuplicateNames
        ? approvingOfficer.split("(")[0].trim().toLowerCase()
        : approvingOfficer.toLowerCase();
      const designation = parsedOfficerList
        .filter(
          (officer) =>
            String(officer.OFFICER_NAME).trim().toLowerCase() ===
            normalizedOfficerName,
        )
        .map((officer) => officer?.DESIGNATION);

      return { ...row, designation };
    });
    if (!rows.length) {
      return res
        .status(404)
        .json({
          error: "No approved labour records found for the selected filters.",
        });
    }
    const pdf =
      format === "permission"
        ? await createLabourPermissionReport(rows, locationName)
        : await createLabourRegisterReport(rows, locationName);
    res.setHeader("Content-Type", "application/pdf");
    res.setHeader(
      "Content-Disposition",
      `inline; filename="labour-${format}-report.pdf"`,
    );
    return res.send(pdf);
  } catch (error) {
    console.error("Labour report error:", error);
    return res.status(500).json({ error: error.message });
  }
});

app.post(
  "/api/labour-pass-requests/:token/labours/:labourId/decision",
  async (req, res) => {
    try {
      const pool = await sql.connect(getSqlConfig());
      await ensureLabourWorkflowColumns(pool);
      const labourId = Number(req.params.labourId);
      const decision = String(req.body?.decision || "").toUpperCase();
      if (
        !Number.isInteger(labourId) ||
        !["APPROVE", "REJECT"].includes(decision)
      ) {
        return res
          .status(400)
          .json({ message: "A valid labour and decision are required." });
      }
      const request = new sql.Request();
      request.input("token", sql.NVarChar, req.params.token);
      request.input("labourId", sql.Int, labourId);
      const result = await request.query(
        "SELECT * FROM dbo.LabourEntryRecord WHERE REQUEST_TOKEN = @token AND ID = @labourId",
      );
      if (!result.recordset.length)
        return res
          .status(404)
          .json({ message: "Approval request was not found." });
      if (result.recordset[0].REQUEST_STATUS !== "PENDING")
        return res
          .status(409)
          .json({ message: "This labour has already been decided." });
      const update = new sql.Request();
      update.input("token", sql.NVarChar, req.params.token);
      update.input("labourId", sql.Int, labourId);
      update.input(
        "decision",
        sql.NVarChar,
        decision === "APPROVE" ? "APPROVED" : "REJECTED",
      );
      update.input(
        "decidedBy",
        sql.NVarChar,
        req.body?.decidedBy || result.recordset[0].APPROVING_OFFICER,
      );
      await update.query(
        "UPDATE dbo.LabourEntryRecord SET REQUEST_STATUS = @decision, APPROVED_AT = CASE WHEN @decision = 'APPROVED' THEN SYSUTCDATETIME() ELSE NULL END, APPROVED_BY = @decidedBy WHERE REQUEST_TOKEN = @token AND ID = @labourId",
      );

      const allRequestRows = new sql.Request();
      allRequestRows.input("token", sql.NVarChar, req.params.token);
      const rowsResult = await allRequestRows.query(
        "SELECT * FROM dbo.LabourEntryRecord WHERE REQUEST_TOKEN = @token ORDER BY ID",
      );
      const rows = rowsResult.recordset;
      const status = rows.every((row) => row.REQUEST_STATUS === "APPROVED")
        ? "APPROVED"
        : rows.every((row) => row.REQUEST_STATUS === "REJECTED")
          ? "REJECTED"
          : rows.some((row) => row.REQUEST_STATUS !== "PENDING")
            ? "PARTIALLY DECIDED"
            : "PENDING";
      const approvedRows = rows.filter(
        (row) => row.REQUEST_STATUS === "APPROVED",
      );
      if (role !== "User") {
        if (!email) {
          return res
            .status(400)
            .json({ success: false, message: "Officer email is required." });
        }
        const officerRequest = new sql.Request();
        officerRequest.input("email", sql.NVarChar, email);
        officerRequest.input(
          "locationCode",
          sql.NVarChar,
          result.recordset[0].LOCATION_CODE,
        );
        const officerResult = await officerRequest.query(`
        SELECT TOP 1 [ROLE]
        FROM OfficerCredentials
        WHERE LOWER(LTRIM(RTRIM(MAIL_ID))) = @email
          AND LOCATION_CODE = @locationCode
          AND UPPER(LTRIM(RTRIM([ROLE]))) IN ('${acceptedRoles.join("','")}')
      `);
        if (!officerResult.recordset?.length) {
          return res
            .status(403)
            .json({
              success: false,
              message: "You are not authorized for this role and location.",
            });
        }
      }

      return res.json({
        success: true,
        status,
        pdfBase64: approvedRows.length
          ? createLabourApprovalPdf(approvedRows, req.params.token).toString(
              "base64",
            )
          : null,
      });
    } catch (error) {
      return res.status(500).json({ message: error.message });
    }
  },
);

app.post("/api/labour-pass-requests/:token/decision", async (req, res) => {
  try {
    const pool = await sql.connect(getSqlConfig());
    await ensureLabourWorkflowColumns(pool);
    const labourIds = Array.isArray(req.body?.labourIds)
      ? req.body.labourIds.map(Number).filter((id) => Number.isInteger(id))
      : [];
    const decision = String(req.body?.decision || "").toUpperCase();
    if (!labourIds.length || !["APPROVE", "REJECT"].includes(decision)) {
      return res
        .status(400)
        .json({
          message: "Select at least one labour and choose approve or reject.",
        });
    }

    const request = new sql.Request();
    request.input("token", sql.NVarChar, req.params.token);
    const rowsResult = await request.query(
      "SELECT * FROM dbo.LabourEntryRecord WHERE REQUEST_TOKEN = @token ORDER BY ID",
    );
    const rows = rowsResult.recordset;
    if (!rows.length)
      return res
        .status(404)
        .json({ message: "Approval request was not found." });

    const selectedRows = rows.filter((row) => labourIds.includes(row.ID));
    if (selectedRows.length !== labourIds.length)
      return res
        .status(400)
        .json({
          message:
            "One or more selected labours do not belong to this request.",
        });
    if (selectedRows.some((row) => row.REQUEST_STATUS !== "PENDING"))
      return res
        .status(409)
        .json({
          message: "One or more selected labours have already been decided.",
        });

    for (const labourId of labourIds) {
      const update = new sql.Request();
      update.input("token", sql.NVarChar, req.params.token);
      update.input("labourId", sql.Int, labourId);
      update.input(
        "decision",
        sql.NVarChar,
        decision === "APPROVE" ? "APPROVED" : "REJECTED",
      );
      update.input(
        "decidedBy",
        sql.NVarChar,
        req.body?.decidedBy || rows[0].APPROVING_OFFICER,
      );
      await update.query(
        "UPDATE dbo.LabourEntryRecord SET REQUEST_STATUS = @decision, APPROVED_AT = CASE WHEN @decision = 'APPROVED' THEN SYSUTCDATETIME() ELSE NULL END, APPROVED_BY = @decidedBy WHERE REQUEST_TOKEN = @token AND ID = @labourId AND REQUEST_STATUS = 'PENDING'",
      );
    }

    const refreshed = new sql.Request();
    refreshed.input("token", sql.NVarChar, req.params.token);
    const updatedRows = (
      await refreshed.query(
        "SELECT * FROM dbo.LabourEntryRecord WHERE REQUEST_TOKEN = @token ORDER BY ID",
      )
    ).recordset;
    const status = updatedRows.every((row) => row.REQUEST_STATUS === "APPROVED")
      ? "APPROVED"
      : updatedRows.every((row) => row.REQUEST_STATUS === "REJECTED")
        ? "REJECTED"
        : updatedRows.some((row) => row.REQUEST_STATUS !== "PENDING")
          ? "PARTIALLY DECIDED"
          : "PENDING";
    const approvedRows = updatedRows.filter(
      (row) => row.REQUEST_STATUS === "APPROVED",
    );
    return res.json({
      success: true,
      status,
      pdfBase64: approvedRows.length
        ? createLabourApprovalPdf(approvedRows, req.params.token).toString(
            "base64",
          )
        : null,
    });
  } catch (error) {
    return res.status(500).json({ message: error.message });
  }
});

app.post("/api/labour-pass-requests/:id/:gatepass", async (req, res) => {
  try {
    const recordId = Number(req.params.id);
    const gatepass = String(req.params.gatepass || "")
      .trim()
      .toUpperCase();
    if (!Number.isInteger(recordId) || recordId <= 0) {
      return res.status(400).json({ error: "Invalid record id." });
    }
    if (!/^[RGY]-\d+$/.test(gatepass)) {
      return res
        .status(400)
        .json({
          error: "Gate pass must be R-, G- or Y- followed by a number.",
        });
    }
    await sql.connect(sqlConfig);
    const existingRequest = new sql.Request();
    existingRequest.input("id", sql.Int, recordId);
    const existingResult = await existingRequest.query(
      "SELECT REQUEST_STATUS FROM dbo.LabourEntryRecord WHERE ID = @id",
    );
    if (!existingResult.recordset.length) {
      return res
        .status(404)
        .json({ error: "Labour pass request was not found." });
    }
    if (existingResult.recordset[0].REQUEST_STATUS !== "APPROVED") {
      return res
        .status(409)
        .json({
          error: "Gate pass can only be assigned to an approved request.",
        });
    }
    const updateRequest = new sql.Request();
    updateRequest.input("id", sql.Int, recordId);
    updateRequest.input("gatepassno", sql.NVarChar(sql.MAX), gatepass);
    const updateResult = await updateRequest.query(
      "UPDATE dbo.LabourEntryRecord SET GATE_PASS_NO = @gatepassno WHERE id = @id",
    );
    if (!updateResult.rowsAffected[0]) {
      return res
        .status(404)
        .json({ error: "Labour pass request was not found." });
    }
    return res.status(200).json({ success: true, GATE_PASS_NO: gatepass });
  } catch (error) {
    console.error("Gate Pass update error:", error);
    res.status(500).json({ error: error.message });
  }
});

/**
 * Sends an approval notification email to the approving officer
 * @param {string} officerEmail - The email address of the approving officer
 * @param {object} labourDetails - The details of the labour from your request
 */

async function sendApprovalEmail(officerEmail, labourDetails) {
  const {
    LABOUR_NAME,
    CONTRACTOR,
    MOBILE_NO,
    AADHAAR_NO,
    ADDRESS,
    PURPOSE,
    TIME_IN,
    CREATED_AT,
  } = labourDetails;

  // Change this to your actual frontend application URL
  //   const applicationLink = `https://your-app-domain.com/approve-pass/${requestId}`;
  const applicationLink = `http://192.168.1.39:3001`;
  // 2. Define the email template using HTML
  const mailOptions = {
    from: '"IOCL_Utility_App" <no-reply>',
    to: officerEmail,
    subject: `Action Required: Approve Pass Request for ${CONTRACTOR}`,
    html: `
      <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; border: 1px solid #e0e0e0; padding: 20px; border-radius: 8px;">
        <h2 style="color: #1a73e8; margin-top: 0;">New Pass Approval Request</h2>
        <p>Dear Sir/Ma'am,</p>
        <p>A new pass request has been submitted. Please review the details of the labour below:</p>
        
        <hr style="border: 0; border-top: 1px solid #e0e0e0; margin: 20px 0;" />
        
        <table style="width: 100%; border-collapse: collapse;">
          <tr>
            <td style="padding: 8px 0; font-weight: bold; width: 35%;">Worker Name:</td>
            <td style="padding: 8px 0;">${LABOUR_NAME}</td>
          </tr>
          <tr>
            <td style="padding: 8px 0; font-weight: bold;">Contractor:</td>
            <td style="padding: 8px 0;">${CONTRACTOR}</td>
          </tr>
          <tr>
            <td style="padding: 8px 0; font-weight: bold;">Mobile No:</td>
            <td style="padding: 8px 0;">${MOBILE_NO}</td>
          </tr>
          <tr>
            <td style="padding: 8px 0; font-weight: bold;">Aadhaar No:</td>
            <td style="padding: 8px 0;">${AADHAAR_NO}</td>
          </tr>
          <tr>
            <td style="padding: 8px 0; font-weight: bold;">Address:</td>
            <td style="padding: 8px 0;">${ADDRESS}</td>
          </tr>
          <tr>
            <td style="padding: 8px 0; font-weight: bold;">Purpose:</td>
            <td style="padding: 8px 0;">${PURPOSE}</td>
          </tr>
          <tr>
            <td style="padding: 8px 0; font-weight: bold;">Time In:</td>
            <td style="padding: 8px 0;">${TIME_IN}</td>
          </tr>
          <tr>
            <td style="padding: 8px 0; font-weight: bold;">Requested At:</td>
            <td style="padding: 8px 0;">${new Date(CREATED_AT).toLocaleString()}</td>
          </tr>
        </table>
        
        <hr style="border: 0; border-top: 1px solid #e0e0e0; margin: 20px 0;" />
        
        <div style="text-align: center; margin: 30px 0;">
          <a href="${applicationLink}" 
             style="background-color: #1a73e8; color: white; padding: 12px 24px; text-decoration: none; font-weight: bold; border-radius: 4px; display: inline-block;">
             Review & Action Request
          </a>
        </div>
        
        <p style="font-size: 12px; color: #666; text-align: center;">
          If the button above doesn't work, copy and paste this link into your browser:<br>
          <a href="${applicationLink}">${applicationLink}</a>
        </p>
      </div>
    `,
  };

  // 3. Send the Email
  try {
    const info = await transporter.sendMail(mailOptions);
    console.log("Approval email sent successfully: %s", info.messageId);
    return true;
  } catch (error) {
    console.error("Error sending email to officer:", error);
    return false;
  }
}

app.post(
  "/api/upload-labour-pass",
  upload.fields([
    { name: "document1", maxCount: 1 },
    { name: "document2", maxCount: 1 },
    { name: "document3", maxCount: 1 },
  ]),
  trimRequestBody,
  async (req, res) => {
    try {
      const bodyData = req.body || {};
      const files = req.files || {};

      const getFileUrl = (fieldName) => {
        const file = files[fieldName]?.[0];
        return file ? `uploads/${file.filename}` : null;
      };

      const filePaths = {
        document1: getFileUrl("document1"),
        document2: getFileUrl("document2"),
        document3: getFileUrl("document3"),
      };

      if (useAzureStorage_1) {
        const blobServiceClient = BlobServiceClient.fromConnectionString(
          process.env.AZURE_STORAGE_CONNECTION_STRING_1,
        );
        const containerName = process.env.AZURE_STORAGE_CONTAINER || "uploads";
        const containerClient =
          blobServiceClient.getContainerClient(containerName);
        await containerClient.createIfNotExists({ access: "container" });

        for (const field of ["document1", "document2", "document3"]) {
          const file = files[field]?.[0];
          if (!file) continue;
          const safeName = file.originalname.replace(/[^a-zA-Z0-9.-_]/g, "_");
          const blobName = `${Date.now()}-${field}-${safeName}`;
          const blockBlobClient = containerClient.getBlockBlobClient(blobName);
          await blockBlobClient.uploadData(file.buffer, {
            blobHTTPHeaders: { blobContentType: file.mimetype },
          });
          filePaths[field] = blockBlobClient.url;
        }
      }

      const sqlConfig = {
        user: process.env.AZURE_SQL_USER,
        password: process.env.AZURE_SQL_PASSWORD,
        server: process.env.AZURE_SQL_SERVER,
        database: process.env.AZURE_SQL_DATABASE,
        options: {
          encrypt: process.env.AZURE_SQL_ENCRYPT !== "false",
          trustServerCertificate: process.env.AZURE_SQL_TRUST_CERT === "true",
        },
      };

      await sql.connect(sqlConfig);
      const request = new sql.Request();
      request.input(
        "location_code",
        sql.NVarChar,
        bodyData["location_code"]?.trim() || null,
      );
      request.input(
        "labourName",
        sql.NVarChar,
        bodyData["labourName"]?.trim() || null,
      );
      request.input(
        "contractor",
        sql.NVarChar,
        bodyData["contractor"]?.trim() || null,
      );
      request.input(
        "mobile_no",
        sql.NVarChar,
        bodyData["mobile_no"]?.trim() || null,
      );
      request.input(
        "aadhaarNo",
        sql.NVarChar,
        bodyData["aadhaarNo"]?.trim() || null,
      );
      request.input(
        "address",
        sql.NVarChar,
        bodyData["address"]?.trim() || null,
      );
      request.input(
        "gatePassNo",
        sql.NVarChar,
        bodyData["gatePassNo"]?.trim() || null,
      );
      request.input(
        "purpose",
        sql.NVarChar,
        bodyData["purpose"]?.trim() || null,
      );
      request.input("timeIn", sql.NVarChar, bodyData["timeIn"]?.trim() || null);
      request.input(
        "approvingOfficer",
        sql.NVarChar,
        bodyData["approvingOfficer"]?.trim() || null,
      );
      request.input("doc1_path", sql.NVarChar, filePaths.document1 || null);
      request.input("doc2_path", sql.NVarChar, filePaths.document2 || null);
      request.input("doc3_path", sql.NVarChar, filePaths.document3 || null);

      try {
        // ... Your logic to save details to MS SQL Database ...
        const mail_content = {
          LABOUR_NAME: bodyData["labourName"],
          CONTRACTOR: bodyData["contractor"],
          MOBILE_NO: bodyData["mobile_no"],
          AADHAAR_NO: bodyData["aadhaarNo"],
          ADDRESS: bodyData["address"],
          PURPOSE: bodyData["purpose"],
          TIME_IN: bodyData["timeIn"], // Standardized string
          CREATED_AT: new Date(),
        };
        const officerEmailAddress = bodyData["mailID"]; // Fetch from database
        sendApprovalEmail(officerEmailAddress, mail_content);
      } catch (error) {
        console.log("error: ", error.message);
      }

      const insertSql = `INSERT INTO dbo.LabourEntryRecord (
        LOCATION_CODE, LABOUR_NAME, CONTRACTOR,
        MOBILE_NO, AADHAAR_NO, ADDRESS, GATE_PASS_NO, PURPOSE, TIME_IN, APPROVING_OFFICER,
        doc1_path, doc2_path, doc3_path, created_at
      ) VALUES (@location_code, @labourName, @contractor,
        @mobile_no, @aadhaarNo, @address, @gatePassNo, @purpose, @timeIn, @approvingOfficer,
        @doc1_path, @doc2_path, @doc3_path, SYSUTCDATETIME());`;

      await request.query(insertSql);

      return res.status(200).json({ success: true });
    } catch (error) {
      console.error("Upload error:", error);
      res.status(500).json({ error: error.message });
    }
  },
);

let permitEmails = [];
let permitEmailFetchPromise = null;

const permitImapConfig = {
  imap: {
    user: process.env.PERMIT_EMAIL_USER,
    password: process.env.PERMIT_EMAIL_PASSWORD,
    host: process.env.PERMIT_EMAIL_HOST || "imap.gmail.com",
    port: Number(process.env.PERMIT_EMAIL_PORT || 993),
    tls: process.env.PERMIT_EMAIL_TLS !== "false",
    authTimeout: 20000,
    tlsOptions: { rejectUnauthorized: false },
  },
};

function getEmailSender(parsedMail) {
  if (!parsedMail) return "";

  if (parsedMail.from && parsedMail.from.text) return parsedMail.from.text;
  if (
    parsedMail.from &&
    parsedMail.from.value &&
    parsedMail.from.value.length
  ) {
    return (
      parsedMail.from.value[0].address || parsedMail.from.value[0].name || ""
    );
  }

  return "";
}

function normalizeMailText(value) {
  return String(value || "")
    .replace(/<br\s*\/?\s*>/gi, "\n")
    .replace(/<p[^>]*>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/\r/g, "")
    .replace(/\u00a0/g, " ")
    .replace(/\s+\n/g, "\n")
    .replace(/\n\s+/g, "\n")
    .replace(/\s{2,}/g, " ")
    .trim();
}

function extractValue(pattern, text) {
  const match = text.match(pattern);
  return match && match[1] ? match[1].trim() : "";
}

const regex = /(\d{2}:\d{2}:\d{2}).*?(\d{2}:\d{2}:\d{2})/;

function parsePermitMailContent(rawText, fallbackSubject = "") {
  const text = normalizeMailText(rawText || fallbackSubject || "");
  const clearanceTime = extractValue(
    /Clearance Timing\s*[:\-]?\s*([^\n]+)/i,
    text,
  );
  const permitNo = extractValue(
    /Permit Request no.\s*[:#-]?\s*([A-Za-z0-9\-/]+)/i,
    text,
  );
  const permitType = permitNo.includes("H")
    ? "Hot Work"
    : permitNo.includes("C")
      ? "Cold Work"
      : permitNo.includes("W")
        ? "Height Work"
        : "";
  const permitData = {
    Date: new Date()
      .toLocaleDateString("en-GB")
      .replace(",", "")
      .replaceAll("/", "-"),
    "Permit No": permitNo,
    "Permit Type": permitType,
    "Work Description": extractValue(/Job detail\s*[:\-]?\s*([^\n]+)/i, text),
    "Work Location": extractValue(/location\s*[:\-]?\s*([^\n]+)/i, text),
    "Receiver Name": extractValue(
      /Permit Requestor\s*[:\-]?\s*([^\n]+)/i,
      text,
    ),
    "Clearance From": clearanceTime.match(regex)
      ? clearanceTime.match(regex)[1]
      : null,
    "Clearance Till": clearanceTime.match(regex)
      ? clearanceTime.match(regex)[2]
      : null,
    "Contractor Name": extractValue(/Vendor Name\s*[:\-]?\s*([^\n]+)/i, text),
  };

  if (!permitData.permitType && fallbackSubject) {
    permitData.permitType = fallbackSubject;
  }

  return permitData;
}

function isPermitMail(parsedMail) {
  const subject = String(parsedMail?.subject || "").toLowerCase();
  return subject.includes("clearance no");
}

async function fetchTodayPermitEmailsFromImap() {
  let connection;
  try {
    if (!permitImapConfig.imap.user || !permitImapConfig.imap.password) {
      console.warn(
        "Permit email IMAP credentials are missing. Set PERMIT_EMAIL_USER and PERMIT_EMAIL_PASSWORD in the environment.",
      );
      permitEmails = [];
      return;
    }
    connection = await imaps.connect({ imap: permitImapConfig.imap });
    await connection.openBox("INBOX");

    const since = new Date();
    since.setHours(0, 0, 0, 0);
    const searchCriteria = [["SINCE", since]];
    const fetchOptions = {
      bodies: ["HEADER", "TEXT", ""],
      struct: true,
    };

    const messages = await connection.search(searchCriteria, fetchOptions);
    const parsedEmails = [];

    for (const item of messages || []) {
      try {
        const bodyPart =
          (item.parts || []).find((part) => part.which === "") ||
          item.parts?.[0];
        if (!bodyPart || !bodyPart.body) continue;

        const parsed = await simpleParser(bodyPart.body);
        if (!isPermitMail(parsed)) continue;

        const permitData = parsePermitMailContent(
          parsed.text || parsed.html || "",
          parsed.subject || "",
        );

        parsedEmails.push({
          id: item.attributes?.uid || parsed.messageId,
          subject: parsed.subject,
          from: getEmailSender(parsed),
          date: parsed.date,
          text: parsed.text,
          html: parsed.html,
          json: permitData,
        });
      } catch (innerError) {
        console.error("Error parsing permit email item:", innerError);
      }
    }

    const permitNoCounts = new Map();
    for (const email of parsedEmails) {
      const permitNo = normalizePermitNo(email.json?.["Permit No"]);
      if (permitNo) {
        permitNoCounts.set(permitNo, (permitNoCounts.get(permitNo) || 0) + 1);
      }
    }
    const missingPermitNo = parsedEmails.filter(
      (email) => !normalizePermitNo(email.json?.["Permit No"]),
    ).length;
    const duplicatePermitNos = [...permitNoCounts]
      .filter(([, count]) => count > 1)
      .map(([permitNo, count]) => `${permitNo}x${count}`);
    const messageDetails = parsedEmails
      .map(
        (email) =>
          `${email.id}:${normalizePermitNo(email.json?.["Permit No"]) || "MISSING"}`,
      )
      .join(",");

    permitEmails = dedupePermitRecords(
      parsedEmails,
      (email) => email.json?.["Permit No"],
    );
    console.info(
      `[permit-sync] Gmail permits: instance=${PERMIT_SYNC_INSTANCE_ID}, matchingMessages=${parsedEmails.length}, withPermitNo=${[...permitNoCounts.values()].reduce((sum, count) => sum + count, 0)}, unique=${permitEmails.length}, missingPermitNo=${missingPermitNo}, duplicatePermitNos=${duplicatePermitNos.join(",") || "none"}, messages=[${messageDetails}]`,
    );
  } catch (error) {
    console.error("Error fetching permit emails:", error);
    permitEmails = [];
  } finally {
    if (connection) {
      connection.end();
    }
  }
}

function fetchTodayPermitEmails() {
  if (!permitEmailFetchPromise) {
    permitEmailFetchPromise = fetchTodayPermitEmailsFromImap().finally(() => {
      permitEmailFetchPromise = null;
    });
  }

  return permitEmailFetchPromise;
}

app.get("/api/permits", async (req, res) => {
  res.json({ success: true, count: permitEmails.length, data: permitEmails });
});

// Azure SQL is the system of record for permit data and duplicate prevention.
let utilityLocationsCache = [];

function normalizePermitNo(permitNo) {
  return String(permitNo || "")
    .trim()
    .toUpperCase();
}

function dedupePermitRecords(records, getPermitNo) {
  const byPermitNo = new Map();
  for (const record of records) {
    const permitNo = normalizePermitNo(getPermitNo(record));
    if (permitNo) {
      byPermitNo.set(permitNo, record);
    }
  }
  return [...byPermitNo.values()];
}

async function refreshUtilityLocationsCache() {
  try {
    await sql.connect(sqlConfig);
    const result = await sql.query(
      "SELECT LOCATION_CODE, LOCATION_NAME FROM IOCLUtilityCredentials WHERE ACTIVE='Y'",
    );
    utilityLocationsCache = result.recordset || [];
    const locationCounts = utilityLocationsCache.reduce((counts, location) => {
      const code = String(location.LOCATION_CODE || "").trim();
      counts.set(code, (counts.get(code) || 0) + 1);
      return counts;
    }, new Map());
    const duplicateCodes = [...locationCounts]
      .filter(([code, count]) => code && count > 1)
      .map(([code]) => code);
    if (duplicateCodes.length) {
      console.error(
        "Permit sync cannot uniquely resolve duplicate active location codes:",
        duplicateCodes,
      );
    }
  } catch (error) {
    console.error("Failed to refresh utility locations cache:", error);
  }
}

// Permit No is prefixed with the 4-digit location code (e.g. "1349C2600079" -> "1349"),
// which is the authoritative source of the issuing terminal.
function resolvePermitLocationName(permitNo) {
  const locCode = String(permitNo || "").match(/^\d{4}/)?.[0];
  if (!locCode) {
    return null;
  }
  const matches = utilityLocationsCache.filter(
    (location) => String(location.LOCATION_CODE || "").trim() === locCode,
  );
  return matches.length === 1 ? (matches[0].LOCATION_NAME ?? null) : null;
}

function formatPermitRecord(record) {
  const createdAt = new Date(record.CREATED_AT);
  return {
    "Unique ID": record.ID,
    "Permit No": record.PERMIT_NO,
    "Permit Type": record.PERMIT_TYPE || "",
    "Work Description": record.WORK_DESCRIPTION || "",
    "Work Location": record.WORK_LOCATION || "",
    "Receiver Name": record.RECEIVER_NAME || "",
    "Clearance From": String(record.CLEARANCE_FROM || "").slice(0, 5),
    "Clearance Till": String(record.CLEARANCE_TILL || "").slice(0, 5),
    "Contractor Name": record.CONTRACTOR_NAME || "",
    "Location Name": record.LOCATION_NAME || "",
    page_top: record.PAGE_TOP ?? "",
    page_left: record.PAGE_LEFT ?? "",
    Timestamp: createdAt.toISOString(),
    Date: createdAt.toLocaleDateString("en-GB").replaceAll("/", "-"),
  };
}

async function insertPermitRecord(
  item,
  locationCode,
  locationName,
  source,
  emailUid = null,
) {
  const permitNo = normalizePermitNo(item["Permit No"]);
  const pool = await new sql.ConnectionPool(sqlConfig).connect();
  try {
    const request = pool.request();
    request.input("permitNo", sql.NVarChar(50), permitNo);
    request.input("permitType", sql.NVarChar(100), item["Permit Type"] || null);
    request.input(
      "workDescription",
      sql.NVarChar(sql.MAX),
      item["Work Description"] || null,
    );
    request.input(
      "workLocation",
      sql.NVarChar(500),
      item["Work Location"] || null,
    );
    request.input(
      "receiverName",
      sql.NVarChar(200),
      item["Receiver Name"] || null,
    );
    request.input(
      "clearanceFrom",
      sql.NVarChar(8),
      String(item["Clearance From"] || "").slice(0, 8) || null,
    );
    request.input(
      "clearanceTill",
      sql.NVarChar(8),
      String(item["Clearance Till"] || "").slice(0, 8) || null,
    );
    request.input(
      "contractorName",
      sql.NVarChar(300),
      item["Contractor Name"] || null,
    );
    request.input("locationCode", sql.NVarChar(50), String(locationCode));
    request.input("locationName", sql.NVarChar(200), locationName);
    request.input("source", sql.NVarChar(20), source);
    request.input(
      "emailUid",
      sql.NVarChar(200),
      emailUid ? String(emailUid) : null,
    );
    await request.query(`
      INSERT INTO dbo.PermitRecords
        (PERMIT_NO, PERMIT_TYPE, WORK_DESCRIPTION, WORK_LOCATION, RECEIVER_NAME,
         CLEARANCE_FROM, CLEARANCE_TILL, CONTRACTOR_NAME, LOCATION_CODE,
         LOCATION_NAME, RECORD_SOURCE, EMAIL_UID)
      VALUES
        (@permitNo, @permitType, @workDescription, @workLocation, @receiverName,
         @clearanceFrom, @clearanceTill, @contractorName, @locationCode,
         @locationName, @source, @emailUid)
    `);
    console.info(`[permit-db] inserted source=${source}, permitNo=${permitNo}`);
    return true;
  } catch (error) {
    if (error.number === 2627 || error.number === 2601) {
      console.info(
        `[permit-db] duplicate skipped source=${source}, permitNo=${permitNo}`,
      );
      return false;
    }
    throw error;
  } finally {
    await pool.close();
  }
}

app.get("/api/permit-records", async (req, res) => {
  let pool;
  try {
    const locationCode = String(req.query.locationCode || "").trim();
    if (!locationCode) {
      return res
        .status(400)
        .json({ success: false, message: "Location code is required." });
    }
    pool = await new sql.ConnectionPool(sqlConfig).connect();
    const request = pool.request();
    request.input("locationCode", sql.NVarChar(50), locationCode);
    const result = await request.query(`
      SELECT ID, PERMIT_NO, PERMIT_TYPE, WORK_DESCRIPTION, WORK_LOCATION,
             RECEIVER_NAME, CLEARANCE_FROM, CLEARANCE_TILL, CONTRACTOR_NAME,
             LOCATION_NAME, PAGE_TOP, PAGE_LEFT, CREATED_AT
      FROM dbo.PermitRecords
      WHERE LOCATION_CODE = @locationCode
      ORDER BY CREATED_AT, ID
    `);
    return res.json({
      success: true,
      data: result.recordset.map(formatPermitRecord),
    });
  } catch (error) {
    console.error("Permit database read failed:", error);
    return res
      .status(500)
      .json({ success: false, message: "Unable to load permits." });
  } finally {
    if (pool) await pool.close();
  }
});

app.patch("/api/permit-records/:id", async (req, res) => {
  let pool;
  try {
    const id = Number(req.params.id);
    const locationCode = String(req.body?.locationCode || "").trim();
    if (!Number.isInteger(id) || id <= 0 || !locationCode) {
      return res
        .status(400)
        .json({
          success: false,
          message: "Permit ID and location code are required.",
        });
    }

    const fields = [
      ["Permit Type", "PERMIT_TYPE", sql.NVarChar(100)],
      ["Work Description", "WORK_DESCRIPTION", sql.NVarChar(sql.MAX)],
      ["Work Location", "WORK_LOCATION", sql.NVarChar(500)],
      ["Receiver Name", "RECEIVER_NAME", sql.NVarChar(200)],
      ["Clearance From", "CLEARANCE_FROM", sql.NVarChar(8)],
      ["Clearance Till", "CLEARANCE_TILL", sql.NVarChar(8)],
      ["Contractor Name", "CONTRACTOR_NAME", sql.NVarChar(300)],
      ["Permit No", "PERMIT_NO", sql.NVarChar(50)],
    ];
    const updates = fields.filter(([key]) => Object.hasOwn(req.body, key));
    const hasTop = Object.hasOwn(req.body, "page_top");
    const hasLeft = Object.hasOwn(req.body, "page_left");
    if (!updates.length && !hasTop && !hasLeft) {
      return res
        .status(400)
        .json({ success: false, message: "No permit fields were provided." });
    }

    pool = await new sql.ConnectionPool(sqlConfig).connect();
    const request = pool.request();
    request.input("id", sql.Int, id);
    request.input("locationCode", sql.NVarChar(50), locationCode);
    const setClauses = updates.map(([key, column, type], index) => {
      const parameter = `field${index}`;
      let value = req.body[key];
      if (key === "Permit No") {
        value = normalizePermitNo(value);
        if (!value.startsWith(locationCode)) {
          throw Object.assign(
            new Error("Permit No must start with the location code."),
            { statusCode: 400 },
          );
        }
      }
      if (key === "Clearance From" || key === "Clearance Till") {
        value = String(value || "").slice(0, 8) || null;
      }
      request.input(parameter, type, value === "" ? null : value);
      return `[${column}] = @${parameter}`;
    });
    if (hasTop) {
      const value =
        req.body.page_top === "" || req.body.page_top == null
          ? null
          : Number(req.body.page_top);
      if (
        value !== null &&
        (!Number.isFinite(value) || value < 0 || value > 100)
      ) {
        return res
          .status(400)
          .json({
            success: false,
            message: "page_top must be between 0 and 100.",
          });
      }
      request.input("pageTop", sql.Float, value);
      setClauses.push("[PAGE_TOP] = @pageTop");
    }
    if (hasLeft) {
      const value =
        req.body.page_left === "" || req.body.page_left == null
          ? null
          : Number(req.body.page_left);
      if (
        value !== null &&
        (!Number.isFinite(value) || value < 0 || value > 100)
      ) {
        return res
          .status(400)
          .json({
            success: false,
            message: "page_left must be between 0 and 100.",
          });
      }
      request.input("pageLeft", sql.Float, value);
      setClauses.push("[PAGE_LEFT] = @pageLeft");
    }

    const result = await request.query(`
      UPDATE dbo.PermitRecords
      SET ${setClauses.join(", ")}
      WHERE ID = @id AND LOCATION_CODE = @locationCode
    `);
    if (!result.rowsAffected?.[0]) {
      return res
        .status(404)
        .json({
          success: false,
          message: "Permit not found for this location.",
        });
    }
    return res.json({ success: true });
  } catch (error) {
    if (error.number === 2627 || error.number === 2601) {
      return res
        .status(409)
        .json({ success: false, message: "That Permit No already exists." });
    }
    console.error("Permit update failed:", error);
    return res
      .status(error.statusCode || 500)
      .json({
        success: false,
        message: error.message || "Unable to update permit.",
      });
  } finally {
    if (pool) await pool.close();
  }
});

app.delete("/api/permit-records/:id", async (req, res) => {
  try {
    const id = Number(req.params.id);
    const locationCode = String(req.query.locationCode || "").trim();
    if (!Number.isInteger(id) || id <= 0 || !locationCode) {
      return res
        .status(400)
        .json({
          success: false,
          message: "Permit ID and location code are required.",
        });
    }
    const pool = await new sql.ConnectionPool(sqlConfig).connect();
    const request = pool.request();
    request.input("id", sql.Int, id);
    request.input("locationCode", sql.NVarChar(50), locationCode);
    let result;
    try {
      result = await request.query(
        "DELETE FROM dbo.PermitRecords WHERE ID = @id AND LOCATION_CODE = @locationCode",
      );
    } finally {
      await pool.close();
    }
    if (!result.rowsAffected?.[0]) {
      return res
        .status(404)
        .json({
          success: false,
          message: "Permit not found for this location.",
        });
    }
    return res.json({ success: true });
  } catch (error) {
    console.error("Permit delete failed:", error);
    return res
      .status(500)
      .json({ success: false, message: "Unable to delete permit." });
  }
});

app.post("/api/permits/manual", async (req, res) => {
  try {
    const item = req.body || {};
    const permitNo = String(item["Permit No"] || "").trim();
    const locationCode = String(item.locationCode || "").trim();
    const requiredFields = [
      "Permit Type",
      "Work Description",
      "Work Location",
      "Receiver Name",
      "Clearance From",
      "Clearance Till",
      "Contractor Name",
    ];
    if (
      !permitNo ||
      requiredFields.some((field) => !String(item[field] || "").trim())
    ) {
      return res
        .status(400)
        .json({ success: false, message: "All permit fields are required." });
    }
    if (!locationCode || !permitNo.startsWith(locationCode)) {
      return res
        .status(400)
        .json({
          success: false,
          message: "Permit No does not match the selected terminal.",
        });
    }
    if (!/^\d{4}[HCWE]\d{7}$/.test(normalizePermitNo(permitNo))) {
      return res
        .status(400)
        .json({
          success: false,
          message:
            "Invalid Permit No. Expected format: 4-digit location code, permit type, and 7 digits.",
        });
    }

    if (!utilityLocationsCache.length) {
      await refreshUtilityLocationsCache();
    }
    const locationName = resolvePermitLocationName(permitNo);
    if (!locationName) {
      return res
        .status(400)
        .json({
          success: false,
          message: "Unable to uniquely resolve the permit terminal.",
        });
    }

    console.info(
      `[permit-db] manual submit: permitNo=${normalizePermitNo(permitNo)}, ip=${req.ip}`,
    );
    const written = await insertPermitRecord(
      { ...item, "Permit No": permitNo },
      locationCode,
      locationName,
      "MANUAL",
    );
    if (!written) {
      return res
        .status(409)
        .json({
          success: false,
          message: "This Permit No is already recorded.",
        });
    }
    return res.json({
      success: true,
      message: "Permit submitted successfully.",
    });
  } catch (error) {
    console.error("Manual permit database insert failed:", error);
    return res
      .status(500)
      .json({
        success: false,
        message: error.message || "Unable to submit permit.",
      });
  }
});

// Guards against overlapping IMAP/database sync cycles.
let isSyncingPermits = false;
let lastPermitSyncSummaryAt = 0;
let permitSyncCycleSequence = 0;
let activePermitSyncCycleId = null;

async function getExistingPermitNos() {
  const pool = await new sql.ConnectionPool(sqlConfig).connect();
  try {
    const result = await pool
      .request()
      .query("SELECT PERMIT_NO FROM dbo.PermitRecords");
    return new Set(
      result.recordset.map((row) => normalizePermitNo(row.PERMIT_NO)),
    );
  } finally {
    await pool.close();
  }
}

async function syncPermitsToDatabase() {
  if (isSyncingPermits) {
    console.warn(
      `[permit-sync] skipped overlapping sync cycle: instance=${PERMIT_SYNC_INSTANCE_ID}, activeCycle=${activePermitSyncCycleId}`,
    );
    return;
  }
  isSyncingPermits = true;
  const cycleId = ++permitSyncCycleSequence;
  activePermitSyncCycleId = cycleId;
  try {
    await fetchTodayPermitEmails();
    const zlist = permitEmails
      .map((item) => item.json)
      .filter(Boolean)
      .filter((ele) => ele["Permit No"])
      .filter((ele) => {
        const clearanceTill = ele["Clearance Till"];
        return clearanceTill > new Date().toLocaleTimeString("en-GB");
      });
    const uniqueByPermitNo = dedupePermitRecords(
      zlist,
      (item) => item["Permit No"],
    );
    const existingPermitNos = await getExistingPermitNos();
    const pending = uniqueByPermitNo.filter(
      (item) => !existingPermitNos.has(normalizePermitNo(item["Permit No"])),
    );
    if (pending.length || Date.now() - lastPermitSyncSummaryAt >= 60000) {
      console.info(
        `[permit-sync] cycle: instance=${PERMIT_SYNC_INSTANCE_ID}, cycle=${cycleId}, mailbox=${permitEmails.length}, active=${zlist.length}, unique=${uniqueByPermitNo.length}, pending=${pending.length}, databasePermits=${existingPermitNos.size}, pendingPermitNos=${pending.map((item) => normalizePermitNo(item["Permit No"])).join(",") || "none"}`,
      );
      lastPermitSyncSummaryAt = Date.now();
    }

    for (const item of pending) {
      const locationCode = String(item["Permit No"]).match(/^\d{4}/)?.[0];
      const locationName = resolvePermitLocationName(item["Permit No"]);
      if (!locationCode || locationName == null) {
        console.warn(
          `[permit-sync] unresolved terminal; not writing permitNo=${normalizePermitNo(item["Permit No"])}`,
        );
        continue;
      }
      try {
        await insertPermitRecord(
          item,
          locationCode,
          locationName,
          "EMAIL",
          item.id,
        );
      } catch (error) {
        console.error(
          `[permit-sync] database insert failed: cycle=${cycleId}, permitNo=${normalizePermitNo(item["Permit No"])}`,
          error,
        );
      }
    }
  } catch (error) {
    console.error("Failed to sync permits to Azure SQL:", error);
  } finally {
    isSyncingPermits = false;
    activePermitSyncCycleId = null;
  }
}

refreshUtilityLocationsCache();
setInterval(refreshUtilityLocationsCache, 5 * 60 * 1000);
const ENABLE_PERMIT_SYNC = true;

const MATERIAL_ENTRY_CLEANUP_CRON = "0 0 * * *";
cron.schedule(
  MATERIAL_ENTRY_CLEANUP_CRON,
  async () => {
    let pool;
    try {
      console.info("[material-entry-db] cleanup started");
      pool = await new sql.ConnectionPool(sqlConfig).connect();
      const result = await pool
        .request()
        .query("DELETE FROM dbo.Material_Entry_Form");
      console.info(
        `[material-entry-db] cleanup complete: deletedRows=${result.rowsAffected[0] || 0}, timezone=Asia/Kolkata`,
      );
    } catch (error) {
      console.error("[material-entry-db] cleanup failed:", error);
    } finally {
      if (pool) await pool.close();
    }
  },
  { timezone: "Asia/Kolkata" },
);
console.info(
  `[material-entry-db] cleanup scheduled: cron=${MATERIAL_ENTRY_CLEANUP_CRON}, timezone=Asia/Kolkata`,
);
if (ENABLE_PERMIT_SYNC) {
  syncPermitsToDatabase();
  setInterval(syncPermitsToDatabase, 10000);
  cron.schedule(
    "0 0 * * *",
    async () => {
      let pool;
      try {
        pool = await new sql.ConnectionPool(sqlConfig).connect();
        const result = await pool
          .request()
          .query("DELETE FROM dbo.PermitRecords");
        console.info(
          `[permit-db] midnight cleanup complete: deletedRows=${result.rowsAffected[0] || 0}, timezone=Asia/Kolkata`,
        );
      } catch (error) {
        console.error("[permit-db] midnight cleanup failed:", error);
      } finally {
        if (pool) await pool.close();
      }
    },
    { timezone: "Asia/Kolkata" },
  );
  console.info(
    "[permit-db] daily permit cleanup scheduled for 00:00 Asia/Kolkata",
  );
  console.info(
    `[permit-sync] background Gmail-to-Azure-SQL worker enabled; instance=${PERMIT_SYNC_INSTANCE_ID}, script=${__filename}`,
  );
} else {
  console.info(
    `[permit-sync] background Gmail-to-Azure-SQL worker disabled; instance=${PERMIT_SYNC_INSTANCE_ID}, script=${__filename}`,
  );
}

const PORT = Number(process.env.PORT) || 5000;
app.listen(PORT, "0.0.0.0", () => {
  console.log(`Upload server running on http://localhost:${PORT}`);
});
