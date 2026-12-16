require('dotenv').config();
const express = require('express');
const app = express();
const cors = require('cors');
const port = process.env.PORT || 3000;
const mongoose = require('mongoose');
const jwt = require('jsonwebtoken');
const stripe = require("stripe")(process.env.STRIPE_SECRET_KEY);
const verifyToken = require("./api/middlewares/verifyToken");

app.use(cors());
app.use(express.json());

// Fixed: pass a callback function to .then()
mongoose.connect(`mongodb+srv://${process.env.DB_USER}:${process.env.DB_PASSWORD}@cluster0.4hcqqqj.mongodb.net/foodappdb?appName=Cluster0`)
    .then(() => console.log("Connected to MongoDB Atlas"))
    .catch((error) => console.log("Error connecting to MongoDB Atlas:", error));

// JWT authentication
app.post('/jwt', (req, res) => {
    const user = req.body;
    const token = jwt.sign(user, process.env.ACCESS_TOKEN_SECRET, {
        expiresIn: "1h"
    });
    res.send({ token });
});

// Importing routes
const menuRoutes = require('./api/routes/menuRoutes');
const cartRoutes = require('./api/routes/cartRoutes');
const userRoutes = require('./api/routes/userRoutes');
const paymentRoutes = require('./api/routes/paymentRoutes');
const assistantRoutes = require('./api/routes/assistantRoutes');

app.use('/menu', menuRoutes);
app.use('/carts', cartRoutes);
app.use('/users', userRoutes);
app.use('/payments', paymentRoutes);
app.use('/api/assistant', assistantRoutes);

app.get("/health", (req, res) => {
    res.status(200).json({
        status: "OK",
        message: "Backend is running",
    });
});

// Stripe payment route (protected with verifyToken + error handling)
app.post("/create-payment-intent", verifyToken, async (req, res) => {
    try {
        const { price } = req.body;

        if (!price || typeof price !== "number" || price <= 0) {
            return res.status(400).json({ message: "Invalid payment amount" });
        }

        const amount = Math.round(price * 100);

        const paymentIntent = await stripe.paymentIntents.create({
            amount: amount,
            currency: "usd",
            payment_method_types: ["card"],
            payment_method_options: {
                card: {
                    request_three_d_secure: "any",
                },
            },
        });

        res.status(200).send({
            clientSecret: paymentIntent.client_secret,
        });
    } catch (error) {
        console.error("Stripe PaymentIntent error:", error.message);
        res.status(500).json({ message: error.message });
    }
});

app.listen(port, () => {
    console.log(`Backend is listening on port ${port}`);
});
