const multer = require("multer");
const path = require("path");
const fs = require("fs");
const heicConvert = require("heic-convert");

/* =====================================================
   📂 CARPETA UPLOADS (GENERAL)
===================================================== */
const uploadPath = path.join(__dirname, "../uploads");

if (!fs.existsSync(uploadPath)) {
  fs.mkdirSync(uploadPath, { recursive: true });
}

/* =====================================================
   💾 CONFIG STORAGE
===================================================== */
const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, uploadPath);
  },

  filename: (req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();

    const uniqueName =
      Date.now() + "_" + Math.random().toString(36).substring(2);

    cb(null, uniqueName + ext);
  },
});

/* =====================================================
   📦 MULTER CONFIG
===================================================== */
const upload = multer({
  storage,

  limits: {
    fileSize: 25 * 1024 * 1024, // 25MB
  },

  fileFilter: (req, file, cb) => {
    const allowed = [
      "image/jpeg",
      "image/jpg",
      "image/png",
      "image/webp",
      "image/heic",
      "image/heif",
    ];

    if (allowed.includes(file.mimetype)) {
      cb(null, true);
    } else {
      cb(new Error("Solo imágenes permitidas"), false);
    }
  },
});

/* =====================================================
   🔥 CONVERTIR HEIC → JPG (POST UPLOAD)
===================================================== */
upload.heicFix = async function (req) {
  if (!req.file) return;

  const mime = req.file.mimetype;

  if (mime !== "image/heic" && mime !== "image/heif") {
    return;
  }

  try {
    const inputPath = req.file.path;
    const outputPath = inputPath.replace(path.extname(inputPath), ".jpg");

    const buffer = await fs.promises.readFile(inputPath);

    const output = await heicConvert({
      buffer,
      format: "JPEG",
      quality: 1,
    });

    await fs.promises.writeFile(outputPath, output);

    // eliminar archivo original
    fs.unlinkSync(inputPath);

    // actualizar referencia
    req.file.filename = path.basename(outputPath);
    req.file.path = outputPath;
    req.file.mimetype = "image/jpeg";

  } catch (error) {
    console.error("❌ Error convirtiendo HEIC:", error);
  }
};

module.exports = upload;