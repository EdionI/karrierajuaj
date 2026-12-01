
const express = require("express");
const router = express.Router();

const openingController = require("../controllers/openingController");
const openingAssistant = require("../controllers/openingAssistantController");
const authenticate = require("../middleware/authMiddleware");
const requireAdmin = require("../middleware/adminMiddleware");

// Retrieve all active openings
router.get("/", openingController.getAllOpenings);

// Retrieve an opening by ID
router.get("/:id", openingController.getOpeningById);

// Create a new opening
router.post("/", authenticate, requireAdmin, openingController.createOpening);
router.post("/matches", authenticate, openingAssistant.match);
router.post("/:id/assistant", authenticate, openingAssistant.assist);

module.exports = router;
