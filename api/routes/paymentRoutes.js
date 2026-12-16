const express = require('express');
const Payment = require('../model/Payment')
const router = express.Router();
const Cart = require("../model/Carts")
const mongoose = require('mongoose');
const verifyToken = require("../middlewares/verifyToken");
const stripe = require('stripe')(process.env.STRIPE_SECRET_KEY);

router.get('/', verifyToken, async (req, res) => {
    // console.log("req.query", req.query);
    const email = req.query.email;
    const query = { email: email };
    try {
        const decodedEmail = req.decoded.email;
        if (email !== decodedEmail) {
            return res.status(403).json({ message: "Forbidden access" });
        }
        const result = await Payment.find(query).sort({ createdAt: -1 }).exec();
        res.status(200).json(result);
    } catch (error) {
        res.status(404).json({ message: error.message });
    }
})

router.get('/:id', verifyToken, async (req, res) => {
    const paymentId = req.params.id;
    try {
        const payment = await Payment.findById(paymentId).exec();
        if (!payment) {
            return res.status(404).json({ message: "Order not found" });
        }
        if (payment.email !== req.decoded.email) {
            return res.status(403).json({ message: "Forbidden access" });
        }
        res.status(200).json(payment);
    } catch (error) {
        res.status(404).json({ message: error.message });
    }
})

router.post('/', verifyToken, async (req, res) => {
    try {
        const { transitionId, paymentIntentId, cartItems, customerName, mobileNo, address, pincode } = req.body;
        const intentId = paymentIntentId || transitionId;
        const email = req.decoded.email;
        if (!intentId || !Array.isArray(cartItems) || cartItems.length === 0) {
            return res.status(400).json({ message: 'paymentIntentId and cartItems are required' });
        }

        const intent = await stripe.paymentIntents.retrieve(intentId);
        if (intent.status !== 'succeeded' || intent.metadata.email !== email) {
            return res.status(402).json({ message: 'Payment is not confirmed for this account' });
        }

        const ids = [...new Set(cartItems.map(id => String(id)))];
        if (ids.length !== cartItems.length || ids.some(id => !mongoose.isValidObjectId(id))) {
            return res.status(400).json({ message: 'cartItems must contain unique valid cart IDs' });
        }

        // Retry cart cleanup if the client repeats a successful checkout request.
        const existingPayment = await Payment.findOne({ transitionId: intent.id, email });
        if (existingPayment) {
            const deleteResult = await Cart.deleteMany({ _id: { $in: ids }, email });
            return res.status(200).json({ order: existingPayment, removedCartItems: deleteResult.deletedCount });
        }

        const carts = await Cart.find({ _id: { $in: ids }, email }).exec();
        if (carts.length !== ids.length) {
            return res.status(400).json({ message: 'Some cart items were not found for this account' });
        }
        const total = Math.round(carts.reduce((sum, item) => sum + (item.price * item.quantity), 0) * 100);
        if (intent.amount !== total || intent.currency !== 'usd') {
            return res.status(400).json({ message: 'Payment amount does not match the cart total' });
        }

        const paymentRequest = await Payment.create({
            transitionId: intent.id,
            email,
            price: total / 100,
            quantity: carts.reduce((sum, item) => sum + item.quantity, 0),
            status: intent.status,
            itemName: carts.map(item => item.name),
            cartItems: ids,
            customerName, mobileNo, address, pincode,
        });
        const deleteResult = await Cart.deleteMany({ _id: { $in: ids }, email });
        if (deleteResult.deletedCount !== ids.length) {
            return res.status(500).json({ message: 'Order was saved, but not all purchased cart items were removed', order: paymentRequest });
        }
        return res.status(201).json({ order: paymentRequest, removedCartItems: deleteResult.deletedCount });
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
})
module.exports = router;
