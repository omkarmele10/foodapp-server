const express = require('express');
const Payment = require('../model/Payment')
const router = express.Router();
const Cart = require("../model/Carts")
const mongoose = require('mongoose');
const verifyToken = require("../middlewares/verifyToken");

const objectId = mongoose.Types.objectId;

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
    const payment = req.body;
    try {
        const paymentRequest = await Payment.create(payment);

        // deletecart items
        const cartIds = payment.cartItems.map(id => new ObjectId(id));
        const deleteCartRequest = await Cart.deleteMany({ _id: { $in: cartIds } })
        res.status(200).json(paymentRequest, deleteCartRequest)

    } catch (error) {
        res.status(404).json({ message: error.message });
    }
})
module.exports = router;