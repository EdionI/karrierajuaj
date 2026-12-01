const express = require("express");
const savedJobController = require("../controllers/savedJobController");
const authenticate = require("../middleware/authMiddleware");

const router = express.Router();

router.use(authenticate);
router.get("/", savedJobController.getSavedJobs);
router.post("/", savedJobController.saveJob);
router.delete("/:openingId", savedJobController.removeSavedJob);

module.exports = router;
