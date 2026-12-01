const express = require("express");
const userController = require("../controllers/userController");
const authenticate = require("../middleware/authMiddleware");

const router = express.Router();

router.use(authenticate);
router.get("/me", userController.getMe);
router.put("/me/info", userController.updateMeInfo);

module.exports = router;
