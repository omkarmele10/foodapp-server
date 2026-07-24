const express = require('express');
const app = express();
const cors = require('cors');
const port = process.env.PORT || 3000;
const mongoose = require('mongoose');
const jwt = require('jsonwebtoken');
require('dotenv').config();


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

app.post("/create-payment-intent", async (req, res) => {
    const { price } = req.body;
    console.log("Price received:", price);
    const amount = Math.round(price * 100);

    // Create a PaymentIntent with the order amount and currency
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

    res.send({
        clientSecret: paymentIntent.client_secret,
    });
});

app.listen(port, () => {
    console.log(`backend is listening on port ${port}`);
});


