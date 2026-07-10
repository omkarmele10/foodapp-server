// get carts according to email id

const Carts = require("../model/Carts");

const getCartByEmail = async (req, res) => {
    try {
        const email = req.query.email;
        const query = { email: email };
        const result = await Carts.find(query).exec();
        res.status(200).json(result)
    } catch (error) {
        res.status(500).json({ message: error.message })
    }
}

const addToCart = async (req, res) => {
    const { menuItemId, name, recipe, image, price, quantity, email } = req.body;
    try {
        const existingCartItem = await Carts.findOne({ menuItemId, email })
        if (existingCartItem) {
            return res.status(200).json({ message: "Produce already exists in the cart" });
        }
        const cartItem = await Carts.create({
            menuItemId, name, recipe, image, price, quantity, email
        })
        res.status(201).json(cartItem);
    } catch (error) {
        res.status(500).json({ message: error.message });

    }
}

const deleteCart = async (req, res) => {
    const cartId = req.params.id;
    try {
        const deletedCart = await Carts.findByIdAndDelete(cartId);
        if (!deletedCart) {
            return res.status(404).json({ message: "Cart items not found" });
        }
        return res.status(200).json({ message: "Cart items deleted successfully" })
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
}

const updateCart = async (req, res) => {
    const cartId = req.params.id;
    const { menuItemId, name, recipe, image, price, quantity, email } = req.body;

    try {
        if (quantity < 1) {
            return res.status(400).json({ message: "Quantity cannot be less than 1" });
        }
        const updatedCart = await Carts.findByIdAndUpdate(cartId, { menuItemId, name, recipe, image, price, quantity, email }, {
            new: true, runValidators: true
        })
        // new: true → returns the updated document.
        // Normally, findByIdAndUpdate() does not run your Mongoose schema validators.
        if (!updatedCart) {
            return res.status(404).json({ message: "Cart item not found" })
        }
        return res.status(200).json(updatedCart);
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
}
// get single 
const getSingleCart = async (req, res) => {
    const cartId = req.params.id;
    try {
        const cartItem = await Carts.findById(cartId);
        res.status(200).json(cartItem);
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
}
module.exports = {
    getCartByEmail, addToCart, deleteCart, updateCart, getSingleCart
}