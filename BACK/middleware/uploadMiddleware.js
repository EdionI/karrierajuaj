const multer = require("multer");
const detectCvFileType = require("../utils/cvFileType");

const maxFileSize = (16 * 1024 * 1024) - 1;
const upload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: maxFileSize, files: 1, fields: 0 }
}).single("cv_file");

exports.receiveCv = (req, res, next) => {
    if (!req.is("multipart/form-data")) {
        return res.status(415).json({ error: "Use multipart/form-data with a cv_file field" });
    }

    return upload(req, res, (error) => {
        if (error?.code === "LIMIT_FILE_SIZE") {
            return res.status(413).json({ error: `CV must be at most ${maxFileSize} bytes` });
        }
        if (error || !req.file?.size) {
            return res.status(400).json({ error: "Send one nonempty file in the cv_file field" });
        }
        return next();
    });
};

exports.validateCv = async (req, res, next) => {
    if (!(await detectCvFileType(req.file.buffer))) {
        return res.status(415).json({ error: "CV must be a PDF or DOCX file" });
    }

    return next();
};
