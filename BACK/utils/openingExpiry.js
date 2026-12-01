const kosovoClock = new Intl.DateTimeFormat("sv-SE", {
    timeZone: "Europe/Belgrade",
    dateStyle: "short",
    timeStyle: "medium"
});

exports.kosovoDateTime = (date = new Date()) => kosovoClock.format(date);

exports.parseOpeningExpiry = (value) => {
    if (typeof value !== "string" || !/^[1-9]\d{3}-\d{2}-\d{2}[ T]\d{2}:\d{2}:\d{2}$/.test(value)) {
        return null;
    }
    const iso = value.replace(" ", "T");
    const date = new Date(iso + "Z");
    return Number.isNaN(date.getTime()) || date.toISOString().slice(0, 19) !== iso
        ? null : iso.replace("T", " ");
};

exports.activeOpeningCondition = "is_active = TRUE AND (expires_at IS NULL OR expires_at > ?)";
