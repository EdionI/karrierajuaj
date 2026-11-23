
let listings = [
    { id: 1, title: "Gaming Keyboard", price: 50 },
    { id: 2, title: "Gaming Mouse", price: 30 }
];

let nextId = 3;

// Get all listings
exports.getAll = () => {
    return listings;
};

// Add a new listing
exports.add = (title, price) => {
    const newListing = {
        id: nextId++,
        title: title,
        price: price
    };

    listings.push(newListing);
    return newListing;
};
