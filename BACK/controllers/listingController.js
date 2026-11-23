const Listing = require("../models/listingModel");

// Display all listings
exports.getListings = (req, res) => {
    const listings = Listing.getAll();

    res.render("listings", {
        listings: listings
    });
};

// Create a new listing
exports.addListing = (req, res) => {
    const { title, price } = req.body;
    const parsedPrice = Number(price);

    if (!title || !title.trim() ||
        price === "" || !Number.isFinite(parsedPrice) ||
        parsedPrice < 0) {
        return res.status(400).send("Invalid listing details");
    }

    Listing.add(title.trim(), parsedPrice);

    res.redirect("/listings");
};
