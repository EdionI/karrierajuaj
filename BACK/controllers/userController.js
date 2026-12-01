const Users = require("../models/userModel");
const UserInfo = require("../models/userInfoModel");
const { parseName } = require("../utils/validation");

exports.getMe = async (req, res) => {
    const profile = await Users.getProfile(req.user.id);
    if (!profile) {
        return res.status(404).json({ error: "User not found" });
    }

    return res.json(profile);
};

exports.updateMeInfo = async (req, res) => {
    const name = parseName(req.body?.name);
    if (!name) {
        return res.status(400).json({ error: "Name must contain between 1 and 100 characters" });
    }

    await UserInfo.setName({ user_id: req.user.id, name });
    return res.json({ user_id: req.user.id, name });
};
