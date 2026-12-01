exports.parseName = (value) => {
    const name = typeof value === "string" ? value.trim() : "";
    return name && [...name].length <= 100 ? name : null;
};

exports.parseId = (value) => {
    const id = typeof value === "string" && /^\d+$/.test(value) ? Number(value) : value;
    return Number.isInteger(id) && id >= 1 && id <= 2147483647 ? id : null;
};

exports.isOpeningLink = (value) => {
    try {
        const { protocol, hostname } = new URL(value);
        const placeholder = /(?:^|\.)example\.(?:com|net|org)\.?$/i.test(hostname);
        return ["http:", "https:"].includes(protocol) && !placeholder;
    } catch {
        return false;
    }
};
