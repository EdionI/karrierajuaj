const express = require("express");
const cvController = require("../controllers/cvController");
const authenticate = require("../middleware/authMiddleware");
const { receiveCv, validateCv } = require("../middleware/uploadMiddleware");

const router = express.Router();

router.use(authenticate);
router.post("/", receiveCv, validateCv, cvController.saveCv);
router.get("/status", cvController.getStatus);
router.get("/review", cvController.getReview);
router.put("/review", cvController.saveReview);
router.get("/", cvController.downloadCv);
router.delete("/", cvController.deleteCv);

module.exports = router;
