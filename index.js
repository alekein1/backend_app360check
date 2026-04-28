const express = require("express");
const cors = require("cors");
const path = require("path");
const fs = require("fs");
const session = require("express-session");


const app = express();
const PORT = process.env.PORT || 4002;

/* =========================
   MIDDLEWARES
========================= */
app.use(cors());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

/* =========================
   CARPETA UPLOADS
========================= */
const uploadsDir = path.join(__dirname, "uploads");

if (!fs.existsSync(uploadsDir)) {
  fs.mkdirSync(uploadsDir, { recursive: true });
}

// 🔥 SERVIR IMÁGENES
app.use("/uploads", express.static(uploadsDir));

app.set("trust proxy", 1); // 🔥 importante si usas nginx / https

app.use(session({
  name: "auto360_session",
  secret: "SECRETO_SESSION_2026",
  resave: false,
  saveUninitialized: false,

  cookie: {
    httpOnly: true,
    secure: false, // 🔥 TRUE solo si usas HTTPS real
    sameSite: "lax",
    maxAge: 1000 * 60 * 10 // 10 minutos
  }
}));

/* =========================
   RUTAS
========================= */
const userRoutes = require("./routes/user.routes");
const userProfileRoutes = require("./routes/userProfile.routes");
const rechargeRoutes = require("./routes/recargas.routes");
const webAccessRoutes = require("./routes/webAccess.routes");
const queriesRoutes = require("./routes/queries.routes");



app.use("/api/users", userRoutes);
app.use("/api/perfil", userProfileRoutes);
app.use("/api/recharges", rechargeRoutes);
app.use("/api/web-access", webAccessRoutes);
app.use("/api/queries", queriesRoutes);

/* =========================
   TEST API
========================= */
app.get("/", (req, res) => {
  res.json({
    ok: true,
    message: "API funcionando 🚀"
  });
});

/* =========================
   START SERVER
========================= */
app.listen(PORT, () => {
  console.log(`🔥 Servidor corriendo en puerto ${PORT}`);
});
