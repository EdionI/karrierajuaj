
const express = require("express");
const router = express.Router();

const openingController = require("../controllers/openingController");

// Retrieve all active openings
router.get("/", openingController.getAllOpenings);

// Retrieve an opening by ID
router.get("/:id", openingController.getOpeningById);

// Create a new opening
router.post("/", openingController.createOpening);

module.exports = router;
