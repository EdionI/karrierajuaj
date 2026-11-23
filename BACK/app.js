
require("dotenv").config();

const express = require("express");
const path = require("path");
const app = express();
const PORT = 5002;

const db = require("./config/db");

const openingRoutes = require("./routes/openingRoutes");
const listingRoutes = require("./routes/listingRoutes");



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
    res.render("home", {
        title: "Karrierajuaj",
        message: "Node.js + Express + EJS is working!"
    });
});


console.log("Router type:", typeof listingRoutes);

app.use("/listings", listingRoutes);
app.use("/api/openings", openingRoutes);

// Start server
app.listen(PORT, () => {
    console.log(`Server running at http://localhost:${PORT}`);
});