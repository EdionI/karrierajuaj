
const path = require("path");
require("dotenv").config({ path: path.join(__dirname, ".env"), quiet: true });

const express = require("express");
const app = express();
const PORT = process.env.PORT || 5002;

const openingRoutes = require("./routes/openingRoutes");
const listingRoutes = require("./routes/listingRoutes");
const authRoutes = require("./routes/authRoutes");
const userRoutes = require("./routes/userRoutes");
const cvRoutes = require("./routes/cvRoutes");
const savedJobRoutes = require("./routes/savedJobRoutes");
const openingSearchRoutes = require("./routes/openingSearchRoutes");
const { startOpeningImports } = require("./services/kosovaJobScraper");
const { startOpeningExpiry } = require("./services/openingExpiry");



// Configure EJS
app.set("view engine", "ejs");
app.set("views", path.join(__dirname, "views"));

// Serve CSS and JavaScript files
app.use(express.static(path.join(__dirname, "public")));

// Parse incoming requests
app.use(express.json());
app.use(express.urlencoded({ extended: true }));




// Homepage
app.get("/", (req, res) => {
    res.set("Content-Security-Policy", "default-src 'self'; style-src 'self' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; img-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'");
    res.render("home");
});


app.use("/listings", listingRoutes);
app.use("/api/openings", openingRoutes);
app.use("/api/auth", authRoutes);
app.use("/api/users", userRoutes);
app.use("/api/cv", cvRoutes);
app.use("/api/saved-jobs", savedJobRoutes);
app.use("/api", openingSearchRoutes);

app.use("/api", (error, req, res, next) => {
    if (res.headersSent) {
        return next(error);
    }
    if (error.type === "entity.parse.failed") {
        return res.status(400).json({ error: "Invalid request body" });
    }
    if (error.type === "entity.too.large") {
        return res.status(413).json({ error: "Request body is too large" });
    }

    console.error("API error", error.code || error.name);
    return res.status(500).json({ error: "Internal server error" });
});

if (require.main === module) {
    app.listen(PORT, () => {
        console.log(`Server running at http://localhost:${PORT}`);
        const stopScraper = startOpeningImports();
        const stopOpeningExpiry = startOpeningExpiry();
        for (const [signal, exitCode] of [["SIGINT", 130], ["SIGTERM", 143]]) {
            process.once(signal, () => {
                stopScraper();
                stopOpeningExpiry();
                process.exit(exitCode);
            });
        }
    });
}

module.exports = app;
