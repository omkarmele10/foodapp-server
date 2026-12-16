const express = require('express');
const app = express();
const cors = require('cors');
const port = process.env.PORT || 3000;
const mongoose = require('mongoose');
const jwt = require('jsonwebtoken');
require('dotenv').config();
const Cart = require('./api/model/Carts');
const verifyToken = require('./api/middlewares/verifyToken');


app.use(cors());
app.use(express.json())

mongoose.connect(`mongodb+srv://${process.env.DB_USER}:${process.env.DB_PASSWORD}@cluster0.4hcqqqj.mongodb.net/foodappdb?appName=Cluster0`)
    .then(console.log("connected to mongoDB Atlas"))
    .catch((error) => console.log("error connecting to mongoDB Atlas", error));
// jwt authentication
app.post('/jwt', async (req, res) => {
    const user = req.body;
    const token = jwt.sign(user, process.env.ACCESS_TOKEN_SECRET, {
        expiresIn: "1h"
    });
    res.send({ token })
})

// importing routes
const menuRoutes = require('./api/routes/menuRoutes');
const cartRoutes = require('./api/routes/cartRoutes');
const userRoutes = require('./api/routes/userRoutes');
const paymentRoutes = require('./api/routes/paymentRoutes');

app.use('/menu', menuRoutes);
app.use('/carts', cartRoutes);
app.use('/users', userRoutes);
app.use('/payments', paymentRoutes);

app.get("/health", (req, res) => {
  res.status(200).json({
    status: "OK",
    message: "Backend is running",
  });
});
// stripe payment routes
const stripe = require("stripe")(process.env.STRIPE_SECRET_KEY);

app.post("/create-payment-intent", verifyToken, async (req, res) => {
    try {
        const { cartItems } = req.body;
        if (!Array.isArray(cartItems) || cartItems.length === 0 || cartItems.some(id => !mongoose.isValidObjectId(id))) {
            return res.status(400).json({ message: 'cartItems must contain cart IDs' });
        }
        const ids = [...new Set(cartItems.map(String))];
        if (ids.length !== cartItems.length) {
            return res.status(400).json({ message: 'cartItems must contain unique cart IDs' });
        }
        const email = req.decoded.email;
        const carts = await Cart.find({ _id: { $in: ids }, email }).exec();
        if (carts.length !== ids.length) {
            return res.status(400).json({ message: 'Some cart items were not found for this account' });
        }
        const amount = Math.round(carts.reduce((sum, item) => sum + (item.price * item.quantity), 0) * 100);
        if (!Number.isSafeInteger(amount) || amount <= 0) {
            return res.status(400).json({ message: 'Cart total must be greater than zero' });
        }

        const paymentIntent = await stripe.paymentIntents.create({
            amount,
            currency: "usd",
            payment_method_types: ["card"],
            payment_method_options: {
                card: { request_three_d_secure: "any" },
            },
            metadata: { email },
        });

        return res.status(200).json({ clientSecret: paymentIntent.client_secret, paymentIntentId: paymentIntent.id });
    } catch (error) {
        return res.status(500).json({ message: error.message });
    }
});

app.listen(port, () => {
    console.log(`backend is listening on port ${port}`);
});


